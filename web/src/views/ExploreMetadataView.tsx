import React, { useEffect, useState } from 'react';
import { ArrowLeft, Disc3, Search, User, Building2, Music2 } from 'lucide-react';
import { apiGet } from '../api';
import { useSonoraStore } from '../store';
import { Artwork, FormatBadge } from '../components/Artwork';
import { useI18n } from '../i18n/useI18n';

type ExploreTab = 'Composer' | 'Production' | 'Performer' | 'Conductor' | 'Ensemble' | 'labels';

const TABS: Array<{ id: ExploreTab; label: string }> = [
  { id: 'Composer', label: 'Compositores y Autores' },
  { id: 'Production', label: 'Productores e Ingeniería' },
  { id: 'Performer', label: 'Músicos e Intérpretes' },
  { id: 'Conductor', label: 'Dirección' },
  { id: 'Ensemble', label: 'Ensambles' },
  { id: 'labels', label: 'Sellos Discográficos' },
];

export const ExploreMetadataView: React.FC = () => {
  const { navigate, metadataVersion } = useSonoraStore();
  const { t } = useI18n();
  const [tab, setTab] = useState<ExploreTab>('Composer');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [credits, setCredits] = useState<any[]>([]);
  const [creditsTotal, setCreditsTotal] = useState(0);
  const [topRoles, setTopRoles] = useState<Array<{ role_name: string; person_count: number }>>([]);
  const [labels, setLabels] = useState<any[]>([]);
  const [labelsTotal, setLabelsTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const PAGE_SIZE = 120;

  useEffect(() => {
    setRoleFilter('');
  }, [tab]);

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => {
      if (tab === 'labels') {
        const p = new URLSearchParams();
        p.set('limit', String(PAGE_SIZE));
        p.set('offset', '0');
        if (search.trim()) p.set('search', search.trim());
        apiGet(`/api/explore/labels?${p.toString()}`)
          .then((d) => {
            setLabels(d.items || []);
            setLabelsTotal(d.total ?? (d.items?.length || 0));
          })
          .catch(() => {
            setLabels([]);
            setLabelsTotal(0);
          })
          .finally(() => setLoading(false));
      } else {
        const p = new URLSearchParams();
        p.set('category', tab);
        p.set('limit', String(PAGE_SIZE));
        p.set('offset', '0');
        if (roleFilter) p.set('role', roleFilter);
        if (search.trim()) p.set('search', search.trim());
        apiGet(`/api/explore/credits?${p.toString()}`)
          .then((d) => {
            setCredits(d.items || []);
            setCreditsTotal(d.total ?? (d.items?.length || 0));
            setTopRoles(d.topRoles || []);
          })
          .catch(() => {
            setCredits([]);
            setCreditsTotal(0);
            setTopRoles([]);
          })
          .finally(() => setLoading(false));
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [tab, search, roleFilter, metadataVersion]);

  const loadMoreExplore = () => {
    if (loadingMore) return;
    setLoadingMore(true);
    if (tab === 'labels') {
      const p = new URLSearchParams();
      p.set('limit', String(PAGE_SIZE));
      p.set('offset', String(labels.length));
      if (search.trim()) p.set('search', search.trim());
      apiGet(`/api/explore/labels?${p.toString()}`)
        .then((d) => {
          setLabels((prev) => [...prev, ...(d.items || [])]);
          setLabelsTotal(d.total ?? labelsTotal);
        })
        .catch(() => {})
        .finally(() => setLoadingMore(false));
    } else {
      const p = new URLSearchParams();
      p.set('category', tab);
      p.set('limit', String(PAGE_SIZE));
      p.set('offset', String(credits.length));
      if (roleFilter) p.set('role', roleFilter);
      if (search.trim()) p.set('search', search.trim());
      apiGet(`/api/explore/credits?${p.toString()}`)
        .then((d) => {
          setCredits((prev) => [...prev, ...(d.items || [])]);
          setCreditsTotal(d.total ?? creditsTotal);
        })
        .catch(() => {})
        .finally(() => setLoadingMore(false));
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6 max-w-7xl mx-auto pb-20 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <div className="text-[11px] sm:text-xs uppercase tracking-[0.2em] text-accent font-semibold">{t('explore.metadataGraph', 'Grafo de Metadatos')}</div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold mt-0.5 break-words">{t('explore.title', 'Créditos y Sellos')}</h1>
          <div className="text-xs text-secondary mt-1 break-words">
            {t('explore.subtitle', 'Explorá tu biblioteca por compositores, productores, ingenieros, músicos y sellos discográficos.')}
          </div>
        </div>

        <div className="flex items-center gap-2 bg-card border border-border rounded-full px-3.5 py-2 w-full sm:w-auto">
          <Search className="w-4 h-4 text-secondary shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'labels' ? t('explore.filterLabels', 'Filtrar sellos...') : t('explore.searchPersonOrRole', 'Buscar persona o rol...')}
            className="bg-transparent outline-none text-xs text-primary flex-1 sm:w-48 min-w-0"
          />
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {TABS.map((item) => {
          const tabLabelMap: Record<ExploreTab, string> = {
            Composer: t('explore.tabComposers', 'Compositores y Autores'),
            Production: t('explore.tabProduction', 'Productores e Ingeniería'),
            Performer: t('explore.tabPerformers', 'Músicos e Intérpretes'),
            Conductor: t('explore.tabConductors', 'Dirección'),
            Ensemble: t('explore.tabEnsembles', 'Ensambles'),
            labels: t('explore.tabLabels', 'Sellos Discográficos'),
          };
          return (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
              tab === item.id
                ? 'bg-accent text-white border-accent'
                : 'bg-card text-secondary border-border hover:text-primary hover:bg-elevated'
            }`}
          >
            {tabLabelMap[item.id] || item.label}
          </button>
          );
        })}
      </div>

      {/* Top role quick filters */}
      {tab !== 'labels' && topRoles.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setRoleFilter('')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
              !roleFilter ? 'bg-accent/20 text-accent border-accent/40' : 'bg-panel text-secondary border-border hover:text-primary'
            }`}
          >
            Todos los roles
          </button>
          {topRoles.map((r) => (
            <button
              key={r.role_name}
              onClick={() => setRoleFilter(roleFilter === r.role_name ? '' : r.role_name)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                roleFilter === r.role_name
                  ? 'bg-accent text-white border-accent'
                  : 'bg-panel text-secondary border-border hover:text-primary'
              }`}
            >
              {r.role_name} ({r.person_count})
            </button>
          ))}
        </div>
      )}

      {loading && <div className="text-xs text-secondary py-6">Cargando...</div>}

      {!loading && tab !== 'labels' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {credits.map((c) => {
            const initials = String(c.person_name || '?')
              .split(/\s+/)
              .slice(0, 2)
              .map((w: string) => w[0])
              .join('')
              .toUpperCase();
            return (
              <button
                key={c.person_name}
                onClick={() => navigate({ view: 'credit', name: c.person_name })}
                className="flex items-center gap-3 p-3 rounded-xl bg-card/70 hover:bg-card border border-border/50 hover:border-accent/40 text-left transition group"
              >
                <div className="w-12 h-12 shrink-0 rounded-full overflow-hidden bg-panel border border-border/60 flex items-center justify-center text-xs font-semibold text-accent">
                  {c.image_path ? (
                    <Artwork src={c.image_path} alt="" rounded="rounded-full" className="w-full h-full object-cover" />
                  ) : (
                    initials || <User className="w-4 h-4 text-secondary" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate group-hover:text-accent">{c.person_name}</div>
                  <div className="text-[11px] text-secondary truncate">{c.roles}</div>
                  <div className="text-[10px] text-accent mt-0.5 font-mono">
                    {c.album_count} {c.album_count === 1 ? 'álbum' : 'álbumes'} · {c.credit_count} créditos
                  </div>
                </div>
              </button>
            );
          })}
          {credits.length === 0 && (
            <div className="col-span-full text-center text-xs text-secondary py-12">
              No se encontraron créditos para este filtro. Probá enriquecer álbumes con MusicBrainz desde la ficha de cada disco.
            </div>
          )}
        </div>
      )}

      {!loading && tab === 'labels' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {labels.map((lb) => (
            <button
              key={lb.name}
              onClick={() => navigate({ view: 'label', name: lb.name })}
              className="flex items-center gap-3 p-3 rounded-xl bg-card/70 hover:bg-card border border-border/50 hover:border-accent/40 text-left transition group"
            >
              <div className="w-14 h-14 shrink-0 rounded-lg overflow-hidden bg-panel border border-border/50 flex items-center justify-center">
                {lb.sample_cover ? (
                  <Artwork src={lb.sample_cover} alt={lb.name} />
                ) : (
                  <Building2 className="w-5 h-5 text-secondary opacity-50" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate group-hover:text-accent">{lb.name}</div>
                <div className="text-[11px] text-secondary mt-0.5">
                  {lb.album_count} {lb.album_count === 1 ? 'álbum' : 'álbumes'} · {lb.artist_count} artistas
                </div>
                {lb.year_min && lb.year_max && (
                  <div className="text-[10px] font-mono text-secondary mt-0.5">
                    {lb.year_min === lb.year_max ? lb.year_min : `${lb.year_min}–${lb.year_max}`}
                  </div>
                )}
              </div>
            </button>
          ))}
          {labels.length === 0 && (
            <div className="col-span-full text-center text-xs text-secondary py-12">
              No se encontraron sellos discográficos todavía.
            </div>
          )}
        </div>
      )}

      {!loading && ((tab === 'labels' && labels.length < labelsTotal) || (tab !== 'labels' && credits.length < creditsTotal)) && (
        <div className="flex justify-center pt-4">
          <button
            type="button"
            onClick={loadMoreExplore}
            disabled={loadingMore}
            className="px-6 py-2.5 rounded-full bg-card hover:bg-elevated border border-border text-xs font-semibold text-primary transition disabled:opacity-50"
          >
            {loadingMore
              ? t('common.loading', 'Cargando...')
              : `${t('common.loadMore', 'Cargar más')} (${tab === 'labels' ? `${labels.length} / ${labelsTotal}` : `${credits.length} / ${creditsTotal}`})`}
          </button>
        </div>
      )}
    </div>
  );
};

export const LabelDetailView: React.FC<{ name: string }> = ({ name }) => {
  const { navigate, goBack, setFocus } = useSonoraStore();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    setData(null);
    apiGet(`/api/labels/${encodeURIComponent(name)}`)
      .then(setData)
      .catch(() => setError('No se encontró este sello en tu biblioteca.'));
  }, [name]);

  if (error) {
    return (
      <div className="p-8 space-y-4 max-w-6xl mx-auto">
        <button onClick={goBack} className="flex items-center gap-1 text-xs text-secondary hover:text-primary">
          <ArrowLeft className="w-3.5 h-3.5" /> Volver
        </button>
        <div className="text-sm text-secondary">{error}</div>
      </div>
    );
  }

  if (!data) return <div className="p-8 text-sm text-secondary">Cargando sello...</div>;

  const { label, albums = [], artists = [], keyCredits = [], genres = [], yearRange } = data;

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8 max-w-6xl mx-auto pb-20 min-w-0">
      <button onClick={goBack} className="flex items-center gap-1 text-xs text-secondary hover:text-primary">
        <ArrowLeft className="w-3.5 h-3.5" /> Volver
      </button>

      {/* Hero */}
      <div className="flex flex-wrap items-start justify-between gap-6 border-b border-border/50 pb-6">
        <div className="space-y-2">
          <div className="text-xs uppercase tracking-[0.2em] text-accent font-semibold flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" /> Sello Discográfico
          </div>
          <h1 className="font-editorial text-5xl font-semibold">{label}</h1>
          <div className="text-xs text-secondary flex flex-wrap gap-3">
            <span>{albums.length} álbumes</span>
            <span>· {artists.length} artistas</span>
            {yearRange && (
              <span>
                · {yearRange.min === yearRange.max ? yearRange.min : `${yearRange.min}–${yearRange.max}`}
              </span>
            )}
          </div>
          {genres.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-2">
              {genres.map((g: any) => (
                <button
                  key={g.name}
                  onClick={() => {
                    setFocus({ genre: g.name, sort: 'recent' });
                    navigate({ view: 'albums' });
                  }}
                  className="px-2.5 py-1 rounded-full bg-panel border border-border hover:border-accent text-[11px] text-secondary hover:text-primary"
                >
                  {g.name} ({g.album_count})
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          onClick={() => {
            setFocus({ label, sort: 'year_desc' });
            navigate({ view: 'albums' });
          }}
          className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
        >
          Ver en Focus
        </button>
      </div>

      {/* Artists */}
      {artists.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl font-semibold flex items-center gap-2">
            <User className="w-5 h-5 text-accent" /> Artistas en {label}
          </h2>
          <div className="flex flex-wrap gap-3">
            {artists.map((ar: any) => (
              <button
                key={ar.id}
                onClick={() => navigate({ view: 'artist', id: ar.id })}
                className="flex items-center gap-2.5 pr-4 pl-1.5 py-1.5 rounded-full bg-card hover:bg-elevated border border-border/50 transition"
              >
                <div className="w-8 h-8 rounded-full overflow-hidden bg-panel flex items-center justify-center shrink-0">
                  {ar.image_path ? (
                    <img src={ar.image_path} alt={ar.name} className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-3.5 h-3.5 text-secondary opacity-50" />
                  )}
                </div>
                <span className="text-xs font-medium">{ar.name}</span>
                <span className="text-[10px] font-mono text-secondary">{ar.album_count}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Key Credits */}
      {keyCredits.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl font-semibold flex items-center gap-2">
            <Music2 className="w-5 h-5 text-accent" /> Productores, compositores y colaboradores frecuentes
          </h2>
          <div className="flex flex-wrap gap-2">
            {keyCredits.map((c: any) => (
              <button
                key={c.person_name}
                onClick={() => navigate({ view: 'credit', name: c.person_name })}
                className="px-3 py-1.5 rounded-full bg-card hover:bg-elevated border border-border/50 text-xs transition"
              >
                <span className="font-semibold text-primary hover:text-accent">{c.person_name}</span>{' '}
                <span className="text-secondary text-[11px]">· {c.roles}</span>{' '}
                <span className="text-accent text-[10px] font-mono">({c.album_count})</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Albums */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl font-semibold flex items-center gap-2">
          <Disc3 className="w-5 h-5 text-accent" /> Álbumes ({albums.length})
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-5">
          {albums.map((a: any) => (
            <button key={a.id} onClick={() => navigate({ view: 'album', id: a.id })} className="text-left group space-y-2">
              <div className="aspect-square rounded-xl overflow-hidden bg-card relative">
                <Artwork src={a.cover_path} alt={a.title} />
                <div className="absolute bottom-2 left-2">
                  <FormatBadge label={a.format_summary} isDsd={a.is_dsd} isHires={a.is_hires} />
                </div>
              </div>
              <div className="text-xs font-semibold truncate group-hover:text-accent">{a.title}</div>
              <div className="text-[11px] text-secondary truncate">
                {a.album_artist} {a.year ? `· ${a.year}` : ''}
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
