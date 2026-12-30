import { getDb, rebuildFtsIndex } from '../db/index.js';

const NOISE_GENRES = new Set([
  'musique',
  'music',
  'musica',
  'unknown',
  'other',
  'misc',
  'general',
  'audio',
]);

const ALIAS_MAP: Record<string, string> = {
  'alternative adulte': 'Alternative',
  'rock alternatif': 'Alternative Rock',
  'rock independant': 'Indie Rock',
  'independant': 'Indie',
  'alt rock': 'Alternative Rock',
  'alt. rock': 'Alternative Rock',
  'post punk': 'Post-Punk',
  'synth pop': 'Synth-Pop',
  'synthpop': 'Synth-Pop',
  'hip hop': 'Hip-Hop',
  'r&b/soul': 'R&B',
  'rnb': 'R&B',
  'pop/rock': 'Pop Rock',
  'hardrock': 'Hard Rock',
  'hard rock': 'Hard Rock',
  'classic rock': 'Classic Rock',
  'soft rock': 'Soft Rock',
  'folk rock': 'Folk Rock',
  'blues rock': 'Blues Rock',
  'jazz fusion': 'Jazz Fusion',
  'bossa nova': 'Bossa Nova',
  'rock nacional': 'Rock Nacional',
  'electro': 'Electronic',
  'electronique': 'Electronic',
  'electronica': 'Electronic',
  'banda sonora': 'Soundtrack',
};

export function foldGenreKey(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function titleCaseGenre(raw: string): string {
  return raw.replace(/\b([a-zà-öø-ÿ])(\w*)/gi, (_m, first: string, rest: string) => {
    const word = first + rest;
    if (word.toUpperCase() === 'R&B' || word.toUpperCase() === 'EDM' || word.toUpperCase() === 'MPB' || word.toUpperCase() === 'OST') {
      return word.toUpperCase();
    }
    return first.toUpperCase() + rest.toLowerCase();
  });
}

function cleanToken(raw: string): string | null {
  const t = raw.trim().replace(/\s+/g, ' ');
  if (!t || t.length < 2) return null;
  const key = foldGenreKey(t);
  if (NOISE_GENRES.has(key)) return null;
  if (ALIAS_MAP[key]) return ALIAS_MAP[key];
  // Canonicalize casing consistently so "Hard rock" and "Hard Rock" merge
  return titleCaseGenre(t);
}

export function splitGenreTokens(raw: string): string[] {
  const parts = raw.split(/[,;/|]+/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const cleaned = cleanToken(p);
    if (!cleaned) continue;
    const key = foldGenreKey(cleaned);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

export interface NormalizeGenresResult {
  beforeCount: number;
  afterCount: number;
  remappedLinks: number;
  removedOrphans: number;
}

export function normalizeGenres(): NormalizeGenresResult {
  const db = getDb();
  const beforeCount = (db.prepare('SELECT COUNT(*) as c FROM genres').get() as any).c;

  let remappedLinks = 0;
  let removedOrphans = 0;

  const tx = db.transaction(() => {
    const allGenres = db.prepare('SELECT id, name FROM genres ORDER BY id ASC').all() as Array<{ id: number; name: string }>;
    const canonicalByKey = new Map<string, { id: number; name: string }>();

    // First pass: register canonical single-token genres by folded key (merging case/accent duplicates)
    for (const g of allGenres) {
      const tokens = splitGenreTokens(g.name);
      if (tokens.length === 1) {
        const canonicalName = tokens[0];
        const key = foldGenreKey(canonicalName);
        if (!canonicalByKey.has(key)) {
          if (g.name !== canonicalName) {
            const existsConflict = db.prepare('SELECT id FROM genres WHERE name = ? AND id != ?').get(canonicalName, g.id) as { id: number } | undefined;
            if (!existsConflict) {
              db.prepare('UPDATE genres SET name = ? WHERE id = ?').run(canonicalName, g.id);
              canonicalByKey.set(key, { id: g.id, name: canonicalName });
            } else {
              canonicalByKey.set(key, { id: existsConflict.id, name: canonicalName });
            }
          } else {
            canonicalByKey.set(key, { id: g.id, name: g.name });
          }
        }
      }
    }

    const getOrCreateGenre = (name: string): number => {
      const key = foldGenreKey(name);
      const existing = canonicalByKey.get(key);
      if (existing) return existing.id;
      db.prepare('INSERT OR IGNORE INTO genres (name) VALUES (?)').run(name);
      const row = db.prepare('SELECT id FROM genres WHERE LOWER(name) = LOWER(?)').get(name) as { id: number };
      canonicalByKey.set(key, { id: row.id, name });
      return row.id;
    };

    const insertLink = db.prepare('INSERT OR IGNORE INTO album_genres (album_id, genre_id) VALUES (?, ?)');
    const links = db.prepare('SELECT album_id, genre_id FROM album_genres').all() as Array<{
      album_id: number;
      genre_id: number;
    }>;
    const genreNameById = new Map(allGenres.map((g) => [g.id, g.name]));

    for (const link of links) {
      const rawName = genreNameById.get(link.genre_id);
      if (!rawName) continue;
      const tokens = splitGenreTokens(rawName);
      if (tokens.length === 1) {
        const targetId = getOrCreateGenre(tokens[0]);
        if (targetId === link.genre_id) continue;
        db.prepare('DELETE FROM album_genres WHERE album_id = ? AND genre_id = ?').run(link.album_id, link.genre_id);
        insertLink.run(link.album_id, targetId);
        remappedLinks++;
        continue;
      }

      db.prepare('DELETE FROM album_genres WHERE album_id = ? AND genre_id = ?').run(link.album_id, link.genre_id);
      for (const tok of tokens) {
        const targetId = getOrCreateGenre(tok);
        insertLink.run(link.album_id, targetId);
        remappedLinks++;
      }
    }

    // Remove orphaned genres
    const info = db.prepare('DELETE FROM genres WHERE id NOT IN (SELECT DISTINCT genre_id FROM album_genres)').run();
    removedOrphans = Number(info.changes || 0);

    // Sync artists.genres_json from their albums
    const artists = db.prepare('SELECT id FROM artists').all() as Array<{ id: number }>;
    const updateArtistGenres = db.prepare('UPDATE artists SET genres_json = ? WHERE id = ?');
    const getArtistGenres = db.prepare(`
      SELECT DISTINCT g.name
      FROM albums a
      JOIN album_genres ag ON ag.album_id = a.id
      JOIN genres g ON g.id = ag.genre_id
      WHERE a.artist_id = ?
      ORDER BY g.name ASC
      LIMIT 8
    `);
    for (const ar of artists) {
      const gs = (getArtistGenres.all(ar.id) as Array<{ name: string }>).map((r) => r.name);
      updateArtistGenres.run(JSON.stringify(gs), ar.id);
    }
  });

  tx();
  rebuildFtsIndex();

  const afterCount = (db.prepare('SELECT COUNT(*) as c FROM genres').get() as any).c;
  return { beforeCount, afterCount, remappedLinks, removedOrphans };
}
