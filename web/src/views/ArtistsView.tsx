import React, { useEffect, useState } from 'react';
import { ArrowLeft, Sparkles, User } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Artist } from '../types';
import { Artwork, FormatBadge, resolveArtworkUrl } from '../components/Artwork';
import { useI18n } from '../i18n/useI18n';
import { formatCount } from '../utils/plural';

const ALPHABET = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

function getArtistBucket(name: string): string {
  const clean = (name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
  const ch = clean.charAt(0);
  return ch >= 'A' && ch <= 'Z' ? ch : '#';
}

export const ArtistsView: React.FC = () => {
  const { navigate, metadataVersion } = useSonoraStore();
  const { t } = useI18n();
  const [artists, setArtists] = useState<Artist[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'local' | 'plex' | 'streaming'>('all');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadArtists = () => {
    setLoadError(null);
    const p = new URLSearchParams();
    p.set('limit', '2000');
    if (debouncedSearch) p.set('search', debouncedSearch);
    if (sourceFilter !== 'all') p.set('source', sourceFilter);
    apiGet(`/api/artists?${p.toString()}`)
      .then((d) => setArtists(d.items || []))
      .catch((err: any) => setLoadError(err?.message || 'No se pudieron cargar los artistas.'));
  };

  useEffect(() => {
    loadArtists();
  }, [debouncedSearch, sourceFilter, metadataVersion]);

  const grouped = React.useMemo(() => {
    const map = new Map<string, Artist[]>();
    for (const ar of artists) {
      const b = getArtistBucket(ar.name);
      const list = map.get(b) || [];
      list.push(ar);
      map.set(b, list);
    }
    return ALPHABET.filter((l) => map.has(l)).map((letter) => ({ letter, items: map.get(letter)! }));
  }, [artists]);

  const availableLetters = React.useMemo(() => new Set(grouped.map((g) => g.letter)), [grouped]);
  const showAlphabetRail = artists.length > 24;

  const jumpToLetter = (letter: string) => {
    const el = document.getElementById(`artist-letter-${letter === '#' ? 'num' : letter}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className={`relative p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6 max-w-7xl mx-auto min-w-0 pb-14 ${showAlphabetRail ? 'pr-11 sm:pr-12' : ''}`}>
      <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold leading-none">{t('artists.title', 'Artistas')}</h1>
          <div className="text-xs text-secondary mt-1">{artists.length} {t('nav.artists', 'Artistas').toLowerCase()}</div>
          {loadError && (
            <div role="alert" className="mt-2 inline-flex items-center gap-2 rounded-lg bg-lowq/10 border border-lowq/40 px-3 py-1.5 text-xs text-lowq">
              <span>{loadError}</span>
              <button onClick={loadArtists} className="underline font-semibold">{t('common.retry', 'Reintentar')}</button>
            </div>
          )}
        </div>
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
          <input
            aria-label={t('artists.searchPlaceholder', 'Buscar artista...')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('artists.searchPlaceholder', 'Buscar artista...')}
            className="w-full sm:w-56 bg-card border border-border rounded-full px-4 py-2 text-xs text-primary outline-none focus:border-accent"
          />
        </div>
      </div>

      {/* Vertical A-Z Jump Rail */}
      {showAlphabetRail && (
        <nav
          aria-label="Jump to letter"
          className="fixed right-1 sm:right-2.5 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center max-h-[80dvh] overflow-y-auto no-scrollbar py-1 px-0.5 rounded-full bg-panel/90 backdrop-blur-md border border-border/60 shadow-lg"
        >
          {ALPHABET.map((letter) => {
            const enabled = availableLetters.has(letter);
            return (
              <button
                key={letter}
                type="button"
                disabled={!enabled}
                onClick={() => jumpToLetter(letter)}
                aria-label={`Jump to ${letter}`}
                className={`w-6 h-6 min-w-[24px] min-h-[24px] flex items-center justify-center rounded-full text-[10px] font-bold leading-none transition ${
                  enabled
                    ? 'text-primary hover:bg-accent hover:text-white cursor-pointer'
                    : 'text-secondary/35 cursor-default'
                }`}
                title={letter}
              >
                {letter}
              </button>
            );
          })}
        </nav>
      )}

      {showAlphabetRail ? (
        <div className="space-y-8">
          {grouped.map(({ letter, items }) => (
            <section
              key={letter}
              id={`artist-letter-${letter === '#' ? 'num' : letter}`}
              className="space-y-4 scroll-mt-4"
            >
              <div className="flex items-center gap-3 border-b border-border/40 pb-1.5">
                <span className="font-editorial text-2xl font-semibold text-accent leading-none">{letter}</span>
                <span className="text-[11px] text-secondary font-mono">{items.length}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4 sm:gap-6">
                {items.map((ar) => (
                  <button
                    key={ar.id}
                    onClick={() => navigate({ view: 'artist', id: ar.id })}
                    className="group flex flex-col items-center text-center gap-2 min-w-0"
                  >
                    <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-card border border-border/50 flex items-center justify-center shadow group-hover:scale-[1.03] transition">
                      {ar.image_path ? (
                        <Artwork src={ar.image_path} alt="" rounded="rounded-full" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-10 h-10 text-secondary opacity-40" />
                      )}
                    </div>
                    <div className="text-xs font-semibold group-hover:text-accent truncate max-w-full">{ar.name}</div>
                    <div className="text-[11px] text-secondary">{formatCount(ar.album_count || 0, t('common.albumSingular', 'álbum'), t('common.albums', 'álbumes'))}</div>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4 sm:gap-6">
          {artists.map((ar) => (
            <button
              key={ar.id}
              onClick={() => navigate({ view: 'artist', id: ar.id })}
              className="group flex flex-col items-center text-center gap-2 min-w-0"
            >
              <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-card border border-border/50 flex items-center justify-center shadow group-hover:scale-[1.03] transition">
                {ar.image_path ? (
                  <Artwork src={ar.image_path} alt="" rounded="rounded-full" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-10 h-10 text-secondary opacity-40" />
                )}
              </div>
              <div className="text-xs font-semibold group-hover:text-accent truncate max-w-full">{ar.name}</div>
              <div className="text-[11px] text-secondary">{formatCount(ar.album_count || 0, t('common.albumSingular', 'álbum'), t('common.albums', 'álbumes'))}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const ArtistDetailView: React.FC<{ id: number }> = ({ id }) => {
  const { navigate, goBack, setFocus, metadataVersion } = useSonoraStore();
  const { t, lang } = useI18n();
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    apiGet(`/api/artists/${id}`).then(setData).catch(() => {});
  };

  useEffect(() => {
    load();
  }, [id, metadataVersion]);

  if (!data) return <div className="p-8 text-sm text-secondary">{t('artist.loading', 'Cargando artista...')}</div>;
  const {
    artist,
    albums,
    appearsOn,
    similarArtists = [],
    relations = [],
    labels = [],
    keyCollaborators = [],
  } = data;
  let artistBioMap: Record<string, string> = {};
  try {
    const bp = JSON.parse(artist.bio_i18n_json || '{}');
    if (bp && typeof bp === 'object') artistBioMap = bp;
  } catch {
    // ignore
  }
  const bio = artistBioMap[lang] || (lang === 'en' ? (artist.bio_en || artist.bio_es) : (artist.bio_es || artist.bio_en));
  let artistTags: string[] = [];
  try {
    const parsed = JSON.parse(artist.tags_json || '[]');
    if (Array.isArray(parsed)) artistTags = parsed;
  } catch {
    // ignore
  }

  const enrich = async () => {
    setBusy(true);
    try {
      await apiPost(`/api/enrich/artist/${id}`, {});
      load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8 max-w-6xl mx-auto pb-20 min-w-0">
      <button onClick={goBack} className="flex items-center gap-1 text-xs text-secondary hover:text-primary">
        <ArrowLeft className="w-3.5 h-3.5" /> {t('common.back', 'Volver')}
      </button>

      <div className="flex flex-col md:flex-row gap-8 items-start">
        <div className="w-44 h-44 rounded-full overflow-hidden bg-card border border-border shrink-0 flex items-center justify-center shadow-xl">
          {artist.image_path ? (
            <img src={resolveArtworkUrl(artist.image_path, metadataVersion) || ''} alt={artist.name} className="w-full h-full object-cover" />
          ) : (
            <User className="w-16 h-16 text-secondary opacity-40" />
          )}
        </div>
        <div className="space-y-3 flex-1">
          <h1 className="font-editorial text-5xl font-semibold">{artist.name}</h1>
          <div className="flex flex-wrap gap-3 text-xs text-secondary">
            {artist.country && <span>{t('artist.country', 'País')}: {artist.country}</span>}
            {artist.born_or_formed && <span>· {t('artist.origin', 'Origen / Inicio')}: {artist.born_or_formed}</span>}
          </div>
          {artistTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {artistTags.slice(0, 10).map((tag) => (
                <button
                  key={tag}
                  onClick={() => {
                    setFocus({ mood: tag, sort: 'recent' });
                    navigate({ view: 'albums' });
                  }}
                  className="px-2.5 py-0.5 rounded-full bg-panel border border-border hover:border-accent text-[11px] text-secondary hover:text-primary"
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
          {labels.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-secondary text-[11px]">{t('artist.labels', 'Sellos')}:</span>
              {labels.map((lb: any) => (
                <button
                  key={lb.label}
                  onClick={() => navigate({ view: 'label', name: lb.label })}
                  className="px-2.5 py-0.5 rounded-full bg-accent/15 text-accent hover:bg-accent/25 text-[11px] font-medium"
                >
                  {lb.label} ({lb.album_count})
                </button>
              ))}
            </div>
          )}
          {bio ? (
            <p className="text-sm leading-7 text-primary/90 max-w-3xl">{bio}</p>
          ) : (
            <div className="text-xs text-secondary">{t('artist.noBioYet', 'Sin biografía todavía.')}</div>
          )}
          <button
            onClick={enrich}
            disabled={busy}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            <Sparkles className="w-3.5 h-3.5 text-lossless" />
            {busy ? t('artist.fetchingBio', 'Consultando Wikipedia y MusicBrainz...') : t('artist.fetchBioBtn', 'Traer biografía, foto y relaciones')}
          </button>
        </div>
      </div>

      {/* Relations (Members / Bands / Projects) */}
      {relations.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl font-semibold">Integrantes y proyectos relacionados</h2>
          <div className="flex flex-wrap gap-2">
            {relations.map((rel: any, idx: number) => (
              <button
                key={`${rel.related_name}-${idx}`}
                onClick={() =>
                  rel.related_artist_id
                    ? navigate({ view: 'artist', id: rel.related_artist_id })
                    : navigate({ view: 'credit', name: rel.related_name })
                }
                className="px-3 py-1.5 rounded-full bg-card hover:bg-elevated border border-border/50 text-xs transition"
              >
                <span className="font-semibold text-primary hover:text-accent">{rel.related_name}</span>{' '}
                <span className="text-secondary text-[11px]">· {rel.relation_type}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Key Collaborators */}
      {keyCollaborators.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl font-semibold">Productores, compositores y colaboradores frecuentes</h2>
          <div className="flex flex-wrap gap-2">
            {keyCollaborators.map((c: any) => (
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

      <section className="space-y-4">
        <h2 className="font-editorial text-2xl font-semibold">{t('artist.discographyTitle', 'Discografía en tu biblioteca')} ({albums.length})</h2>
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
              <div className="text-[11px] text-secondary">{a.year || ''}</div>
            </button>
          ))}
        </div>
      </section>

      {appearsOn.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-editorial text-2xl font-semibold">Aparece en (Créditos)</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-5">
            {appearsOn.map((a: any, i: number) => (
              <button key={i} onClick={() => navigate({ view: 'album', id: a.id })} className="text-left group space-y-2">
                <div className="aspect-square rounded-xl overflow-hidden bg-card">
                  <Artwork src={a.cover_path} alt={a.title} />
                </div>
                <div className="text-xs font-semibold truncate group-hover:text-accent">{a.title}</div>
                <div className="text-[11px] text-accent">{a.role_name}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {similarArtists.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-editorial text-2xl font-semibold">{t('artist.similarTitle', 'Artistas similares en tu biblioteca')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-5">
            {similarArtists.map((sa: any) => (
              <button key={sa.id} onClick={() => navigate({ view: 'artist', id: sa.id })} className="group flex flex-col items-center text-center gap-1.5">
                <div className="w-24 h-24 rounded-full overflow-hidden bg-card border border-border/50 flex items-center justify-center shadow">
                  {sa.image_path ? (
                    <img src={resolveArtworkUrl(sa.image_path, metadataVersion) || ''} alt={sa.name} className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-8 h-8 text-secondary opacity-40" />
                  )}
                </div>
                <div className="text-xs font-semibold group-hover:text-accent truncate max-w-full">{sa.name}</div>
                <div className="text-[10px] text-accent truncate max-w-full">{sa.reason}</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export const CreditPersonView: React.FC<{ name: string }> = ({ name }) => {
  const { navigate, goBack, metadataVersion } = useSonoraStore();
  const { t, lang } = useI18n();
  const [data, setData] = useState<any>(null);
  const [catFilter, setCatFilter] = useState<string>('all');

  useEffect(() => {
    setCatFilter('all');
    apiGet(`/api/credits/${encodeURIComponent(name)}`)
      .then(setData)
      .catch(() => setData({ personName: name, credits: [], collaborators: [], labels: [], rolesSummary: { byCategory: [], byRole: [] } }));
  }, [name, metadataVersion]);

  const rows: any[] = data?.credits || [];
  const linkedArtist = data?.linkedArtist || null;
  const collaborators: any[] = data?.collaborators || [];
  const labels: any[] = data?.labels || [];
  const byCategory: Array<{ category: string; count: number }> = data?.rolesSummary?.byCategory || [];
  const filtered = catFilter === 'all' ? rows : rows.filter((r) => r.role_category === catFilter);
  let linkedBioMap: Record<string, string> = {};
  try {
    const bp = JSON.parse(linkedArtist?.bio_i18n_json || '{}');
    if (bp && typeof bp === 'object') linkedBioMap = bp;
  } catch {
    // ignore
  }
  const bio = linkedBioMap[lang] || (lang === 'en' ? (linkedArtist?.bio_en || linkedArtist?.bio_es) : (linkedArtist?.bio_es || linkedArtist?.bio_en));

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-7 max-w-6xl mx-auto pb-20 min-w-0">
      <button onClick={goBack} className="flex items-center gap-1 text-xs text-secondary hover:text-primary">
        <ArrowLeft className="w-3.5 h-3.5" /> {t('common.back', 'Volver')}
      </button>

      <div className="flex flex-col sm:flex-row gap-6 items-start">
        {linkedArtist?.image_path && (
          <div className="w-28 h-28 rounded-full overflow-hidden bg-card border border-border shrink-0 shadow-lg">
            <img src={resolveArtworkUrl(linkedArtist.image_path, metadataVersion) || ''} alt={name} className="w-full h-full object-cover" />
          </div>
        )}
        <div className="space-y-2 flex-1">
          <div className="text-xs uppercase tracking-wider text-accent font-semibold">{t('credit.inLibrary', 'Créditos en biblioteca')}</div>
          <h1 className="font-editorial text-4xl font-semibold">{name}</h1>
          <div className="text-xs text-secondary flex flex-wrap gap-3">
            <span>{rows.length} {t('credit.appearancesFound', 'participaciones encontradas')}</span>
            {linkedArtist?.country && <span>· {linkedArtist.country}</span>}
            {linkedArtist?.born_or_formed && <span>· {linkedArtist.born_or_formed}</span>}
          </div>
          {bio && <p className="text-xs leading-6 text-primary/85 max-w-2xl line-clamp-3">{bio}</p>}
          {linkedArtist && (
            <button
              onClick={() => navigate({ view: 'artist', id: linkedArtist.id })}
              className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent/15 text-accent hover:bg-accent/25 text-xs font-semibold"
            >
              <User className="w-3.5 h-3.5" /> {t('credit.viewArtistPage', 'Ver ficha de artista')}
            </button>
          )}
        </div>
      </div>

      {/* Category chips */}
      {byCategory.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setCatFilter('all')}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
              catFilter === 'all' ? 'bg-accent text-white border-accent' : 'bg-panel text-secondary border-border hover:text-primary'
            }`}
          >
            {t('common.all', 'Todos')} ({rows.length})
          </button>
          {byCategory.map((c) => (
            <button
              key={c.category}
              onClick={() => setCatFilter(catFilter === c.category ? 'all' : c.category)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                catFilter === c.category
                  ? 'bg-accent text-white border-accent'
                  : 'bg-panel text-secondary border-border hover:text-primary'
              }`}
            >
              {c.category} ({c.count})
            </button>
          ))}
        </div>
      )}

      {/* Participations grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {filtered.map((r, i) => (
          <button
            key={i}
            onClick={() => navigate({ view: 'album', id: r.album_id })}
            className="flex items-start gap-3 p-3 rounded-xl bg-card hover:bg-elevated border border-border/50 text-left transition"
          >
            <div className="w-16 h-16 shrink-0">
              <Artwork src={r.cover_path} alt={r.album_title} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">{r.album_title}</div>
              <div className="text-[11px] text-secondary truncate">
                {r.album_artist} {r.year ? `· ${r.year}` : ''}
              </div>
              <div className="text-[11px] text-accent mt-1">
                {r.role_name} · {r.role_category}
              </div>
              {r.track_titles && (
                <div className="text-[10px] text-secondary mt-0.5 line-clamp-2">
                  Tracks: {String(r.track_titles).replace(/,/g, ', ')}
                </div>
              )}
            </div>
          </button>
        ))}
      </div>

      {/* Collaborators */}
      {collaborators.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl font-semibold">{t('credit.frequentCollaborators', 'Colaboradores frecuentes')}</h2>
          <div className="flex flex-wrap gap-2">
            {collaborators.map((c) => (
              <button
                key={c.person_name}
                onClick={() => navigate({ view: 'credit', name: c.person_name })}
                className="px-3 py-1.5 rounded-full bg-card hover:bg-elevated border border-border/50 text-xs transition"
              >
                <span className="font-semibold text-primary hover:text-accent">{c.person_name}</span>{' '}
                <span className="text-secondary text-[11px]">· {c.roles}</span>{' '}
                <span className="text-accent text-[10px] font-mono">({c.shared_albums})</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Labels */}
      {labels.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-editorial text-2xl font-semibold">Sellos discográficos</h2>
          <div className="flex flex-wrap gap-2">
            {labels.map((lb) => (
              <button
                key={lb.name}
                onClick={() => navigate({ view: 'label', name: lb.name })}
                className="px-3 py-1.5 rounded-full bg-accent/15 text-accent hover:bg-accent/25 text-xs font-medium transition"
              >
                {lb.name} ({lb.album_count})
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
