import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { getDb, getSetting, setSetting, rebuildFtsIndex, ARTWORK_DIR, DATA_DIR, DB_PATH } from '../db/index.js';
import { runLibraryScan, getScanProgress } from '../library/scanner.js';
import { getAnalysisProgress, enqueueMissingAnalysis, enqueueTrackAnalysis } from '../library/analyzer.js';
import { fuzzyMatchScore } from '../library/fuzzySearch.js';
import { formatPlaylistCsv, formatPlaylistM3u8 } from '../library/exportFormat.js';
import { getAlbumVersions } from '../library/albumVersions.js';
import { getComposerWorks, listClassicalComposers } from '../library/classicalCatalog.js';
import { validateListenBrainzToken } from '../integrations/scrobbler.js';
import { BUILTIN_AUTOEQ_PRESETS, parseAutoEqTxt } from '../audio/autoeqPresets.js';
import { buildLavfiFilterChain, buildResampleFilter, computeFrequencyResponse } from '../audio/dspEngine.js';
import { getEffectiveHardwareProfile, getHardwareDiagnostics } from '../system/hardwareProfile.js';
import { ZoneManager } from '../zones/zoneManager.js';
import { enrichAlbum, enrichArtist, fetchTrackLyrics, cleanSpamCredits } from '../metadata/enricher.js';
import { emitMetadataUpdated } from '../metadata/metadataEvents.js';
import {
  listLanguages,
  getLanguageBundle,
  translateLanguageOnce,
  selectActiveLanguage,
  deleteCachedLanguage,
} from '../i18n/translations.js';
import { saveEnrichmentSnapshot, restoreEnrichmentSnapshot } from '../metadata/enrichmentBackup.js';
import { saveTrackLyrics } from '../metadata/lyricsService.js';
import { startBatchEnrichment, stopBatchEnrichment, getBatchEnrichStatus } from '../metadata/batchEnricher.js';
import { fetchAllMissingCovers, fetchAllMissingArtistImages } from '../metadata/coverFetcher.js';
import { AI_PROVIDERS, generateAlbumEditorialReview, testLlmConnection } from '../metadata/aiEditorial.js';
import {
  getDirectStreamingStatus,
  YTDLP_BINARY,
  ytSearch,
  ytResolveStreamUrl,
  saveSpotifyClientId,
  getSpotifyAuthUrl,
  handleSpotifyCallback,
  spotifySearch,
  spotifyUserPlaylists,
  spotifyPlaylistTracks,
} from '../integrations/directStreaming.js';
import {
  detectLocalPlex,
  getPlexArtUrl,
  getPlexConfig,
  getPlexLibraryCounts,
  getPlexStreamUrl,
  pollPlexPin,
  removePlexLibrary,
  requestPlexPin,
  savePlexConfig,
  syncPlexMusicLibrary,
  testPlexConnection,
} from '../integrations/plexClient.js';
import { applyRadioFeedback, generateDailyMixes, pickNextRadioTrack } from '../radio/sonoraRadio.js';
import {
  getAlbumRecommendations,
  getArtistRecommendations,
  getTrackRecommendations,
  getHomeRecommendations,
} from '../radio/recommendations.js';
import { normalizeGenres } from '../library/genreNormalizer.js';
import {
  getMaStatus,
  saveMaConfig,
  maSearch,
  maLibraryItems,
  maAlbumTracks,
  maPlaylistTracks,
  maListPlayers,
  maPlayMedia,
  maPlayerCmd,
  fetchMaImage,
} from '../integrations/musicAssistant.js';
import { sendspinBridge, SENDSPIN_CLIENT_ID } from '../integrations/sendspinBridge.js';
import {
  getCurrentVersion,
  checkForUpdates,
  getUpdateDownloadStatus,
  startUpdateDownload,
} from '../system/updater.js';

function getNetworkUrls(port: number) {
  const urls: Array<{ label: string; url: string }> = [{ label: 'Localhost', url: `http://127.0.0.1:${port}` }];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        if (net.address.startsWith('100.')) {
          urls.push({ label: `Tailscale (${name})`, url: `http://${net.address}:${port}` });
        } else {
          urls.push({ label: `LAN (${name})`, url: `http://${net.address}:${port}` });
        }
      }
    }
  }
  return urls;
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.flac': return 'audio/flac';
    case '.mp3': return 'audio/mpeg';
    case '.wav': return 'audio/wav';
    case '.m4a':
    case '.alac': return 'audio/mp4';
    case '.ogg': return 'audio/ogg';
    case '.opus': return 'audio/opus';
    case '.aiff':
    case '.aif': return 'audio/aiff';
    default: return 'application/octet-stream';
  }
}

export function registerApiRoutes(app: FastifyInstance, zoneManager: ZoneManager, port: number) {
  const SECRET_SETTING_KEYS = new Set([
    'ai_api_key',
    'ma_token',
    'freellm_key',
    'spotify_access_token',
    'spotify_refresh_token',
    'plex_token',
    'listenbrainz_token',
    'lastfm_api_secret',
    'lastfm_session_key',
    'lastfm_api_key',
    'party_mode_pin_hash',
  ]);

  // Health
  app.get('/api/health', async () => ({
    status: 'ok',
    name: 'Sonora Core',
    version: getCurrentVersion(),
    networkUrls: getNetworkUrls(port),
    scan: getScanProgress(),
    analysis: getAnalysisProgress(),
  }));

  // Updates (GitHub Releases)
  app.get('/api/updates/check', async (req) => {
    const query = (req.query as any) || {};
    const force = query.force === '1' || query.force === 'true';
    const info = await checkForUpdates(force);
    return {
      ...info,
      autoCheckEnabled: getSetting('check_updates', 'true') !== 'false',
    };
  });

  app.get('/api/updates/status', async () => getUpdateDownloadStatus());

  app.post('/api/updates/download', async () => startUpdateDownload());

  // Library stats
  app.get('/api/library/stats', async () => {
    const db = getDb();
    const albums = (db.prepare('SELECT COUNT(*) as c FROM albums').get() as any).c;
    const artists = (db.prepare('SELECT COUNT(DISTINCT ar.id) as c FROM artists ar JOIN albums al ON al.artist_id = ar.id').get() as any).c;
    const totalArtistsAll = (db.prepare('SELECT COUNT(*) as c FROM artists').get() as any).c;
    const tracks = (db.prepare('SELECT COUNT(*) as c FROM tracks').get() as any).c;
    const totalHours = (db.prepare('SELECT COALESCE(SUM(duration_sec), 0) / 3600.0 as h FROM tracks').get() as any).h;
    const hiresAlbums = (db.prepare('SELECT COUNT(*) as c FROM albums WHERE is_hires = 1').get() as any).c;
    const dsdAlbums = (db.prepare('SELECT COUNT(*) as c FROM albums WHERE is_dsd = 1').get() as any).c;
    const losslessTracks = (db.prepare('SELECT COUNT(*) as c FROM tracks WHERE is_lossless = 1').get() as any).c;
    const unsupportedIso = (db.prepare('SELECT COUNT(*) as c FROM unsupported_files').get() as any).c;
    const folders = db.prepare('SELECT * FROM watched_folders ORDER BY id').all();
    const withReview = (db.prepare("SELECT COUNT(*) as c FROM albums WHERE review_es IS NOT NULL OR review_en IS NOT NULL OR COALESCE(review_i18n_json, '{}') != '{}'").get() as any).c;
    const withBio = (db.prepare("SELECT COUNT(*) as c FROM artists WHERE bio_es IS NOT NULL OR bio_en IS NOT NULL OR COALESCE(bio_i18n_json, '{}') != '{}'").get() as any).c;
    const withArtistImg = (db.prepare('SELECT COUNT(*) as c FROM artists WHERE image_path IS NOT NULL').get() as any).c;
    const withLyrics = (db.prepare('SELECT COUNT(*) as c FROM tracks WHERE lyrics_lrc IS NOT NULL OR lyrics_plain IS NOT NULL').get() as any).c;
    const creditsCount = (db.prepare('SELECT COUNT(*) as c FROM credits').get() as any).c;
    const pendingEnrichAlbums = (db.prepare('SELECT COUNT(*) as c FROM albums WHERE enriched_at IS NULL').get() as any).c;
    const pendingEnrichArtists = (
      db
        .prepare(
          "SELECT COUNT(DISTINCT ar.id) as c FROM artists ar JOIN albums al ON al.artist_id = ar.id WHERE ar.enriched_at IS NULL AND ar.name != 'Unknown Artist'"
        )
        .get() as any
    ).c;
    const pendingDeepAlbums = (db.prepare('SELECT COUNT(*) as c FROM albums WHERE deep_enriched_at IS NULL').get() as any).c;
    return {
      albums,
      artists,
      totalArtistsAll,
      tracks,
      totalHours: Number(totalHours.toFixed(1)),
      hiresAlbums,
      dsdAlbums,
      losslessTracks,
      unsupportedIso,
      folders,
      metadataCoverage: {
        albumsWithReview: withReview,
        artistsWithBio: withBio,
        artistsWithImage: withArtistImg,
        tracksWithLyrics: withLyrics,
        creditsCount,
        pendingEnrichAlbums,
        pendingEnrichArtists,
        pendingDeepAlbums,
      },
      scan: getScanProgress(),
      analysis: getAnalysisProgress(),
      enrichment: getBatchEnrichStatus(),
    };
  });

  // Trigger scan
  app.post('/api/library/scan', async (req) => {
    const body = (req.body as any) || {};
    const maxFiles = typeof body.maxFiles === 'number' ? body.maxFiles : undefined;
    // Start async so UI doesn't block
    runLibraryScan(undefined, maxFiles)
      .then(() => {
        if (getSetting('auto_analyze', 'true') === 'true') {
          enqueueMissingAnalysis(250);
        }
      })
      .catch(() => {});
    return { started: true, scan: getScanProgress() };
  });

  app.post('/api/library/analyze', async (req) => {
    const body = (req.body as any) || {};
    enqueueMissingAnalysis(body.limit || 200);
    return { started: true, analysis: getAnalysisProgress() };
  });

  app.get('/api/library/unsupported', async () => {
    const db = getDb();
    return db.prepare('SELECT * FROM unsupported_files ORDER BY file_path').all();
  });

  // Watched folders management
  app.post('/api/library/folders', async (req, reply) => {
    const { path: folderPath } = (req.body as { path?: string }) || {};
    const trimmed = String(folderPath || '').trim();
    if (!trimmed) return reply.code(400).send({ error: 'Path required' });
    let isValidDir = false;
    try {
      isValidDir = fs.existsSync(trimmed) && fs.statSync(trimmed).isDirectory();
    } catch {
      isValidDir = false;
    }
    if (!isValidDir) {
      return reply.code(400).send({ error: 'Folder does not exist or is not accessible' });
    }
    const db = getDb();
    db.prepare('INSERT OR IGNORE INTO watched_folders (path, enabled) VALUES (?, 1)').run(trimmed);
    return db.prepare('SELECT * FROM watched_folders ORDER BY id').all();
  });

  app.delete('/api/library/folders/:id', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const { id } = req.params as { id: string };
    const db = getDb();
    db.prepare('DELETE FROM watched_folders WHERE id = ?').run(Number(id));
    return { ok: true };
  });

  // Albums + Focus filters
  app.get('/api/albums', async (req) => {
    const q = req.query as Record<string, string>;
    const db = getDb();
    const where: string[] = [];
    const params: any[] = [];

    if (q.format) {
      where.push('UPPER(a.primary_codec) LIKE ?');
      params.push(`%${q.format.toUpperCase()}%`);
    }
    if (q.hires === '1') where.push('a.is_hires = 1');
    if (q.dsd === '1') where.push('a.is_dsd = 1');
    if (q.lossless === '1') where.push('a.is_lossless = 1');
    if (q.favorite === '1') where.push('a.is_favorite = 1');
    if (q.unplayed === '1') where.push('a.play_count = 0');
    if (q.minDr) {
      const minDr = parseFloat(q.minDr);
      if (Number.isFinite(minDr) && minDr > 0) {
        where.push('a.dynamic_range IS NOT NULL AND a.dynamic_range >= ?');
        params.push(minDr);
      }
    }
    if (q.decade) {
      const start = parseInt(q.decade, 10);
      if (start >= 1900 && start <= 2030) {
        where.push('a.year >= ? AND a.year <= ?');
        params.push(start, start + 9);
      }
    }
    if (q.genre) {
      where.push(
        'EXISTS (SELECT 1 FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = a.id AND g.name = ?)'
      );
      params.push(q.genre);
    }
    if (q.label) {
      where.push('LOWER(a.label) = LOWER(?)');
      params.push(q.label);
    }
    if (q.mood) {
      where.push('LOWER(COALESCE(a.moods_json, \'\')) LIKE ?');
      params.push(`%${q.mood.toLowerCase()}%`);
    }
    if (q.studio) {
      where.push('LOWER(COALESCE(a.recording_studio, \'\')) LIKE ?');
      params.push(`%${q.studio.toLowerCase()}%`);
    }
    if (q.creditPerson) {
      where.push('EXISTS (SELECT 1 FROM credits c WHERE c.album_id = a.id AND LOWER(c.person_name) = LOWER(?))');
      params.push(q.creditPerson);
    }
    if (q.search) {
      where.push('(a.title LIKE ? OR a.album_artist LIKE ?)');
      params.push(`%${q.search}%`, `%${q.search}%`);
    }
    if (q.source && q.source !== 'all') {
      if (q.source === 'local') {
        where.push("COALESCE(a.source, 'local') = 'local'");
      } else if (q.source === 'plex') {
        where.push("a.source = 'plex'");
      } else if (q.source === 'streaming') {
        where.push("a.source IN ('ytmusic', 'spotify', 'music_assistant')");
      } else {
        where.push('a.source = ?');
        params.push(q.source);
      }
    }

    let orderBy = 'a.added_at DESC';
    switch (q.sort) {
      case 'artist': orderBy = 'a.album_artist ASC, a.year ASC'; break;
      case 'title': orderBy = 'a.title ASC'; break;
      case 'year_desc': orderBy = 'COALESCE(a.year, 0) DESC, a.title ASC'; break;
      case 'year_asc': orderBy = 'COALESCE(a.year, 9999) ASC, a.title ASC'; break;
      case 'plays': orderBy = 'a.play_count DESC, a.title ASC'; break;
      case 'recent_played': orderBy = 'a.last_played_at IS NULL, a.last_played_at DESC'; break;
    }

    const limit = Math.min(500, Math.max(1, parseInt(q.limit || '120', 10)));
    const offset = Math.max(0, parseInt(q.offset || '0', 10));
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT a.*,
                (SELECT GROUP_CONCAT(g.name, ', ') FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = a.id) as genres
         FROM albums a
         ${whereSql}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    const total = (db.prepare(`SELECT COUNT(*) as c FROM albums a ${whereSql}`).get(...params) as any).c;
    return { items: rows, total };
  });

  // Album detail (tracks + grouped credits + similar)
  app.get('/api/albums/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const albumId = Number(id);
    const db = getDb();
    const album = db
      .prepare(
        `SELECT a.*, ar.bio_es as artist_bio_es, ar.image_path as artist_image_path,
                (SELECT GROUP_CONCAT(g.name, ', ') FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = a.id) as genres
         FROM albums a
         LEFT JOIN artists ar ON ar.id = a.artist_id
         WHERE a.id = ?`
      )
      .get(albumId) as any;

    if (!album) return reply.code(404).send({ error: 'Album not found' });

    const tracks = db
      .prepare('SELECT * FROM tracks WHERE album_id = ? ORDER BY disc_number ASC, track_number ASC, title ASC')
      .all(albumId);

    const rawCredits = db
      .prepare(
        `SELECT MIN(id) as id, person_name, role_name, role_category, source, COUNT(*) as appearances
         FROM credits WHERE album_id = ?
         GROUP BY person_name, role_name, role_category
         ORDER BY role_category, role_name, person_name`
      )
      .all(albumId) as any[];

    const creditsByCategory: Record<string, any[]> = {
      Performer: [],
      Composer: [],
      Production: [],
      Ensemble: [],
      Conductor: [],
    };
    for (const cr of rawCredits) {
      if (!creditsByCategory[cr.role_category]) creditsByCategory[cr.role_category] = [];
      creditsByCategory[cr.role_category].push(cr);
    }

    const trackCreditRows = db
      .prepare(
        `SELECT track_id, person_name, role_name, role_category
         FROM credits
         WHERE album_id = ? AND track_id IS NOT NULL
         ORDER BY CASE role_category WHEN 'Composer' THEN 1 WHEN 'Production' THEN 2 WHEN 'Conductor' THEN 3 WHEN 'Performer' THEN 4 ELSE 5 END, person_name`
      )
      .all(albumId) as Array<{ track_id: number; person_name: string; role_name: string; role_category: string }>;
    const trackCredits: Record<number, Array<{ person_name: string; role_name: string; role_category: string }>> = {};
    for (const row of trackCreditRows) {
      if (!trackCredits[row.track_id]) trackCredits[row.track_id] = [];
      const exists = trackCredits[row.track_id].some(
        (c) => c.person_name === row.person_name && c.role_name === row.role_name
      );
      if (!exists) {
        trackCredits[row.track_id].push({
          person_name: row.person_name,
          role_name: row.role_name,
          role_category: row.role_category,
        });
      }
    }

    const similar = getAlbumRecommendations(albumId, 6);
    const versions = getAlbumVersions(db, albumId);

    // Non-blocking auto-enrich if not enriched yet
    if (!album.enriched_at && getSetting('auto_enrich', 'true') === 'true') {
      setImmediate(() => {
        enrichAlbum(albumId).catch(() => {});
      });
    }

    return { album, tracks, creditsByCategory, trackCredits, similar, versions };
  });

  app.get('/api/albums/:id/versions', async (req, reply) => {
    const albumId = Number((req.params as any).id);
    if (!Number.isInteger(albumId) || albumId <= 0) {
      return reply.code(400).send({ error: 'Invalid album id' });
    }
    const db = getDb();
    const exists = db.prepare('SELECT id FROM albums WHERE id = ?').get(albumId);
    if (!exists) return reply.code(404).send({ error: 'Album not found' });
    return { versions: getAlbumVersions(db, albumId) };
  });

  app.get('/api/classical/composers', async (req) => {
    const db = getDb();
    const q = String((req.query as any)?.q || '').trim();
    return { composers: listClassicalComposers(db, q) };
  });

  app.get('/api/classical/composers/:name/works', async (req, reply) => {
    const db = getDb();
    const rawName = String((req.params as any)?.name || '').trim();
    let composerName = rawName;
    try {
      composerName = decodeURIComponent(rawName);
    } catch {
      // keep raw
    }
    if (!composerName) return reply.code(400).send({ error: 'Composer name required' });
    return getComposerWorks(db, composerName);
  });

  app.post('/api/albums/:id/credits', async (req, reply) => {
    const albumId = Number((req.params as any).id);
    const body = (req.body as {
      person_name?: string;
      role_name?: string;
      role_category?: string;
      track_id?: number | null;
    }) || {};
    const personName = String(body.person_name || '').trim();
    const roleName = String(body.role_name || '').trim();
    const allowedCats = new Set(['Performer', 'Composer', 'Production', 'Ensemble', 'Conductor']);
    const roleCategory = allowedCats.has(String(body.role_category || '')) ? String(body.role_category) : 'Performer';
    if (!personName || !roleName) return reply.code(400).send({ error: 'person_name and role_name required' });

    const db = getDb();
    const exists = db.prepare('SELECT id FROM albums WHERE id = ?').get(albumId);
    if (!exists) return reply.code(404).send({ error: 'Album not found' });

    const info = db
      .prepare(
        `INSERT OR IGNORE INTO credits (album_id, track_id, person_name, role_name, role_category, source)
         VALUES (?, ?, ?, ?, ?, 'manual')`
      )
      .run(albumId, body.track_id ? Number(body.track_id) : null, personName, roleName, roleCategory);
    emitMetadataUpdated({ kind: 'album', id: albumId });
    return { ok: true, id: Number(info.lastInsertRowid) };
  });

  app.delete('/api/credits/:id', async (req) => {
    const creditId = Number((req.params as any).id);
    const db = getDb();
    db.prepare('DELETE FROM credits WHERE id = ?').run(creditId);
    emitMetadataUpdated({ kind: 'batch' });
    return { ok: true };
  });

  app.patch('/api/albums/:id', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const albumId = Number((req.params as any).id);
    const body = (req.body as Record<string, any>) || {};
    const db = getDb();
    const existing = db.prepare('SELECT id FROM albums WHERE id = ?').get(albumId);
    if (!existing) return reply.code(404).send({ error: 'Album not found' });

    const allowed = [
      'title',
      'album_artist',
      'year',
      'label',
      'catalog_number',
      'review_es',
      'review_source',
      'release_type',
      'cover_path',
      'recording_studio',
      'country',
      'personal_notes',
    ];
    const sets: string[] = [];
    const params: any[] = [];
    for (const key of allowed) {
      if (key in body) {
        sets.push(`${key} = ?`);
        params.push(body[key] === '' ? null : body[key]);
      }
    }
    if (Array.isArray(body.personal_links)) {
      sets.push('personal_links_json = ?');
      params.push(JSON.stringify(body.personal_links));
    }
    if (Array.isArray(body.moods)) {
      sets.push('moods_json = ?');
      params.push(JSON.stringify(body.moods));
    }
    if (sets.length > 0) {
      db.prepare(`UPDATE albums SET ${sets.join(', ')} WHERE id = ?`).run(...params, albumId);
    }
    if (typeof body.genres === 'string') {
      db.prepare('DELETE FROM album_genres WHERE album_id = ?').run(albumId);
      const tokens = body.genres.split(/[,;/|]+/).map((g: string) => g.trim()).filter(Boolean);
      for (const g of tokens) {
        db.prepare('INSERT OR IGNORE INTO genres (name) VALUES (?)').run(g);
        const gRow = db.prepare('SELECT id FROM genres WHERE LOWER(name) = LOWER(?)').get(g) as { id: number };
        db.prepare('INSERT OR IGNORE INTO album_genres (album_id, genre_id) VALUES (?, ?)').run(albumId, gRow.id);
      }
    }
    rebuildFtsIndex();
    emitMetadataUpdated({ kind: 'album', id: albumId });
    return db.prepare('SELECT * FROM albums WHERE id = ?').get(albumId);
  });

  app.post('/api/albums/:id/favorite', async (req) => {
    const albumId = Number((req.params as any).id);
    const db = getDb();
    db.prepare('UPDATE albums SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END WHERE id = ?').run(albumId);
    const row = db.prepare('SELECT is_favorite FROM albums WHERE id = ?').get(albumId) as any;
    return { is_favorite: row?.is_favorite ?? 0 };
  });

  // Artists
  app.get('/api/artists', async (req) => {
    const q = req.query as Record<string, string>;
    const db = getDb();
    const limit = Math.min(5000, Math.max(1, parseInt(q.limit || '2000', 10)));
    const search = q.search ? `%${q.search}%` : null;
    const conds: string[] = [];
    const params: any[] = [];
    if (search) {
      conds.push('ar.name LIKE ?');
      params.push(search);
    }
    if (q.source && q.source !== 'all') {
      if (q.source === 'local') {
        conds.push("COALESCE(ar.source, 'local') = 'local'");
      } else if (q.source === 'plex') {
        conds.push("ar.source = 'plex'");
      } else if (q.source === 'streaming') {
        conds.push("ar.source IN ('ytmusic', 'spotify', 'music_assistant')");
      } else {
        conds.push('ar.source = ?');
        params.push(q.source);
      }
    }
    const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const havingSql = search ? '' : 'HAVING album_count > 0';
    const rows = db
      .prepare(
        `SELECT ar.*, COUNT(a.id) as album_count
         FROM artists ar LEFT JOIN albums a ON a.artist_id = ar.id
         ${whereSql}
         GROUP BY ar.id ${havingSql} ORDER BY LOWER(ar.name) ASC LIMIT ?`
      )
      .all(...params, limit);
    return { items: rows };
  });

  app.get('/api/artists/:id', async (req, reply) => {
    const artistId = Number((req.params as any).id);
    const db = getDb();
    const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId) as any;
    if (!artist) return reply.code(404).send({ error: 'Artist not found' });

    const albums = db.prepare('SELECT * FROM albums WHERE artist_id = ? ORDER BY COALESCE(year, 9999) ASC').all(artistId);
    const appearsOn = db
      .prepare(
        `SELECT DISTINCT a.*, c.role_name, c.role_category
         FROM credits c JOIN albums a ON a.id = c.album_id
         WHERE LOWER(c.person_name) = LOWER(?) AND COALESCE(a.artist_id, -1) != ?
         LIMIT 24`
      )
      .all(artist.name, artistId);

    const topTracks = db
      .prepare(
        `SELECT t.*, a.title as album_title, a.cover_path, a.format_summary
         FROM tracks t LEFT JOIN albums a ON a.id = t.album_id
         WHERE t.artist_id = ?
         ORDER BY t.play_count DESC, t.title ASC LIMIT 12`
      )
      .all(artistId);

    const relations = db
      .prepare(
        `SELECT related_name, related_artist_id, relation_type, weight
         FROM artist_relations
         WHERE artist_id = ?
         ORDER BY weight DESC, related_name ASC
         LIMIT 30`
      )
      .all(artistId);

    const labels = db
      .prepare(
        `SELECT label, COUNT(*) as album_count
         FROM albums
         WHERE artist_id = ? AND label IS NOT NULL AND TRIM(label) != ''
         GROUP BY label
         ORDER BY album_count DESC, label ASC`
      )
      .all(artistId);

    const keyCollaborators = db
      .prepare(
        `SELECT c.person_name,
                GROUP_CONCAT(DISTINCT c.role_name) as roles,
                c.role_category,
                COUNT(DISTINCT c.album_id) as album_count
         FROM credits c
         JOIN albums a ON a.id = c.album_id
         WHERE a.artist_id = ? AND LOWER(c.person_name) != LOWER(?)
         GROUP BY c.person_name
         ORDER BY album_count DESC,
                  CASE c.role_category WHEN 'Production' THEN 1 WHEN 'Composer' THEN 2 WHEN 'Conductor' THEN 3 ELSE 4 END,
                  c.person_name ASC
         LIMIT 12`
      )
      .all(artistId, artist.name);

    const similarArtists = getArtistRecommendations(artistId, 8);
    if (!artist.enriched_at && getSetting('auto_enrich', 'true') === 'true') {
      setImmediate(() => {
        enrichArtist(artistId).catch(() => {});
      });
    }

    return { artist, albums, appearsOn, topTracks, similarArtists, relations, labels, keyCollaborators };
  });

  app.patch('/api/artists/:id', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const artistId = Number((req.params as any).id);
    const body = (req.body as Record<string, any>) || {};
    const db = getDb();
    const existing = db.prepare('SELECT id FROM artists WHERE id = ?').get(artistId);
    if (!existing) return reply.code(404).send({ error: 'Artist not found' });

    const allowed = ['name', 'bio_es', 'bio_en', 'country', 'born_or_formed', 'personal_notes'];
    const sets: string[] = [];
    const params: any[] = [];
    for (const key of allowed) {
      if (key in body) {
        sets.push(`${key} = ?`);
        params.push(body[key] === '' ? null : body[key]);
      }
    }
    if (Array.isArray(body.personal_links)) {
      sets.push('personal_links_json = ?');
      params.push(JSON.stringify(body.personal_links));
    }
    if (sets.length > 0) {
      db.prepare(`UPDATE artists SET ${sets.join(', ')} WHERE id = ?`).run(...params, artistId);
      rebuildFtsIndex();
      emitMetadataUpdated({ kind: 'artist', id: artistId });
    }
    return db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId);
  });

  // Clickable credits person view (full editorial dossier)
  app.get('/api/credits/:personName', async (req) => {
    const personName = decodeURIComponent((req.params as any).personName);
    const db = getDb();

    const linkedArtist = db
      .prepare(
        `SELECT id, name, image_path, bio_es, bio_en, country, born_or_formed
         FROM artists WHERE LOWER(name) = LOWER(?) LIMIT 1`
      )
      .get(personName) as any;

    const credits = db
      .prepare(
        `SELECT a.id as album_id, a.title as album_title, a.album_artist, a.year, a.cover_path, a.format_summary, a.label,
                c.role_name, c.role_category,
                COUNT(*) as track_count,
                GROUP_CONCAT(DISTINCT t.title) as track_titles
         FROM credits c
         JOIN albums a ON a.id = c.album_id
         LEFT JOIN tracks t ON t.id = c.track_id
         WHERE LOWER(c.person_name) = LOWER(?)
         GROUP BY a.id, c.role_name, c.role_category
         ORDER BY COALESCE(a.year, 0) DESC, a.title ASC`
      )
      .all(personName) as any[];

    const catMap = new Map<string, number>();
    const roleMap = new Map<string, number>();
    const labelMap = new Map<string, number>();
    const seenAlbumLabels = new Set<string>();
    for (const row of credits) {
      catMap.set(row.role_category, (catMap.get(row.role_category) || 0) + 1);
      roleMap.set(row.role_name, (roleMap.get(row.role_name) || 0) + 1);
      if (row.label && String(row.label).trim()) {
        const key = `${row.album_id}:${row.label}`;
        if (!seenAlbumLabels.has(key)) {
          seenAlbumLabels.add(key);
          labelMap.set(row.label, (labelMap.get(row.label) || 0) + 1);
        }
      }
    }

    const rolesSummary = {
      byCategory: Array.from(catMap.entries()).map(([category, count]) => ({ category, count })),
      byRole: Array.from(roleMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([role, count]) => ({ role, count })),
    };

    const labels = Array.from(labelMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, album_count]) => ({ name, album_count }));

    const collaborators = db
      .prepare(
        `SELECT c2.person_name,
                c2.role_category,
                GROUP_CONCAT(DISTINCT c2.role_name) as roles,
                COUNT(DISTINCT c2.album_id) as shared_albums
         FROM credits c1
         JOIN credits c2 ON c1.album_id = c2.album_id AND LOWER(c2.person_name) != LOWER(c1.person_name)
         WHERE LOWER(c1.person_name) = LOWER(?)
         GROUP BY c2.person_name
         ORDER BY shared_albums DESC, c2.person_name ASC
         LIMIT 12`
      )
      .all(personName);

    return { personName, linkedArtist: linkedArtist || null, rolesSummary, credits, collaborators, labels };
  });

  // Explore directory: Credits (Composers, Producers, Musicians, Conductors, Ensembles)
  app.get('/api/explore/credits', async (req) => {
    const q = req.query as Record<string, string>;
    const db = getDb();
    const limit = Math.min(300, Math.max(1, parseInt(q.limit || '120', 10)));
    const offset = Math.max(0, parseInt(q.offset || '0', 10));
    const where: string[] = [];
    const params: any[] = [];

    if (q.category && q.category !== 'all') {
      where.push('c.role_category = ?');
      params.push(q.category);
    }
    if (q.role) {
      where.push('LOWER(c.role_name) LIKE ?');
      params.push(`%${q.role.toLowerCase()}%`);
    }
    if (q.search) {
      where.push('(LOWER(c.person_name) LIKE ? OR LOWER(c.role_name) LIKE ?)');
      params.push(`%${q.search.toLowerCase()}%`, `%${q.search.toLowerCase()}%`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const totalRow = db
      .prepare(`SELECT COUNT(DISTINCT LOWER(c.person_name)) as c FROM credits c ${whereSql}`)
      .get(...params) as { c: number };
    const items = db
      .prepare(
        `SELECT c.person_name,
                GROUP_CONCAT(DISTINCT c.role_name) as roles,
                GROUP_CONCAT(DISTINCT c.role_category) as categories,
                COUNT(DISTINCT c.album_id) as album_count,
                COUNT(c.id) as credit_count,
                ar.id as artist_id,
                ar.image_path
         FROM credits c
         LEFT JOIN artists ar ON LOWER(ar.name) = LOWER(c.person_name)
         ${whereSql}
         GROUP BY LOWER(c.person_name)
         ORDER BY album_count DESC, credit_count DESC, c.person_name ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    const roleWhere = q.category && q.category !== 'all' ? 'WHERE role_category = ?' : '';
    const roleParams = q.category && q.category !== 'all' ? [q.category] : [];
    const topRoles = db
      .prepare(
        `SELECT role_name, COUNT(DISTINCT person_name) as person_count
         FROM credits ${roleWhere}
         GROUP BY role_name
         ORDER BY person_count DESC
         LIMIT 16`
      )
      .all(...roleParams);

    return { items, total: totalRow.c, topRoles };
  });

  // Explore directory: Record Labels
  app.get('/api/explore/labels', async (req) => {
    const q = req.query as Record<string, string>;
    const db = getDb();
    const limit = Math.min(300, Math.max(1, parseInt(q.limit || '120', 10)));
    const offset = Math.max(0, parseInt(q.offset || '0', 10));
    const search = q.search?.trim();
    const whereSql = search
      ? "WHERE a.label IS NOT NULL AND TRIM(a.label) != '' AND LOWER(a.label) LIKE ?"
      : "WHERE a.label IS NOT NULL AND TRIM(a.label) != ''";
    const baseParams = search ? [`%${search.toLowerCase()}%`] : [];
    const totalRow = db
      .prepare(`SELECT COUNT(DISTINCT a.label) as c FROM albums a ${whereSql}`)
      .get(...baseParams) as { c: number };
    const items = db
      .prepare(
        `SELECT a.label as name,
                COUNT(DISTINCT a.id) as album_count,
                COUNT(DISTINCT a.artist_id) as artist_count,
                MIN(a.year) as year_min,
                MAX(a.year) as year_max,
                MAX(a.cover_path) as sample_cover
         FROM albums a
         ${whereSql}
         GROUP BY a.label
         ORDER BY album_count DESC, a.label ASC
         LIMIT ? OFFSET ?`
      )
      .all(...baseParams, limit, offset);
    return { items, total: totalRow.c };
  });

  // Label detail view
  app.get('/api/labels/:name', async (req, reply) => {
    const labelName = decodeURIComponent((req.params as any).name);
    const db = getDb();
    const albums = db
      .prepare(
        `SELECT a.*,
                (SELECT GROUP_CONCAT(g.name, ', ') FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = a.id) as genres
         FROM albums a
         WHERE LOWER(a.label) = LOWER(?)
         ORDER BY COALESCE(a.year, 0) DESC, a.title ASC`
      )
      .all(labelName) as any[];

    if (albums.length === 0) return reply.code(404).send({ error: 'Label not found' });

    const artists = db
      .prepare(
        `SELECT ar.id, ar.name, ar.image_path, COUNT(a.id) as album_count
         FROM albums a
         JOIN artists ar ON ar.id = a.artist_id
         WHERE LOWER(a.label) = LOWER(?)
         GROUP BY ar.id
         ORDER BY album_count DESC, ar.name ASC`
      )
      .all(labelName);

    const keyCredits = db
      .prepare(
        `SELECT c.person_name,
                c.role_category,
                GROUP_CONCAT(DISTINCT c.role_name) as roles,
                COUNT(DISTINCT c.album_id) as album_count
         FROM credits c
         JOIN albums a ON a.id = c.album_id
         WHERE LOWER(a.label) = LOWER(?)
         GROUP BY c.person_name
         ORDER BY album_count DESC, c.person_name ASC
         LIMIT 16`
      )
      .all(labelName);

    const genres = db
      .prepare(
        `SELECT g.name, COUNT(DISTINCT a.id) as album_count
         FROM albums a
         JOIN album_genres ag ON ag.album_id = a.id
         JOIN genres g ON g.id = ag.genre_id
         WHERE LOWER(a.label) = LOWER(?)
         GROUP BY g.id
         ORDER BY album_count DESC
         LIMIT 12`
      )
      .all(labelName);

    const years = albums.map((a) => a.year).filter((y) => typeof y === 'number' && y > 1900) as number[];
    const yearRange = years.length > 0 ? { min: Math.min(...years), max: Math.max(...years) } : null;

    return { label: labelName, albums, artists, keyCredits, genres, yearRange };
  });

  // Tracks list with quality / format Focus filters
  app.get('/api/tracks', async (req) => {
    const q = req.query as Record<string, string>;
    const db = getDb();
    const limit = Math.min(2000, Math.max(1, parseInt(q.limit || '100', 10)));
    const offset = Math.max(0, parseInt(q.offset || '0', 10));
    const where: string[] = [];
    const params: any[] = [];
    if (q.favorite === '1') where.push('t.is_favorite = 1');
    if (q.hires === '1') where.push('t.is_hires = 1');
    if (q.dsd === '1') where.push('t.is_dsd = 1');
    if (q.lossless === '1') where.push('t.is_lossless = 1');
    if (q.hasLyrics === '1') where.push('(t.lyrics_lrc IS NOT NULL OR t.lyrics_plain IS NOT NULL)');
    if (q.format) {
      where.push('UPPER(COALESCE(t.codec, \'\')) LIKE ?');
      params.push(`%${q.format.toUpperCase()}%`);
    }
    if (q.minSampleRate) {
      const sr = parseInt(q.minSampleRate, 10);
      if (sr > 0) {
        where.push('COALESCE(t.sample_rate, 0) >= ?');
        params.push(sr);
      }
    }
    if (q.search) {
      where.push('(t.title LIKE ? OR t.artist_name LIKE ?)');
      params.push(`%${q.search}%`, `%${q.search}%`);
    }
    let orderBy = 't.play_count DESC, t.artist_name ASC, t.title ASC';
    switch (q.sort) {
      case 'sample_rate': orderBy = 'COALESCE(t.sample_rate, 0) DESC, COALESCE(t.bit_depth, 0) DESC, t.title ASC'; break;
      case 'duration': orderBy = 'COALESCE(t.duration_sec, 0) DESC'; break;
      case 'title': orderBy = 't.title ASC'; break;
      case 'artist': orderBy = 't.artist_name ASC, t.title ASC'; break;
      case 'recent': orderBy = 't.added_at DESC'; break;
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const items = db
      .prepare(
        `SELECT t.*, a.title as album_title, a.cover_path, a.year, a.format_summary
         FROM tracks t LEFT JOIN albums a ON a.id = t.album_id
         ${whereSql}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);
    const total = (db.prepare(`SELECT COUNT(*) as c FROM tracks t ${whereSql}`).get(...params) as any).c;
    const formats = db
      .prepare(
        `SELECT UPPER(codec) as format, COUNT(*) as count
         FROM tracks WHERE codec IS NOT NULL AND codec != ''
         GROUP BY UPPER(codec) ORDER BY count DESC LIMIT 12`
      )
      .all();
    return { items, total, formats };
  });

  app.get('/api/tracks/:id', async (req, reply) => {
    const trackId = Number((req.params as any).id);
    const db = getDb();
    const track = db
      .prepare(
        `SELECT t.*, a.title as album_title, a.cover_path, a.year, a.format_summary, a.album_artist, a.label
         FROM tracks t LEFT JOIN albums a ON a.id = t.album_id
         WHERE t.id = ?`
      )
      .get(trackId) as any;
    if (!track) return reply.code(404).send({ error: 'Track not found' });

    const credits = db
      .prepare(
        `SELECT DISTINCT person_name, role_name, role_category, source
         FROM credits
         WHERE track_id = ? OR (album_id = ? AND track_id IS NULL)
         ORDER BY role_category, role_name, person_name`
      )
      .all(trackId, track.album_id || -1);

    const recommendations = getTrackRecommendations(trackId, 10);
    return { track, credits, recommendations };
  });

  app.patch('/api/tracks/:id', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const trackId = Number((req.params as any).id);
    const body = (req.body as Record<string, any>) || {};
    const db = getDb();
    const existing = db.prepare('SELECT id FROM tracks WHERE id = ?').get(trackId);
    if (!existing) return reply.code(404).send({ error: 'Track not found' });

    const allowed = ['title', 'artist_name', 'notes_es', 'bpm', 'musical_key', 'personal_notes'];
    const sets: string[] = [];
    const params: any[] = [];
    for (const key of allowed) {
      if (key in body) {
        sets.push(`${key} = ?`);
        params.push(body[key] === '' ? null : body[key]);
      }
    }
    if (Array.isArray(body.moods)) {
      sets.push('moods_json = ?');
      params.push(JSON.stringify(body.moods));
    }
    if (sets.length > 0) {
      db.prepare(`UPDATE tracks SET ${sets.join(', ')} WHERE id = ?`).run(...params, trackId);
      rebuildFtsIndex();
      emitMetadataUpdated({ kind: 'track', id: trackId });
    }
    return db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId);
  });

  app.get('/api/tracks/:id/lyrics', async (req) => {
    const trackId = Number((req.params as any).id);
    const refresh = (req.query as any)?.refresh === '1';
    return fetchTrackLyrics(trackId, refresh);
  });

  app.put('/api/tracks/:id/lyrics', async (req) => {
    const trackId = Number((req.params as any).id);
    const body = (req.body as any) || {};
    const saved = saveTrackLyrics(trackId, {
      synced: body.synced,
      plain: body.plain,
      source: body.source || 'manual',
    });
    emitMetadataUpdated({ kind: 'track', id: trackId });
    return saved;
  });

  app.post('/api/tracks/:id/favorite', async (req) => {
    const trackId = Number((req.params as any).id);
    const db = getDb();
    db.prepare('UPDATE tracks SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END WHERE id = ?').run(trackId);
    const row = db.prepare('SELECT is_favorite FROM tracks WHERE id = ?').get(trackId) as any;
    return { is_favorite: row?.is_favorite ?? 0 };
  });

  app.post('/api/tracks/:id/analyze', async (req) => {
    const trackId = Number((req.params as any).id);
    enqueueTrackAnalysis(trackId, true);
    return { queued: true };
  });

  // Genres & Decades for Focus bar
  app.get('/api/genres', async () => {
    const db = getDb();
    const genres = db
      .prepare(
        `SELECT g.id, g.name, COUNT(ag.album_id) as album_count
         FROM genres g JOIN album_genres ag ON ag.genre_id = g.id
         GROUP BY g.id ORDER BY album_count DESC, g.name ASC`
      )
      .all();
    const decades = db
      .prepare(
        `SELECT (year / 10) * 10 as decade, COUNT(*) as album_count
         FROM albums WHERE year IS NOT NULL AND year >= 1900
         GROUP BY decade ORDER BY decade DESC`
      )
      .all();
    const formats = db
      .prepare(
        `SELECT UPPER(primary_codec) as format, COUNT(*) as album_count
         FROM albums WHERE primary_codec IS NOT NULL
         GROUP BY UPPER(primary_codec) ORDER BY album_count DESC`
      )
      .all();
    const labels = db
      .prepare(
        `SELECT label as name, COUNT(*) as album_count
         FROM albums
         WHERE label IS NOT NULL AND TRIM(label) != ''
         GROUP BY label
         ORDER BY album_count DESC, label ASC
         LIMIT 20`
      )
      .all();
    const moodRows = db
      .prepare("SELECT moods_json FROM albums WHERE moods_json IS NOT NULL AND moods_json != '[]'")
      .all() as Array<{ moods_json: string }>;
    const moodCounts = new Map<string, number>();
    for (const r of moodRows) {
      try {
        const arr = JSON.parse(r.moods_json);
        if (Array.isArray(arr)) {
          for (const m of arr) {
            const name = String(m || '').trim();
            if (!name) continue;
            moodCounts.set(name, (moodCounts.get(name) || 0) + 1);
          }
        }
      } catch {
        // ignore invalid json
      }
    }
    const moods = Array.from(moodCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([name, album_count]) => ({ name, album_count }));
    return { genres, decades, formats, labels, moods };
  });

  // Playlists
  app.get('/api/playlists', async () => {
    const db = getDb();
    return db
      .prepare(
        `SELECT p.*, COUNT(pt.track_id) as track_count
         FROM playlists p LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
         GROUP BY p.id ORDER BY p.name ASC`
      )
      .all();
  });

  app.get('/api/playlists/:id', async (req, reply) => {
    const id = Number((req.params as any).id);
    const db = getDb();
    const playlist = db.prepare('SELECT * FROM playlists WHERE id = ?').get(id);
    if (!playlist) return reply.code(404).send({ error: 'Playlist not found' });
    const tracks = db
      .prepare(
        `SELECT t.*, a.title as album_title, a.cover_path, a.format_summary
         FROM playlist_tracks pt
         JOIN tracks t ON t.id = pt.track_id
         LEFT JOIN albums a ON a.id = t.album_id
         WHERE pt.playlist_id = ?
         ORDER BY pt.position ASC`
      )
      .all(id);
    return { playlist, tracks };
  });

  app.post('/api/playlists', async (req) => {
    const { name, description, trackIds } = req.body as {
      name: string;
      description?: string;
      trackIds?: number[];
    };
    const db = getDb();
    const info = db.prepare('INSERT INTO playlists (name, description) VALUES (?, ?)').run(name, description || '');
    const playlistId = Number(info.lastInsertRowid);
    if (Array.isArray(trackIds) && trackIds.length > 0) {
      const stmt = db.prepare('INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)');
      trackIds.forEach((tid, idx) => stmt.run(playlistId, tid, idx));
    }
    return db.prepare('SELECT * FROM playlists WHERE id = ?').get(playlistId);
  });

  app.post('/api/playlists/:id/tracks', async (req) => {
    const id = Number((req.params as any).id);
    const { trackId } = req.body as { trackId: number };
    const db = getDb();
    const pos = ((db.prepare('SELECT COALESCE(MAX(position), -1) as m FROM playlist_tracks WHERE playlist_id = ?').get(id) as any).m) + 1;
    db.prepare('INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)').run(id, trackId, pos);
    return { ok: true };
  });

  app.patch('/api/playlists/:id', async (req, reply) => {
    const id = Number((req.params as any).id);
    const { name, description } = (req.body as { name?: string; description?: string }) || {};
    const db = getDb();
    const existing = db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as any;
    if (!existing) return reply.code(404).send({ error: 'Playlist not found' });
    const nextName = typeof name === 'string' && name.trim() ? name.trim() : existing.name;
    const nextDesc = typeof description === 'string' ? description : existing.description;
    db.prepare('UPDATE playlists SET name = ?, description = ? WHERE id = ?').run(nextName, nextDesc, id);
    return db.prepare('SELECT * FROM playlists WHERE id = ?').get(id);
  });

  app.delete('/api/playlists/:id', async (req) => {
    const id = Number((req.params as any).id);
    const db = getDb();
    db.prepare('DELETE FROM playlist_tracks WHERE playlist_id = ?').run(id);
    db.prepare('DELETE FROM playlists WHERE id = ?').run(id);
    return { ok: true };
  });

  app.delete('/api/playlists/:id/tracks/:trackId', async (req) => {
    const id = Number((req.params as any).id);
    const trackId = Number((req.params as any).trackId);
    const db = getDb();
    db.prepare('DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?').run(id, trackId);
    return { ok: true };
  });

  // Bookmarks (saved Focus filters)
  app.get('/api/bookmarks', async () => {
    const db = getDb();
    return db.prepare('SELECT * FROM bookmarks ORDER BY id DESC').all();
  });

  app.post('/api/bookmarks', async (req) => {
    const { name, filters } = req.body as { name: string; filters: any };
    const db = getDb();
    const info = db.prepare('INSERT INTO bookmarks (name, filters_json) VALUES (?, ?)').run(name, JSON.stringify(filters));
    return db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(Number(info.lastInsertRowid));
  });

  app.delete('/api/bookmarks/:id', async (req) => {
    const db = getDb();
    db.prepare('DELETE FROM bookmarks WHERE id = ?').run(Number((req.params as any).id));
    return { ok: true };
  });

  // History
  app.get('/api/history', async () => {
    const db = getDb();
    return db
      .prepare(
        `SELECT h.id, h.played_at, h.zone_id, t.id as track_id, t.title, t.artist_name, t.codec, t.sample_rate, t.bit_depth,
                a.id as album_id, a.title as album_title, a.cover_path
         FROM play_history h
         JOIN tracks t ON t.id = h.track_id
         LEFT JOIN albums a ON a.id = h.album_id
         ORDER BY h.played_at DESC LIMIT 100`
      )
      .all();
  });

  // Global FTS5 Search (Ctrl+K)
  app.get('/api/search', async (req) => {
    const raw = ((req.query as any)?.q || '').trim();
    if (!raw) return { albums: [], artists: [], tracks: [], credits: [] };
    const safe = raw.replace(/['"*^()]/g, ' ').trim();
    if (!safe) return { albums: [], artists: [], tracks: [], credits: [] };
    const ftsQuery = safe
      .split(/\s+/)
      .filter(Boolean)
      .map((tok: string) => `${tok}*`)
      .join(' ');

    const db = getDb();
    try {
      let albums = db
        .prepare(
          `SELECT a.* FROM search_albums sa JOIN albums a ON a.id = sa.album_id
           WHERE search_albums MATCH ? LIMIT 12`
        )
        .all(ftsQuery) as any[];
      let artists = db
        .prepare(
          `SELECT ar.* FROM search_artists sa JOIN artists ar ON ar.id = sa.artist_id
           WHERE search_artists MATCH ? LIMIT 10`
        )
        .all(ftsQuery) as any[];
      let tracks = db
        .prepare(
          `SELECT t.*, a.title as album_title, a.cover_path, a.format_summary
           FROM search_tracks st JOIN tracks t ON t.id = st.track_id
           LEFT JOIN albums a ON a.id = t.album_id
           WHERE search_tracks MATCH ? LIMIT 20`
        )
        .all(ftsQuery) as any[];
      const credits = db
        .prepare(
          `SELECT person_name, role_category, COUNT(DISTINCT album_id) as album_count
           FROM credits WHERE person_name LIKE ?
           GROUP BY person_name, role_category ORDER BY album_count DESC LIMIT 10`
        )
        .all(`%${safe}%`);
      const labels = db
        .prepare(
          `SELECT label as name, COUNT(*) as album_count
           FROM albums
           WHERE label IS NOT NULL AND TRIM(label) != '' AND label LIKE ?
           GROUP BY label ORDER BY album_count DESC LIMIT 8`
        )
        .all(`%${safe}%`);

      let fuzzyUsed = false;
      if (safe.length >= 2 && (albums.length < 3 || artists.length < 3 || tracks.length < 3)) {
        const threshold = safe.length <= 3 ? 0.65 : 0.52;
        if (albums.length < 3) {
          const existingIds = new Set(albums.map((r) => r.id));
          const allAlbums = db.prepare('SELECT id, title, album_artist FROM albums LIMIT 1500').all() as any[];
          const scored = allAlbums
            .filter((r) => !existingIds.has(r.id))
            .map((r) => ({
              id: r.id,
              score: Math.max(
                fuzzyMatchScore(safe, r.title || ''),
                fuzzyMatchScore(safe, r.album_artist || '') * 0.92
              ),
            }))
            .filter((r) => r.score >= threshold)
            .sort((a, b) => b.score - a.score)
            .slice(0, 12 - albums.length);
          if (scored.length > 0) {
            fuzzyUsed = true;
            const ids = scored.map((s) => s.id);
            const rows = db
              .prepare(`SELECT * FROM albums WHERE id IN (${ids.map(() => '?').join(',')})`)
              .all(...ids) as any[];
            const byId = new Map(rows.map((r) => [r.id, r]));
            for (const s of scored) {
              const row = byId.get(s.id);
              if (row) albums.push(row);
            }
          }
        }
        if (artists.length < 3) {
          const existingIds = new Set(artists.map((r) => r.id));
          const allArtists = db.prepare('SELECT id, name FROM artists LIMIT 1500').all() as any[];
          const scored = allArtists
            .filter((r) => !existingIds.has(r.id))
            .map((r) => ({ id: r.id, score: fuzzyMatchScore(safe, r.name || '') }))
            .filter((r) => r.score >= threshold)
            .sort((a, b) => b.score - a.score)
            .slice(0, 10 - artists.length);
          if (scored.length > 0) {
            fuzzyUsed = true;
            const ids = scored.map((s) => s.id);
            const rows = db
              .prepare(`SELECT * FROM artists WHERE id IN (${ids.map(() => '?').join(',')})`)
              .all(...ids) as any[];
            const byId = new Map(rows.map((r) => [r.id, r]));
            for (const s of scored) {
              const row = byId.get(s.id);
              if (row) artists.push(row);
            }
          }
        }
        if (tracks.length < 3) {
          const existingIds = new Set(tracks.map((r) => r.id));
          const allTracks = db
            .prepare('SELECT id, title, artist_name FROM tracks LIMIT 2500')
            .all() as any[];
          const scored = allTracks
            .filter((r) => !existingIds.has(r.id))
            .map((r) => ({
              id: r.id,
              score: Math.max(
                fuzzyMatchScore(safe, r.title || ''),
                fuzzyMatchScore(safe, r.artist_name || '') * 0.9
              ),
            }))
            .filter((r) => r.score >= threshold)
            .sort((a, b) => b.score - a.score)
            .slice(0, 20 - tracks.length);
          if (scored.length > 0) {
            fuzzyUsed = true;
            const ids = scored.map((s) => s.id);
            const rows = db
              .prepare(
                `SELECT t.*, a.title as album_title, a.cover_path, a.format_summary
                 FROM tracks t LEFT JOIN albums a ON a.id = t.album_id
                 WHERE t.id IN (${ids.map(() => '?').join(',')})`
              )
              .all(...ids) as any[];
            const byId = new Map(rows.map((r) => [r.id, r]));
            for (const s of scored) {
              const row = byId.get(s.id);
              if (row) tracks.push(row);
            }
          }
        }
      }

      return { albums, artists, tracks, credits, labels, fuzzyUsed };
    } catch {
      return { albums: [], artists: [], tracks: [], credits: [], labels: [], fuzzyUsed: false };
    }
  });

  // Daily Mixes, Recommendations & Radio
  app.get('/api/daily-mixes', async () => generateDailyMixes());

  app.get('/api/recommendations/home', async () => getHomeRecommendations());
  app.get('/api/albums/:id/recommendations', async (req) => getAlbumRecommendations(Number((req.params as any).id), 8));
  app.get('/api/artists/:id/recommendations', async (req) => getArtistRecommendations(Number((req.params as any).id), 8));
  app.get('/api/tracks/:id/recommendations', async (req) => getTrackRecommendations(Number((req.params as any).id), 10));

  app.post('/api/library/normalize-genres', async () => normalizeGenres());
  app.post('/api/library/clean-credits', async () => {
    const res = cleanSpamCredits();
    emitMetadataUpdated({ kind: 'batch' });
    return res;
  });

  app.post('/api/metadata/snapshot', async () => saveEnrichmentSnapshot());

  app.post('/api/metadata/restore', async () => {
    const res = restoreEnrichmentSnapshot();
    if (res.ok) {
      rebuildFtsIndex();
      emitMetadataUpdated({ kind: 'batch' });
    }
    return res;
  });

  // Onboarding: auto-detect existing music folders with quick audio count
  app.get('/api/onboarding/suggest-folders', async () => {
    const candidates = [
      path.join(os.homedir(), 'Music'),
      'H:\\Music',
      'D:\\Music',
      'E:\\Music',
      '/music',
    ];
    const audioExts = new Set(['.flac', '.mp3', '.wav', '.m4a', '.alac', '.dsf', '.dff', '.ogg', '.opus', '.aiff']);
    const seen = new Set<string>();
    const folders: Array<{ path: string; audioFiles: number; truncated: boolean }> = [];

    const countQuick = (dir: string, limit = 500): { count: number; truncated: boolean } => {
      let count = 0;
      const stack = [dir];
      while (stack.length > 0 && count < limit) {
        const cur = stack.pop()!;
        let entries: fs.Dirent[];
        try {
          entries = fs.readdirSync(cur, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const e of entries) {
          if (e.isDirectory()) {
            stack.push(path.join(cur, e.name));
          } else if (e.isFile() && audioExts.has(path.extname(e.name).toLowerCase())) {
            count++;
            if (count >= limit) return { count, truncated: true };
          }
        }
      }
      return { count, truncated: false };
    };

    for (const raw of candidates) {
      const norm = path.normalize(raw);
      if (seen.has(norm.toLowerCase())) continue;
      seen.add(norm.toLowerCase());
      try {
        if (fs.existsSync(norm) && fs.statSync(norm).isDirectory()) {
          const { count, truncated } = countQuick(norm);
          folders.push({ path: norm, audioFiles: count, truncated });
        }
      } catch {
        // ignore inaccessible paths
      }
    }
    return { folders };
  });

  // Companion Android APK direct download (for QR setup without ADB)
  app.get('/api/companion/download', async (_req, reply) => {
    const candidates = [
      path.resolve(process.cwd(), 'sonora-mobile.apk'),
      path.resolve(process.cwd(), '..', 'sonora-mobile.apk'),
    ];
    const apkPath = candidates.find((p) => fs.existsSync(p));
    if (!apkPath) return reply.code(404).send({ error: 'sonora-mobile.apk not found' });
    const stat = fs.statSync(apkPath);
    reply.header('Content-Type', 'application/vnd.android.package-archive');
    reply.header('Content-Length', stat.size);
    reply.header('Content-Disposition', 'attachment; filename="sonora-mobile.apk"');
    return reply.send(fs.createReadStream(apkPath));
  });

  // Batch Enrichment ($0)
  app.get('/api/enrich/status', async () => getBatchEnrichStatus());

  app.post('/api/enrich/batch', async (req) => {
    const body = (req.body as any) || {};
    startBatchEnrichment({
      artistsLimit: typeof body.artistsLimit === 'number' ? body.artistsLimit : 25,
      albumsLimit: typeof body.albumsLimit === 'number' ? body.albumsLimit : 25,
      lyricsLimit: typeof body.lyricsLimit === 'number' ? body.lyricsLimit : 40,
      includeAiReviews: Boolean(body.includeAiReviews),
      deepCredits: Boolean(body.deepCredits),
    }).catch(() => {});
    return getBatchEnrichStatus();
  });

  app.post('/api/enrich/batch/stop', async () => stopBatchEnrichment());

  app.post('/api/enrich/missing-covers', async () => fetchAllMissingCovers());

  app.post('/api/enrich/missing-artist-images', async () => fetchAllMissingArtistImages());

  app.post('/api/radio/feedback', async (req) => {
    const { trackId, liked } = req.body as { trackId: number; liked: boolean };
    return applyRadioFeedback(trackId, liked);
  });

  app.get('/api/radio/next', async (req) => {
    const seedId = Number((req.query as any)?.seedId);
    return pickNextRadioTrack(seedId);
  });

  // Metadata Enrichment & AI Editorial
  app.post('/api/enrich/album/:id', async (req) => {
    const albumId = Number((req.params as any).id);
    const enriched = await enrichAlbum(albumId, true);
    emitMetadataUpdated({ kind: 'album', id: albumId });
    return { album: enriched };
  });

  app.post('/api/enrich/album/:id/review', async (req) => {
    const albumId = Number((req.params as any).id);
    const result = await generateAlbumEditorialReview(albumId);
    if (!result) {
      return { error: 'No se pudo generar la reseña (verificá que Ollama o FreeLLMAPI esté activo en Settings).' };
    }
    emitMetadataUpdated({ kind: 'album', id: albumId });
    return result;
  });

  app.post('/api/enrich/artist/:id', async (req) => {
    const artistId = Number((req.params as any).id);
    const artist = await enrichArtist(artistId);
    emitMetadataUpdated({ kind: 'artist', id: artistId });
    return { artist };
  });

  // DSP Presets & Curve
  app.get('/api/dsp/presets', async () => {
    const db = getDb();
    const custom = db.prepare('SELECT * FROM dsp_presets ORDER BY name').all();
    return { builtin: BUILTIN_AUTOEQ_PRESETS, custom };
  });

  app.post('/api/dsp/parse-autoeq', async (req) => {
    const { text } = req.body as { text: string };
    return parseAutoEqTxt(text || '');
  });

  app.post('/api/dsp/curve', async (req) => {
    const { bands, sampleRate } = req.body as { bands: any[]; sampleRate?: number };
    return { points: computeFrequencyResponse(bands || [], sampleRate || 48000, 128) };
  });

  // ---- v2.2: FIR Convolution (REW .wav) & Named DSP Profiles ----
  const IR_DIR = path.join(DATA_DIR, 'ir');

  app.get('/api/dsp/convolution', async () => {
    fs.mkdirSync(IR_DIR, { recursive: true });
    const items: Array<{ name: string; path: string; size: number }> = [];
    for (const entry of fs.readdirSync(IR_DIR, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.wav')) continue;
      const full = path.join(IR_DIR, entry.name);
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        size = 0;
      }
      items.push({ name: entry.name, path: full, size });
    }
    return { items };
  });

  app.post('/api/dsp/convolution/upload', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const body = (req.body as { filename?: string; base64?: string }) || {};
    const rawName = String(body.filename || '').trim();
    if (!rawName.toLowerCase().endsWith('.wav')) {
      return reply.code(400).send({ error: 'Solo se aceptan archivos .wav de respuesta al impulso (REW).' });
    }
    const b64 = String(body.base64 || '').replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(b64, 'base64');
    if (buf.length < 44 || buf.length > 15 * 1024 * 1024) {
      return reply.code(400).send({ error: 'Tamaño de archivo .wav inválido (máx. 15 MB).' });
    }
    const riff = buf.subarray(0, 4).toString('ascii');
    const wave = buf.subarray(8, 12).toString('ascii');
    if (riff !== 'RIFF' || wave !== 'WAVE') {
      return reply.code(400).send({ error: 'El archivo no tiene un encabezado RIFF/WAVE válido.' });
    }
    const safeName =
      path.basename(rawName, path.extname(rawName)).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 64) + '.wav';
    fs.mkdirSync(IR_DIR, { recursive: true });
    const target = path.join(IR_DIR, safeName);
    fs.writeFileSync(target, buf);
    return { ok: true, name: safeName, path: target, size: buf.length };
  });

  app.delete('/api/dsp/convolution/:name', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const safeName = path.basename(decodeURIComponent((req.params as any).name || ''));
    if (!safeName.toLowerCase().endsWith('.wav')) return reply.code(400).send({ error: 'Nombre inválido' });
    const target = path.join(IR_DIR, safeName);
    if (fs.existsSync(target)) fs.unlinkSync(target);
    return { ok: true };
  });

  app.get('/api/dsp/profiles', async () => {
    const db = getDb();
    const rows = db.prepare('SELECT id, name, config_json, created_at FROM dsp_presets ORDER BY name ASC').all() as any[];
    return {
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        config: JSON.parse(r.config_json || '{}'),
        created_at: r.created_at,
      })),
    };
  });

  app.post('/api/dsp/profiles', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const body = (req.body as { name?: string; config?: any }) || {};
    const name = String(body.name || '').trim().slice(0, 64);
    if (!name || !body.config) return reply.code(400).send({ error: 'name y config requeridos' });
    const db = getDb();
    db.prepare('INSERT OR REPLACE INTO dsp_presets (name, config_json) VALUES (?, ?)').run(
      name,
      JSON.stringify(body.config)
    );
    const row = db.prepare('SELECT id, name, config_json, created_at FROM dsp_presets WHERE name = ?').get(name) as any;
    return { id: row.id, name: row.name, config: JSON.parse(row.config_json), created_at: row.created_at };
  });

  app.delete('/api/dsp/profiles/:id', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const id = Number((req.params as any).id);
    getDb().prepare('DELETE FROM dsp_presets WHERE id = ?').run(id);
    return { ok: true };
  });

  // ---- v2.2: Party Mode ("Do No Harm"), Volume Limits & Manual DLNA ----
  const hashPartyPin = (pin: string) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
    return `scrypt:${salt}:${derived}`;
  };

  const verifyPartyPin = (pin: string, storedHash: string): boolean => {
    if (!storedHash) return true;
    if (storedHash.startsWith('scrypt:')) {
      const parts = storedHash.split(':');
      if (parts.length !== 3) return false;
      const [, salt, hex] = parts;
      const derived = crypto.scryptSync(pin, salt, 32);
      const expected = Buffer.from(hex, 'hex');
      return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    }
    // Legacy SHA-256 fallback
    const legacy = crypto.createHash('sha256').update(`sonora-party-v1:${pin}`, 'utf8').digest('hex');
    return legacy === storedHash;
  };

  const partyPinAttempts = { count: 0, resetAt: 0 };

  app.get('/api/party-mode', async () => {
    return {
      enabled: getSetting('party_mode_enabled', 'false') === 'true',
      hasPin: Boolean(getSetting('party_mode_pin_hash', '').trim()),
      maxVolume: Number(getSetting('party_mode_max_volume', '75')) || 75,
    };
  });

  app.post('/api/party-mode', async (req, reply) => {
    const body = (req.body as { enabled?: boolean; pin?: string; newPin?: string; maxVolume?: number }) || {};
    const currentlyEnabled = getSetting('party_mode_enabled', 'false') === 'true';
    const storedHash = getSetting('party_mode_pin_hash', '').trim();

    if (currentlyEnabled && body.enabled === false && storedHash) {
      const now = Date.now();
      if (now < partyPinAttempts.resetAt && partyPinAttempts.count >= 5) {
        return reply.code(429).send({ error: 'Too many PIN attempts. Please wait 5 minutes.' });
      }
      if (now >= partyPinAttempts.resetAt) {
        partyPinAttempts.count = 0;
        partyPinAttempts.resetAt = now + 5 * 60 * 1000;
      }
      const provided = String(body.pin || '');
      if (!provided || !verifyPartyPin(provided, storedHash)) {
        partyPinAttempts.count++;
        return reply.code(403).send({ error: 'PIN incorrecto para desactivar Modo Fiesta.' });
      }
      partyPinAttempts.count = 0;
      partyPinAttempts.resetAt = 0;
    }

    if (typeof body.newPin === 'string' && !currentlyEnabled) {
      setSetting('party_mode_pin_hash', body.newPin.trim() ? hashPartyPin(body.newPin.trim()) : '');
    }
    if (typeof body.maxVolume === 'number' && Number.isFinite(body.maxVolume)) {
      const cap = Math.round(Math.max(10, Math.min(100, body.maxVolume)));
      setSetting('party_mode_max_volume', String(cap));
    }
    if (typeof body.enabled === 'boolean') {
      setSetting('party_mode_enabled', body.enabled ? 'true' : 'false');
    }

    emitMetadataUpdated({ kind: 'batch' });
    return {
      enabled: getSetting('party_mode_enabled', 'false') === 'true',
      hasPin: Boolean(getSetting('party_mode_pin_hash', '').trim()),
      maxVolume: Number(getSetting('party_mode_max_volume', '75')) || 75,
    };
  });

  app.post('/api/zones/:id/max-volume', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const { id } = req.params as { id: string };
    const { maxVolume } = (req.body as { maxVolume?: number }) || {};
    const zone = zoneManager.setZoneMaxVolume(id, Number(maxVolume));
    if (!zone) return reply.code(404).send({ error: 'Zone not found' });
    return zone;
  });

  app.post('/api/zones/register-dlna', async (req, reply) => {
    const body = (req.body as { name?: string; location?: string }) || {};
    const name = String(body.name || '').trim();
    const location = String(body.location || '').trim();
    if (!name || !/^https?:\/\//i.test(location)) {
      return reply.code(400).send({ error: 'Ingresá un nombre y una URL http(s) válida del renderer UPnP/DLNA.' });
    }
    const zone = zoneManager.registerManualDlnaZone(name, location);
    return zone;
  });

  // Zones
  app.get('/api/zones', async () => zoneManager.listZones());

  app.post('/api/zones/refresh', async () => {
    zoneManager.refreshLocalDevices();
    return zoneManager.listZones();
  });

  app.post('/api/zones/:id/control', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { action, payload } = req.body as { action: string; payload?: any };
    const zone = await zoneManager.control(id, action, payload || {});
    if (!zone) return reply.code(404).send({ error: 'Zone not found' });
    return zone;
  });

  app.post('/api/zones/:id/dsp', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: DSP bloqueado.' });
    }
    const { id } = req.params as { id: string };
    const dsp = req.body as any;
    const zone = await zoneManager.updateDsp(id, dsp);
    if (!zone) return reply.code(404).send({ error: 'Zone not found' });
    return zone;
  });

  app.post('/api/zones/transfer', async (req, reply) => {
    const { fromZoneId, toZoneId } = req.body as { fromZoneId: string; toZoneId: string };
    const res = await zoneManager.transferZone(fromZoneId, toZoneId);
    if (!res) return reply.code(400).send({ error: 'Transfer failed' });
    return res;
  });

  app.post('/api/zones/group', async (req, reply) => {
    const { leaderId, memberIds } = (req.body as { leaderId?: string; memberIds?: string[] }) || {};
    if (!leaderId || !Array.isArray(memberIds)) {
      return reply.code(400).send({ error: 'leaderId and memberIds[] required' });
    }
    return zoneManager.groupZones(leaderId, memberIds);
  });

  app.post('/api/zones/:id/ungroup', async (req) => {
    const { id } = req.params as { id: string };
    return zoneManager.ungroupZone(id);
  });

  app.post('/api/zones/:id/sync-delay', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { delayMs } = (req.body as { delayMs?: number }) || {};
    const zone = zoneManager.setSyncDelay(id, Number(delayMs) || 0);
    if (!zone) return reply.code(404).send({ error: 'Zone not found' });
    return zone;
  });

  app.post('/api/zones/:id/group-volume', async (req) => {
    const { id } = req.params as { id: string };
    const { volume } = (req.body as { volume?: number }) || {};
    return zoneManager.setGroupVolume(id, Number(volume) ?? 80);
  });

  // Soft 440 Hz verification tone for Onboarding DAC check
  app.post('/api/zones/:id/test-tone', async (req, reply) => {
    const { id } = req.params as { id: string };
    const zone = zoneManager.getZone(id);
    if (!zone) return reply.code(404).send({ error: 'Zone not found' });
    if (zone.type !== 'wasapi') {
      return { ok: true, mode: 'browser', message: 'Zona remota/web: reproducí cualquier track para probar audio.' };
    }
    try {
      await zoneManager.playDirectUrl(zone.id, {
        title: 'Tono de prueba (440 Hz)',
        artist_name: 'Sonora DAC Check',
        album_title: 'Diagnóstico',
        duration_sec: 1,
        streamUrl: 'av://lavfi:sine=frequency=440:duration=0.8,volume=-18dB,afade=t=in:d=0.08,afade=t=out:st=0.65:d=0.15',
        codec: 'PCM',
      });
      return { ok: true, mode: 'wasapi', zoneName: zone.name };
    } catch (err: any) {
      return reply.code(500).send({ error: err?.message || 'No se pudo emitir el tono de prueba' });
    }
  });

  // Audio HTTP Streaming (for Web/PWA, Chromecast & DLNA)
  app.get('/api/stream/:trackId', async (req, reply) => {
    const trackId = Number((req.params as any).trackId);
    const q = req.query as Record<string, string>;
    const db = getDb();
    const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId) as any;
    if (!track) {
      return reply.code(404).send({ error: 'Track not found' });
    }

    const useDsp = q.dsp === '1';
    const forceMp3 = q.format === 'mp3';
    const forCast = q.cast === '1';
    const startSec = Math.max(0, Number(q.start) || 0);
    const isPlex = track.source === 'plex' || String(track.file_path || '').startsWith('plex://');
    const isYtMusic = track.source === 'ytmusic' || String(track.file_path || '').startsWith('ytmusic://');

    let inputSource = String(track.file_path || '');
    if (isPlex) {
      if (!track.external_url) return reply.code(404).send({ error: 'Plex track missing part URL' });
      try {
        inputSource = getPlexStreamUrl(String(track.external_url));
      } catch (err: any) {
        return reply.code(503).send({ error: err?.message || 'Plex not configured' });
      }
    } else if (isYtMusic) {
      if (!track.external_url) return reply.code(404).send({ error: 'YouTube Music track missing URL' });
      try {
        inputSource = await ytResolveStreamUrl(String(track.external_url));
      } catch (err: any) {
        return reply.code(502).send({ error: err?.message || 'Failed to resolve stream URL' });
      }
    } else if (!fs.existsSync(inputSource)) {
      return reply.code(404).send({ error: 'Track file not found' });
    }

    const isDsd = track.is_dsd === 1 || inputSource.toLowerCase().endsWith('.dsf') || inputSource.toLowerCase().endsWith('.dff');
    const needsCastTranscode =
      forCast &&
      (startSec > 0 ||
        isDsd ||
        (track.sample_rate || 0) > 96000 ||
        (track.channels || 2) > 2 ||
        /alac|ape|wv/i.test(track.codec || ''));
    const zone = q.zone ? zoneManager.getZone(q.zone) : undefined;
    const chain = useDsp && zone ? buildLavfiFilterChain(zone.dsp, track) : null;

    // Transcode on the fly if DSD, DSP active, Cast seek/compatibility (>96k/>2ch/ALAC/DSD), or mobile requested MP3 320k
    if (isDsd || forceMp3 || needsCastTranscode || (chain && chain.hasActiveProcessing)) {
      const format = forceMp3 ? 'mp3' : 'flac';
      const args = ['-hide_banner', '-loglevel', 'error', '-thread_queue_size', '4096'];
      if (startSec > 0) {
        args.push('-ss', startSec.toFixed(2));
      }
      args.push('-i', inputSource);

      const useFir = Boolean(
        useDsp &&
          zone?.dsp?.enabled &&
          zone.dsp.convolutionEnabled &&
          zone.dsp.convolutionIrPath &&
          fs.existsSync(zone.dsp.convolutionIrPath)
      );

      const preFilters: string[] = [];
      if (chain && chain.filters.length > 0) {
        preFilters.push(...chain.filters);
      }
      const postFilters: string[] = [];
      if (needsCastTranscode && ((track.sample_rate || 0) > 96000 || isDsd)) {
        postFilters.push(buildResampleFilter(96000, 'auto'));
      }

      if (useFir && zone?.dsp?.convolutionIrPath) {
        args.push('-i', zone.dsp.convolutionIrPath);
        const wet = Math.max(0, Math.min(1, (zone.dsp.convolutionDryWet ?? 100) / 100));
        const dry = Number((1 - wet).toFixed(2));
        const wetFixed = Number(wet.toFixed(2));
        const preChain = preFilters.length > 0 ? `${preFilters.join(',')},` : '';
        const postChain = postFilters.length > 0 ? `,${postFilters.join(',')}` : '';
        const filterGraph =
          wet >= 0.99
            ? `[0:a:0]${preChain}afir=dry=0:wet=10${postChain}[out]`
            : `[0:a:0]${preChain}asplit=2[dry_in][wet_in];[wet_in][1:a]afir=dry=0:wet=10[wet_out];[dry_in]volume=${dry}[dry_s];[wet_out]volume=${wetFixed}[wet_s];[dry_s][wet_s]amix=inputs=2:normalize=0${postChain}[out]`;
        args.push('-filter_complex', filterGraph, '-map', '[out]');
      } else {
        args.push('-vn', '-map', '0:a:0');
        const filters = [...preFilters, ...postFilters];
        if (filters.length > 0) {
          args.push('-af', filters.join(','));
        }
      }

      if (forCast && (track.channels || 2) > 2) {
        args.push('-ac', '2');
      }
      if (format === 'mp3') {
        args.push('-c:a', 'libmp3lame', '-b:a', '320k', '-f', 'mp3', 'pipe:1');
        reply.header('Content-Type', 'audio/mpeg');
      } else {
        const flacLevel = isDsd ? '0' : String(getEffectiveHardwareProfile().lanFlacCompression);
        args.push('-c:a', 'flac', '-compression_level', flacLevel, '-f', 'flac', 'pipe:1');
        reply.header('Content-Type', 'audio/flac');
      }
      const proc = spawn('ffmpeg', args, { windowsHide: true });
      req.raw.on('close', () => proc.kill());
      return reply.send(proc.stdout);
    }

    // Remote proxy stream for Plex / YouTube Music with Range forwarding
    if (isPlex || isYtMusic) {
      const fwdHeaders: Record<string, string> = {};
      if (req.headers.range) fwdHeaders.Range = String(req.headers.range);
      try {
        const upstream = await fetch(inputSource, { headers: fwdHeaders });
        if (!upstream.ok && upstream.status !== 206) {
          return reply.code(upstream.status).send({ error: `Upstream audio HTTP ${upstream.status}` });
        }
        reply.code(upstream.status);
        const ct = upstream.headers.get('content-type');
        const cl = upstream.headers.get('content-length');
        const cr = upstream.headers.get('content-range');
        const ar = upstream.headers.get('accept-ranges');
        if (ct) reply.header('Content-Type', ct);
        if (cl) reply.header('Content-Length', cl);
        if (cr) reply.header('Content-Range', cr);
        if (ar) reply.header('Accept-Ranges', ar);
        if (!upstream.body) return reply.send();
        return reply.send(upstream.body);
      } catch (err: any) {
        const safeUrl = sanitizeUpstreamUrl(inputSource);
        req.log.warn({ upstream: safeUrl, err: err?.message }, 'Upstream audio stream fetch failed');
        return reply.code(502).send({ error: 'Upstream stream error' });
      }
    }

    // Direct Range streaming for bit-exact original file
    const stat = fs.statSync(inputSource);
    const mime = getMimeType(inputSource);
    const range = req.headers.range;

    if (range) {
      const match = range.match(/bytes=(\d+)-(\d*)/);
      const start = match ? parseInt(match[1], 10) : 0;
      const end = match && match[2] ? parseInt(match[2], 10) : stat.size - 1;
      const chunkSize = end - start + 1;
      reply.code(206);
      reply.header('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      reply.header('Accept-Ranges', 'bytes');
      reply.header('Content-Length', chunkSize);
      reply.header('Content-Type', mime);
      return reply.send(fs.createReadStream(inputSource, { start, end }));
    }

    reply.header('Accept-Ranges', 'bytes');
    reply.header('Content-Length', stat.size);
    reply.header('Content-Type', mime);
    return reply.send(fs.createReadStream(track.file_path));
  });

  // Offline Download endpoint (original file or MP3 320k for mobile/ARC)
  app.get('/api/download/:trackId', async (req, reply) => {
    const trackId = Number((req.params as any).trackId);
    const q = req.query as Record<string, string>;
    const quality = q.quality === 'mp3_320' ? 'mp3_320' : 'original';
    const db = getDb();
    const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId) as any;
    if (!track || !fs.existsSync(track.file_path)) {
      return reply.code(404).send({ error: 'Track file not found' });
    }

    const safeName = String(track.title || `track-${trackId}`)
      .replace(/[<>:"/\\|?*]+/g, '_')
      .slice(0, 80);

    if (quality === 'mp3_320') {
      const args = ['-hide_banner', '-loglevel', 'error', '-i', track.file_path, '-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', '320k', '-f', 'mp3', 'pipe:1'];
      const proc = spawn('ffmpeg', args, { windowsHide: true });
      req.raw.on('close', () => proc.kill());
      reply.header('Content-Type', 'audio/mpeg');
      reply.header('Content-Disposition', `attachment; filename="${safeName}.mp3"`);
      return reply.send(proc.stdout);
    }

    const stat = fs.statSync(track.file_path);
    const ext = path.extname(track.file_path) || '.flac';
    reply.header('Content-Type', getMimeType(track.file_path));
    reply.header('Content-Length', stat.size);
    reply.header('Content-Disposition', `attachment; filename="${safeName}${ext}"`);
    return reply.send(fs.createReadStream(track.file_path));
  });

  const sanitizeWinSegment = (s: string, fallback: string) =>
    String(s || fallback)
      .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
      .replace(/\.+$/g, '')
      .trim()
      .slice(0, 80) || fallback;

  // Save tracks directly to configured download_dir on disk
  app.post('/api/downloads/save-to-disk', async (req, reply) => {
    const body = (req.body as { trackIds?: number[]; quality?: 'original' | 'mp3_320' }) || {};
    const trackIds = Array.isArray(body.trackIds) ? body.trackIds.map(Number).filter((n) => n > 0) : [];
    if (trackIds.length === 0) {
      return reply.code(400).send({ error: 'trackIds required' });
    }
    const quality = body.quality === 'mp3_320' ? 'mp3_320' : 'original';
    const downloadDir = getSetting('download_dir', 'D:\\SonoraDownloads').trim() || 'D:\\SonoraDownloads';
    fs.mkdirSync(downloadDir, { recursive: true });

    const db = getDb();
    const files: string[] = [];

    for (const trackId of trackIds) {
      const track = db
        .prepare(
          `SELECT t.id, t.title, t.artist_name, t.track_number, t.file_path, a.title as album_title, a.album_artist
           FROM tracks t LEFT JOIN albums a ON a.id = t.album_id
           WHERE t.id = ?`
        )
        .get(trackId) as any;
      if (!track || !fs.existsSync(track.file_path)) continue;

      const artistFolder = sanitizeWinSegment(track.album_artist || track.artist_name, 'Desconocido');
      const albumFolder = sanitizeWinSegment(track.album_title, 'Singles');
      const targetDir = path.join(downloadDir, artistFolder, albumFolder);
      fs.mkdirSync(targetDir, { recursive: true });

      const trackPrefix = track.track_number ? `${String(track.track_number).padStart(2, '0')} - ` : '';
      const baseName = sanitizeWinSegment(`${trackPrefix}${track.title || `track-${trackId}`}`, `track-${trackId}`);

      if (quality === 'mp3_320') {
        const destPath = path.join(targetDir, `${baseName}.mp3`);
        await new Promise<void>((resolve, reject) => {
          const proc = spawn(
            'ffmpeg',
            ['-hide_banner', '-loglevel', 'error', '-y', '-i', track.file_path, '-c:a', 'libmp3lame', '-b:a', '320k', destPath],
            { windowsHide: true }
          );
          proc.on('error', reject);
          proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
        });
        files.push(destPath);
      } else {
        const ext = path.extname(track.file_path) || '.flac';
        const destPath = path.join(targetDir, `${baseName}${ext}`);
        fs.copyFileSync(track.file_path, destPath);
        files.push(destPath);
      }
    }

    return { ok: true, downloadDir, savedCount: files.length, files };
  });

  app.post('/api/downloads/open-folder', async (_req, reply) => {
    const downloadDir = getSetting('download_dir', 'D:\\SonoraDownloads').trim() || 'D:\\SonoraDownloads';
    try {
      fs.mkdirSync(downloadDir, { recursive: true });
      const proc = spawn('explorer.exe', [downloadDir], { detached: true, stdio: 'ignore' });
      proc.unref();
      return { ok: true, downloadDir };
    } catch (err: any) {
      return reply.code(500).send({ error: err?.message || 'No se pudo abrir la carpeta' });
    }
  });

  // Settings (mask secrets so raw API keys/tokens are never exposed to browser)
  app.get('/api/system/hardware', async () => {
    return getHardwareDiagnostics();
  });

  app.get('/api/settings', async () => {
    const db = getDb();
    const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
    const obj: Record<string, string> = {};
    for (const r of rows) {
      if (SECRET_SETTING_KEYS.has(r.key)) {
        obj[`has_${r.key}`] = r.value && r.value.trim().length > 0 ? 'true' : 'false';
      } else {
        obj[r.key] = r.value;
      }
    }
    return { settings: obj, networkUrls: getNetworkUrls(port) };
  });

  // AI Providers & Connection Tester
  app.get('/api/ai/providers', async () => {
    const isEn = getSetting('ui_language', 'es') === 'en';
    if (!isEn) return { providers: AI_PROVIDERS };
    const enNotes: Record<string, string> = {
      ollama: '100% offline and private on your own PC.',
      freellm: 'Local OpenAI-compatible gateway at http://127.0.0.1:31415/v1.',
      gemini: 'Great quality/cost ratio for editorial reviews (includes a free tier).',
      openai: 'Official OpenAI API (pay-as-you-go).',
      grok: 'Official xAI Grok API (pay-as-you-go).',
      claude: 'Official Anthropic Claude API (pay-as-you-go).',
      custom: 'Any OpenAI-compatible endpoint (OpenRouter, DeepSeek, LM Studio, etc.).',
      off: 'Disable AI editorial reviews (keep free Wikipedia & MusicBrainz metadata).',
    };
    return {
      providers: AI_PROVIDERS.map((p) => ({
        ...p,
        docsNote: enNotes[p.id] || p.docsNote,
      })),
    };
  });
  app.post('/api/ai/test', async () => testLlmConnection());

  // Direct Streaming Integrations (YouTube Music $0 + Spotify PKCE)
  app.get('/api/streaming/direct/status', async () => getDirectStreamingStatus());

  app.get('/api/streaming/yt/search', async (req, reply) => {
    const q = String((req.query as any)?.q || '').trim();
    const limit = Math.min(20, Math.max(1, Number((req.query as any)?.limit || 12)));
    try {
      return { items: await ytSearch(q, limit) };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'yt-dlp search failed', items: [] });
    }
  });

  app.get('/api/streaming/yt/audio', async (req, reply) => {
    const q = req.query as Record<string, string>;
    const videoUrl = String(q.url || '').trim();
    if (!videoUrl) return reply.code(400).send({ error: 'url required' });
    let parsedYt: URL;
    try {
      parsedYt = new URL(videoUrl);
    } catch {
      return reply.code(400).send({ error: 'URL de YouTube inválida' });
    }
    if (
      (parsedYt.protocol !== 'http:' && parsedYt.protocol !== 'https:') ||
      !/^(www\.|m\.|music\.)?(youtube\.com|youtu\.be)$/i.test(parsedYt.hostname)
    ) {
      return reply.code(400).send({ error: 'URL de YouTube inválida' });
    }
    const proc = spawn(
      YTDLP_BINARY,
      ['-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-warnings', '-o', '-', '--', parsedYt.toString()],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
    );
    req.raw.on('close', () => {
      try { proc.kill(); } catch {}
    });
    reply.header('Content-Type', 'audio/mp4');
    return reply.send(proc.stdout);
  });

  app.post('/api/streaming/yt/play', async (req, reply) => {
    const body = (req.body as any) || {};
    if (!body.videoUrl) return reply.code(400).send({ error: 'videoUrl required' });
    try {
      const targetZoneId = body.zoneId || 'wasapi-default';
      const streamBase = zoneManager.getStreamBaseForZone(targetZoneId);
      const streamUrl = `${streamBase}/api/streaming/yt/audio?url=${encodeURIComponent(String(body.videoUrl))}`;
      const zone = await zoneManager.playDirectUrl(targetZoneId, {
        title: body.title || 'YouTube Music',
        artist_name: body.artist || 'YouTube Music',
        album_title: body.album || 'YouTube Music',
        cover_path: body.thumbnail || null,
        duration_sec: Number(body.duration_sec) || 0,
        streamUrl,
        codec: 'AAC/M4A',
      });
      return { ok: true, zone };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'Failed to play YouTube Music track' });
    }
  });

  app.post('/api/streaming/yt/play-query', async (req, reply) => {
    const body = (req.body as any) || {};
    const q = String(body.query || `${body.artist || ''} ${body.title || ''}`).trim();
    if (!q) return reply.code(400).send({ error: 'query required' });
    try {
      const hits = await ytSearch(q, 1);
      if (!hits.length) return reply.code(404).send({ error: 'No matching audio found on YouTube Music' });
      const hit = hits[0];
      const targetZoneId = body.zoneId || 'wasapi-default';
      const streamBase = zoneManager.getStreamBaseForZone(targetZoneId);
      const streamUrl = `${streamBase}/api/streaming/yt/audio?url=${encodeURIComponent(hit.url)}`;
      const zone = await zoneManager.playDirectUrl(targetZoneId, {
        title: body.title || hit.title,
        artist_name: body.artist || hit.artist,
        album_title: body.album || 'Spotify',
        cover_path: body.thumbnail || hit.thumbnail || null,
        duration_sec: Number(body.duration_sec) || hit.duration_sec || 0,
        streamUrl,
        codec: 'AAC/M4A',
      });
      return { ok: true, zone, matchedUrl: hit.url };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'Failed to play track' });
    }
  });

  app.post('/api/streaming/spotify/config', async (req) => {
    const { clientId } = (req.body as { clientId?: string }) || {};
    if (clientId) saveSpotifyClientId(clientId);
    return getDirectStreamingStatus();
  });

  app.get('/api/streaming/spotify/auth', async (_req, reply) => {
    try {
      return { url: getSpotifyAuthUrl() };
    } catch (err: any) {
      return reply.code(400).send({ error: err?.message || 'Spotify Client ID not configured' });
    }
  });

  app.get('/api/streaming/spotify/callback', async (req, reply) => {
    const code = String((req.query as any)?.code || '');
    if (!code) return reply.redirect('/?spotify=error');
    try {
      await handleSpotifyCallback(code);
      return reply.redirect('/?spotify=connected');
    } catch {
      return reply.redirect('/?spotify=error');
    }
  });

  app.get('/api/streaming/spotify/search', async (req, reply) => {
    const q = String((req.query as any)?.q || '').trim();
    try {
      return { items: await spotifySearch(q, 12) };
    } catch (err: any) {
      return reply.code(401).send({ error: err?.message || 'Spotify not connected', items: [] });
    }
  });

  app.get('/api/streaming/spotify/playlists', async (_req, reply) => {
    try {
      return { items: await spotifyUserPlaylists() };
    } catch (err: any) {
      return reply.code(401).send({ error: err?.message || 'Spotify not connected', items: [] });
    }
  });

  app.get('/api/streaming/spotify/playlists/:id/tracks', async (req, reply) => {
    const id = String((req.params as any)?.id || '').trim();
    if (!id) return reply.code(400).send({ error: 'playlist id required', items: [] });
    try {
      return { items: await spotifyPlaylistTracks(id, 50) };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'Failed to load playlist tracks', items: [] });
    }
  });

  app.get('/api/library/imported-ids', async () => {
    const db = getDb();
    const rows = db
      .prepare("SELECT DISTINCT external_id FROM tracks WHERE external_id IS NOT NULL AND COALESCE(source, 'local') != 'local'")
      .all() as Array<{ external_id: string }>;
    return { ids: rows.map((r) => String(r.external_id)) };
  });

  // ===== Plex Music Library Integration (v2.0) =====
  app.get('/api/plex/status', async () => {
    const cfg = getPlexConfig();
    const localDetected = await detectLocalPlex();
    const counts = getPlexLibraryCounts();
    let connected = false;
    let musicSections: Array<{ key: string; title: string }> = [];
    let serverName = cfg.serverName;
    if (cfg.token) {
      const test = await testPlexConnection(cfg.url, cfg.token);
      connected = test.ok;
      musicSections = test.musicSections;
      if (test.serverName) serverName = test.serverName;
    }
    return {
      url: cfg.url,
      tokenConfigured: Boolean(cfg.token),
      serverName,
      lastSync: cfg.lastSync,
      connected,
      localDetected,
      musicSections,
      counts,
    };
  });

  app.post('/api/plex/config', async (req) => {
    const body = (req.body as { url?: string; token?: string; serverName?: string }) || {};
    const cfg = savePlexConfig(body);
    const test = cfg.token ? await testPlexConnection(cfg.url, cfg.token) : { ok: false, musicSections: [] };
    return {
      url: cfg.url,
      tokenConfigured: Boolean(cfg.token),
      connected: test.ok,
      serverName: test.serverName || cfg.serverName,
      musicSections: test.musicSections,
      error: test.ok ? undefined : (test as any).error,
    };
  });

  app.post('/api/plex/pin', async (_req, reply) => {
    try {
      return await requestPlexPin();
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'Failed to create Plex PIN' });
    }
  });

  app.get('/api/plex/pin/:id', async (req, reply) => {
    const pinId = Number((req.params as any).id);
    if (!pinId) return reply.code(400).send({ error: 'Invalid pin ID' });
    try {
      return await pollPlexPin(pinId);
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'Failed to poll Plex PIN' });
    }
  });

  app.post('/api/plex/sync', async (req, reply) => {
    const body = (req.body as { sectionKey?: string }) || {};
    try {
      const result = await syncPlexMusicLibrary(body.sectionKey);
      emitMetadataUpdated({ kind: 'batch' });
      return { ok: true, ...result };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'Plex sync failed' });
    }
  });

  app.delete('/api/plex/library', async () => {
    const result = removePlexLibrary();
    emitMetadataUpdated({ kind: 'batch' });
    return { ok: true, ...result };
  });

  app.get('/api/plex/art', async (req, reply) => {
    const q = req.query as Record<string, string>;
    const artPath = String(q.path || '').trim();
    if (!artPath || !artPath.startsWith('/') || artPath.startsWith('//') || artPath.includes('..') || artPath.includes('\0')) {
      return reply.code(400).send({ error: 'Ruta de arte Plex inválida' });
    }
    try {
      const plexBase = new URL(getPlexConfig().url);
      const url = getPlexArtUrl(artPath);
      const resolvedUrl = new URL(url);
      if (resolvedUrl.origin !== plexBase.origin) {
        return reply.code(403).send({ error: 'URL de Plex no autorizada' });
      }
      const res = await fetch(resolvedUrl.toString(), { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return reply.code(res.status).send({ error: 'Plex art fetch failed' });
      const buf = Buffer.from(await res.arrayBuffer());
      reply.header('Content-Type', res.headers.get('content-type') || 'image/jpeg');
      reply.header('Cache-Control', 'public, max-age=86400');
      return reply.send(buf);
    } catch {
      return reply.code(502).send({ error: 'Plex art proxy failed' });
    }
  });

  app.get('/api/plex/stream/:trackId', async (req, reply) => {
    const trackId = Number((req.params as any).trackId);
    const db = getDb();
    const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId) as any;
    if (!track || !track.external_url) return reply.code(404).send({ error: 'Plex track not found' });
    try {
      const url = getPlexStreamUrl(String(track.external_url));
      const fwdHeaders: Record<string, string> = {};
      if (req.headers.range) fwdHeaders.Range = String(req.headers.range);
      const upstream = await fetch(url, { headers: fwdHeaders });
      if (!upstream.ok && upstream.status !== 206) {
        return reply.code(upstream.status).send({ error: `Plex stream HTTP ${upstream.status}` });
      }
      reply.code(upstream.status);
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const v = upstream.headers.get(h);
        if (v) reply.header(h, v);
      }
      if (!upstream.body) return reply.send();
      return reply.send(upstream.body);
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'Plex stream proxy failed' });
    }
  });

  // ===== Unified Streaming -> Library Import (v2.0) =====
  app.post('/api/library/import-stream', async (req, reply) => {
    const body = (req.body as {
      source?: string;
      external_id?: string;
      title?: string;
      artist?: string;
      album?: string;
      duration_sec?: number;
      external_url?: string;
      cover_url?: string | null;
      codec?: string;
    }) || {};
    const source = String(body.source || '').trim();
    const externalId = String(body.external_id || '').trim();
    const title = String(body.title || '').trim();
    if (!source || !externalId || !title) {
      return reply.code(400).send({ error: 'source, external_id, and title are required' });
    }
    const artistName = String(body.artist || 'Unknown Artist').trim();
    const albumTitle = String(body.album || title).trim();
    const codec = String(body.codec || (source === 'ytmusic' ? 'OPUS' : 'STREAM')).toUpperCase();
    const coverPath = body.cover_url ? String(body.cover_url) : null;
    const durationSec = Math.max(0, Number(body.duration_sec) || 0);
    const externalUrl = String(body.external_url || '').trim();
    const filePath = `${source}://${externalId}`;

    const db = getDb();
    let artistRow = db.prepare('SELECT id FROM artists WHERE name = ?').get(artistName) as { id: number } | undefined;
    let artistId: number;
    if (!artistRow) {
      const info = db
        .prepare('INSERT INTO artists (name, image_path, source, external_id) VALUES (?, ?, ?, ?)')
        .run(artistName, coverPath, source, externalId);
      artistId = Number(info.lastInsertRowid);
    } else {
      artistId = artistRow.id;
    }

    let albumRow = db
      .prepare('SELECT id FROM albums WHERE title = ? AND album_artist = ? AND source = ?')
      .get(albumTitle, artistName, source) as { id: number } | undefined;
    let albumId: number;
    if (!albumRow) {
      const info = db
        .prepare(
          `INSERT INTO albums (title, artist_id, album_artist, folder_path, cover_path, format_summary, primary_codec, is_lossless, is_hires, is_dsd, source, external_id, external_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?)`
        )
        .run(albumTitle, artistId, artistName, `${source}://album/${externalId}`, coverPath, codec, codec, source, externalId, externalUrl);
      albumId = Number(info.lastInsertRowid);
    } else {
      albumId = albumRow.id;
    }

    db.prepare(
      `INSERT INTO tracks (album_id, artist_id, title, artist_name, disc_number, track_number, duration_sec, file_path, codec, is_lossless, is_hires, is_dsd, source, external_id, external_url)
       VALUES (?, ?, ?, ?, 1, 1, ?, ?, ?, 0, 0, 0, ?, ?, ?)
       ON CONFLICT(file_path) DO UPDATE SET
         title = excluded.title,
         artist_name = excluded.artist_name,
         duration_sec = excluded.duration_sec,
         external_url = excluded.external_url`
    ).run(albumId, artistId, title, artistName, durationSec, filePath, codec, source, externalId, externalUrl);

    const trackRow = db.prepare('SELECT id FROM tracks WHERE file_path = ?').get(filePath) as { id: number };
    db.prepare(
      `UPDATE albums SET
         track_count = (SELECT COUNT(*) FROM tracks WHERE album_id = albums.id),
         total_duration_sec = COALESCE((SELECT SUM(duration_sec) FROM tracks WHERE album_id = albums.id), 0)
       WHERE id = ?`
    ).run(albumId);
    rebuildFtsIndex();
    emitMetadataUpdated({ kind: 'batch' });
    return { ok: true, albumId, trackId: trackRow.id };
  });

  // ===== TV / Screen Display Casting (v2.0) =====
  app.get('/api/display/info', async () => {
    return zoneManager.getDisplayInfo();
  });

  app.post('/api/display/cast', async (req, reply) => {
    const body = (req.body as { targetZoneId?: string; sourceZoneId?: string }) || {};
    const targetZoneId = String(body.targetZoneId || '').trim();
    if (!targetZoneId) return reply.code(400).send({ error: 'targetZoneId required' });
    const info = zoneManager.getDisplayInfo();
    const displayUrl = `${info.displayUrl}?zone=${encodeURIComponent(body.sourceZoneId || 'wasapi-default')}`;
    const result = await zoneManager.castWebDisplay(targetZoneId, displayUrl);
    return result;
  });

  const PROTECTED_PARTY_KEYS = new Set(['party_mode_enabled', 'party_mode_pin_hash', 'party_mode_max_volume']);

  function sanitizeUpstreamUrl(rawUrl: string): string {
    try {
      const u = new URL(rawUrl);
      for (const k of ['X-Plex-Token', 'token', 'key', 'api_key', 'auth', 'sig', 'signature']) {
        if (u.searchParams.has(k)) u.searchParams.set(k, '[REDACTED]');
      }
      return u.toString();
    } catch {
      return rawUrl.replace(/(X-Plex-Token|token|api_key|key|auth|sig)=[^&\s]+/gi, '$1=[REDACTED]');
    }
  }

  app.post('/api/settings', async (req) => {
    const body = (req.body as Record<string, any>) || {};
    const clearSecrets = Array.isArray(body.clearSecrets)
      ? new Set<string>(body.clearSecrets.map((s: any) => String(s)))
      : new Set<string>();
    const db = getDb();
    const updateTx = db.transaction(() => {
      const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
      for (const keyToClear of clearSecrets) {
        if (SECRET_SETTING_KEYS.has(keyToClear)) {
          upsert.run(keyToClear, '');
        }
      }
      for (const [k, v] of Object.entries(body)) {
        if (k === 'clearSecrets') continue;
        if (PROTECTED_PARTY_KEYS.has(k)) continue; // only modifiable via /api/party-mode
        const strVal = String(v ?? '');
        // R3-01: Never wipe stored secrets when an empty string is sent without explicit clearSecrets
        if (SECRET_SETTING_KEYS.has(k) && strVal.trim() === '' && !clearSecrets.has(k)) {
          continue;
        }
        upsert.run(k, strVal);
      }
    });
    updateTx();
    return { ok: true };
  });

  app.post('/api/library/rebuild-fts', async () => {
    rebuildFtsIndex();
    return { ok: true };
  });

  // Roadmap ("Working On") & Community Feedback / Feature Requests
  const GITHUB_REPO = 'https://github.com/fbarberis/sonora';
  const OFFICIAL_ROADMAP = {
    workingOn: [
      { id: 'rm-29', title: 'Qobuz y TIDAL nativos + multi-cuenta por perfil', detail: 'Streaming Hi-Res unificado en la biblioteca con cuentas independientes por perfil familiar.' },
      { id: 'rm-33', title: 'Asistente guiado de Room Correction (REW → FIR)', detail: 'Flujo paso a paso para importar mediciones de REW y generar/aplicar filtros FIR por zona.' },
    ],
    planned: [
      { id: 'rm-34', title: 'Endpoints AirPlay y Squeezelite/LMS + programa comunitario Sonora Verified', detail: 'Soporte nativo AirPlay/LMS, mejoras en sonora-bridge y catálogo abierto de DACs y streamers verificados.' },
      { id: 'rm-30', title: 'Sonora Mobile Offline-First (ARC Killer) + MicroSD + mejoras iOS', detail: 'Descargas Opus, búsqueda 100% offline, MicroSD en Android, switch automático LAN ↔ Tailscale y mejoras iOS.' },
      { id: 'rm-31', title: 'Sonora Radio Multi-Seed + AI DJ local (Ollama / FreeLLMAPI)', detail: 'Recomendaciones basadas en toda la cola y Smart Playlists en lenguaje natural sin suscripción.' },
      { id: 'rm-35', title: 'Suite E2E (Playwright) y GitHub Actions CI', detail: 'Pruebas automatizadas end-to-end en las vistas críticas y verificación continua en cada PR/release.' },
    ],
    shipped: [
      { id: 'rm-11', title: 'Capa 3 Android Direct USB Audio (UAC1/UAC2 vía C++/JNI + 16 KB)', detail: 'Bypass total de AudioFlinger sobre Linux usbdevfs para DACs USB en Android 8–15+, alineado a 16 KB ELF.' },
      { id: 'rm-27', title: 'Box Sets colapsables y pestaña Versiones (comparativa DR14)', detail: 'Agrupación de remasters, vinilos, CD, Hi-Res y DSD con comparativa de formato + DR14 y vista colapsable por disco.' },
      { id: 'rm-28', title: 'Navegación de Música Clásica (Compositor → Obra → Movimientos)', detail: 'Vista dedicada por compositor, obra, catálogos (Op., BWV, K.), interpretaciones y movimientos ordenados.' },
      { id: 'rm-36', title: 'Android 14+ Bit-Perfect USB DAC (Nivel 1), Gapless y Hot-Plug', detail: 'Negociación lossless de profundidad de bits en sonora-mobile.apk, reproducción gapless real, hot-plug USB DAC y telemetría en Signal Path.' },
      { id: 'rm-37', title: 'Home estilo Roon, Enrich incremental, Seguridad (16/16) e i18n ES/EN 100%', detail: 'Home matte-slate con Continue listening y Smart playlists, Enrich/Deep Enrich solo sobre archivos nuevos, 16/16 hallazgos corregidos y paridad ES/EN completa.' },
      { id: 'rm-24', title: 'Convolución FIR (REW .wav) + Perfiles DSP + OPRA/AutoEQ', detail: 'Filtros de corrección de sala (afir), catálogo expandido OPRA/AutoEQ con buscador y perfiles DSP guardados.' },
      { id: 'rm-25', title: 'Modo Fiesta ("Do No Harm") + Límite de volumen por zona', detail: 'Bloqueo de ediciones destructivas con PIN opcional, tope global de volumen y límite por zona.' },
      { id: 'rm-13', title: 'Modo TV (D-Pad) + Tarjeta compartible de Signal Path (.png)', detail: 'Control remoto por teclado/D-Pad en /display y descarga de tarjeta editorial Hi-Fi en PNG.' },
      { id: 'rm-26', title: 'Registro manual de endpoints UPnP/DLNA', detail: 'Sumá parlantes y streamers UPnP/DLNA (WiiM, Eversolo, Sonos, KEF) por URL de forma directa.' },
      { id: 'rm-22', title: 'Backup y Restore 1-clic (JSON + sonora.db)', detail: 'Exportación e importación portable de playlists, perfiles, presets DSP, notas y configuración.' },
      { id: 'rm-12', title: 'Editor de metadatos/carátulas y export .m3u8/.csv', detail: 'Corregí tags locales y exportá playlists o smart playlists desde Sonora.' },
      { id: 'rm-20', title: 'Análisis de Rango Dinámico (DR14)', detail: 'Medición automática Crest Factor / DR14 por tema y álbum con filtro minDr.' },
      { id: 'rm-23', title: 'Notas personales, Listen Later y Booklets PDF', detail: 'Notas y enlaces propios, cola Escuchar después reactiva en Smart Playlists y visor PDF integrado.' },
      { id: 'rm-32', title: 'Fuzzy Search offline, Sleep Timer, Scrobbling y Estadísticas', detail: 'Búsqueda tolerante a typos, apagado programado por zona, Last.fm/ListenBrainz y métricas de escucha.' },
      { id: 'rm-4', title: 'Multi-room sincronizado (Agrupación de zonas)', detail: 'Reproducción simultánea entre WASAPI, Sonora Bridge y parlantes de red con ajuste de sincronía (ms).' },
    ],
  };

  app.get('/api/roadmap', async () => {
    const db = getDb();
    const feedback = db
      .prepare('SELECT * FROM feedback_items ORDER BY votes DESC, created_at DESC LIMIT 100')
      .all();
    return { roadmap: OFFICIAL_ROADMAP, feedback, githubRepo: GITHUB_REPO };
  });

  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  app.post('/api/feedback', async (req, reply) => {
    const body = (req.body as {
      kind?: string;
      title?: string;
      description?: string;
      clientInfo?: string;
    }) || {};
    const rawTitle = String(body.title || '').trim();
    if (!rawTitle) return reply.code(400).send({ error: 'title required' });
    const kind = body.kind === 'bug' || body.kind === 'idea' ? body.kind : 'feature';
    const rawDescription = String(body.description || '').trim();
    const title = escapeHtml(rawTitle.slice(0, 140));
    const description = escapeHtml(rawDescription.slice(0, 2000));
    const clientInfo = escapeHtml(String(body.clientInfo || '').trim().slice(0, 120));

    const db = getDb();
    const info = db
      .prepare('INSERT INTO feedback_items (kind, title, description, client_info) VALUES (?, ?, ?, ?)')
      .run(kind, title, description, clientInfo || null);
    const item = db.prepare('SELECT * FROM feedback_items WHERE id = ?').get(Number(info.lastInsertRowid));

    const label = kind === 'bug' ? 'bug' : kind === 'idea' ? 'enhancement' : 'feature-request';
    const issueBody = `${rawDescription || '(sin descripción adicional)'}\n\n---\nCliente: ${clientInfo || 'Sonora'}\nEnviado desde Sonora App`;
    const githubIssueUrl = `${GITHUB_REPO}/issues/new?labels=${encodeURIComponent(label)}&title=${encodeURIComponent(rawTitle)}&body=${encodeURIComponent(issueBody)}`;

    return { item, githubIssueUrl };
  });

  app.post('/api/feedback/:id/vote', async (req, reply) => {
    const id = Number((req.params as any).id);
    const db = getDb();
    const existing = db.prepare('SELECT id FROM feedback_items WHERE id = ?').get(id);
    if (!existing) return reply.code(404).send({ error: 'Feedback item not found' });
    db.prepare('UPDATE feedback_items SET votes = votes + 1 WHERE id = ?').run(id);
    return db.prepare('SELECT * FROM feedback_items WHERE id = ?').get(id);
  });

  app.patch('/api/feedback/:id', async (req, reply) => {
    const id = Number((req.params as any).id);
    const body = (req.body as { status?: string }) || {};
    const allowed = new Set(['open', 'planned', 'working_on', 'done']);
    if (!allowed.has(String(body.status || ''))) {
      return reply.code(400).send({ error: 'Invalid status' });
    }
    const db = getDb();
    const existing = db.prepare('SELECT id FROM feedback_items WHERE id = ?').get(id);
    if (!existing) return reply.code(404).send({ error: 'Feedback item not found' });
    db.prepare('UPDATE feedback_items SET status = ? WHERE id = ?').run(body.status, id);
    return db.prepare('SELECT * FROM feedback_items WHERE id = ?').get(id);
  });

  // Music Assistant Bridge (Tidal · Spotify · YouTube Music)
  app.get('/api/ma/status', async () => getMaStatus());

  app.post('/api/ma/config', async (req) => {
    const body = (req.body as { url?: string; token?: string }) || {};
    saveMaConfig(body);
    sendspinBridge.reconnect();
    return getMaStatus();
  });

  app.get('/api/ma/search', async (req) => {
    const q = String((req.query as any)?.q || '');
    const limit = Math.min(40, Math.max(1, Number((req.query as any)?.limit || 15)));
    try {
      return await maSearch(q, limit);
    } catch (err: any) {
      return { tracks: [], albums: [], artists: [], playlists: [], error: err?.message || 'MA unavailable' };
    }
  });

  app.get('/api/ma/library/:kind', async (req, reply) => {
    const kind = String((req.params as any)?.kind);
    if (!['albums', 'artists', 'playlists', 'tracks'].includes(kind)) {
      return reply.code(400).send({ error: 'Invalid kind' });
    }
    const limit = Math.min(100, Math.max(1, Number((req.query as any)?.limit || 48)));
    try {
      return { items: await maLibraryItems(kind as any, limit) };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'MA unavailable' });
    }
  });

  app.get('/api/ma/album-tracks', async (req, reply) => {
    const q = req.query as { itemId?: string; provider?: string };
    if (!q.itemId || !q.provider) return reply.code(400).send({ error: 'itemId and provider required' });
    try {
      return { items: await maAlbumTracks(q.itemId, q.provider) };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'MA unavailable' });
    }
  });

  app.get('/api/ma/playlist-tracks', async (req, reply) => {
    const q = req.query as { itemId?: string; provider?: string };
    if (!q.itemId || !q.provider) return reply.code(400).send({ error: 'itemId and provider required' });
    try {
      return { items: await maPlaylistTracks(q.itemId, q.provider) };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'MA unavailable' });
    }
  });

  app.get('/api/ma/players', async () => {
    try {
      const items = await maListPlayers();
      return { items: items.filter((p) => p.player_id !== SENDSPIN_CLIENT_ID) };
    } catch (err: any) {
      return { items: [], error: err?.message || 'MA unavailable' };
    }
  });

  const SAFE_ZONE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

  app.post('/api/ma/play', async (req, reply) => {
    const { playerId, uri, option } = (req.body as { playerId?: string; uri?: string; option?: string }) || {};
    if (!playerId || !uri) return reply.code(400).send({ error: 'playerId and uri required' });
    try {
      if (playerId.startsWith('local:')) {
        const localZoneId = playerId.slice(6);
        if (!SAFE_ZONE_ID_RE.test(localZoneId)) {
          return reply.code(400).send({ error: 'ID de zona inválido' });
        }
        const zone = zoneManager.getZone(localZoneId);
        if (!zone) return reply.code(404).send({ error: 'Local zone not found' });
        await zoneManager.control(zone.id, 'stop');
        sendspinBridge.setTargetZone(zone);
        const ok = await sendspinBridge.ensureConnected(5000);
        if (!ok) return reply.code(502).send({ error: 'No se pudo conectar el puente de audio local (Sendspin :8927)' });
        await maPlayMedia(SENDSPIN_CLIENT_ID, uri, option || 'play');
        return { ok: true, routedTo: zone.name };
      }
      await maPlayMedia(playerId, uri, option || 'play');
      return { ok: true };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'MA playback failed' });
    }
  });

  app.post('/api/ma/player-cmd', async (req, reply) => {
    const { playerId, cmd, volume } = (req.body as { playerId?: string; cmd?: string; volume?: number }) || {};
    if (!playerId || !cmd) return reply.code(400).send({ error: 'playerId and cmd required' });
    try {
      if (playerId.startsWith('local:')) {
        const localZoneId = playerId.slice(6);
        if (!SAFE_ZONE_ID_RE.test(localZoneId)) {
          return reply.code(400).send({ error: 'ID de zona inválido' });
        }
        if (cmd === 'volume_set' && typeof volume === 'number') {
          await zoneManager.control(localZoneId, 'volume', { volume });
          sendspinBridge.setVolume(volume);
        }
        await maPlayerCmd(SENDSPIN_CLIENT_ID, cmd, volume);
        return { ok: true };
      }
      await maPlayerCmd(playerId, cmd, volume);
      return { ok: true };
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'MA command failed' });
    }
  });

  app.get('/api/ma/image', async (req, reply) => {
    const rawUrl = String((req.query as any)?.url || '').trim();
    if (!rawUrl || rawUrl.includes('\0')) return reply.code(400).send({ error: 'url required' });
    const maSettingUrl = getSetting('ma_url', '').trim();
    let maBase: URL;
    try {
      maBase = new URL(maSettingUrl);
      if (maBase.protocol !== 'http:' && maBase.protocol !== 'https:') {
        return reply.code(403).send({ error: 'Music Assistant no configurado' });
      }
    } catch {
      return reply.code(403).send({ error: 'Music Assistant no configurado' });
    }

    if (rawUrl.startsWith('/')) {
      if (rawUrl.startsWith('//') || rawUrl.includes('..')) {
        return reply.code(403).send({ error: 'URL no autorizada' });
      }
    } else {
      let reqUrl: URL;
      try {
        reqUrl = new URL(rawUrl);
      } catch {
        return reply.code(400).send({ error: 'URL inválida' });
      }
      if (
        (reqUrl.protocol !== 'http:' && reqUrl.protocol !== 'https:') ||
        reqUrl.hostname.toLowerCase() !== maBase.hostname.toLowerCase() ||
        (reqUrl.port || (reqUrl.protocol === 'https:' ? '443' : '80')) !==
          (maBase.port || (maBase.protocol === 'https:' ? '443' : '80'))
      ) {
        return reply.code(403).send({ error: 'URL no autorizada' });
      }
    }

    const img = await fetchMaImage(rawUrl);
    if (!img) return reply.code(404).send({ error: 'Image not found' });
    reply.header('Content-Type', img.contentType);
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(img.buffer);
  });

  // ---- Folder Browsing (real disk hierarchy over indexed SQLite tracks) ----
  app.get('/api/folders/browse', async (req, reply) => {
    const db = getDb();
    const rawPath = String((req.query as any)?.path || '').trim();
    const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '');
    const isWinPath = (p: string) => /^[a-zA-Z]:\//.test(p);

    const watchedRows = db
      .prepare('SELECT id, path FROM watched_folders WHERE enabled = 1 ORDER BY path ASC')
      .all() as Array<{ id: number; path: string }>;

    if (!rawPath) {
      const roots = watchedRows.map((w) => {
        const prefix = norm(w.path);
        const likeVal = isWinPath(prefix) ? `${w.path.replace(/[\\\/]+$/, '')}%` : `${prefix}%`;
        const stats = db
          .prepare(
            `SELECT COUNT(t.id) as trackCount, COUNT(DISTINCT t.album_id) as albumCount,
                    (SELECT a.cover_path FROM tracks t2 JOIN albums a ON a.id = t2.album_id
                     WHERE REPLACE(t2.file_path, '\\', '/') LIKE ? COLLATE NOCASE AND a.cover_path IS NOT NULL LIMIT 1) as coverPath
             FROM tracks t
             WHERE REPLACE(t.file_path, '\\', '/') LIKE ? COLLATE NOCASE`
          )
          .get(`${prefix}%`, `${prefix}%`) as any;
        return {
          name: path.basename(w.path) || w.path,
          path: w.path,
          trackCount: stats?.trackCount || 0,
          albumCount: stats?.albumCount || 0,
          coverPath: stats?.coverPath || null,
        };
      });
      return { currentPath: '', breadcrumbs: [], folders: roots, tracks: [], allTrackIds: [] };
    }

    if (rawPath.includes('\0') || /(^|[\\/])\.\.([\\/]|$)/.test(rawPath)) {
      return reply.code(400).send({ error: 'Ruta inválida' });
    }
    const currentNorm = norm(rawPath);
    const currentLower = currentNorm.toLowerCase();
    const isWithinWatched = watchedRows.some((w) => {
      const rootLower = norm(w.path).toLowerCase();
      return currentLower === rootLower || currentLower.startsWith(rootLower + '/');
    });
    if (!isWithinWatched) {
      return reply.code(403).send({ error: 'Ruta fuera de las carpetas vigiladas' });
    }

    const sep = rawPath.includes('\\') && !rawPath.includes('/') ? '\\' : path.sep;
    const prefixLower = currentLower;

    const rows = db
      .prepare(
        `SELECT t.id, t.title, t.artist_name, t.album_id, a.title as album_title, a.cover_path,
                t.duration_sec, t.codec, t.sample_rate, t.bit_depth, t.is_hires, t.is_dsd,
                t.disc_number, t.track_number, t.file_path
         FROM tracks t
         LEFT JOIN albums a ON a.id = t.album_id
         WHERE REPLACE(t.file_path, '\\', '/') LIKE ? COLLATE NOCASE
         ORDER BY t.disc_number, t.track_number, t.title`
      )
      .all(`${currentNorm}/%`) as Array<any>;

    const folderMap = new Map<
      string,
      { name: string; path: string; trackCount: number; albumIds: Set<number>; coverPath: string | null }
    >();
    const directTracks: Array<any> = [];
    const allTrackIds: number[] = [];

    for (const r of rows) {
      const fNorm = norm(r.file_path);
      if (!fNorm.toLowerCase().startsWith(prefixLower + '/')) continue;
      if (allTrackIds.length < 500) allTrackIds.push(r.id);

      const rel = fNorm.slice(currentNorm.length + 1);
      const slashIdx = rel.indexOf('/');
      if (slashIdx === -1) {
        directTracks.push(r);
      } else {
        const subName = rel.slice(0, slashIdx);
        const key = subName.toLowerCase();
        let entry = folderMap.get(key);
        if (!entry) {
          const fullSubPath = `${rawPath.replace(/[\\\/]+$/, '')}${sep}${subName}`;
          entry = { name: subName, path: fullSubPath, trackCount: 0, albumIds: new Set(), coverPath: null };
          folderMap.set(key, entry);
        }
        entry.trackCount++;
        if (r.album_id) entry.albumIds.add(r.album_id);
        if (!entry.coverPath && r.cover_path) entry.coverPath = r.cover_path;
      }
    }

    const folders = [...folderMap.values()]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .map((f) => ({
        name: f.name,
        path: f.path,
        trackCount: f.trackCount,
        albumCount: f.albumIds.size,
        coverPath: f.coverPath,
      }));

    // Build breadcrumbs relative to the matching watched folder
    const breadcrumbs: Array<{ label: string; path: string }> = [];
    const rootMatch = watchedRows.find((w) => currentNorm.toLowerCase().startsWith(norm(w.path).toLowerCase()));
    if (rootMatch) {
      const rootNorm = norm(rootMatch.path);
      breadcrumbs.push({ label: path.basename(rootMatch.path) || rootMatch.path, path: rootMatch.path });
      const tail = currentNorm.slice(rootNorm.length).replace(/^\/+/, '');
      if (tail) {
        let acc = rootMatch.path.replace(/[\\\/]+$/, '');
        for (const seg of tail.split('/')) {
          acc = `${acc}${sep}${seg}`;
          breadcrumbs.push({ label: seg, path: acc });
        }
      }
    } else {
      breadcrumbs.push({ label: rawPath, path: rawPath });
    }

    return { currentPath: rawPath, breadcrumbs, folders, tracks: directTracks, allTrackIds };
  });

  // ---- Smart Playlists (Dynamic Focus Rules) ----
  function evaluateSmartPlaylistTracks(db: any, rules: Record<string, any>, limit = 300): any[] {
    const where: string[] = [];
    const params: any[] = [];
    if (rules.hires) where.push('t.is_hires = 1');
    if (rules.dsd) where.push('t.is_dsd = 1');
    if (rules.lossless) where.push('t.is_lossless = 1');
    if (rules.favorite) where.push('(t.is_favorite = 1 OR a.is_favorite = 1)');
    if (rules.unplayed) where.push('t.play_count = 0');
    if (rules.format) {
      where.push('UPPER(COALESCE(t.codec, \'\')) = UPPER(?)');
      params.push(String(rules.format));
    }
    if (rules.decade) {
      const dec = Number(rules.decade);
      if (Number.isFinite(dec)) {
        where.push('a.year >= ? AND a.year < ?');
        params.push(dec, dec + 10);
      }
    }
    if (rules.label) {
      where.push('LOWER(COALESCE(a.label, \'\')) = LOWER(?)');
      params.push(String(rules.label));
    }
    if (rules.genre) {
      where.push(
        'EXISTS (SELECT 1 FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = a.id AND LOWER(g.name) = LOWER(?))'
      );
      params.push(String(rules.genre));
    }
    if (rules.mood) {
      where.push('LOWER(COALESCE(a.moods_json, \'[]\')) LIKE ?');
      params.push(`%${String(rules.mood).toLowerCase()}%`);
    }
    if (rules.minDr !== undefined && rules.minDr !== null && rules.minDr !== '') {
      const minDr = Number(rules.minDr);
      if (Number.isFinite(minDr) && minDr > 0) {
        where.push('COALESCE(t.dynamic_range, a.dynamic_range) >= ?');
        params.push(minDr);
      }
    }
    if (rules.listenLater) {
      const profileId = Number(getSetting('active_profile_id', '1')) || 1;
      where.push(
        'EXISTS (SELECT 1 FROM listen_later ll WHERE ll.profile_id = ? AND (ll.track_id = t.id OR (ll.album_id IS NOT NULL AND ll.album_id = t.album_id)))'
      );
      params.push(profileId);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    return db
      .prepare(
        `SELECT t.id, t.title, t.artist_name, t.album_id, a.title as album_title, a.cover_path,
                t.duration_sec, t.codec, t.sample_rate, t.bit_depth, t.is_hires, t.is_dsd, t.is_lossless
         FROM tracks t
         LEFT JOIN albums a ON a.id = t.album_id
         ${whereSql}
         ORDER BY a.year DESC, a.title ASC, t.disc_number ASC, t.track_number ASC
         LIMIT ?`
      )
      .all(...params, limit);
  }

  app.get('/api/smart-playlists', async () => {
    const db = getDb();
    if (getSetting('smart_playlists_seeded', '0') !== '1') {
      const cnt = (db.prepare('SELECT COUNT(*) as c FROM smart_playlists').get() as { c: number })?.c ?? 0;
      if (cnt === 0) {
        const profileId = Number(getSetting('active_profile_id', '1')) || 1;
        const insertStarter = db.prepare('INSERT INTO smart_playlists (name, rules_json, profile_id) VALUES (?, ?, ?)');
        insertStarter.run('Mi colección Hi-Res', JSON.stringify({ hires: true }), profileId);
        insertStarter.run('Favoritos', JSON.stringify({ favorite: true }), profileId);
        insertStarter.run('Discos sin escuchar', JSON.stringify({ unplayed: true }), profileId);
      }
      setSetting('smart_playlists_seeded', '1');
    }
    const rows = db
      .prepare('SELECT id, name, rules_json, profile_id, created_at FROM smart_playlists ORDER BY created_at DESC')
      .all() as Array<{ id: number; name: string; rules_json: string; profile_id: number; created_at: string }>;
    const items = rows.map((r) => {
      let rules: Record<string, any> = {};
      try {
        rules = JSON.parse(r.rules_json);
      } catch {
        rules = {};
      }
      const matched = evaluateSmartPlaylistTracks(db, rules, 500);
      return {
        id: r.id,
        name: r.name,
        rules,
        profile_id: r.profile_id,
        created_at: r.created_at,
        trackCount: matched.length,
        coverPath: matched.find((t) => t.cover_path)?.cover_path || null,
      };
    });
    return { items };
  });

  app.post('/api/smart-playlists', async (req, reply) => {
    const body = (req.body as { name?: string; rules?: Record<string, any> }) || {};
    const name = String(body.name || '').trim().slice(0, 80);
    if (!name) return reply.code(400).send({ error: 'name required' });
    const rules = body.rules && typeof body.rules === 'object' ? body.rules : {};
    const profileId = Number(getSetting('active_profile_id', '1')) || 1;
    const db = getDb();
    const info = db
      .prepare('INSERT INTO smart_playlists (name, rules_json, profile_id) VALUES (?, ?, ?)')
      .run(name, JSON.stringify(rules), profileId);
    const id = Number(info.lastInsertRowid);
    const matched = evaluateSmartPlaylistTracks(db, rules, 500);
    return { id, name, rules, profile_id: profileId, trackCount: matched.length };
  });

  app.get('/api/smart-playlists/:id/tracks', async (req, reply) => {
    const id = Number((req.params as any).id);
    const db = getDb();
    const row = db
      .prepare('SELECT id, name, rules_json, profile_id, created_at FROM smart_playlists WHERE id = ?')
      .get(id) as { id: number; name: string; rules_json: string; profile_id: number; created_at: string } | undefined;
    if (!row) return reply.code(404).send({ error: 'Smart playlist not found' });
    let rules: Record<string, any> = {};
    try {
      rules = JSON.parse(row.rules_json);
    } catch {
      rules = {};
    }
    const tracks = evaluateSmartPlaylistTracks(db, rules, 500);
    return { playlist: { id: row.id, name: row.name, rules, profile_id: row.profile_id }, tracks };
  });

  app.delete('/api/smart-playlists/:id', async (req) => {
    const id = Number((req.params as any).id);
    const db = getDb();
    db.prepare('DELETE FROM smart_playlists WHERE id = ?').run(id);
    return { ok: true };
  });

  // ---- v2.1: Sleep Timer, Scrobbling Test, Listening Stats ----
  app.post('/api/zones/:id/sleep-timer', async (req, reply) => {
    const id = (req.params as any).id;
    const body = (req.body as { minutes?: number; endOfTrack?: boolean }) || {};
    const zone = zoneManager.setSleepTimer(id, body.minutes, Boolean(body.endOfTrack));
    if (!zone) return reply.code(404).send({ error: 'Zone not found' });
    return {
      ok: true,
      sleepTimerEndsAt: zone.sleepTimerEndsAt ?? null,
      sleepTimerEndOfTrack: Boolean(zone.sleepTimerEndOfTrack),
    };
  });

  app.post('/api/scrobble/test', async (req) => {
    const body = (req.body as { provider?: string; token?: string }) || {};
    const provider = body.provider || 'listenbrainz';
    if (provider === 'listenbrainz') {
      const provided = typeof body.token === 'string' ? body.token.trim() : '';
      const tok = provided || getSetting('listenbrainz_token', '').trim();
      return validateListenBrainzToken(tok);
    }
    const apiKey = getSetting('lastfm_api_key', '').trim();
    const apiSecret = getSetting('lastfm_api_secret', '').trim();
    const sessionKey = getSetting('lastfm_session_key', '').trim();
    if (!apiKey || !apiSecret || !sessionKey) {
      return { ok: false, error: 'Completá API Key, API Secret y Session Key de Last.fm.' };
    }
    return { ok: true, message: 'Credenciales de Last.fm configuradas y listas para scrobbling.' };
  });

  app.get('/api/stats/listening', async () => {
    const db = getDb();
    const totals = db
      .prepare(
        `SELECT COUNT(*) as totalPlays, COALESCE(SUM(t.duration_sec), 0) as totalSec
         FROM play_history ph LEFT JOIN tracks t ON t.id = ph.track_id`
      )
      .get() as { totalPlays: number; totalSec: number };

    const topArtists = db
      .prepare(
        `SELECT COALESCE(t.artist_name, a.album_artist, 'Desconocido') as name, COUNT(*) as plays
         FROM play_history ph
         LEFT JOIN tracks t ON t.id = ph.track_id
         LEFT JOIN albums a ON a.id = COALESCE(ph.album_id, t.album_id)
         GROUP BY name ORDER BY plays DESC LIMIT 10`
      )
      .all();

    const topAlbums = db
      .prepare(
        `SELECT a.id, a.title, a.album_artist, a.cover_path, COUNT(*) as plays
         FROM play_history ph
         JOIN albums a ON a.id = ph.album_id
         GROUP BY a.id ORDER BY plays DESC LIMIT 10`
      )
      .all();

    const topGenres = db
      .prepare(
        `SELECT g.name, COUNT(*) as plays
         FROM play_history ph
         JOIN album_genres ag ON ag.album_id = ph.album_id
         JOIN genres g ON g.id = ag.genre_id
         GROUP BY g.id ORDER BY plays DESC LIMIT 8`
      )
      .all();

    const formats = db
      .prepare(
        `SELECT
           SUM(CASE WHEN is_dsd = 1 THEN 1 ELSE 0 END) as dsd,
           SUM(CASE WHEN is_dsd = 0 AND is_hires = 1 THEN 1 ELSE 0 END) as hires,
           SUM(CASE WHEN is_dsd = 0 AND is_hires = 0 AND is_lossless = 1 THEN 1 ELSE 0 END) as lossless,
           SUM(CASE WHEN is_lossless = 0 THEN 1 ELSE 0 END) as lossy
         FROM tracks`
      )
      .get() as { dsd: number; hires: number; lossless: number; lossy: number };

    const monthlyPlays = db
      .prepare(
        `SELECT strftime('%Y-%m', played_at) as month, COUNT(*) as plays
         FROM play_history
         WHERE played_at >= datetime('now', '-6 months')
         GROUP BY month ORDER BY month ASC`
      )
      .all();

    return {
      totalPlays: totals?.totalPlays || 0,
      totalHours: Number(((totals?.totalSec || 0) / 3600).toFixed(1)),
      topArtists,
      topAlbums,
      topGenres,
      formatBreakdown: {
        dsd: formats?.dsd || 0,
        hires: formats?.hires || 0,
        lossless: formats?.lossless || 0,
        lossy: formats?.lossy || 0,
      },
      monthlyPlays,
    };
  });

  // ---- v2.1: Listen Later (Reactive Queue) ----
  app.get('/api/listen-later', async () => {
    const db = getDb();
    const profileId = Number(getSetting('active_profile_id', '1')) || 1;
    const albums = db
      .prepare(
        `SELECT ll.id as listen_later_id, ll.note, ll.added_at as saved_at, a.*
         FROM listen_later ll JOIN albums a ON a.id = ll.album_id
         WHERE ll.profile_id = ? AND ll.album_id IS NOT NULL
         ORDER BY ll.added_at DESC`
      )
      .all(profileId);
    const tracks = db
      .prepare(
        `SELECT ll.id as listen_later_id, ll.note, ll.added_at as saved_at, t.*,
                a.title as album_title, a.cover_path, a.format_summary
         FROM listen_later ll
         JOIN tracks t ON t.id = ll.track_id
         LEFT JOIN albums a ON a.id = t.album_id
         WHERE ll.profile_id = ? AND ll.track_id IS NOT NULL
         ORDER BY ll.added_at DESC`
      )
      .all(profileId);
    return { profileId, albums, tracks };
  });

  app.post('/api/listen-later/toggle', async (req, reply) => {
    const body = (req.body as { albumId?: number; trackId?: number; note?: string }) || {};
    const albumId = body.albumId ? Number(body.albumId) : null;
    const trackId = body.trackId ? Number(body.trackId) : null;
    if (!albumId && !trackId) return reply.code(400).send({ error: 'albumId or trackId required' });
    const db = getDb();
    const profileId = Number(getSetting('active_profile_id', '1')) || 1;

    if (albumId) {
      const existing = db
        .prepare('SELECT id FROM listen_later WHERE profile_id = ? AND album_id = ?')
        .get(profileId, albumId) as { id: number } | undefined;
      if (existing) {
        db.prepare('DELETE FROM listen_later WHERE id = ?').run(existing.id);
        return { inListenLater: false };
      }
      db.prepare('INSERT INTO listen_later (profile_id, album_id, note) VALUES (?, ?, ?)').run(
        profileId,
        albumId,
        body.note || null
      );
      return { inListenLater: true };
    }

    const existing = db
      .prepare('SELECT id FROM listen_later WHERE profile_id = ? AND track_id = ?')
      .get(profileId, trackId) as { id: number } | undefined;
    if (existing) {
      db.prepare('DELETE FROM listen_later WHERE id = ?').run(existing.id);
      return { inListenLater: false };
    }
    db.prepare('INSERT INTO listen_later (profile_id, track_id, note) VALUES (?, ?, ?)').run(
      profileId,
      trackId,
      body.note || null
    );
    return { inListenLater: true };
  });

  app.delete('/api/listen-later/:id', async (req) => {
    const id = Number((req.params as any).id);
    const db = getDb();
    db.prepare('DELETE FROM listen_later WHERE id = ?').run(id);
    return { ok: true };
  });

  // ---- v2.1: Native PDF Booklets / Liner Notes ----
  app.get('/api/albums/:id/booklets', async (req, reply) => {
    const albumId = Number((req.params as any).id);
    const db = getDb();
    const album = db.prepare('SELECT id, folder_path FROM albums WHERE id = ?').get(albumId) as
      | { id: number; folder_path: string | null }
      | undefined;
    if (!album) return reply.code(404).send({ error: 'Album not found' });
    if (!album.folder_path || !fs.existsSync(album.folder_path)) {
      return { booklets: [] };
    }

    const rootDir = path.resolve(album.folder_path);
    const BOOKLET_SUBDIRS = new Set(['scans', 'booklet', 'booklets', 'artwork', 'liner notes']);
    const dirsToScan = [rootDir];
    try {
      for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
        if (entry.isDirectory() && BOOKLET_SUBDIRS.has(entry.name.toLowerCase())) {
          dirsToScan.push(path.join(rootDir, entry.name));
        }
      }
    } catch {
      // ignore unreadable root
    }

    const booklets: Array<{ name: string; relPath: string; size: number; url: string }> = [];
    for (const dir of dirsToScan) {
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.pdf')) continue;
        const full = path.join(dir, entry.name);
        const relPath = path.relative(rootDir, full).replace(/\\/g, '/');
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {
          size = 0;
        }
        booklets.push({
          name: entry.name,
          relPath,
          size,
          url: `/api/albums/${albumId}/booklets/file?name=${encodeURIComponent(relPath)}`,
        });
      }
    }
    return { booklets };
  });

  app.get('/api/albums/:id/booklets/file', async (req, reply) => {
    const albumId = Number((req.params as any).id);
    const relName = String((req.query as any)?.name || '').trim();
    if (
      !relName ||
      relName.includes('\0') ||
      relName.includes('..') ||
      relName.startsWith('/') ||
      relName.startsWith('\\') ||
      path.isAbsolute(relName) ||
      !relName.toLowerCase().endsWith('.pdf')
    ) {
      return reply.code(400).send({ error: 'Invalid PDF name' });
    }
    const db = getDb();
    const album = db.prepare('SELECT id, folder_path FROM albums WHERE id = ?').get(albumId) as
      | { id: number; folder_path: string | null }
      | undefined;
    if (!album || !album.folder_path) return reply.code(404).send({ error: 'Album folder not found' });

    const rootDir = path.resolve(album.folder_path);
    const resolved = path.resolve(rootDir, relName);
    if (!fs.existsSync(rootDir) || !fs.existsSync(resolved)) {
      return reply.code(404).send({ error: 'Booklet not found' });
    }
    let realRoot: string;
    let realTarget: string;
    try {
      realRoot = fs.realpathSync.native(rootDir);
      realTarget = fs.realpathSync.native(resolved);
    } catch {
      return reply.code(404).send({ error: 'Booklet not found' });
    }
    const relCheck = path.relative(realRoot, realTarget);
    const isInside = relCheck !== '' && !relCheck.startsWith('..') && !path.isAbsolute(relCheck);
    if (!isInside || !fs.statSync(realTarget).isFile()) {
      return reply.code(404).send({ error: 'Booklet not found' });
    }

    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `inline; filename="${path.basename(realTarget).replace(/"/g, '')}"`);
    return reply.send(fs.createReadStream(realTarget));
  });

  // ---- v2.1: Playlist / Smart Playlist Export (.m3u8 / .csv) ----
  app.get('/api/playlists/:id/export', async (req, reply) => {
    const id = Number((req.params as any).id);
    const format = String((req.query as any)?.format || 'm3u').toLowerCase() === 'csv' ? 'csv' : 'm3u';
    const db = getDb();
    const pl = db.prepare('SELECT id, name FROM playlists WHERE id = ?').get(id) as
      | { id: number; name: string }
      | undefined;
    if (!pl) return reply.code(404).send({ error: 'Playlist not found' });

    const tracks = db
      .prepare(
        `SELECT t.title, t.artist_name, a.title as album_title, t.duration_sec, t.codec,
                t.sample_rate, t.bit_depth, t.dynamic_range, t.file_path
         FROM playlist_tracks pt
         JOIN tracks t ON t.id = pt.track_id
         LEFT JOIN albums a ON a.id = t.album_id
         WHERE pt.playlist_id = ?
         ORDER BY pt.position ASC`
      )
      .all(id) as any[];

    const slug = pl.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || `playlist_${id}`;
    if (format === 'csv') {
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="${slug}.csv"`);
      return reply.send('\uFEFF' + formatPlaylistCsv(tracks));
    }
    reply.header('Content-Type', 'audio/x-mpegurl; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${slug}.m3u8"`);
    return reply.send(formatPlaylistM3u8(tracks, pl.name));
  });

  app.get('/api/smart-playlists/:id/export', async (req, reply) => {
    const id = Number((req.params as any).id);
    const format = String((req.query as any)?.format || 'm3u').toLowerCase() === 'csv' ? 'csv' : 'm3u';
    const db = getDb();
    const row = db
      .prepare('SELECT id, name, rules_json FROM smart_playlists WHERE id = ?')
      .get(id) as { id: number; name: string; rules_json: string } | undefined;
    if (!row) return reply.code(404).send({ error: 'Smart playlist not found' });
    let rules: Record<string, any> = {};
    try {
      rules = JSON.parse(row.rules_json);
    } catch {
      rules = {};
    }
    const tracks = evaluateSmartPlaylistTracks(db, rules, 1000);
    const slug = row.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || `smart_playlist_${id}`;
    if (format === 'csv') {
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="${slug}.csv"`);
      return reply.send('\uFEFF' + formatPlaylistCsv(tracks));
    }
    reply.header('Content-Type', 'audio/x-mpegurl; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${slug}.m3u8"`);
    return reply.send(formatPlaylistM3u8(tracks, row.name));
  });

  // ---- v2.1: 1-Click Backup & Restore (JSON + SQLite DB) ----
  app.get('/api/backup/export', async (_req, reply) => {
    const db = getDb();
    const today = new Date().toISOString().slice(0, 10);
    const settingsRows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
    const settings: Record<string, string> = {};
    for (const r of settingsRows) {
      if (!SECRET_SETTING_KEYS.has(r.key)) {
        settings[r.key] = r.value;
      }
    }

    const watched_folders = db.prepare('SELECT path, enabled FROM watched_folders').all();
    const user_profiles = db.prepare('SELECT id, name, avatar_color FROM user_profiles ORDER BY id ASC').all();
    const dsp_presets = db.prepare('SELECT name, config_json FROM dsp_presets').all();
    const bookmarks = db.prepare('SELECT name, filters_json FROM bookmarks').all();
    const smart_playlists = db.prepare('SELECT name, rules_json, profile_id FROM smart_playlists').all();

    const playlistRows = db.prepare('SELECT id, name, description FROM playlists').all() as Array<{
      id: number;
      name: string;
      description: string | null;
    }>;
    const playlists = playlistRows.map((pl) => {
      const tracks = db
        .prepare(
          `SELECT t.file_path, pt.position
           FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id
           WHERE pt.playlist_id = ? ORDER BY pt.position ASC`
        )
        .all(pl.id) as Array<{ file_path: string; position: number }>;
      return { name: pl.name, description: pl.description, tracks };
    });

    const listen_later = db
      .prepare(
        `SELECT ll.profile_id, ll.note, a.title as album_title, a.album_artist, t.file_path as track_file_path
         FROM listen_later ll
         LEFT JOIN albums a ON a.id = ll.album_id
         LEFT JOIN tracks t ON t.id = ll.track_id`
      )
      .all();

    const albumNotes = db
      .prepare(
        "SELECT title, album_artist, personal_notes, personal_links_json FROM albums WHERE personal_notes IS NOT NULL OR personal_links_json != '[]'"
      )
      .all();
    const artistNotes = db
      .prepare(
        "SELECT name, personal_notes, personal_links_json FROM artists WHERE personal_notes IS NOT NULL OR personal_links_json != '[]'"
      )
      .all();
    const trackNotes = db
      .prepare('SELECT file_path, personal_notes FROM tracks WHERE personal_notes IS NOT NULL')
      .all();

    const payload = {
      app: 'sonora',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      watched_folders,
      user_profiles,
      dsp_presets,
      bookmarks,
      smart_playlists,
      playlists,
      listen_later,
      personal_notes: {
        albums: albumNotes,
        artists: artistNotes,
        tracks: trackNotes,
      },
    };

    reply.header('Content-Type', 'application/json; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="sonora-backup-${today}.json"`);
    return reply.send(JSON.stringify(payload, null, 2));
  });

  app.get('/api/backup/db', async (_req, reply) => {
    const db = getDb();
    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
    } catch {
      // ignore checkpoint errors on in-memory DBs
    }
    if (!fs.existsSync(DB_PATH)) {
      return reply.code(404).send({ error: 'Database file not found' });
    }
    const today = new Date().toISOString().slice(0, 10);
    reply.header('Content-Type', 'application/x-sqlite3');
    reply.header('Content-Disposition', `attachment; filename="sonora-${today}.db"`);
    return reply.send(fs.createReadStream(DB_PATH));
  });

  app.post('/api/backup/import', async (req, reply) => {
    if (getSetting('party_mode_enabled', 'false') === 'true') {
      return reply.code(403).send({ error: 'Modo Fiesta activo: edición bloqueada.' });
    }
    const data = (req.body as any) || {};
    if (!data || typeof data !== 'object') {
      return reply.code(400).send({ error: 'Backup JSON inválido' });
    }
    const db = getDb();
    const counts: Record<string, number> = {
      settings: 0,
      folders: 0,
      profiles: 0,
      dspPresets: 0,
      bookmarks: 0,
      smartPlaylists: 0,
      playlists: 0,
      listenLater: 0,
      notes: 0,
    };

    if (data.settings && typeof data.settings === 'object') {
      const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
      for (const [k, v] of Object.entries(data.settings)) {
        upsert.run(String(k), String(v ?? ''));
        counts.settings++;
      }
    }

    if (Array.isArray(data.watched_folders)) {
      const ins = db.prepare('INSERT OR IGNORE INTO watched_folders (path, enabled) VALUES (?, ?)');
      for (const f of data.watched_folders) {
        if (!f?.path) continue;
        ins.run(String(f.path), f.enabled ? 1 : 0);
        counts.folders++;
      }
    }

    if (Array.isArray(data.user_profiles)) {
      const ins = db.prepare('INSERT OR IGNORE INTO user_profiles (name, avatar_color) VALUES (?, ?)');
      for (const p of data.user_profiles) {
        if (!p?.name) continue;
        ins.run(String(p.name), String(p.avatar_color || '#6B6ED9'));
        counts.profiles++;
      }
    }

    if (Array.isArray(data.dsp_presets)) {
      const ins = db.prepare('INSERT OR REPLACE INTO dsp_presets (name, config_json) VALUES (?, ?)');
      for (const p of data.dsp_presets) {
        if (!p?.name || !p?.config_json) continue;
        ins.run(String(p.name), typeof p.config_json === 'string' ? p.config_json : JSON.stringify(p.config_json));
        counts.dspPresets++;
      }
    }

    if (Array.isArray(data.bookmarks)) {
      const ins = db.prepare('INSERT INTO bookmarks (name, filters_json) VALUES (?, ?)');
      for (const b of data.bookmarks) {
        if (!b?.name || !b?.filters_json) continue;
        const exists = db.prepare('SELECT id FROM bookmarks WHERE name = ?').get(String(b.name));
        if (!exists) {
          ins.run(String(b.name), typeof b.filters_json === 'string' ? b.filters_json : JSON.stringify(b.filters_json));
          counts.bookmarks++;
        }
      }
    }

    if (Array.isArray(data.smart_playlists)) {
      const ins = db.prepare('INSERT INTO smart_playlists (name, rules_json, profile_id) VALUES (?, ?, ?)');
      for (const sp of data.smart_playlists) {
        if (!sp?.name || !sp?.rules_json) continue;
        const exists = db.prepare('SELECT id FROM smart_playlists WHERE name = ?').get(String(sp.name));
        if (!exists) {
          ins.run(
            String(sp.name),
            typeof sp.rules_json === 'string' ? sp.rules_json : JSON.stringify(sp.rules_json),
            Number(sp.profile_id) || 1
          );
          counts.smartPlaylists++;
        }
      }
    }

    if (Array.isArray(data.playlists)) {
      for (const pl of data.playlists) {
        if (!pl?.name) continue;
        db.prepare('INSERT OR IGNORE INTO playlists (name, description) VALUES (?, ?)').run(
          String(pl.name),
          pl.description || null
        );
        const plRow = db.prepare('SELECT id FROM playlists WHERE name = ?').get(String(pl.name)) as { id: number };
        if (Array.isArray(pl.tracks)) {
          for (let i = 0; i < pl.tracks.length; i++) {
            const tr = pl.tracks[i];
            if (!tr?.file_path) continue;
            const tRow = db.prepare('SELECT id FROM tracks WHERE file_path = ?').get(String(tr.file_path)) as
              | { id: number }
              | undefined;
            if (tRow) {
              db.prepare('INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)').run(
                plRow.id,
                tRow.id,
                Number.isFinite(Number(tr.position)) ? Number(tr.position) : i
              );
            }
          }
        }
        counts.playlists++;
      }
    }

    if (Array.isArray(data.listen_later)) {
      for (const ll of data.listen_later) {
        const profileId = Number(ll?.profile_id) || 1;
        if (ll?.track_file_path) {
          const tRow = db.prepare('SELECT id FROM tracks WHERE file_path = ?').get(String(ll.track_file_path)) as
            | { id: number }
            | undefined;
          if (tRow) {
            const exists = db
              .prepare('SELECT id FROM listen_later WHERE profile_id = ? AND track_id = ?')
              .get(profileId, tRow.id);
            if (!exists) {
              db.prepare('INSERT INTO listen_later (profile_id, track_id, note) VALUES (?, ?, ?)').run(
                profileId,
                tRow.id,
                ll.note || null
              );
              counts.listenLater++;
            }
          }
        } else if (ll?.album_title) {
          const aRow = db
            .prepare('SELECT id FROM albums WHERE title = ? AND COALESCE(album_artist, \'\') = COALESCE(?, \'\') LIMIT 1')
            .get(String(ll.album_title), ll.album_artist || '') as { id: number } | undefined;
          if (aRow) {
            const exists = db
              .prepare('SELECT id FROM listen_later WHERE profile_id = ? AND album_id = ?')
              .get(profileId, aRow.id);
            if (!exists) {
              db.prepare('INSERT INTO listen_later (profile_id, album_id, note) VALUES (?, ?, ?)').run(
                profileId,
                aRow.id,
                ll.note || null
              );
              counts.listenLater++;
            }
          }
        }
      }
    }

    if (data.personal_notes && typeof data.personal_notes === 'object') {
      if (Array.isArray(data.personal_notes.albums)) {
        for (const a of data.personal_notes.albums) {
          if (!a?.title) continue;
          db.prepare(
            'UPDATE albums SET personal_notes = ?, personal_links_json = ? WHERE title = ? AND COALESCE(album_artist, \'\') = COALESCE(?, \'\')'
          ).run(
            a.personal_notes ?? null,
            typeof a.personal_links_json === 'string' ? a.personal_links_json : '[]',
            String(a.title),
            a.album_artist || ''
          );
          counts.notes++;
        }
      }
      if (Array.isArray(data.personal_notes.artists)) {
        for (const ar of data.personal_notes.artists) {
          if (!ar?.name) continue;
          db.prepare('UPDATE artists SET personal_notes = ?, personal_links_json = ? WHERE name = ?').run(
            ar.personal_notes ?? null,
            typeof ar.personal_links_json === 'string' ? ar.personal_links_json : '[]',
            String(ar.name)
          );
          counts.notes++;
        }
      }
      if (Array.isArray(data.personal_notes.tracks)) {
        for (const tr of data.personal_notes.tracks) {
          if (!tr?.file_path) continue;
          db.prepare('UPDATE tracks SET personal_notes = ? WHERE file_path = ?').run(
            tr.personal_notes ?? null,
            String(tr.file_path)
          );
          counts.notes++;
        }
      }
    }

    emitMetadataUpdated({ kind: 'batch' });
    return { ok: true, restored: counts };
  });

  // ---- Family Profiles (Multi-User) ----
  const PROFILE_COLORS = ['#6B6ED9', '#57C6B9', '#D97B55', '#9797F6', '#5D9CE0', '#C9544B'];

  app.get('/api/profiles', async () => {
    const db = getDb();
    const activeProfileId = Number(getSetting('active_profile_id', '1')) || 1;
    const profiles = db
      .prepare(
        `SELECT p.id, p.name, p.avatar_color, p.created_at,
                (SELECT COUNT(*) FROM profile_favorites pf WHERE pf.profile_id = p.id) as favoritesCount
         FROM user_profiles p ORDER BY p.id ASC`
      )
      .all();
    return { activeProfileId, profiles };
  });

  app.post('/api/profiles', async (req, reply) => {
    const body = (req.body as { name?: string; avatar_color?: string }) || {};
    const name = String(body.name || '').trim().slice(0, 40);
    if (!name) return reply.code(400).send({ error: 'name required' });
    const db = getDb();
    const countRow = db.prepare('SELECT COUNT(*) as c FROM user_profiles').get() as { c: number };
    const color = body.avatar_color || PROFILE_COLORS[(countRow?.c || 0) % PROFILE_COLORS.length];
    try {
      const info = db
        .prepare('INSERT INTO user_profiles (name, avatar_color) VALUES (?, ?)')
        .run(name, color);
      return db
        .prepare('SELECT id, name, avatar_color, created_at FROM user_profiles WHERE id = ?')
        .get(Number(info.lastInsertRowid));
    } catch {
      return reply.code(409).send({ error: 'Ya existe un perfil con ese nombre.' });
    }
  });

  app.post('/api/profiles/select', async (req, reply) => {
    const body = (req.body as { id?: number }) || {};
    const id = Number(body.id);
    if (!id) return reply.code(400).send({ error: 'id required' });
    const db = getDb();
    const row = db.prepare('SELECT id, name, avatar_color FROM user_profiles WHERE id = ?').get(id);
    if (!row) return reply.code(404).send({ error: 'Profile not found' });
    setSetting('active_profile_id', String(id));
    emitMetadataUpdated({ kind: 'batch' });
    return { ok: true, activeProfileId: id, profile: row };
  });

  app.delete('/api/profiles/:id', async (req, reply) => {
    const id = Number((req.params as any).id);
    if (id === 1) return reply.code(400).send({ error: 'No se puede eliminar el perfil Principal.' });
    const db = getDb();
    db.prepare('DELETE FROM user_profiles WHERE id = ?').run(id);
    if (Number(getSetting('active_profile_id', '1')) === id) {
      setSetting('active_profile_id', '1');
    }
    emitMetadataUpdated({ kind: 'batch' });
    return { ok: true };
  });

  // ---- Multi-language i18n (Native es/en + One-Time LLM Translation Cache) ----
  app.get('/api/i18n/languages', async () => {
    return listLanguages();
  });

  app.get('/api/i18n/:lang', async (req) => {
    const { lang } = req.params as { lang: string };
    return getLanguageBundle(lang);
  });

  app.post('/api/i18n/select', async (req, reply) => {
    const { lang } = (req.body as { lang?: string }) || {};
    if (!lang) return reply.code(400).send({ error: 'lang required' });
    try {
      return selectActiveLanguage(lang);
    } catch (err: any) {
      return reply.code(400).send({ error: err?.message || 'Could not select language' });
    }
  });

  app.post('/api/i18n/translate', async (req, reply) => {
    const { lang, label, force, activate } =
      (req.body as { lang?: string; label?: string; force?: boolean; activate?: boolean }) || {};
    if (!lang) return reply.code(400).send({ error: 'lang required' });
    try {
      const bundle = await translateLanguageOnce(lang, label, Boolean(force));
      if (activate !== false) {
        setSetting('ui_language', bundle.lang);
        emitMetadataUpdated({ kind: 'i18n' });
      }
      return bundle;
    } catch (err: any) {
      return reply.code(502).send({ error: err?.message || 'Translation failed' });
    }
  });

  app.delete('/api/i18n/:lang', async (req, reply) => {
    const { lang } = req.params as { lang: string };
    try {
      return deleteCachedLanguage(lang);
    } catch (err: any) {
      return reply.code(400).send({ error: err?.message || 'Could not delete language' });
    }
  });

  // ---- Centralized Donations Config (Single Source of Truth) ----
  app.get('/api/donations', async () => {
    const candidates = [
      path.resolve(process.cwd(), 'docs', 'donations-config.json'),
      path.resolve(process.cwd(), '..', 'docs', 'donations-config.json'),
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          return JSON.parse(fs.readFileSync(candidate, 'utf8'));
        }
      } catch {
        // fall through to embedded default
      }
    }
    return {
      version: 1,
      projectUrl: 'https://github.com/fbarberis/sonora',
      fundingPageUrl: 'https://fbarberis.github.io/sonora/#donaciones',
      continuityGuarantee:
        'Si el proyecto alguna vez se queda sin soporte oficial, será publicado en código abierto con licencia gratuita para uso particular.',
      fallbackNote:
        'Estamos terminando de habilitar las cuentas oficiales de donación. Mientras tanto, dejar una estrella en GitHub, reportar un bug o compartir Sonora ayuda muchísimo.',
      channels: {
        kofi: { enabled: false, label: 'Ko-fi (Internacional)', url: '' },
        cafecito: { enabled: false, label: 'Cafecito (Argentina)', url: '' },
        mercadopago: { enabled: false, label: 'Mercado Pago (ARS)', url: '', alias: '', cvu: '' },
        github_sponsors: {
          enabled: false,
          label: 'GitHub Sponsors',
          username: 'fbarberis',
          url: 'https://github.com/sponsors/fbarberis',
        },
        crypto: { enabled: false, label: 'Crypto (Directo)', wallets: [] },
      },
    };
  });
}
