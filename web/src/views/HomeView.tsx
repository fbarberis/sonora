import React, { useEffect, useState } from 'react';
import { Disc3, Play, Radio, RefreshCw, Users, Music2, Award, User, Search } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Album, Artist } from '../types';
import { Artwork } from '../components/Artwork';
import { useI18n } from '../i18n/useI18n';

export const HomeView: React.FC = () => {
  const { navigate, playAlbumTracks, scanStatus, enrichmentStatus, metadataVersion, viewMode, uiLang, setSearchOpen } = useSonoraStore();
  const { t } = useI18n();
  const [stats, setStats] = useState<any>(null);
  const [profileName, setProfileName] = useState('');
  const [activityTab, setActivityTab] = useState<'played' | 'added'>('added');
  const [recentAlbums, setRecentAlbums] = useState<Album[]>([]);
  const [playedAlbums, setPlayedAlbums] = useState<Album[]>([]);
  const [playedError, setPlayedError] = useState(false);
  const [recentArtists, setRecentArtists] = useState<Artist[]>([]);
  const [mixes, setMixes] = useState<any[]>([]);
  const [recs, setRecs] = useState<any>(null);

  const load = () => {
    apiGet('/api/library/stats').then(setStats).catch(() => {});
    apiGet('/api/profiles')
      .then((d) => {
        const active = (d?.profiles || []).find((p: any) => p.id === (d?.activeProfileId || 1));
        if (active?.name) setProfileName(active.name);
      })
      .catch(() => {});
    apiGet('/api/albums?limit=12&sort=recent').then((d) => setRecentAlbums(d.items || [])).catch(() => {});
    setPlayedError(false);
    apiGet('/api/albums?limit=12&sort=recent_played')
      .then((d) => setPlayedAlbums((d.items || []).filter((a: Album) => Boolean(a.last_played_at))))
      .catch(() => {
        setPlayedAlbums([]);
        setPlayedError(true);
      });
    apiGet('/api/artists?limit=12').then((d) => setRecentArtists(d.items || [])).catch(() => {});
    apiGet('/api/daily-mixes').then(setMixes).catch(() => {});
    apiGet('/api/recommendations/home').then(setRecs).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [scanStatus?.running, enrichmentStatus?.running, metadataVersion, uiLang]);

  const startScan = async () => {
    await apiPost('/api/library/scan', {});
  };

  const activityAlbums = activityTab === 'played' ? playedAlbums : recentAlbums;

  // F-20: Ultra-Minimal Simple Mode
  if (viewMode === 'simple') {
    const simpleAlbums = playedAlbums.length > 0 ? playedAlbums.slice(0, 6) : recentAlbums.slice(0, 6);
    return (
      <div className="p-6 sm:p-10 max-w-5xl mx-auto space-y-8 pb-16">
        <div className="space-y-4">
          <h1 className="font-editorial text-4xl sm:text-5xl font-semibold leading-none tracking-tight">
            {profileName
              ? `${t('home.hi', 'Hola')}, ${profileName === 'Principal' ? t('profile.defaultName', 'Principal') : profileName}`
              : t('home.greeting', 'Tu biblioteca')}
          </h1>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="w-full max-w-xl flex items-center gap-3 px-4 py-3 rounded-2xl bg-card border border-border hover:border-accent/60 text-left text-sm text-secondary transition"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span>{t('search.placeholder', 'Buscar álbumes, artistas, tracks o créditos...')}</span>
          </button>
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-2xl font-semibold">
              {playedAlbums.length > 0
                ? t('home.played', 'Escuchados')
                : t('home.recentlyAdded', 'Agregados recientemente')}
            </h2>
            <button
              type="button"
              onClick={() => navigate({ view: 'albums' })}
              className="px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition"
            >
              {t('nav.albums', 'Álbumes')}
            </button>
          </div>
          {simpleAlbums.length === 0 ? (
            <div className="py-10 text-center text-secondary text-sm">
              {t('home.noAlbumsYet', 'Aún no hay álbumes indexados')}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
              {simpleAlbums.map((a) => (
                <button
                  key={a.id}
                  onClick={() => navigate({ view: 'album', id: a.id })}
                  className="group text-left space-y-2 min-w-0"
                >
                  <div className="aspect-square rounded-xl overflow-hidden bg-panel shadow-sm group-hover:shadow-lg transition">
                    <Artwork src={a.cover_path} alt="" rounded="rounded-xl" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold truncate">{a.title}</div>
                    <div className="text-[11px] text-secondary truncate">{a.album_artist}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 md:p-10 space-y-8 sm:space-y-10 max-w-7xl mx-auto min-w-0 pb-16">
      {/* Editorial Greeting + Stats Strip */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h1 className="font-editorial text-4xl sm:text-5xl font-semibold leading-none tracking-tight">
              {profileName
                ? `${t('home.hi', 'Hola')}, ${profileName === 'Principal' ? t('profile.defaultName', 'Principal') : profileName}`
                : t('home.greeting', 'Tu biblioteca')}
            </h1>
            {enrichmentStatus?.running && viewMode === 'advanced' && (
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

        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatPill icon={<Users className="w-4 h-4 text-accent" />} value={stats.artists} label={t('nav.artists', 'Artistas')} onClick={() => navigate({ view: 'artists' })} />
            <StatPill icon={<Disc3 className="w-4 h-4 text-accent" />} value={stats.albums} label={t('nav.albums', 'Álbumes')} onClick={() => navigate({ view: 'albums' })} />
            <StatPill icon={<Music2 className="w-4 h-4 text-accent" />} value={stats.tracks} label={t('nav.tracks', 'Tracks')} onClick={() => navigate({ view: 'tracks' })} />
            <StatPill icon={<Award className="w-4 h-4 text-accent" />} value={stats.metadataCoverage?.creditsCount ?? 0} label={t('home.credits', 'Créditos')} onClick={() => navigate({ view: 'explore' })} />
          </div>
        )}
      </div>

      {/* Colored Editorial Hero Band: Recent Activity */}
      <section className="rounded-3xl bg-gradient-to-br from-accent via-accent to-[#4c4fd6] text-white p-5 sm:p-7 shadow-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-5">
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold leading-none">
              {t('home.recentActivity', 'Actividad reciente')}
            </h2>
            <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.16em] font-semibold">
              <button
                onClick={() => setActivityTab('played')}
                className={`pb-0.5 border-b-2 transition ${
                  activityTab === 'played' ? 'border-white text-white' : 'border-transparent text-white/60 hover:text-white'
                }`}
              >
                {t('home.played', 'Escuchados')}
              </button>
              <button
                onClick={() => setActivityTab('added')}
                className={`pb-0.5 border-b-2 transition ${
                  activityTab === 'added' ? 'border-white text-white' : 'border-transparent text-white/60 hover:text-white'
                }`}
              >
                {t('home.added', 'Agregados')}
              </button>
            </div>
          </div>
          <button
            onClick={() => navigate({ view: 'albums' })}
            className="text-[11px] uppercase tracking-[0.14em] font-semibold px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 transition"
          >
            {t('home.more', 'Ver más')}
          </button>
        </div>

        {activityAlbums.length === 0 ? (
          <div className="py-10 text-center text-white/90 text-sm">
            {activityTab === 'played'
              ? playedError
                ? t('home.playedLoadError', 'No se pudo cargar el historial de reproducción.')
                : t('home.noPlayedYet', 'Todavía no escuchaste álbumes. Reproducí uno para verlo acá.')
              : t('home.noAlbumsYet', 'Aún no hay álbumes indexados')}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {activityAlbums.slice(0, 6).map((a) => (
              <button
                key={a.id}
                onClick={() => navigate({ view: 'album', id: a.id })}
                className="group text-left space-y-2 min-w-0"
              >
                <div className="aspect-square rounded-xl overflow-hidden bg-black/25 shadow-lg group-hover:scale-[1.03] transition relative">
                  <Artwork src={a.cover_path} alt={a.title} rounded="rounded-xl" />
                  {a.source && a.source !== 'local' && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-bold uppercase tracking-wide text-white">
                      {a.source === 'ytmusic' ? 'YT' : a.source === 'music_assistant' ? 'MA' : a.source}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold truncate text-white">{a.title}</div>
                  <div className="text-[11px] text-white/75 truncate">{a.album_artist}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Circular Recent Artists Strip */}
      {recentArtists.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">
              {t('home.recentArtists', 'Artistas en tu colección')}
            </h2>
            <button onClick={() => navigate({ view: 'artists' })} className="text-xs text-secondary hover:text-primary font-medium">
              {t('home.more', 'Ver más')}
            </button>
          </div>
          <div className="flex items-start gap-5 overflow-x-auto no-scrollbar pb-2">
            {recentArtists.slice(0, 12).map((ar) => (
              <button
                key={ar.id}
                onClick={() => navigate({ view: 'artist', id: ar.id })}
                className="group flex flex-col items-center text-center gap-2 w-24 shrink-0"
              >
                <div className="w-24 h-24 rounded-full overflow-hidden bg-panel border border-border flex items-center justify-center shadow-sm group-hover:shadow-lg group-hover:scale-[1.03] transition">
                  {ar.image_path ? (
                    <Artwork src={ar.image_path} alt="" rounded="rounded-full" className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-8 h-8 text-secondary opacity-40" />
                  )}
                </div>
                <span className="text-xs font-medium truncate max-w-full group-hover:text-accent transition">
                  {ar.name}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Because You Listened */}
      {recs?.becauseYouListened?.items?.length > 0 && (
        <section className="space-y-5">
          <div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-secondary font-medium">
              {t('home.becauseYouListened', 'Porque escuchaste')}
            </div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold mt-0.5 leading-tight">
              {recs.becauseYouListened.seedAlbum.album_artist} — {recs.becauseYouListened.seedAlbum.title}
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-5">
            {recs.becauseYouListened.items.map((a: any) => (
              <button key={a.id} onClick={() => navigate({ view: 'album', id: a.id })} className="group text-left space-y-2 min-w-0">
                <div className="aspect-square rounded-xl overflow-hidden bg-panel shadow-sm group-hover:shadow-xl transition">
                  <Artwork src={a.cover_path} alt={a.title} rounded="rounded-xl" />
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
            <Radio className="w-4 h-4 text-accent" />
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
                className="editorial-card group rounded-2xl p-3.5 text-left flex flex-col gap-3 min-w-0"
              >
                <div className="grid grid-cols-2 gap-0.5 aspect-square rounded-xl overflow-hidden bg-canvas">
                  {(mix.coverPaths.length > 0 ? mix.coverPaths : [null, null, null, null])
                    .slice(0, 4)
                    .map((c: string | null, i: number) => (
                      <Artwork key={i} src={c} alt={mix.title} rounded="rounded-none" />
                    ))}
                </div>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{mix.title}</div>
                    <div className="text-xs text-secondary truncate">{mix.subtitle}</div>
                  </div>
                  <div className="w-9 h-9 rounded-full bg-panel group-hover:bg-accent text-primary group-hover:text-white flex items-center justify-center shrink-0 transition">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

const StatPill: React.FC<{ icon: React.ReactNode; value: number; label: string; onClick: () => void }> = ({
  icon,
  value,
  label,
  onClick,
}) => (
  <button
    onClick={onClick}
    className="editorial-card rounded-2xl px-4 py-3.5 flex items-center gap-3 text-left min-w-0"
  >
    <div className="w-9 h-9 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">{icon}</div>
    <div className="min-w-0">
      <div className="text-lg font-semibold leading-tight font-mono">{Number(value || 0).toLocaleString()}</div>
      <div className="text-[10px] uppercase tracking-[0.14em] text-secondary font-medium truncate">{label}</div>
    </div>
  </button>
);
