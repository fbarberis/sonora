import { ChildProcess, spawn } from 'node:child_process';
import { getMaConfig } from './musicAssistant.js';
import { MPV_BINARY } from '../audio/mpvController.js';
import { buildLavfiFilterChain } from '../audio/dspEngine.js';
import type { ZoneState } from '../zones/zoneManager.js';

export const SENDSPIN_CLIENT_ID = 'sonora-pc-local';
const AUDIO_CHUNK_TYPE = 4; // BinaryMessageType.AUDIO_CHUNK
const BINARY_HEADER_SIZE = 9; // struct '>Bq'

export class SendspinBridge {
  private ws: WebSocket | null = null;
  private mpv: ChildProcess | null = null;
  private targetZone: ZoneState | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private timeTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  private connected = false;
  private volume = 85;
  private muted = false;

  public start(): void {
    this.stopped = false;
    this.connect();
  }

  public stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.stopMpv();
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
    this.connected = false;
  }

  public reconnect(): void {
    if (this.stopped) return;
    this.clearTimers();
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
    this.connected = false;
    this.connect();
  }

  public setTargetZone(zone: ZoneState): void {
    this.targetZone = zone;
    this.volume = zone.volume ?? 85;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(100, Math.round(vol)));
    this.sendState();
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public async ensureConnected(timeoutMs = 5000): Promise<boolean> {
    if (this.connected) return true;
    this.reconnect();
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.connected) return true;
      await new Promise((r) => setTimeout(r, 150));
    }
    return this.connected;
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.timeTimer) {
      clearInterval(this.timeTimer);
      this.timeTimer = null;
    }
  }

  private getWsUrl(): string | null {
    const { url, hasToken } = getMaConfig();
    if (!url || !hasToken) return null;
    try {
      const parsed = new URL(url);
      return `ws://${parsed.hostname}:8927/sendspin`;
    } catch {
      return null;
    }
  }

  private connect(): void {
    if (this.stopped || this.ws) return;
    const wsUrl = this.getWsUrl();
    if (!wsUrl) {
      this.scheduleReconnect(10000);
      return;
    }

    try {
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'client/hello',
            payload: {
              client_id: SENDSPIN_CLIENT_ID,
              name: 'Sonora PC (Local)',
              version: 1,
              supported_roles: ['player@v1'],
              'player@v1_support': {
                supported_formats: [
                  { codec: 'pcm', channels: 2, sample_rate: 48000, bit_depth: 24 },
                  { codec: 'pcm', channels: 2, sample_rate: 48000, bit_depth: 16 },
                  { codec: 'pcm', channels: 2, sample_rate: 44100, bit_depth: 16 },
                ],
                buffer_capacity: 4194304,
                supported_commands: ['volume', 'mute'],
              },
            },
          })
        );
      };

      ws.onmessage = (evt) => {
        if (typeof evt.data === 'string') {
          this.handleJsonMessage(evt.data);
        } else if (evt.data instanceof ArrayBuffer) {
          this.handleBinaryFrame(Buffer.from(evt.data));
        } else if (Buffer.isBuffer(evt.data)) {
          this.handleBinaryFrame(evt.data);
        }
      };

      ws.onerror = () => {
        // close event handles reconnect
      };

      ws.onclose = () => {
        this.connected = false;
        this.ws = null;
        if (this.timeTimer) {
          clearInterval(this.timeTimer);
          this.timeTimer = null;
        }
        this.scheduleReconnect(5000);
      };
    } catch {
      this.ws = null;
      this.scheduleReconnect(5000);
    }
  }

  private scheduleReconnect(delayMs: number): void {
    if (this.stopped || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private sendJson(obj: any): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(obj));
    } catch {
      // ignore
    }
  }

  private sendState(): void {
    this.sendJson({
      type: 'client/state',
      payload: {
        state: 'synchronized',
        player: {
          volume: this.volume,
          muted: this.muted,
        },
      },
    });
  }

  private handleJsonMessage(raw: string): void {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    switch (msg.type) {
      case 'server/hello':
        this.connected = true;
        this.sendState();
        if (!this.timeTimer) {
          this.timeTimer = setInterval(() => {
            this.sendJson({
              type: 'client/time',
              payload: { client_transmitted: Math.floor(performance.now() * 1000) },
            });
          }, 5000);
        }
        break;

      case 'stream/start': {
        const p = msg.payload?.player || {};
        const sr = Number(p.sample_rate) || 48000;
        const ch = Number(p.channels) || 2;
        const bd = Number(p.bit_depth) || 16;
        this.startMpvStream(sr, ch, bd);
        break;
      }

      case 'stream/end':
      case 'stream/clear':
        this.stopMpv();
        break;

      case 'server/command': {
        const pCmd = msg.payload?.player;
        if (pCmd?.command === 'volume' && typeof pCmd.volume === 'number') {
          this.volume = Math.max(0, Math.min(100, Math.round(pCmd.volume)));
          this.sendState();
        } else if (pCmd?.command === 'mute' && typeof pCmd.mute === 'boolean') {
          this.muted = pCmd.mute;
          this.sendState();
        }
        break;
      }
    }
  }

  private startMpvStream(sampleRate: number, channels: number, bitDepth: number): void {
    this.stopMpv();

    const zone = this.targetZone;
    const deviceId = zone?.deviceId || 'auto';
    const exclusive = Boolean(zone?.exclusive);
    const bufferSec = Math.max(0.2, Math.min(2.0, zone?.audioBufferSec || 0.5));
    const rawFmt = bitDepth === 24 ? 's24le' : bitDepth === 32 ? 's32le' : 's16le';

    const args = [
      '--no-config',
      '--no-video',
      '--no-terminal',
      '--audio-display=no',
      '--cache=no',
      '--demuxer=rawaudio',
      `--demuxer-rawaudio-rate=${sampleRate}`,
      `--demuxer-rawaudio-channels=${channels}`,
      `--demuxer-rawaudio-format=${rawFmt}`,
      '--ao=wasapi',
      `--audio-exclusive=${exclusive ? 'yes' : 'no'}`,
      `--audio-device=${deviceId}`,
      `--audio-buffer=${bufferSec}`,
      '--audio-format=s32',
      '--audio-pitch-correction=no',
      `--volume=${this.muted ? 0 : this.volume}`,
    ];

    if (zone?.dsp?.enabled) {
      const chain = buildLavfiFilterChain(zone.dsp, {
        sample_rate: sampleRate,
        bit_depth: bitDepth,
        channels,
      });
      if (chain.lavfiArg) {
        args.push(`--af=${chain.lavfiArg}`);
      }
    }

    args.push('-');

    const proc = spawn(MPV_BINARY, args, {
      windowsHide: true,
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    proc.stdin?.on('error', () => {
      // ignore EPIPE on shutdown
    });
    proc.on('exit', () => {
      if (this.mpv === proc) this.mpv = null;
    });
    this.mpv = proc;
  }

  private handleBinaryFrame(buf: Buffer): void {
    if (buf.length <= BINARY_HEADER_SIZE) return;
    if (buf[0] !== AUDIO_CHUNK_TYPE) return;
    if (!this.mpv || !this.mpv.stdin || this.mpv.stdin.destroyed) return;
    try {
      this.mpv.stdin.write(buf.subarray(BINARY_HEADER_SIZE));
    } catch {
      // ignore write errors during stream teardown
    }
  }

  private stopMpv(): void {
    if (!this.mpv) return;
    const proc = this.mpv;
    this.mpv = null;
    try {
      proc.stdin?.end();
    } catch {
      // ignore
    }
    try {
      proc.kill();
    } catch {
      // ignore
    }
  }
}

export const sendspinBridge = new SendspinBridge();
