export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS watched_folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_scanned_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS artists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  sort_name TEXT,
  mbid TEXT,
  bio_es TEXT,
  bio_en TEXT,
  bio_source TEXT,
  image_path TEXT,
  formed_year INTEGER,
  born_or_formed TEXT,
  country TEXT,
  genres_json TEXT NOT NULL DEFAULT '[]',
  tags_json TEXT NOT NULL DEFAULT '[]',
  similar_artists_json TEXT NOT NULL DEFAULT '[]',
  wikipedia_url TEXT,
  enriched_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS artist_relations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  artist_id INTEGER NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  related_name TEXT NOT NULL,
  related_artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  relation_type TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 1.0,
  UNIQUE(artist_id, related_name, relation_type)
);

CREATE INDEX IF NOT EXISTS idx_artist_relations_artist ON artist_relations(artist_id);

CREATE TABLE IF NOT EXISTS albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  album_artist TEXT,
  folder_path TEXT,
  year INTEGER,
  label TEXT,
  catalog_number TEXT,
  mbid TEXT,
  cover_path TEXT,
  review_es TEXT,
  review_source TEXT,
  moods_json TEXT NOT NULL DEFAULT '[]',
  release_type TEXT,
  recording_date TEXT,
  format_summary TEXT,
  primary_codec TEXT,
  max_sample_rate INTEGER DEFAULT 0,
  max_bit_depth INTEGER DEFAULT 0,
  is_lossless INTEGER NOT NULL DEFAULT 0,
  is_hires INTEGER NOT NULL DEFAULT 0,
  is_dsd INTEGER NOT NULL DEFAULT 0,
  dynamic_range REAL,
  track_count INTEGER NOT NULL DEFAULT 0,
  total_duration_sec REAL NOT NULL DEFAULT 0,
  play_count INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_played_at TEXT,
  enriched_at TEXT,
  UNIQUE(title, album_artist, folder_path)
);

CREATE TABLE IF NOT EXISTS tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  album_id INTEGER REFERENCES albums(id) ON DELETE CASCADE,
  artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  artist_name TEXT,
  disc_number INTEGER NOT NULL DEFAULT 1,
  track_number INTEGER NOT NULL DEFAULT 0,
  duration_sec REAL NOT NULL DEFAULT 0,
  file_path TEXT NOT NULL UNIQUE,
  file_size INTEGER NOT NULL DEFAULT 0,
  mtime_ms INTEGER NOT NULL DEFAULT 0,
  mbid TEXT,
  codec TEXT,
  sample_rate INTEGER DEFAULT 0,
  bit_depth INTEGER DEFAULT 0,
  channels INTEGER DEFAULT 2,
  bitrate INTEGER DEFAULT 0,
  is_lossless INTEGER NOT NULL DEFAULT 0,
  is_hires INTEGER NOT NULL DEFAULT 0,
  is_dsd INTEGER NOT NULL DEFAULT 0,
  lufs REAL,
  peak_db REAL,
  bpm REAL,
  musical_key TEXT,
  moods_json TEXT NOT NULL DEFAULT '[]',
  notes_es TEXT,
  waveform_peaks_json TEXT,
  lyrics_lrc TEXT,
  lyrics_plain TEXT,
  lyrics_source TEXT,
  lyrics_fetched_at TEXT,
  play_count INTEGER NOT NULL DEFAULT 0,
  radio_score REAL NOT NULL DEFAULT 0,
  last_played_at TEXT,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  added_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks(album_id);
CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist_id);
CREATE INDEX IF NOT EXISTS idx_albums_artist ON albums(artist_id);
CREATE INDEX IF NOT EXISTS idx_albums_year ON albums(year);
CREATE INDEX IF NOT EXISTS idx_albums_added ON albums(added_at);

CREATE TABLE IF NOT EXISTS credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  album_id INTEGER REFERENCES albums(id) ON DELETE CASCADE,
  track_id INTEGER REFERENCES tracks(id) ON DELETE CASCADE,
  person_name TEXT NOT NULL,
  role_name TEXT NOT NULL,
  role_category TEXT NOT NULL CHECK (role_category IN ('Performer','Composer','Production','Ensemble','Conductor')),
  source TEXT NOT NULL DEFAULT 'tags',
  UNIQUE(album_id, track_id, person_name, role_name)
);

CREATE INDEX IF NOT EXISTS idx_credits_album ON credits(album_id);
CREATE INDEX IF NOT EXISTS idx_credits_person ON credits(person_name);
CREATE INDEX IF NOT EXISTS idx_credits_category ON credits(role_category);
CREATE INDEX IF NOT EXISTS idx_credits_role_person ON credits(role_category, person_name);
CREATE INDEX IF NOT EXISTS idx_credits_role ON credits(role_name);
CREATE INDEX IF NOT EXISTS idx_credits_track ON credits(track_id);
CREATE INDEX IF NOT EXISTS idx_albums_label ON albums(label);

CREATE TABLE IF NOT EXISTS genres (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS album_genres (
  album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
  PRIMARY KEY (album_id, genre_id)
);

CREATE TABLE IF NOT EXISTS playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  source_path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (playlist_id, track_id, position)
);

CREATE TABLE IF NOT EXISTS bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  filters_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS play_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  album_id INTEGER REFERENCES albums(id) ON DELETE SET NULL,
  zone_id TEXT,
  played_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dsp_presets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS zones_config (
  zone_id TEXT PRIMARY KEY,
  name TEXT,
  exclusive INTEGER NOT NULL DEFAULT 0,
  volume INTEGER NOT NULL DEFAULT 85,
  dsp_json TEXT,
  radio_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS unsupported_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_path TEXT NOT NULL UNIQUE,
  ext TEXT,
  reason TEXT,
  detected_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feedback_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('bug','feature','idea')),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','planned','working_on','done')),
  votes INTEGER NOT NULL DEFAULT 1,
  client_info TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS i18n_bundles (
  lang TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  strings_json TEXT NOT NULL,
  source TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  avatar_color TEXT NOT NULL DEFAULT '#6B6ED9',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS profile_favorites (
  profile_id INTEGER NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (profile_id, track_id)
);

CREATE TABLE IF NOT EXISTS smart_playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  rules_json TEXT NOT NULL,
  profile_id INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS listen_later (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL DEFAULT 1,
  album_id INTEGER REFERENCES albums(id) ON DELETE CASCADE,
  track_id INTEGER REFERENCES tracks(id) ON DELETE CASCADE,
  note TEXT,
  added_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_listen_later_profile ON listen_later(profile_id);

-- FTS5 Full-Text Search virtual tables
CREATE VIRTUAL TABLE IF NOT EXISTS search_tracks USING fts5(
  track_id UNINDEXED,
  title,
  artist_name,
  album_title
);

CREATE VIRTUAL TABLE IF NOT EXISTS search_albums USING fts5(
  album_id UNINDEXED,
  title,
  album_artist,
  genres
);

CREATE VIRTUAL TABLE IF NOT EXISTS search_artists USING fts5(
  artist_id UNINDEXED,
  name,
  genres
);
`;

export const COLUMN_MIGRATIONS: Array<{ table: string; column: string; ddl: string }> = [
  // artists
  { table: 'artists', column: 'born_or_formed', ddl: 'TEXT' },
  { table: 'artists', column: 'tags_json', ddl: "TEXT NOT NULL DEFAULT '[]'" },
  { table: 'artists', column: 'similar_artists_json', ddl: "TEXT NOT NULL DEFAULT '[]'" },
  { table: 'artists', column: 'wikipedia_url', ddl: 'TEXT' },
  // albums
  { table: 'albums', column: 'moods_json', ddl: "TEXT NOT NULL DEFAULT '[]'" },
  { table: 'albums', column: 'release_type', ddl: 'TEXT' },
  { table: 'albums', column: 'recording_date', ddl: 'TEXT' },
  { table: 'albums', column: 'country', ddl: 'TEXT' },
  { table: 'albums', column: 'recording_studio', ddl: 'TEXT' },
  // tracks
  { table: 'tracks', column: 'mbid', ddl: 'TEXT' },
  { table: 'tracks', column: 'bpm', ddl: 'REAL' },
  { table: 'tracks', column: 'musical_key', ddl: 'TEXT' },
  { table: 'tracks', column: 'moods_json', ddl: "TEXT NOT NULL DEFAULT '[]'" },
  { table: 'tracks', column: 'notes_es', ddl: 'TEXT' },
  { table: 'tracks', column: 'lyrics_source', ddl: 'TEXT' },
  { table: 'tracks', column: 'lyrics_fetched_at', ddl: 'TEXT' },
  { table: 'tracks', column: 'work_title', ddl: 'TEXT' },
  { table: 'tracks', column: 'work_mbid', ddl: 'TEXT' },
  // unified library sources (v2.0)
  { table: 'albums', column: 'source', ddl: "TEXT NOT NULL DEFAULT 'local'" },
  { table: 'albums', column: 'external_id', ddl: 'TEXT' },
  { table: 'albums', column: 'external_url', ddl: 'TEXT' },
  { table: 'albums', column: 'source_meta_json', ddl: 'TEXT' },
  { table: 'tracks', column: 'source', ddl: "TEXT NOT NULL DEFAULT 'local'" },
  { table: 'tracks', column: 'external_id', ddl: 'TEXT' },
  { table: 'tracks', column: 'external_url', ddl: 'TEXT' },
  { table: 'tracks', column: 'source_meta_json', ddl: 'TEXT' },
  { table: 'artists', column: 'source', ddl: "TEXT NOT NULL DEFAULT 'local'" },
  { table: 'artists', column: 'external_id', ddl: 'TEXT' },
  { table: 'playlists', column: 'source', ddl: "TEXT NOT NULL DEFAULT 'local'" },
  { table: 'playlists', column: 'external_id', ddl: 'TEXT' },
  // multilingual enrichment preservation
  { table: 'albums', column: 'review_en', ddl: 'TEXT' },
  { table: 'albums', column: 'review_i18n_json', ddl: "TEXT NOT NULL DEFAULT '{}'" },
  { table: 'artists', column: 'bio_i18n_json', ddl: "TEXT NOT NULL DEFAULT '{}'" },
  // v2.1 personal notes, links & dynamic range
  { table: 'albums', column: 'personal_notes', ddl: 'TEXT' },
  { table: 'albums', column: 'personal_links_json', ddl: "TEXT NOT NULL DEFAULT '[]'" },
  { table: 'artists', column: 'personal_notes', ddl: 'TEXT' },
  { table: 'artists', column: 'personal_links_json', ddl: "TEXT NOT NULL DEFAULT '[]'" },
  { table: 'tracks', column: 'personal_notes', ddl: 'TEXT' },
  { table: 'tracks', column: 'dynamic_range', ddl: 'REAL' },
  // v2.2 zone volume limit (party mode / do no harm)
  { table: 'zones_config', column: 'max_volume', ddl: 'INTEGER NOT NULL DEFAULT 100' },
  // deep enrich tracking (skip already deep-enriched albums)
  { table: 'albums', column: 'deep_enriched_at', ddl: 'TEXT' },
];
