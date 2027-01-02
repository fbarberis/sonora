import React, { useEffect, useState } from 'react';
import { Folder, FolderOpen, ChevronRight, Play, Disc3, Music2 } from 'lucide-react';
import { apiGet } from '../api';
import { useSonoraStore } from '../store';
import { Artwork } from '../components/Artwork';
import { useI18n } from '../i18n/useI18n';

interface FolderEntry {
  name: string;
  path: string;
  trackCount: number;
  albumCount: number;
  coverPath: string | null;
}

interface FolderTrack {
  id: number;
  title: string;
  artist_name: string | null;
  album_id: number | null;
  album_title: string | null;
  cover_path: string | null;
  duration_sec: number;
  codec: string | null;
  sample_rate: number;
  bit_depth: number;
  is_hires: number;
  is_dsd: number;
  file_path: string;
}

interface BrowseResult {
  currentPath: string;
  breadcrumbs: Array<{ label: string; path: string }>;
  folders: FolderEntry[];
  tracks: FolderTrack[];
  allTrackIds: number[];
}

function formatDuration(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatBadge(t: FolderTrack): string {
  const codec = (t.codec || '').toUpperCase();
  if (t.is_dsd) return `DSD ${Math.round((t.sample_rate || 0) / 1000)}k`;
  if (t.sample_rate >= 44100 && t.bit_depth > 0) {
    return `${codec} ${t.bit_depth}/${(t.sample_rate / 1000).toFixed(t.sample_rate % 1000 === 0 ? 0 : 1)}`;
  }
  return codec || 'AUDIO';
}

export const FoldersView: React.FC = () => {
  const { navigate, playAlbumTracks } = useSonoraStore();
  const { t } = useI18n();
  const [currentPath, setCurrentPath] = useState('');
  const [data, setData] = useState<BrowseResult>({
    currentPath: '',
    breadcrumbs: [],
    folders: [],
    tracks: [],
    allTrackIds: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = (targetPath: string) => {
    setLoading(true);
    setLoadError(null);
    const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
    apiGet<BrowseResult>(`/api/folders/browse${qs}`)
      .then((res) => {
        setData(res);
        setCurrentPath(targetPath);
      })
      .catch((err: any) => {
        setLoadError(err?.message || 'No se pudieron cargar las carpetas.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load('');
  }, []);

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 max-w-7xl mx-auto min-w-0 pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/30 pb-5">
        <div className="space-y-1 min-w-0">
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold flex items-center gap-2.5 leading-none">
            <FolderOpen className="w-7 h-7 text-accent shrink-0" />
            {t('folders.title', 'Carpetas')}
          </h1>
          <p className="text-xs sm:text-sm text-secondary">
            {t('folders.subtitle', 'Explorá los archivos reales de tu disco por estructura de carpetas.')}
          </p>
        </div>

        {data.allTrackIds.length > 0 && (
          <button
            onClick={() => playAlbumTracks(data.allTrackIds, 0)}
            className="flex items-center gap-2 px-4 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs sm:text-sm font-semibold transition"
          >
            <Play className="w-4 h-4 fill-current" />
            {t('folders.playFolder', 'Reproducir carpeta')} ({data.allTrackIds.length})
          </button>
        )}
      </div>

      {/* Breadcrumbs */}
      {loadError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-lowq/10 border border-lowq/40 px-4 py-2.5 text-xs text-lowq">
          <span>{loadError}</span>
          <button onClick={() => load(currentPath)} className="px-3 py-1 rounded-full bg-lowq text-white font-semibold shrink-0">
            {t('common.retry', 'Reintentar')}
          </button>
        </div>
      )}
      <nav className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm" aria-label="Ruta de carpeta">
        <button
          onClick={() => load('')}
          className={`px-2.5 py-1 rounded-lg transition ${
            !currentPath ? 'bg-accent/15 text-accent font-semibold' : 'text-secondary hover:text-primary hover:bg-card'
          }`}
        >
          {t('folders.title', 'Carpetas')}
        </button>
        {data.breadcrumbs.map((b, idx) => {
          const isLast = idx === data.breadcrumbs.length - 1;
          return (
            <React.Fragment key={b.path}>
              <ChevronRight className="w-4 h-4 text-secondary/50 shrink-0" />
              <button
                onClick={() => load(b.path)}
                className={`px-2.5 py-1 rounded-lg transition max-w-[260px] truncate ${
                  isLast ? 'bg-accent/15 text-accent font-semibold' : 'text-secondary hover:text-primary hover:bg-card'
                }`}
                title={b.path}
              >
                {b.label}
              </button>
            </React.Fragment>
          );
        })}
      </nav>

      {loading ? (
        <div className="py-12 text-center text-sm text-secondary">{t('common.loading', 'Cargando...')}</div>
      ) : data.folders.length === 0 && data.tracks.length === 0 ? (
        <div className="bg-card/60 border border-border/50 rounded-2xl p-8 text-center space-y-3">
          <Folder className="w-8 h-8 text-secondary mx-auto" />
          <p className="text-sm text-secondary">
            {t('folders.empty', 'No hay subcarpetas ni pistas indexadas acá.')}
          </p>
          {data.breadcrumbs.length > 0 && (
            <button
              type="button"
              onClick={() => load('')}
              className="px-4 py-1.5 rounded-full bg-panel hover:bg-elevated border border-border text-xs font-medium text-primary"
            >
              {t('folders.backToRoots', 'Ver todas las carpetas raíz')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Subfolders Grid */}
          {data.folders.length > 0 && (
            <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
              {data.folders.map((folder) => (
                <button
                  key={folder.path}
                  onClick={() => load(folder.path)}
                  className="group text-left bg-card/60 hover:bg-card border border-border/40 hover:border-accent/50 rounded-2xl p-3 transition flex flex-col gap-2.5 min-w-0"
                >
                  <div className="aspect-square w-full rounded-xl overflow-hidden bg-panel flex items-center justify-center relative">
                    {folder.coverPath ? (
                      <Artwork src={folder.coverPath} alt={folder.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                    ) : (
                      <Folder className="w-12 h-12 text-accent/70" />
                    )}
                    <div className="absolute bottom-2 right-2 w-7 h-7 rounded-lg bg-black/70 backdrop-blur flex items-center justify-center">
                      <Folder className="w-3.5 h-3.5 text-white" />
                    </div>
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-semibold text-primary truncate">{folder.name}</span>
                      {folder.trackCount === 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-panel border border-border/60 text-[10px] font-medium text-secondary shrink-0">
                          {t('folders.emptyBadge', 'Vacía')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-secondary truncate" title={folder.path}>
                      {folder.path}
                    </div>
                    <div className="text-[11px] text-secondary">
                      {folder.trackCount.toLocaleString()} {folder.trackCount === 1 ? 'track' : 'tracks'} · {folder.albumCount.toLocaleString()} {folder.albumCount === 1 ? 'álbum' : 'álbumes'}
                    </div>
                  </div>
                </button>
              ))}
            </section>
          )}

          {/* Direct Tracks List */}
          {data.tracks.length > 0 && (
            <section className="bg-card/50 border border-border/50 rounded-2xl overflow-hidden">
              <div className="divide-y divide-border/30">
                {data.tracks.map((track, idx) => (
                  <div
                    key={track.id}
                    className="flex items-center gap-3 px-3 sm:px-4 py-2.5 hover:bg-white/[0.04] transition min-w-0"
                  >
                    <button
                      onClick={() =>
                        playAlbumTracks(
                          data.tracks.map((x) => x.id),
                          idx
                        )
                      }
                      className="w-10 h-10 rounded-xl bg-accent/15 hover:bg-accent text-accent hover:text-white flex items-center justify-center shrink-0 transition"
                      aria-label={`Reproducir ${track.title}`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-primary truncate">{track.title}</div>
                      <div className="text-xs text-secondary truncate flex items-center gap-1.5">
                        <Music2 className="w-3 h-3 shrink-0 opacity-60" />
                        <span className="truncate">{track.artist_name || 'Artista desconocido'}</span>
                      </div>
                    </div>

                    {track.album_id && (
                      <button
                        onClick={() => navigate({ view: 'album', id: track.album_id! })}
                        className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-panel hover:bg-elevated border border-border/50 text-[11px] text-secondary hover:text-primary shrink-0 max-w-[220px]"
                        title="Ver álbum enriquecido"
                      >
                        <Disc3 className="w-3.5 h-3.5 text-accent shrink-0" />
                        <span className="truncate">{track.album_title || 'Ver álbum'}</span>
                      </button>
                    )}

                    <span
                      className={`hidden md:inline-block text-[10px] font-mono px-2 py-0.5 rounded-full shrink-0 ${
                        track.is_hires || track.is_dsd ? 'bg-lossless/15 text-lossless' : 'bg-panel text-secondary'
                      }`}
                    >
                      {formatBadge(track)}
                    </span>

                    <span className="text-xs font-mono text-secondary shrink-0 w-10 text-right">
                      {formatDuration(track.duration_sec)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
