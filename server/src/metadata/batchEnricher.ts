import { getDb, getSetting } from '../db/index.js';
import { enrichAlbum, enrichArtist } from './enricher.js';
import { getOrFetchLyrics } from './lyricsService.js';
import { generateAlbumEditorialReview } from './aiEditorial.js';
import { emitMetadataUpdated } from './metadataEvents.js';
import { saveEnrichmentSnapshot } from './enrichmentBackup.js';

export interface BatchEnrichProgress {
  running: boolean;
  stage: 'idle' | 'artists' | 'albums' | 'lyrics' | 'reviews' | 'done';
  processed: number;
  total: number;
  currentItem: string;
  stats: {
    artistsEnriched: number;
    albumsEnriched: number;
    lyricsFetched: number;
    reviewsGenerated: number;
  };
  startedAt: string | null;
  finishedAt: string | null;
}

let state: BatchEnrichProgress = {
  running: false,
  stage: 'idle',
  processed: 0,
  total: 0,
  currentItem: '',
  stats: {
    artistsEnriched: 0,
    albumsEnriched: 0,
    lyricsFetched: 0,
    reviewsGenerated: 0,
  },
  startedAt: null,
  finishedAt: null,
};

let cancelRequested = false;
let onProgressCb: ((p: BatchEnrichProgress) => void) | null = null;

export function setEnrichProgressListener(cb: (p: BatchEnrichProgress) => void) {
  onProgressCb = cb;
}

export function getBatchEnrichStatus(): BatchEnrichProgress {
  return { ...state, stats: { ...state.stats } };
}

export function stopBatchEnrichment(): BatchEnrichProgress {
  if (state.running) {
    cancelRequested = true;
  }
  return getBatchEnrichStatus();
}

function emit() {
  onProgressCb?.(getBatchEnrichStatus());
}

export interface BatchEnrichOptions {
  artistsLimit?: number;
  albumsLimit?: number;
  lyricsLimit?: number;
  includeAiReviews?: boolean;
  deepCredits?: boolean;
}

export async function startBatchEnrichment(opts: BatchEnrichOptions = {}): Promise<BatchEnrichProgress> {
  if (state.running) return getBatchEnrichStatus();

  const artistsLimit = opts.artistsLimit ?? 25;
  const albumsLimit = opts.albumsLimit ?? 25;
  const lyricsLimit = opts.lyricsLimit ?? 40;
  const includeAiReviews = Boolean(opts.includeAiReviews);
  const deepCredits = Boolean(opts.deepCredits);

  const db = getDb();
  const lang = (getSetting('ui_language', 'es') || 'es').trim().toLowerCase();
  const artistMissingBioSql =
    lang === 'en'
      ? 'ar.bio_en IS NULL'
      : lang === 'es'
      ? 'ar.bio_es IS NULL'
      : `COALESCE(ar.bio_i18n_json, '{}') NOT LIKE '%"${lang.replace(/[^a-z-]/g, '')}"%'`;
  const albumMissingReviewSql =
    lang === 'en'
      ? 'review_en IS NULL'
      : lang === 'es'
      ? 'review_es IS NULL'
      : `COALESCE(review_i18n_json, '{}') NOT LIKE '%"${lang.replace(/[^a-z-]/g, '')}"%'`;

  // Prioritize top artists missing enrichment, photo, or bio in the selected language
  const artists = db
    .prepare(
      `SELECT ar.id, ar.name, COUNT(a.id) as album_count
       FROM artists ar
       JOIN albums a ON a.artist_id = ar.id
       WHERE (ar.enriched_at IS NULL OR ${artistMissingBioSql} OR ar.image_path IS NULL)
         AND ar.name != 'Unknown Artist'
       GROUP BY ar.id
       ORDER BY album_count DESC, ar.name ASC
       LIMIT ?`
    )
    .all(artistsLimit) as Array<{ id: number; name: string }>;

  // Prioritize albums missing deep MusicBrainz credits when deepCredits=true, else missing enrichment/review in active language
  const albums = deepCredits
    ? (db
        .prepare(
          `SELECT a.id, a.title, a.album_artist
           FROM albums a
           WHERE (SELECT COUNT(*) FROM credits c WHERE c.album_id = a.id AND c.source = 'musicbrainz') <= 2
           ORDER BY a.play_count DESC, a.is_hires DESC, a.track_count DESC
           LIMIT ?`
        )
        .all(albumsLimit) as Array<{ id: number; title: string; album_artist: string }>)
    : (db
        .prepare(
          `SELECT id, title, album_artist
           FROM albums
           WHERE enriched_at IS NULL OR ${albumMissingReviewSql}
           ORDER BY play_count DESC, is_hires DESC, track_count DESC
           LIMIT ?`
        )
        .all(albumsLimit) as Array<{ id: number; title: string; album_artist: string }>);

  // Prioritize tracks without lyrics fetched yet
  const tracks = db
    .prepare(
      `SELECT t.id, t.title, t.artist_name
       FROM tracks t
       WHERE t.lyrics_lrc IS NULL AND t.lyrics_plain IS NULL AND t.lyrics_fetched_at IS NULL
       ORDER BY t.play_count DESC, t.is_favorite DESC, t.track_number ASC
       LIMIT ?`
    )
    .all(lyricsLimit) as Array<{ id: number; title: string; artist_name: string }>;

  const total = artists.length + albums.length + tracks.length;
  cancelRequested = false;
  state = {
    running: true,
    stage: 'artists',
    processed: 0,
    total,
    currentItem: '',
    stats: { artistsEnriched: 0, albumsEnriched: 0, lyricsFetched: 0, reviewsGenerated: 0 },
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };
  emit();

  try {
    // 1. Artists
    state.stage = 'artists';
    for (const ar of artists) {
      if (cancelRequested) break;
      state.currentItem = ar.name;
      emit();
      try {
        await enrichArtist(ar.id);
        state.stats.artistsEnriched++;
      } catch {
        // continue
      }
      state.processed++;
      emit();
    }

    // 2. Albums
    if (!cancelRequested) {
      state.stage = 'albums';
      for (const al of albums) {
        if (cancelRequested) break;
        state.currentItem = `${al.album_artist || ''} — ${al.title}`;
        emit();
        try {
          const updated = await enrichAlbum(al.id, deepCredits);
          state.stats.albumsEnriched++;
          if (includeAiReviews && updated && !updated.review_es) {
            state.stage = 'reviews';
            const rev = await generateAlbumEditorialReview(al.id);
            if (rev) state.stats.reviewsGenerated++;
            state.stage = 'albums';
          }
        } catch {
          // continue
        }
        state.processed++;
        emit();
      }
    }

    // 3. Lyrics
    if (!cancelRequested) {
      state.stage = 'lyrics';
      for (const t of tracks) {
        if (cancelRequested) break;
        state.currentItem = `${t.artist_name || ''} — ${t.title}`;
        emit();
        try {
          const res = await getOrFetchLyrics(t.id, false);
          if (res.synced || res.plain) state.stats.lyricsFetched++;
        } catch {
          // continue
        }
        state.processed++;
        emit();
      }
    }
  } finally {
    state.running = false;
    state.stage = 'done';
    state.currentItem = '';
    state.finishedAt = new Date().toISOString();
    try {
      saveEnrichmentSnapshot();
    } catch {
      // ignore snapshot errors
    }
    emit();
    emitMetadataUpdated({ kind: 'batch' });
  }

  return getBatchEnrichStatus();
}
