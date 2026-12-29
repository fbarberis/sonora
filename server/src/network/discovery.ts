import dgram from 'node:dgram';
import os from 'node:os';

export const DISCOVERY_PORT = 4748;
const BROADCAST_INTERVAL_MS = 2500;

let socket: dgram.Socket | null = null;
let interval: NodeJS.Timeout | null = null;

function getLanIpv4(): string {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('100.')) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function buildPayload(port: number) {
  return Buffer.from(
    JSON.stringify({
      type: 'sonora-core',
      name: `Sonora (${os.hostname()})`,
      host: getLanIpv4(),
      port,
      version: '1.1.0',
    })
  );
}

export function startDiscoveryBeacon(corePort: number): void {
  if (socket) return;
  try {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });

    s.on('error', () => {
      // Never crash Sonora Core if UDP 4748 is blocked or busy
      stopDiscoveryBeacon();
    });

    s.on('message', (msg, rinfo) => {
      try {
        const text = msg.toString('utf8').trim();
        if (!text.startsWith('{')) return;
        const parsed = JSON.parse(text);
        if (parsed?.type === 'sonora-discover') {
          const payload = buildPayload(corePort);
          s.send(payload, rinfo.port, rinfo.address);
        }
      } catch {
        // ignore malformed packets
      }
    });

    s.bind(DISCOVERY_PORT, () => {
      try {
        s.setBroadcast(true);
      } catch {
        // ignore
      }
      const sendBeacon = () => {
        if (!socket) return;
        const payload = buildPayload(corePort);
        try {
          socket.send(payload, DISCOVERY_PORT, '255.255.255.255');
        } catch {
          // ignore
        }
      };
      sendBeacon();
      interval = setInterval(sendBeacon, BROADCAST_INTERVAL_MS);
    });

    socket = s;
  } catch {
    stopDiscoveryBeacon();
  }
}

export function stopDiscoveryBeacon(): void {
  if (interval) {
    clearInterval(interval);
    interval = null;
  }
  if (socket) {
    try {
      socket.close();
    } catch {
      // ignore
    }
    socket = null;
  }
}
