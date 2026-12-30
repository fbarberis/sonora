import { getDb, getSetting } from '../db/index.js';

function isEnglish(): boolean {
  return getSetting('ui_language', 'es') === 'en';
}

export interface RecommendedAlbum {
  id: number;
  title: string;
  album_artist?: string;
  year?: number | null;
  cover_path?: string | null;
  format_summary?: string | null;
  is_hires: number;
  is_dsd: number;
  score: number;
  reason: string;
}

export interface RecommendedArtist {
  id: number;
  name: string;
  image_path?: string | null;
  album_count: number;
  score: number;
  reason: string;
}

export interface RecommendedTrack {
  id: number;
  title: string;
  artist_name?: string;
  album_id: number;
  album_title?: string;
  cover_path?: string | null;
  format_summary?: string | null;
  duration_sec: number;
  is_hires: number;
  is_dsd: number;
  score: number;
  reason: string;
}

export interface CreditConnection {
  person_name: string;
  role_category: string;
  album_count: number;
  sample_albums: Array<{ id: number; title: string; cover_path?: string | null }>;
}

function getAlbumGenreMap(db: any): Map<number, Set<string>> {
  const map = new Map<number, Set<string>>();
  const rows = db
    .prepare(
      `SELECT ag.album_id, g.name FROM album_genres ag JOIN genres g ON g.id = ag.genre_id`
    )
    .all() as Array<{ album_id: number; name: string }>;
  for (const r of rows) {
    let s = map.get(r.album_id);
    if (!s) {
      s = new Set();
      map.set(r.album_id, s);
    }
    s.add(r.name);
  }
  return map;
}

function getAlbumCreditsMap(db: any): Map<number, Set<string>> {
  const map = new Map<number, Set<string>>();
  const rows = db
    .prepare(`SELECT DISTINCT album_id, person_name FROM credits WHERE person_name != 'Unknown Artist'`)
    .all() as Array<{ album_id: number; person_name: string }>;
  for (const r of rows) {
    let s = map.get(r.album_id);
    if (!s) {
      s = new Set();
      map.set(r.album_id, s);
    }
    s.add(r.person_name.toLowerCase());
  }
  return map;
}

function jaccard(a: Set<string>, b: Set<string>): { score: number; shared: string[] } {
  if (a.size === 0 || b.size === 0) return { score: 0, shared: [] };
  const shared: string[] = [];
  for (const x of a) if (b.has(x)) shared.push(x);
  if (shared.length === 0) return { score: 0, shared };
  const union = a.size + b.size - shared.length;
  return { score: shared.length / union, shared };
}

export function getAlbumRecommendations(albumId: number, limit = 8): RecommendedAlbum[] {
  const db = getDb();
  const seed = db.prepare('SELECT * FROM albums WHERE id = ?').get(albumId) as any;
  if (!seed) return [];

  const genreMap = getAlbumGenreMap(db);
  const creditsMap = getAlbumCreditsMap(db);
  const seedGenres = genreMap.get(albumId) || new Set<string>();
  const seedCredits = creditsMap.get(albumId) || new Set<string>();
  const seedDecade = seed.year ? Math.floor(seed.year / 10) * 10 : null;

  const candidates = db.prepare('SELECT * FROM albums WHERE id != ?').all(albumId) as any[];
  const scored: RecommendedAlbum[] = [];

  for (const c of candidates) {
    let score = 0;
    const reasons: string[] = [];

    const cCredits = creditsMap.get(c.id) || new Set<string>();
    let sharedCredits = 0;
    for (const p of seedCredits) if (cCredits.has(p)) sharedCredits++;
    if (sharedCredits > 0 && c.artist_id !== seed.artist_id) {
      score += Math.min(12, sharedCredits * 4);
      reasons.push(
        isEnglish()
          ? (sharedCredits === 1 ? 'Shared credit' : `${sharedCredits} shared credits`)
          : (sharedCredits === 1 ? 'Crédito compartido' : `${sharedCredits} créditos compartidos`)
      );
    }

    const { score: gJaccard, shared: sharedGenres } = jaccard(seedGenres, genreMap.get(c.id) || new Set());
    if (gJaccard > 0) {
      score += gJaccard * 6;
      reasons.push(sharedGenres.slice(0, 2).join(', '));
    }

    if (seed.artist_id && c.artist_id === seed.artist_id) {
      score += 2.2;
      reasons.push(isEnglish() ? 'Same artist' : 'Mismo artista');
    }

    if (seed.label && c.label && c.label.toLowerCase() === seed.label.toLowerCase()) {
      score += 2.0;
      reasons.push(c.label);
    }

    if (seedDecade && c.year) {
      const cDecade = Math.floor(c.year / 10) * 10;
      if (cDecade === seedDecade) {
        score += 2.0;
        reasons.push(`${cDecade}s`);
      } else if (Math.abs(cDecade - seedDecade) === 10) {
        score += 0.8;
      }
    }

    if (score > 0.5) {
      scored.push({
        id: c.id,
        title: c.title,
        album_artist: c.album_artist,
        year: c.year,
        cover_path: c.cover_path,
        format_summary: c.format_summary,
        is_hires: c.is_hires,
        is_dsd: c.is_dsd,
        score: Number(score.toFixed(2)),
        reason: reasons.slice(0, 3).join(' · ') || 'Afinidad editorial',
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function getArtistRecommendations(artistId: number, limit = 8): RecommendedArtist[] {
  const db = getDb();
  const seed = db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId) as any;
  if (!seed) return [];

  let seedGenres = new Set<string>();
  try {
    seedGenres = new Set(JSON.parse(seed.genres_json || '[]'));
  } catch {
    seedGenres = new Set();
  }

  const relRows = db
    .prepare('SELECT related_artist_id, relation_type, weight FROM artist_relations WHERE artist_id = ? AND related_artist_id IS NOT NULL')
    .all(artistId) as Array<{ related_artist_id: number; relation_type: string; weight: number }>;
  const relMap = new Map(relRows.map((r) => [r.related_artist_id, r]));

  const seedCreditPeople = new Set<string>(
    (
      db
        .prepare(
          `SELECT DISTINCT LOWER(c.person_name) as p FROM credits c JOIN albums a ON a.id = c.album_id WHERE a.artist_id = ?`
        )
        .all(artistId) as Array<{ p: string }>
    ).map((r) => r.p)
  );

  const candidates = db
    .prepare(
      `SELECT ar.*, COUNT(a.id) as album_count
       FROM artists ar
       JOIN albums a ON a.artist_id = ar.id
       WHERE ar.id != ? AND ar.name != 'Unknown Artist'
       GROUP BY ar.id`
    )
    .all(artistId) as any[];

  const scored: RecommendedArtist[] = [];
  for (const c of candidates) {
    let score = 0;
    const reasons: string[] = [];

    const rel = relMap.get(c.id);
    if (rel) {
      score += 8 * (rel.weight || 1);
      reasons.push(isEnglish() ? `Relation: ${rel.relation_type}` : `Relación: ${rel.relation_type}`);
    }

    let cGenres = new Set<string>();
    try {
      cGenres = new Set(JSON.parse(c.genres_json || '[]'));
    } catch {
      cGenres = new Set();
    }
    const { score: gJaccard, shared } = jaccard(seedGenres, cGenres);
    if (gJaccard > 0) {
      score += gJaccard * 6;
      reasons.push(shared.slice(0, 2).join(', '));
    }

    if (seedCreditPeople.size > 0) {
      const sharedCr = (
        db
          .prepare(
            `SELECT COUNT(DISTINCT LOWER(c.person_name)) as cnt
             FROM credits c JOIN albums a ON a.id = c.album_id
             WHERE a.artist_id = ? AND LOWER(c.person_name) IN (${Array.from(seedCreditPeople)
               .slice(0, 20)
               .map(() => '?')
               .join(',')})`
          )
          .get(c.id, ...Array.from(seedCreditPeople).slice(0, 20)) as any
      )?.cnt;
      if (sharedCr > 0) {
        score += Math.min(8, sharedCr * 3);
        reasons.push(isEnglish() ? 'Shared credits' : 'Créditos compartidos');
      }
    }

    if (seed.country && c.country && seed.country === c.country) {
      score += 1;
      reasons.push(c.country);
    }

    if (score > 0.5) {
      scored.push({
        id: c.id,
        name: c.name,
        image_path: c.image_path,
        album_count: c.album_count,
        score: Number(score.toFixed(2)),
        reason: reasons.slice(0, 2).join(' · ') || 'Afinidad musical',
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function getTrackRecommendations(trackId: number, limit = 10): RecommendedTrack[] {
  const db = getDb();
  const seed = db
    .prepare(
      `SELECT t.*, a.year, a.album_artist,
              (SELECT GROUP_CONCAT(genre_id) FROM album_genres WHERE album_id = t.album_id) as genre_ids
       FROM tracks t LEFT JOIN albums a ON a.id = t.album_id WHERE t.id = ?`
    )
    .get(trackId) as any;
  if (!seed) return [];

  const seedGenres = new Set<string>(seed.genre_ids ? String(seed.genre_ids).split(',') : []);
  const seedCredits = new Set<string>(
    (
      db.prepare('SELECT DISTINCT LOWER(person_name) as p FROM credits WHERE album_id = ?').all(seed.album_id) as Array<{
        p: string;
      }>
    ).map((r) => r.p)
  );

  const candidates = db
    .prepare(
      `SELECT t.*, a.title as album_title, a.cover_path, a.year, a.format_summary,
              (SELECT GROUP_CONCAT(genre_id) FROM album_genres WHERE album_id = t.album_id) as genre_ids
       FROM tracks t LEFT JOIN albums a ON a.id = t.album_id
       WHERE t.id != ? AND t.radio_score > -5
       ORDER BY RANDOM() LIMIT 200`
    )
    .all(trackId) as any[];

  const scored: RecommendedTrack[] = [];
  for (const c of candidates) {
    let score = 0;
    const reasons: string[] = [];

    if (seedGenres.size > 0 && c.genre_ids) {
      const cg = String(c.genre_ids).split(',');
      let overlap = 0;
      for (const g of cg) if (seedGenres.has(g)) overlap++;
      if (overlap > 0) {
        score += overlap * 3.5;
        reasons.push(isEnglish() ? 'Similar genre' : 'Género similar');
      }
    }

    if (seed.year && c.year) {
      const diff = Math.abs(seed.year - c.year);
      if (diff <= 5) {
        score += 2.5;
        reasons.push(`${Math.floor(c.year / 10) * 10}s`);
      } else if (diff <= 10) {
        score += 1.2;
      }
    }

    if (typeof seed.lufs === 'number' && typeof c.lufs === 'number' && Math.abs(seed.lufs - c.lufs) < 3) {
      score += 1.5;
      reasons.push(isEnglish() ? 'Similar dynamics' : 'Dinámica similar');
    }

    if (seedCredits.size > 0 && c.album_id && c.album_id !== seed.album_id) {
      const list = Array.from(seedCredits).slice(0, 12);
      const cnt = (
        db.prepare(
          `SELECT COUNT(DISTINCT LOWER(person_name)) as cnt FROM credits WHERE album_id = ? AND LOWER(person_name) IN (${list
            .map(() => '?')
            .join(',')})`
        ).get(c.album_id, ...list) as any
      )?.cnt;
      if (cnt > 0) {
        score += Math.min(5, cnt * 2);
        reasons.push(isEnglish() ? 'Shared credits' : 'Créditos compartidos');
      }
    }

    if (c.artist_id === seed.artist_id && c.album_id !== seed.album_id) {
      score += 2.0;
      reasons.push(isEnglish() ? 'Same artist' : 'Mismo artista');
    }

    score += (c.radio_score || 0) * 1.5;
    if (c.is_favorite) score += 1.0;

    if (score > 0.5) {
      scored.push({
        id: c.id,
        title: c.title,
        artist_name: c.artist_name,
        album_id: c.album_id,
        album_title: c.album_title,
        cover_path: c.cover_path,
        format_summary: c.format_summary,
        duration_sec: c.duration_sec,
        is_hires: c.is_hires,
        is_dsd: c.is_dsd,
        score: Number(score.toFixed(2)),
        reason: reasons.slice(0, 2).join(' · ') || 'Afinidad sonora',
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function getCreditConnections(limit = 8): CreditConnection[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT person_name, role_category, COUNT(DISTINCT album_id) as album_count
       FROM credits
       WHERE person_name IS NOT NULL AND person_name != '' AND person_name != 'Unknown Artist'
       GROUP BY person_name, role_category
       HAVING album_count >= 2
       ORDER BY album_count DESC
       LIMIT ?`
    )
    .all(limit) as Array<{ person_name: string; role_category: string; album_count: number }>;

  return rows.map((r) => {
    const sample_albums = db
      .prepare(
        `SELECT DISTINCT a.id, a.title, a.cover_path
         FROM credits c JOIN albums a ON a.id = c.album_id
         WHERE c.person_name = ? LIMIT 3`
      )
      .all(r.person_name) as Array<{ id: number; title: string; cover_path?: string | null }>;
    return { ...r, sample_albums };
  });
}

export function getHomeRecommendations() {
  const db = getDb();

  // Seed album: most recently played, or favorite, or largest artist album
  const seed = (db
    .prepare(
      `SELECT * FROM albums ORDER BY COALESCE(last_played_at, '') DESC, is_favorite DESC, play_count DESC, track_count DESC LIMIT 1`
    )
    .get() || null) as any;

  const becauseYouListened = seed
    ? {
        seedAlbum: { id: seed.id, title: seed.title, album_artist: seed.album_artist, cover_path: seed.cover_path },
        items: getAlbumRecommendations(seed.id, 6),
      }
    : null;

  const hiddenGems = db
    .prepare(
      `SELECT id, title, album_artist, year, cover_path, format_summary, is_hires, is_dsd,
              0 as score,
              CASE WHEN is_dsd = 1 THEN 'DSD sin escuchar'
                   WHEN is_hires = 1 THEN 'Hi-Res sin escuchar'
                   ELSE 'Joya por descubrir' END as reason
       FROM albums
       WHERE play_count = 0 AND is_lossless = 1
       ORDER BY is_dsd DESC, is_hires DESC, RANDOM()
       LIMIT 6`
    )
    .all() as unknown as RecommendedAlbum[];

  const creditConnections = getCreditConnections(6);

  return {
    becauseYouListened,
    hiddenGems,
    creditConnections,
  };
}
