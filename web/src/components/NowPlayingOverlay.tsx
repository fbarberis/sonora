import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, ArrowLeft, AlignLeft, User, RefreshCw, Edit3, ScrollText, Play, Pause, SkipBack, SkipForward, Tv } from 'lucide-react';
import { apiGet, apiPut } from '../api';
import { formatTime, ZoneState } from '../types';
import { useSonoraStore } from '../store';
import { useI18n } from '../i18n/useI18n';
import { Artwork, FormatBadge, resolveArtworkUrl } from './Artwork';
import { WaveformScrubber } from './WaveformScrubber';
import { DEFAULT_PALETTE, DominantPalette, extractDominantColor } from '../utils/colorExtract';

interface LrcLine {
  time: number;
  text: string;
}

function parseLrc(lrc: string): LrcLine[] {
  const out: LrcLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const m = raw.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
    if (!m) continue;
    const time = parseInt(m[1], 10) * 60 + parseFloat(m[2]);
    out.push({ time, text: m[3].trim() });
  }
  return out;
}

function parsePeaks(json?: string | null): number[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json);
    if (!Array.isArray(arr)) return [];
    const max = Math.max(0.001, ...arr.map((v) => Math.abs(Number(v) || 0)));
    return arr.map((v) => Math.min(1, Math.max(0, Math.abs(Number(v) || 0) / max)));
  } catch {
    return [];
  }
}

export const NowPlayingOverlay: React.FC<{
  zone: ZoneState;
  onClose: () => void;
}> = ({ zone, onClose }) => {
  const { zoneControl, setDisplayCastOpen, lowPowerMode } = useSonoraStore();
  const { t } = useI18n();
  const track = zone.currentTrack;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const [palette, setPalette] = useState<DominantPalette>(DEFAULT_PALETTE);
  useEffect(() => {
    const url = resolveArtworkUrl(track?.cover_path || null);
    if (!url) {
      setPalette(DEFAULT_PALETTE);
      return;
    }
    extractDominantColor(url).then(setPalette).catch(() => setPalette(DEFAULT_PALETTE));
  }, [track?.cover_path]);

  useEffect(() => {
    const native = (window as any).SonoraNative;
    if (native && typeof native.setStatusBarColor === 'function') {
      native.setStatusBarColor(palette.hex);
      return () => {
        try {
          native.setStatusBarColor('#141416');
        } catch {
          // ignore
        }
      };
    }
  }, [palette.hex]);
  const [panel, setPanel] = useState<'none' | 'lyrics' | 'bio'>('none');
  const [lyrics, setLyrics] = useState<{ synced: string | null; plain: string | null; source?: string | null }>({
    synced: null,
    plain: null,
    source: null,
  });
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [plainAutoScroll, setPlainAutoScroll] = useState(true);
  const [smoothPos, setSmoothPos] = useState(zone.positionSec || 0);
  const [energy, setEnergy] = useState(0);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const anchorPosRef = useRef(zone.positionSec || 0);
  const anchorTsRef = useRef(performance.now());
  const energyRef = useRef(0);

  const peaks = useMemo(() => parsePeaks(track?.waveform_peaks_json), [track?.waveform_peaks_json]);

  useEffect(() => {
    anchorPosRef.current = zone.positionSec || 0;
    anchorTsRef.current = performance.now();
    if (!zone.isPlaying || zone.isPaused) {
      setSmoothPos(zone.positionSec || 0);
    }
  }, [zone.positionSec, zone.isPlaying, zone.isPaused, track?.id]);

  // 60 FPS interpolated clock + waveform energy follower (~15 FPS in low-power mode)
  useEffect(() => {
    let raf = 0;
    let lastUiUpdate = 0;
    const minIntervalMs = lowPowerMode ? 66 : 0;
    const playing = zone.isPlaying && !zone.isPaused;
    const dur = zone.durationSec || track?.duration_sec || 0;

    const tick = (now: number) => {
      if (minIntervalMs > 0 && now - lastUiUpdate < minIntervalMs) {
        raf = requestAnimationFrame(tick);
        return;
      }
      lastUiUpdate = now;

      let pos = anchorPosRef.current;
      if (playing) {
        pos += (now - anchorTsRef.current) / 1000;
        if (dur > 0) pos = Math.min(dur, pos);
      }
      setSmoothPos(pos);

      let targetEnergy = 0;
      if (playing) {
        if (peaks.length >= 2 && dur > 0) {
          const frac = Math.min(0.999, Math.max(0, pos / dur));
          const fIdx = frac * (peaks.length - 1);
          const lo = Math.floor(fIdx);
          const hi = Math.min(peaks.length - 1, lo + 1);
          const t = fIdx - lo;
          targetEnergy = peaks[lo] * (1 - t) + peaks[hi] * t;
        } else {
          targetEnergy = 0.45 + 0.25 * Math.sin(now / 260) + 0.15 * Math.sin(now / 115);
        }
      }
      // Smooth attack / release
      const alpha = targetEnergy > energyRef.current ? 0.28 : 0.1;
      energyRef.current += (targetEnergy - energyRef.current) * alpha;
      setEnergy(energyRef.current);

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [zone.isPlaying, zone.isPaused, zone.durationSec, track?.duration_sec, peaks, lowPowerMode]);

  const fetchLyrics = (refresh = false) => {
    if (!track) return;
    setLoading(true);
    apiGet(`/api/tracks/${track.id}/lyrics${refresh ? '?refresh=1' : ''}`)
      .then((d) => setLyrics({ synced: d.synced || null, plain: d.plain || null, source: d.source || null }))
      .catch(() => setLyrics({ synced: null, plain: null, source: null }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setEditing(false);
    setLyrics({ synced: null, plain: null, source: null });
  }, [track?.id]);

  useEffect(() => {
    if (panel === 'lyrics' && track?.id) {
      fetchLyrics(false);
    }
  }, [panel, track?.id]);

  const syncedLines = useMemo(() => (lyrics.synced ? parseLrc(lyrics.synced) : []), [lyrics.synced]);
  const activeIdx = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < syncedLines.length; i++) {
      if (smoothPos >= syncedLines[i].time) idx = i;
      else break;
    }
    return idx;
  }, [syncedLines, smoothPos]);

  useEffect(() => {
    const container = lyricsScrollRef.current;
    const lineEl = activeLineRef.current;
    if (panel === 'lyrics' && container && lineEl) {
      container.scrollTo({
        top: Math.max(0, lineEl.offsetTop - container.clientHeight / 2 + lineEl.clientHeight / 2),
        behavior: 'smooth',
      });
    }
  }, [activeIdx, panel]);

  // Smooth proportional auto-scroll for plain (non-LRC) lyrics
  useEffect(() => {
    if (panel !== 'lyrics' || syncedLines.length > 0 || !lyrics.plain || !plainAutoScroll) return;
    const el = lyricsScrollRef.current;
    const dur = zone.durationSec || track?.duration_sec || 0;
    if (!el || dur <= 0 || !zone.isPlaying || zone.isPaused) return;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (maxScroll <= 0) return;
    const frac = Math.min(1, Math.max(0, smoothPos / dur));
    el.scrollTop = maxScroll * frac;
  }, [panel, syncedLines.length, lyrics.plain, plainAutoScroll, smoothPos, zone.durationSec, track?.duration_sec, zone.isPlaying, zone.isPaused]);

  const eqBars = useMemo(() => {
    const dur = zone.durationSec || track?.duration_sec || 1;
    const centerFrac = Math.min(0.999, Math.max(0, smoothPos / dur));
    const playing = zone.isPlaying && !zone.isPaused;
    return Array.from({ length: 12 }, (_, i) => {
      if (!playing) return 0.1;
      const offset = (i - 5.5) * 0.008;
      if (peaks.length >= 2) {
        const idx = Math.min(peaks.length - 1, Math.max(0, Math.round((centerFrac + offset) * (peaks.length - 1))));
        const wave = 0.85 + 0.15 * Math.sin(smoothPos * 9 + i * 0.9);
        return Math.min(1, Math.max(0.14, peaks[idx] * wave * 1.1));
      }
      return Math.min(1, Math.max(0.14, 0.25 + energy * 0.65 * (0.55 + 0.45 * Math.abs(Math.sin(smoothPos * 4.5 + i * 0.65)))));
    });
  }, [smoothPos, zone.durationSec, track?.duration_sec, zone.isPlaying, zone.isPaused, peaks, energy]);

  if (!track) return null;

  const dur = zone.durationSec || track.duration_sec || 0;
  let lineProgress = 0;
  if (activeIdx >= 0 && syncedLines[activeIdx]) {
    const startT = syncedLines[activeIdx].time;
    const endT = syncedLines[activeIdx + 1]?.time ?? (dur > startT ? dur : startT + 4);
    const span = Math.max(0.4, endT - startT);
    lineProgress = Math.min(1, Math.max(0, (smoothPos - startT) / span));
  }

  const saveEdit = async () => {
    const looksSynced = /\[\d{1,2}:\d{2}(?:\.\d+)?\]/.test(draft);
    const res = await apiPut(`/api/tracks/${track.id}/lyrics`, {
      synced: looksSynced ? draft : null,
      plain: looksSynced ? null : draft,
      source: 'manual',
    });
    setLyrics({ synced: res.synced || null, plain: res.plain || null, source: 'manual' });
    setEditing(false);
  };

  const eqBarsNode = (
    <div className="flex items-end gap-1 h-6 mb-3" aria-hidden="true">
      {eqBars.map((h, i) => (
        <div
          key={i}
          className="w-1.5 rounded-full bg-accent transition-[height,opacity] duration-75"
          style={{
            height: `${Math.round(4 + h * 20)}px`,
            opacity: zone.isPlaying && !zone.isPaused ? 0.5 + h * 0.5 : 0.2,
          }}
        />
      ))}
    </div>
  );

  const mobileControlsNode = (
    <div className="lg:hidden w-full max-w-sm mt-5 space-y-2.5">
      <WaveformScrubber
        peaksJson={track.waveform_peaks_json}
        positionSec={smoothPos}
        durationSec={dur}
        onSeek={(sec) => zoneControl('seek', { positionSec: sec })}
      />
      <div className="flex items-center justify-between text-[11px] font-mono text-secondary px-0.5">
        <span>{formatTime(smoothPos)}</span>
        <span>{formatTime(dur)}</span>
      </div>
      <div className="flex items-center justify-center gap-6 pt-1">
        <button
          onClick={() => zoneControl('prev')}
          aria-label={t('transport.previous', 'Anterior')}
          className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full bg-card/70 text-primary active:scale-95 transition"
        >
          <SkipBack className="w-5 h-5" />
        </button>
        <button
          onClick={() => zoneControl('toggle')}
          aria-label={zone.isPlaying && !zone.isPaused ? t('transport.pause', 'Pausar') : t('transport.play', 'Reproducir')}
          className="w-14 h-14 rounded-full bg-accent text-white flex items-center justify-center shadow-xl active:scale-95 transition"
        >
          {zone.isPlaying && !zone.isPaused ? <Pause className="w-6 h-6 fill-current" /> : <Play className="w-6 h-6 fill-current ml-0.5" />}
        </button>
        <button
          onClick={() => zoneControl('next')}
          aria-label={t('transport.next', 'Siguiente')}
          className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full bg-card/70 text-primary active:scale-95 transition"
        >
          <SkipForward className="w-5 h-5" />
        </button>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
      className="fixed inset-0 z-50 flex flex-col overflow-hidden pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-20 text-white"
      style={{ backgroundColor: '#141416', backgroundImage: palette.darkGradient }}
    >
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {zone.isPlaying && !zone.isPaused ? 'Reproduciendo' : 'Pausado'}: {track.title} — {track.artist_name}
      </div>
      {track.cover_path && (
        <div
          className="absolute inset-0 bg-cover bg-center blur-3xl pointer-events-none transition-transform duration-150"
          style={{
            backgroundImage: `url(${track.cover_path})`,
            opacity: 0.14 + energy * 0.16,
            transform: `scale(${1.1 + energy * 0.06})`,
          }}
        />
      )}

      <div className="relative z-20 flex items-center justify-between gap-2 px-4 sm:px-8 py-3 sm:py-4 pt-[max(0.75rem,env(safe-area-inset-top))] shrink-0 bg-black/25 backdrop-blur-md border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onClose}
            aria-label={t('common.back', 'Volver')}
            className="flex items-center gap-1.5 px-3 min-h-[38px] rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition shrink-0"
            title={t('common.back', 'Volver')}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('common.back', 'Volver')}</span>
          </button>
          <div className="hidden md:block text-xs uppercase tracking-[0.2em] text-white/75 font-semibold truncate">Now Playing</div>
          {(track.is_dsd === 1 || track.is_hires === 1 || track.is_lossless === 1) && (
            <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-white/15 backdrop-blur border border-white/20 text-white shrink-0">
              {track.is_dsd === 1 ? 'DSD' : track.is_hires === 1 ? 'Hi-Res' : 'Lossless'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={() => setDisplayCastOpen(true)}
            aria-label={t('display.title', 'Enviar a Pantalla / TV')}
            title={t('display.title', 'Enviar a Pantalla / TV')}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white/90 transition"
          >
            <Tv className="w-4 h-4" />
          </button>
          <button
            onClick={() => setPanel((p) => (p === 'lyrics' ? 'none' : 'lyrics'))}
            aria-pressed={panel === 'lyrics'}
            aria-label={t('nowPlaying.lyrics', 'Letras')}
            title={t('nowPlaying.lyrics', 'Letras')}
            className={`flex items-center gap-1.5 px-3 min-h-[38px] rounded-full text-xs font-medium transition ${
              panel === 'lyrics' ? 'bg-accent text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
            }`}
          >
            <AlignLeft className="w-3.5 h-3.5" /> <span className="hidden sm:inline">{t('nowPlaying.lyrics', 'Letras')}</span>
          </button>
          <button
            onClick={() => setPanel((p) => (p === 'bio' ? 'none' : 'bio'))}
            aria-pressed={panel === 'bio'}
            aria-label={t('nowPlaying.album', 'Álbum')}
            title={t('nowPlaying.album', 'Álbum')}
            className={`flex items-center gap-1.5 px-3 min-h-[38px] rounded-full text-xs font-medium transition ${
              panel === 'bio' ? 'bg-accent text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
            }`}
          >
            <User className="w-3.5 h-3.5" /> <span className="hidden sm:inline">{t('nowPlaying.album', 'Álbum')}</span>
          </button>
          <button
            onClick={onClose}
            aria-label={t('common.close', 'Cerrar')}
            title={t('common.close', 'Cerrar')}
            className="ml-1 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-white/20 hover:bg-white/30 text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {panel === 'none' ? (
        <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center overflow-y-auto px-5 sm:px-8 py-4 max-w-2xl mx-auto w-full text-center">
          <div
            className="w-56 h-56 sm:w-72 sm:h-72 lg:w-96 lg:h-96 rounded-2xl overflow-hidden mb-4 sm:mb-6 transition-transform duration-150 shrink-0"
            style={{
              transform: `scale(${1 + energy * 0.018})`,
              boxShadow: `0 25px 60px -15px rgba(107, 110, 217, ${(0.18 + energy * 0.42).toFixed(2)})`,
            }}
          >
            <Artwork src={track.cover_path} alt={track.title} rounded="rounded-2xl" />
          </div>

          {eqBarsNode}

          <h1 className="font-editorial text-2xl sm:text-4xl lg:text-5xl font-semibold leading-tight break-words max-w-full">
            {track.title}
          </h1>
          <div className="text-sm sm:text-lg text-secondary mt-1 truncate max-w-full">{track.artist_name}</div>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
            <span className="text-xs sm:text-sm text-secondary truncate max-w-[240px]">{track.album_title}</span>
            <FormatBadge label={track.format_summary} isDsd={track.is_dsd} isHires={track.is_hires} />
          </div>

          {mobileControlsNode}
        </div>
      ) : (
        <div className="relative z-10 flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-2 lg:gap-10 px-4 sm:px-8 py-3 lg:py-6 overflow-hidden max-w-6xl mx-auto w-full min-w-0">
          {/* Desktop artwork & info (hidden on mobile so it never overlaps lyrics) */}
          <div className="hidden lg:flex flex-col items-start justify-center text-left min-w-0 w-full">
            <div
              className="w-96 h-96 rounded-2xl overflow-hidden mb-5 transition-transform duration-150 shrink-0"
              style={{
                transform: `scale(${1 + energy * 0.018})`,
                boxShadow: `0 25px 60px -15px rgba(107, 110, 217, ${(0.18 + energy * 0.42).toFixed(2)})`,
              }}
            >
              <Artwork src={track.cover_path} alt={track.title} rounded="rounded-2xl" />
            </div>

            {eqBarsNode}

            <h1 className="font-editorial text-5xl font-semibold leading-tight break-words max-w-full">
              {track.title}
            </h1>
            <div className="text-lg text-secondary mt-1 truncate max-w-full">{track.artist_name}</div>
            <div className="flex flex-wrap items-center justify-start gap-2 mt-2">
              <span className="text-sm text-secondary truncate max-w-[260px]">{track.album_title}</span>
              <FormatBadge label={track.format_summary} isDsd={track.is_dsd} isHires={track.is_hires} />
            </div>
          </div>

          {/* Active panel column */}
          <div className="flex-1 min-h-0 flex flex-col w-full min-w-0 overflow-hidden">
            {/* Mobile compact mini-player strip */}
            <div className="lg:hidden flex items-center gap-3 pb-3 mb-2 border-b border-white/10 shrink-0">
              <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0">
                <Artwork src={track.cover_path} alt={track.title} rounded="rounded-lg" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">{track.title}</div>
                <div className="text-xs text-secondary truncate">{track.artist_name}</div>
              </div>
              <button
                onClick={() => zoneControl('toggle')}
                aria-label={zone.isPlaying && !zone.isPaused ? t('transport.pause', 'Pausar') : t('transport.play', 'Reproducir')}
                className="w-[38px] h-[38px] shrink-0 rounded-full bg-accent text-white flex items-center justify-center active:scale-95 transition"
              >
                {zone.isPlaying && !zone.isPaused ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>
            </div>

            {panel === 'lyrics' && (
              <div className="flex items-center justify-between gap-2 pb-2 shrink-0">
                <span className="text-xs uppercase tracking-wider text-white/70 font-semibold">
                  {t('nowPlaying.lyrics', 'Letras')}
                </span>
                <div className="flex items-center gap-1.5">
                  {syncedLines.length === 0 && lyrics.plain && (
                    <button
                      onClick={() => setPlainAutoScroll((v) => !v)}
                      aria-pressed={plainAutoScroll}
                      aria-label="Auto-scroll"
                      title="Auto-scroll"
                      className={`flex items-center gap-1 px-2.5 min-h-[34px] rounded-full text-[11px] font-medium transition ${
                        plainAutoScroll ? 'bg-accent text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      <ScrollText className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Auto-scroll</span>
                    </button>
                  )}
                  <button
                    onClick={() => fetchLyrics(true)}
                    aria-label={t('nowPlaying.refreshLyrics', 'Re-buscar letra en LRCLIB')}
                    title={t('nowPlaying.refreshLyrics', 'Re-buscar letra en LRCLIB')}
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white/90 transition"
                  >
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    onClick={() => {
                      setDraft(lyrics.synced || lyrics.plain || '');
                      setEditing(!editing);
                    }}
                    aria-label={t('nowPlaying.editLyrics', 'Editar letra')}
                    title={t('nowPlaying.editLyrics', 'Editar letra')}
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white/90 transition"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div ref={lyricsScrollRef} className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-2 sm:pr-4">
              {panel === 'lyrics' ? (
                editing ? (
                  <div className="bg-panel/90 border border-border rounded-2xl p-5 space-y-3">
                    <div className="text-xs font-semibold text-secondary">
                      {t('nowPlaying.pasteLyricsHint', 'Pegá letra plana o sincronizada (.lrc con [mm:ss.xx])')}
                    </div>
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={14}
                      className="w-full bg-canvas border border-border rounded-lg p-3 text-xs font-mono text-primary"
                    />
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setEditing(false)} className="px-3 py-1.5 text-xs text-secondary">
                        {t('common.cancel', 'Cancelar')}
                      </button>
                      <button onClick={saveEdit} className="px-4 py-1.5 rounded-full bg-accent text-white text-xs font-semibold">
                        {t('common.save', 'Guardar')}
                      </button>
                    </div>
                  </div>
                ) : loading ? (
                  <div className="min-h-full flex items-center text-secondary text-sm">
                    {t('nowPlaying.searchingLyrics', 'Buscando letras (local / embebida / LRCLIB)...')}
                  </div>
                ) : syncedLines.length > 0 ? (
                  <div className="space-y-4 pt-4 pb-32">
                    {syncedLines.map((line, i) => {
                      const isActive = i === activeIdx;
                      const isPast = i < activeIdx;
                      const pct = Math.round(lineProgress * 100);
                      return (
                        <button
                          key={i}
                          ref={isActive ? activeLineRef : undefined}
                          onClick={() => zoneControl('seek', { positionSec: line.time })}
                          title={t('nowPlaying.clickToSeek', 'Clic para saltar a esta frase')}
                          style={
                            isActive
                              ? {
                                  transform: `scale(${(1.01 + energy * 0.025).toFixed(3)})`,
                                  transformOrigin: 'left center',
                                  backgroundImage: `linear-gradient(90deg, #FFFFFF 0%, #FFFFFF ${pct}%, rgba(255,255,255,0.42) ${Math.min(100, pct + 8)}%, rgba(255,255,255,0.42) 100%)`,
                                  WebkitBackgroundClip: 'text',
                                  backgroundClip: 'text',
                                  color: 'transparent',
                                  filter: `drop-shadow(0 0 ${(6 + energy * 18).toFixed(1)}px rgba(107, 110, 217, ${(0.25 + energy * 0.55).toFixed(2)}))`,
                                }
                              : undefined
                          }
                          className={`block text-left w-full font-editorial text-2xl md:text-3xl leading-snug transition-all duration-200 ${
                            isActive
                              ? 'font-semibold'
                              : isPast
                              ? 'text-secondary/35 hover:text-primary/80'
                              : 'text-secondary/75 blur-[0.6px] hover:blur-0 hover:text-primary'
                          }`}
                        >
                          <span>{line.text || '♪'}</span>
                          {isActive && (
                            <span className="block h-[2px] w-full max-w-md bg-white/10 rounded-full mt-1.5 overflow-hidden">
                              <span
                                className="block h-full bg-accent rounded-full transition-[width] duration-75"
                                style={{ width: `${pct}%` }}
                              />
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {lyrics.source && (
                      <div className="pt-6 text-[10px] uppercase tracking-wider text-secondary/60">
                        {t('nowPlaying.source', 'Fuente')}: {lyrics.source} · {t('nowPlaying.clickLineToSeek', 'Clic en una línea para saltar')}
                      </div>
                    )}
                  </div>
                ) : lyrics.plain ? (
                  <div className="pt-4 pb-32 space-y-3">
                    <pre className="whitespace-pre-wrap font-sans text-sm leading-7 text-secondary">{lyrics.plain}</pre>
                    {lyrics.source && (
                      <div className="text-[10px] uppercase tracking-wider text-secondary/60">
                        {t('nowPlaying.source', 'Fuente')}: {lyrics.source}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="min-h-full flex flex-col justify-center items-start text-secondary text-sm space-y-3">
                    <div>{t('nowPlaying.noLyricsFound', 'No se encontraron letras para este tema.')}</div>
                    <button
                      onClick={() => fetchLyrics(true)}
                      className="px-4 py-2 rounded-full bg-card border border-border hover:border-accent text-xs text-primary"
                    >
                      {t('nowPlaying.retryLrclib', 'Reintentar búsqueda en LRCLIB')}
                    </button>
                  </div>
                )
              ) : (
                <div className="min-h-full flex items-center py-4">
                  <div className="bg-panel/80 border border-border/50 rounded-2xl p-6 space-y-3 w-full">
                    <div className="text-xs uppercase tracking-wider text-secondary font-semibold">
                      {t('nowPlaying.technicalDetails', 'Detalles técnicos')}
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <span className="text-secondary text-xs block">Codec</span>
                        <span className="font-medium">{track.codec || 'PCM'}</span>
                      </div>
                      <div>
                        <span className="text-secondary text-xs block">Sample Rate</span>
                        <span className="font-medium">{track.sample_rate ? `${track.sample_rate} Hz` : '-'}</span>
                      </div>
                      <div>
                        <span className="text-secondary text-xs block">{t('nowPlaying.bitDepth', 'Profundidad')}</span>
                        <span className="font-medium">{track.bit_depth ? `${track.bit_depth}-bit` : '-'}</span>
                      </div>
                      <div>
                        <span className="text-secondary text-xs block">Loudness (LUFS)</span>
                        <span className="font-medium">
                          {typeof track.lufs === 'number' ? `${track.lufs} LUFS` : t('nowPlaying.pending', 'Pendiente')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
