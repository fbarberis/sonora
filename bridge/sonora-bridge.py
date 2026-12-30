#!/usr/bin/env python3
"""
Sonora Bridge (Python 3 stdlib) — Lightweight zero-dependency endpoint for
32-bit Linux / Raspberry Pi Zero W v1 (ARMv6) / older SBCs where Node 22+ is unavailable.

Requires only Python 3.8+ and `mpv` installed in PATH.

Usage:
  SONORA_CORE=ws://192.168.68.120:4747/ws/bridge \
  BRIDGE_NAME="Kitchen RPi Zero DAC" \
  AUDIO_DEVICE="auto" \
  python3 sonora-bridge.py
"""

import base64
import hashlib
import json
import os
import re
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlparse

DISCOVERY_PORT = 4748
CORE_URL = os.environ.get("SONORA_CORE", "auto").strip() or "auto"
HOSTNAME = socket.gethostname()
BRIDGE_ID = re.sub(r"[^a-zA-Z0-9_-]", "-", os.environ.get("BRIDGE_ID", HOSTNAME)).lower()
BRIDGE_NAME = os.environ.get("BRIDGE_NAME", f"Sonora Bridge ({HOSTNAME})")
AUDIO_DEVICE = os.environ.get("AUDIO_DEVICE", "auto")
AO = "coreaudio" if sys.platform == "darwin" else "wasapi" if sys.platform == "win32" else "alsa"
IPC_PATH = (
    os.path.join(tempfile.gettempdir(), f"sonora-bridge-{BRIDGE_ID}.sock")
    if sys.platform != "win32"
    else f"\\\\.\\pipe\\sonora-bridge-{BRIDGE_ID}"
)

mpv_proc = None
mpv_sock = None
mpv_lock = threading.Lock()
ws_client = None
sync_timer = None
sync_lock = threading.Lock()
running = True


class MinimalWebSocketClient:
    """Minimal RFC 6455 ws:// client using only Python stdlib."""

    def __init__(self, url: str):
        parsed = urlparse(url)
        if parsed.scheme != "ws":
            raise ValueError(f"Only ws:// URLs are supported by the Python stdlib bridge (got {parsed.scheme}://)")
        self.host = parsed.hostname or "127.0.0.1"
        self.port = parsed.port or 80
        self.path = parsed.path or "/"
        if parsed.query:
            self.path += f"?{parsed.query}"
        self.sock = None
        self.send_lock = threading.Lock()
        self.connected = False

    def connect(self, timeout: float = 10.0):
        s = socket.create_connection((self.host, self.port), timeout=timeout)
        s.settimeout(None)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        handshake = (
            f"GET {self.path} HTTP/1.1\r\n"
            f"Host: {self.host}:{self.port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        s.sendall(handshake.encode("ascii"))

        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = s.recv(4096)
            if not chunk:
                s.close()
                raise ConnectionError("WebSocket handshake closed unexpectedly")
            buf += chunk

        header_bytes, self._extra = buf.split(b"\r\n\r\n", 1)
        header_text = header_bytes.decode("latin1", errors="replace")
        if " 101 " not in header_text.splitlines()[0]:
            s.close()
            raise ConnectionError(f"WebSocket handshake failed: {header_text.splitlines()[0]}")

        expected_accept = base64.b64encode(
            hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode("ascii")).digest()
        ).decode("ascii")
        if expected_accept.lower() not in header_text.lower():
            s.close()
            raise ConnectionError("Invalid Sec-WebSocket-Accept header")

        self.sock = s
        self.connected = True

    def _recv_exact(self, n: int) -> bytes:
        out = bytearray()
        if self._extra:
            take = min(n, len(self._extra))
            out.extend(self._extra[:take])
            self._extra = self._extra[take:]
        while len(out) < n:
            chunk = self.sock.recv(n - len(out))
            if not chunk:
                raise ConnectionError("WebSocket connection closed")
            out.extend(chunk)
        return bytes(out)

    def _send_frame(self, opcode: int, payload: bytes):
        if not self.sock or not self.connected:
            return
        header = bytearray()
        header.append(0x80 | (opcode & 0x0F))
        length = len(payload)
        mask_key = os.urandom(4)
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", length))
        header.extend(mask_key)
        masked = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))
        with self.send_lock:
            self.sock.sendall(bytes(header) + masked)

    def send_text(self, text: str):
        self._send_frame(0x1, text.encode("utf-8"))

    def recv_text(self):
        chunks = bytearray()
        while True:
            b1, b2 = self._recv_exact(2)
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._recv_exact(8))[0]
            mask_key = self._recv_exact(4) if masked else b""
            payload = self._recv_exact(length)
            if masked:
                payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))

            if opcode == 0x8:  # close
                return None
            if opcode == 0x9:  # ping
                try:
                    self._send_frame(0xA, payload)
                except Exception:
                    pass
                continue
            if opcode == 0xA:  # pong
                continue
            if opcode in (0x0, 0x1):
                chunks.extend(payload)
                if fin:
                    return chunks.decode("utf-8", errors="replace")

    def close(self):
        self.connected = False
        if self.sock:
            try:
                self.sock.close()
            except Exception:
                pass
            self.sock = None


def send_ws(payload: dict):
    global ws_client
    client = ws_client
    if client and client.connected:
        try:
            client.send_text(json.dumps(payload))
        except Exception:
            pass


def send_mpv(command: list):
    with mpv_lock:
        if not mpv_sock:
            return
        try:
            mpv_sock.sendall((json.dumps({"command": command}) + "\n").encode("utf-8"))
        except Exception:
            pass


def mpv_reader_loop(sock: socket.socket):
    global mpv_sock
    buf = ""
    try:
        while running:
            data = sock.recv(4096)
            if not data:
                break
            buf += data.decode("utf-8", errors="replace")
            while "\n" in buf:
                line, buf = buf.split("\n", 1)
                line = line.strip()
                if not line:
                    continue
                try:
                    msg = json.loads(line)
                    event = msg.get("event")
                    if event == "property-change":
                        name = msg.get("name")
                        val = msg.get("data")
                        if name == "time-pos" and isinstance(val, (int, float)):
                            send_ws({"type": "position", "positionSec": val})
                        elif name == "duration" and isinstance(val, (int, float)):
                            send_ws({"type": "position", "durationSec": val})
                        elif name == "pause" and isinstance(val, bool):
                            send_ws({"type": "pause", "paused": val})
                    elif event == "end-file" and msg.get("reason") == "eof":
                        send_ws({"type": "ended"})
                except Exception:
                    pass
    finally:
        with mpv_lock:
            if mpv_sock is sock:
                mpv_sock = None
        try:
            sock.close()
        except Exception:
            pass


def ensure_mpv():
    global mpv_proc, mpv_sock
    with mpv_lock:
        if mpv_proc and mpv_proc.poll() is None and mpv_sock:
            return

    if sys.platform == "win32":
        raise RuntimeError("Python bridge IPC expects Unix domain sockets (Linux/macOS).")

    if os.path.exists(IPC_PATH):
        try:
            os.unlink(IPC_PATH)
        except Exception:
            pass

    args = [
        "mpv",
        "--idle=yes",
        "--no-config",
        "--no-video",
        "--no-terminal",
        "--audio-display=no",
        "--gapless-audio=weak",
        "--cache=no",
        f"--ao={AO}",
        f"--audio-device={AUDIO_DEVICE}",
        f"--input-ipc-server={IPC_PATH}",
        "--volume=100",
    ]
    proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    mpv_proc = proc

    sock = None
    for _ in range(80):
        try:
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            s.connect(IPC_PATH)
            sock = s
            break
        except Exception:
            time.sleep(0.06)

    if not sock:
        raise RuntimeError(f"Could not connect to mpv IPC socket {IPC_PATH}")

    with mpv_lock:
        mpv_sock = sock

    t = threading.Thread(target=mpv_reader_loop, args=(sock,), daemon=True)
    t.start()

    send_mpv(["observe_property", 1, "time-pos"])
    send_mpv(["observe_property", 2, "duration"])
    send_mpv(["observe_property", 3, "pause"])


def cancel_sync_timer():
    global sync_timer
    with sync_lock:
        if sync_timer is not None:
            sync_timer.cancel()
            sync_timer = None


def schedule_unpause(wait_ms: float):
    global sync_timer
    cancel_sync_timer()

    def _go():
        send_mpv(["set_property", "pause", False])

    with sync_lock:
        sync_timer = threading.Timer(wait_ms / 1000.0, _go)
        sync_timer.daemon = True
        sync_timer.start()


def compute_wait_ms(msg: dict) -> float:
    start_at = msg.get("startAtMs")
    server_now = msg.get("serverNowMs")
    if isinstance(start_at, (int, float)) and isinstance(server_now, (int, float)):
        return max(0.0, min(2000.0, float(start_at) - float(server_now)))
    return 0.0


def handle_cmd(msg: dict):
    cmd = msg.get("type")
    if cmd in ("play", "resume", "pause", "stop"):
        cancel_sync_timer()

    if cmd == "play":
        url = msg.get("url")
        if not url:
            return
        ensure_mpv()
        vol = msg.get("volume")
        if isinstance(vol, (int, float)):
            send_mpv(["set_property", "volume", max(0, min(100, vol))])
        wait_ms = compute_wait_ms(msg)
        if wait_ms > 15:
            send_mpv(["set_property", "pause", True])
        start_sec = msg.get("startSec")
        if isinstance(start_sec, (int, float)) and start_sec > 0:
            send_mpv(["loadfile", url, "replace", -1, {"start": str(start_sec)}])
        else:
            send_mpv(["loadfile", url, "replace"])
        if wait_ms > 15:
            schedule_unpause(wait_ms)
        else:
            send_mpv(["set_property", "pause", False])
    elif cmd == "pause":
        send_mpv(["set_property", "pause", True])
    elif cmd == "resume":
        wait_ms = compute_wait_ms(msg)
        if wait_ms > 15:
            schedule_unpause(wait_ms)
        else:
            send_mpv(["set_property", "pause", False])
    elif cmd == "stop":
        send_mpv(["stop"])
    elif cmd == "seek":
        pos = msg.get("positionSec")
        if isinstance(pos, (int, float)):
            send_mpv(["seek", max(0.0, float(pos)), "absolute"])
    elif cmd == "volume":
        vol = msg.get("volume")
        if isinstance(vol, (int, float)):
            send_mpv(["set_property", "volume", max(0, min(100, vol))])


def discover_core_url(timeout_sec: float = 8.0):
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
    sock.settimeout(1.0)
    try:
        sock.bind(("", DISCOVERY_PORT))
    except OSError:
        sock.close()
        return None

    probe = json.dumps({"type": "sonora-discover"}).encode("utf-8")
    deadline = time.monotonic() + timeout_sec
    last_probe = 0.0
    try:
        while time.monotonic() < deadline and running:
            now = time.monotonic()
            if now - last_probe >= 1.8:
                try:
                    sock.sendto(probe, ("255.255.255.255", DISCOVERY_PORT))
                except OSError:
                    pass
                last_probe = now
            try:
                data, _ = sock.recvfrom(2048)
                msg = json.loads(data.decode("utf-8", errors="replace"))
                if msg.get("type") == "sonora-core" and msg.get("host") and msg.get("port"):
                    url = f"ws://{msg['host']}:{msg['port']}/ws/bridge"
                    print(f"[Sonora Bridge Py] Auto-discovered {msg.get('name', 'Sonora Core')} at {url}", flush=True)
                    return url
            except socket.timeout:
                continue
            except Exception:
                continue
    finally:
        sock.close()
    return None


def shutdown(_signum=None, _frame=None):
    global running
    running = False
    cancel_sync_timer()
    if ws_client:
        ws_client.close()
    try:
        send_mpv(["quit"])
    except Exception:
        pass
    if mpv_proc and mpv_proc.poll() is None:
        mpv_proc.terminate()
    sys.exit(0)


def main():
    global CORE_URL, ws_client
    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    while running:
        if not CORE_URL or CORE_URL == "auto":
            print("[Sonora Bridge Py] Looking for Sonora Core on local network (UDP :4748)...", flush=True)
            found = discover_core_url(8.0)
            if not found:
                print("[Sonora Bridge Py] Core not found yet. Retrying in 4s...", flush=True)
                time.sleep(4.0)
                continue
            CORE_URL = found

        client = MinimalWebSocketClient(CORE_URL)
        try:
            print(f'[Sonora Bridge Py] Connecting to {CORE_URL} as "{BRIDGE_NAME}" ({BRIDGE_ID})...', flush=True)
            client.connect()
            ws_client = client
            print("[Sonora Bridge Py] Connected.", flush=True)
            send_ws(
                {
                    "type": "register",
                    "id": BRIDGE_ID,
                    "name": BRIDGE_NAME,
                    "platform": sys.platform,
                    "audioDevice": AUDIO_DEVICE,
                    "runtime": "python3",
                }
            )
            while running:
                raw = client.recv_text()
                if raw is None:
                    break
                try:
                    msg = json.loads(raw)
                    handle_cmd(msg)
                except Exception as exc:
                    print(f"[Sonora Bridge Py] Command error: {exc}", flush=True)
        except Exception as exc:
            print(f"[Sonora Bridge Py] Connection error: {exc}", flush=True)
        finally:
            client.close()
            if ws_client is client:
                ws_client = None

        if running:
            print("[Sonora Bridge Py] Disconnected. Reconnecting in 5s...", flush=True)
            time.sleep(5.0)


if __name__ == "__main__":
    main()
