#!/usr/bin/env node
/**
 * Sonora Bridge — Lightweight zero-dependency endpoint for Raspberry Pi / Linux / macOS.
 * Requires Node.js 22+ (native WebSocket) and mpv installed in PATH.
 *
 * Usage:
 *   SONORA_CORE=ws://192.168.68.120:4747/ws/bridge \
 *   BRIDGE_NAME="Living RPi DAC" \
 *   AUDIO_DEVICE="alsa/plughw:CARD=DAC,DEV=0" \
 *   node sonora-bridge.mjs
 */

import { spawn } from 'node:child_process';
import dgram from 'node:dgram';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const DISCOVERY_PORT = 4748;
let CORE_URL = process.env.SONORA_CORE || 'auto';
const BRIDGE_ID = (process.env.BRIDGE_ID || os.hostname()).replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
const BRIDGE_NAME = process.env.BRIDGE_NAME || `Sonora Bridge (${os.hostname()})`;
const AUDIO_DEVICE = process.env.AUDIO_DEVICE || 'auto';
const AO = process.platform === 'darwin' ? 'coreaudio' : process.platform === 'win32' ? 'wasapi' : 'alsa';
const IPC_PATH =
  process.platform === 'win32'
    ? `\\\\.\\pipe\\sonora-bridge-${BRIDGE_ID}`
    : path.join(os.tmpdir(), `sonora-bridge-${BRIDGE_ID}.sock`);

let mpvProc = null;
let mpvSocket = null;
let mpvBuf = '';
let ws = null;
let reconnectTimer = null;
let syncTimer = null;

function sendWs(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }
}

function sendMpv(command) {
  if (!mpvSocket || mpvSocket.destroyed) return;
  try {
    mpvSocket.write(JSON.stringify({ command }) + '\n');
  } catch {
    // ignore
  }
}

function ensureMpv() {
  if (mpvProc && mpvSocket && !mpvSocket.destroyed) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const args = [
      '--idle=yes',
      '--no-config',
      '--no-video',
      '--no-terminal',
      '--audio-display=no',
      '--gapless-audio=weak',
      '--cache=no',
      `--ao=${AO}`,
      `--audio-device=${AUDIO_DEVICE}`,
      `--input-ipc-server=${IPC_PATH}`,
      '--volume=100',
    ];
    mpvProc = spawn('mpv', args, { stdio: 'ignore' });
    mpvProc.on('exit', () => {
      mpvProc = null;
      mpvSocket?.destroy();
      mpvSocket = null;
    });

    let attempts = 0;
    const tryConnect = () => {
      attempts++;
      const sock = net.createConnection(IPC_PATH);
      sock.once('connect', () => {
        mpvSocket = sock;
        sock.on('data', (chunk) => {
          mpvBuf += chunk.toString('utf8');
          let idx;
          while ((idx = mpvBuf.indexOf('\n')) !== -1) {
            const line = mpvBuf.slice(0, idx).trim();
            mpvBuf = mpvBuf.slice(idx + 1);
            if (!line) continue;
            try {
              const msg = JSON.parse(line);
              if (msg.event === 'property-change') {
                if (msg.name === 'time-pos' && typeof msg.data === 'number') {
                  sendWs({ type: 'position', positionSec: msg.data });
                } else if (msg.name === 'duration' && typeof msg.data === 'number') {
                  sendWs({ type: 'position', durationSec: msg.data });
                } else if (msg.name === 'pause' && typeof msg.data === 'boolean') {
                  sendWs({ type: 'pause', paused: msg.data });
                }
              } else if (msg.event === 'end-file' && msg.reason === 'eof') {
                sendWs({ type: 'ended' });
              }
            } catch {
              // ignore
            }
          }
        });
        sendMpv(['observe_property', 1, 'time-pos']);
        sendMpv(['observe_property', 2, 'duration']);
        sendMpv(['observe_property', 3, 'pause']);
        resolve();
      });
      sock.once('error', () => {
        sock.destroy();
        if (attempts >= 50) reject(new Error('Could not connect to mpv IPC'));
        else setTimeout(tryConnect, 60);
      });
    };
    setTimeout(tryConnect, 60);
  });
}

async function handleCmd(msg) {
  if (syncTimer && ['play', 'resume', 'pause', 'stop'].includes(msg.type)) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  switch (msg.type) {
    case 'play': {
      if (!msg.url) return;
      await ensureMpv();
      if (typeof msg.volume === 'number') sendMpv(['set_property', 'volume', msg.volume]);
      const waitMs =
        typeof msg.startAtMs === 'number' && typeof msg.serverNowMs === 'number'
          ? Math.max(0, Math.min(2000, msg.startAtMs - msg.serverNowMs))
          : 0;
      if (waitMs > 15) {
        sendMpv(['set_property', 'pause', true]);
      }
      if (msg.startSec && msg.startSec > 0) {
        sendMpv(['loadfile', msg.url, 'replace', -1, { start: String(msg.startSec) }]);
      } else {
        sendMpv(['loadfile', msg.url, 'replace']);
      }
      if (waitMs > 15) {
        syncTimer = setTimeout(() => {
          syncTimer = null;
          sendMpv(['set_property', 'pause', false]);
        }, waitMs);
      } else {
        sendMpv(['set_property', 'pause', false]);
      }
      break;
    }
    case 'pause':
      sendMpv(['set_property', 'pause', true]);
      break;
    case 'resume': {
      const waitMs =
        typeof msg.startAtMs === 'number' && typeof msg.serverNowMs === 'number'
          ? Math.max(0, Math.min(2000, msg.startAtMs - msg.serverNowMs))
          : 0;
      if (waitMs > 15) {
        syncTimer = setTimeout(() => {
          syncTimer = null;
          sendMpv(['set_property', 'pause', false]);
        }, waitMs);
      } else {
        sendMpv(['set_property', 'pause', false]);
      }
      break;
    }
    case 'stop':
      sendMpv(['stop']);
      break;
    case 'seek':
      if (typeof msg.positionSec === 'number') sendMpv(['seek', Math.max(0, msg.positionSec), 'absolute']);
      break;
    case 'volume':
      if (typeof msg.volume === 'number') sendMpv(['set_property', 'volume', Math.max(0, Math.min(100, msg.volume))]);
      break;
  }
}

function discoverCoreUrl(timeoutMs = 8000) {
  return new Promise((resolve) => {
    let settled = false;
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const done = (url) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(probeTimer);
      try { sock.close(); } catch {}
      resolve(url);
    };

    const sendProbe = () => {
      try {
        const probe = Buffer.from(JSON.stringify({ type: 'sonora-discover' }));
        sock.send(probe, DISCOVERY_PORT, '255.255.255.255');
      } catch {}
    };

    sock.on('error', () => done(null));
    sock.on('message', (msg) => {
      try {
        const data = JSON.parse(msg.toString('utf8'));
        if (data?.type === 'sonora-core' && data?.host && data?.port) {
          console.log(`[Sonora Bridge] Auto-discovered ${data.name || 'Sonora Core'} at ${data.host}:${data.port}`);
          done(`ws://${data.host}:${data.port}/ws/bridge`);
        }
      } catch {}
    });

    sock.bind(DISCOVERY_PORT, () => {
      try { sock.setBroadcast(true); } catch {}
      sendProbe();
    });

    const probeTimer = setInterval(sendProbe, 1800);
    const timer = setTimeout(() => done(null), timeoutMs);
  });
}

async function connect() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (!CORE_URL || CORE_URL === 'auto') {
    console.log('[Sonora Bridge] Looking for Sonora Core on local network (UDP :4748)...');
    const found = await discoverCoreUrl(8000);
    if (!found) {
      console.log('[Sonora Bridge] Core not found yet. Retrying in 4s...');
      reconnectTimer = setTimeout(connect, 4000);
      return;
    }
    CORE_URL = found;
  }
  console.log(`[Sonora Bridge] Connecting to ${CORE_URL} as "${BRIDGE_NAME}" (${BRIDGE_ID})...`);
  ws = new WebSocket(CORE_URL);

  ws.addEventListener('open', () => {
    console.log('[Sonora Bridge] Connected.');
    sendWs({
      type: 'register',
      id: BRIDGE_ID,
      name: BRIDGE_NAME,
      platform: process.platform,
      audioDevice: AUDIO_DEVICE,
    });
  });

  ws.addEventListener('message', (evt) => {
    try {
      const msg = JSON.parse(String(evt.data));
      handleCmd(msg).catch((err) => console.error('[Sonora Bridge] Command error:', err.message));
    } catch {
      // ignore
    }
  });

  ws.addEventListener('close', () => {
    console.log('[Sonora Bridge] Disconnected. Reconnecting in 5s...');
    reconnectTimer = setTimeout(connect, 5000);
  });

  ws.addEventListener('error', () => {
    // close handler will schedule reconnect
  });
}

connect();

process.on('SIGINT', () => {
  sendMpv(['quit']);
  mpvProc?.kill();
  process.exit(0);
});
