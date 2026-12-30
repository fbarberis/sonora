import React, { useEffect, useState } from 'react';
import { Play, Pause, Clock, ListMusic, Tag, Info, X, SlidersHorizontal, HelpCircle, Sparkles, Settings } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Track, formatTime } from '../types';
import { Artwork, FormatBadge } from '../components/Artwork';
import { requestPrompt } from '../components/PromptModal';
import { useI18n } from '../i18n/useI18n';

export const TracksView: React.FC = () => {
  const { playAlbumTracks, setTrackDetailId, zones, activeZoneId, zoneControl } = useSonoraStore();
  const { t } = useI18n();
  const activeZone = zones.find((z) => z.id === activeZoneId) || zones[0];
  const [tracks, setTracks] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [formats, setFormats] = useState<Array<{ format: string; count: number }>>([]);
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState<string>('');
  const [hires, setHires] = useState(false);
  const [dsd, setDsd] = useState(false);
  const [lossless, setLossless] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [hasLyrics, setHasLyrics] = useState(false);
  const [minSampleRate, setMinSampleRate] = useState<string>('');
  const [sort, setSort] = useState<string>('plays');
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams();
    p.set('limit', '150');
    p.set('sort', sort);
    if (search.trim()) p.set('search', search.trim());
    if (format) p.set('format', format);
    if (hires) p.set('hires', '1');
    if (dsd) p.set('dsd', '1');
    if (lossless) p.set('lossless', '1');
    if (favorite) p.set('favorite', '1');
    if (hasLyrics) p.set('hasLyrics', '1');
    if (minSampleRate) p.set('minSampleRate', minSampleRate);

    apiGet(`/api/tracks?${p.toString()}`)
      .then((d) => {
        setTracks(d.items || []);
        setTotal(d.total || 0);
        if (Array.isArray(d.formats)) setFormats(d.formats);
      })
      .catch(() => {});
  }, [search, format, hires, dsd, lossless, favorite, hasLyrics, minSampleRate, sort]);

  const ids = tracks.map((t) => t.id);
  const hasFilters = Boolean(format || hires || dsd || lossless || favorite || hasLyrics || minSampleRate);
  const clearFilters = () => {
    setFormat('');
    setHires(false);
    setDsd(false);
    setLossless(false);
    setFavorite(false);
    setHasLyrics(false);
    setMinSampleRate('');
  };

  const activeFilters: Array<{ key: string; label: string; clear: () => void }> = [];
  if (hires) activeFilters.push({ key: 'hires', label: 'Hi-Res 24-bit+', clear: () => setHires(false) });
  if (dsd) activeFilters.push({ key: 'dsd', label: 'DSD', clear: () => setDsd(false) });
  if (lossless) activeFilters.push({ key: 'lossless', label: 'Lossless', clear: () => setLossless(false) });
  if (minSampleRate) activeFilters.push({ key: 'sr', label: `≥ ${Number(minSampleRate) / 1000} kHz`, clear: () => setMinSampleRate('') });
  if (favorite) activeFilters.push({ key: 'fav', label: 'Favoritos', clear: () => setFavorite(false) });
  if (hasLyrics) activeFilters.push({ key: 'lyrics', label: 'Con letras', clear: () => setHasLyrics(false) });
  if (format) activeFilters.push({ key: 'fmt', label: format, clear: () => setFormat('') });

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-4 sm:space-y-5 max-w-6xl mx-auto pb-20 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold leading-none">{t('tracks.title', 'Tracks')}</h1>
          <div className="text-xs text-secondary mt-1">{total} {t('common.tracks', 'tracks')}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar tracks..."
            className="flex-1 sm:flex-none min-w-[140px] bg-card border border-border rounded-xl px-3.5 min-h-[40px] text-xs text-primary outline-none focus:border-accent"
          />
          <button
            onClick={() => setFiltersOpen(!filtersOpen)}
            className={`flex items-center gap-2 px-3.5 min-h-[40px] rounded-xl border text-xs font-semibold transition ${
              filtersOpen || activeFilters.length > 0
                ? 'bg-accent text-white border-accent'
                : 'bg-card border-border text-primary hover:bg-elevated'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filtros</span>
            {activeFilters.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-mono leading-none">
                {activeFilters.length}
              </span>
            )}
          </button>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="bg-card border border-border rounded-xl px-3 min-h-[40px] text-xs text-primary"
          >
            <option value="plays">{t('tracks.sortPlays', 'Más escuchados')}</option>
            <option value="sample_rate">Mayor Sample Rate</option>
            <option value="duration">{t('tracks.sortDuration', 'Mayor duración')}</option>
            <option value="title">{t('tracks.sortTitleAZ', 'Título (A–Z)')}</option>
            <option value="artist">Artista (A–Z)</option>
            <option value="recent">Recientes</option>
          </select>
        </div>
      </div>

      {/* Active filter strip (when panel closed) */}
      {activeFilters.length > 0 && !filtersOpen && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {activeFilters.map((f) => (
            <button
              key={f.key}
              onClick={f.clear}
              className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/15 border border-accent/40 text-accent text-xs font-medium"
            >
              <span>{f.label}</span>
              <X className="w-3 h-3" />
            </button>
          ))}
          <button onClick={clearFilters} className="shrink-0 px-2.5 py-1.5 text-xs text-secondary hover:text-primary">
            Limpiar
          </button>
        </div>
      )}

      {/* Compact Drawer / Bottom Sheet */}
      {filtersOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 md:static md:bg-transparent md:z-auto flex items-end md:block"
          onClick={() => setFiltersOpen(false)}
        >
          <div
            className="w-full md:w-auto bg-panel border border-border rounded-t-2xl md:rounded-2xl shadow-2xl md:shadow-none p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:pb-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border/50 pb-2">
              <div className="text-sm font-semibold flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-accent" /> Filtros de calidad y formato
              </div>
              <div className="flex items-center gap-2">
                {hasFilters && (
                  <button onClick={clearFilters} className="text-xs text-secondary hover:text-primary">
                    Limpiar
                  </button>
                )}
                <button
                  onClick={() => setFiltersOpen(false)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-secondary hover:text-primary hover:bg-card"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-secondary w-16 shrink-0">Calidad</span>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 flex-1">
                <TrackChip active={hires} onClick={() => setHires(!hires)}>Hi-Res 24-bit+</TrackChip>
                <TrackChip active={dsd} onClick={() => setDsd(!dsd)}>DSD</TrackChip>
                <TrackChip active={lossless} onClick={() => setLossless(!lossless)}>Lossless</TrackChip>
                <TrackChip active={minSampleRate === '96000'} onClick={() => setMinSampleRate(minSampleRate === '96000' ? '' : '96000')}>≥ 96 kHz</TrackChip>
                <TrackChip active={minSampleRate === '192000'} onClick={() => setMinSampleRate(minSampleRate === '192000' ? '' : '192000')}>≥ 192 kHz</TrackChip>
                <TrackChip active={favorite} onClick={() => setFavorite(!favorite)}>Favoritos</TrackChip>
                <TrackChip active={hasLyrics} onClick={() => setHasLyrics(!hasLyrics)}>Con letras</TrackChip>
              </div>
            </div>
            {formats.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-secondary w-16 shrink-0">Formato</span>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 flex-1">
                  {formats.slice(0, 8).map((f) => (
                    <TrackChip
                      key={f.format}
                      active={format === f.format}
                      onClick={() => setFormat(format === f.format ? '' : f.format)}
                    >
                      {f.format} ({f.count})
                    </TrackChip>
                  ))}
                </div>
              </div>
            )}
            <button
              onClick={() => setFiltersOpen(false)}
              className="md:hidden w-full py-2.5 min-h-[44px] rounded-xl bg-accent text-white text-xs font-semibold"
            >
              Ver {total} pistas
            </button>
          </div>
        </div>
      )}

      <div className="space-y-1">
        {tracks.map((t, idx) => {
          const isCurrent = activeZone?.currentTrack?.id === t.id;
          const isPlaying = isCurrent && Boolean(activeZone?.isPlaying);
          return (
            <div
              key={t.id}
              onClick={() => (isCurrent ? zoneControl('toggle') : playAlbumTracks(ids, idx))}
              className={`flex items-center gap-3 px-2.5 sm:px-3 py-2 min-h-[54px] rounded-xl border transition cursor-pointer group ${
                isCurrent ? 'bg-accent/10 border-accent/30' : 'border-transparent hover:bg-card'
              }`}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCurrent) zoneControl('toggle');
                  else playAlbumTracks(ids, idx);
                }}
                aria-label={isPlaying ? `Pausar ${t.title}` : `Reproducir ${t.title}`}
                className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border transition active:scale-95 ${
                  isCurrent
                    ? 'bg-accent text-white border-accent shadow'
                    : 'bg-card border-border/60 text-primary group-hover:bg-accent group-hover:text-white group-hover:border-accent'
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
              </button>
              <div className="w-10 h-10 shrink-0">
                <Artwork src={t.cover_path} alt={t.title} />
              </div>
              <div className="min-w-0 flex-1">
                <div className={`text-xs font-semibold truncate ${isCurrent ? 'text-accent' : 'group-hover:text-accent'}`}>
                  {t.title}
                </div>
                <div className="text-[11px] text-secondary truncate">{t.artist_name} · {t.album_title}</div>
              </div>
              <span className="hidden lg:inline text-[10px] font-mono text-secondary">
                {t.sample_rate ? `${(t.sample_rate / 1000).toFixed(1)} kHz` : ''}{t.bit_depth ? ` · ${t.bit_depth}-bit` : ''}
              </span>
              <span className="hidden sm:inline-flex">
                <FormatBadge label={t.format_summary} isDsd={t.is_dsd} isHires={t.is_hires} />
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setTrackDetailId(t.id);
                }}
                title="Info, letra y recomendaciones"
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-secondary hover:text-primary hover:bg-panel opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition shrink-0"
              >
                <Info className="w-4 h-4" />
              </button>
              <span className="hidden sm:inline text-[11px] font-mono text-secondary w-12 text-right">{formatTime(t.duration_sec)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const TrackChip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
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

export const GenresView: React.FC = () => {
  const { setFocus, navigate } = useSonoraStore();
  const { t } = useI18n();
  const [genres, setGenres] = useState<any[]>([]);

  useEffect(() => {
    apiGet('/api/genres').then((d) => setGenres(d.genres || [])).catch(() => {});
  }, []);

  return (
    <div className="p-8 space-y-6 max-w-6xl mx-auto">
      <h1 className="font-editorial text-4xl font-semibold">{t('genres.title', 'Géneros')}</h1>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
        {genres.map((g) => (
          <button
            key={g.id}
            onClick={() => {
              setFocus({ genre: g.name, sort: 'recent' });
              navigate({ view: 'albums' });
            }}
            className="bg-card hover:bg-elevated border border-border/50 rounded-2xl p-5 text-left transition"
          >
            <Tag className="w-4 h-4 text-accent mb-2" />
            <div className="font-editorial text-2xl font-semibold truncate">{g.name}</div>
            <div className="text-xs text-secondary">{g.album_count} {t('common.albums', 'álbumes')}</div>
          </button>
        ))}
      </div>
    </div>
  );
};

export const PlaylistsView: React.FC = () => {
  const { playAlbumTracks, navigate } = useSonoraStore();
  const { t } = useI18n();
  const [playlists, setPlaylists] = useState<any[]>([]);
  const [smartPlaylists, setSmartPlaylists] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [showTagTip, setShowTagTip] = useState(false);
  const [spName, setSpName] = useState('');
  const [spRules, setSpRules] = useState<Record<string, any>>({ hires: true });
  const [plNotice, setPlNotice] = useState('');
  const [facets, setFacets] = useState<{ genres: any[]; decades: any[]; labels: any[]; moods: any[] }>({
    genres: [],
    decades: [],
    labels: [],
    moods: [],
  });

  const load = () => {
    apiGet('/api/playlists').then(setPlaylists).catch(() => {});
    apiGet('/api/smart-playlists').then((d) => setSmartPlaylists(d?.items || [])).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!creatorOpen) return;
    apiGet('/api/genres')
      .then((d) => {
        if (d) {
          setFacets({
            genres: d.genres || [],
            decades: d.decades || [],
            labels: d.labels || [],
            moods: d.moods || [],
          });
        }
      })
      .catch(() => {});
  }, [creatorOpen]);

  const createPlaylist = async () => {
    const name = await requestPrompt({
      title: t('playlists.newPlaylist', 'Nueva playlist'),
      placeholder: t('playlists.newPlaylistPlaceholder', 'Ej: Favoritos de la noche'),
      confirmLabel: t('playlists.createPlaylistBtn', 'Crear playlist'),
    });
    if (!name) return;
    try {
      await apiPost('/api/playlists', { name });
      setPlNotice(`Playlist "${name}" ✓`);
      setTimeout(() => setPlNotice(''), 3000);
      load();
    } catch {
      setPlNotice(t('playlists.duplicateNotice', 'No se pudo crear (¿ya existe una playlist con ese nombre?).'));
      setTimeout(() => setPlNotice(''), 4000);
    }
  };

  const createSmartPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spName.trim()) return;
    await apiPost('/api/smart-playlists', { name: spName.trim(), rules: spRules });
    setSpName('');
    setSpRules({ hires: true });
    setCreatorOpen(false);
    load();
  };

  const deleteSmart = async (id: number) => {
    await fetch(`/api/smart-playlists/${id}`, { method: 'DELETE' });
    if (selected?.isSmart && selected?.playlist?.id === id) setSelected(null);
    load();
  };

  const ruleBadges = (rules: Record<string, any> = {}): string[] => {
    const out: string[] = [];
    if (rules.hires) out.push('Hi-Res');
    if (rules.dsd) out.push('DSD');
    if (rules.lossless) out.push('Lossless');
    if (rules.favorite) out.push('Favoritos');
    if (rules.unplayed) out.push('Sin escuchar');
    if (rules.format) out.push(String(rules.format));
    if (rules.decade) out.push(`${rules.decade}s`);
    if (rules.genre) out.push(`Género: ${rules.genre}`);
    if (rules.label) out.push(`Sello: ${rules.label}`);
    if (rules.mood) out.push(`Mood: ${rules.mood}`);
    return out;
  };

  return (
    <div className="p-4 sm:p-8 space-y-6 max-w-6xl mx-auto pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-editorial text-4xl font-semibold">{t('playlists.title', 'Playlists')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setCreatorOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent/15 border border-accent/40 text-accent text-xs font-semibold hover:bg-accent/25 transition"
          >
            <Sparkles className="w-3.5 h-3.5" /> {t('playlists.newSmartPlaylist', '+ Nueva Smart Playlist')}
          </button>
          <button onClick={createPlaylist} className="px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold">
            {t('playlists.newPlaylist', 'Nueva playlist')}
          </button>
        </div>
      </div>

      {plNotice && (
        <div className="bg-panel border border-border/60 rounded-xl px-4 py-2.5 text-xs text-primary">
          {plNotice}
        </div>
      )}

      {creatorOpen && (
        <form
          onSubmit={createSmartPlaylist}
          className="bg-panel border border-accent/40 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-accent" /> {t('playlists.createSmartTitle', 'Crear Smart Playlist dinámica')}
              </h2>
              <p className="text-[11px] text-secondary mt-0.5">
                {t('playlists.createSmartSub', 'Se actualiza sola cada vez que sumás música nueva que cumpla estas reglas. 100% local ($0).')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCreatorOpen(false)}
              className="p-1.5 rounded-lg text-secondary hover:text-primary hover:bg-card"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <input
            value={spName}
            onChange={(e) => setSpName(e.target.value)}
            placeholder={t('playlists.smartNamePlaceholder', 'Nombre (ej: Jazz en Hi-Res, Clásicos de los 70)')}
            className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2.5 text-xs text-primary outline-none focus:border-accent"
          />

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['hires', t('albums.hires24', 'Hi-Res 24-bit+')],
                ['dsd', t('albums.dsd', 'DSD')],
                ['lossless', t('albums.lossless', 'Lossless')],
                ['favorite', t('albums.favorites', 'Favoritos')],
                ['unplayed', t('albums.unplayed', 'Sin escuchar')],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSpRules((r) => ({ ...r, [key]: !r[key] }))}
                className={`px-3 py-1.5 rounded-full text-xs border transition ${
                  spRules[key]
                    ? 'bg-accent text-white border-accent font-medium'
                    : 'bg-card text-secondary border-border hover:text-primary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <select
              value={spRules.genre || ''}
              onChange={(e) => setSpRules((r) => ({ ...r, genre: e.target.value || undefined }))}
              className="bg-canvas border border-border rounded-xl px-3 py-2 text-primary"
            >
              <option value="">{t('playlists.anyGenre', 'Cualquier género')}</option>
              {facets.genres.map((g) => (
                <option key={g.id ?? g.name} value={g.name}>{g.name}</option>
              ))}
            </select>
            <select
              value={spRules.decade || ''}
              onChange={(e) => setSpRules((r) => ({ ...r, decade: e.target.value || undefined }))}
              className="bg-canvas border border-border rounded-xl px-3 py-2 text-primary"
            >
              <option value="">{t('playlists.anyDecade', 'Cualquier década')}</option>
              {facets.decades.map((d) => (
                <option key={d.decade} value={String(d.decade)}>{d.decade}s</option>
              ))}
            </select>
            <select
              value={spRules.label || ''}
              onChange={(e) => setSpRules((r) => ({ ...r, label: e.target.value || undefined }))}
              className="bg-canvas border border-border rounded-xl px-3 py-2 text-primary"
            >
              <option value="">{t('playlists.anyLabel', 'Cualquier sello')}</option>
              {facets.labels.map((lb) => (
                <option key={lb.name} value={lb.name}>{lb.name}</option>
              ))}
            </select>
            <select
              value={spRules.mood || ''}
              onChange={(e) => setSpRules((r) => ({ ...r, mood: e.target.value || undefined }))}
              className="bg-canvas border border-border rounded-xl px-3 py-2 text-primary"
            >
              <option value="">{t('playlists.anyMood', 'Cualquier estilo / mood')}</option>
              {facets.moods.map((m) => (
                <option key={m.name} value={m.name}>{m.name}</option>
              ))}
            </select>
          </div>

          <div className="bg-card/70 border border-border/60 rounded-xl p-3.5 text-[11px] text-secondary flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 max-w-2xl">
              <div className="font-semibold text-primary flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-accent shrink-0" />
                {t('playlists.missingTagsTitle', '¿Por qué faltan Sellos, Moods o géneros?')}
              </div>
              <p>
                {t('playlists.missingTagsDesc', 'Muchos archivos locales no traen tags de sello, año o estilo (mood). Podés completarlos gratis ($0) en 1 clic desde Settings → Centro de Metadata (MusicBrainz, Wikipedia y reseñas IA locales).')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ view: 'settings' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-panel border border-border hover:border-accent text-xs font-medium text-primary shrink-0"
            >
              <Settings className="w-3.5 h-3.5 text-accent" /> {t('playlists.goCompleteTags', 'Ir a completar tags ($0)')}
            </button>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreatorOpen(false)}
              className="px-4 py-2 rounded-full border border-border text-xs text-secondary hover:text-primary"
            >
              {t('common.cancel', 'Cancelar')}
            </button>
            <button
              type="submit"
              disabled={!spName.trim()}
              className="px-5 py-2 rounded-full bg-accent text-white text-xs font-semibold disabled:opacity-45"
            >
              {t('playlists.saveSmartBtn', 'Guardar Smart Playlist')}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-accent font-semibold">
              {t('playlists.smartSectionTitle', 'Smart Playlists (Dinámicas)')}
              <button
                type="button"
                onClick={() => setShowTagTip((v) => !v)}
                title={t('playlists.tagTipBanner', 'Los filtros de Hi-Res, Lossless, Favoritos y Sin escuchar funcionan siempre. Para filtrar por Sello o Mood en archivos con tags incompletos, corré el enriquecimiento gratuito ($0) desde Settings.')}
                className="text-secondary hover:text-accent"
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-secondary mt-0.5">
              {t('playlists.smartSectionSub', 'Se recalculan automáticamente al agregar discos nuevos.')}
            </p>
          </div>
        </div>

        {showTagTip && (
          <div className="bg-panel border border-border/60 rounded-xl p-3.5 text-[11px] text-secondary flex flex-wrap items-center justify-between gap-3">
            <span>
              {t('playlists.tagTipBanner', 'Los filtros de Hi-Res, Lossless, Favoritos y Sin escuchar funcionan siempre. Para filtrar por Sello o Mood en archivos con tags incompletos, corré el enriquecimiento gratuito ($0) desde Settings.')}
            </span>
            <button
              type="button"
              onClick={() => navigate({ view: 'settings' })}
              className="px-3 py-1.5 rounded-full bg-card border border-border hover:border-accent text-primary font-medium shrink-0"
            >
              {t('playlists.goCompleteTags', 'Ir a completar tags ($0)')}
            </button>
          </div>
        )}

        {smartPlaylists.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {smartPlaylists.map((sp) => {
              const badges = ruleBadges(sp.rules);
              return (
                <div
                  key={sp.id}
                  className="bg-card/70 border border-accent/30 rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <button
                    onClick={() =>
                      apiGet(`/api/smart-playlists/${sp.id}/tracks`).then((d) =>
                        setSelected({ ...d, isSmart: true })
                      )
                    }
                    className="min-w-0 flex-1 text-left space-y-1.5"
                  >
                    <div className="text-sm font-semibold truncate">{sp.name}</div>
                    <div className="text-[11px] text-secondary">{sp.trackCount} {t('playlists.liveTracks', 'tracks en vivo')}</div>
                    {badges.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {badges.slice(0, 4).map((b) => (
                          <span
                            key={b}
                            className="px-2 py-0.5 rounded-full bg-accent/10 border border-accent/25 text-[10px] text-accent"
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() =>
                        apiGet(`/api/smart-playlists/${sp.id}/tracks`).then((d) => {
                          if (d?.tracks?.length) playAlbumTracks(d.tracks.map((t: any) => t.id), 0);
                        })
                      }
                      className="w-9 h-9 rounded-full bg-accent text-white flex items-center justify-center"
                      title="Reproducir"
                    >
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </button>
                    <button
                      onClick={() => deleteSmart(sp.id)}
                      className="px-2 py-1 text-[11px] text-secondary hover:text-lowq"
                      title="Eliminar Smart Playlist"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-card/40 border border-dashed border-border/60 rounded-xl p-4 text-xs text-secondary">
            Todavía no hay Smart Playlists. Tocá <strong>+ Nueva Smart Playlist</strong> arriba para crear una.
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-2">
          {playlists.map((p) => (
            <button
              key={p.id}
              onClick={() => apiGet(`/api/playlists/${p.id}`).then(setSelected)}
              className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left ${
                selected?.playlist?.id === p.id ? 'bg-card border-accent' : 'bg-card/50 border-border/50 hover:bg-card'
              }`}
            >
              <ListMusic className="w-4 h-4 text-accent shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{p.name}</div>
                <div className="text-[11px] text-secondary">{p.track_count} tracks</div>
              </div>
            </button>
          ))}
        </div>

        <div className="md:col-span-2 bg-card/50 border border-border/50 rounded-2xl p-5">
          {selected ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial text-2xl font-semibold">{selected.playlist.name}</h2>
                <div className="flex items-center gap-1.5">
                  <a
                    href={
                      selected.isSmart
                        ? `/api/smart-playlists/${selected.playlist.id}/export?format=m3u`
                        : `/api/playlists/${selected.playlist.id}/export?format=m3u`
                    }
                    className="px-2.5 py-1.5 rounded-full bg-card border border-border hover:border-accent text-[11px] font-medium"
                  >
                    .M3U8
                  </a>
                  <a
                    href={
                      selected.isSmart
                        ? `/api/smart-playlists/${selected.playlist.id}/export?format=csv`
                        : `/api/playlists/${selected.playlist.id}/export?format=csv`
                    }
                    className="px-2.5 py-1.5 rounded-full bg-card border border-border hover:border-accent text-[11px] font-medium"
                  >
                    .CSV
                  </a>
                  {selected.tracks.length > 0 && (
                    <button
                      onClick={() => playAlbumTracks(selected.tracks.map((t: any) => t.id), 0)}
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent text-white text-xs font-semibold"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Reproducir
                    </button>
                  )}
                </div>
              </div>
              {selected.tracks.length === 0 && selected.isSmart ? (
                <div className="bg-panel/80 border border-border/60 rounded-xl p-5 text-center space-y-3">
                  <p className="text-xs text-secondary max-w-md mx-auto">
                    {t('playlists.emptySmartTracks', 'Todavía no hay temas que coincidan con esta lista. Si filtrás por Sello o Mood, es posible que tus archivos tengan tags incompletos.')}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate({ view: 'settings' })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent/15 border border-accent/40 text-accent text-xs font-semibold hover:bg-accent/25"
                  >
                    <Settings className="w-3.5 h-3.5" /> {t('playlists.completeTagsBtn', 'Completar tags gratis ($0) en Settings')}
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  {selected.tracks.map((t: any, i: number) => (
                    <div
                      key={t.id}
                      onClick={() => playAlbumTracks(selected.tracks.map((x: any) => x.id), i)}
                      className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-panel cursor-pointer text-xs"
                    >
                      <span className="truncate">{t.title} — <span className="text-secondary">{t.artist_name}</span></span>
                      <span className="font-mono text-secondary">{formatTime(t.duration_sec)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-secondary py-12 text-center">{t('playlists.selectPlaylistHint', 'Seleccioná una playlist para ver sus temas.')}</div>
          )}
        </div>
      </div>
    </div>
  );
};

export const HistoryView: React.FC = () => {
  const { playAlbumTracks } = useSonoraStore();
  const { t } = useI18n();
  const [items, setItems] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    apiGet('/api/history').then(setItems).catch(() => {});
    apiGet('/api/stats/listening').then(setStats).catch(() => {});
  }, []);

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      <h1 className="font-editorial text-4xl font-semibold">{t('history.title', 'Historial')}</h1>
      {stats && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-card border border-border/50 rounded-2xl p-4">
            <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">Reproducciones</div>
            <div className="font-editorial text-3xl font-semibold mt-1">{stats.totalPlays}</div>
          </div>
          <div className="bg-card border border-border/50 rounded-2xl p-4">
            <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">Horas escuchadas</div>
            <div className="font-editorial text-3xl font-semibold mt-1">{stats.totalHours} h</div>
          </div>
          <div className="bg-card border border-border/50 rounded-2xl p-4">
            <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">Top Artista</div>
            <div className="text-sm font-semibold mt-2 truncate">{stats.topArtists?.[0]?.name || '—'}</div>
            <div className="text-[11px] text-secondary">{stats.topArtists?.[0]?.plays || 0} plays</div>
          </div>
          <div className="bg-card border border-border/50 rounded-2xl p-4">
            <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">Biblioteca Lossless</div>
            <div className="text-xs font-mono mt-2 space-y-0.5 text-primary/90">
              <div>DSD: {stats.formatBreakdown?.dsd || 0} · Hi-Res: {stats.formatBreakdown?.hires || 0}</div>
              <div>Lossless: {stats.formatBreakdown?.lossless || 0} · Lossy: {stats.formatBreakdown?.lossy || 0}</div>
            </div>
          </div>
        </section>
      )}
      <div className="space-y-1">
        {items.map((h) => (
          <div
            key={h.id}
            onClick={() => playAlbumTracks([h.track_id], 0)}
            className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-card cursor-pointer"
          >
            <div className="w-10 h-10 shrink-0">
              <Artwork src={h.cover_path} alt={h.title} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">{h.title}</div>
              <div className="text-[11px] text-secondary truncate">{h.artist_name} · {h.album_title}</div>
            </div>
            <div className="text-[11px] text-secondary flex items-center gap-1">
              <Clock className="w-3 h-3" /> {h.played_at}
            </div>
          </div>
        ))}
        {items.length === 0 && <div className="text-xs text-secondary">Sin reproducciones recientes todavía.</div>}
      </div>
    </div>
  );
};
