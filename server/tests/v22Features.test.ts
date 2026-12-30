import { describe, expect, it } from 'vitest';
import { buildLavfiFilterChain, DEFAULT_DSP_CONFIG, escapeLavfiPath } from '../src/audio/dspEngine.js';
import { BUILTIN_AUTOEQ_PRESETS } from '../src/audio/autoeqPresets.js';
import { clampEffectiveVolume } from '../src/zones/zoneManager.js';
import { initDb } from '../src/db/index.js';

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
});
