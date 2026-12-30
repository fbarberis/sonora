import { PeqBand } from './autoeqPresets.js';
import { getEffectiveHardwareProfile } from '../system/hardwareProfile.js';

export type CrossfeedMode = 'off' | 'default' | 'cmoy' | 'jmeier';
export type VolumeLevelingMode = 'off' | 'track' | 'album';
export type ResamplingMode = 'native' | 'max_pcm' | 'power_of_2';
export type ResamplerQuality = 'auto' | 'soxr_high' | 'soxr_balanced' | 'swr';

export interface DspConfig {
  enabled: boolean;
  headroomDb: number; // negative or 0, e.g. -3.0
  volumeLeveling: VolumeLevelingMode;
  targetLufs: number; // e.g. -14 or -18
  peqEnabled: boolean;
  peqPresetId?: string;
  peqBands: PeqBand[];
  crossfeed: CrossfeedMode;
  resampling: ResamplingMode;
  targetSampleRate: number; // 44100, 48000, 88200, 96000, 176400, 192000, 384000
  resamplerQuality?: ResamplerQuality;
  convolutionEnabled?: boolean;
  convolutionIrPath?: string | null;
  convolutionDryWet?: number; // 0..100
}

export const DEFAULT_DSP_CONFIG: DspConfig = {
  enabled: false,
  headroomDb: -3,
  volumeLeveling: 'off',
  targetLufs: -18,
  peqEnabled: false,
  peqPresetId: 'flat',
  peqBands: [
    { id: 'band-1', enabled: true, type: 'lowshelf', freq: 105, gain: 0, q: 0.71 },
    { id: 'band-2', enabled: true, type: 'peaking', freq: 250, gain: 0, q: 1.0 },
    { id: 'band-3', enabled: true, type: 'peaking', freq: 1000, gain: 0, q: 1.0 },
    { id: 'band-4', enabled: true, type: 'peaking', freq: 3500, gain: 0, q: 1.2 },
    { id: 'band-5', enabled: true, type: 'highshelf', freq: 8000, gain: 0, q: 0.71 },
  ],
  crossfeed: 'off',
  resampling: 'native',
  targetSampleRate: 96000,
  resamplerQuality: 'auto',
  convolutionEnabled: false,
  convolutionIrPath: null,
  convolutionDryWet: 100,
};

export function escapeLavfiPath(filePath: string): string {
  return String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

export function buildResampleFilter(targetRate: number, quality: ResamplerQuality = 'auto'): string {
  const resolved =
    quality === 'auto' ? getEffectiveHardwareProfile().defaultResamplerQuality : quality;
  if (resolved === 'swr') {
    return `aresample=${targetRate}:resampler=swr`;
  }
  if (resolved === 'soxr_balanced') {
    return `aresample=${targetRate}:resampler=soxr:precision=20`;
  }
  return `aresample=${targetRate}:resampler=soxr:precision=28`;
}

export interface TrackAudioMeta {
  codec?: string;
  sample_rate?: number;
  bit_depth?: number;
  channels?: number;
  bitrate?: number;
  lufs?: number | null;
  peak_db?: number | null;
  file_path?: string;
}

export interface ComputedFilterChain {
  filters: string[];
  lavfiArg: string;
  activeGainDb: number;
  levelingGainDb: number;
  targetRate: number;
  hasActiveProcessing: boolean;
}

export function resolveTargetSampleRate(dsp: DspConfig, sourceRate: number): number {
  const sr = sourceRate > 0 ? sourceRate : 44100;
  if (!dsp.enabled || dsp.resampling === 'native') return sr;
  if (dsp.resampling === 'max_pcm') {
    return dsp.targetSampleRate || 192000;
  }
  // power_of_2: multiply 44.1k family to 176.4k/88.2k, 48k family to 192k/96k
  const is441Family = sr % 44100 === 0 || sr === 2822400 || sr === 5644800;
  const maxRate = dsp.targetSampleRate || 192000;
  const base = is441Family ? 44100 : 48000;
  let rate = base;
  while (rate * 2 <= maxRate) {
    rate *= 2;
  }
  return rate;
}

export function buildLavfiFilterChain(dsp: DspConfig, track: TrackAudioMeta = {}): ComputedFilterChain {
  if (!dsp.enabled) {
    return {
      filters: [],
      lavfiArg: '',
      activeGainDb: 0,
      levelingGainDb: 0,
      targetRate: track.sample_rate || 44100,
      hasActiveProcessing: false,
    };
  }

  const filters: string[] = [];
  let levelingGainDb = 0;

  // 1. Volume Leveling (LUFS / ReplayGain)
  if (dsp.volumeLeveling !== 'off' && typeof track.lufs === 'number' && isFinite(track.lufs)) {
    const rawDelta = dsp.targetLufs - track.lufs;
    // Clamp safely between -12 and +12 dB and prevent clipping using true peak if available
    const maxSafeGain =
      typeof track.peak_db === 'number' && isFinite(track.peak_db) ? -track.peak_db - 0.5 : 12;
    levelingGainDb = Math.max(-12, Math.min(12, Math.min(rawDelta, maxSafeGain)));
  }

  // 2. Headroom Management
  const headroomDb = Math.min(0, Math.max(-12, dsp.headroomDb || 0));
  const activeGainDb = Number((levelingGainDb + headroomDb).toFixed(2));
  if (Math.abs(activeGainDb) > 0.05) {
    filters.push(`volume=${activeGainDb.toFixed(2)}dB`);
  }

  // 3. Parametric EQ (64-bit float internal in libavfilter)
  if (dsp.peqEnabled && Array.isArray(dsp.peqBands)) {
    for (const band of dsp.peqBands) {
      if (!band.enabled) continue;
      const freq = Math.round(Math.max(20, Math.min(20000, band.freq)));
      const gain = Number(Math.max(-18, Math.min(18, band.gain)).toFixed(2));
      const q = Number(Math.max(0.1, Math.min(18, band.q)).toFixed(2));

      if (band.type === 'peaking') {
        if (Math.abs(gain) < 0.05) continue;
        filters.push(`equalizer=f=${freq}:t=q:w=${q}:g=${gain}`);
      } else if (band.type === 'lowshelf') {
        if (Math.abs(gain) < 0.05) continue;
        filters.push(`lowshelf=f=${freq}:t=q:w=${q}:g=${gain}`);
      } else if (band.type === 'highshelf') {
        if (Math.abs(gain) < 0.05) continue;
        filters.push(`highshelf=f=${freq}:t=q:w=${q}:g=${gain}`);
      } else if (band.type === 'lowpass') {
        filters.push(`lowpass=f=${freq}:t=q:w=${q}`);
      } else if (band.type === 'highpass') {
        filters.push(`highpass=f=${freq}:t=q:w=${q}`);
      }
    }
  }

  // 4. Crossfeed (Bauer stereophonic-to-binaural for headphones)
  if (dsp.crossfeed !== 'off') {
    filters.push(`bs2b=profile=${dsp.crossfeed}`);
  }

  // 5. Sample Rate Conversion (adaptive SoXR / SWResample)
  const sourceRate = track.sample_rate || 44100;
  const targetRate = resolveTargetSampleRate(dsp, sourceRate);
  if (dsp.resampling !== 'native' && targetRate !== sourceRate) {
    filters.push(buildResampleFilter(targetRate, dsp.resamplerQuality ?? 'auto'));
  }

  // 6. Optional FIR Convolution (REW .wav room correction via libavfilter afir)
  const hasConvolution = Boolean(dsp.convolutionEnabled && dsp.convolutionIrPath);
  let lavfiArg = filters.length > 0 ? `lavfi=[${filters.join(',')}]` : '';
  if (hasConvolution) {
    const escaped = escapeLavfiPath(dsp.convolutionIrPath!);
    const wet = Math.max(0, Math.min(1, (dsp.convolutionDryWet ?? 100) / 100));
    const dry = Number((1 - wet).toFixed(2));
    const wetFixed = Number(wet.toFixed(2));
    const preChain = filters.length > 0 ? `[in]${filters.join(',')}[sig];` : '';
    const sigLabel = filters.length > 0 ? '[sig]' : '[in]';
    lavfiArg = `lavfi=[${preChain}amovie='${escaped}'[ir];${sigLabel}[ir]afir=dry=${dry}:wet=${wetFixed}[out]]`;
  }

  return {
    filters,
    lavfiArg,
    activeGainDb,
    levelingGainDb: Number(levelingGainDb.toFixed(2)),
    targetRate,
    hasActiveProcessing: filters.length > 0 || hasConvolution,
  };
}

/**
 * Computes magnitude frequency response (dB) using Robert Bristow-Johnson Audio EQ Cookbook biquads.
 */
export function computeFrequencyResponse(
  bands: PeqBand[],
  sampleRate = 48000,
  points = 128
): Array<{ freq: number; db: number }> {
  const fMin = 20;
  const fMax = 20000;
  const result: Array<{ freq: number; db: number }> = [];

  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const f = fMin * Math.pow(fMax / fMin, t);
    const omega = (2 * Math.PI * f) / sampleRate;
    const cosW = Math.cos(omega);
    const sinW = Math.sin(omega);
    let totalDb = 0;

    for (const band of bands) {
      if (!band.enabled) continue;
      if (band.freq >= sampleRate / 2) continue;
      const coeffs = biquadCoeffs(band, sampleRate);
      if (!coeffs) continue;

      const { b0, b1, b2, a0, a1, a2 } = coeffs;
      const nb0 = b0 / a0;
      const nb1 = b1 / a0;
      const nb2 = b2 / a0;
      const na1 = a1 / a0;
      const na2 = a2 / a0;

      // H(e^jw) = (nb0 + nb1 z^-1 + nb2 z^-2) / (1 + na1 z^-1 + na2 z^-2)
      const cos2W = cosW * cosW - sinW * sinW;
      const sin2W = 2 * sinW * cosW;

      const numRe = nb0 + nb1 * cosW + nb2 * cos2W;
      const numIm = -nb1 * sinW - nb2 * sin2W;
      const denRe = 1 + na1 * cosW + na2 * cos2W;
      const denIm = -na1 * sinW - na2 * sin2W;

      const magSq = (numRe * numRe + numIm * numIm) / Math.max(1e-18, denRe * denRe + denIm * denIm);
      totalDb += 10 * Math.log10(Math.max(1e-12, magSq));
    }

    result.push({ freq: Math.round(f), db: Number(totalDb.toFixed(2)) });
  }

  return result;
}

function biquadCoeffs(band: PeqBand, fs: number) {
  const A = Math.pow(10, band.gain / 40);
  const w0 = (2 * Math.PI * band.freq) / fs;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const Q = Math.max(0.1, band.q);
  const alpha = sinW0 / (2 * Q);

  switch (band.type) {
    case 'peaking':
      if (Math.abs(band.gain) < 0.01) return null;
      return {
        b0: 1 + alpha * A,
        b1: -2 * cosW0,
        b2: 1 - alpha * A,
        a0: 1 + alpha / A,
        a1: -2 * cosW0,
        a2: 1 - alpha / A,
      };
    case 'lowshelf': {
      if (Math.abs(band.gain) < 0.01) return null;
      const sqrtA = Math.sqrt(A);
      const twoSqrtAAlpha = 2 * sqrtA * alpha;
      return {
        b0: A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha),
        b1: 2 * A * (A - 1 - (A + 1) * cosW0),
        b2: A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha),
        a0: A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha,
        a1: -2 * (A - 1 + (A + 1) * cosW0),
        a2: A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha,
      };
    }
    case 'highshelf': {
      if (Math.abs(band.gain) < 0.01) return null;
      const sqrtA = Math.sqrt(A);
      const twoSqrtAAlpha = 2 * sqrtA * alpha;
      return {
        b0: A * (A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha),
        b1: -2 * A * (A - 1 + (A + 1) * cosW0),
        b2: A * (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha),
        a0: A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha,
        a1: 2 * (A - 1 - (A + 1) * cosW0),
        a2: A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha,
      };
    }
    case 'lowpass':
      return {
        b0: (1 - cosW0) / 2,
        b1: 1 - cosW0,
        b2: (1 - cosW0) / 2,
        a0: 1 + alpha,
        a1: -2 * cosW0,
        a2: 1 - alpha,
      };
    case 'highpass':
      return {
        b0: (1 + cosW0) / 2,
        b1: -(1 + cosW0),
        b2: (1 + cosW0) / 2,
        a0: 1 + alpha,
        a1: -2 * cosW0,
        a2: 1 - alpha,
      };
  }
}
