import React, { useEffect, useRef, useState } from 'react';
import {
  Home,
  Disc3,
  Users,
  Music2,
  Tag,
  ListMusic,
  Clock,
  Settings,
  Search,
  Radio,
  Globe,
  Download,
  Award,
  ScrollText,
  BookOpen,
  Lightbulb,
  FolderOpen,
  Sun,
  Moon,
  Tv,
  ArrowUpCircle,
  X,
  Menu,
} from 'lucide-react';
import { useSonoraStore } from './store';
import { apiGet, apiPost } from './api';
import { useI18n } from './i18n/useI18n';
import { TransportBar } from './components/TransportBar';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { TrackDetailModal } from './components/TrackDetailModal';
import { OnboardingModal } from './components/OnboardingModal';
import { PromptModalHost, requestPrompt } from './components/PromptModal';
import { ToastHost } from './components/ToastHost';
import { Dialog } from './components/Dialog';
import { HomeView } from './views/HomeView';
import { AlbumsView } from './views/AlbumsView';
import { AlbumDetailView } from './views/AlbumDetailView';
import { ArtistsView, ArtistDetailView, CreditPersonView } from './views/ArtistsView';
import { TracksView, GenresView, PlaylistsView, HistoryView } from './views/SecondaryViews';
import { SettingsView } from './views/SettingsView';
import { StreamingView } from './views/StreamingView';
import { QueueView } from './views/QueueView';
import { DownloadsView } from './views/DownloadsView';
import { ExploreMetadataView, LabelDetailView } from './views/ExploreMetadataView';
import { ClassicalView } from './views/ClassicalView';
import { GuideView } from './views/GuideView';
import { RoadmapView } from './views/RoadmapView';
import { FoldersView } from './views/FoldersView';
import { DisplayView } from './views/DisplayView';
import { DisplayCastModal } from './components/DisplayCastModal';
import { UpdateModal, UpdateCheckInfo } from './components/UpdateModal';

const NAV_GROUPS = [
  {
    key: 'nav.explore',
    title: 'Explorar',
    items: [
      { view: 'home' as const, key: 'nav.home', label: 'Home', icon: Home },
      { view: 'queue' as const, key: 'nav.queue', label: 'Cola / Now Playing', icon: ListMusic },
      { view: 'streaming' as const, key: 'nav.streaming', label: 'Streaming', icon: Globe },
    ],
  },
  {
    key: 'nav.library',
    title: 'Mi Biblioteca',
    items: [
      { view: 'albums' as const, key: 'nav.albums', label: 'Álbumes', icon: Disc3 },
      { view: 'folders' as const, key: 'nav.folders', label: 'Carpetas', icon: FolderOpen },
      { view: 'artists' as const, key: 'nav.artists', label: 'Artistas', icon: Users },
      { view: 'classical' as const, key: 'nav.classical', label: 'Clásica / Obras', icon: ScrollText },
      { view: 'explore' as const, key: 'nav.creditsLabels', label: 'Créditos y Sellos', icon: Award },
      { view: 'tracks' as const, key: 'nav.tracks', label: 'Tracks', icon: Music2 },
      { view: 'genres' as const, key: 'nav.genres', label: 'Géneros', icon: Tag },
      { view: 'playlists' as const, key: 'nav.playlists', label: 'Playlists', icon: ListMusic },
    ],
  },
  {
    key: 'nav.system',
    title: 'Sistema',
    items: [
      { view: 'downloads' as const, key: 'nav.downloads', label: 'Descargas', icon: Download },
      { view: 'history' as const, key: 'nav.history', label: 'Historial', icon: Clock },
      { view: 'guide' as const, key: 'nav.guide', label: 'Guía rápida', icon: BookOpen },
      { view: 'roadmap' as const, key: 'nav.roadmap', label: 'Roadmap y Feedback', icon: Lightbulb },
      { view: 'settings' as const, key: 'nav.settings', label: 'Settings', icon: Settings },
    ],
  },
];

const MOBILE_NAV = [
  { view: 'home' as const, key: 'nav.home', label: 'Home', icon: Home },
  { view: 'albums' as const, key: 'nav.albums', label: 'Álbumes', icon: Disc3 },
  { view: 'streaming' as const, key: 'nav.mobileStream', label: 'Stream', icon: Globe },
  { view: 'queue' as const, key: 'nav.mobileQueue', label: 'Cola', icon: ListMusic },
  { view: 'downloads' as const, key: 'nav.mobileOffline', label: 'Offline', icon: Download },
];

export const App: React.FC = () => {
  const { t } = useI18n();
  const {
    theme,
    setTheme,
    viewMode,
    setViewMode,
    route,
    navigate,
    zones,
    activeZoneId,
    setZones,
    setScanStatus,
    setAnalysisStatus,
    setEnrichmentStatus,
    bumpMetadataVersion,
    loadLanguages,
    setSearchOpen,
    setNowPlayingOpen,
    displayCastOpen,
    setDisplayCastOpen,
    scanStatus,
    enrichmentStatus,
    trackDetailId,
    setTrackDetailId,
    onboardingOpen,
    setOnboardingOpen,
  } = useSonoraStore();

  useEffect(() => {
    loadLanguages();
    if (!localStorage.getItem('sonora-view-mode')) {
      apiGet('/api/settings')
        .then((d) => {
          const m = d?.settings?.ui_view_mode;
          if (m === 'simple' || m === 'advanced') setViewMode(m, false);
        })
        .catch(() => {});
    }
    apiGet('/api/profiles')
      .then((d) => {
        if (d?.profiles) {
          setProfiles(d.profiles);
          setActiveProfileId(d.activeProfileId || 1);
        }
      })
      .catch(() => {});
  }, []);

  const [profiles, setProfiles] = useState<Array<{ id: number; name: string; avatar_color: string }>>([]);
  const [activeProfileId, setActiveProfileId] = useState(1);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckInfo | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
    setMobileMoreOpen(false);
  }, [route]);

  const checkUpdatesSilently = (force = false) => {
    apiGet(`/api/updates/check${force ? '?force=1' : ''}`)
      .then((info: UpdateCheckInfo) => {
        if (!info) return;
        setUpdateInfo(info);
        if (info.updateAvailable) {
          const dismissed = localStorage.getItem('sonora-dismissed-update');
          setUpdateBannerDismissed(!force && dismissed === info.latestVersion);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      apiGet('/api/settings')
        .then((d) => {
          if (d?.settings?.check_updates !== 'false') {
            checkUpdatesSilently(false);
          }
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearTimeout(timer);
  }, []);

  const refreshProfiles = () => {
    apiGet('/api/profiles')
      .then((d) => {
        if (d?.profiles) {
          setProfiles(d.profiles);
          setActiveProfileId(d.activeProfileId || 1);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (localStorage.getItem('sonora-onboarding-done')) return;
    apiGet('/api/library/stats')
      .then((s) => {
        if (s && s.albums === 0) setOnboardingOpen(true);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    apiGet('/api/zones').then(setZones).catch(() => {});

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
          if (msg.type === 'zones') setZones(msg.data);
          else if (msg.type === 'scan') setScanStatus(msg.data);
          else if (msg.type === 'analysis') setAnalysisStatus(msg.data);
          else if (msg.type === 'enrichment') setEnrichmentStatus(msg.data);
          else if (msg.type === 'metadata_updated') {
            bumpMetadataVersion();
            if (msg.data?.kind === 'i18n') {
              loadLanguages();
            }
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

  const renderView = () => {
    switch (route.view) {
      case 'home': return <HomeView />;
      case 'queue': return <QueueView />;
      case 'streaming': return <StreamingView />;
      case 'albums': return <AlbumsView />;
      case 'folders': return <FoldersView />;
      case 'album': return <AlbumDetailView id={route.id} />;
      case 'artists': return <ArtistsView />;
      case 'artist': return <ArtistDetailView id={route.id} />;
      case 'classical': return <ClassicalView initialComposer={route.composer} />;
      case 'credit': return <CreditPersonView name={route.name} />;
      case 'explore': return <ExploreMetadataView />;
      case 'label': return <LabelDetailView name={route.name} />;
      case 'tracks': return <TracksView />;
      case 'genres': return <GenresView />;
      case 'playlists': return <PlaylistsView />;
      case 'downloads': return <DownloadsView />;
      case 'history': return <HistoryView />;
      case 'guide': return <GuideView />;
      case 'roadmap': return <RoadmapView />;
      case 'settings': return <SettingsView />;
    }
  };

  if (typeof window !== 'undefined' && window.location.pathname === '/display') {
    return <DisplayView />;
  }

  const activeZone = zones.find((z) => z.id === activeZoneId) || zones[0];

  const viewModeToggle = (
    <div className="flex items-center bg-canvas/70 border border-border rounded-full p-0.5 text-[11px] font-medium shrink-0">
      <button
        onClick={() => setViewMode('simple')}
        className={`px-2.5 py-1 rounded-full transition ${
          viewMode === 'simple' ? 'bg-accent text-white font-semibold' : 'text-secondary hover:text-primary'
        }`}
      >
        {t('viewMode.simple', 'Simple')}
      </button>
      <button
        onClick={() => setViewMode('advanced')}
        className={`px-2.5 py-1 rounded-full transition ${
          viewMode === 'advanced' ? 'bg-accent text-white font-semibold' : 'text-secondary hover:text-primary'
        }`}
      >
        {t('viewMode.advanced', 'Avanzada')}
      </button>
    </div>
  );

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-canvas text-primary overflow-hidden">
      <GlobalSearchModal />
      {displayCastOpen && <DisplayCastModal onClose={() => setDisplayCastOpen(false)} />}
      {trackDetailId !== null && <TrackDetailModal trackId={trackDetailId} onClose={() => setTrackDetailId(null)} />}
      {onboardingOpen && <OnboardingModal onClose={() => setOnboardingOpen(false)} />}
      <UpdateModal
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        updateInfo={updateInfo}
        onRefresh={() => checkUpdatesSilently(true)}
      />

      {updateInfo?.updateAvailable && !updateBannerDismissed && (
        <div className="bg-accent/15 border-b border-accent/40 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ArrowUpCircle className="w-4 h-4 text-accent shrink-0" />
            <span className="font-medium truncate">
              {t('updates.availableBanner', 'Nueva versión disponible')}:{' '}
              <strong className="font-mono">v{updateInfo.latestVersion}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setUpdateModalOpen(true)}
              className="px-3 py-1 rounded-full bg-accent hover:bg-accent-hover text-white font-semibold"
            >
              {t('updates.updateNow', 'Actualizar')}
            </button>
            {updateInfo.apkUrl && (
              <a
                href={updateInfo.apkUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 px-3 py-1 rounded-full bg-panel hover:bg-card border border-accent/40 text-accent font-semibold"
              >
                <Download className="w-3 h-3" /> APK
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('sonora-dismissed-update', updateInfo.latestVersion);
                setUpdateBannerDismissed(true);
              }}
              className="p-1 rounded-md text-secondary hover:text-primary"
              aria-label={t('updates.dismiss', 'Ocultar aviso')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Ultra-Minimal Simple Mode Desktop Top Bar */}
      {viewMode === 'simple' && (
        <header className="hidden md:flex items-center justify-between px-6 h-16 bg-panel/90 backdrop-blur border-b border-border/60 shrink-0">
          <button onClick={() => navigate({ view: 'home' })} className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-accent flex items-center justify-center shadow">
              <Radio className="w-4 h-4 text-white" />
            </div>
            <span className="font-editorial text-2xl font-bold leading-none">Sonora</span>
          </button>

          <nav className="flex items-center gap-1.5">
            {([
              { id: 'home', label: t('nav.home', 'Home'), active: route.view === 'home', onClick: () => navigate({ view: 'home' }) },
              { id: 'albums', label: t('nav.albums', 'Álbumes'), active: route.view === 'albums' || route.view === 'album', onClick: () => navigate({ view: 'albums' }) },
              { id: 'artists', label: t('nav.artists', 'Artistas'), active: route.view === 'artists' || route.view === 'artist' || route.view === 'credit', onClick: () => navigate({ view: 'artists' }) },
              {
                id: 'now-playing',
                label: t('nav.nowPlaying', 'Now Playing'),
                active: route.view === 'queue',
                onClick: () => {
                  if (activeZone?.currentTrack) setNowPlayingOpen(true);
                  else navigate({ view: 'queue' });
                },
              },
            ]).map((item) => (
              <button
                key={item.id}
                onClick={item.onClick}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition ${
                  item.active
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-secondary hover:text-primary hover:bg-card'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setSearchOpen(true)}
              className="p-2 rounded-full text-secondary hover:text-primary hover:bg-card transition"
              title={t('nav.searchPlaceholder', 'Buscar...')}
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              onClick={() => setDisplayCastOpen(true)}
              className="p-2 rounded-full text-secondary hover:text-primary hover:bg-card transition"
              title={t('display.title', 'Enviar a Pantalla / TV')}
            >
              <Tv className="w-4 h-4" />
            </button>
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-full text-secondary hover:text-primary hover:bg-card transition"
              title={t('settings.themeSection', 'Tema visual')}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {viewModeToggle}
          </div>
        </header>
      )}

      {/* Mobile Top Bar (< md) */}
      <header className="flex md:hidden items-center justify-between px-3 py-2 min-h-[56px] bg-panel/95 backdrop-blur border-b border-border/70 shrink-0 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button onClick={() => navigate({ view: 'home' })} className="flex items-center gap-2.5 min-h-[44px] pr-2">
          <div className="w-8 h-8 rounded-xl bg-accent flex items-center justify-center shadow">
            <Radio className="w-4 h-4 text-white" />
          </div>
          <span className="font-editorial text-2xl font-bold leading-none">Sonora</span>
        </button>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => navigate({ view: 'explore' })}
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-card/70 text-secondary hover:text-primary active:scale-95 transition"
            title="Créditos y Sellos"
          >
            <Award className="w-5 h-5" />
          </button>
          <button
            onClick={() => setSearchOpen(true)}
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-card/70 text-secondary hover:text-primary active:scale-95 transition"
            title="Buscar"
          >
            <Search className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate({ view: 'settings' })}
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-card/70 text-secondary hover:text-primary active:scale-95 transition"
            title="Settings"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar (Desktop - Advanced Mode only) */}
        {viewMode === 'advanced' && (
        <aside className="hidden md:flex w-56 bg-panel border-r border-border/70 flex-col shrink-0">
          <div className="px-5 py-5 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center shadow">
              <Radio className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="font-editorial text-2xl font-bold leading-none tracking-tight">Sonora</div>
              <div className="text-[10px] text-secondary uppercase tracking-widest">Hi-Fi Library</div>
            </div>
          </div>

          <div className="px-3 mb-2">
            <div className="flex items-center justify-between gap-1.5 px-1">
              {viewModeToggle}
              <button
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="p-1.5 rounded-full text-secondary hover:text-primary hover:bg-card transition"
                title={t('settings.themeSection', 'Tema visual')}
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="px-3 mb-4">
            <button
              onClick={() => setSearchOpen(true)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-canvas/50 hover:bg-card border border-border/40 text-xs text-secondary transition"
            >
              <span className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5" /> {t('nav.searchPlaceholder', 'Buscar...')}
              </span>
              <kbd className="text-[10px] font-mono text-secondary">{t('nav.searchHint', 'Ctrl K')}</kbd>
            </button>
          </div>

          <nav className="flex-1 px-2.5 space-y-5 overflow-y-auto pb-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.key} className="space-y-0.5">
                <div className="px-3 pb-1 text-[10px] uppercase tracking-[0.16em] text-secondary font-medium">
                  {t(group.key, group.title)}
                </div>
                {group.items.map(({ view, key, label, icon: Icon }) => {
                  const active =
                    route.view === view ||
                    (view === 'albums' && route.view === 'album') ||
                    (view === 'artists' && (route.view === 'artist' || route.view === 'credit')) ||
                    (view === 'explore' && route.view === 'label');
                  return (
                    <button
                      key={view}
                      onClick={() => navigate({ view } as any)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-[13px] font-medium transition border-l-2 ${
                        active
                          ? 'bg-white/[0.06] text-primary border-accent'
                          : 'border-transparent text-secondary hover:text-primary hover:bg-white/[0.03]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-accent' : ''}`} />
                      <span className="flex-1 text-left truncate">{t(key, label)}</span>
                      {view === 'queue' && (() => {
                        const az = zones.find((z) => z.id === activeZoneId) || zones[0];
                        return az && az.queue.length > 0 ? (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/[0.06] text-secondary">
                            {az.queue.length}
                          </span>
                        ) : null;
                      })()}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {scanStatus?.running && (
            <div className="m-3 p-2.5 rounded-lg bg-accent/10 border border-accent/30 text-[11px] text-accent">
              Escaneando: {scanStatus.processedFiles}/{scanStatus.totalFiles}
            </div>
          )}
          {enrichmentStatus?.running && (
            <div className="m-3 p-2.5 rounded-lg bg-lossless/10 border border-lossless/30 text-[11px] text-lossless truncate">
              Enriqueciendo ({enrichmentStatus.stage}): {enrichmentStatus.processed}/{enrichmentStatus.total}
            </div>
          )}

          {/* Family Profile Switcher */}
          {(() => {
            const activeProf = profiles.find((p) => p.id === activeProfileId) || { id: 1, name: 'Principal', avatar_color: '#6B6ED9' };
            return (
              <div className="p-2.5 border-t border-border/50 relative">
                {profileMenuOpen && (
                  <div className="absolute bottom-14 left-2.5 right-2.5 bg-panel border border-border rounded-xl shadow-2xl p-1.5 space-y-1 z-50">
                    {profiles.map((p) => (
                      <button
                        key={p.id}
                        onClick={async () => {
                          await apiPost('/api/profiles/select', { id: p.id });
                          setActiveProfileId(p.id);
                          setProfileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left ${
                          p.id === activeProfileId ? 'bg-accent/15 text-accent font-semibold' : 'text-secondary hover:bg-card hover:text-primary'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0"
                          style={{ backgroundColor: p.avatar_color }}
                        >
                          {p.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="truncate">{p.name === 'Principal' ? t('profile.defaultName', 'Principal') : p.name}</span>
                      </button>
                    ))}
                    <button
                      onClick={async () => {
                        const name = await requestPrompt({
                          title: t('profile.newProfileTitle', 'Nuevo perfil familiar'),
                          placeholder: t('profile.newProfilePlaceholder', 'Ej: María, Living, Invitado'),
                          confirmLabel: t('profile.createProfile', 'Crear perfil'),
                        });
                        if (!name) return;
                        const created = await apiPost<any>('/api/profiles', { name });
                        if (created?.id) {
                          await apiPost('/api/profiles/select', { id: created.id });
                          refreshProfiles();
                        }
                        setProfileMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-[11px] text-accent hover:bg-accent/10 text-left font-medium"
                    >
                      {t('profile.newProfile', '+ Nuevo perfil')}
                    </button>
                  </div>
                )}
                <button
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-card transition"
                >
                  <span
                    className="w-6 h-6 rounded-full text-[11px] font-bold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: activeProf.avatar_color }}
                  >
                    {activeProf.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="text-xs font-medium text-primary truncate flex-1 text-left">
                    {activeProf.name === 'Principal' ? t('profile.defaultName', 'Principal') : activeProf.name}
                  </span>
                </button>
              </div>
            );
          })()}
        </aside>
        )}

        {/* Main Content */}
        <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden">{renderView()}</main>
      </div>

      {/* Mobile "More" Drawer (< md) — exposes all 6 previously unreachable sections */}
      <Dialog
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        ariaLabel={t('nav.more', 'Más')}
        overlayClassName="fixed inset-0 z-[65] bg-black/60 backdrop-blur-sm md:hidden flex items-end"
        className="w-full bg-panel border-t border-border rounded-t-2xl p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3 max-h-[75dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-2 border-b border-border/60">
          <span className="text-sm font-semibold">{t('nav.more', 'Más secciones')}</span>
          <button
            type="button"
            onClick={() => setMobileMoreOpen(false)}
            aria-label={t('common.close', 'Cerrar')}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-secondary hover:text-primary"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {([
            { view: 'artists', key: 'nav.artists', label: 'Artistas', icon: Users },
            { view: 'folders', key: 'nav.folders', label: 'Carpetas', icon: FolderOpen },
            { view: 'playlists', key: 'nav.playlists', label: 'Playlists', icon: ListMusic },
            { view: 'genres', key: 'nav.genres', label: 'Géneros', icon: Tag },
            { view: 'tracks', key: 'nav.tracks', label: 'Tracks', icon: Music2 },
            { view: 'explore', key: 'nav.creditsLabels', label: 'Créditos y Sellos', icon: Award },
            { view: 'history', key: 'nav.history', label: 'Historial', icon: Clock },
            { view: 'guide', key: 'nav.guide', label: 'Guía rápida', icon: BookOpen },
            { view: 'roadmap', key: 'nav.roadmap', label: 'Roadmap y Feedback', icon: Lightbulb },
            { view: 'settings', key: 'nav.settings', label: 'Settings', icon: Settings },
          ] as const).map(({ view, key, label, icon: Icon }) => {
            const active = route.view === view;
            return (
              <button
                key={view}
                type="button"
                onClick={() => {
                  navigate({ view } as any);
                  setMobileMoreOpen(false);
                }}
                className={`min-h-[48px] flex items-center gap-2.5 px-3 rounded-xl border text-xs font-semibold text-left transition ${
                  active
                    ? 'bg-accent/15 border-accent/40 text-accent'
                    : 'bg-card border-border/50 text-primary hover:bg-elevated'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(key, label)}</span>
              </button>
            );
          })}
        </div>
      </Dialog>

      {/* Persistent Transport Bar */}
      <TransportBar />

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav className="flex md:hidden items-center justify-around bg-panel/95 backdrop-blur border-t border-border/70 px-1.5 py-1.5 min-h-[62px] pb-[max(0.375rem,env(safe-area-inset-bottom))] shrink-0">
        {MOBILE_NAV.map(({ view, key, label, icon: Icon }) => {
          const active = route.view === view;
          return (
            <button
              key={view}
              onClick={() => navigate({ view } as any)}
              className={`flex-1 min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 rounded-xl text-[11px] font-semibold transition active:scale-95 ${
                active ? 'bg-accent/15 text-accent' : 'text-secondary hover:text-primary'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="truncate max-w-full">{t(key, label)}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          aria-label={t('nav.more', 'Más')}
          className={`flex-1 min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 rounded-xl text-[11px] font-semibold transition active:scale-95 ${
            mobileMoreOpen ? 'bg-accent/15 text-accent' : 'text-secondary hover:text-primary'
          }`}
        >
          <Menu className="w-5 h-5 shrink-0" />
          <span className="truncate max-w-full">{t('nav.more', 'Más')}</span>
        </button>
      </nav>
      <PromptModalHost />
      <ToastHost />
    </div>
  );
};

export default App;
