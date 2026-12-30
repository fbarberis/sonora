import { describe, expect, it } from 'vitest';
import { computeDynamicRange } from '../src/library/analyzer.js';
import { fuzzyMatchScore } from '../src/library/fuzzySearch.js';
import { formatPlaylistCsv, formatPlaylistM3u8 } from '../src/library/exportFormat.js';
import { initDb } from '../src/db/index.js';

describe('Sonora v2.1 features', () => {
  it('computeDynamicRange distinguishes compressed vs dynamic signals', () => {
    // Heavily compressed / brickwalled signal near 0 dBFS
    const compressed = Array.from({ length: 100 }, () => 0.72);
    const drCompressed = computeDynamicRange(compressed, -0.5);
    expect(drCompressed).not.toBeNull();
    expect(drCompressed!).toBeLessThan(5);

    // Dynamic recording with loud transients and quieter body
    const dynamic = [
      ...Array.from({ length: 20 }, () => 0.25),
      ...Array.from({ length: 80 }, () => 0.08),
    ];
    const drDynamic = computeDynamicRange(dynamic, -0.5);
    expect(drDynamic).not.toBeNull();
    expect(drDynamic!).toBeGreaterThan(drCompressed!);

    // Too few samples returns null
    expect(computeDynamicRange([0.5, 0.5], -1)).toBeNull();
  });

  it('fuzzyMatchScore handles typos, accents, and exact matches', () => {
    expect(fuzzyMatchScore('Charly García', 'Charly Garcia')).toBe(1);
    expect(fuzzyMatchScore('spneta', 'Luis Alberto Spinetta')).toBeGreaterThan(0.5);
    expect(fuzzyMatchScore('pink floy', 'Pink Floyd')).toBeGreaterThan(0.75);
    expect(fuzzyMatchScore('zzzzzz', 'Miles Davis')).toBeLessThan(0.3);
  });

  it('exports playlists to M3U8 and RFC 4180 CSV', () => {
    const tracks = [
      {
        title: 'So What, Live',
        artist_name: 'Miles Davis',
        album_title: 'Kind of Blue',
        duration_sec: 562.4,
        codec: 'FLAC',
        sample_rate: 96000,
        bit_depth: 24,
        dynamic_range: 13.2,
        file_path: 'H:\\Music\\Miles Davis\\01 So What.flac',
      },
    ];
    const m3u = formatPlaylistM3u8(tracks, 'Jazz Nocturno');
    expect(m3u).toContain('#EXTM3U');
    expect(m3u).toContain('#PLAYLIST:Jazz Nocturno');
    expect(m3u).toContain('#EXTINF:562,Miles Davis - So What, Live');
    expect(m3u).toContain('H:\\Music\\Miles Davis\\01 So What.flac');

    const csv = formatPlaylistCsv(tracks);
    expect(csv.startsWith('title,artist,album,duration_sec,codec,sample_rate,bit_depth,dynamic_range,file_path')).toBe(true);
    expect(csv).toContain('"So What, Live"');
    expect(csv).toContain('13.2');
  });

  it('initializes v2.1 schema tables and columns in SQLite memory db', () => {
    const db = initDb(':memory:');
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const tableNames = new Set(tables.map((t) => t.name));
    expect(tableNames.has('listen_later')).toBe(true);

    const albumCols = (db.prepare('PRAGMA table_info(albums)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(albumCols).toContain('personal_notes');
    expect(albumCols).toContain('personal_links_json');
    expect(albumCols).toContain('dynamic_range');

    const trackCols = (db.prepare('PRAGMA table_info(tracks)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(trackCols).toContain('personal_notes');
    expect(trackCols).toContain('dynamic_range');

    // Listen Later insert & query works
    const settingsRow = db.prepare("SELECT value FROM settings WHERE key = 'listenbrainz_enabled'").get() as any;
    expect(settingsRow?.value).toBe('false');
  });
});
