import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ARTWORK_DIR, getDb, closeDb, getSetting, setSetting } from './db/index.js';
import { normalizeGenres } from './library/genreNormalizer.js';
import { registerApiRoutes } from './api/routes.js';
import { ZoneManager } from './zones/zoneManager.js';
import { setScanProgressListener, startFolderWatcher, stopFolderWatcher } from './library/scanner.js';
import { setAnalysisProgressListener } from './library/analyzer.js';
import { setEnrichProgressListener } from './metadata/batchEnricher.js';
import { onMetadataUpdated } from './metadata/metadataEvents.js';
import { sendspinBridge } from './integrations/sendspinBridge.js';
import { startDiscoveryBeacon, stopDiscoveryBeacon } from './network/discovery.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.SONORA_PORT || 4747);
const HOST = process.env.SONORA_HOST || '0.0.0.0';

async function main() {
  getDb();

  const app = Fastify({ logger: false, bodyLimit: 5 * 1024 * 1024 });
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      try {
        const u = new URL(origin);
        const h = u.hostname.toLowerCase();
        const isLocal =
          h === 'localhost' ||
          h === '127.0.0.1' ||
          h === '[::1]' ||
          h === '::1' ||
          h.startsWith('192.168.') ||
          h.startsWith('10.') ||
          h.startsWith('100.') ||
          /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
          h.endsWith('.ts.net') ||
          h.endsWith('.local');
        return cb(null, isLocal);
      } catch {
        return cb(null, false);
      }
    },
  });
  await app.register(websocket);

  // Serve cached album/artist artwork with revalidation so clients always see fresh enriched images
  fs.mkdirSync(ARTWORK_DIR, { recursive: true });
  await app.register(fastifyStatic, {
    root: ARTWORK_DIR,
    prefix: '/artwork/',
    decorateReply: false,
    cacheControl: true,
    maxAge: 0,
    etag: true,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    },
  });

  // WebSocket hub
  const wsClients = new Set<any>();
  const broadcast = (type: string, data: any) => {
    const msg = JSON.stringify({ type, data });
    for (const sock of wsClients) {
      try {
        if (sock.readyState === 1) sock.send(msg);
      } catch {
        wsClients.delete(sock);
      }
    }
  };

  const zoneManager = new ZoneManager();
  zoneManager.setPort(PORT);
  zoneManager.init();
  zoneManager.on('state', (zones) => broadcast('zones', zones));

  setScanProgressListener((progress) => broadcast('scan', progress));
  setAnalysisProgressListener((progress) => broadcast('analysis', progress));
  setEnrichProgressListener((progress) => broadcast('enrichment', progress));
  onMetadataUpdated((evt) => broadcast('metadata_updated', evt));

  app.register(async (wsApp) => {
    wsApp.get('/ws', { websocket: true }, (socket) => {
      wsClients.add(socket);
      socket.send(JSON.stringify({ type: 'zones', data: zoneManager.listZones() }));
      socket.on('close', () => wsClients.delete(socket));
    });

    wsApp.get('/ws/bridge', { websocket: true }, (socket) => {
      let bridgeId: string | null = null;
      socket.on('message', (raw: any) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'register' && msg.id) {
            bridgeId = String(msg.id);
            zoneManager.registerBridge(bridgeId, msg.name || bridgeId, socket, {
              platform: msg.platform,
              audioDevice: msg.audioDevice,
            });
            socket.send(JSON.stringify({ type: 'registered', id: bridgeId }));
          } else if (bridgeId) {
            zoneManager.handleBridgeMessage(bridgeId, msg);
          }
        } catch {
          // ignore malformed bridge message
        }
      });
      socket.on('close', () => {
        if (bridgeId) zoneManager.unregisterBridge(bridgeId);
      });
    });
  });

  registerApiRoutes(app, zoneManager, PORT);

  // Serve built React PWA (web/dist)
  const webDist = process.env.SONORA_WEB_DIR || path.resolve(__dirname, '../../web/dist');
  if (fs.existsSync(webDist)) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      decorateReply: true,
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/artwork/')) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  await app.listen({ port: PORT, host: HOST });
  console.log(`Sonora Core listening on http://127.0.0.1:${PORT} (LAN/Tailscale enabled)`);
  startDiscoveryBeacon(PORT);

  setTimeout(() => {
    try {
      if (getSetting('genres_normalized_v2', '') !== 'true') {
        const res = normalizeGenres();
        setSetting('genres_normalized_v2', 'true');
        console.log(`[Sonora Core] Normalized genres: ${res.beforeCount} -> ${res.afterCount} (${res.remappedLinks} links remapped)`);
      }
      startFolderWatcher();
      sendspinBridge.start();
    } catch {
      // ignore watcher/bridge errors on startup
    }
  }, 1500);

  const shutdown = () => {
    stopDiscoveryBeacon();
    stopFolderWatcher();
    sendspinBridge.stop();
    zoneManager.destroy();
    closeDb();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Sonora Core failed to start:', err);
  process.exit(1);
});
