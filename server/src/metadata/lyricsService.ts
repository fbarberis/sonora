import fs from 'node:fs';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { getDb } from '../db/index.js';

const USER_AGENT = 'SonoraMusicPlayer/1.1 (clean-room open-source)';

export interface LyricsResult {
  synced: string | null;
  plain: string | null;
  source: string | null;
  fetchedAt: string | null;
}

function readSidecarLyrics(filePath: string): { synced: string | null; plain: string | null; source: string | null } {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath, path.extname(filePath));
  const lrcPath = path.join(dir, `${base}.lrc`);
  if (fs.existsSync(lrcPath)) {
    try {
      const content = fs.readFileSync(lrcPath, 'utf8').trim();
      if (content) return { synced: content, plain: stripLrcTimestamps(content), source: 'local-lrc' };
    } catch {
      // ignore
    }
  }
  const txtPath = path.join(dir, `${base}.txt`);
  if (fs.existsSync(txtPath)) {
    try {
      const content = fs.readFileSync(txtPath, 'utf8').trim();
      if (content && content.length > 20) {
        const looksSynced = /\[\d{1,2}:\d{2}(?:\.\d+)?\]/.test(content);
        return looksSynced
          ? { synced: content, plain: stripLrcTimestamps(content), source: 'local-txt' }
          : { synced: null, plain: content, source: 'local-txt' };
      }
    } catch {
      // ignore
    }
  }
  return { synced: null, plain: null, source: null };
}

export function stripLrcTimestamps(lrc: string): string {
  return lrc
    .split(/\r?\n/)
    .map((line) => line.replace(/\[\d{1,2}:\d{2}(?:\.\d+)?\]/g, '').trim())
    .filter((line) => line && !/^\[(ti|ar|al|by|offset|length):/i.test(line))
    .join('\n');
}

export function extractEmbeddedLyrics(lyricsArr: unknown): { synced: string | null; plain: string | null; source: string | null } {
  if (!Array.isArray(lyricsArr) || lyricsArr.length === 0) {
    return { synced: null, plain: null, source: null };
  }
  const lrcRe = /\[\d{1,2}:\d{2}(?:\.\d+)?\]/;
  for (const entry of lyricsArr) {
    if (typeof entry === 'string') {
      const raw = entry.trim();
      if (raw && raw !== '[object Object]') {
        return lrcRe.test(raw)
          ? { synced: raw, plain: stripLrcTimestamps(raw), source: 'embedded' }
          : { synced: null, plain: raw, source: 'embedded' };
      }
      continue;
    }
    if (entry && typeof entry === 'object') {
      const obj = entry as { text?: unknown; syncText?: unknown };
      if (Array.isArray(obj.syncText) && obj.syncText.length > 0) {
        const lines = obj.syncText
          .filter((item: any) => item && typeof item.text === 'string')
          .map((item: any) => {
            const ms = Number(item.timestamp ?? 0);
            const mins = Math.floor(Math.max(0, ms) / 60000);
            const secs = ((Math.max(0, ms) % 60000) / 1000).toFixed(2).padStart(5, '0');
            return `[${String(mins).padStart(2, '0')}:${secs}] ${item.text.trim()}`;
          })
          .filter(Boolean);
        if (lines.length > 0) {
          const lrc = lines.join('\n');
          return { synced: lrc, plain: stripLrcTimestamps(lrc), source: 'embedded' };
        }
      }
      if (typeof obj.text === 'string') {
        const raw = obj.text.trim();
        if (raw && raw !== '[object Object]') {
          return lrcRe.test(raw)
            ? { synced: raw, plain: stripLrcTimestamps(raw), source: 'embedded' }
            : { synced: null, plain: raw, source: 'embedded' };
        }
      }
    }
  }
  return { synced: null, plain: null, source: null };
}

async function readEmbeddedLyrics(filePath: string): Promise<{ synced: string | null; plain: string | null; source: string | null }> {
  try {
    const mm = await parseFile(filePath, { skipCovers: true, includeChapters: false });
    return extractEmbeddedLyrics((mm.common as any).lyrics);
  } catch {
    // ignore
  }
  return { synced: null, plain: null, source: null };
}

async function fetchFromLrclib(track: any): Promise<{ synced: string | null; plain: string | null; source: string | null }> {
  // 1. Exact match endpoint
  try {
    const params = new URLSearchParams({
      track_name: track.title || '',
      artist_name: track.artist_name || track.album_artist || '',
    });
    if (track.album_title) params.set('album_name', track.album_title);
    if (track.duration_sec) params.set('duration', String(Math.round(track.duration_sec)));

    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = (await res.json()) as any;
      if (data?.syncedLyrics || data?.plainLyrics) {
        return {
          synced: data.syncedLyrics || null,
          plain: data.plainLyrics || (data.syncedLyrics ? stripLrcTimestamps(data.syncedLyrics) : null),
          source: 'lrclib',
        };
      }
    }
  } catch {
    // continue to fuzzy search
  }

  // 2. Fuzzy search fallback (best duration match, prefer synced)
  try {
    const cleanTitle = String(track.title || '')
      .replace(/\s*[\(\[](?:remaster(?:ed)?|live|deluxe|mono|stereo|bonus|edition|version|\d{4})[^\)\]]*[\)\]]/gi, '')
      .trim();
    const params = new URLSearchParams({
      track_name: cleanTitle || track.title || '',
      artist_name: track.artist_name || track.album_artist || '',
    });
    const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const list = (await res.json()) as any[];
      if (Array.isArray(list) && list.length > 0) {
        const targetDur = track.duration_sec || 0;
        const ranked = list
          .filter((item) => item?.syncedLyrics || item?.plainLyrics)
          .map((item) => {
            const durDiff = targetDur > 0 && item.duration ? Math.abs(item.duration - targetDur) : 5;
            const syncedBonus = item.syncedLyrics ? -10 : 0;
            return { item, score: durDiff + syncedBonus };
          })
          .sort((a, b) => a.score - b.score);
        const best = ranked[0]?.item;
        if (best) {
          return {
            synced: best.syncedLyrics || null,
            plain: best.plainLyrics || (best.syncedLyrics ? stripLrcTimestamps(best.syncedLyrics) : null),
            source: 'lrclib-search',
          };
        }
      }
    }
  } catch {
    // ignore
  }

  return { synced: null, plain: null, source: null };
}

export async function getOrFetchLyrics(trackId: number, forceRefresh = false): Promise<LyricsResult> {
  const db = getDb();
  const track = db
    .prepare(
      `SELECT t.*, a.title as album_title, a.album_artist
       FROM tracks t LEFT JOIN albums a ON a.id = t.album_id
       WHERE t.id = ?`
    )
    .get(trackId) as any;

  if (!track) {
    return { synced: null, plain: null, source: null, fetchedAt: null };
  }

  const cachedCorrupt = track.lyrics_plain === '[object Object]' || track.lyrics_lrc === '[object Object]';
  if (!forceRefresh && !cachedCorrupt && (track.lyrics_lrc || track.lyrics_plain)) {
    return {
      synced: track.lyrics_lrc || null,
      plain: track.lyrics_plain || null,
      source: track.lyrics_source || 'cached',
      fetchedAt: track.lyrics_fetched_at || null,
    };
  }

  // Tier 1: Local sidecar (.lrc / .txt)
  let found = readSidecarLyrics(track.file_path);

  // Tier 2: Embedded lyrics tags
  if (!found.synced && !found.plain) {
    found = await readEmbeddedLyrics(track.file_path);
  }

  // Tier 3: LRCLIB exact + fuzzy search
  if (!found.synced && !found.plain) {
    found = await fetchFromLrclib(track);
  }

  const now = new Date().toISOString();
  if (found.synced || found.plain) {
    db.prepare(
      'UPDATE tracks SET lyrics_lrc = ?, lyrics_plain = ?, lyrics_source = ?, lyrics_fetched_at = ? WHERE id = ?'
    ).run(found.synced, found.plain, found.source, now, trackId);
  } else {
    db.prepare('UPDATE tracks SET lyrics_fetched_at = ? WHERE id = ?').run(now, trackId);
  }

  return {
    synced: found.synced,
    plain: found.plain,
    source: found.source,
    fetchedAt: now,
  };
}

export function saveTrackLyrics(
  trackId: number,
  input: { synced?: string | null; plain?: string | null; source?: string }
): LyricsResult {
  const db = getDb();
  const synced = input.synced?.trim() || null;
  const plain = input.plain?.trim() || (synced ? stripLrcTimestamps(synced) : null);
  const source = input.source || 'manual';
  const now = new Date().toISOString();

  db.prepare(
    'UPDATE tracks SET lyrics_lrc = ?, lyrics_plain = ?, lyrics_source = ?, lyrics_fetched_at = ? WHERE id = ?'
  ).run(synced, plain, source, now, trackId);

  return { synced, plain, source, fetchedAt: now };
}
