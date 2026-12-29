import React, { useEffect, useState } from 'react';
import { Disc3, Play, Sparkles, Bookmark, Radio, RefreshCw, Users } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Album } from '../types';
import { Artwork } from '../components/Artwork';
import { useI18n } from '../i18n/useI18n';

export const HomeView: React.FC = () => {
  const { navigate, playAlbumTracks, setFocus, scanStatus, enrichmentStatus, metadataVersion } = useSonoraStore();
  const { t } = useI18n();
  const [stats, setStats] = useState<any>(null);
  const [recentAlbums, setRecentAlbums] = useState<Album[]>([]);
  const [mixes, setMixes] = useState<any[]>([]);
  const [bookmarks, setBookmarks] = useState<any[]>([]);
  const [recs, setRecs] = useState<any>(null);

  const load = () => {
    apiGet('/api/library/stats').then(setStats).catch(() => {});
    apiGet('/api/albums?limit=12&sort=recent').then((d) => setRecentAlbums(d.items || [])).catch(() => {});
    apiGet('/api/daily-mixes').then(setMixes).catch(() => {});
    apiGet('/api/bookmarks').then(setBookmarks).catch(() => {});
    apiGet('/api/recommendations/home').then(setRecs).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [scanStatus?.running, enrichmentStatus?.running, metadataVersion]);

  const startScan = async () => {
    await apiPost('/api/library/scan', {});
  };

  return (
    <div className="p-4 sm:p-6 md:p-10 space-y-10 sm:space-y-12 max-w-7xl mx-auto min-w-0 pb-16">
      {/* Calm editorial header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/30 pb-6">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-editorial text-4xl sm:text-5xl font-semibold leading-none tracking-tight">
            {t('home.greeting', 'Tu biblioteca')}
          </h1>
          {stats && (
            <p className="text-xs sm:text-[13px] text-secondary font-normal">
              {stats.albums.toLocaleString()} álbumes · {stats.artists.toLocaleString()} artistas ·{' '}
              {stats.tracks.toLocaleString()} tracks · {(stats.metadataCoverage?.creditsCount ?? 0).toLocaleString()} créditos
            </p>
          )}
          {enrichmentStatus?.running && (
            <p className="text-xs text-lossless pt-1">
              Enriqueciendo ({enrichmentStatus.stage}): {enrichmentStatus.processed}/{enrichmentStatus.total}
            </p>
          )}
        </div>

        {stats && stats.tracks === 0 && (
          <button
            onClick={startScan}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition"
          >
            <RefreshCw className={`w-4 h-4 ${scanStatus?.running ? 'animate-spin' : ''}`} />
            Escanear biblioteca
          </button>
        )}
      </div>

      {/* Because You Listened */}
      {recs?.becauseYouListened?.items?.length > 0 && (
        <section className="space-y-5">
          <div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-secondary font-medium">Porque escuchaste</div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold mt-0.5 leading-tight">
              {recs.becauseYouListened.seedAlbum.album_artist} — {recs.becauseYouListened.seedAlbum.title}
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-5">
            {recs.becauseYouListened.items.map((a: any) => (
              <button key={a.id} onClick={() => navigate({ view: 'album', id: a.id })} className="group text-left space-y-2 min-w-0">
                <div className="aspect-square rounded-md overflow-hidden bg-panel shadow-sm group-hover:shadow-xl transition">
                  <Artwork src={a.cover_path} alt={a.title} rounded="rounded-md" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[13px] font-medium truncate group-hover:text-accent transition">{a.title}</div>
                  <div className="text-xs text-secondary truncate">{a.album_artist}</div>
                  {a.reason && <div className="text-[10px] text-secondary/70 truncate">{a.reason}</div>}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Daily Mixes */}
      {mixes.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-secondary" />
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">Sonora Daily Mixes</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {mixes.map((mix) => (
              <button
                key={mix.id}
                onClick={() => {
                  playAlbumTracks(mix.trackIds, 0);
                  navigate({ view: 'queue' });
                }}
                className="group bg-panel/60 hover:bg-card/80 border border-border/30 rounded-xl p-3.5 text-left transition flex flex-col gap-3 min-w-0"
              >
                <div className="grid grid-cols-2 gap-0.5 aspect-square rounded-md overflow-hidden bg-canvas">
                  {(mix.coverPaths.length > 0 ? mix.coverPaths : [null, null, null, null])
                    .slice(0, 4)
                    .map((c: string | null, i: number) => (
                      <Artwork key={i} src={c} alt={mix.title} rounded="rounded-none" />
                    ))}
                </div>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{mix.title}</div>
                    <div className="text-xs text-secondary truncate">{mix.subtitle}</div>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-white/[0.08] group-hover:bg-accent text-primary group-hover:text-white flex items-center justify-center shrink-0 transition">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recently Added Albums */}
      <section className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">Agregados recientemente</h2>
          <button onClick={() => navigate({ view: 'albums' })} className="text-xs text-secondary hover:text-primary font-medium transition">
            Ver todos
          </button>
        </div>
        {recentAlbums.length === 0 ? (
          <div className="bg-panel/50 border border-dashed border-border/60 rounded-xl p-12 text-center">
            <Disc3 className="w-10 h-10 text-secondary mx-auto mb-3 opacity-40" />
            <div className="text-sm font-medium">{t('home.noAlbumsYet', 'Aún no hay álbumes indexados')}</div>
            <div className="text-xs text-secondary mt-1">{t('home.configureFoldersHint', 'Configurá tus carpetas de música en Settings.')}</div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-5">
            {recentAlbums.map((a) => (
              <button key={a.id} onClick={() => navigate({ view: 'album', id: a.id })} className="group text-left space-y-2 min-w-0">
                <div className="aspect-square rounded-md overflow-hidden bg-panel shadow-sm group-hover:shadow-xl transition">
                  <Artwork src={a.cover_path} alt={a.title} rounded="rounded-md" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[13px] font-medium truncate group-hover:text-accent transition">{a.title}</div>
                  <div className="text-xs text-secondary truncate">
                    {a.album_artist} {a.year ? `· ${a.year}` : ''}
                  </div>
                  {a.format_summary && (
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-secondary/65 truncate">
                      {(a.is_dsd === 1 || a.is_hires === 1) && (
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${a.is_dsd === 1 ? 'bg-lossless' : 'bg-highq'}`} />
                      )}
                      <span>{a.format_summary}</span>
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Credit Connections */}
      {recs?.creditConnections?.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-secondary" />
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">{t('home.creditConnections', 'Conexiones por créditos')}</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {recs.creditConnections.map((c: any, idx: number) => (
              <button
                key={idx}
                onClick={() => navigate({ view: 'credit', name: c.person_name })}
                className="flex items-center gap-3 p-3 rounded-xl bg-panel/60 hover:bg-card/80 border border-border/30 text-left transition min-w-0"
              >
                <div className="flex -space-x-3 shrink-0">
                  {c.sample_albums.slice(0, 3).map((sa: any) => (
                    <div key={sa.id} className="w-10 h-10 rounded-md overflow-hidden border border-panel">
                      <Artwork src={sa.cover_path} alt={sa.title} rounded="rounded-none" />
                    </div>
                  ))}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{c.person_name}</div>
                  <div className="text-xs text-secondary truncate">
                    {c.role_category} · {c.album_count} álbumes
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Focus Bookmarks */}
      {bookmarks.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-secondary" />
            <h2 className="font-editorial text-2xl font-semibold">Bookmarks</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {bookmarks.map((bm) => (
              <button
                key={bm.id}
                onClick={() => {
                  try {
                    setFocus(JSON.parse(bm.filters_json));
                    navigate({ view: 'albums' });
                  } catch {
                    // ignore
                  }
                }}
                className="px-3.5 py-1.5 rounded-full bg-panel/70 hover:bg-card border border-border/40 text-xs font-medium flex items-center gap-2 transition"
              >
                <Sparkles className="w-3.5 h-3.5 text-secondary" />
                {bm.name}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
