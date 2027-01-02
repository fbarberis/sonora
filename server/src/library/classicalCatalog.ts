export interface ParsedClassicalTrack {
  workTitle: string;
  movementTitle: string;
  movementOrder: number;
}

export interface ClassicalComposerSummary {
  name: string;
  workCount: number;
  recordingCount: number;
  trackCount: number;
  imagePath: string | null;
  sampleCovers: string[];
}

export interface ClassicalMovementItem {
  id: number;
  title: string;
  movementTitle: string;
  movementOrder: number;
  disc_number: number;
  track_number: number;
  duration_sec: number;
  codec: string | null;
  sample_rate: number;
  bit_depth: number;
}

export interface ClassicalPerformanceItem {
  albumId: number;
  albumTitle: string;
  albumArtist: string | null;
  year: number | null;
  label: string | null;
  coverPath: string | null;
  formatSummary: string | null;
  isHires: number;
  isDsd: number;
  dynamicRange: number | null;
  conductors: string[];
  ensembles: string[];
  performers: string[];
  totalDurationSec: number;
  movements: ClassicalMovementItem[];
}

export interface ClassicalWorkItem {
  workKey: string;
  workTitle: string;
  catalogNumber: string | null;
  performanceCount: number;
  movementCount: number;
  performances: ClassicalPerformanceItem[];
}

export interface ComposerWorksResult {
  composer: {
    name: string;
    imagePath: string | null;
    bio: string | null;
    totalWorks: number;
    totalPerformances: number;
    totalTracks: number;
  };
  works: ClassicalWorkItem[];
}

const ROMAN_MAP: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
  XI: 11,
  XII: 12,
  XIII: 13,
  XIV: 14,
  XV: 15,
};

const MOVEMENT_START_RE =
  /^(?:([IVX]{1,4})[\.\)\s:-]+|(\d{1,2})[\.\)\s:-]+|(?:No\.|Mov\.|Movement|Part|Act|Scene|Overture|Prelude|Prélude|Fugue|Toccata|Fantasia|Allegro|Allegretto|Adagio|Andante|Andantino|Largo|Larghetto|Lento|Presto|Prestissimo|Vivace|Moderato|Maestoso|Grave|Scherzo|Menuetto|Minuet|Rondo|Finale|Aria|Recitative|Chorus|Kyrie|Gloria|Credo|Sanctus|Benedictus|Agnus|Dies|Introit|Requiem|Intermezzo|Nocturne|Etude|Étude|Waltz|Valse|Polonaise|Mazurka|Barcarolle|Ballade|Sonata|Concerto|Cadenza|Variation|Tema|Theme)\b)/i;

const CATALOG_RE =
  /\b((?:Op\.|Opus|BWV|KV|K\.|RV|D\.|Hob\.|S\.|Wq\.|HWV|TWV|WoO|Sz\.|L\.|H\.|JB|B\.|M\.|WWV|TrV|FP)\s*[A-Z0-9][A-Z0-9.:\/-]*)/i;

function foldText(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function normalizeWorkKey(workTitle: string): string {
  return foldText(workTitle)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractCatalogNumber(workTitle: string): string | null {
  const m = String(workTitle || '').match(CATALOG_RE);
  if (!m) return null;
  return m[1].replace(/\s+/g, ' ').replace(/[.,;:]+$/, '').trim();
}

function parseMovementOrder(movement: string): number {
  const s = String(movement || '').trim();
  const romanMatch = s.match(/^([IVX]{1,4})(?:[\.\)\s:-]|$)/);
  if (romanMatch && ROMAN_MAP[romanMatch[1]]) {
    return ROMAN_MAP[romanMatch[1]];
  }
  const numMatch = s.match(/^(\d{1,2})(?:[\.\)\s:-]|$)/);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (n > 0 && n <= 40) return n;
  }
  return 0;
}

export function parseClassicalWorkAndMovement(
  trackTitle: string,
  explicitWork?: string | null
): ParsedClassicalTrack {
  const rawTitle = String(trackTitle || '').trim();
  const cleanWork = String(explicitWork || '').trim();

  if (cleanWork) {
    let mov = rawTitle;
    if (foldText(rawTitle).startsWith(foldText(cleanWork))) {
      const rest = rawTitle.slice(cleanWork.length).replace(/^[\s:\-–—\/]+/, '').trim();
      if (rest) mov = rest;
    }
    return {
      workTitle: cleanWork,
      movementTitle: mov || rawTitle,
      movementOrder: parseMovementOrder(mov) || 0,
    };
  }

  // Pattern 1: "Work Title: Movement"
  const colonIdx = rawTitle.indexOf(':');
  if (colonIdx >= 4 && colonIdx < rawTitle.length - 2) {
    const left = rawTitle.slice(0, colonIdx).trim();
    const right = rawTitle.slice(colonIdx + 1).trim();
    if (left.length >= 4 && right.length >= 2) {
      return {
        workTitle: left,
        movementTitle: right,
        movementOrder: parseMovementOrder(right) || 0,
      };
    }
  }

  // Pattern 2: "Work Title - I. Allegro..." or "Work Title – 2. Largo"
  const dashMatches = [...rawTitle.matchAll(/\s+[-–—]\s+/g)];
  for (const m of dashMatches) {
    if (m.index == null || m.index < 4) continue;
    const left = rawTitle.slice(0, m.index).trim();
    const right = rawTitle.slice(m.index + m[0].length).trim();
    if (left.length >= 4 && right.length >= 2 && MOVEMENT_START_RE.test(right)) {
      return {
        workTitle: left,
        movementTitle: right,
        movementOrder: parseMovementOrder(right) || 0,
      };
    }
  }

  return {
    workTitle: rawTitle,
    movementTitle: rawTitle,
    movementOrder: 1,
  };
}

const CLASSICAL_GENRE_SQL = `(
  LOWER(g.name) LIKE '%classical%'
  OR LOWER(g.name) LIKE '%clásic%'
  OR LOWER(g.name) LIKE '%clasic%'
  OR LOWER(g.name) LIKE '%baroque%'
  OR LOWER(g.name) LIKE '%barroco%'
  OR LOWER(g.name) LIKE '%opera%'
  OR LOWER(g.name) LIKE '%ópera%'
  OR LOWER(g.name) LIKE '%symphon%'
  OR LOWER(g.name) LIKE '%sinfón%'
  OR LOWER(g.name) LIKE '%chamber%'
  OR LOWER(g.name) LIKE '%cámara%'
  OR LOWER(g.name) LIKE '%orchestr%'
  OR LOWER(g.name) LIKE '%orquest%'
)`;

export function listClassicalComposers(db: any, q?: string): ClassicalComposerSummary[] {
  const queryNorm = foldText(q || '').trim();

  // Primary source: Composer credits on tracks/albums
  const rows = db
    .prepare(
      `SELECT c.person_name as composer_name,
              t.id as track_id,
              t.title as track_title,
              t.work_title as work_title,
              a.id as album_id,
              a.cover_path as cover_path
       FROM credits c
       JOIN albums a ON a.id = c.album_id
       JOIN tracks t ON (c.track_id IS NOT NULL AND t.id = c.track_id) OR (c.track_id IS NULL AND t.album_id = a.id)
       WHERE c.role_category = 'Composer' AND LOWER(c.role_name) = 'composer'`
    )
    .all() as Array<{
      composer_name: string;
      track_id: number;
      track_title: string;
      work_title: string | null;
      album_id: number;
      cover_path: string | null;
    }>;

  type Agg = {
    name: string;
    works: Set<string>;
    albums: Set<number>;
    tracks: Set<number>;
    covers: Set<string>;
  };
  const byComposer = new Map<string, Agg>();

  const addRow = (composerName: string, trackId: number, trackTitle: string, workTitle: string | null, albumId: number, coverPath: string | null) => {
    const cleanName = String(composerName || '').trim();
    if (!cleanName) return;
    const key = foldText(cleanName);
    if (queryNorm && !key.includes(queryNorm)) return;
    let agg = byComposer.get(key);
    if (!agg) {
      agg = { name: cleanName, works: new Set(), albums: new Set(), tracks: new Set(), covers: new Set() };
      byComposer.set(key, agg);
    }
    const parsed = parseClassicalWorkAndMovement(trackTitle, workTitle);
    const wk = normalizeWorkKey(parsed.workTitle);
    if (wk) agg.works.add(wk);
    agg.albums.add(albumId);
    agg.tracks.add(trackId);
    if (coverPath && agg.covers.size < 3) agg.covers.add(coverPath);
  };

  for (const r of rows) {
    addRow(r.composer_name, r.track_id, r.track_title, r.work_title, r.album_id, r.cover_path);
  }

  // Fallback for libraries with Classical genre albums but without explicit Composer tags
  if (byComposer.size === 0) {
    const fallbackRows = db
      .prepare(
        `SELECT DISTINCT COALESCE(a.album_artist, ar.name) as composer_name,
                t.id as track_id,
                t.title as track_title,
                t.work_title as work_title,
                a.id as album_id,
                a.cover_path as cover_path
         FROM albums a
         JOIN album_genres ag ON ag.album_id = a.id
         JOIN genres g ON g.id = ag.genre_id
         JOIN tracks t ON t.album_id = a.id
         LEFT JOIN artists ar ON ar.id = a.artist_id
         WHERE ${CLASSICAL_GENRE_SQL}`
      )
      .all() as Array<{
        composer_name: string;
        track_id: number;
        track_title: string;
        work_title: string | null;
        album_id: number;
        cover_path: string | null;
      }>;
    for (const r of fallbackRows) {
      addRow(r.composer_name, r.track_id, r.track_title, r.work_title, r.album_id, r.cover_path);
    }
  }

  const artistImages = new Map<string, string>();
  const artistRows = db.prepare('SELECT name, image_path FROM artists WHERE image_path IS NOT NULL').all() as Array<{
    name: string;
    image_path: string;
  }>;
  for (const a of artistRows) {
    artistImages.set(foldText(a.name), a.image_path);
  }

  const result: ClassicalComposerSummary[] = Array.from(byComposer.entries()).map(([key, agg]) => ({
    name: agg.name,
    workCount: agg.works.size,
    recordingCount: agg.albums.size,
    trackCount: agg.tracks.size,
    imagePath: artistImages.get(key) || null,
    sampleCovers: Array.from(agg.covers),
  }));

  result.sort((a, b) => {
    if (b.workCount !== a.workCount) return b.workCount - a.workCount;
    if (b.recordingCount !== a.recordingCount) return b.recordingCount - a.recordingCount;
    return a.name.localeCompare(b.name);
  });

  return result;
}

export function getComposerWorks(db: any, composerName: string): ComposerWorksResult {
  const cleanComposer = String(composerName || '').trim();
  const composerFold = foldText(cleanComposer);

  const artistRow = db
    .prepare('SELECT name, image_path, bio_es, bio_en FROM artists WHERE LOWER(name) = LOWER(?) LIMIT 1')
    .get(cleanComposer) as { name: string; image_path: string | null; bio_es: string | null; bio_en: string | null } | undefined;

  let trackRows = db
    .prepare(
      `SELECT DISTINCT
              t.id, t.title, t.work_title, t.disc_number, t.track_number, t.duration_sec,
              t.codec, t.sample_rate, t.bit_depth,
              a.id as album_id, a.title as album_title, a.album_artist, a.year, a.label,
              a.cover_path, a.format_summary, a.is_hires, a.is_dsd, a.dynamic_range
       FROM credits c
       JOIN albums a ON a.id = c.album_id
       JOIN tracks t ON (c.track_id IS NOT NULL AND t.id = c.track_id) OR (c.track_id IS NULL AND t.album_id = a.id)
       WHERE c.role_category = 'Composer' AND LOWER(c.person_name) = LOWER(?)
       ORDER BY a.year ASC, a.id ASC, t.disc_number ASC, t.track_number ASC, t.title ASC`
    )
    .all(cleanComposer) as Array<any>;

  // Fallback to Classical-genre albums by this artist name if no Composer credit matched
  if (trackRows.length === 0 && composerFold) {
    trackRows = db
      .prepare(
        `SELECT DISTINCT
                t.id, t.title, t.work_title, t.disc_number, t.track_number, t.duration_sec,
                t.codec, t.sample_rate, t.bit_depth,
                a.id as album_id, a.title as album_title, a.album_artist, a.year, a.label,
                a.cover_path, a.format_summary, a.is_hires, a.is_dsd, a.dynamic_range
         FROM albums a
         JOIN album_genres ag ON ag.album_id = a.id
         JOIN genres g ON g.id = ag.genre_id
         JOIN tracks t ON t.album_id = a.id
         LEFT JOIN artists ar ON ar.id = a.artist_id
         WHERE ${CLASSICAL_GENRE_SQL}
           AND (LOWER(a.album_artist) = LOWER(?) OR LOWER(ar.name) = LOWER(?))
         ORDER BY a.year ASC, a.id ASC, t.disc_number ASC, t.track_number ASC, t.title ASC`
      )
      .all(cleanComposer, cleanComposer) as Array<any>;
  }

  // Fetch Conductor / Ensemble / Performer credits for involved albums
  const albumIds = Array.from(new Set(trackRows.map((r) => Number(r.album_id))));
  const albumCreditsMap = new Map<number, { conductors: Set<string>; ensembles: Set<string>; performers: Set<string> }>();
  if (albumIds.length > 0) {
    const placeholders = albumIds.map(() => '?').join(',');
    const crRows = db
      .prepare(
        `SELECT album_id, person_name, role_category
         FROM credits
         WHERE album_id IN (${placeholders})
           AND role_category IN ('Conductor', 'Ensemble', 'Performer')`
      )
      .all(...albumIds) as Array<{ album_id: number; person_name: string; role_category: string }>;
    for (const cr of crRows) {
      let entry = albumCreditsMap.get(cr.album_id);
      if (!entry) {
        entry = { conductors: new Set(), ensembles: new Set(), performers: new Set() };
        albumCreditsMap.set(cr.album_id, entry);
      }
      if (cr.role_category === 'Conductor') entry.conductors.add(cr.person_name);
      else if (cr.role_category === 'Ensemble') entry.ensembles.add(cr.person_name);
      else if (cr.role_category === 'Performer') entry.performers.add(cr.person_name);
    }
  }

  type WorkBuild = {
    workKey: string;
    workTitle: string;
    catalogNumber: string | null;
    perfs: Map<number, ClassicalPerformanceItem>;
  };
  const worksMap = new Map<string, WorkBuild>();
  const uniqueTracks = new Set<number>();
  const uniqueAlbums = new Set<number>();

  for (const row of trackRows) {
    uniqueTracks.add(row.id);
    uniqueAlbums.add(row.album_id);
    const parsed = parseClassicalWorkAndMovement(row.title, row.work_title);
    const wKey = normalizeWorkKey(parsed.workTitle);
    if (!wKey) continue;

    let wb = worksMap.get(wKey);
    if (!wb) {
      wb = {
        workKey: wKey,
        workTitle: parsed.workTitle,
        catalogNumber: extractCatalogNumber(parsed.workTitle),
        perfs: new Map(),
      };
      worksMap.set(wKey, wb);
    } else if (!wb.catalogNumber) {
      wb.catalogNumber = extractCatalogNumber(parsed.workTitle);
    }

    let perf = wb.perfs.get(row.album_id);
    if (!perf) {
      const cr = albumCreditsMap.get(row.album_id);
      perf = {
        albumId: row.album_id,
        albumTitle: row.album_title,
        albumArtist: row.album_artist ?? null,
        year: row.year ?? null,
        label: row.label ?? null,
        coverPath: row.cover_path ?? null,
        formatSummary: row.format_summary ?? null,
        isHires: Number(row.is_hires || 0),
        isDsd: Number(row.is_dsd || 0),
        dynamicRange: typeof row.dynamic_range === 'number' ? Math.round(row.dynamic_range * 10) / 10 : null,
        conductors: cr ? Array.from(cr.conductors) : [],
        ensembles: cr ? Array.from(cr.ensembles) : [],
        performers: cr ? Array.from(cr.performers).slice(0, 6) : [],
        totalDurationSec: 0,
        movements: [],
      };
      wb.perfs.set(row.album_id, perf);
    }

    perf.movements.push({
      id: row.id,
      title: row.title,
      movementTitle: parsed.movementTitle,
      movementOrder: parsed.movementOrder || row.track_number || perf.movements.length + 1,
      disc_number: Number(row.disc_number || 1),
      track_number: Number(row.track_number || 0),
      duration_sec: Number(row.duration_sec || 0),
      codec: row.codec ?? null,
      sample_rate: Number(row.sample_rate || 0),
      bit_depth: Number(row.bit_depth || 0),
    });
    perf.totalDurationSec += Number(row.duration_sec || 0);
  }

  const works: ClassicalWorkItem[] = Array.from(worksMap.values()).map((wb) => {
    const performances = Array.from(wb.perfs.values());
    for (const perf of performances) {
      perf.movements.sort((a, b) => {
        if (a.disc_number !== b.disc_number) return a.disc_number - b.disc_number;
        if (a.track_number !== b.track_number) return a.track_number - b.track_number;
        return a.movementOrder - b.movementOrder;
      });
    }
    performances.sort((a, b) => {
      const drA = a.dynamicRange ?? -1;
      const drB = b.dynamicRange ?? -1;
      if (drA !== drB) return drB - drA;
      return (a.year ?? 9999) - (b.year ?? 9999);
    });
    const maxMovs = performances.reduce((m, p) => Math.max(m, p.movements.length), 0);
    return {
      workKey: wb.workKey,
      workTitle: wb.workTitle,
      catalogNumber: wb.catalogNumber,
      performanceCount: performances.length,
      movementCount: maxMovs,
      performances,
    };
  });

  works.sort((a, b) => {
    if (b.performanceCount !== a.performanceCount) return b.performanceCount - a.performanceCount;
    if (b.movementCount !== a.movementCount) return b.movementCount - a.movementCount;
    return a.workTitle.localeCompare(b.workTitle);
  });

  return {
    composer: {
      name: artistRow?.name || cleanComposer,
      imagePath: artistRow?.image_path || null,
      bio: artistRow?.bio_es || artistRow?.bio_en || null,
      totalWorks: works.length,
      totalPerformances: uniqueAlbums.size,
      totalTracks: uniqueTracks.size,
    },
    works,
  };
}
