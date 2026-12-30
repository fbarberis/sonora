import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, Mic2, Radio } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { formatTime, ZoneState } from '../types';
import { resolveArtworkUrl } from '../components/Artwork';
import { WaveformScrubber } from '../components/WaveformScrubber';
import { DEFAULT_PALETTE, DominantPalette, extractDominantColor } from '../utils/colorExtract';
import { useSonoraStore } from '../store';

interface LrcLine {
  time: number;
  text: string;
}

function parseLrc(lrc: string): LrcLine[] {
  const out: LrcLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const m = raw.match(/\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
    if (!m) continue;
    out.push({ time: parseInt(m[1], 10) * 60 + parseFloat(m[2]), text: m[3].trim() });
  }
  return out;
}

export const DisplayView: React.FC = () => {
  const { lowPowerMode } = useSonoraStore();
  const [zones, setZones] = useState<ZoneState[]>([]);
  const [zoneId, setZoneId] = useState<string>(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get('zone') || '';
  });
  const [artistImage, setArtistImage] = useState<string | null>(null);
  const [palette, setPalette] = useState<DominantPalette>(DEFAULT_PALETTE);
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyrics, setLyrics] = useState<{ synced: string | null; plain: string | null }>({ synced: null, plain: null });
  const [hudVisible, setHudVisible] = useState(true);
  const [isFs, setIsFs] = useState(false);
  const [smoothPos, setSmoothPos] = useState(0);

  const hideTimerRef = useRef<number | null>(null);
  const anchorPosRef = useRef(0);
  const anchorTsRef = useRef(performance.now());

  useEffect(() => {
    apiGet('/api/zones')
      .then((list: ZoneState[]) => {
        setZones(list);
        if (!zoneId && list.length > 0) {
          const playing = list.find((z) => z.isPlaying) || list.find((z) => z.type === 'wasapi') || list[0];
          setZoneId(playing.id);
        }
      })
      .catch(() => {});

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;
    let closed = false;
    const connect = () => {
      if (closed) return;
      ws = new WebSocket(wsUrl);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'zones' && Array.isArray(msg.data)) {
            setZones(msg.data);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) setTimeout(connect, 2000);
      };
    };
    connect();
    return () => {
      closed = true;
      ws?.close();
    };
  }, []);

  const zone = zones.find((z) => z.id === zoneId) || zones.find((z) => z.isPlaying) || zones[0];
  const track = zone?.currentTrack;
  const coverUrl = resolveArtworkUrl(track?.cover_path || null);

  useEffect(() => {
    anchorPosRef.current = zone?.positionSec || 0;
    anchorTsRef.current = performance.now();
    if (!zone?.isPlaying || zone?.isPaused) {
      setSmoothPos(zone?.positionSec || 0);
    }
  }, [zone?.positionSec, zone?.isPlaying, zone?.isPaused, track?.id]);

  useEffect(() => {
    let raf = 0;
    let lastUiUpdate = 0;
    const minIntervalMs = lowPowerMode ? 66 : 0;
    const playing = Boolean(zone?.isPlaying && !zone?.isPaused);
    const dur = zone?.durationSec || track?.duration_sec || 0;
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
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [zone?.isPlaying, zone?.isPaused, zone?.durationSec, track?.duration_sec, lowPowerMode]);

  useEffect(() => {
    if (!coverUrl) {
      setPalette(DEFAULT_PALETTE);
      return;
    }
    extractDominantColor(coverUrl).then(setPalette).catch(() => setPalette(DEFAULT_PALETTE));
  }, [coverUrl]);

  useEffect(() => {
    setArtistImage(null);
    if (!track?.artist_id || track.artist_id < 0) return;
    apiGet(`/api/artists/${track.artist_id}`)
      .then((d) => {
        if (d?.artist?.image_path) {
          setArtistImage(resolveArtworkUrl(d.artist.image_path));
        }
      })
      .catch(() => {});
  }, [track?.artist_id]);

  useEffect(() => {
    setLyrics({ synced: null, plain: null });
    if (!track?.id || track.id < 0) return;
    apiGet(`/api/tracks/${track.id}/lyrics`)
      .then((d) => setLyrics({ synced: d.synced || null, plain: d.plain || null }))
      .catch(() => {});
  }, [track?.id]);

  const lrcLines = useMemo(() => (lyrics.synced ? parseLrc(lyrics.synced) : []), [lyrics.synced]);
  const activeLineIdx = useMemo(() => {
    if (lrcLines.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < lrcLines.length; i++) {
      if (smoothPos >= lrcLines[i].time) idx = i;
      else break;
    }
    return idx;
  }, [lrcLines, smoothPos]);

  useEffect(() => {
    const bump = () => {
      setHudVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => setHudVisible(false), 4000);
    };
    bump();
    window.addEventListener('mousemove', bump);
    window.addEventListener('touchstart', bump);
    window.addEventListener('keydown', bump);
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      window.removeEventListener('mousemove', bump);
      window.removeEventListener('touchstart', bump);
      window.removeEventListener('keydown', bump);
    };
  }, []);

  const toggleFs = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFs(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFs(false)).catch(() => {});
    }
  };

  const bgImage = artistImage || coverUrl;
  const dur = zone?.durationSec || track?.duration_sec || 0;
  const hasLyrics = Boolean(lrcLines.length > 0 || lyrics.plain);
  const qualityBadge = track?.is_dsd ? 'DSD' : track?.is_hires ? 'HI-RES' : track?.is_lossless ? 'LOSSLESS' : null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!zone) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        apiPost(`/api/zones/${encodeURIComponent(zone.id)}/control`, { action: 'toggle' }).catch(() => {});
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        apiPost(`/api/zones/${encodeURIComponent(zone.id)}/control`, { action: 'next' }).catch(() => {});
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        apiPost(`/api/zones/${encodeURIComponent(zone.id)}/control`, { action: 'prev' }).catch(() => {});
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        apiPost(`/api/zones/${encodeURIComponent(zone.id)}/control`, {
          action: 'volume',
          payload: { volume: Math.min(100, (zone.volume ?? 80) + 5) },
        }).catch(() => {});
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        apiPost(`/api/zones/${encodeURIComponent(zone.id)}/control`, {
          action: 'volume',
          payload: { volume: Math.max(0, (zone.volume ?? 80) - 5) },
        }).catch(() => {});
      } else if (e.key === 'l' || e.key === 'L') {
        setShowLyrics((v) => !v);
      } else if (e.key === 'Escape') {
        window.history.back();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zone?.id, zone?.volume]);

  return (
    <div
      className={`fixed inset-0 bg-[#0d0d10] text-white overflow-hidden select-none ${hudVisible ? '' : 'cursor-none'}`}
    >
      {/* Full-bleed Artist / Blurred Cover Background */}
      {bgImage ? (
        <img
          src={bgImage}
          alt={track?.artist_name || track?.title || 'Now Playing'}
          className={`absolute inset-0 w-full h-full object-cover object-top transition-all duration-1000 ${
            artistImage ? 'opacity-90' : 'opacity-55 blur-2xl scale-110'
          }`}
        />
      ) : (
        <div className="absolute inset-0" style={{ background: palette.darkGradient }} />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/75" />

      {/* Auto-hiding Top HUD */}
      <div
        className={`absolute top-5 left-6 right-6 z-20 flex items-center justify-between gap-4 transition-opacity duration-500 ${
          hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2.5 bg-black/40 backdrop-blur-md px-3.5 py-2 rounded-full border border-white/15">
          <Radio className="w-4 h-4 text-accent" />
          <span className="font-editorial text-lg font-semibold leading-none tracking-wide">Sonora</span>
          {zones.length > 1 && (
            <select
              aria-label="Audio zone"
              value={zone?.id || ''}
              onChange={(e) => setZoneId(e.target.value)}
              className="ml-2 bg-transparent text-xs text-white/90 outline-none border-l border-white/20 pl-2.5"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id} className="text-black">
                  {z.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasLyrics && (
            <button
              onClick={() => setShowLyrics((v) => !v)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold backdrop-blur-md border transition ${
                showLyrics
                  ? 'bg-white text-black border-white'
                  : 'bg-black/40 text-white border-white/20 hover:bg-black/60'
              }`}
            >
              <Mic2 className="w-3.5 h-3.5" /> Lyrics
            </button>
          )}
          <button
            onClick={toggleFs}
            className="p-2.5 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md border border-white/20 text-white transition"
            title="Fullscreen"
          >
            {isFs ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Optional Floating Synced Lyrics */}
      {showLyrics && hasLyrics && (
        <div className="absolute inset-x-0 top-20 bottom-44 z-10 flex items-center justify-center px-8">
          <div className="max-w-3xl w-full bg-black/50 backdrop-blur-xl border border-white/10 rounded-3xl px-8 py-7 text-center shadow-2xl space-y-3">
            {lrcLines.length > 0 ? (
              [-1, 0, 1].map((offset) => {
                const line = lrcLines[activeLineIdx + offset];
                if (!line) return null;
                return (
                  <div
                    key={activeLineIdx + offset}
                    className={`transition-all duration-300 ${
                      offset === 0
                        ? 'text-2xl sm:text-4xl font-semibold text-white'
                        : 'text-base sm:text-xl text-white/45'
                    }`}
                  >
                    {line.text || '♪'}
                  </div>
                );
              })
            ) : (
              <div className="text-lg sm:text-xl text-white/85 whitespace-pre-line max-h-[40vh] overflow-hidden">
                {lyrics.plain}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Idle State */}
      {!track && (
        <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-6">
          <div className="w-16 h-16 rounded-2xl bg-accent/80 flex items-center justify-center shadow-2xl mb-4">
            <Radio className="w-8 h-8 text-white" />
          </div>
          <h1 className="font-editorial text-5xl font-semibold">Sonora Display</h1>
          <p className="text-white/65 mt-2 text-sm">
            Start playback on {zone?.name || 'any zone'} to see live artwork, waveform, and lyrics.
          </p>
        </div>
      )}

      {/* Bottom TV Frosted Now Playing Bar (dominant-color tinted) */}
      {track && (
        <div
          className="absolute inset-x-0 bottom-0 z-20 backdrop-blur-2xl border-t border-white/15 px-6 sm:px-12 py-5 sm:py-6 transition-colors duration-700"
          style={{ backgroundColor: palette.barBg, color: palette.barText }}
        >
          <div className="max-w-7xl mx-auto flex items-end gap-6 sm:gap-8">
            {/* Overlapping Album Cover */}
            <div className="w-28 h-28 sm:w-44 sm:h-44 -mt-16 sm:-mt-28 rounded-xl overflow-hidden shadow-2xl border border-white/25 bg-black/30 shrink-0">
              {coverUrl ? (
                <img src={coverUrl} alt={track.album_title || track.title} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Radio className="w-10 h-10 opacity-40" />
                </div>
              )}
            </div>

            {/* Track Meta + Live Waveform */}
            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-2xl sm:text-4xl font-semibold tracking-tight truncate">{track.title}</div>
                  <div className="text-sm sm:text-xl truncate" style={{ color: palette.barSubText }}>
                    {track.artist_name}
                    {track.album_title ? ` · ${track.album_title}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 pt-1">
                  {qualityBadge && (
                    <span
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wider border"
                      style={{
                        borderColor: palette.isLight ? 'rgba(24,24,27,0.25)' : 'rgba(255,255,255,0.35)',
                        backgroundColor: palette.isLight ? 'rgba(24,24,27,0.08)' : 'rgba(255,255,255,0.14)',
                      }}
                    >
                      {qualityBadge}
                    </span>
                  )}
                  {hasLyrics && (
                    <button
                      onClick={() => setShowLyrics((v) => !v)}
                      className="p-2 rounded-full opacity-80 hover:opacity-100 transition"
                      title="Toggle lyrics"
                    >
                      <Mic2 className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-mono opacity-80 w-10 text-right shrink-0">{formatTime(smoothPos)}</span>
                <div className="flex-1 min-w-0">
                  <WaveformScrubber
                    peaksJson={track.waveform_peaks_json}
                    positionSec={smoothPos}
                    durationSec={dur}
                    height={36}
                    interactive={false}
                  />
                </div>
                <span className="text-xs font-mono opacity-80 w-10 shrink-0">{formatTime(dur)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
