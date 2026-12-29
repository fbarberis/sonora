import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, getDb } from '../db/index.js';

export const SNAPSHOT_PATH = path.join(DATA_DIR, 'enrichment_snapshot.json');

export interface EnrichmentSnapshotResult {
  savedAt: string;
  path: string;
  sizeBytes: number;
  counts: {
    artists: number;
    albums: number;
    credits: number;
    artistRelations: number;
    lyrics: number;
  };
}

export function saveEnrichmentSnapshot(): EnrichmentSnapshotResult {
  const db = getDb();

  const artists = db
    .prepare(
      `SELECT name, mbid, bio_es, bio_en, bio_source, image_path, country, born_or_formed, tags_json, wikipedia_url, enriched_at
       FROM artists
       WHERE bio_es IS NOT NULL OR bio_en IS NOT NULL OR image_path IS NOT NULL OR mbid IS NOT NULL`
    )
    .all() as any[];

  const albums = db
    .prepare(
      `SELECT title, album_artist, mbid, label, catalog_number, country, release_type, recording_studio,
              review_es, review_source, moods_json, cover_path, enriched_at
       FROM albums
       WHERE review_es IS NOT NULL OR mbid IS NOT NULL OR recording_studio IS NOT NULL OR (moods_json IS NOT NULL AND moods_json != '[]')`
    )
    .all() as any[];

  const credits = db
    .prepare(
      `SELECT a.title as album_title, a.album_artist, t.title as track_title,
              c.person_name, c.role_name, c.role_category, c.source
       FROM credits c
       JOIN albums a ON a.id = c.album_id
       LEFT JOIN tracks t ON t.id = c.track_id`
    )
    .all() as any[];

  const artistRelations = db
    .prepare(
      `SELECT ar.name as artist_name, r.related_name, r.relation_type, r.weight
       FROM artist_relations r
       JOIN artists ar ON ar.id = r.artist_id`
    )
    .all() as any[];

  const lyrics = db
    .prepare(
      `SELECT t.title, t.artist_name, a.title as album_title, t.work_title, t.work_mbid,
              t.lyrics_lrc, t.lyrics_plain, t.lyrics_source, t.notes_es, t.bpm, t.musical_key
       FROM tracks t
       LEFT JOIN albums a ON a.id = t.album_id
       WHERE t.lyrics_lrc IS NOT NULL OR t.lyrics_plain IS NOT NULL OR t.notes_es IS NOT NULL OR t.work_title IS NOT NULL`
    )
    .all() as any[];

  const savedAt = new Date().toISOString();
  const payload = {
    version: 1,
    savedAt,
    artists,
    albums,
    credits,
    artistRelations,
    lyrics,
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${SNAPSHOT_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
  fs.renameSync(tmpPath, SNAPSHOT_PATH);

  const stat = fs.statSync(SNAPSHOT_PATH);
  return {
    savedAt,
    path: SNAPSHOT_PATH,
    sizeBytes: stat.size,
    counts: {
      artists: artists.length,
      albums: albums.length,
      credits: credits.length,
      artistRelations: artistRelations.length,
      lyrics: lyrics.length,
    },
  };
}

export function restoreEnrichmentSnapshot(): {
  ok: boolean;
  path: string;
  restored: { artists: number; albums: number; credits: number; artistRelations: number; lyrics: number };
  error?: string;
} {
  if (!fs.existsSync(SNAPSHOT_PATH)) {
    return {
      ok: false,
      path: SNAPSHOT_PATH,
      restored: { artists: 0, albums: 0, credits: 0, artistRelations: 0, lyrics: 0 },
      error: 'No se encontró data/enrichment_snapshot.json',
    };
  }

  const db = getDb();
  const data = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  const restored = { artists: 0, albums: 0, credits: 0, artistRelations: 0, lyrics: 0 };

  const tx = db.transaction(() => {
    const updArtist = db.prepare(
      `UPDATE artists SET
         mbid = COALESCE(mbid, ?),
         bio_es = COALESCE(bio_es, ?),
         bio_en = COALESCE(bio_en, ?),
         bio_source = COALESCE(bio_source, ?),
         image_path = COALESCE(image_path, ?),
         country = COALESCE(country, ?),
         born_or_formed = COALESCE(born_or_formed, ?),
         tags_json = CASE WHEN tags_json = '[]' AND ? != '[]' THEN ? ELSE tags_json END,
         wikipedia_url = COALESCE(wikipedia_url, ?),
         enriched_at = COALESCE(enriched_at, ?)
       WHERE LOWER(name) = LOWER(?)`
    );
    for (const ar of data.artists || []) {
      const tags = ar.tags_json || '[]';
      const info = updArtist.run(
        ar.mbid || null,
        ar.bio_es || null,
        ar.bio_en || null,
        ar.bio_source || null,
        ar.image_path || null,
        ar.country || null,
        ar.born_or_formed || null,
        tags,
        tags,
        ar.wikipedia_url || null,
        ar.enriched_at || null,
        ar.name
      );
      restored.artists += Number(info.changes || 0);
    }

    const updAlbum = db.prepare(
      `UPDATE albums SET
         mbid = COALESCE(mbid, ?),
         label = COALESCE(label, ?),
         catalog_number = COALESCE(catalog_number, ?),
         country = COALESCE(country, ?),
         release_type = COALESCE(release_type, ?),
         recording_studio = COALESCE(recording_studio, ?),
         review_es = COALESCE(review_es, ?),
         review_source = COALESCE(review_source, ?),
         moods_json = CASE WHEN (moods_json IS NULL OR moods_json = '[]') AND ? != '[]' THEN ? ELSE moods_json END,
         cover_path = COALESCE(cover_path, ?),
         enriched_at = COALESCE(enriched_at, ?)
       WHERE LOWER(title) = LOWER(?) AND LOWER(COALESCE(album_artist, '')) = LOWER(?)`
    );
    for (const al of data.albums || []) {
      const moods = al.moods_json || '[]';
      const info = updAlbum.run(
        al.mbid || null,
        al.label || null,
        al.catalog_number || null,
        al.country || null,
        al.release_type || null,
        al.recording_studio || null,
        al.review_es || null,
        al.review_source || null,
        moods,
        moods,
        al.cover_path || null,
        al.enriched_at || null,
        al.title,
        al.album_artist || ''
      );
      restored.albums += Number(info.changes || 0);
    }

    const findAlbum = db.prepare(
      "SELECT id FROM albums WHERE LOWER(title) = LOWER(?) AND LOWER(COALESCE(album_artist, '')) = LOWER(?) LIMIT 1"
    );
    const findTrackInAlbum = db.prepare(
      'SELECT id FROM tracks WHERE album_id = ? AND LOWER(title) = LOWER(?) LIMIT 1'
    );
    const insCredit = db.prepare(
      `INSERT OR IGNORE INTO credits (album_id, track_id, person_name, role_name, role_category, source)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const cr of data.credits || []) {
      const alb = findAlbum.get(cr.album_title, cr.album_artist || '') as { id: number } | undefined;
      if (!alb) continue;
      const tr = cr.track_title
        ? (findTrackInAlbum.get(alb.id, cr.track_title) as { id: number } | undefined)
        : undefined;
      const info = insCredit.run(
        alb.id,
        tr?.id || null,
        cr.person_name,
        cr.role_name,
        cr.role_category,
        cr.source || 'snapshot'
      );
      restored.credits += Number(info.changes || 0);
    }

    const findArtist = db.prepare('SELECT id FROM artists WHERE LOWER(name) = LOWER(?) LIMIT 1');
    const insRel = db.prepare(
      `INSERT OR IGNORE INTO artist_relations (artist_id, related_name, related_artist_id, relation_type, weight)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const r of data.artistRelations || []) {
      const ar = findArtist.get(r.artist_name) as { id: number } | undefined;
      if (!ar) continue;
      const rel = findArtist.get(r.related_name) as { id: number } | undefined;
      const info = insRel.run(ar.id, r.related_name, rel?.id || null, r.relation_type, Number(r.weight) || 1);
      restored.artistRelations += Number(info.changes || 0);
    }

    const updTrack = db.prepare(
      `UPDATE tracks SET
         work_title = COALESCE(work_title, ?),
         work_mbid = COALESCE(work_mbid, ?),
         lyrics_lrc = COALESCE(lyrics_lrc, ?),
         lyrics_plain = COALESCE(lyrics_plain, ?),
         lyrics_source = COALESCE(lyrics_source, ?),
         notes_es = COALESCE(notes_es, ?),
         bpm = COALESCE(bpm, ?),
         musical_key = COALESCE(musical_key, ?)
       WHERE LOWER(title) = LOWER(?) AND LOWER(COALESCE(artist_name, '')) = LOWER(?)`
    );
    for (const t of data.lyrics || []) {
      const info = updTrack.run(
        t.work_title || null,
        t.work_mbid || null,
        t.lyrics_lrc || null,
        t.lyrics_plain || null,
        t.lyrics_source || null,
        t.notes_es || null,
        t.bpm ?? null,
        t.musical_key || null,
        t.title,
        t.artist_name || ''
      );
      restored.lyrics += Number(info.changes || 0);
    }
  });

  tx();
  return { ok: true, path: SNAPSHOT_PATH, restored };
}
