import React, { useEffect, useState } from 'react';
import { Play, Pause, Clock, ListMusic, Tag, Info, X, SlidersHorizontal } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Track, formatTime } from '../types';
import { Artwork, FormatBadge } from '../components/Artwork';

export const TracksView: React.FC = () => {
  const { playAlbumTracks, setTrackDetailId, zones, activeZoneId, zoneControl } = useSonoraStore();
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
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold leading-none">Tracks</h1>
          <div className="text-xs text-secondary mt-1">{total} pistas</div>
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
            <option value="plays">Más escuchados</option>
            <option value="sample_rate">Mayor Sample Rate</option>
            <option value="duration">Mayor duración</option>
            <option value="title">Título (A–Z)</option>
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
  const [genres, setGenres] = useState<any[]>([]);

  useEffect(() => {
    apiGet('/api/genres').then((d) => setGenres(d.genres || [])).catch(() => {});
  }, []);

  return (
    <div className="p-8 space-y-6 max-w-6xl mx-auto">
      <h1 className="font-editorial text-4xl font-semibold">Géneros</h1>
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
            <div className="text-xs text-secondary">{g.album_count} álbumes</div>
          </button>
        ))}
      </div>
    </div>
  );
};

export const PlaylistsView: React.FC = () => {
  const { playAlbumTracks } = useSonoraStore();
  const [playlists, setPlaylists] = useState<any[]>([]);
  const [smartPlaylists, setSmartPlaylists] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);

  const load = () => {
    apiGet('/api/playlists').then(setPlaylists).catch(() => {});
    apiGet('/api/smart-playlists').then((d) => setSmartPlaylists(d?.items || [])).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const createPlaylist = async () => {
    const name = window.prompt('Nombre de la nueva playlist:');
    if (!name?.trim()) return;
    await apiPost('/api/playlists', { name: name.trim() });
    load();
  };

  const deleteSmart = async (id: number) => {
    await fetch(`/api/smart-playlists/${id}`, { method: 'DELETE' });
    if (selected?.isSmart && selected?.playlist?.id === id) setSelected(null);
    load();
  };

  return (
    <div className="p-4 sm:p-8 space-y-6 max-w-6xl mx-auto pb-20">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-editorial text-4xl font-semibold">Playlists</h1>
        <button onClick={createPlaylist} className="px-4 py-2 rounded-full bg-accent text-white text-xs font-semibold">
          Nueva playlist
        </button>
      </div>

      {smartPlaylists.length > 0 && (
        <section className="space-y-3">
          <div className="text-xs uppercase tracking-wider text-accent font-semibold">Smart Playlists (Dinámicas)</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {smartPlaylists.map((sp) => (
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
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="text-sm font-semibold truncate">{sp.name}</div>
                  <div className="text-[11px] text-secondary">{sp.trackCount} tracks en vivo</div>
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
            ))}
          </div>
        </section>
      )}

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
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-2xl font-semibold">{selected.playlist.name}</h2>
                {selected.tracks.length > 0 && (
                  <button
                    onClick={() => playAlbumTracks(selected.tracks.map((t: any) => t.id), 0)}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-accent text-white text-xs font-semibold"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" /> Reproducir
                  </button>
                )}
              </div>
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
            </div>
          ) : (
            <div className="text-xs text-secondary py-12 text-center">Seleccioná una playlist para ver sus temas.</div>
          )}
        </div>
      </div>
    </div>
  );
};

export const HistoryView: React.FC = () => {
  const { playAlbumTracks } = useSonoraStore();
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    apiGet('/api/history').then(setItems).catch(() => {});
  }, []);

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      <h1 className="font-editorial text-4xl font-semibold">Historial</h1>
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
