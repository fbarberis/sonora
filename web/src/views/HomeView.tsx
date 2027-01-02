import React, { useEffect, useState } from 'react';
import { Disc3, Play, Radio, RefreshCw, Users, Music2, Award, User, Search, Sparkles, Clock } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Album, Artist } from '../types';
import { Artwork } from '../components/Artwork';
import { useI18n } from '../i18n/useI18n';

export const HomeView: React.FC = () => {
  const {
    navigate,
    playAlbumTracks,
    zoneControl,
    zones,
    activeZoneId,
    scanStatus,
    enrichmentStatus,
    metadataVersion,
    viewMode,
    uiLang,
    setSearchOpen,
  } = useSonoraStore();
  const { t } = useI18n();
  const activeZone = zones.find((z) => z.id === activeZoneId) || zones[0];
  const [stats, setStats] = useState<any>(null);
  const [profileName, setProfileName] = useState('');
  const [activityTab, setActivityTab] = useState<'played' | 'added'>('played');
  const [recentAlbums, setRecentAlbums] = useState<Album[]>([]);
  const [playedAlbums, setPlayedAlbums] = useState<Album[]>([]);
  const [playedError, setPlayedError] = useState(false);
  const [recentArtists, setRecentArtists] = useState<Artist[]>([]);
  const [mixes, setMixes] = useState<any[]>([]);
  const [smartPlaylists, setSmartPlaylists] = useState<any[]>([]);
  const [lastSession, setLastSession] = useState<any>(null);
  const [recs, setRecs] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = () => {
    setLoadError(null);
    apiGet('/api/library/stats').then(setStats).catch(() => {});
    apiGet('/api/profiles')
      .then((d) => {
        const active = (d?.profiles || []).find((p: any) => p.id === (d?.activeProfileId || 1));
        if (active?.name) setProfileName(active.name);
      })
      .catch(() => {});
    apiGet('/api/albums?limit=12&sort=recent')
      .then((d) => setRecentAlbums(d.items || []))
      .catch((err: any) => setLoadError(err?.message || 'No se pudo conectar con Sonora Core.'));
    setPlayedError(false);
    apiGet('/api/albums?limit=12&sort=recent_played')
      .then((d) => {
        const played = (d.items || []).filter((a: Album) => Boolean(a.last_played_at));
        setPlayedAlbums(played);
        if (played.length === 0) setActivityTab('added');
      })
      .catch(() => {
        setPlayedAlbums([]);
        setPlayedError(true);
        setActivityTab('added');
      });
    apiGet('/api/artists?limit=12').then((d) => setRecentArtists(d.items || [])).catch(() => {});
    apiGet('/api/daily-mixes').then(setMixes).catch(() => {});
    apiGet('/api/smart-playlists')
      .then((d) => setSmartPlaylists(Array.isArray(d?.items) ? d.items : []))
      .catch(() => {});
    apiGet('/api/history')
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) setLastSession(rows[0]);
      })
      .catch(() => {});
    apiGet('/api/recommendations/home').then(setRecs).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [scanStatus?.running, enrichmentStatus?.running, metadataVersion, uiLang]);

  const startScan = async () => {
    await apiPost('/api/library/scan', {});
  };

  const playAlbumQuick = async (e: React.MouseEvent, albumId: number) => {
    e.stopPropagation();
    try {
      const d = await apiGet(`/api/albums/${albumId}`);
      const ids = (d?.tracks || []).map((tr: any) => tr.id);
      if (ids.length > 0) playAlbumTracks(ids, 0);
    } catch {
      navigate({ view: 'album', id: albumId });
    }
  };

  const resumeSessionItem = activeZone?.currentTrack
    ? {
        isActiveTrack: true,
        track_id: activeZone.currentTrack.id,
        album_id: activeZone.currentTrack.album_id,
        title: activeZone.currentTrack.title,
        artist_name: activeZone.currentTrack.artist_name,
        album_title: activeZone.currentTrack.album_title,
        cover_path: activeZone.currentTrack.cover_path,
        format_summary: activeZone.currentTrack.format_summary,
      }
    : lastSession
    ? {
        isActiveTrack: false,
        track_id: lastSession.track_id,
        album_id: lastSession.album_id,
        title: lastSession.title,
        artist_name: lastSession.artist_name,
        album_title: lastSession.album_title,
        cover_path: lastSession.cover_path,
        format_summary: lastSession.format_summary,
      }
    : null;

  const handleResumeLastSession = async () => {
    if (!resumeSessionItem) return;
    if (resumeSessionItem.isActiveTrack) {
      zoneControl(activeZone?.isPlaying ? 'pause' : 'play');
      return;
    }
    if (resumeSessionItem.album_id) {
      try {
        const d = await apiGet(`/api/albums/${resumeSessionItem.album_id}`);
        const tracks = d?.tracks || [];
        const ids = tracks.map((tr: any) => tr.id);
        const startIdx = Math.max(0, tracks.findIndex((tr: any) => tr.id === resumeSessionItem.track_id));
        if (ids.length > 0) {
          playAlbumTracks(ids, startIdx);
          return;
        }
      } catch {
        // fallback to single track
      }
    }
    if (resumeSessionItem.track_id) {
      playAlbumTracks([resumeSessionItem.track_id], 0);
    }
  };

  const playSmartPlaylist = async (spId: number) => {
    try {
      const d = await apiGet(`/api/smart-playlists/${spId}/tracks`);
      const ids = (d?.tracks || []).map((tr: any) => tr.id);
      if (ids.length > 0) {
        playAlbumTracks(ids, 0);
        navigate({ view: 'queue' });
      } else {
        navigate({ view: 'playlists' });
      }
    } catch {
      navigate({ view: 'playlists' });
    }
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

        {resumeSessionItem && (
          <section className="editorial-card rounded-2xl p-4 flex items-center gap-4">
            <div className="w-14 h-14 rounded-lg overflow-hidden bg-panel shrink-0">
              <Artwork src={resumeSessionItem.cover_path} alt={resumeSessionItem.title} rounded="rounded-lg" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] uppercase tracking-wider text-accent font-semibold">
                {t('home.continueListening', 'Seguir escuchando · Última sesión')}
              </div>
              <div className="text-sm font-semibold truncate">{resumeSessionItem.title}</div>
              <div className="text-xs text-secondary truncate">{resumeSessionItem.artist_name}</div>
            </div>
            <button
              onClick={handleResumeLastSession}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold shrink-0 transition"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> {t('home.resumeBtn', 'Continuar')}
            </button>
          </section>
        )}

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
        {loadError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-lowq/10 border border-lowq/40 px-4 py-2.5 text-xs text-lowq">
            <span>{loadError}</span>
            <button onClick={load} className="px-3 py-1 rounded-full bg-lowq text-white font-semibold shrink-0">
              {t('common.retry', 'Reintentar')}
            </button>
          </div>
        )}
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

      {/* Roon-Style Continue Listening (Resume Last Session) */}
      {resumeSessionItem && (
        <section className="editorial-card rounded-2xl p-4 sm:p-5 flex flex-wrap sm:flex-nowrap items-center gap-4 border border-border/70">
          <div
            onClick={() => resumeSessionItem.album_id && navigate({ view: 'album', id: resumeSessionItem.album_id })}
            className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden bg-panel shrink-0 cursor-pointer shadow-md"
          >
            <Artwork src={resumeSessionItem.cover_path} alt={resumeSessionItem.title} rounded="rounded-lg" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-[10px] uppercase tracking-[0.16em] text-accent font-semibold flex items-center gap-1.5">
              <Clock className="w-3 h-3" /> {t('home.continueListening', 'Seguir escuchando · Última sesión')}
            </div>
            <div className="text-base sm:text-lg font-semibold truncate text-primary">{resumeSessionItem.title}</div>
            <div className="text-xs text-secondary truncate">
              {resumeSessionItem.artist_name}
              {resumeSessionItem.album_title ? ` · ${resumeSessionItem.album_title}` : ''}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            <button
              onClick={handleResumeLastSession}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold shadow-sm transition"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {resumeSessionItem.isActiveTrack && activeZone?.isPlaying
                ? t('common.pause', 'Pausar')
                : t('home.resumeBtn', 'Continuar')}
            </button>
            {resumeSessionItem.album_id && (
              <button
                onClick={() => navigate({ view: 'album', id: resumeSessionItem.album_id })}
                className="px-4 py-2.5 rounded-full bg-panel hover:bg-elevated border border-border text-xs font-medium text-primary transition"
              >
                {t('home.openAlbum', 'Ver álbum')}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Roon-Style Recent Activity Band */}
      <section className="rounded-2xl bg-panel border border-border/70 p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-5">
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold leading-none">
              {t('home.recentActivity', 'Actividad reciente')}
            </h2>
            <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.16em] font-semibold">
              <button
                onClick={() => setActivityTab('played')}
                className={`pb-0.5 border-b-2 transition ${
                  activityTab === 'played' ? 'border-accent text-primary' : 'border-transparent text-secondary hover:text-primary'
                }`}
              >
                {t('home.played', 'Escuchados')}
              </button>
              <button
                onClick={() => setActivityTab('added')}
                className={`pb-0.5 border-b-2 transition ${
                  activityTab === 'added' ? 'border-accent text-primary' : 'border-transparent text-secondary hover:text-primary'
                }`}
              >
                {t('home.added', 'Agregados')}
              </button>
            </div>
          </div>
          <button
            onClick={() => navigate({ view: 'albums' })}
            className="text-[11px] uppercase tracking-[0.14em] font-semibold px-3 py-1 rounded-full bg-card border border-border hover:border-accent text-secondary hover:text-primary transition"
          >
            {t('home.more', 'Ver más')}
          </button>
        </div>

        {activityAlbums.length === 0 ? (
          <div className="py-10 text-center text-secondary text-sm">
            {activityTab === 'played'
              ? playedError
                ? t('home.playedLoadError', 'No se pudo cargar el historial de reproducción.')
                : t('home.noPlayedYet', 'Todavía no escuchaste álbumes. Reproducí uno para verlo acá.')
              : t('home.noAlbumsYet', 'Aún no hay álbumes indexados')}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {activityAlbums.slice(0, 6).map((a) => (
              <div
                key={a.id}
                onClick={() => navigate({ view: 'album', id: a.id })}
                className="group text-left space-y-2 min-w-0 cursor-pointer"
              >
                <div className="aspect-square rounded-lg overflow-hidden bg-card shadow-md group-hover:shadow-xl transition relative">
                  <Artwork src={a.cover_path} alt={a.title} rounded="rounded-lg" />
                  <button
                    type="button"
                    onClick={(e) => playAlbumQuick(e, a.id)}
                    aria-label={`Reproducir ${a.title}`}
                    className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-accent text-white shadow-lg flex items-center justify-center opacity-0 group-hover:opacity-100 translate-y-1 group-hover:translate-y-0 transition"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                  {a.source && a.source !== 'local' && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-bold uppercase tracking-wide text-white">
                      {a.source === 'ytmusic' ? 'YT' : a.source === 'music_assistant' ? 'MA' : a.source}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold truncate text-primary group-hover:text-accent transition">{a.title}</div>
                  <div className="text-[11px] text-secondary truncate">{a.album_artist}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Smart Playlists Strip on Home */}
      {smartPlaylists.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-accent" />
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">
                {t('home.smartPlaylists', 'Listas inteligentes')}
              </h2>
            </div>
            <button onClick={() => navigate({ view: 'playlists' })} className="text-xs text-secondary hover:text-primary font-medium">
              {t('home.more', 'Ver más')}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {smartPlaylists.slice(0, 8).map((sp) => (
              <div
                key={sp.id}
                onClick={() => playSmartPlaylist(sp.id)}
                className="editorial-card group rounded-xl p-3 flex items-center gap-3 cursor-pointer min-w-0"
              >
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-panel shrink-0 relative">
                  <Artwork src={sp.coverPath} alt={sp.name} rounded="rounded-lg" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate group-hover:text-accent transition">{sp.name}</div>
                  <div className="text-[11px] text-secondary">{sp.trackCount} tracks</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playSmartPlaylist(sp.id);
                  }}
                  aria-label={`Reproducir ${sp.name}`}
                  className="w-8 h-8 rounded-full bg-panel group-hover:bg-accent text-primary group-hover:text-white flex items-center justify-center shrink-0 transition"
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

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
