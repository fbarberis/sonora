import { describe, expect, it } from 'vitest';
import { buildLavfiFilterChain, DEFAULT_DSP_CONFIG, escapeLavfiPath } from '../src/audio/dspEngine.js';
import { BUILTIN_AUTOEQ_PRESETS } from '../src/audio/autoeqPresets.js';
import { clampEffectiveVolume } from '../src/zones/zoneManager.js';
import { initDb } from '../src/db/index.js';
import {
  computeAlbumVersions,
  extractEditionLabel,
  normalizeAlbumBaseTitle,
} from '../src/library/albumVersions.js';
import {
  extractCatalogNumber,
  getComposerWorks,
  listClassicalComposers,
  normalizeWorkKey,
  parseClassicalWorkAndMovement,
} from '../src/library/classicalCatalog.js';

describe('Sonora v2.2 features', () => {
  it('escapeLavfiPath escapes Windows drive colons and backslashes', () => {
    const escaped = escapeLavfiPath("D:\\Sonora\\ir\\living's_room.wav");
    expect(escaped).toBe("D\\:/Sonora/ir/living\\'s_room.wav");
  });

  it('buildLavfiFilterChain emits afir convolution graph with PEQ and headroom', () => {
    const chain = buildLavfiFilterChain(
      {
        ...DEFAULT_DSP_CONFIG,
        enabled: true,
        headroomDb: -3,
        peqEnabled: true,
        peqBands: [{ id: 'b1', enabled: true, type: 'lowshelf', freq: 100, gain: 3, q: 0.71 }],
        convolutionEnabled: true,
        convolutionIrPath: 'D:\\Sonora\\ir\\rew_living.wav',
        convolutionDryWet: 80,
      },
      { sample_rate: 48000 }
    );
    expect(chain.hasActiveProcessing).toBe(true);
    expect(chain.lavfiArg).toContain("amovie='D\\:/Sonora/ir/rew_living.wav'[ir]");
    expect(chain.lavfiArg).toContain('[sig][ir]afir=dry=0.2:wet=0.8[out]');
    expect(chain.lavfiArg).toContain('lowshelf=');
  });

  it('includes expanded OPRA/AutoEQ catalog (>= 16 presets)', () => {
    expect(BUILTIN_AUTOEQ_PRESETS.length).toBeGreaterThanOrEqual(16);
    const ids = new Set(BUILTIN_AUTOEQ_PRESETS.map((p) => p.id));
    expect(ids.has('hifiman-edition-xs')).toBe(true);
    expect(ids.has('audeze-lcd-x')).toBe(true);
    expect(ids.has('moondrop-blessing-3')).toBe(true);
    for (const p of BUILTIN_AUTOEQ_PRESETS) {
      expect(p.bands.length).toBeGreaterThan(0);
    }
  });

  it('clampEffectiveVolume respects zone max and party mode cap', () => {
    expect(clampEffectiveVolume(95, 100, false, 70)).toBe(95);
    expect(clampEffectiveVolume(95, 80, false, 70)).toBe(80);
    expect(clampEffectiveVolume(95, 100, true, 70)).toBe(70);
    expect(clampEffectiveVolume(95, 60, true, 75)).toBe(60);
    expect(clampEffectiveVolume(40, 80, true, 70)).toBe(40);
  });

  it('initializes zones_config.max_volume and party_mode_* settings', () => {
    const db = initDb(':memory:');
    const cols = (db.prepare('PRAGMA table_info(zones_config)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(cols).toContain('max_volume');
    const pm = db.prepare("SELECT value FROM settings WHERE key = 'party_mode_enabled'").get() as any;
    expect(pm?.value).toBe('false');
    const pmMax = db.prepare("SELECT value FROM settings WHERE key = 'party_mode_max_volume'").get() as any;
    expect(pmMax?.value).toBe('75');
  });

  it('normalizeAlbumBaseTitle and extractEditionLabel detect remaster/deluxe/vinyl/DSD editions', () => {
    expect(normalizeAlbumBaseTitle('Dark Side of the Moon (2011 Remaster)')).toBe('dark side of the moon');
    expect(normalizeAlbumBaseTitle('Dark Side of the Moon [MFSL Vinyl Rip]')).toBe('dark side of the moon');
    expect(normalizeAlbumBaseTitle('Dark Side of the Moon - 50th Anniversary Deluxe Edition')).toBe('dark side of the moon');
    expect(normalizeAlbumBaseTitle('Wish You Were Here')).toBe('wish you were here');
    expect(extractEditionLabel('Dark Side of the Moon (2011 Remaster)')).toBe('2011 Remaster');
    expect(extractEditionLabel('Kind of Blue [SACD DSD64]')).toBe('SACD DSD64');
    expect(extractEditionLabel('Kind of Blue', { isDsd: 1 })).toBe('DSD');
  });

  it('computeAlbumVersions groups alternate editions and flags best DR14 and highest resolution', () => {
    const cdOrig = {
      id: 1,
      title: 'Rumours',
      artist_id: 10,
      album_artist: 'Fleetwood Mac',
      year: 1977,
      format_summary: 'FLAC 44.1kHz/16-bit',
      max_sample_rate: 44100,
      max_bit_depth: 16,
      is_lossless: 1,
      is_hires: 0,
      is_dsd: 0,
      dynamic_range: 13.2,
      track_count: 11,
      disc_count: 1,
    };
    const deluxe = {
      id: 2,
      title: 'Rumours (Super Deluxe Edition 2013 Remaster)',
      artist_id: 10,
      album_artist: 'Fleetwood Mac',
      year: 2013,
      format_summary: 'FLAC 96kHz/24-bit',
      max_sample_rate: 96000,
      max_bit_depth: 24,
      is_lossless: 1,
      is_hires: 1,
      is_dsd: 0,
      dynamic_range: 7.4,
      track_count: 45,
      disc_count: 4,
    };
    const sacd = {
      id: 3,
      title: 'Rumours [SACD]',
      artist_id: 10,
      album_artist: 'Fleetwood Mac',
      year: 2011,
      format_summary: 'DSD64',
      max_sample_rate: 2822400,
      max_bit_depth: 1,
      is_lossless: 1,
      is_hires: 1,
      is_dsd: 1,
      dynamic_range: 11.8,
      track_count: 12,
      disc_count: 1,
    };
    const unrelated = {
      id: 4,
      title: 'Tusk',
      artist_id: 10,
      album_artist: 'Fleetwood Mac',
      year: 1979,
      dynamic_range: 12.0,
    };

    const versions = computeAlbumVersions(deluxe, [cdOrig, deluxe, sacd, unrelated]);
    expect(versions.map((v) => v.id)).toEqual([2, 1, 3]);
    expect(versions.find((v) => v.id === 2)?.isCurrent).toBe(true);
    expect(versions.find((v) => v.id === 1)?.isBestDr).toBe(true);
    expect(versions.find((v) => v.id === 3)?.isHighestRes).toBe(true);
    expect(versions.find((v) => v.id === 2)?.disc_count).toBe(4);
    expect(versions.some((v) => v.id === 4)).toBe(false);
  });

  it('parseClassicalWorkAndMovement and extractCatalogNumber parse colon/dash and explicit work tags', () => {
    const p1 = parseClassicalWorkAndMovement('Symphony No. 9 in D minor, Op. 125: II. Molto vivace');
    expect(p1.workTitle).toBe('Symphony No. 9 in D minor, Op. 125');
    expect(p1.movementTitle).toBe('II. Molto vivace');
    expect(p1.movementOrder).toBe(2);
    expect(extractCatalogNumber(p1.workTitle)).toBe('Op. 125');

    const p2 = parseClassicalWorkAndMovement('Piano Concerto No. 21 in C major, K. 467 - 2. Andante');
    expect(p2.workTitle).toBe('Piano Concerto No. 21 in C major, K. 467');
    expect(p2.movementTitle).toBe('2. Andante');
    expect(p2.movementOrder).toBe(2);
    expect(extractCatalogNumber(p2.workTitle)).toBe('K. 467');

    const p3 = parseClassicalWorkAndMovement(
      'Cello Suite No. 1 in G major, BWV 1007: I. Prélude',
      'Cello Suite No. 1 in G major, BWV 1007'
    );
    expect(p3.workTitle).toBe('Cello Suite No. 1 in G major, BWV 1007');
    expect(p3.movementTitle).toBe('I. Prélude');
    expect(extractCatalogNumber(p3.workTitle)).toBe('BWV 1007');

    expect(normalizeWorkKey('Symphony No. 9 in D minor, Op. 125')).toBe(
      normalizeWorkKey('Symphony No. 9 in D Minor, Op.125')
    );
  });

  it('listClassicalComposers and getComposerWorks group multiple performances of the same work', () => {
    const db = initDb(':memory:');
    db.prepare("INSERT INTO artists (id, name) VALUES (1, 'Berliner Philharmoniker'), (2, 'Wiener Philharmoniker')").run();
    db.prepare(
      `INSERT INTO albums (id, title, artist_id, album_artist, year, label, format_summary, is_hires, is_dsd, dynamic_range)
       VALUES (10, 'Beethoven: Symphony No. 9 (Karajan 1963)', 1, 'Berliner Philharmoniker', 1963, 'Deutsche Grammophon', 'FLAC 96kHz/24-bit', 1, 0, 14.1),
              (11, 'Beethoven: Symphony No. 9 (Bernstein 1980)', 2, 'Wiener Philharmoniker', 1980, 'Deutsche Grammophon', 'FLAC 44.1kHz/16-bit', 0, 0, 12.5)`
    ).run();
    db.prepare(
      `INSERT INTO tracks (id, album_id, artist_id, title, disc_number, track_number, duration_sec, file_path)
       VALUES (101, 10, 1, 'Symphony No. 9 in D minor, Op. 125: I. Allegro ma non troppo', 1, 1, 910, '/music/b9_k_1.flac'),
              (102, 10, 1, 'Symphony No. 9 in D minor, Op. 125: II. Molto vivace', 1, 2, 620, '/music/b9_k_2.flac'),
              (201, 11, 2, 'Symphony No. 9 in D Minor, Op.125: I. Allegro ma non troppo', 1, 1, 980, '/music/b9_b_1.flac'),
              (202, 11, 2, 'Symphony No. 9 in D Minor, Op.125: II. Molto vivace', 1, 2, 660, '/music/b9_b_2.flac')`
    ).run();
    db.prepare(
      `INSERT INTO credits (album_id, track_id, person_name, role_name, role_category)
       VALUES (10, 101, 'Ludwig van Beethoven', 'Composer', 'Composer'),
              (10, 102, 'Ludwig van Beethoven', 'Composer', 'Composer'),
              (11, 201, 'Ludwig van Beethoven', 'Composer', 'Composer'),
              (11, 202, 'Ludwig van Beethoven', 'Composer', 'Composer'),
              (10, NULL, 'Herbert von Karajan', 'Conductor', 'Conductor'),
              (11, NULL, 'Leonard Bernstein', 'Conductor', 'Conductor')`
    ).run();

    const composers = listClassicalComposers(db);
    expect(composers).toHaveLength(1);
    expect(composers[0].name).toBe('Ludwig van Beethoven');
    expect(composers[0].workCount).toBe(1);
    expect(composers[0].recordingCount).toBe(2);
    expect(composers[0].trackCount).toBe(4);

    const detail = getComposerWorks(db, 'Ludwig van Beethoven');
    expect(detail.works).toHaveLength(1);
    expect(detail.works[0].catalogNumber).toBe('Op. 125');
    expect(detail.works[0].performanceCount).toBe(2);
    expect(detail.works[0].movementCount).toBe(2);
    expect(detail.works[0].performances[0].conductors).toContain('Herbert von Karajan');
    expect(detail.works[0].performances[0].movements.map((m) => m.id)).toEqual([101, 102]);
    expect(detail.works[0].performances[1].conductors).toContain('Leonard Bernstein');
    expect(detail.works[0].performances[1].movements.map((m) => m.id)).toEqual([201, 202]);
  });
});
