import path from 'node:path';
import { buildLavfiFilterChain, DspConfig, TrackAudioMeta } from './dspEngine.js';

export type SignalQuality = 'lossless' | 'enhanced' | 'high_quality' | 'low_quality';

export interface SignalStage {
  kind: 'source' | 'decode' | 'dsp' | 'transport' | 'output';
  title: string;
  subtitle: string;
  quality: SignalQuality;
}

export interface SignalPathReport {
  quality: SignalQuality;
  label: string;
  color: string;
  stages: SignalStage[];
}

export interface ZoneOutputInfo {
  id: string;
  name: string;
  type: 'wasapi' | 'web' | 'cast' | 'dlna' | 'bridge';
  exclusive?: boolean;
  deviceId?: string;
}

export interface LiveAudioTelemetry {
  decodedRate?: number;
  decodedFormat?: string;
  outputRate?: number;
  outputFormat?: string;
  volume?: number;
}

const QUALITY_META: Record<SignalQuality, { label: string; color: string; rank: number }> = {
  lossless: { label: 'Lossless', color: '#9797F6', rank: 4 },
  enhanced: { label: 'Enhanced', color: '#5D9CE0', rank: 3 },
  high_quality: { label: 'High Quality', color: '#57C6B9', rank: 2 },
  low_quality: { label: 'Low Quality', color: '#C9544B', rank: 1 },
};

export function isLosslessCodec(codec?: string): boolean {
  if (!codec) return false;
  const c = codec.toLowerCase();
  return (
    c.includes('flac') ||
    c.includes('alac') ||
    c.includes('wav') ||
    c.includes('pcm') ||
    c.includes('aiff') ||
    c.includes('dsd') ||
    c.includes('dsf') ||
    c.includes('dff') ||
    c.includes('ape') ||
    c.includes('wv')
  );
}

export function formatSampleRate(sr?: number): string {
  if (!sr) return '';
  if (sr >= 2000000) return `DSD${Math.round(sr / 44100)}`;
  const khz = sr / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
}

export function computeSignalPath(
  track: TrackAudioMeta,
  dsp: DspConfig,
  zone: ZoneOutputInfo,
  live?: LiveAudioTelemetry
): SignalPathReport {
  const codec = (track.codec || 'PCM').toUpperCase();
  const isLossless = isLosslessCodec(track.codec);
  const bitrateKbps = track.bitrate ? Math.round(track.bitrate / 1000) : 0;

  let sourceQuality: SignalQuality = 'lossless';
  if (!isLossless) {
    sourceQuality = bitrateKbps > 0 && bitrateKbps < 192 ? 'low_quality' : 'high_quality';
  }

  const srStr = formatSampleRate(track.sample_rate);
  const bdStr = track.bit_depth ? `${track.bit_depth}-bit` : '';
  const chStr = track.channels === 1 ? 'Mono' : track.channels ? `${track.channels}ch` : '2ch';
  const sourceDetail = [codec, srStr, bdStr, chStr, !isLossless && bitrateKbps ? `${bitrateKbps} kbps` : '']
    .filter(Boolean)
    .join(' · ');

  const stages: SignalStage[] = [
    {
      kind: 'source',
      title: 'Source',
      subtitle: sourceDetail || 'Local Audio File',
      quality: sourceQuality,
    },
  ];

  const isDsd = codec.includes('DSD') || codec.includes('DSF') || codec.includes('DFF');
  stages.push({
    kind: 'decode',
    title: isDsd ? 'DSD → PCM Conversion' : 'Audio Decode',
    subtitle: isDsd
      ? `PCM ${formatSampleRate(live?.decodedRate || track.sample_rate)} (mpv/FFmpeg · sin DSD nativo)`
      : `${codec} → ${live?.decodedFormat ? live.decodedFormat.toUpperCase() : '64-bit Float'}`,
    quality: isDsd ? 'high_quality' : sourceQuality,
  });

  const chain = buildLavfiFilterChain(dsp, track);
  let dspApplied = false;

  if (dsp.enabled) {
    if (dsp.volumeLeveling !== 'off') {
      const hasLufs = typeof track.lufs === 'number' && Number.isFinite(track.lufs);
      if (hasLufs) {
        dspApplied = true;
        stages.push({
          kind: 'dsp',
          title: 'Volume Leveling',
          subtitle: `${chain.levelingGainDb >= 0 ? '+' : ''}${chain.levelingGainDb} dB (${dsp.volumeLeveling}, target ${dsp.targetLufs} LUFS)`,
          quality: 'enhanced',
        });
      } else {
        stages.push({
          kind: 'dsp',
          title: 'Volume Leveling',
          subtitle: 'Pending LUFS analysis (bypassed)',
          quality: sourceQuality,
        });
      }
    }

    if (dsp.headroomDb < -0.05) {
      dspApplied = true;
      stages.push({
        kind: 'dsp',
        title: 'Headroom Management',
        subtitle: `${dsp.headroomDb.toFixed(1)} dB attenuation`,
        quality: 'enhanced',
      });
    }

    if (dsp.peqEnabled) {
      const activeBands = dsp.peqBands.filter(
        (b) => b.enabled && (b.type === 'lowpass' || b.type === 'highpass' || Math.abs(b.gain) >= 0.05)
      );
      if (activeBands.length > 0) {
        dspApplied = true;
        stages.push({
          kind: 'dsp',
          title: 'Parametric EQ (MUSE)',
          subtitle: `${activeBands.length} active bands · 64-bit Float`,
          quality: 'enhanced',
        });
      }
    }

    if (dsp.crossfeed !== 'off') {
      dspApplied = true;
      const label =
        dsp.crossfeed === 'cmoy'
          ? 'Chu Moy'
          : dsp.crossfeed === 'jmeier'
          ? 'Jan Meier'
          : 'Bauer Default';
      stages.push({
        kind: 'dsp',
        title: 'Crossfeed',
        subtitle: `bs2b · ${label}`,
        quality: 'enhanced',
      });
    }

    if (dsp.resampling !== 'native' && chain.targetRate !== (track.sample_rate || 44100)) {
      dspApplied = true;
      stages.push({
        kind: 'dsp',
        title: 'Sample Rate Conversion',
        subtitle: `${formatSampleRate(track.sample_rate)} → ${formatSampleRate(chain.targetRate)} (SoXR)`,
        quality: 'enhanced',
      });
    }

    if (dsp.convolutionEnabled && dsp.convolutionIrPath) {
      dspApplied = true;
      stages.push({
        kind: 'dsp',
        title: 'FIR Convolution',
        subtitle: `${path.basename(dsp.convolutionIrPath)} · Dry/Wet ${dsp.convolutionDryWet ?? 100}%`,
        quality: 'enhanced',
      });
    }
  }

  // Real automatic Sample Rate Conversion due to DAC hardware limits
  const expectedRate =
    dsp.enabled && dsp.resampling !== 'native'
      ? chain.targetRate
      : live?.decodedRate || track.sample_rate || 0;
  let dacResampled = false;
  if (zone.type === 'wasapi' && live?.outputRate && expectedRate > 0 && live.outputRate !== expectedRate) {
    dacResampled = true;
    stages.push({
      kind: 'dsp',
      title: 'Sample Rate Conversion (Límite del DAC)',
      subtitle: `${formatSampleRate(expectedRate)} → ${formatSampleRate(live.outputRate)} (resampling automático)`,
      quality: 'high_quality',
    });
  }

  // Software digital volume warning in exclusive mode
  let softwareVolumeApplied = false;
  if (zone.type === 'wasapi' && zone.exclusive && typeof live?.volume === 'number' && live.volume < 100) {
    softwareVolumeApplied = true;
    stages.push({
      kind: 'dsp',
      title: 'Digital Volume (Software)',
      subtitle: `${live.volume}% (subí a 100% para Bit-Perfect puro)`,
      quality: 'enhanced',
    });
  }

  if (zone.type === 'wasapi') {
    const outDetails = [
      live?.outputRate ? formatSampleRate(live.outputRate) : '',
      live?.outputFormat ? live.outputFormat.toUpperCase() : '',
    ]
      .filter(Boolean)
      .join(' · ');

    if (zone.exclusive) {
      const genuinelyBitPerfect =
        isLossless && !isDsd && !dspApplied && !dacResampled && !softwareVolumeApplied;
      const outQuality: SignalQuality = genuinelyBitPerfect
        ? 'lossless'
        : isDsd || dacResampled
        ? 'high_quality'
        : sourceQuality === 'low_quality'
        ? 'low_quality'
        : 'enhanced';

      stages.push({
        kind: 'output',
        title: zone.name,
        subtitle: genuinelyBitPerfect
          ? ['WASAPI Exclusive', outDetails, 'Bit-Perfect'].filter(Boolean).join(' · ')
          : ['WASAPI Exclusive', outDetails].filter(Boolean).join(' · '),
        quality: outQuality,
      });
    } else {
      stages.push({
        kind: 'transport',
        title: 'OS Mixer',
        subtitle: outDetails
          ? `Windows Shared Mode (WASAPI) · ${outDetails}`
          : 'Windows Shared Mode (WASAPI)',
        quality: 'high_quality',
      });
      stages.push({
        kind: 'output',
        title: zone.name,
        subtitle: outDetails ? `System Output · ${outDetails}` : 'System Output',
        quality: 'high_quality',
      });
    }
  } else if (zone.type === 'cast') {
    const downmixed = (track.channels || 2) > 2;
    const rateCapped = (track.sample_rate || 0) > 96000 || isDsd;
    if (downmixed) {
      stages.push({
        kind: 'dsp',
        title: 'Channel Downmix',
        subtitle: `${track.channels}ch → 2ch Stereo (Google Cast)`,
        quality: 'high_quality',
      });
    }
    if (rateCapped) {
      stages.push({
        kind: 'dsp',
        title: 'Sample Rate Conversion (Cast Limit)',
        subtitle: `${formatSampleRate(track.sample_rate)} → 96 kHz (SoXR)`,
        quality: 'high_quality',
      });
    }
    stages.push({
      kind: 'output',
      title: zone.name,
      subtitle: downmixed ? 'Google Cast · HTTP FLAC Stream (2ch Stereo)' : 'Google Cast · HTTP FLAC Stream',
      quality: sourceQuality === 'low_quality' ? 'low_quality' : 'high_quality',
    });
  } else if (zone.type === 'dlna') {
    stages.push({
      kind: 'output',
      title: zone.name,
      subtitle: 'UPnP / DLNA · HTTP Stream',
      quality: dspApplied && isLossless ? 'enhanced' : sourceQuality,
    });
  } else if (zone.type === 'bridge') {
    stages.push({
      kind: 'output',
      title: zone.name,
      subtitle: dspApplied ? 'Sonora Bridge · HTTP FLAC (DSP)' : 'Sonora Bridge · Lossless HTTP FLAC',
      quality: dspApplied && isLossless ? 'enhanced' : sourceQuality,
    });
  } else {
    stages.push({
      kind: 'output',
      title: zone.name,
      subtitle: 'Browser Web Audio (HTTP Stream)',
      quality: sourceQuality === 'low_quality' ? 'low_quality' : 'high_quality',
    });
  }

  // Overall quality is strictly the weakest link across all stages
  let overall: SignalQuality = 'lossless';
  for (const st of stages) {
    if (QUALITY_META[st.quality].rank < QUALITY_META[overall].rank) {
      overall = st.quality;
    }
  }

  const meta = QUALITY_META[overall];
  return {
    quality: overall,
    label: meta.label,
    color: meta.color,
    stages,
  };
}
