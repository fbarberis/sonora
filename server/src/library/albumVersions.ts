export interface AlbumVersionInput {
  id: number;
  title: string;
  artist_id?: number | null;
  album_artist?: string | null;
  year?: number | null;
  label?: string | null;
  catalog_number?: string | null;
  country?: string | null;
  cover_path?: string | null;
  format_summary?: string | null;
  primary_codec?: string | null;
  max_sample_rate?: number | null;
  max_bit_depth?: number | null;
  dynamic_range?: number | null;
  is_lossless?: number | null;
  is_hires?: number | null;
  is_dsd?: number | null;
  track_count?: number | null;
  disc_count?: number | null;
  total_duration_sec?: number | null;
}

export interface AlbumVersionItem {
  id: number;
  title: string;
  year: number | null;
  label: string | null;
  catalog_number: string | null;
  country: string | null;
  cover_path: string | null;
  format_summary: string | null;
  primary_codec: string | null;
  max_sample_rate: number;
  max_bit_depth: number;
  is_lossless: number;
  is_hires: number;
  is_dsd: number;
  track_count: number;
  disc_count: number;
  total_duration_sec: number;
  editionLabel: string;
  avgDr: number | null;
  drTier: 'great' | 'good' | 'compressed' | 'unknown';
  resolutionScore: number;
  isCurrent: boolean;
  isBestDr: boolean;
  isHighestRes: boolean;
}

const EDITION_KEYWORD_RE =
  /\b(remaster(?:ed)?|deluxe|super\s+deluxe|expanded|anniversary|edition|version|vinyl(?:\s+rip)?|lp|cd\s*\d*|sacd|dsd\d*|hi-?res|24-?bit|16-?bit|flac|mp3|mqa|mfsl|mofi|shm-?(?:cd|sacd)?|japan(?:ese)?|uk|us|bonus(?:\s+tracks?)?|mono|stereo|atmos|box\s*set|disc\s*\d+|collector'?s?|special|limited|legacy|archive|audiophile|hybrid|gold|uhqcd|blu-?ray|19\d\d|20\d\d)\b/i;

function foldText(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function normalizeAlbumBaseTitle(title: string): string {
  let s = String(title || '').trim();
  if (!s) return '';

  // Repeatedly strip trailing or inline parenthetical/bracketed edition qualifiers
  let prev = '';
  while (s !== prev) {
    prev = s;
    s = s.replace(/\s*[\(\[]([^\)\]]+)[\)\]]\s*/g, (match, inner: string) => {
      if (EDITION_KEYWORD_RE.test(inner)) return ' ';
      return match;
    });
    // Strip trailing "- 2019 Remaster", ": Deluxe Edition", etc.
    s = s.replace(/\s*[-–—:]\s*([^\-–—:]+)$/, (match, tail: string) => {
      if (EDITION_KEYWORD_RE.test(tail)) return '';
      return match;
    });
    s = s.trim();
  }

  return foldText(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractEditionLabel(
  title: string,
  fallback?: { year?: number | null; formatSummary?: string | null; isDsd?: number | null; isHires?: number | null }
): string {
  const s = String(title || '').trim();
  const tags: string[] = [];

  const bracketMatches = s.matchAll(/[\(\[]([^\)\]]+)[\)\]]/g);
  for (const m of bracketMatches) {
    const inner = String(m[1] || '').trim();
    if (inner && EDITION_KEYWORD_RE.test(inner)) {
      tags.push(inner);
    }
  }

  const tailMatch = s.match(/\s*[-–—:]\s*([^\-–—:]+)$/);
  if (tailMatch) {
    const tail = String(tailMatch[1] || '').trim();
    if (tail && EDITION_KEYWORD_RE.test(tail) && !tags.includes(tail)) {
      tags.push(tail);
    }
  }

  if (tags.length > 0) {
    return tags.join(' · ');
  }

  if (fallback?.isDsd) return 'DSD';
  if (fallback?.isHires) return 'Hi-Res';
  if (fallback?.year) return `Edición ${fallback.year}`;
  return 'Edición original';
}

function computeResolutionScore(a: AlbumVersionInput): number {
  const sr = Number(a.max_sample_rate || 0);
  const bd = Number(a.max_bit_depth || 0);
  if (a.is_dsd) return 1_000_000_000 + sr;
  if (a.is_hires) return 100_000_000 + sr * Math.max(16, bd);
  if (a.is_lossless) return 10_000_000 + sr * Math.max(16, bd);
  return sr * Math.max(1, bd);
}

function drToTier(dr: number | null): 'great' | 'good' | 'compressed' | 'unknown' {
  if (dr == null || !Number.isFinite(dr)) return 'unknown';
  if (dr >= 10) return 'great';
  if (dr >= 7) return 'good';
  return 'compressed';
}

export function computeAlbumVersions(
  currentAlbum: AlbumVersionInput,
  candidates: AlbumVersionInput[]
): AlbumVersionItem[] {
  const baseTitle = normalizeAlbumBaseTitle(currentAlbum.title);
  if (!baseTitle) return [];

  const curArtistNorm = foldText(currentAlbum.album_artist || '').trim();
  const matchedMap = new Map<number, AlbumVersionInput>();
  matchedMap.set(currentAlbum.id, currentAlbum);

  for (const cand of candidates) {
    if (!cand || typeof cand.id !== 'number') continue;
    if (cand.id === currentAlbum.id) {
      matchedMap.set(cand.id, { ...currentAlbum, ...cand });
      continue;
    }
    const sameArtist =
      (currentAlbum.artist_id != null && cand.artist_id != null && currentAlbum.artist_id === cand.artist_id) ||
      (curArtistNorm.length > 0 && foldText(cand.album_artist || '').trim() === curArtistNorm);
    if (!sameArtist) continue;
    if (normalizeAlbumBaseTitle(cand.title) === baseTitle) {
      matchedMap.set(cand.id, cand);
    }
  }

  const matched = Array.from(matchedMap.values());
  const items: AlbumVersionItem[] = matched.map((a) => {
    const avgDr = typeof a.dynamic_range === 'number' && Number.isFinite(a.dynamic_range)
      ? Math.round(a.dynamic_range * 10) / 10
      : null;
    return {
      id: a.id,
      title: a.title,
      year: a.year ?? null,
      label: a.label ?? null,
      catalog_number: a.catalog_number ?? null,
      country: a.country ?? null,
      cover_path: a.cover_path ?? null,
      format_summary: a.format_summary ?? null,
      primary_codec: a.primary_codec ?? null,
      max_sample_rate: Number(a.max_sample_rate || 0),
      max_bit_depth: Number(a.max_bit_depth || 0),
      is_lossless: Number(a.is_lossless || 0),
      is_hires: Number(a.is_hires || 0),
      is_dsd: Number(a.is_dsd || 0),
      track_count: Number(a.track_count || 0),
      disc_count: Math.max(1, Number(a.disc_count || 1)),
      total_duration_sec: Number(a.total_duration_sec || 0),
      editionLabel: extractEditionLabel(a.title, {
        year: a.year,
        formatSummary: a.format_summary,
        isDsd: a.is_dsd,
        isHires: a.is_hires,
      }),
      avgDr,
      drTier: drToTier(avgDr),
      resolutionScore: computeResolutionScore(a),
      isCurrent: a.id === currentAlbum.id,
      isBestDr: false,
      isHighestRes: false,
    };
  });

  if (items.length > 1) {
    const drValues = items.map((v) => v.avgDr).filter((v): v is number => v != null);
    if (drValues.length >= 2) {
      const maxDr = Math.max(...drValues);
      const minDr = Math.min(...drValues);
      if (maxDr > minDr) {
        for (const it of items) {
          if (it.avgDr === maxDr) it.isBestDr = true;
        }
      }
    }

    const resValues = items.map((v) => v.resolutionScore);
    const maxRes = Math.max(...resValues);
    const minRes = Math.min(...resValues);
    if (maxRes > minRes) {
      for (const it of items) {
        if (it.resolutionScore === maxRes) it.isHighestRes = true;
      }
    }
  }

  items.sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    const drA = a.avgDr ?? -1;
    const drB = b.avgDr ?? -1;
    if (drA !== drB) return drB - drA;
    if (a.resolutionScore !== b.resolutionScore) return b.resolutionScore - a.resolutionScore;
    return (a.year ?? 9999) - (b.year ?? 9999);
  });

  return items;
}

export function getAlbumVersions(db: any, albumId: number): AlbumVersionItem[] {
  const current = db
    .prepare(
      `SELECT a.id, a.title, a.artist_id, a.album_artist, a.year, a.label, a.catalog_number,
              a.country, a.cover_path, a.format_summary, a.primary_codec,
              a.max_sample_rate, a.max_bit_depth, a.dynamic_range,
              a.is_lossless, a.is_hires, a.is_dsd, a.track_count, a.total_duration_sec,
              (SELECT COUNT(DISTINCT COALESCE(NULLIF(t.disc_number, 0), 1)) FROM tracks t WHERE t.album_id = a.id) as disc_count
       FROM albums a
       WHERE a.id = ?`
    )
    .get(albumId) as AlbumVersionInput | undefined;

  if (!current) return [];

  const candidates = db
    .prepare(
      `SELECT a.id, a.title, a.artist_id, a.album_artist, a.year, a.label, a.catalog_number,
              a.country, a.cover_path, a.format_summary, a.primary_codec,
              a.max_sample_rate, a.max_bit_depth, a.dynamic_range,
              a.is_lossless, a.is_hires, a.is_dsd, a.track_count, a.total_duration_sec,
              (SELECT COUNT(DISTINCT COALESCE(NULLIF(t.disc_number, 0), 1)) FROM tracks t WHERE t.album_id = a.id) as disc_count
       FROM albums a
       WHERE (a.artist_id IS NOT NULL AND a.artist_id = ?)
          OR (a.album_artist IS NOT NULL AND LOWER(a.album_artist) = LOWER(?))`
    )
    .all(current.artist_id ?? -1, current.album_artist ?? '') as AlbumVersionInput[];

  return computeAlbumVersions(current, candidates);
}
