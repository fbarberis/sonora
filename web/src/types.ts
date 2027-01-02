export type ThemeMode = 'dark' | 'light';

export type ViewRoute =
  | { view: 'home' }
  | { view: 'queue' }
  | { view: 'streaming' }
  | { view: 'albums' }
  | { view: 'folders' }
  | { view: 'album'; id: number }
  | { view: 'artists' }
  | { view: 'artist'; id: number }
  | { view: 'classical'; composer?: string }
  | { view: 'credit'; name: string }
  | { view: 'explore' }
  | { view: 'label'; name: string }
  | { view: 'tracks' }
  | { view: 'genres' }
  | { view: 'playlists' }
  | { view: 'downloads' }
  | { view: 'history' }
  | { view: 'guide' }
  | { view: 'roadmap' }
  | { view: 'settings' };

export interface PeqBand {
  id: string;
  enabled: boolean;
  type: 'peaking' | 'lowshelf' | 'highshelf' | 'lowpass' | 'highpass';
  freq: number;
  gain: number;
  q: number;
}

export interface DspConfig {
  enabled: boolean;
  headroomDb: number;
  volumeLeveling: 'off' | 'track' | 'album';
  targetLufs: number;
  peqEnabled: boolean;
  peqPresetId?: string;
  peqBands: PeqBand[];
  crossfeed: 'off' | 'default' | 'cmoy' | 'jmeier';
  resampling: 'native' | 'max_pcm' | 'power_of_2';
  targetSampleRate: number;
  resamplerQuality?: 'auto' | 'soxr_high' | 'soxr_balanced' | 'swr';
  convolutionEnabled?: boolean;
  convolutionIrPath?: string | null;
  convolutionDryWet?: number;
}

export interface SignalStage {
  kind: 'source' | 'decode' | 'dsp' | 'transport' | 'output';
  title: string;
  subtitle: string;
  quality: 'lossless' | 'enhanced' | 'high_quality' | 'low_quality';
}

export interface SignalPathReport {
  quality: 'lossless' | 'enhanced' | 'high_quality' | 'low_quality';
  label: string;
  color: string;
  stages: SignalStage[];
}

export interface Track {
  id: number;
  album_id: number;
  artist_id: number;
  title: string;
  artist_name?: string;
  album_title?: string;
  album_artist?: string;
  cover_path?: string | null;
  disc_number: number;
  track_number: number;
  duration_sec: number;
  codec?: string;
  sample_rate?: number;
  bit_depth?: number;
  channels?: number;
  bitrate?: number;
  is_lossless: number;
  is_hires: number;
  is_dsd: number;
  lufs?: number | null;
  peak_db?: number | null;
  waveform_peaks_json?: string | null;
  play_count: number;
  is_favorite: number;
  format_summary?: string;
  year?: number;
  source?: string;
}

export interface Album {
  id: number;
  title: string;
  artist_id?: number;
  album_artist?: string;
  year?: number | null;
  label?: string | null;
  catalog_number?: string | null;
  country?: string | null;
  recording_studio?: string | null;
  moods_json?: string;
  cover_path?: string | null;
  review_es?: string | null;
  review_en?: string | null;
  review_i18n_json?: string | null;
  review_source?: string | null;
  format_summary?: string | null;
  primary_codec?: string | null;
  max_sample_rate?: number;
  max_bit_depth?: number;
  dynamic_range?: number | null;
  last_played_at?: string | null;
  is_lossless: number;
  is_hires: number;
  is_dsd: number;
  track_count: number;
  total_duration_sec: number;
  play_count: number;
  is_favorite: number;
  genres?: string | null;
  artist_bio_es?: string | null;
  artist_image_path?: string | null;
  source?: string;
}

export interface Artist {
  id: number;
  name: string;
  source?: string;
  bio_es?: string | null;
  bio_en?: string | null;
  bio_i18n_json?: string | null;
  bio_source?: string | null;
  image_path?: string | null;
  country?: string | null;
  album_count?: number;
}

export interface ZoneState {
  id: string;
  name: string;
  type: 'wasapi' | 'web' | 'cast' | 'dlna' | 'bridge';
  exclusive: boolean;
  audioBufferSec?: number;
  audioFormat?: 'auto' | 's32' | 'float';
  volume: number;
  isPlaying: boolean;
  isPaused: boolean;
  positionSec: number;
  durationSec: number;
  currentTrack: Track | null;
  queue: Track[];
  queueIndex: number;
  radioEnabled: boolean;
  repeatMode: 'off' | 'all' | 'one';
  shuffle: boolean;
  dsp: DspConfig;
  signalPath: SignalPathReport | null;
  groupId?: string | null;
  groupLeaderId?: string | null;
  groupMemberIds?: string[];
  syncDelayMs?: number;
}

export interface FocusFilters {
  format?: string;
  hires?: boolean;
  dsd?: boolean;
  lossless?: boolean;
  favorite?: boolean;
  unplayed?: boolean;
  decade?: string;
  genre?: string;
  label?: string;
  mood?: string;
  sort?: string;
}

export function formatTime(sec?: number): string {
  if (!sec || !isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}
