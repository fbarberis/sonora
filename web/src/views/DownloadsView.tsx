import React, { useEffect, useRef, useState } from 'react';
import { Download, Trash2, Play, Pause, HardDrive, WifiOff, FolderOpen } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import {
  clearAllDownloads,
  deleteDownloadedTrack,
  DownloadedTrackRecord,
  getOfflineAudioObjectUrl,
  listDownloadedTracks,
} from '../offline/downloadManager';
import { useSonoraStore } from '../store';
import { formatTime } from '../types';
import { Artwork, FormatBadge } from '../components/Artwork';

function fmtSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DownloadsView: React.FC = () => {
  const { mobileQuality, setMobileQuality } = useSonoraStore();
  const [items, setItems] = useState<DownloadedTrackRecord[]>([]);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [downloadDir, setDownloadDir] = useState('D:\\SonoraDownloads');
  const [dirSaved, setDirSaved] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objUrlRef = useRef<string | null>(null);

  const load = () => {
    listDownloadedTracks().then((all) => {
      all.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
      setItems(all);
    });
    apiGet('/api/settings')
      .then((d) => {
        if (d?.settings?.download_dir) setDownloadDir(d.settings.download_dir);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
    return () => {
      if (objUrlRef.current) URL.revokeObjectURL(objUrlRef.current);
    };
  }, []);

  const totalBytes = items.reduce((s, r) => s + (r.sizeBytes || 0), 0);

  const playOffline = async (rec: DownloadedTrackRecord) => {
    const audio = audioRef.current;
    if (!audio) return;

    if (playingId === rec.id) {
      if (audio.paused) {
        audio.play().catch(() => {});
        setIsPaused(false);
      } else {
        audio.pause();
        setIsPaused(true);
      }
      return;
    }

    const url = await getOfflineAudioObjectUrl(rec.id);
    if (!url) return;
    if (objUrlRef.current) URL.revokeObjectURL(objUrlRef.current);
    objUrlRef.current = url;
    audio.src = url;
    audio.play().catch(() => {});
    setPlayingId(rec.id);
    setIsPaused(false);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: rec.title,
        artist: rec.artist_name,
        album: rec.album_title,
        artwork: rec.cover_path ? [{ src: rec.cover_path, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
    }
  };

  const handleDelete = async (id: number) => {
    if (playingId === id && audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
    }
    await deleteDownloadedTrack(id);
    load();
  };

  const handleClear = async () => {
    if (!window.confirm('¿Borrar todas las canciones descargadas offline de este dispositivo?')) return;
    if (audioRef.current) audioRef.current.pause();
    setPlayingId(null);
    await clearAllDownloads();
    load();
  };

  return (
    <div className="p-5 sm:p-8 space-y-6 max-w-5xl mx-auto pb-28">
      <audio ref={audioRef} onEnded={() => setPlayingId(null)} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] text-accent font-semibold">Sonora Offline / ARC</div>
          <h1 className="font-editorial text-4xl font-semibold mt-0.5">Descargas locales</h1>
          <div className="text-xs text-secondary mt-1 flex items-center gap-2">
            <HardDrive className="w-3.5 h-3.5" />
            {items.length} canciones · {fmtSize(totalBytes)} guardados en este dispositivo
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={mobileQuality}
            onChange={(e) => setMobileQuality(e.target.value as any)}
            className="bg-card border border-border rounded-full px-3 py-1.5 text-xs text-primary"
            title="Calidad para descargas y streaming móvil"
          >
            <option value="mp3_320">Calidad: MP3 320k (ahorra espacio)</option>
            <option value="original">Calidad: Original (FLAC Hi-Res)</option>
          </select>

          {items.length > 0 && (
            <button
              onClick={handleClear}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-card hover:bg-elevated border border-border text-xs text-secondary hover:text-lowq"
            >
              <Trash2 className="w-3.5 h-3.5" /> Borrar todo
            </button>
          )}
        </div>
      </div>

      {/* Carpeta de descargas en disco (Server) */}
      <div className="bg-card/60 border border-border/50 rounded-2xl p-4 space-y-2">
        <div className="text-xs font-semibold">Carpeta de descargas en disco (PC / Servidor)</div>
        <div className="flex flex-wrap gap-2">
          <input
            value={downloadDir}
            onChange={(e) => {
              setDownloadDir(e.target.value);
              setDirSaved(false);
            }}
            placeholder="D:\SonoraDownloads"
            className="flex-1 min-w-[220px] bg-panel border border-border rounded-lg px-3 py-1.5 text-xs font-mono"
          />
          <button
            onClick={async () => {
              const clean = downloadDir.trim() || 'D:\\SonoraDownloads';
              setDownloadDir(clean);
              await apiPost('/api/settings', { download_dir: clean });
              setDirSaved(true);
              setTimeout(() => setDirSaved(false), 2000);
            }}
            className="px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
          >
            {dirSaved ? 'Guardado ✓' : 'Guardar'}
          </button>
          <button
            onClick={() => apiPost('/api/downloads/open-folder', {}).catch(() => {})}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-panel border border-border hover:border-accent text-xs font-medium"
          >
            <FolderOpen className="w-3.5 h-3.5" /> Abrir en Explorer
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bg-card/50 border border-dashed border-border rounded-2xl p-10 text-center space-y-2">
          <Download className="w-10 h-10 text-secondary mx-auto opacity-40" />
          <div className="text-sm font-medium">Aún no descargaste música en este dispositivo</div>
          <div className="text-xs text-secondary">
            Abrí cualquier álbum o tema y tocá <strong>Descargar</strong> para escucharlo offline sin conexión.
          </div>
        </div>
      ) : (
        <div className="bg-card/60 border border-border/50 rounded-2xl divide-y divide-border/30 overflow-hidden">
          {items.map((rec) => {
            const active = playingId === rec.id;
            return (
              <div key={rec.id} className="flex items-center gap-3 px-4 py-3 hover:bg-card transition">
                <button
                  onClick={() => playOffline(rec)}
                  className="w-11 h-11 shrink-0 relative rounded-lg overflow-hidden"
                >
                  <Artwork src={rec.cover_path} alt={rec.title} />
                  <div className={`absolute inset-0 flex items-center justify-center bg-black/45 ${active ? 'opacity-100' : 'opacity-0 hover:opacity-100'} transition`}>
                    {active && !isPaused ? (
                      <Pause className="w-4 h-4 text-white fill-current" />
                    ) : (
                      <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                    )}
                  </div>
                </button>
                <button onClick={() => playOffline(rec)} className="min-w-0 flex-1 text-left">
                  <div className={`text-xs font-semibold truncate ${active ? 'text-accent' : 'text-primary'}`}>
                    {rec.title}
                  </div>
                  <div className="text-[11px] text-secondary truncate">
                    {rec.artist_name} {rec.album_title ? `· ${rec.album_title}` : ''}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <FormatBadge label={rec.format_summary} isHires={rec.quality === 'original' ? 1 : 0} />
                    <span className="text-[10px] font-mono text-secondary">{fmtSize(rec.sizeBytes)}</span>
                    <WifiOff className="w-3 h-3 text-highq" />
                  </div>
                </button>
                <span className="hidden sm:inline text-[11px] font-mono text-secondary">{formatTime(rec.duration_sec)}</span>
                <button
                  onClick={() => handleDelete(rec.id)}
                  title="Eliminar descarga"
                  className="p-2 text-secondary hover:text-lowq"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
