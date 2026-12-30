import { describe, expect, it } from 'vitest';
import { buildResampleFilter } from '../src/audio/dspEngine.js';
import { detectRecommendedProfile, getEffectiveHardwareProfile } from '../src/system/hardwareProfile.js';

describe('hardware compatibility helpers', () => {
  it('buildResampleFilter returns expected ffmpeg filters for each preset', () => {
    expect(buildResampleFilter(96000, 'soxr_high')).toBe('aresample=96000:resampler=soxr:precision=28');
    expect(buildResampleFilter(96000, 'soxr_balanced')).toBe('aresample=96000:resampler=soxr:precision=20');
    expect(buildResampleFilter(96000, 'swr')).toBe('aresample=96000:resampler=swr');
  });

  it('getEffectiveHardwareProfile respects explicit overrides', () => {
    const low = getEffectiveHardwareProfile('low_power');
    expect(low.profile).toBe('low_power');
    expect(low.analyzerConcurrency).toBe(1);
    expect(low.defaultResamplerQuality).toBe('swr');
    expect(low.lanFlacCompression).toBe(0);

    const balanced = getEffectiveHardwareProfile('balanced');
    expect(balanced.profile).toBe('balanced');
    expect(balanced.analyzerConcurrency).toBe(1);
    expect(balanced.defaultResamplerQuality).toBe('soxr_balanced');
    expect(balanced.lanFlacCompression).toBe(0);

    const high = getEffectiveHardwareProfile('high');
    expect(high.profile).toBe('high');
    expect(high.analyzerConcurrency).toBe(2);
    expect(high.defaultResamplerQuality).toBe('soxr_high');
    expect(high.lanFlacCompression).toBe(2);
  });

  it('detectRecommendedProfile classifies constrained, mid, and high hardware', () => {
    expect(detectRecommendedProfile(2, 4096, 'x64')).toBe('low_power');
    expect(detectRecommendedProfile(4, 4096, 'arm64')).toBe('low_power');
    expect(detectRecommendedProfile(4, 8192, 'x64')).toBe('balanced');
    expect(detectRecommendedProfile(4, 8192, 'arm64')).toBe('balanced');
    expect(detectRecommendedProfile(8, 16384, 'x64')).toBe('high');
  });
});
