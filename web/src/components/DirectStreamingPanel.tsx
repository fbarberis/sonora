import React, { useEffect, useState } from 'react';
import { Search, Play, ExternalLink, Copy, CheckCircle2, Music2 } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { formatTime } from '../types';
import { Artwork } from './Artwork';

export const DirectYouTubeMusicPanel: React.FC = () => {
  const { zones, activeZoneId } = useSonoraStore();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<any>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    apiGet('/api/streaming/direct/status').then(setStatus).catch(() => {});
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await apiGet(`/api/streaming/yt/search?q=${encodeURIComponent(query.trim())}&limit=12`);
      setItems(res.items || []);
    } catch {
      flash('Error buscando en YouTube Music');
    } finally {
      setLoading(false);
    }
  };

  const playTrack = async (item: any) => {
    setPlayingUrl(item.url);
    try {
      const zone = zones.find((z) => z.id === activeZoneId && z.type === 'wasapi') || zones.find((z) => z.type === 'wasapi');
      await apiPost('/api/streaming/yt/play', {
        zoneId: zone?.id || 'wasapi-default',
        videoUrl: item.url,
        title: item.title,
        artist: item.artist,
        thumbnail: item.thumbnail,
        duration_sec: item.duration_sec,
      });
      flash(`Reproduciendo en ${zone?.name || 'PC Local'} (con MUSE DSP)`);
    } catch {
      flash('No se pudo reproducir el tema');
    } finally {
      setPlayingUrl(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-card/60 border border-border/50 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <div className="font-semibold text-sm">YouTube Music Directo (\$0 · sin cuenta ni login)</div>
          <div className="text-secondary">
            Reproduce directo en tu salida local de Windows (<strong>Traktor Audio 2</strong>, etc.) pasando por <strong>mpv + MUSE DSP + Signal Path</strong>.
          </div>
        </div>
        {status?.ytdlpAvailable ? (
          <span className="flex items-center gap-1 text-highq font-semibold">
            <CheckCircle2 className="w-4 h-4" /> Motor listo
          </span>
        ) : (
          <span className="text-lowq font-semibold">Falta yt-dlp</span>
        )}
      </div>

      {toast && <div className="bg-accent/15 border border-accent/40 text-accent text-xs px-4 py-2 rounded-xl">{toast}</div>}

      <form onSubmit={runSearch} className="flex gap-2">
        <div className="flex-1 flex items-center gap-2 bg-card border border-border rounded-full px-4 py-2">
          <Search className="w-4 h-4 text-secondary" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar cualquier canción o artista en YouTube Music..."
            className="flex-1 bg-transparent outline-none text-sm text-primary"
          />
        </div>
        <button type="submit" disabled={loading} className="px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold">
          {loading ? 'Buscando...' : 'Buscar'}
        </button>
      </form>

      <div className="space-y-1.5">
        {items.map((it) => (
          <div key={it.id} className="flex items-center gap-3 p-2.5 rounded-xl bg-card/50 hover:bg-card border border-border/40">
            <div className="w-12 h-12 shrink-0">
              <Artwork src={it.thumbnail} alt={it.title} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">{it.title}</div>
              <div className="text-[11px] text-secondary truncate">{it.artist}</div>
            </div>
            <span className="text-[10px] font-mono text-secondary">{formatTime(it.duration_sec)}</span>
            <button
              onClick={() => playTrack(it)}
              disabled={playingUrl === it.url}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
            >
              <Play className="w-3 h-3 fill-current" />
              {playingUrl === it.url ? 'Cargando...' : 'Play'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const DirectSpotifyPanel: React.FC = () => {
  const [status, setStatus] = useState<any>(null);
  const [clientId, setClientId] = useState('');
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<any[]>([]);
  const [playlists, setPlaylists] = useState<any[]>([]);
  const [toast, setToast] = useState('');

  const load = () => {
    apiGet('/api/streaming/direct/status').then((st) => {
      setStatus(st);
      if (st?.spotifyConnected) {
        apiGet('/api/streaming/spotify/playlists').then((d) => setPlaylists(d.items || [])).catch(() => {});
      }
    }).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const connectSpotify = async () => {
    if (clientId.trim()) {
      await apiPost('/api/streaming/spotify/config', { clientId: clientId.trim() });
    }
    const res = await apiGet('/api/streaming/spotify/auth').catch(() => null);
    if (res?.url) {
      window.open(res.url, '_blank');
    } else {
      flash('Configurá primero tu Client ID de Spotify');
    }
  };

  const searchSpotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    const res = await apiGet(`/api/streaming/spotify/search?q=${encodeURIComponent(query.trim())}`).catch(() => ({ items: [] }));
    setTracks(res.items || []);
  };

  if (!status?.spotifyConnected) {
    return (
      <div className="max-w-2xl space-y-4">
        <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold">Conectar Spotify directo (OAuth PKCE)</div>
              <div className="text-xs text-secondary">Sin necesidad de Music Assistant ni servidor adicional</div>
            </div>
            <a
              href="https://developer.spotify.com/dashboard"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-semibold"
            >
              Abrir Spotify Dashboard <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <ol className="text-xs text-secondary space-y-1.5 list-decimal list-inside leading-relaxed">
            <li>Creá una app gratuita en Spotify Developer Dashboard.</li>
            <li>
              Pegá esta <strong>Redirect URI</strong> exacta en la configuración de tu app:
              <div className="mt-1.5 flex items-center gap-2 bg-panel border border-border rounded-lg px-3 py-1.5 font-mono text-[11px] text-primary">
                <span className="truncate flex-1">{status?.spotifyRedirectUri || 'http://127.0.0.1:4747/api/streaming/spotify/callback'}</span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(status?.spotifyRedirectUri || 'http://127.0.0.1:4747/api/streaming/spotify/callback');
                    flash('Redirect URI copiada');
                  }}
                  className="text-accent hover:text-accent-hover"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </li>
            <li>Copiá tu <strong>Client ID</strong> y pegalo acá:</li>
          </ol>

          <div className="flex gap-2">
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Spotify Client ID..."
              className="flex-1 bg-panel border border-border rounded-lg px-3 py-2 text-xs font-mono"
            />
            <button onClick={connectSpotify} className="px-4 py-2 rounded-full bg-emerald-500 text-black text-xs font-semibold">
              Conectar Spotify
            </button>
          </div>
          {toast && <div className="text-xs text-accent">{toast}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={searchSpotify} className="flex gap-2">
        <div className="flex-1 flex items-center gap-2 bg-card border border-border rounded-full px-4 py-2">
          <Search className="w-4 h-4 text-secondary" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar tracks en Spotify..."
            className="flex-1 bg-transparent outline-none text-sm text-primary"
          />
        </div>
        <button type="submit" className="px-5 py-2 rounded-full bg-accent text-white text-xs font-semibold">Buscar</button>
      </form>

      {tracks.length > 0 && (
        <div className="space-y-1.5">
          {tracks.map((t) => (
            <div key={t.id} className="flex items-center gap-3 p-2 rounded-xl bg-card/50">
              <div className="w-10 h-10 shrink-0"><Artwork src={t.thumbnail} alt={t.title} /></div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">{t.title}</div>
                <div className="text-[11px] text-secondary truncate">{t.artist} · {t.album}</div>
              </div>
              <span className="text-[10px] font-mono text-secondary">{formatTime(t.duration_sec)}</span>
            </div>
          ))}
        </div>
      )}

      {playlists.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-editorial text-2xl font-semibold">Tus playlists de Spotify</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
            {playlists.map((p) => (
              <div key={p.id} className="space-y-1.5">
                <div className="aspect-square rounded-xl overflow-hidden bg-card">
                  {p.thumbnail ? <Artwork src={p.thumbnail} alt={p.name} rounded="rounded-xl" /> : <Music2 className="w-8 h-8 m-auto text-secondary" />}
                </div>
                <div className="text-xs font-semibold truncate">{p.name}</div>
                <div className="text-[11px] text-secondary">{p.tracks_total} temas</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
