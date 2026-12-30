import React, { useEffect, useState } from 'react';
import {
  Search,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  ListPlus,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Globe,
  X,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { formatTime } from '../types';
import { useSonoraStore } from '../store';
import { Artwork } from '../components/Artwork';
import { showToast } from '../components/ToastHost';
import { DirectYouTubeMusicPanel, DirectSpotifyPanel } from '../components/DirectStreamingPanel';
import { PlexPanel } from '../components/PlexPanel';
import { useI18n } from '../i18n/useI18n';

const PROVIDER_BADGE: Record<string, { label: string; cls: string }> = {
  tidal: { label: 'TIDAL', cls: 'bg-sky-500/20 text-sky-300 border-sky-400/30' },
  spotify: { label: 'SPOTIFY', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30' },
  ytmusic: { label: 'YT MUSIC', cls: 'bg-red-500/20 text-red-300 border-red-400/30' },
  local: { label: 'MA LOCAL', cls: 'bg-elevated text-secondary border-border/60' },
};

const ProviderBadge: React.FC<{ provider: string }> = ({ provider }) => {
  const b = PROVIDER_BADGE[provider] || { label: provider.toUpperCase(), cls: 'bg-elevated text-secondary border-border/60' };
  return (
    <span className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border ${b.cls}`}>
      {b.label}
    </span>
  );
};

export const StreamingView: React.FC = () => {
  const { t } = useI18n();
  const [sourceMode, setSourceMode] = useState<'ytmusic' | 'spotify' | 'plex' | 'ma'>('ytmusic');
  const { zones, activeZoneId } = useSonoraStore();
  const localZones = zones.filter((z) => z.type === 'wasapi');
  const [status, setStatus] = useState<any>(null);
  const [urlInput, setUrlInput] = useState('http://192.168.68.137:8095');
  const [tokenInput, setTokenInput] = useState('');
  const [connecting, setConnecting] = useState(false);

  const [players, setPlayers] = useState<any[]>([]);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>(
    localStorage.getItem('sonora-ma-player') || (activeZoneId ? `local:${activeZoneId}` : '')
  );

  const [tab, setTab] = useState<'search' | 'playlists' | 'albums' | 'artists' | 'tracks'>('search');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any>({ tracks: [], albums: [], artists: [], playlists: [] });
  const [hasSearched, setHasSearched] = useState(false);
  const [libraryItems, setLibraryItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [detail, setDetail] = useState<{ title: string; provider: string; items: any[] } | null>(null);
  const [toast, setToast] = useState('');

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const loadStatusAndPlayers = async () => {
    const st = await apiGet('/api/ma/status').catch(() => null);
    if (!st) return;
    setStatus(st);
    setUrlInput(st.url || 'http://192.168.68.137:8095');
    if (st.authenticated) {
      const pRes = await apiGet('/api/ma/players').catch(() => ({ items: [] }));
      const list = pRes.items || [];
      setPlayers(list);
      const isLocalValid =
        selectedPlayerId.startsWith('local:') && localZones.some((z) => `local:${z.id}` === selectedPlayerId);
      const isRemoteValid = list.some((p: any) => p.player_id === selectedPlayerId);
      if (!isLocalValid && !isRemoteValid) {
        const nextId = localZones[0] ? `local:${localZones[0].id}` : list[0]?.player_id || '';
        if (nextId) {
          setSelectedPlayerId(nextId);
          localStorage.setItem('sonora-ma-player', nextId);
        }
      }
    }
  };

  useEffect(() => {
    loadStatusAndPlayers();
  }, []);

  useEffect(() => {
    if (!status?.authenticated || tab === 'search') return;
    setLoading(true);
    apiGet(`/api/ma/library/${tab}?limit=48`)
      .then((d) => setLibraryItems(d.items || []))
      .catch(() => setLibraryItems([]))
      .finally(() => setLoading(false));
  }, [tab, status?.authenticated]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const st = await apiPost('/api/ma/config', { url: urlInput.trim(), token: tokenInput.trim() });
      setStatus(st);
      setTokenInput('');
      if (st.authenticated) {
        loadStatusAndPlayers();
      }
    } finally {
      setConnecting(false);
    }
  };

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setTab('search');
    setLoading(true);
    setHasSearched(true);
    try {
      const res = await apiGet(`/api/ma/search?q=${encodeURIComponent(query.trim())}&limit=15`);
      setSearchResults({
        tracks: res?.tracks || [],
        albums: res?.albums || [],
        artists: res?.artists || [],
        playlists: res?.playlists || [],
      });
    } catch (err: any) {
      setSearchResults({ tracks: [], albums: [], artists: [], playlists: [] });
      showToast(err?.message || 'Music Assistant search failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const playItem = async (uri: string, label: string, option = 'play') => {
    if (!selectedPlayerId) {
      flash('Elegí un reproductor de Music Assistant primero');
      return;
    }
    try {
      await apiPost('/api/ma/play', { playerId: selectedPlayerId, uri, option });
      flash(option === 'play' ? `Reproduciendo: ${label}` : `Agregado a la cola: ${label}`);
      setTimeout(loadStatusAndPlayers, 800);
    } catch {
      flash('Error al enviar a Music Assistant');
    }
  };

  const playerCmd = async (cmd: string, volume?: number) => {
    if (!selectedPlayerId) return;
    await apiPost('/api/ma/player-cmd', { playerId: selectedPlayerId, cmd, volume }).catch(() => {});
    setTimeout(loadStatusAndPlayers, 400);
  };

  const openDetail = async (item: any) => {
    if (item.media_type === 'album') {
      const res = await apiGet(
        `/api/ma/album-tracks?itemId=${encodeURIComponent(item.item_id)}&provider=${encodeURIComponent(item.provider)}`
      ).catch(() => ({ items: [] }));
      setDetail({ title: item.name, provider: item.provider, items: res.items || [] });
    } else if (item.media_type === 'playlist') {
      const res = await apiGet(
        `/api/ma/playlist-tracks?itemId=${encodeURIComponent(item.item_id)}&provider=${encodeURIComponent(item.provider)}`
      ).catch(() => ({ items: [] }));
      setDetail({ title: item.name, provider: item.provider, items: res.items || [] });
    }
  };

  const filterByProv = (items: any[]) =>
    providerFilter === 'all' ? items : items.filter((it) => it.provider === providerFilter);

  const modeBar = (
    <div className="px-4 sm:px-8 pt-6 pb-2 max-w-7xl mx-auto space-y-3">
      <h1 className="font-editorial text-3xl sm:text-4xl font-semibold leading-none">{t('nav.streaming', 'Streaming')}</h1>
      <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={() => setSourceMode('ytmusic')}
        className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition ${
          sourceMode === 'ytmusic' ? 'bg-red-500/20 text-red-300 border-red-400/40' : 'bg-card border-border text-secondary hover:text-primary'
        }`}
      >
        {t('streaming.youtubeDirect', 'YouTube Music ($0 Directo)')}
      </button>
      <button
        onClick={() => setSourceMode('spotify')}
        className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition ${
          sourceMode === 'spotify' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' : 'bg-card border-border text-secondary hover:text-primary'
        }`}
      >
        Spotify (Directo)
      </button>
      <button
        onClick={() => setSourceMode('plex')}
        className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition ${
          sourceMode === 'plex' ? 'bg-amber-500/20 text-amber-300 border-amber-400/40' : 'bg-card border-border text-secondary hover:text-primary'
        }`}
      >
        Plex Music Library
      </button>
      <button
        onClick={() => setSourceMode('ma')}
        className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition ${
          sourceMode === 'ma' ? 'bg-accent/20 text-accent border-accent/40' : 'bg-card border-border text-secondary hover:text-primary'
        }`}
      >
        Music Assistant (Homelab · Tidal + Spotify)
      </button>
      </div>
    </div>
  );

  if (sourceMode === 'ytmusic') {
    return (
      <div>
        {modeBar}
        <div className="px-8 py-4 max-w-7xl mx-auto pb-16">
          <DirectYouTubeMusicPanel />
        </div>
      </div>
    );
  }

  if (sourceMode === 'spotify') {
    return (
      <div>
        {modeBar}
        <div className="px-8 py-4 max-w-7xl mx-auto pb-16">
          <DirectSpotifyPanel />
        </div>
      </div>
    );
  }

  if (sourceMode === 'plex') {
    return (
      <div>
        {modeBar}
        <div className="px-8 py-4 max-w-7xl mx-auto pb-16">
          <PlexPanel />
        </div>
      </div>
    );
  }

  if (!status) {
    return (
      <div>
        {modeBar}
        <div className="p-8 text-sm text-secondary">Conectando con Music Assistant...</div>
      </div>
    );
  }

  if (!status.authenticated) {
    return (
      <div>
        {modeBar}
        <div className="p-8 max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Globe className="w-7 h-7 text-accent" />
          <div>
            <h1 className="font-editorial text-4xl font-semibold leading-none">{t('streaming.title', 'Streaming')}</h1>
            <p className="text-xs text-secondary mt-1">{t('streaming.subtitle', 'YouTube Music directo ($0), Spotify y Music Assistant.')}</p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs">
            {status.reachable ? (
              <span className="flex items-center gap-1.5 text-highq font-semibold">
                <CheckCircle2 className="w-4 h-4" /> Music Assistant v{status.serverVersion} detectado en la LAN
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-lowq font-semibold">
                <AlertCircle className="w-4 h-4" /> No se pudo alcanzar {status.url}
              </span>
            )}
          </div>

          <ol className="text-xs text-secondary space-y-1.5 list-decimal list-inside leading-relaxed">
            <li>
              Abrí <a href={status.url} target="_blank" rel="noreferrer" className="text-accent underline">{status.url}</a>
            </li>
            <li>Hacé clic en tu usuario (<code className="text-primary">fbarberis</code> abajo a la izquierda) → <strong>Long-Lived Access Tokens</strong></li>
            <li>Creá un token llamado <code className="text-primary">Sonora</code> y pegalo acá abajo:</li>
          </ol>

          <div className="space-y-3 text-xs pt-2">
            <label className="block space-y-1">
              <span className="text-secondary">URL de Music Assistant</span>
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                className="w-full bg-panel border border-border rounded-lg px-3 py-2 font-mono text-primary"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-secondary">Long-Lived Access Token</span>
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Pegá tu token de Music Assistant..."
                className="w-full bg-panel border border-border rounded-lg px-3 py-2 font-mono text-primary"
              />
            </label>
            {status.error && <div className="text-xs text-lowq">{status.error}</div>}
            <button
              onClick={handleConnect}
              disabled={connecting || !tokenInput.trim()}
              className="px-5 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white font-semibold"
            >
              {connecting ? 'Conectando...' : 'Conectar Music Assistant'}
            </button>
          </div>
        </div>
        </div>
      </div>
    );
  }

  const activePlayer = selectedPlayerId.startsWith('local:')
    ? (() => {
        const z = localZones.find((lz) => `local:${lz.id}` === selectedPlayerId);
        return z ? { name: z.name, state: z.isPlaying ? 'playing' : 'idle', volume_level: z.volume } : null;
      })()
    : players.find((p) => p.player_id === selectedPlayerId);

  return (
    <div>
      {modeBar}
      <div className="p-8 space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header + Providers */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-widest text-accent font-semibold">Music Assistant Bridge</div>
          <h1 className="font-editorial text-4xl font-semibold">{t('streaming.title', 'Streaming')}</h1>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            {(status.providers || []).map((p: any, i: number) => (
              <ProviderBadge key={i} provider={p.domain} />
            ))}
            <span className="text-[11px] text-secondary ml-1">· {status.playersCount} players activos</span>
          </div>
        </div>

        {/* Active MA Player mini-control */}
        <div className="bg-card border border-border/60 rounded-2xl p-3 flex flex-wrap items-center gap-3">
          <select
            value={selectedPlayerId}
            onChange={(e) => {
              setSelectedPlayerId(e.target.value);
              localStorage.setItem('sonora-ma-player', e.target.value);
            }}
            className="bg-panel border border-border rounded-lg px-2.5 py-1.5 text-xs text-primary max-w-[280px]"
          >
            {localZones.length > 0 && (
              <optgroup label="Dispositivos Locales (PC / DAC · MUSE DSP)">
                {localZones.map((z) => (
                  <option key={`local:${z.id}`} value={`local:${z.id}`}>
                    {z.name}
                  </option>
                ))}
              </optgroup>
            )}
            {players.length > 0 && (
              <optgroup label="Players de Red (Music Assistant)">
                {players.map((p) => (
                  <option key={p.player_id} value={p.player_id}>
                    {p.name} ({p.state})
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <div className="flex items-center gap-1">
            <button onClick={() => playerCmd('previous')} className="p-1.5 text-secondary hover:text-primary">
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => playerCmd('toggle')}
              className="w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center"
            >
              {activePlayer?.state === 'playing' ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
            </button>
            <button onClick={() => playerCmd('next')} className="p-1.5 text-secondary hover:text-primary">
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>
          {activePlayer && (
            <div className="flex items-center gap-1.5 w-24">
              <Volume2 className="w-3.5 h-3.5 text-secondary shrink-0" />
              <input
                type="range"
                min={0}
                max={100}
                value={activePlayer.volume_level ?? 50}
                onChange={(e) => playerCmd('volume_set', Number(e.target.value))}
                className="w-full accent-accent"
              />
            </div>
          )}
          <button onClick={loadStatusAndPlayers} className="p-1.5 text-secondary hover:text-primary" title="Refrescar">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {toast && (
        <div className="bg-accent/15 border border-accent/40 text-accent text-xs font-medium px-4 py-2 rounded-xl">
          {toast}
        </div>
      )}

      {/* Search bar + Provider filters */}
      <form onSubmit={runSearch} className="flex flex-wrap gap-3 items-center">
        <div className="flex-1 min-w-[240px] flex items-center gap-2 bg-card border border-border rounded-full px-4 py-2">
          <Search className="w-4 h-4 text-secondary" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar en Tidal, Spotify y YouTube Music..."
            className="flex-1 bg-transparent outline-none text-sm text-primary"
          />
        </div>
        <button type="submit" className="px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold">
          Buscar
        </button>
      </form>

      {/* Tabs & Provider chips */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex gap-4">
          {([
            ['search', 'Buscar'],
            ['playlists', 'Playlists'],
            ['albums', 'Álbumes'],
            ['artists', 'Artistas'],
            ['tracks', 'Tracks'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`text-xs font-semibold pb-1 border-b-2 transition ${
                tab === key ? 'border-accent text-primary' : 'border-transparent text-secondary hover:text-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          {[
            ['all', 'Todos'],
            ['tidal', 'Tidal'],
            ['spotify', 'Spotify'],
            ['ytmusic', 'YT Music'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setProviderFilter(k)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                providerFilter === k ? 'bg-accent text-white border-accent' : 'bg-card border-border text-secondary'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {loading && <div className="text-xs text-secondary py-6">Cargando desde Music Assistant...</div>}

      {/* Tracklist Detail Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setDetail(null)}>
          <div className="bg-panel border border-border rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div className="flex items-center gap-2 min-w-0">
                <ProviderBadge provider={detail.provider} />
                <h3 className="font-editorial text-2xl font-semibold truncate">{detail.title}</h3>
              </div>
              <button onClick={() => setDetail(null)} className="text-secondary hover:text-primary">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-1">
              {detail.items.map((t, idx) => (
                <div key={`${t.uri}-${idx}`} className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-card">
                  <button onClick={() => playItem(t.uri, t.name)} className="p-1.5 rounded-full bg-accent/15 text-accent hover:bg-accent hover:text-white">
                    <Play className="w-3 h-3 fill-current" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{t.name}</div>
                    <div className="text-[11px] text-secondary truncate">{t.subtitle}</div>
                  </div>
                  <button onClick={() => playItem(t.uri, t.name, 'add')} title="A la cola" className="text-secondary hover:text-primary p-1">
                    <ListPlus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] font-mono text-secondary w-10 text-right">{formatTime(t.duration_sec)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Search Results */}
      {!loading && tab === 'search' && (
        <div className="space-y-8">
          {hasSearched &&
            filterByProv(searchResults.tracks || []).length === 0 &&
            filterByProv(searchResults.albums || []).length === 0 &&
            filterByProv(searchResults.artists || []).length === 0 &&
            filterByProv(searchResults.playlists || []).length === 0 && (
              <div className="bg-card/40 border border-dashed border-border rounded-2xl p-8 text-center text-xs text-secondary">
                No results found for "{query}".
              </div>
            )}
          {filterByProv(searchResults.artists || []).length > 0 && (
            <section className="space-y-3">
              <h2 className="font-editorial text-2xl font-semibold">Artists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-4">
                {filterByProv(searchResults.artists).map((ar: any, i: number) => (
                  <button key={`${ar.uri}-${i}`} onClick={() => playItem(ar.uri, ar.name)} className="text-center group space-y-1.5">
                    <div className="w-24 h-24 mx-auto rounded-full overflow-hidden bg-card">
                      <Artwork src={ar.image} alt={ar.name} rounded="rounded-full" />
                    </div>
                    <div className="text-xs font-semibold truncate group-hover:text-accent">{ar.name}</div>
                    <ProviderBadge provider={ar.provider} />
                  </button>
                ))}
              </div>
            </section>
          )}
          {filterByProv(searchResults.tracks || []).length > 0 && (
            <section className="space-y-2">
              <h2 className="font-editorial text-2xl font-semibold">Tracks</h2>
              <div className="space-y-1">
                {filterByProv(searchResults.tracks).map((t: any, i: number) => (
                  <div key={`${t.uri}-${i}`} className="flex items-center gap-3 p-2 rounded-xl hover:bg-card">
                    <div className="w-10 h-10 shrink-0"><Artwork src={t.image} alt={t.name} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">{t.name}</div>
                      <div className="text-[11px] text-secondary truncate">{t.subtitle}</div>
                    </div>
                    <ProviderBadge provider={t.provider} />
                    <button onClick={() => playItem(t.uri, t.name, 'add')} className="p-1.5 text-secondary hover:text-primary" title="A la cola">
                      <ListPlus className="w-4 h-4" />
                    </button>
                    <button onClick={() => playItem(t.uri, t.name)} className="p-2 rounded-full bg-accent text-white">
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {filterByProv(searchResults.albums || []).length > 0 && (
            <section className="space-y-3">
              <h2 className="font-editorial text-2xl font-semibold">Álbumes</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
                {filterByProv(searchResults.albums).map((a: any, i: number) => (
                  <button key={`${a.uri}-${i}`} onClick={() => openDetail(a)} className="text-left group space-y-1.5">
                    <div className="aspect-square rounded-xl overflow-hidden bg-card relative">
                      <Artwork src={a.image} alt={a.name} rounded="rounded-xl" />
                      <div className="absolute bottom-2 left-2"><ProviderBadge provider={a.provider} /></div>
                    </div>
                    <div className="text-xs font-semibold truncate group-hover:text-accent">{a.name}</div>
                    <div className="text-[11px] text-secondary truncate">{a.subtitle}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {filterByProv(searchResults.playlists || []).length > 0 && (
            <section className="space-y-3">
              <h2 className="font-editorial text-2xl font-semibold">Playlists</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
                {filterByProv(searchResults.playlists).map((p: any, i: number) => (
                  <button key={`${p.uri}-${i}`} onClick={() => openDetail(p)} className="text-left group space-y-1.5">
                    <div className="aspect-square rounded-xl overflow-hidden bg-card relative">
                      <Artwork src={p.image} alt={p.name} rounded="rounded-xl" />
                      <div className="absolute bottom-2 left-2"><ProviderBadge provider={p.provider} /></div>
                    </div>
                    <div className="text-xs font-semibold truncate group-hover:text-accent">{p.name}</div>
                    <div className="text-[11px] text-secondary truncate">{p.subtitle}</div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Library Tabs */}
      {!loading && tab !== 'search' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
          {filterByProv(libraryItems).map((it: any, i: number) => (
            <button
              key={`${it.uri}-${i}`}
              onClick={() => (it.media_type === 'track' ? playItem(it.uri, it.name) : openDetail(it))}
              className="text-left group space-y-1.5"
            >
              <div className="aspect-square rounded-xl overflow-hidden bg-card relative">
                <Artwork src={it.image} alt={it.name} rounded="rounded-xl" />
                <div className="absolute bottom-2 left-2"><ProviderBadge provider={it.provider} /></div>
              </div>
              <div className="text-xs font-semibold truncate group-hover:text-accent">{it.name}</div>
              <div className="text-[11px] text-secondary truncate">{it.subtitle}</div>
            </button>
          ))}
        </div>
      )}
      </div>
    </div>
  );
};
