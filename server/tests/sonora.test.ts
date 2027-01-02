import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initDb, closeDb, getDb, rebuildFtsIndex } from '../src/db/index.js';
import { parseAutoEqTxt } from '../src/audio/autoeqPresets.js';
import { buildLavfiFilterChain, computeFrequencyResponse, DEFAULT_DSP_CONFIG } from '../src/audio/dspEngine.js';
import { computeSignalPath } from '../src/audio/signalPath.js';
import { scanSingleFile } from '../src/library/scanner.js';
import { pickNextRadioTrack, applyRadioFeedback } from '../src/radio/sonoraRadio.js';
import { splitGenreTokens, normalizeGenres } from '../src/library/genreNormalizer.js';
import { extractEmbeddedLyrics, saveTrackLyrics, stripLrcTimestamps } from '../src/metadata/lyricsService.js';
import { getAlbumRecommendations, getTrackRecommendations } from '../src/radio/recommendations.js';
import { normalizeMaItem } from '../src/integrations/musicAssistant.js';
import { ZoneManager } from '../src/zones/zoneManager.js';
import { getPlexStreamUrl, removePlexLibrary, savePlexConfig } from '../src/integrations/plexClient.js';
import { compareSemver, parseGitHubReleaseAssets } from '../src/system/updater.js';
import fs from 'node:fs';
import path from 'node:path';

function findSampleFiles(root: string, exts: string[], limitPerExt = 1): string[] {
  const found: Record<string, string[]> = {};
  for (const e of exts) found[e] = [];

  const walk = (dir: string) => {
    if (exts.every((e) => found[e].length >= limitPerExt)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (found[ext] && found[ext].length < limitPerExt) {
          found[ext].push(full);
        }
      }
    }
  };
  if (fs.existsSync(root)) walk(root);
  return exts.flatMap((e) => found[e]);
}

describe('Sonora MUSE DSP & AutoEQ', () => {
  it('parses AutoEQ ParametricEQ.txt cleanly', () => {
    const txt = `
Preamp: -5.4 dB
Filter 1: ON LSC Fc 105 Hz Gain 5.2 dB Q 0.70
Filter 2: ON PK Fc 1450 Hz Gain -0.7 dB Q 1.80
Filter 3: OFF PK Fc 3000 Hz Gain 2.0 dB Q 1.00
`;
    const res = parseAutoEqTxt(txt);
    expect(res.preampDb).toBe(-5.4);
    expect(res.bands).toHaveLength(3);
    expect(res.bands[0].type).toBe('lowshelf');
    expect(res.bands[1].type).toBe('peaking');
    expect(res.bands[2].enabled).toBe(false);
  });

  it('builds valid lavfi filter chain with headroom, PEQ, crossfeed and SoXR resampling', () => {
    const dsp = {
      ...DEFAULT_DSP_CONFIG,
      enabled: true,
      headroomDb: -3,
      peqEnabled: true,
      peqBands: [{ id: '1', enabled: true, type: 'peaking' as const, freq: 1000, gain: 3.5, q: 1.4 }],
      crossfeed: 'jmeier' as const,
      resampling: 'power_of_2' as const,
      resamplerQuality: 'soxr_high' as const,
      targetSampleRate: 192000,
    };
    const chain = buildLavfiFilterChain(dsp, { sample_rate: 44100, bit_depth: 16 });
    expect(chain.hasActiveProcessing).toBe(true);
    expect(chain.lavfiArg).toContain('volume=-3.00dB');
    expect(chain.lavfiArg).toContain('equalizer=f=1000');
    expect(chain.lavfiArg).toContain('bs2b=profile=jmeier');
    expect(chain.lavfiArg).toContain('aresample=176400:resampler=soxr');
  });

  it('computes biquad frequency response curve', () => {
    const pts = computeFrequencyResponse(
      [{ id: '1', enabled: true, type: 'peaking', freq: 1000, gain: 6, q: 1.0 }],
      48000,
      64
    );
    expect(pts).toHaveLength(64);
    const maxDb = Math.max(...pts.map((p) => p.db));
    expect(maxDb).toBeGreaterThan(5.0);
  });
});

describe('Sonora Signal Path classification', () => {
  it('classifies Lossless for FLAC + WASAPI Exclusive + no DSP', () => {
    const sp = computeSignalPath(
      { codec: 'FLAC', sample_rate: 96000, bit_depth: 24, channels: 2 },
      DEFAULT_DSP_CONFIG,
      { id: 'w', name: 'Traktor Audio 2', type: 'wasapi', exclusive: true }
    );
    expect(sp.quality).toBe('lossless');
    expect(sp.color).toBe('#9797F6');
  });

  it('classifies Enhanced for FLAC + WASAPI Exclusive + active PEQ', () => {
    const sp = computeSignalPath(
      { codec: 'FLAC', sample_rate: 44100, bit_depth: 16, channels: 2 },
      {
        ...DEFAULT_DSP_CONFIG,
        enabled: true,
        peqEnabled: true,
        peqBands: [{ id: '1', enabled: true, type: 'peaking', freq: 200, gain: 2, q: 1 }],
      },
      { id: 'w', name: 'Traktor Audio 2', type: 'wasapi', exclusive: true }
    );
    expect(sp.quality).toBe('enhanced');
    expect(sp.color).toBe('#5D9CE0');
  });

  it('classifies High Quality for MP3 320 kbps and Low Quality for MP3 128 kbps', () => {
    const hi = computeSignalPath(
      { codec: 'MP3', sample_rate: 44100, bitrate: 320000 },
      DEFAULT_DSP_CONFIG,
      { id: 'w', name: 'Web', type: 'web' }
    );
    const lo = computeSignalPath(
      { codec: 'MP3', sample_rate: 44100, bitrate: 128000 },
      DEFAULT_DSP_CONFIG,
      { id: 'w', name: 'Web', type: 'web' }
    );
    expect(hi.quality).toBe('high_quality');
    expect(lo.quality).toBe('low_quality');
  });

  it('reports Channel Downmix and Cast sample-rate limit honestly in Signal Path', () => {
    const sp = computeSignalPath(
      { codec: 'FLAC', sample_rate: 88200, bit_depth: 24, channels: 5 },
      DEFAULT_DSP_CONFIG,
      { id: 'cast:test', name: 'Google home mini', type: 'cast' }
    );
    const downmix = sp.stages.find((s) => s.title === 'Channel Downmix');
    expect(downmix).toBeDefined();
    expect(downmix?.subtitle).toContain('5ch → 2ch Stereo');
    expect(sp.stages.find((s) => s.kind === 'output')?.subtitle).toContain('2ch Stereo');

    const sp192 = computeSignalPath(
      { codec: 'FLAC', sample_rate: 192000, bit_depth: 24, channels: 2 },
      DEFAULT_DSP_CONFIG,
      { id: 'cast:test2', name: 'Oficina', type: 'cast' }
    );
    expect(sp192.stages.some((s) => s.title === 'Sample Rate Conversion (Cast Limit)')).toBe(true);
  });
});

describe('Sonora SQLite FTS5, real H:\\Music scan & Radio', () => {
  beforeAll(() => {
    initDb(':memory:');
  });

  afterAll(() => {
    closeDb();
  });

  it('scans sample .flac, .mp3, and .dsf files from H:\\Music and supports FTS5 + Radio', async () => {
    const samples = findSampleFiles('H:\\Music', ['.flac', '.mp3', '.dsf'], 1);
    if (samples.length === 0) return; // skip gracefully if H:\Music unavailable

    for (const file of samples) {
      const res = await scanSingleFile(file, true);
      expect(['added', 'updated']).toContain(res);
    }

    rebuildFtsIndex();
    const { getDb } = await import('../src/db/index.js');
    const handle = getDb();
    const tracks = handle.prepare('SELECT id, title, codec, is_lossless, is_dsd FROM tracks').all() as any[];
    expect(tracks.length).toBe(samples.length);

    if (tracks.length >= 2) {
      const fb = applyRadioFeedback(tracks[1].id, true);
      expect(fb.radioScore).toBe(1);
      const next = pickNextRadioTrack(tracks[0].id, []);
      expect(next).not.toBeNull();

      // Test lyrics save & timestamp stripping
      const saved = saveTrackLyrics(tracks[0].id, {
        synced: '[00:05.00] Hello Sonora\n[00:10.00] Second line',
        source: 'manual',
      });
      expect(saved.plain).toContain('Hello Sonora');
      expect(stripLrcTimestamps('[00:01.00] Test line')).toBe('Test line');

      // Test recommendations with reasons
      const albumRow = handle.prepare('SELECT id FROM albums LIMIT 1').get() as any;
      if (albumRow) {
        const alRecs = getAlbumRecommendations(albumRow.id, 5);
        expect(Array.isArray(alRecs)).toBe(true);
      }
      const trRecs = getTrackRecommendations(tracks[0].id, 5);
      expect(Array.isArray(trRecs)).toBe(true);
    }

    // Test genre normalizer splitting & noise filtering
    expect(splitGenreTokens('Rock,Musique,Alternative adulte')).toEqual(['Rock', 'Alternative']);
    expect(splitGenreTokens('Pop; Rock / New Wave')).toEqual(['Pop', 'Rock', 'New Wave']);

    // Test Music Assistant item normalization
    const maTrack = normalizeMaItem(
      {
        item_id: '123',
        uri: 'tidal://track/123',
        name: 'Heroes',
        artists: [{ name: 'David Bowie' }],
        album: { name: 'Heroes' },
        duration: 371,
        provider_mappings: [{ provider_domain: 'tidal--kvcXCkD7' }],
        metadata: { images: [{ path: 'https://resources.tidal.com/images/abc.jpg' }] },
      },
      'track',
      'http://192.168.68.137:8095'
    );
    expect(maTrack.provider).toBe('tidal');
    expect(maTrack.uri).toBe('tidal://track/123');
    expect(maTrack.image).toContain('/api/ma/image?url=');
    expect(maTrack.subtitle).toBe('David Bowie · Heroes');
  }, 20000);
});

describe('Sonora Multi-Room Zone Grouping', () => {
  beforeAll(() => {
    initDb(':memory:');
  });

  afterAll(() => {
    closeDb();
  });

  it('groups, adjusts sync delay, routes follower control to leader, and dissolves groups cleanly', async () => {
    const zm = new ZoneManager();
    const fakeSock = () => ({ readyState: 1, send: () => {} });
    const z1 = zm.registerBridge('room-a', 'Room A', fakeSock());
    const z2 = zm.registerBridge('room-b', 'Room B', fakeSock());
    const z3 = zm.registerBridge('room-c', 'Room C', fakeSock());

    const grouped = await zm.groupZones(z1.id, [z2.id, z3.id]);
    const g1 = grouped.find((z) => z.id === z1.id)!;
    const g2 = grouped.find((z) => z.id === z2.id)!;
    const g3 = grouped.find((z) => z.id === z3.id)!;
    expect(g1.groupId).toBe(`grp-${z1.id}`);
    expect(g2.groupLeaderId).toBe(z1.id);
    expect(g3.groupMemberIds).toEqual([z1.id, z2.id, z3.id]);

    // Sync delay clamping
    expect(zm.setSyncDelay(z2.id, 120)?.syncDelayMs).toBe(120);
    expect(zm.setSyncDelay(z2.id, 999)?.syncDelayMs).toBe(500);
    expect(zm.setSyncDelay(z2.id, -999)?.syncDelayMs).toBe(-500);

    // Follower control routes to leader
    const ctrlRes = await zm.control(z2.id, 'pause');
    expect(ctrlRes?.id).toBe(z1.id);

    // Removing one follower leaves 2 members
    const afterOne = await zm.ungroupZone(z3.id);
    expect(afterOne.find((z) => z.id === z3.id)?.groupId).toBeNull();
    expect(afterOne.find((z) => z.id === z1.id)?.groupMemberIds).toEqual([z1.id, z2.id]);

    // Removing second follower dissolves the group
    const afterTwo = await zm.ungroupZone(z2.id);
    expect(afterTwo.find((z) => z.id === z1.id)?.groupId).toBeNull();
    expect(afterTwo.find((z) => z.id === z2.id)?.groupId).toBeNull();

    zm.destroy();
  });
});

describe('Sonora v2.0 Unified Library & Plex Client', () => {
  beforeAll(() => {
    initDb(':memory:');
  });

  afterAll(() => {
    closeDb();
  });

  it('migrates unified source columns, builds Plex stream URLs, and removes Plex library cleanly', () => {
    const db = getDb();
    const albumCols = (db.prepare('PRAGMA table_info(albums)').all() as Array<{ name: string }>).map((c) => c.name);
    const trackCols = (db.prepare('PRAGMA table_info(tracks)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(albumCols).toContain('source');
    expect(albumCols).toContain('external_id');
    expect(albumCols).toContain('review_en');
    expect(albumCols).toContain('review_i18n_json');
    expect(trackCols).toContain('source');
    expect(trackCols).toContain('external_url');
    const artistCols = (db.prepare('PRAGMA table_info(artists)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(artistCols).toContain('bio_i18n_json');

    savePlexConfig({ url: 'http://127.0.0.1:32400/', token: 'TEST_TOKEN_123' });
    expect(getPlexStreamUrl('/library/parts/42/file.flac')).toBe(
      'http://127.0.0.1:32400/library/parts/42/file.flac?X-Plex-Token=TEST_TOKEN_123'
    );

    const arId = Number(
      db.prepare("INSERT INTO artists (name, source, external_id) VALUES ('Plex Artist', 'plex', 'p-1')").run().lastInsertRowid
    );
    const alId = Number(
      db.prepare("INSERT INTO albums (title, artist_id, album_artist, source, external_id) VALUES ('Plex Album', ?, 'Plex Artist', 'plex', 'pa-1')").run(arId).lastInsertRowid
    );
    db.prepare(
      "INSERT INTO tracks (album_id, artist_id, title, artist_name, file_path, source, external_id, external_url) VALUES (?, ?, 'Plex Track', 'Plex Artist', 'plex://100', 'plex', '100', '/library/parts/100/file.flac')"
    ).run(alId, arId);

    const plexAlbums = db.prepare("SELECT * FROM albums WHERE source = 'plex'").all();
    expect(plexAlbums.length).toBe(1);

    const removed = removePlexLibrary();
    expect(removed.removedTracks).toBe(1);
    expect(removed.removedAlbums).toBe(1);
    expect((db.prepare("SELECT COUNT(*) as c FROM artists WHERE source = 'plex'").get() as any).c).toBe(0);
  });
});

describe('Sonora Updater (Semver & GitHub Release Assets)', () => {
  it('compares semantic versions accurately', () => {
    expect(compareSemver('v2.1.0', '2.0.0')).toBe(1);
    expect(compareSemver('2.0.0', 'v2.0.0')).toBe(0);
    expect(compareSemver('1.9.9', '2.0.0')).toBe(-1);
    expect(compareSemver('2.0.1', '2.0.0')).toBe(1);
  });

  it('extracts platform installer, Android APK, and SHA256SUMS assets from GitHub release', () => {
    const parsed = parseGitHubReleaseAssets(
      {
        tag_name: 'v2.1.0',
        html_url: 'https://github.com/fbarberis/sonora/releases/tag/v2.1.0',
        published_at: '2026-12-30T05:00:00Z',
        body: 'Release notes here',
        assets: [
          { name: 'Sonora-Setup-2.1.0.exe', browser_download_url: 'https://example.com/setup.exe', size: 1024 },
          { name: 'Sonora-2.1.0-win.zip', browser_download_url: 'https://example.com/win.zip', size: 2048 },
          { name: 'Sonora-2.1.0-arm64.dmg', browser_download_url: 'https://example.com/mac.dmg', size: 3072 },
          { name: 'Sonora-2.1.0-x86_64.AppImage', browser_download_url: 'https://example.com/linux.AppImage', size: 4096 },
          { name: 'sonora-mobile-android.apk', browser_download_url: 'https://example.com/app.apk', size: 512 },
          { name: 'SHA256SUMS.txt', browser_download_url: 'https://example.com/SHA256SUMS.txt', size: 256 },
        ],
      },
      'win32'
    );
    expect(parsed.latestVersion).toBe('2.1.0');
    expect(parsed.platformAsset?.name).toBe('Sonora-Setup-2.1.0.exe');
    expect(parsed.apkUrl).toBe('https://example.com/app.apk');
    expect(parsed.checksumsUrl).toBe('https://example.com/SHA256SUMS.txt');
    expect(parsed.macosName).toBe('Sonora-2.1.0-arm64.dmg');
    expect(parsed.linuxName).toBe('Sonora-2.1.0-x86_64.AppImage');
  });
});

describe('Sonora Audit Fixes (F-01 recent_played SQL & F-19 genre normalization)', () => {
  beforeAll(() => {
    initDb(':memory:');
  });

  afterAll(() => {
    closeDb();
  });

  it('orders albums by last_played_at IS NULL, last_played_at DESC cleanly', () => {
    const db = getDb();
    const arId = Number(db.prepare("INSERT INTO artists (name) VALUES ('Order Artist')").run().lastInsertRowid);
    db.prepare("INSERT INTO albums (title, artist_id, album_artist, last_played_at) VALUES ('Unplayed', ?, 'Order Artist', NULL)").run(arId);
    db.prepare("INSERT INTO albums (title, artist_id, album_artist, last_played_at) VALUES ('Older', ?, 'Order Artist', '2026-12-01 10:00:00')").run(arId);
    db.prepare("INSERT INTO albums (title, artist_id, album_artist, last_played_at) VALUES ('Newest', ?, 'Order Artist', '2026-12-30 12:00:00')").run(arId);
    const rows = db
      .prepare('SELECT title FROM albums ORDER BY last_played_at IS NULL, last_played_at DESC')
      .all() as Array<{ title: string }>;
    expect(rows.map((r) => r.title)).toEqual(['Newest', 'Older', 'Unplayed']);
  });

  it('merges case and diacritic duplicate genres into canonical names', () => {
    const db = getDb();
    const arId = Number(db.prepare("INSERT INTO artists (name) VALUES ('Genre Artist')").run().lastInsertRowid);
    const al1 = Number(db.prepare("INSERT INTO albums (title, artist_id, album_artist) VALUES ('A1', ?, 'Genre Artist')").run(arId).lastInsertRowid);
    const al2 = Number(db.prepare("INSERT INTO albums (title, artist_id, album_artist) VALUES ('A2', ?, 'Genre Artist')").run(arId).lastInsertRowid);
    const al3 = Number(db.prepare("INSERT INTO albums (title, artist_id, album_artist) VALUES ('A3', ?, 'Genre Artist')").run(arId).lastInsertRowid);
    const g1 = Number(db.prepare("INSERT INTO genres (name) VALUES ('Hard rock')").run().lastInsertRowid);
    const g2 = Number(db.prepare("INSERT INTO genres (name) VALUES ('Hard Rock')").run().lastInsertRowid);
    const g3 = Number(db.prepare("INSERT INTO genres (name) VALUES ('Rock indépendant')").run().lastInsertRowid);
    db.prepare('INSERT INTO album_genres (album_id, genre_id) VALUES (?, ?)').run(al1, g1);
    db.prepare('INSERT INTO album_genres (album_id, genre_id) VALUES (?, ?)').run(al2, g2);
    db.prepare('INSERT INTO album_genres (album_id, genre_id) VALUES (?, ?)').run(al3, g3);

    const res = normalizeGenres();
    expect(res.afterCount).toBe(2);
    const names = (db.prepare('SELECT name FROM genres ORDER BY name ASC').all() as Array<{ name: string }>).map((r) => r.name);
    expect(names).toEqual(['Hard Rock', 'Indie Rock']);
  });
});

describe('Sonora Audio & Signal Path Honesty (R4)', () => {
  it('reports FIR Convolution as Enhanced and never Bit-Perfect', () => {
    const report = computeSignalPath(
      { codec: 'FLAC', sample_rate: 44100, bit_depth: 16, channels: 2 },
      {
        ...DEFAULT_DSP_CONFIG,
        enabled: true,
        headroomDb: 0,
        volumeLeveling: 'off',
        peqEnabled: false,
        crossfeed: 'off',
        resampling: 'native',
        convolutionEnabled: true,
        convolutionIrPath: 'C:\\ir\\living_room.wav',
        convolutionDryWet: 100,
      },
      { id: 'wasapi-test', name: 'Test DAC', type: 'wasapi', exclusive: true },
      { volume: 100, decodedFormat: 's32', outputRate: 44100, outputFormat: 's32' }
    );
    expect(report.quality).toBe('enhanced');
    expect(report.stages.some((s) => s.title === 'FIR Convolution' && s.subtitle.includes('living_room.wav'))).toBe(true);
  });

  it('reports bypassed Volume Leveling when track has no LUFS analysis', () => {
    const report = computeSignalPath(
      { codec: 'FLAC', sample_rate: 44100, bit_depth: 16, channels: 2, lufs: null },
      {
        ...DEFAULT_DSP_CONFIG,
        enabled: true,
        headroomDb: 0,
        volumeLeveling: 'track',
        peqEnabled: false,
        crossfeed: 'off',
        resampling: 'native',
      },
      { id: 'wasapi-test', name: 'Test DAC', type: 'wasapi', exclusive: true },
      { volume: 100, decodedFormat: 's32', outputRate: 44100, outputFormat: 's32' }
    );
    const vl = report.stages.find((s) => s.title === 'Volume Leveling');
    expect(vl?.subtitle).toContain('bypassed');
    expect(report.quality).toBe('lossless');
  });

  it('extracts embedded lyrics cleanly from music-metadata v10+ objects, syncText, and strings', () => {
    expect(extractEmbeddedLyrics([{ text: 'Hello world' }])).toEqual({
      synced: null,
      plain: 'Hello world',
      source: 'embedded',
    });
    expect(extractEmbeddedLyrics([{ syncText: [{ timestamp: 12500, text: 'Line one' }] }])).toEqual({
      synced: '[00:12.50] Line one',
      plain: 'Line one',
      source: 'embedded',
    });
    expect(extractEmbeddedLyrics(['Simple lyrics'])).toEqual({
      synced: null,
      plain: 'Simple lyrics',
      source: 'embedded',
    });
  });
});
