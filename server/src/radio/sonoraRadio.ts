import { getDb, getSetting } from '../db/index.js';

export interface DailyMix {
  id: string;
  title: string;
  subtitle: string;
  coverPaths: string[];
  trackIds: number[];
}

export function pickNextRadioTrack(seedTrackId: number, excludeIds: number[] = []): any | null {
  const db = getDb();
  const seed = db
    .prepare(
      `SELECT t.*, a.year, a.album_artist,
              (SELECT GROUP_CONCAT(genre_id) FROM album_genres WHERE album_id = t.album_id) as genre_ids
       FROM tracks t LEFT JOIN albums a ON a.id = t.album_id WHERE t.id = ?`
    )
    .get(seedTrackId) as any;

  if (!seed) return null;

  const seedGenres = new Set<string>(seed.genre_ids ? String(seed.genre_ids).split(',') : []);
  const seedCredits = new Set<string>(
    (
      db.prepare('SELECT DISTINCT person_name FROM credits WHERE album_id = ?').all(seed.album_id) as Array<{
        person_name: string;
      }>
    ).map((r) => r.person_name)
  );

  const excludeSet = new Set<number>([seedTrackId, ...excludeIds]);
  const candidates = db
    .prepare(
      `SELECT t.*, a.title as album_title, a.cover_path, a.year, a.format_summary, a.album_artist,
              (SELECT GROUP_CONCAT(genre_id) FROM album_genres WHERE album_id = t.album_id) as genre_ids
       FROM tracks t
       LEFT JOIN albums a ON a.id = t.album_id
       WHERE t.radio_score > -5
       ORDER BY RANDOM()
       LIMIT 150`
    )
    .all() as any[];

  let best: any = null;
  let bestScore = -999;

  for (const c of candidates) {
    if (excludeSet.has(c.id)) continue;
    let score = 0;

    // Genre overlap
    if (seedGenres.size > 0 && c.genre_ids) {
      const cg = String(c.genre_ids).split(',');
      let overlap = 0;
      for (const g of cg) if (seedGenres.has(g)) overlap++;
      score += overlap * 3.5;
    }

    // Same era / decade bonus
    if (seed.year && c.year) {
      const diff = Math.abs(seed.year - c.year);
      if (diff <= 5) score += 2.5;
      else if (diff <= 10) score += 1.2;
    }

    // Avoid playing exact same artist twice in a row unless sparse library
    if (c.artist_id && c.artist_id === seed.artist_id) score -= 2.0;

    // Shared credits (producer, musician, composer)
    if (seedCredits.size > 0 && c.album_id) {
      const crCount = (
        db.prepare(
          `SELECT COUNT(*) as cnt FROM credits WHERE album_id = ? AND person_name IN (${Array.from(seedCredits)
            .slice(0, 12)
            .map(() => '?')
            .join(',')})`
        ).get(c.album_id, ...Array.from(seedCredits).slice(0, 12)) as any
      )?.cnt;
      if (crCount > 0) score += Math.min(4, crCount * 1.5);
    }

    // Loudness similarity (LUFS)
    if (typeof seed.lufs === 'number' && typeof c.lufs === 'number') {
      const lufsDiff = Math.abs(seed.lufs - c.lufs);
      if (lufsDiff < 3) score += 1.5;
    }

    // User preference & freshness
    score += c.radio_score * 2;
    if (c.is_favorite) score += 1.2;
    score += Math.random() * 1.5;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return best;
}

export function applyRadioFeedback(trackId: number, liked: boolean): { radioScore: number } {
  const db = getDb();
  const delta = liked ? 1 : -2;
  db.prepare('UPDATE tracks SET radio_score = radio_score + ? WHERE id = ?').run(delta, trackId);
  const row = db.prepare('SELECT radio_score FROM tracks WHERE id = ?').get(trackId) as any;
  return { radioScore: row?.radio_score ?? 0 };
}

export function generateDailyMixes(): DailyMix[] {
  const db = getDb();
  const isEn = getSetting('ui_language', 'es') === 'en';
  const mixes: DailyMix[] = [];

  // Mix 1: Top Genres
  const topGenres = db
    .prepare(
      `SELECT g.id, g.name, COUNT(ag.album_id) as cnt
       FROM genres g JOIN album_genres ag ON ag.genre_id = g.id
       GROUP BY g.id ORDER BY cnt DESC LIMIT 2`
    )
    .all() as Array<{ id: number; name: string; cnt: number }>;

  topGenres.forEach((g, idx) => {
    const tracks = db
      .prepare(
        `SELECT t.id, a.cover_path FROM tracks t
         JOIN albums a ON a.id = t.album_id
         JOIN album_genres ag ON ag.album_id = a.id
         WHERE ag.genre_id = ?
         ORDER BY t.play_count DESC, RANDOM() LIMIT 20`
      )
      .all(g.id) as Array<{ id: number; cover_path: string | null }>;
    if (tracks.length >= 3) {
      const covers = Array.from(new Set(tracks.map((t) => t.cover_path).filter(Boolean) as string[])).slice(0, 4);
      mixes.push({
        id: `mix-genre-${g.id}`,
        title: `Sonora Mix ${idx + 1}: ${g.name}`,
        subtitle: isEn ? `${tracks.length} tracks · Based on your library` : `${tracks.length} temas · Basado en tu biblioteca`,
        coverPaths: covers,
        trackIds: tracks.map((t) => t.id),
      });
    }
  });

  // Mix 2: Hi-Res & DSD Audiophile Showcase
  const hiresTracks = db
    .prepare(
      `SELECT t.id, a.cover_path FROM tracks t
       JOIN albums a ON a.id = t.album_id
       WHERE t.is_hires = 1 OR t.is_dsd = 1
       ORDER BY RANDOM() LIMIT 20`
    )
    .all() as Array<{ id: number; cover_path: string | null }>;
  if (hiresTracks.length >= 3) {
    mixes.push({
      id: 'mix-hires',
      title: isEn ? 'Hi-Res & DSD Reference' : 'Referencia Hi-Res & DSD',
      subtitle: isEn ? `${hiresTracks.length} tracks · Maximum resolution` : `${hiresTracks.length} pistas · Máxima resolución`,
      coverPaths: Array.from(new Set(hiresTracks.map((t) => t.cover_path).filter(Boolean) as string[])).slice(0, 4),
      trackIds: hiresTracks.map((t) => t.id),
    });
  }

  // Mix 3: Rediscover (Unplayed / Rarely Played)
  const unplayed = db
    .prepare(
      `SELECT t.id, a.cover_path FROM tracks t
       JOIN albums a ON a.id = t.album_id
       ORDER BY t.play_count ASC, RANDOM() LIMIT 20`
    )
    .all() as Array<{ id: number; cover_path: string | null }>;
  if (unplayed.length >= 3) {
    mixes.push({
      id: 'mix-rediscover',
      title: isEn ? 'Rediscover' : 'Para Redescubrir',
      subtitle: isEn ? `${unplayed.length} rarely played gems` : `${unplayed.length} joyas poco escuchadas`,
      coverPaths: Array.from(new Set(unplayed.map((t) => t.cover_path).filter(Boolean) as string[])).slice(0, 4),
      trackIds: unplayed.map((t) => t.id),
    });
  }

  return mixes.slice(0, 4);
}
