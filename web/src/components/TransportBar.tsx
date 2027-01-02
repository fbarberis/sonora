import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ListMusic,
  SlidersHorizontal,
  MonitorSpeaker,
  Sparkles,
  Volume2,
  Maximize2,
  Radio,
  AlignLeft,
  Info,
  Tv,
  Moon,
} from 'lucide-react';
import { apiPost } from '../api';
import { useSonoraStore } from '../store';
import { formatTime } from '../types';
import { Artwork } from './Artwork';
import { WaveformScrubber } from './WaveformScrubber';
import { SignalPathPopover } from './SignalPathPopover';
import { ZonePickerPopover } from './ZonePickerPopover';
import { MuseDspModal } from './MuseDspModal';
import { QueueDrawer } from './QueueDrawer';
import { NowPlayingOverlay } from './NowPlayingOverlay';
import { useI18n } from '../i18n/useI18n';

export const TransportBar: React.FC = () => {
  const { t } = useI18n();
  const {
    zones,
    activeZoneId,
    setActiveZoneId,
    setZones,
    zoneControl,
    dspOpen,
    setDspOpen,
    queueOpen,
    setQueueOpen,
    nowPlayingOpen,
    setNowPlayingOpen,
    setDisplayCastOpen,
    setTrackDetailId,
    mobileQuality,
    navigate,
  } = useSonoraStore();

  const [signalOpen, setSignalOpen] = useState(false);
  const [zonesOpen, setZonesOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [dacStatus, setDacStatus] = useState<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nativeTrackUrlRef = useRef<string>('');

  const nativeBridge = (window as any).SonoraNative;
  const hasNativeAudio = Boolean(nativeBridge && typeof nativeBridge.isAvailable === 'function' && nativeBridge.isAvailable());

  const zone = zones.find((z) => z.id === activeZoneId) || zones[0];
  const track = zone?.currentTrack;

  // Listen to native Android Bit-Perfect engine events
  useEffect(() => {
    if (!hasNativeAudio) return;
    try {
      const initial = nativeBridge.getDacStatusJson?.();
      if (initial) setDacStatus(JSON.parse(initial));
    } catch {
      // ignore
    }

    (window as any).__sonoraNativeEvent = (evt: any) => {
      if (!evt || typeof evt !== 'object') return;
      if (evt.type === 'dac' && evt.dac) {
        setDacStatus(evt.dac);
      } else if (evt.type === 'state') {
        if (evt.dac) setDacStatus(evt.dac);
      } else if (evt.type === 'position') {
        if (zone?.type === 'web') {
          zoneControl('web_position', {
            positionSec: Number(evt.positionSec) || 0,
            durationSec: Number(evt.durationSec) || track?.duration_sec || 0,
          });
        }
      } else if (evt.type === 'gapless_advance') {
        nativeTrackUrlRef.current = typeof evt.url === 'string' ? evt.url : '';
        if (zone?.type === 'web') zoneControl('web_ended');
      } else if (evt.type === 'ended') {
        if (zone?.type === 'web') zoneControl('web_ended');
      } else if (evt.type === 'next') {
        zoneControl('next');
      } else if (evt.type === 'prev') {
        zoneControl('prev');
      }
    };

    return () => {
      delete (window as any).__sonoraNativeEvent;
    };
  }, [hasNativeAudio, zone?.type, track?.duration_sec]);

  // Native Android Bit-Perfect USB DAC / HTML5 Audio playback when active zone is "web-browser"
  useEffect(() => {
    if (!zone || zone.type !== 'web') return;

    if (hasNativeAudio) {
      if (!track) {
        nativeTrackUrlRef.current = '';
        nativeBridge.stop?.();
        return;
      }
      // Always request direct stream (with Content-Length / Accept-Ranges) for native Android MediaExtractor
      const relUrl = `/api/stream/${track.id}?zone=${encodeURIComponent(zone.id)}&dsp=${zone.dsp.enabled ? 1 : 0}`;
      const fullUrl = `${window.location.origin}${relUrl}`;
      nativeBridge.setVolume?.(zone.volume);
      if (nativeTrackUrlRef.current !== fullUrl) {
        if (zone.isPlaying) {
          nativeTrackUrlRef.current = fullUrl;
          nativeBridge.play?.(
            fullUrl,
            track.title || '',
            track.artist_name || '',
            track.album_title || '',
            zone.positionSec || 0
          );
        }
      } else {
        if (zone.isPlaying) nativeBridge.resume?.();
        else nativeBridge.pause?.();
      }
      // Pre-queue next track for true gapless AudioTrack reuse when sample rate & encoding match
      const nextTrack =
        Array.isArray(zone.queue) && zone.queueIndex >= 0 && zone.queueIndex + 1 < zone.queue.length
          ? zone.queue[zone.queueIndex + 1]
          : null;
      if (nextTrack && typeof nativeBridge.setNextUrl === 'function') {
        const nextUrl = `${window.location.origin}/api/stream/${nextTrack.id}?zone=${encodeURIComponent(zone.id)}&dsp=${zone.dsp.enabled ? 1 : 0}`;
        nativeBridge.setNextUrl(nextUrl);
      } else if (typeof nativeBridge.setNextUrl === 'function') {
        nativeBridge.setNextUrl('');
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    if (!track) {
      audio.pause();
      audio.src = '';
      return;
    }
    const fmtParam = mobileQuality === 'mp3_320' ? '&format=mp3' : '';
    const dspSig = zone.dsp?.enabled
      ? JSON.stringify({
          h: zone.dsp.headroomDb,
          v: zone.dsp.volumeLeveling,
          p: zone.dsp.peqEnabled ? zone.dsp.peqBands : 0,
          c: zone.dsp.crossfeed,
          r: zone.dsp.resampling,
          sr: zone.dsp.targetSampleRate,
          ir: zone.dsp.convolutionEnabled ? `${zone.dsp.convolutionIrPath}:${zone.dsp.convolutionDryWet}` : 0,
        })
      : '';
    const dspVerParam = dspSig ? `&dspv=${encodeURIComponent(dspSig.slice(0, 120))}` : '';
    const targetSrc = `/api/stream/${track.id}?zone=${encodeURIComponent(zone.id)}&dsp=${zone.dsp.enabled ? 1 : 0}${fmtParam}${dspVerParam}`;
    const srcChanged = !audio.src.endsWith(targetSrc);
    if (srcChanged) {
      const sameTrackReload = audio.src.includes(`/api/stream/${track.id}?`);
      const resumeAt = sameTrackReload && audio.currentTime > 0.5 ? audio.currentTime : zone.positionSec > 1 ? zone.positionSec : 0;
      audio.src = targetSrc;
      if (resumeAt > 0.5) {
        const onMeta = () => {
          audio.removeEventListener('loadedmetadata', onMeta);
          try {
            if (Number.isFinite(audio.duration) && resumeAt < audio.duration) {
              audio.currentTime = resumeAt;
            }
          } catch {
            // ignore seek error before ready
          }
        };
        audio.addEventListener('loadedmetadata', onMeta);
      }
    }
    audio.volume = Math.max(0, Math.min(1, zone.volume / 100));
    if (zone.isPlaying) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [
    hasNativeAudio,
    dacStatus?.isUsbConnected,
    dacStatus?.bitPerfectEnabled,
    zone?.id,
    zone?.type,
    zone?.isPlaying,
    zone?.volume,
    zone?.dsp?.enabled,
    zone?.dsp?.headroomDb,
    zone?.dsp?.volumeLeveling,
    zone?.dsp?.peqEnabled,
    zone?.dsp?.crossfeed,
    zone?.dsp?.resampling,
    zone?.dsp?.targetSampleRate,
    zone?.dsp?.convolutionEnabled,
    zone?.dsp?.convolutionIrPath,
    zone?.dsp?.convolutionDryWet,
    JSON.stringify(zone?.dsp?.peqBands || []),
    mobileQuality,
    track?.id,
  ]);

  // Native Media Session API (Galaxy S24 FE lock screen & notification controls)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !zone) return;
    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist_name || '',
      album: track.album_title || '',
      artwork: track.cover_path ? [{ src: track.cover_path, sizes: '512x512', type: 'image/jpeg' }] : [],
    });
    navigator.mediaSession.playbackState = zone.isPlaying ? 'playing' : 'paused';
    try {
      navigator.mediaSession.setActionHandler('play', () => zoneControl('play'));
      navigator.mediaSession.setActionHandler('pause', () => zoneControl('pause'));
      navigator.mediaSession.setActionHandler('previoustrack', () => zoneControl('prev'));
      navigator.mediaSession.setActionHandler('nexttrack', () => zoneControl('next'));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          zoneControl('seek', { positionSec: details.seekTime });
        }
      });
    } catch {
      // ignore unsupported handlers
    }
  }, [track?.id, zone?.isPlaying, zone?.id]);

  const effectiveSignalPath = React.useMemo(() => {
    const base = zone?.signalPath || null;
    if (!base || !hasNativeAudio || zone?.type !== 'web' || !dacStatus) return base;

    const isBp = Boolean(dacStatus.bitPerfectActive);
    const bpMode = String(dacStatus.bitPerfectMode || '');
    const isDirectUac2 = bpMode === 'usb_direct_uac2';
    const isDirectUac1 = bpMode === 'usb_direct_uac1';
    const isDirectUsb = isDirectUac2 || isDirectUac1 || Boolean(dacStatus.directUsbActive);
    const volBypassed = isDirectUsb || (dacStatus.softwareVolumeBypassed !== false && (zone.volume ?? 100) >= 99);
    const rateStr = dacStatus.negotiatedRate ? `${(dacStatus.negotiatedRate / 1000).toFixed(1)} kHz` : '';
    const bitsStr = dacStatus.negotiatedBitDepth ? `${dacStatus.negotiatedBitDepth}-bit` : dacStatus.negotiatedEncoding || '';
    const fmtStr = [rateStr, bitsStr].filter(Boolean).join(' / ');
    const devLabel = dacStatus.dacName || dacStatus.usbProduct || 'Android USB DAC';

    let outQuality: 'lossless' | 'enhanced' | 'high_quality' | 'low_quality' = 'high_quality';
    let outSubtitle = dacStatus.bitPerfectReason || 'Audio del sistema Android';
    if (isBp && isDirectUsb) {
      outQuality = 'lossless';
      const uacTag = isDirectUac2 ? 'UAC2' : 'UAC1';
      outSubtitle = `Direct USB ${uacTag}${fmtStr ? ` · ${fmtStr}` : ''} · AudioFlinger bypassed`;
    } else if (isBp && volBypassed) {
      outQuality = 'lossless';
      outSubtitle = `Bit-Perfect${fmtStr ? ` · ${fmtStr}` : ''} · Volumen 100%`;
    } else if (isBp && !volBypassed) {
      outQuality = 'high_quality';
      outSubtitle = `Mixer bypassed (${fmtStr || 'PCM'}), pero volumen digital ${zone.volume}%`;
    }

    const stages = base.stages.map((st, idx) =>
      idx === base.stages.length - 1 || st.kind === 'output'
        ? { ...st, title: devLabel, subtitle: outSubtitle, quality: outQuality }
        : st
    );

    const overallQuality: 'lossless' | 'enhanced' | 'high_quality' | 'low_quality' =
      stages.some((s) => s.quality === 'low_quality')
        ? 'low_quality'
        : stages.some((s) => s.quality === 'high_quality')
        ? 'high_quality'
        : stages.some((s) => s.quality === 'enhanced')
        ? 'enhanced'
        : 'lossless';
    const directLabel = isDirectUac2
      ? 'Bit-Perfect Direct USB (UAC2)'
      : isDirectUac1
      ? 'Bit-Perfect Direct USB (UAC1)'
      : 'Bit-Perfect (USB DAC)';
    const labelMap = {
      lossless: directLabel,
      enhanced: 'Enhanced',
      high_quality: 'High Quality',
      low_quality: 'Low Quality',
    };
    const colorMap = {
      lossless: '#9797F6',
      enhanced: '#5D9CE0',
      high_quality: '#57C6B9',
      low_quality: '#C9544B',
    };
    return {
      ...base,
      quality: overallQuality,
      label: overallQuality === 'lossless' ? labelMap.lossless : base.label,
      color: colorMap[overallQuality],
      stages,
    };
  }, [zone?.signalPath, zone?.type, zone?.volume, hasNativeAudio, dacStatus]);

  if (!zone) return null;

  return (
    <>
      {/* Hidden audio element for browser/mobile Web Zone playback */}
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          if (zone.type === 'web') {
            zoneControl('web_position', {
              positionSec: e.currentTarget.currentTime,
              durationSec: e.currentTarget.duration || track?.duration_sec || 0,
            });
          }
        }}
        onEnded={() => {
          if (zone.type === 'web') zoneControl('web_ended');
        }}
      />

      {nowPlayingOpen && <NowPlayingOverlay zone={zone} onClose={() => setNowPlayingOpen(false)} />}

      {queueOpen && (
        <QueueDrawer
          zone={zone}
          onJump={(index) => zoneControl('jump', { index })}
          onToggleRadio={(enabled) => zoneControl('radio', { enabled })}
          onClear={() => zoneControl('clear_queue')}
          onClose={() => setQueueOpen(false)}
        />
      )}

      {dspOpen && (
        <MuseDspModal
          zone={zone}
          onClose={() => setDspOpen(false)}
          onSaved={(updated) => setZones(zones.map((z) => (z.id === updated.id ? updated : z)))}
        />
      )}

      <footer className="relative z-50 min-h-[68px] md:h-20 bg-panel/95 backdrop-blur border-t border-border px-3 md:px-4 flex items-center justify-between gap-2 md:gap-4 shrink-0">
        {/* Thin mobile progress bar at the top edge of the mini-player */}
        {track && (
          <div className="md:hidden absolute top-0 left-0 right-0 h-[2.5px] bg-white/10 pointer-events-none">
            <div
              className="h-full bg-accent transition-[width] duration-200"
              style={{
                width: `${Math.min(100, Math.max(0, ((zone.positionSec || 0) / Math.max(1, zone.durationSec || track.duration_sec || 1)) * 100))}%`,
              }}
            />
          </div>
        )}
        {signalOpen && (
          <SignalPathPopover
            report={effectiveSignalPath}
            onClose={() => setSignalOpen(false)}
            onOpenDsp={() => setDspOpen(true)}
          />
        )}

        {zonesOpen && (
          <ZonePickerPopover
            zones={zones}
            activeZoneId={zone.id}
            nativeDac={
              hasNativeAudio
                ? {
                    available: true,
                    dacStatus,
                    onToggleBitPerfect: (enabled) => nativeBridge.setBitPerfectEnabled?.(enabled),
                    onRequestUsb: () => nativeBridge.requestUsbPermission?.(),
                  }
                : undefined
            }
            onSelect={(id) => {
              setActiveZoneId(id);
              setZonesOpen(false);
            }}
            onToggleExclusive={(zid, exclusive) => zoneControl('exclusive', { exclusive }, zid)}
            onAudioOptions={(zid, opts) => zoneControl('audio_options', opts, zid)}
            onVolume={(zid, volume) => zoneControl('volume', { volume }, zid)}
            onTransferred={(updated) => setZones(updated)}
            onClose={() => setZonesOpen(false)}
          />
        )}

        {/* Left: Artwork + Track info + Signal Path */}
        <div className="flex items-center gap-2.5 md:gap-3 min-w-0 flex-1 md:flex-none md:w-72 shrink-0">
          <button
            onClick={() => track && setNowPlayingOpen(!nowPlayingOpen)}
            className="w-12 h-12 shrink-0 hover:opacity-90 transition relative group"
            title={t('transport.nowPlayingView', 'Vista Now Playing')}
          >
            <Artwork src={track?.cover_path} alt={track?.title || t('transport.noTrack', 'Sin reproducción')} />
            {track && (
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 rounded-md flex items-center justify-center transition">
                <Maximize2 className="w-4 h-4 text-white" />
              </div>
            )}
          </button>

          <div className="min-w-0 flex-1">
            {track ? (
              <>
                <button
                  onClick={() => setNowPlayingOpen(true)}
                  className="text-sm font-semibold truncate block hover:underline text-left w-full"
                >
                  {track.title}
                </button>
                <div className="flex items-center gap-1.5 text-xs text-secondary truncate">
                  <button
                    onClick={() => track.album_id && navigate({ view: 'album', id: track.album_id })}
                    className="hover:text-primary truncate min-h-[24px] py-0.5 inline-flex items-center"
                  >
                    {track.artist_name}
                  </button>
                </div>
              </>
            ) : (
              <div className="text-xs text-secondary">{t('transport.readyToPlay', 'Listo para reproducir')}</div>
            )}
          </div>

          {effectiveSignalPath && (
            <button
              onClick={() => {
                setZonesOpen(false);
                setSignalOpen(!signalOpen);
              }}
              aria-label={`Signal Path: ${effectiveSignalPath.label}`}
              title={`Signal Path: ${effectiveSignalPath.label}`}
              className="p-2 rounded-full hover:bg-card transition shrink-0"
            >
              <Sparkles className="w-4 h-4" style={{ color: effectiveSignalPath.color }} />
            </button>
          )}
          {hasNativeAudio && (
            <button
              onClick={() => {
                if (dacStatus?.isUsbConnected && !dacStatus?.hasUsbPermission) {
                  nativeBridge.requestUsbPermission?.();
                } else {
                  nativeBridge.setBitPerfectEnabled?.(!dacStatus?.bitPerfectEnabled);
                }
              }}
              title="Estado del motor Android Bit-Perfect USB DAC (tocar para alternar)"
              className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 transition ${
                dacStatus?.bitPerfectActive
                  ? 'bg-lossless/20 text-lossless border-lossless/40'
                  : dacStatus?.isUsbConnected
                  ? 'bg-highq/20 text-highq border-highq/40'
                  : 'bg-card text-secondary border-border/60'
              }`}
            >
              {dacStatus?.bitPerfectActive
                ? `${
                    dacStatus.bitPerfectMode === 'usb_direct_uac2'
                      ? 'Direct USB UAC2'
                      : dacStatus.bitPerfectMode === 'usb_direct_uac1'
                      ? 'Direct USB UAC1'
                      : 'USB DAC · Bit-Perfect'
                  }${dacStatus.negotiatedRate ? ` ${(dacStatus.negotiatedRate / 1000).toFixed(1)}k` : ''}`
                : dacStatus?.isUsbConnected && !dacStatus?.hasUsbPermission && (dacStatus?.apiLevel ?? 34) < 34
                ? 'USB DAC · Otorgar permiso USB'
                : dacStatus?.isUsbConnected
                ? 'USB DAC'
                : 'Android Native'}
            </button>
          )}
        </div>

        {/* Center: Controls + Waveform Scrubber */}
        <div className="hidden md:flex flex-1 max-w-2xl flex-col justify-center gap-1">
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={() => zoneControl('radio', { enabled: !zone.radioEnabled })}
              aria-label={`Sonora Radio: ${zone.radioEnabled ? 'ON' : 'OFF'}`}
              title={`Sonora Radio: ${zone.radioEnabled ? 'ON' : 'OFF'}`}
              className={`p-1 transition ${zone.radioEnabled ? 'text-accent' : 'text-secondary hover:text-primary'}`}
            >
              <Radio className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => zoneControl('prev')}
              disabled={!track && (!zone.queue || zone.queue.length === 0)}
              aria-label={t('transport.prev', 'Anterior')}
              title={t('transport.prev', 'Anterior')}
              className="text-secondary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed transition"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              onClick={() => zoneControl('toggle')}
              disabled={!track && (!zone.queue || zone.queue.length === 0)}
              aria-label={zone.isPlaying ? t('common.pause', 'Pausar') : t('common.play', 'Reproducir')}
              title={
                !track && (!zone.queue || zone.queue.length === 0)
                  ? t('transport.readyToPlay', 'Listo para reproducir')
                  : zone.isPlaying
                  ? t('common.pause', 'Pausar')
                  : t('common.play', 'Reproducir')
              }
              className="w-9 h-9 rounded-full bg-primary text-canvas flex items-center justify-center hover:scale-105 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:scale-100 transition"
            >
              {zone.isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <button
              onClick={() => zoneControl('next')}
              disabled={!track && (!zone.queue || zone.queue.length === 0)}
              aria-label={t('transport.next', 'Siguiente')}
              title={t('transport.next', 'Siguiente')}
              className="text-secondary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed transition"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-mono text-secondary w-20 text-center">
              {formatTime(zone.positionSec)} / {formatTime(zone.durationSec || track?.duration_sec)}
            </span>
          </div>

          <WaveformScrubber
            peaksJson={track?.waveform_peaks_json}
            positionSec={zone.positionSec}
            durationSec={zone.durationSec || track?.duration_sec || 0}
            onSeek={(sec) => {
              if (zone.type === 'web') {
                if (hasNativeAudio) nativeBridge.seek?.(sec);
                else if (audioRef.current) audioRef.current.currentTime = sec;
              }
              zoneControl('seek', { positionSec: sec });
            }}
          />
        </div>

        {/* Mobile compact controls */}
        <div className="flex md:hidden items-center gap-1.5 shrink-0">
          <button
            onClick={() => {
              setSignalOpen(false);
              setZonesOpen(!zonesOpen);
            }}
            aria-label={t('transport.zonesTooltip', 'Zonas y dispositivos de audio')}
            title="Cambiar salida"
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-card/70 text-secondary hover:text-primary active:scale-95 transition"
          >
            <MonitorSpeaker className="w-5 h-5" />
          </button>
          <button
            onClick={() => zoneControl('toggle')}
            disabled={!track && (!zone.queue || zone.queue.length === 0)}
            aria-label={zone.isPlaying ? t('common.pause', 'Pausar') : t('common.play', 'Reproducir')}
            className="w-11 h-11 rounded-full bg-primary text-canvas flex items-center justify-center shadow-lg active:scale-95 disabled:opacity-35 transition"
          >
            {zone.isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </button>
          <button
            onClick={() => zoneControl('next')}
            disabled={!track && (!zone.queue || zone.queue.length === 0)}
            aria-label={t('transport.next', 'Siguiente')}
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl text-secondary hover:text-primary active:scale-95 disabled:opacity-35 transition"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        </div>

        {/* Right: Lyrics, Info, DSP, TV, Queue, Zones, Volume */}
        <div className="hidden md:flex items-center gap-1.5 shrink-0 justify-end pr-2">
          {track && (
            <>
              <button
                onClick={() => setTrackDetailId(track.id)}
                aria-label={t('transport.trackMetaTooltip', 'Metadata, créditos y recomendaciones del tema')}
                title={t('transport.trackMetaTooltip', 'Metadata, créditos y recomendaciones del tema')}
                className="p-2 rounded-lg text-secondary hover:text-primary hover:bg-card transition"
              >
                <Info className="w-4 h-4" />
              </button>
              <button
                onClick={() => setNowPlayingOpen(!nowPlayingOpen)}
                aria-label={t('transport.lyricsTooltip', 'Letras sincronizadas / Now Playing')}
                title={t('transport.lyricsTooltip', 'Letras sincronizadas / Now Playing')}
                className={`p-2 rounded-lg transition ${nowPlayingOpen ? 'text-accent bg-accent/10' : 'text-secondary hover:text-primary hover:bg-card'}`}
              >
                <AlignLeft className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            onClick={() => setDspOpen(true)}
            aria-label="MUSE DSP Engine"
            title="MUSE DSP Engine"
            className={`p-2 rounded-lg transition ${zone.dsp.enabled ? 'text-enhanced bg-enhanced/10' : 'text-secondary hover:text-primary hover:bg-card'}`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            onClick={() => setDisplayCastOpen(true)}
            aria-label={t('display.title', 'Enviar a Pantalla / TV')}
            title={t('display.title', 'Enviar a Pantalla / TV')}
            className="p-2 rounded-lg text-secondary hover:text-primary hover:bg-card transition"
          >
            <Tv className="w-4 h-4" />
          </button>
          <div className="relative">
            <button
              onClick={() => setSleepOpen(!sleepOpen)}
              aria-label="Sleep Timer"
              title="Sleep Timer"
              className={`p-2 rounded-lg transition flex items-center gap-1 ${
                (zone as any).sleepTimerEndsAt || (zone as any).sleepTimerEndOfTrack
                  ? 'text-accent bg-accent/10'
                  : 'text-secondary hover:text-primary hover:bg-card'
              }`}
            >
              <Moon className="w-4 h-4" />
              {(zone as any).sleepTimerEndsAt ? (
                <span className="text-[10px] font-mono">
                  {Math.max(1, Math.ceil(((zone as any).sleepTimerEndsAt - Date.now()) / 60000))}m
                </span>
              ) : (zone as any).sleepTimerEndOfTrack ? (
                <span className="text-[10px] font-mono">End</span>
              ) : null}
            </button>
            {sleepOpen && (
              <div className="absolute bottom-12 right-0 w-44 bg-panel border border-border rounded-xl shadow-2xl p-1.5 z-50 text-xs space-y-0.5">
                <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-secondary font-semibold">
                  Sleep Timer
                </div>
                {[15, 30, 45, 60].map((m) => (
                  <button
                    key={m}
                    onClick={async () => {
                      await apiPost(`/api/zones/${encodeURIComponent(zone.id)}/sleep-timer`, { minutes: m });
                      setSleepOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-card transition"
                  >
                    {m} {t('transport.minutes', 'minutos')}
                  </button>
                ))}
                <button
                  onClick={async () => {
                    await apiPost(`/api/zones/${encodeURIComponent(zone.id)}/sleep-timer`, { endOfTrack: true });
                    setSleepOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-card transition"
                >
                  {t('transport.endOfTrack', 'Al terminar el tema')}
                </button>
                {((zone as any).sleepTimerEndsAt || (zone as any).sleepTimerEndOfTrack) && (
                  <button
                    onClick={async () => {
                      await apiPost(`/api/zones/${encodeURIComponent(zone.id)}/sleep-timer`, { minutes: 0 });
                      setSleepOpen(false);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-lowq hover:bg-card transition"
                  >
                    {t('transport.cancelTimer', 'Cancelar timer')}
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            onClick={() => setQueueOpen(!queueOpen)}
            aria-label={t('transport.queueTooltip', 'Cola de reproducción')}
            title={t('transport.queueTooltip', 'Cola de reproducción')}
            className={`p-2 rounded-lg transition ${queueOpen ? 'text-accent bg-accent/10' : 'text-secondary hover:text-primary hover:bg-card'}`}
          >
            <ListMusic className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              setSignalOpen(false);
              setZonesOpen(!zonesOpen);
            }}
            aria-label={t('transport.zonesTooltip', 'Zonas y dispositivos de audio')}
            title={t('transport.zonesTooltip', 'Zonas y dispositivos de audio')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition max-w-[132px] shrink-0 ${
              zonesOpen ? 'border-accent bg-accent/10 text-primary' : 'border-border/70 bg-card text-secondary hover:text-primary'
            }`}
          >
            <MonitorSpeaker className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {zone.type === 'web' && hasNativeAudio
                ? dacStatus?.dacName || dacStatus?.usbProduct || t('transport.thisDevice', 'Este dispositivo')
                : zone.name}
            </span>
          </button>

          <div className="hidden lg:flex items-center gap-1.5 w-24 shrink-0 pl-1">
            <Volume2 className="w-3.5 h-3.5 text-secondary shrink-0" />
            <input
              type="range"
              aria-label={t('transport.volume', 'Volumen')}
              min={0}
              max={100}
              value={zone.volume}
              onChange={(e) => zoneControl('volume', { volume: Number(e.target.value) })}
              className="w-full min-w-[72px] accent-accent cursor-pointer"
            />
          </div>
        </div>
      </footer>
    </>
  );
};
