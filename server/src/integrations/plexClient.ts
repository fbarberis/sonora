import crypto from 'node:crypto';
import { getDb, getSetting, rebuildFtsIndex, setSetting } from '../db/index.js';

export interface PlexConfig {
  url: string;
  token: string;
  clientId: string;
  serverName: string;
  lastSync: string;
}

export interface PlexMusicSection {
  key: string;
  title: string;
}

const LOSSLESS_CODECS = new Set(['flac', 'alac', 'wav', 'aiff', 'pcm', 'dsf', 'dff', 'dsd', 'ape', 'wv', 'tta']);

function normalizeBaseUrl(raw: string): string {
  const trimmed = (raw || 'http://127.0.0.1:32400').trim().replace(/\/+$/, '');
  return trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `http://${trimmed}`;
}

export function ensurePlexClientId(): string {
  let cid = getSetting('plex_client_id', '').trim();
  if (!cid) {
    cid = `sonora-${crypto.randomUUID()}`;
    setSetting('plex_client_id', cid);
  }
  return cid;
}

export function getPlexConfig(): PlexConfig {
  return {
    url: normalizeBaseUrl(getSetting('plex_url', 'http://127.0.0.1:32400')),
    token: getSetting('plex_token', '').trim(),
    clientId: ensurePlexClientId(),
    serverName: getSetting('plex_server_name', '').trim(),
    lastSync: getSetting('plex_last_sync', '').trim(),
  };
}

export function savePlexConfig(patch: { url?: string; token?: string; serverName?: string }): PlexConfig {
  if (patch.url !== undefined) setSetting('plex_url', normalizeBaseUrl(patch.url));
  if (patch.token !== undefined) setSetting('plex_token', patch.token.trim());
  if (patch.serverName !== undefined) setSetting('plex_server_name', patch.serverName.trim());
  return getPlexConfig();
}

export function getPlexHeaders(token?: string): Record<string, string> {
  const cfg = getPlexConfig();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Plex-Product': 'Sonora',
    'X-Plex-Version': '2.0.0',
    'X-Plex-Client-Identifier': cfg.clientId,
    'X-Plex-Platform': process.platform,
    'X-Plex-Device-Name': 'Sonora Core',
  };
  const useToken = token !== undefined ? token.trim() : cfg.token;
  if (useToken) headers['X-Plex-Token'] = useToken;
  return headers;
}

export async function detectLocalPlex(): Promise<{ found: boolean; url: string; machineIdentifier?: string }> {
  const url = 'http://127.0.0.1:32400';
  try {
    const res = await fetch(`${url}/identity`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return { found: false, url };
    const data: any = await res.json().catch(() => ({}));
    return {
      found: true,
      url,
      machineIdentifier: data?.MediaContainer?.machineIdentifier,
    };
  } catch {
    return { found: false, url };
  }
}

export async function requestPlexPin(): Promise<{ id: number; code: string; authUrl: string }> {
  const clientId = ensurePlexClientId();
  const res = await fetch('https://plex.tv/api/v2/pins?strong=true', {
    method: 'POST',
    headers: getPlexHeaders(''),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Plex.tv PIN error (${res.status})`);
  const data: any = await res.json();
  const id = Number(data.id);
  const code = String(data.code || '');
  if (!id || !code) throw new Error('Invalid Plex.tv PIN response');
  const authUrl = `https://app.plex.tv/auth#?clientID=${encodeURIComponent(clientId)}&code=${encodeURIComponent(code)}&context%5Bdevice%5D%5Bproduct%5D=Sonora`;
  return { id, code, authUrl };
}

export async function pollPlexPin(pinId: number): Promise<{ authenticated: boolean; token?: string }> {
  const res = await fetch(`https://plex.tv/api/v2/pins/${encodeURIComponent(String(pinId))}`, {
    headers: getPlexHeaders(''),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Plex.tv poll error (${res.status})`);
  const data: any = await res.json();
  const authToken = data?.authToken ? String(data.authToken).trim() : '';
  if (authToken) {
    setSetting('plex_token', authToken);
    return { authenticated: true, token: authToken };
  }
  return { authenticated: false };
}

export async function testPlexConnection(
  urlOverride?: string,
  tokenOverride?: string
): Promise<{ ok: boolean; serverName?: string; musicSections: PlexMusicSection[]; error?: string }> {
  const cfg = getPlexConfig();
  const baseUrl = normalizeBaseUrl(urlOverride || cfg.url);
  const token = (tokenOverride !== undefined ? tokenOverride : cfg.token).trim();
  if (!token) {
    return { ok: false, musicSections: [], error: 'Missing X-Plex-Token' };
  }

  try {
    const [identRes, secRes] = await Promise.all([
      fetch(`${baseUrl}/`, { headers: getPlexHeaders(token), signal: AbortSignal.timeout(6000) }),
      fetch(`${baseUrl}/library/sections`, { headers: getPlexHeaders(token), signal: AbortSignal.timeout(6000) }),
    ]);

    if (!secRes.ok) {
      return { ok: false, musicSections: [], error: `Plex HTTP ${secRes.status}` };
    }

    const identData: any = identRes.ok ? await identRes.json().catch(() => ({})) : {};
    const serverName = String(identData?.MediaContainer?.friendlyName || 'Plex Media Server');
    const secData: any = await secRes.json();
    const dirs = Array.isArray(secData?.MediaContainer?.Directory) ? secData.MediaContainer.Directory : [];
    const musicSections: PlexMusicSection[] = dirs
      .filter((d: any) => d.type === 'artist')
      .map((d: any) => ({ key: String(d.key), title: String(d.title || 'Music') }));

    if (!urlOverride && !tokenOverride) {
      setSetting('plex_server_name', serverName);
    }

    return { ok: true, serverName, musicSections };
  } catch (err: any) {
    return { ok: false, musicSections: [], error: err?.message || 'Connection failed' };
  }
}

export function getPlexStreamUrl(externalUrl: string): string {
  const cfg = getPlexConfig();
  if (!cfg.token) throw new Error('Plex token is not configured');
  const cleanPath = externalUrl.startsWith('/') ? externalUrl : `/${externalUrl}`;
  const sep = cleanPath.includes('?') ? '&' : '?';
  return `${cfg.url}${cleanPath}${sep}X-Plex-Token=${encodeURIComponent(cfg.token)}`;
}

export function getPlexArtUrl(artPath: string): string {
  const cfg = getPlexConfig();
  if (!cfg.token) throw new Error('Plex token is not configured');
  const cleanPath = artPath.startsWith('/') ? artPath : `/${artPath}`;
  const sep = cleanPath.includes('?') ? '&' : '?';
  return `${cfg.url}${cleanPath}${sep}X-Plex-Token=${encodeURIComponent(cfg.token)}`;
}

export function getPlexLibraryCounts(): { artists: number; albums: number; tracks: number; playlists: number } {
  const db = getDb();
  const artists = Number((db.prepare("SELECT COUNT(*) as c FROM artists WHERE source = 'plex'").get() as any)?.c || 0);
  const albums = Number((db.prepare("SELECT COUNT(*) as c FROM albums WHERE source = 'plex'").get() as any)?.c || 0);
  const tracks = Number((db.prepare("SELECT COUNT(*) as c FROM tracks WHERE source = 'plex'").get() as any)?.c || 0);
  const playlists = Number((db.prepare("SELECT COUNT(*) as c FROM playlists WHERE source = 'plex'").get() as any)?.c || 0);
  return { artists, albums, tracks, playlists };
}

export async function syncPlexMusicLibrary(sectionKey?: string): Promise<{
  artists: number;
  albums: number;
  tracks: number;
  playlists: number;
  serverName: string;
}> {
  const cfg = getPlexConfig();
  const test = await testPlexConnection(cfg.url, cfg.token);
  if (!test.ok) throw new Error(test.error || 'Could not connect to Plex');
  setSetting('plex_server_name', test.serverName || 'Plex Media Server');

  const sections = sectionKey
    ? test.musicSections.filter((s) => s.key === sectionKey)
    : test.musicSections;
  if (sections.length === 0) {
    throw new Error('No music library sections found in Plex');
  }

  const db = getDb();
  const touchedAlbumIds = new Set<number>();
  let syncedTracks = 0;

  const findArtist = db.prepare('SELECT id, image_path FROM artists WHERE name = ?');
  const insertArtist = db.prepare(
    "INSERT INTO artists (name, image_path, source, external_id) VALUES (?, ?, 'plex', ?)"
  );
  const findAlbum = db.prepare('SELECT id FROM albums WHERE title = ? AND album_artist = ? AND source = ?');
  const insertAlbum = db.prepare(
    `INSERT INTO albums (title, artist_id, album_artist, folder_path, year, label, cover_path, format_summary, primary_codec, max_sample_rate, max_bit_depth, is_lossless, is_hires, is_dsd, source, external_id, source_meta_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'plex', ?, ?)`
  );
  const upsertTrack = db.prepare(
    `INSERT INTO tracks (album_id, artist_id, title, artist_name, disc_number, track_number, duration_sec, file_path, file_size, codec, sample_rate, bit_depth, channels, bitrate, is_lossless, is_hires, is_dsd, source, external_id, external_url, source_meta_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'plex', ?, ?, ?)
     ON CONFLICT(file_path) DO UPDATE SET
       album_id = excluded.album_id,
       artist_id = excluded.artist_id,
       title = excluded.title,
       artist_name = excluded.artist_name,
       disc_number = excluded.disc_number,
       track_number = excluded.track_number,
       duration_sec = excluded.duration_sec,
       file_size = excluded.file_size,
       codec = excluded.codec,
       sample_rate = excluded.sample_rate,
       bit_depth = excluded.bit_depth,
       channels = excluded.channels,
       bitrate = excluded.bitrate,
       is_lossless = excluded.is_lossless,
       is_hires = excluded.is_hires,
       is_dsd = excluded.is_dsd,
       external_url = excluded.external_url,
       source_meta_json = excluded.source_meta_json`
  );

  for (const sec of sections) {
    const res = await fetch(`${cfg.url}/library/sections/${encodeURIComponent(sec.key)}/all?type=10`, {
      headers: getPlexHeaders(cfg.token),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`Plex section ${sec.title} HTTP ${res.status}`);
    const data: any = await res.json();
    const items: any[] = Array.isArray(data?.MediaContainer?.Metadata) ? data.MediaContainer.Metadata : [];

    const tx = db.transaction(() => {
      for (const item of items) {
        const ratingKey = String(item.ratingKey || '');
        if (!ratingKey) continue;
        const media = Array.isArray(item.Media) ? item.Media[0] : null;
        const part = media && Array.isArray(media.Part) ? media.Part[0] : null;
        const stream = part && Array.isArray(part.Stream) ? part.Stream.find((s: any) => s.streamType === 2) : null;
        const partKey = part?.key ? String(part.key) : '';
        if (!partKey) continue;

        const artistName = String(item.grandparentTitle || item.originalTitle || 'Unknown Artist').trim();
        const albumTitle = String(item.parentTitle || 'Unknown Album').trim();
        const trackTitle = String(item.title || 'Untitled').trim();
        const year = Number(item.parentYear || item.year) || null;
        const thumb = item.parentThumb || item.thumb || '';
        const coverPath = thumb ? `/api/plex/art?path=${encodeURIComponent(String(thumb))}` : null;
        const artistThumb = item.grandparentThumb ? `/api/plex/art?path=${encodeURIComponent(String(item.grandparentThumb))}` : null;

        const codecRaw = String(stream?.codec || media?.audioCodec || part?.container || 'FLAC').toLowerCase();
        const fileExt = String(part?.file || '').toLowerCase();
        const isDsd = /(dsd|dsf|dff)/i.test(codecRaw) || /\.(dsf|dff)$/.test(fileExt) ? 1 : 0;
        const codec = isDsd ? 'DSD' : codecRaw.toUpperCase();
        const rawRate = Number(stream?.samplingRate || 0);
        const rawDepth = Number(stream?.bitDepth || 0);
        const sampleRate = rawRate > 0 ? rawRate : isDsd ? 2822400 : 0;
        const bitDepth = rawDepth > 0 ? rawDepth : isDsd ? 1 : 0;
        const channels = Number(media?.audioChannels || stream?.channels || 2);
        const bitrate = Number(media?.bitrate || 0);
        const isLossless = LOSSLESS_CODECS.has(codecRaw) || /(flac|alac|wav|aiff|pcm|ape|wv|dsd|dsf|dff)/i.test(codecRaw) || isDsd ? 1 : 0;
        const isHires = isDsd || sampleRate > 48000 || bitDepth > 16 ? 1 : 0;
        const formatSummary = isDsd
          ? `DSD${sampleRate >= 5000000 ? '128' : '64'}`
          : bitDepth && sampleRate
          ? `${codec} ${bitDepth}/${(sampleRate / 1000).toFixed(sampleRate % 1000 === 0 ? 0 : 1)}`
          : codec;

        let artistRow = findArtist.get(artistName) as { id: number; image_path: string | null } | undefined;
        let artistId: number;
        if (!artistRow) {
          const info = insertArtist.run(artistName, artistThumb, String(item.grandparentRatingKey || ''));
          artistId = Number(info.lastInsertRowid);
        } else {
          artistId = artistRow.id;
        }

        let albumRow = findAlbum.get(albumTitle, artistName, 'plex') as { id: number } | undefined;
        let albumId: number;
        if (!albumRow) {
          const info = insertAlbum.run(
            albumTitle,
            artistId,
            artistName,
            `plex://album/${item.parentRatingKey || ratingKey}`,
            year,
            item.studio ? String(item.studio) : null,
            coverPath,
            formatSummary,
            codec,
            sampleRate,
            bitDepth,
            isLossless,
            isHires,
            isDsd,
            String(item.parentRatingKey || ratingKey),
            JSON.stringify({ sectionKey: sec.key, sectionTitle: sec.title, ratingKey: item.parentRatingKey || null })
          );
          albumId = Number(info.lastInsertRowid);
        } else {
          albumId = albumRow.id;
        }
        touchedAlbumIds.add(albumId);

        const filePath = `plex://${ratingKey}`;
        upsertTrack.run(
          albumId,
          artistId,
          trackTitle,
          artistName,
          Number(item.parentIndex || 1),
          Number(item.index || 0),
          Number(item.duration || 0) / 1000,
          filePath,
          Number(part?.size || 0),
          codec,
          sampleRate,
          bitDepth,
          channels,
          bitrate,
          isLossless,
          isHires,
          isDsd,
          ratingKey,
          partKey,
          JSON.stringify({ sectionKey: sec.key, userRating: item.userRating || null })
        );
        syncedTracks++;
      }
    });
    tx();
  }

  // Recompute album aggregate stats
  const updateAlbumStats = db.prepare(`
    UPDATE albums SET
      track_count = (SELECT COUNT(*) FROM tracks WHERE album_id = albums.id),
      total_duration_sec = COALESCE((SELECT SUM(duration_sec) FROM tracks WHERE album_id = albums.id), 0),
      max_sample_rate = COALESCE((SELECT MAX(sample_rate) FROM tracks WHERE album_id = albums.id), max_sample_rate),
      max_bit_depth = COALESCE((SELECT MAX(bit_depth) FROM tracks WHERE album_id = albums.id), max_bit_depth)
    WHERE id = ?
  `);
  const statsTx = db.transaction(() => {
    for (const aid of touchedAlbumIds) {
      updateAlbumStats.run(aid);
    }
  });
  statsTx();

  // Sync Plex audio playlists
  let syncedPlaylists = 0;
  try {
    const plRes = await fetch(`${cfg.url}/playlists?playlistType=audio`, {
      headers: getPlexHeaders(cfg.token),
      signal: AbortSignal.timeout(15000),
    });
    if (plRes.ok) {
      const plData: any = await plRes.json();
      const pls: any[] = Array.isArray(plData?.MediaContainer?.Metadata) ? plData.MediaContainer.Metadata : [];
      for (const pl of pls) {
        const plKey = String(pl.ratingKey || '');
        const plTitle = `[Plex] ${String(pl.title || 'Playlist').trim()}`;
        if (!plKey) continue;
        db.prepare(
          `INSERT INTO playlists (name, description, source, external_id, updated_at)
           VALUES (?, ?, 'plex', ?, datetime('now'))
           ON CONFLICT(name) DO UPDATE SET description = excluded.description, external_id = excluded.external_id, updated_at = datetime('now')`
        ).run(plTitle, pl.summary ? String(pl.summary) : 'Synced from Plex Music Library', plKey);
        const plRow = db.prepare('SELECT id FROM playlists WHERE name = ?').get(plTitle) as { id: number } | undefined;
        if (!plRow) continue;

        const itemsRes = await fetch(`${cfg.url}/playlists/${encodeURIComponent(plKey)}/items`, {
          headers: getPlexHeaders(cfg.token),
          signal: AbortSignal.timeout(15000),
        });
        if (!itemsRes.ok) continue;
        const itemsData: any = await itemsRes.json();
        const plItems: any[] = Array.isArray(itemsData?.MediaContainer?.Metadata) ? itemsData.MediaContainer.Metadata : [];
        db.prepare('DELETE FROM playlist_tracks WHERE playlist_id = ?').run(plRow.id);
        const insPt = db.prepare('INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)');
        const findTrackByExt = db.prepare("SELECT id FROM tracks WHERE source = 'plex' AND external_id = ?");
        plItems.forEach((it, idx) => {
          const tr = findTrackByExt.get(String(it.ratingKey || '')) as { id: number } | undefined;
          if (tr) insPt.run(plRow.id, tr.id, idx);
        });
        syncedPlaylists++;
      }
    }
  } catch {
    // Playlist sync is best-effort
  }

  rebuildFtsIndex();
  setSetting('plex_last_sync', new Date().toISOString());
  const counts = getPlexLibraryCounts();
  return {
    artists: counts.artists,
    albums: counts.albums,
    tracks: syncedTracks || counts.tracks,
    playlists: syncedPlaylists || counts.playlists,
    serverName: test.serverName || cfg.serverName || 'Plex Media Server',
  };
}

export function removePlexLibrary(): { removedTracks: number; removedAlbums: number; removedPlaylists: number } {
  const db = getDb();
  const removedTracks = Number((db.prepare("DELETE FROM tracks WHERE source = 'plex'").run()).changes || 0);
  const removedAlbums = Number((db.prepare("DELETE FROM albums WHERE source = 'plex'").run()).changes || 0);
  const removedPlaylists = Number((db.prepare("DELETE FROM playlists WHERE source = 'plex'").run()).changes || 0);
  db.prepare(
    "DELETE FROM artists WHERE source = 'plex' AND NOT EXISTS (SELECT 1 FROM albums WHERE albums.artist_id = artists.id)"
  ).run();
  rebuildFtsIndex();
  setSetting('plex_last_sync', '');
  return { removedTracks, removedAlbums, removedPlaylists };
}
