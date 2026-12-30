import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { COLUMN_MIGRATIONS, SCHEMA_SQL } from './schema.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

export const DATA_DIR = process.env.SONORA_DATA_DIR || path.resolve(process.cwd(), 'data');
export const ARTWORK_DIR = path.join(DATA_DIR, 'artwork');
export const DB_PATH = process.env.SONORA_DB_PATH || path.join(DATA_DIR, 'sonora.db');

export type DbHandle = import('node:sqlite').DatabaseSync & {
  pragma: (stmt: string) => void;
  transaction: <T extends (...args: any[]) => any>(fn: T) => T;
};

let dbInstance: DbHandle | null = null;

function wrapDb(raw: import('node:sqlite').DatabaseSync): DbHandle {
  const handle = raw as DbHandle;
  handle.pragma = (stmt: string) => {
    raw.exec(`PRAGMA ${stmt};`);
  };
  handle.transaction = <T extends (...args: any[]) => any>(fn: T): T => {
    return ((...args: any[]) => {
      raw.exec('BEGIN');
      try {
        const res = fn(...args);
        raw.exec('COMMIT');
        return res;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    }) as T;
  };
  return handle;
}

export function getDb(): DbHandle {
  if (dbInstance) return dbInstance;
  return initDb(DB_PATH);
}

export function initDb(dbPath: string = DB_PATH): DbHandle {
  const dir = path.dirname(dbPath);
  if (dbPath !== ':memory:') {
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(ARTWORK_DIR, { recursive: true });
  }

  const raw = new DatabaseSync(dbPath);
  const db = wrapDb(raw);
  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  db.exec(SCHEMA_SQL);

  // Idempotent column migrations for existing databases
  const tableCols = new Map<string, Set<string>>();
  for (const mig of COLUMN_MIGRATIONS) {
    let cols = tableCols.get(mig.table);
    if (!cols) {
      const info = db.prepare(`PRAGMA table_info(${mig.table})`).all() as Array<{ name: string }>;
      cols = new Set(info.map((c) => c.name));
      tableCols.set(mig.table, cols);
    }
    if (!cols.has(mig.column)) {
      db.exec(`ALTER TABLE ${mig.table} ADD COLUMN ${mig.column} ${mig.ddl}`);
      cols.add(mig.column);
    }
  }

  // Seed default watched folder H:\Music if it exists and none are configured
  if (dbPath !== ':memory:') {
    const count = (db.prepare('SELECT COUNT(*) as c FROM watched_folders').get() as any).c;
    if (count === 0 && fs.existsSync('H:\\Music')) {
      db.prepare('INSERT OR IGNORE INTO watched_folders (path, enabled) VALUES (?, 1)').run('H:\\Music');
    }
  }

  // Default settings
  const defaults: Record<string, string> = {
    theme: 'dark',
    ui_language: 'es',
    active_profile_id: '1',
    ai_provider: 'ollama',
    ollama_url: 'http://127.0.0.1:11434',
    ollama_model: 'qwen3.5:9b',
    freellm_url: 'http://127.0.0.1:31415/v1',
    freellm_key: '',
    auto_enrich: 'true',
    auto_analyze: 'true',
    download_dir: 'D:\\SonoraDownloads',
    desktop_close_behavior: 'minimize_tray',
    ui_view_mode: 'advanced',
    check_updates: 'true',
    hardware_profile: 'auto',
    ollama_timeout_ms: '180000',
    lastfm_api_key: '',
    lastfm_api_secret: '',
    lastfm_session_key: '',
    lastfm_enabled: 'false',
    listenbrainz_token: '',
    listenbrainz_enabled: 'false',
    party_mode_enabled: 'false',
    party_mode_pin_hash: '',
    party_mode_max_volume: '75',
  };
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaults)) {
    insertSetting.run(k, v);
  }

  db.prepare(
    "INSERT OR IGNORE INTO user_profiles (id, name, avatar_color) VALUES (1, 'Principal', '#6B6ED9')"
  ).run();

  db.prepare(
    "UPDATE tracks SET lyrics_lrc = NULL, lyrics_plain = NULL, lyrics_source = NULL, lyrics_fetched_at = NULL WHERE lyrics_plain = '[object Object]' OR lyrics_lrc = '[object Object]'"
  ).run();

  dbInstance = db;
  return db;
}

export function getSetting(key: string, fallback = ''): string {
  const db = getDb();
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value
  );
}

export function rebuildFtsIndex(): void {
  const db = getDb();
  const tx = db.transaction(() => {
    db.exec('DELETE FROM search_tracks; DELETE FROM search_albums; DELETE FROM search_artists;');
    db.exec(`
      INSERT INTO search_tracks (track_id, title, artist_name, album_title)
      SELECT t.id, t.title, COALESCE(t.artist_name, ''), COALESCE(a.title, '')
      FROM tracks t LEFT JOIN albums a ON a.id = t.album_id;

      INSERT INTO search_albums (album_id, title, album_artist, genres)
      SELECT a.id, a.title, COALESCE(a.album_artist, ''),
             COALESCE((SELECT GROUP_CONCAT(g.name, ' ') FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = a.id), '')
      FROM albums a;

      INSERT INTO search_artists (artist_id, name, genres)
      SELECT id, name, COALESCE(genres_json, '') FROM artists;
    `);
  });
  tx();
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
