import React, { useEffect, useState } from 'react';
import { SlidersHorizontal, BookmarkPlus, X, Heart, HelpCircle } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Album } from '../types';
import { Artwork } from '../components/Artwork';
import { requestPrompt } from '../components/PromptModal';
import { useI18n } from '../i18n/useI18n';

export const AlbumsView: React.FC = () => {
  const { focus, setFocus, navigate, viewMode } = useSonoraStore();
  const { t } = useI18n();
  const [albums, setAlbums] = useState<Album[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const PAGE_SIZE = 180;
  const [facets, setFacets] = useState<{ genres: any[]; decades: any[]; formats: any[]; labels: any[]; moods: any[] }>({
    genres: [],
    decades: [],
    formats: [],
    labels: [],
    moods: [],
  });
  const [focusOpen, setFocusOpen] = useState(false);
  const [showTagHelp, setShowTagHelp] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'local' | 'plex' | 'streaming'>('all');

  useEffect(() => {
    apiGet('/api/genres').then(setFacets).catch(() => {});
  }, []);

  const buildParams = (offset: number) => {
    const p = new URLSearchParams();
    p.set('limit', String(PAGE_SIZE));
    p.set('offset', String(offset));
    if (focus.format) p.set('format', focus.format);
    if (focus.hires) p.set('hires', '1');
    if (focus.dsd) p.set('dsd', '1');
    if (focus.lossless) p.set('lossless', '1');
    if (focus.favorite) p.set('favorite', '1');
    if (focus.unplayed) p.set('unplayed', '1');
    if (focus.decade) p.set('decade', focus.decade);
    if (focus.genre) p.set('genre', focus.genre);
    if (focus.label) p.set('label', focus.label);
    if (focus.mood) p.set('mood', focus.mood);
    if (focus.sort) p.set('sort', focus.sort);
    if (sourceFilter !== 'all') p.set('source', sourceFilter);
    return p;
  };

  const loadAlbums = () => {
    setLoadError(null);
    apiGet(`/api/albums?${buildParams(0).toString()}`)
      .then((d) => {
        setAlbums(d.items || []);
        setTotal(d.total || 0);
      })
      .catch((err: any) => {
        setLoadError(err?.message || 'No se pudieron cargar los álbumes.');
      });
  };

  useEffect(() => {
    loadAlbums();
  }, [focus, sourceFilter]);

  const loadMore = () => {
    if (loadingMore || albums.length >= total) return;
    setLoadingMore(true);
    apiGet(`/api/albums?${buildParams(albums.length).toString()}`)
      .then((d) => {
        const next = d.items || [];
        setAlbums((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...next.filter((x: Album) => !seen.has(x.id))];
        });
        setTotal(d.total || 0);
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  };

  const saveBookmark = async () => {
    const name = await requestPrompt({
      title: t('albums.saveBookmarkTitle', 'Guardar Bookmark de Focus'),
      placeholder: t('albums.saveBookmarkPlaceholder', 'Ej: Jazz Hi-Res 70s'),
      confirmLabel: t('common.save', 'Guardar'),
    });
    if (!name) return;
    await apiPost('/api/bookmarks', { name, filters: focus });
  };

  const saveSmartPlaylist = async () => {
    const name = await requestPrompt({
      title: t('albums.saveSmartTitle', 'Guardar Smart Playlist dinámica'),
      placeholder: t('albums.saveSmartPlaceholder', 'Ej: Mi Jazz en Hi-Res'),
      confirmLabel: t('common.save', 'Guardar'),
    });
    if (!name) return;
    await apiPost('/api/smart-playlists', { name, rules: focus });
    navigate({ view: 'playlists' });
  };

  const clearFocus = () => setFocus({ sort: focus.sort || 'recent' });

  const activeFilters: Array<{ key: string; label: string; clear: () => void }> = [];
  if (focus.hires) activeFilters.push({ key: 'hires', label: 'Hi-Res', clear: () => setFocus({ ...focus, hires: false }) });
  if (focus.dsd) activeFilters.push({ key: 'dsd', label: 'DSD', clear: () => setFocus({ ...focus, dsd: false }) });
  if (focus.lossless) activeFilters.push({ key: 'lossless', label: 'Lossless', clear: () => setFocus({ ...focus, lossless: false }) });
  if (focus.favorite) activeFilters.push({ key: 'fav', label: t('albums.favorites', 'Favoritos'), clear: () => setFocus({ ...focus, favorite: false }) });
  if (focus.unplayed) activeFilters.push({ key: 'unplayed', label: t('albums.unplayed', 'Sin escuchar'), clear: () => setFocus({ ...focus, unplayed: false }) });
  if (focus.decade) activeFilters.push({ key: 'decade', label: `${focus.decade}s`, clear: () => setFocus({ ...focus, decade: undefined }) });
  if (focus.genre) activeFilters.push({ key: 'genre', label: focus.genre, clear: () => setFocus({ ...focus, genre: undefined }) });
  if (focus.label) activeFilters.push({ key: 'label', label: `${t('albums.label', 'Sello')}: ${focus.label}`, clear: () => setFocus({ ...focus, label: undefined }) });
  if (focus.mood) activeFilters.push({ key: 'mood', label: focus.mood, clear: () => setFocus({ ...focus, mood: undefined }) });
  if (focus.format) activeFilters.push({ key: 'format', label: focus.format, clear: () => setFocus({ ...focus, format: undefined }) });

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-4 sm:space-y-5 max-w-7xl mx-auto min-w-0 pb-12">
      {/* Compact Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold leading-none">{t('albums.title', 'Álbumes')}</h1>
          <div className="text-xs text-secondary mt-1">
            {albums.length < total ? `${albums.length} / ${total}` : total} {total === 1 ? t('common.albumSingular', 'álbum') : t('common.albums', 'álbumes')}
          </div>
          {loadError && (
            <div role="alert" className="mt-2 inline-flex items-center gap-2 rounded-lg bg-lowq/10 border border-lowq/40 px-3 py-1.5 text-xs text-lowq">
              <span>{loadError}</span>
              <button onClick={loadAlbums} className="underline font-semibold">{t('common.retry', 'Reintentar')}</button>
            </div>
          )}
        </div>
        {viewMode !== 'simple' && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-panel border border-border rounded-full p-0.5 text-[11px] font-medium">
            {([
              ['all', t('sources.all', 'Todos')],
              ['local', t('sources.local', 'Local')],
              ['plex', 'Plex'],
              ['streaming', t('sources.streaming', 'Streaming')],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setSourceFilter(key)}
                className={`px-3 py-1 rounded-full transition ${
                  sourceFilter === key ? 'bg-accent text-white font-semibold' : 'text-secondary hover:text-primary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setFocusOpen(!focusOpen)}
            className={`flex items-center gap-2 px-3.5 min-h-[40px] rounded-xl border text-xs font-semibold transition ${
              focusOpen || activeFilters.length > 0
                ? 'bg-accent text-white border-accent'
                : 'bg-card border-border text-primary hover:bg-elevated'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Focus</span>
            {activeFilters.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-mono leading-none">
                {activeFilters.length}
              </span>
            )}
          </button>
          <select
            aria-label={t('common.sort', 'Ordenar')}
            value={focus.sort || 'recent'}
            onChange={(e) => setFocus({ ...focus, sort: e.target.value })}
            className="bg-card border border-border rounded-xl px-3 min-h-[40px] text-xs text-primary"
          >
            <option value="recent">{t('albums.sortRecent', 'Recientes')}</option>
            <option value="artist">{t('albums.sortArtistAZ', 'Artista (A–Z)')}</option>
            <option value="title">{t('albums.sortTitleAZ', 'Título (A–Z)')}</option>
            <option value="year_desc">{t('albums.sortYearDesc', 'Año (Nuevo)')}</option>
            <option value="year_asc">{t('albums.sortYearAsc', 'Año (Antiguo)')}</option>
            <option value="plays">{t('albums.sortPlays', 'Más escuchados')}</option>
          </select>
        </div>
        )}
      </div>

      {/* Single-line horizontal strip of ACTIVE filters only */}
      {activeFilters.length > 0 && !focusOpen && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {activeFilters.map((f) => (
            <button
              key={f.key}
              onClick={f.clear}
              className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/15 border border-accent/40 text-accent text-xs font-medium hover:bg-accent/25 transition"
            >
              <span>{f.label}</span>
              <X className="w-3 h-3" />
            </button>
          ))}
          <button
            onClick={saveBookmark}
            className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full bg-card border border-border text-xs text-secondary hover:text-primary"
          >
            <BookmarkPlus className="w-3.5 h-3.5" /> {t('albums.bookmark', 'Bookmark')}
          </button>
          <button
            onClick={saveSmartPlaylist}
            className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full bg-accent/15 border border-accent/40 text-xs text-accent font-medium hover:bg-accent/25"
          >
            {t('albums.addSmartPlaylist', '+ Smart Playlist')}
          </button>
          <button
            onClick={clearFocus}
            className="shrink-0 px-2.5 py-1.5 text-xs text-secondary hover:text-primary"
          >
            {t('common.reset', 'Limpiar')}
          </button>
        </div>
      )}

      {/* Focus Drawer / Bottom Sheet on mobile, clean horizontal rows on desktop */}
      {focusOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 md:static md:bg-transparent md:z-auto flex items-end md:block"
          onClick={() => setFocusOpen(false)}
        >
          <div
            className="w-full md:w-auto bg-panel border border-border rounded-t-2xl md:rounded-2xl shadow-2xl md:shadow-none p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:pb-4 space-y-3.5 max-h-[78dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/50 pb-2.5">
              <div className="text-sm font-semibold flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-accent" />
                {t('albums.focusFilters', 'Filtros Focus')}
                {activeFilters.length > 0 && (
                  <span className="text-[11px] text-secondary font-normal">({activeFilters.length} {t('albums.activeCount', 'activos')})</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {activeFilters.length > 0 && (
                  <>
                    <button onClick={saveSmartPlaylist} className="flex items-center gap-1 text-xs text-accent font-medium hover:underline">
                      {t('albums.addSmartPlaylist', '+ Smart Playlist')}
                    </button>
                    <button onClick={saveBookmark} className="flex items-center gap-1 text-xs text-accent hover:underline">
                      <BookmarkPlus className="w-3.5 h-3.5" /> {t('albums.bookmark', 'Bookmark')}
                    </button>
                    <button onClick={clearFocus} className="text-xs text-secondary hover:text-primary">
                      {t('common.reset', 'Limpiar')}
                    </button>
                  </>
                )}
                <button
                  onClick={() => setFocusOpen(false)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-secondary hover:text-primary hover:bg-card"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <FilterRow label={t('albums.quality', 'Calidad')}>
              <Chip active={Boolean(focus.hires)} onClick={() => setFocus({ ...focus, hires: !focus.hires })}>
                {t('albums.hires24', 'Hi-Res 24-bit+')}
              </Chip>
              <Chip active={Boolean(focus.dsd)} onClick={() => setFocus({ ...focus, dsd: !focus.dsd })}>
                {t('albums.dsd', 'DSD')}
              </Chip>
              <Chip active={Boolean(focus.lossless)} onClick={() => setFocus({ ...focus, lossless: !focus.lossless })}>
                {t('albums.lossless', 'Lossless')}
              </Chip>
              <Chip active={Boolean(focus.favorite)} onClick={() => setFocus({ ...focus, favorite: !focus.favorite })}>
                <Heart className="w-3 h-3 inline mr-1" /> {t('albums.favorites', 'Favoritos')}
              </Chip>
              <Chip active={Boolean(focus.unplayed)} onClick={() => setFocus({ ...focus, unplayed: !focus.unplayed })}>
                {t('albums.unplayed', 'Sin escuchar')}
              </Chip>
            </FilterRow>

            {facets.decades.length > 0 && (
              <FilterRow label={t('albums.decade', 'Década')}>
                {facets.decades.slice(0, 8).map((d) => (
                  <Chip
                    key={d.decade}
                    active={focus.decade === String(d.decade)}
                    onClick={() =>
                      setFocus({ ...focus, decade: focus.decade === String(d.decade) ? undefined : String(d.decade) })
                    }
                  >
                    {d.decade}s
                  </Chip>
                ))}
              </FilterRow>
            )}

            {facets.genres.length > 0 && (
              <FilterRow label={t('albums.genre', 'Género')}>
                {facets.genres.slice(0, 14).map((g) => (
                  <Chip
                    key={g.id}
                    active={focus.genre === g.name}
                    onClick={() => setFocus({ ...focus, genre: focus.genre === g.name ? undefined : g.name })}
                  >
                    {g.name}
                  </Chip>
                ))}
              </FilterRow>
            )}

            {(facets.labels || []).length > 0 && (
              <FilterRow label={t('albums.label', 'Sello')}>
                {(facets.labels || []).slice(0, 10).map((lb) => (
                  <Chip
                    key={`lb-${lb.name}`}
                    active={focus.label === lb.name}
                    onClick={() => setFocus({ ...focus, label: focus.label === lb.name ? undefined : lb.name })}
                  >
                    {lb.name}
                  </Chip>
                ))}
                <button
                  type="button"
                  onClick={() => setShowTagHelp((v) => !v)}
                  title="¿Faltan sellos, estilos (moods) o géneros? Hacé clic para ver cómo completarlos gratis ($0)"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-full text-secondary hover:text-accent hover:bg-card shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </FilterRow>
            )}

            {(facets.moods || []).length > 0 ? (
              <FilterRow label={t('albums.style', 'Estilo')}>
                {(facets.moods || []).slice(0, 10).map((m) => (
                  <Chip
                    key={`md-${m.name}`}
                    active={focus.mood === m.name}
                    onClick={() => setFocus({ ...focus, mood: focus.mood === m.name ? undefined : m.name })}
                  >
                    {m.name}
                  </Chip>
                ))}
                <button
                  type="button"
                  onClick={() => setShowTagHelp((v) => !v)}
                  title="¿Faltan sellos, estilos (moods) o géneros? Hacé clic para ver cómo completarlos gratis ($0)"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-full text-secondary hover:text-accent hover:bg-card shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </FilterRow>
            ) : (
              <div className="flex items-center gap-2 text-[11px] text-secondary">
                <span className="font-medium text-primary/70 w-16 shrink-0">{t('albums.style', 'Estilo')}</span>
                <button
                  type="button"
                  onClick={() => setShowTagHelp((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card border border-border/60 hover:border-accent text-secondary hover:text-primary"
                >
                  <HelpCircle className="w-3 h-3 text-accent" /> {t('albums.noMoodsYet', 'Sin moods detectados aún — ¿Cómo completarlos?')}
                </button>
              </div>
            )}

            {(showTagHelp || (facets.moods || []).length === 0) && (
              <div className="bg-card/70 border border-border/60 rounded-xl p-3 text-[11px] text-secondary flex flex-wrap items-center justify-between gap-2.5">
                <p className="max-w-2xl">
                  <strong className="text-primary">{t('albums.missingTagsTitle', '¿Faltan Sellos, Estilos (Moods) o géneros?')}</strong> {t('albums.missingTagsDesc', 'Algunos discos locales tienen tags incompletos. Sonora los completa gratis ($0) desde MusicBrainz y Wikipedia.')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFocusOpen(false);
                    navigate({ view: 'settings' });
                  }}
                  className="px-3 py-1.5 rounded-full bg-accent/15 border border-accent/40 text-accent font-semibold hover:bg-accent/25 shrink-0"
                >
                  {t('albums.enrichLibraryBtn', 'Ir a enriquecer biblioteca ($0)')}
                </button>
              </div>
            )}

            <button
              onClick={() => setFocusOpen(false)}
              className="md:hidden w-full py-2.5 min-h-[44px] rounded-xl bg-accent text-white text-xs font-semibold"
            >
              Ver {total} álbumes
            </button>
          </div>
        </div>
      )}

      {/* Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
        {albums.map((a) => (
          <button
            key={a.id}
            onClick={() => navigate({ view: 'album', id: a.id })}
            className="group text-left space-y-2 min-w-0"
          >
            <div className="aspect-square rounded-md overflow-hidden bg-panel shadow-sm group-hover:shadow-lg transition relative">
              <Artwork src={a.cover_path} alt={a.title} rounded="rounded-md" />
              {a.source && a.source !== 'local' && (
                <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/70 backdrop-blur text-[9px] font-semibold uppercase tracking-wide text-white border border-white/15">
                  {a.source === 'ytmusic' ? 'YT' : a.source === 'music_assistant' ? 'MA' : a.source}
                </span>
              )}
              {a.is_favorite === 1 && (
                <Heart className="w-3.5 h-3.5 text-lowq fill-lowq absolute top-2 right-2 drop-shadow" />
              )}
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

      {albums.length < total && (
        <div className="flex justify-center pt-4">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="px-6 py-2.5 rounded-full bg-card hover:bg-elevated border border-border text-xs font-semibold text-primary transition disabled:opacity-50"
          >
            {loadingMore
              ? t('common.loading', 'Cargando...')
              : `${t('common.loadMore', 'Cargar más')} (${albums.length} / ${total})`}
          </button>
        </div>
      )}
    </div>
  );
};

const FilterRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0">
    <span className="text-[10px] uppercase tracking-wider font-semibold text-secondary w-16 shrink-0">{label}</span>
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 min-w-0 flex-1">{children}</div>
  </div>
);

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active,
  onClick,
  children,
}) => (
  <button
    onClick={onClick}
    className={`shrink-0 px-3 py-1.5 min-h-[34px] rounded-full text-xs font-medium border transition whitespace-nowrap ${
      active
        ? 'bg-accent text-white border-accent'
        : 'bg-canvas/70 text-secondary border-border hover:text-primary hover:border-border-light'
    }`}
  >
    {children}
  </button>
);
