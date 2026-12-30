import React, { useEffect, useRef, useState } from 'react';
import { Search, X, Play, User, Disc3, Music2 } from 'lucide-react';
import { apiGet } from '../api';
import { useSonoraStore } from '../store';
import { Artwork, FormatBadge } from './Artwork';
import { Dialog } from './Dialog';
import { useI18n } from '../i18n/useI18n';

export const GlobalSearchModal: React.FC = () => {
  const { searchOpen, setSearchOpen, navigate, playAlbumTracks } = useSonoraStore();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any>({ albums: [], artists: [], tracks: [], credits: [], labels: [] });
  const [maTracks, setMaTracks] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(!searchOpen);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen, setSearchOpen]);

  useEffect(() => {
    if (!query.trim()) {
      setResults({ albums: [], artists: [], tracks: [], credits: [], labels: [] });
      setMaTracks([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      Promise.allSettled([
        apiGet(`/api/search?q=${encodeURIComponent(query.trim())}`).then(setResults),
        apiGet(`/api/ma/search?q=${encodeURIComponent(query.trim())}&limit=6`)
          .then((d) => setMaTracks(d?.tracks || []))
          .catch(() => setMaTracks([])),
      ]).finally(() => setSearching(false));
    }, 150);
    return () => clearTimeout(timer);
  }, [query]);

  if (!searchOpen) return null;

  const hasAnyResult =
    (results.albums?.length || 0) > 0 ||
    (results.artists?.length || 0) > 0 ||
    (results.tracks?.length || 0) > 0 ||
    (results.credits?.length || 0) > 0 ||
    (results.labels?.length || 0) > 0 ||
    maTracks.length > 0;

  return (
    <Dialog
      open={searchOpen}
      onClose={() => setSearchOpen(false)}
      ariaLabel={t('search.placeholder', 'Buscar álbumes, artistas, tracks o créditos...')}
      overlayClassName="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
      className="w-full max-w-2xl bg-panel border border-border rounded-2xl shadow-2xl overflow-hidden"
    >
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
        <Search className="w-5 h-5 text-secondary shrink-0" />
        <label htmlFor="sonora-global-search-input" className="sr-only">
          {t('search.placeholder', 'Buscar álbumes, artistas, tracks o créditos...')}
        </label>
        <input
          id="sonora-global-search-input"
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('search.placeholder', 'Buscar álbumes, artistas, tracks o créditos...')}
          className="flex-1 bg-transparent outline-none text-sm text-primary"
        />
        <button
          type="button"
          onClick={() => setSearchOpen(false)}
          aria-label={t('common.close', 'Cerrar')}
          className="p-1.5 rounded-lg text-secondary hover:text-primary hover:bg-card"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
        {!query.trim() && (
          <div className="text-center text-secondary text-xs py-8">
            {t('search.ftsHint', 'Búsqueda instantánea SQLite FTS5 en tu biblioteca y créditos.')}
          </div>
        )}

        {query.trim() && searching && !hasAnyResult && (
          <div className="text-center text-secondary text-xs py-8">
            {t('common.loading', 'Cargando...')}
          </div>
        )}

        {query.trim() && !searching && !hasAnyResult && (
          <div className="text-center text-secondary text-sm py-10">
            {t('search.noResults', 'Sin resultados para')} «<span className="text-primary font-medium">{query.trim()}</span>».
          </div>
        )}

          {results.albums.length > 0 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-secondary font-semibold mb-2 flex items-center gap-1.5">
                <Disc3 className="w-3.5 h-3.5" /> {t('nav.albums', 'Álbumes')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {results.albums.map((a: any) => (
                  <button
                    key={a.id}
                    onClick={() => {
                      navigate({ view: 'album', id: a.id });
                      setSearchOpen(false);
                    }}
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-card text-left"
                  >
                    <div className="w-11 h-11 shrink-0">
                      <Artwork src={a.cover_path} alt={a.title} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{a.title}</div>
                      <div className="text-[11px] text-secondary truncate">{a.album_artist}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.artists.length > 0 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-secondary font-semibold mb-2 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" /> {t('nav.artists', 'Artistas')}
              </div>
              <div className="flex flex-wrap gap-2">
                {results.artists.map((ar: any) => (
                  <button
                    key={ar.id}
                    onClick={() => {
                      navigate({ view: 'artist', id: ar.id });
                      setSearchOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-full bg-card hover:bg-elevated border border-border/50 text-xs font-medium"
                  >
                    {ar.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.credits.length > 0 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-secondary font-semibold mb-2">{t('album.credits', 'Créditos')}</div>
              <div className="flex flex-wrap gap-2">
                {results.credits.map((c: any, idx: number) => (
                  <button
                    key={idx}
                    onClick={() => {
                      navigate({ view: 'credit', name: c.person_name });
                      setSearchOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-full bg-accent/15 text-accent hover:bg-accent/25 text-xs font-medium"
                  >
                    {c.person_name} · {c.role_category} ({c.album_count})
                  </button>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(results.labels) && results.labels.length > 0 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-secondary font-semibold mb-2">
                {t('search.labelsSection', 'Sellos Discográficos')}
              </div>
              <div className="flex flex-wrap gap-2">
                {results.labels.map((lb: any) => (
                  <button
                    key={lb.name}
                    onClick={() => {
                      navigate({ view: 'label', name: lb.name });
                      setSearchOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-full bg-card hover:bg-elevated border border-border/60 text-xs font-medium"
                  >
                    {lb.name} ({lb.album_count})
                  </button>
                ))}
              </div>
            </div>
          )}

          {maTracks.length > 0 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-accent font-semibold mb-2">
                Streaming (Tidal / Spotify / YT Music)
              </div>
              <div className="space-y-1">
                {maTracks.map((t: any, i: number) => (
                  <button
                    key={`${t.uri}-${i}`}
                    onClick={() => {
                      navigate({ view: 'streaming' });
                      setSearchOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-card text-left"
                  >
                    <div className="w-9 h-9 shrink-0">
                      <Artwork src={t.image} alt={t.name} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium truncate">{t.name}</div>
                      <div className="text-[11px] text-secondary truncate">{t.subtitle}</div>
                    </div>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-accent/15 text-accent uppercase">
                      {t.provider}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.tracks.length > 0 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-secondary font-semibold mb-2 flex items-center gap-1.5">
                <Music2 className="w-3.5 h-3.5" /> Tracks
              </div>
              <div className="space-y-1">
                {results.tracks.map((t: any) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      playAlbumTracks([t.id], 0);
                      setSearchOpen(false);
                    }}
                    className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-card text-left group"
                  >
                    <Play className="w-3.5 h-3.5 text-secondary group-hover:text-accent shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium truncate">{t.title}</div>
                      <div className="text-[11px] text-secondary truncate">
                        {t.artist_name} · {t.album_title}
                      </div>
                    </div>
                    <FormatBadge label={t.format_summary} isDsd={t.is_dsd} isHires={t.is_hires} />
                  </button>
                ))}
              </div>
            </div>
          )}
      </div>
    </Dialog>
  );
};
