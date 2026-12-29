import { getDb, rebuildFtsIndex } from '../db/index.js';

const NOISE_GENRES = new Set([
  'musique',
  'music',
  'música',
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
  'alt rock': 'Alternative Rock',
  'alt. rock': 'Alternative Rock',
  'post punk': 'Post-Punk',
  'synth pop': 'Synth-Pop',
  'synthpop': 'Synth-Pop',
  'hip hop': 'Hip-Hop',
  'r&b/soul': 'R&B',
  'pop/rock': 'Pop Rock',
  'hardrock': 'Hard Rock',
  'electro': 'Electronic',
  'électronique': 'Electronic',
  'electronica': 'Electronic',
  'electrónica': 'Electronic',
  'banda sonora': 'Soundtrack',
};

function cleanToken(raw: string): string | null {
  const t = raw.trim().replace(/\s+/g, ' ');
  if (!t || t.length < 2) return null;
  const low = t.toLowerCase();
  if (NOISE_GENRES.has(low)) return null;
  if (ALIAS_MAP[low]) return ALIAS_MAP[low];
  // Title-case if all lowercase
  if (t === low) {
    return t.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return t;
}

export function splitGenreTokens(raw: string): string[] {
  const parts = raw.split(/[,;/|]+/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const cleaned = cleanToken(p);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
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
    const allGenres = db.prepare('SELECT id, name FROM genres').all() as Array<{ id: number; name: string }>;
    const canonicalByLower = new Map<string, number>();

    // First pass: register clean single-token genres
    for (const g of allGenres) {
      const tokens = splitGenreTokens(g.name);
      if (tokens.length === 1 && tokens[0] === g.name.trim()) {
        const key = tokens[0].toLowerCase();
        if (!canonicalByLower.has(key)) {
          canonicalByLower.set(key, g.id);
        }
      }
    }

    const getOrCreateGenre = (name: string): number => {
      const key = name.toLowerCase();
      const existing = canonicalByLower.get(key);
      if (existing) return existing;
      db.prepare('INSERT OR IGNORE INTO genres (name) VALUES (?)').run(name);
      const row = db.prepare('SELECT id FROM genres WHERE LOWER(name) = LOWER(?)').get(name) as { id: number };
      canonicalByLower.set(key, row.id);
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
      const isCompoundOrDirty = tokens.length !== 1 || tokens[0] !== rawName;
      if (!isCompoundOrDirty) continue;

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
