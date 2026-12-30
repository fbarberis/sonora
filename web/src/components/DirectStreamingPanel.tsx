import React, { useEffect, useState } from 'react';
import { Search, Play, ExternalLink, Copy, CheckCircle2, Music2, Plus, Check, ArrowLeft, Loader2 } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { formatTime } from '../types';
import { Artwork } from './Artwork';
import { showToast } from './ToastHost';
import { useI18n } from '../i18n/useI18n';

export const DirectYouTubeMusicPanel: React.FC = () => {
  const { zones, activeZoneId } = useSonoraStore();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<any>(null);

  useEffect(() => {
    apiGet('/api/streaming/direct/status').then(setStatus).catch(() => {});
    apiGet('/api/library/imported-ids')
      .then((d) => setImportedIds(new Set((d?.ids || []).map(String))))
      .catch(() => {});
  }, []);

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await apiGet(`/api/streaming/yt/search?q=${encodeURIComponent(query.trim())}&limit=12`);
      setItems(res.items || []);
    } catch {
      showToast('Error searching YouTube Music', 'error');
    } finally {
      setLoading(false);
    }
  };

  const playTrack = async (item: any) => {
    setPlayingUrl(item.url);
    try {
      const zone = zones.find((z) => z.id === activeZoneId) || zones.find((z) => z.type === 'wasapi');
      const targetZoneId = zone?.id || 'wasapi-default';
      await apiPost('/api/streaming/yt/play', {
        zoneId: targetZoneId,
        videoUrl: item.url,
        title: item.title,
        artist: item.artist,
        thumbnail: item.thumbnail,
        duration_sec: item.duration_sec,
      });
      showToast(`Playing on ${zone?.name || 'Local PC'}: ${item.title}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not play YouTube Music track', 'error');
    } finally {
      setPlayingUrl(null);
    }
  };

  const addToLibrary = async (item: any) => {
    setImportingId(item.id);
    try {
      await apiPost('/api/library/import-stream', {
        source: 'ytmusic',
        external_id: item.id,
        title: item.title,
        artist: item.artist,
        album: item.title,
        duration_sec: item.duration_sec,
        external_url: item.url,
        cover_url: item.thumbnail,
        codec: 'OPUS',
      });
      setImportedIds((prev) => new Set(prev).add(String(item.id)));
      showToast(`${t('streaming.savedToLibrary', 'Added to library')}: ${item.title}`, 'success');
    } catch {
      showToast('Could not save track to library', 'error');
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-card/60 border border-border/50 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <div className="font-semibold text-sm">{t('streaming.ytTitle', 'YouTube Music Direct ($0 · no login required)')}</div>
          <div className="text-secondary">
            {t('streaming.ytDesc', 'Streams directly through your active Sonora zone (WASAPI, Bridge, or Chromecast) with MUSE DSP & Signal Path.')}
          </div>
        </div>
        {status?.ytdlpAvailable ? (
          <span className="flex items-center gap-1 text-highq font-semibold">
            <CheckCircle2 className="w-4 h-4" /> {t('streaming.engineReady', 'Engine ready')}
          </span>
        ) : (
          <span className="text-lowq font-semibold">yt-dlp missing</span>
        )}
      </div>

      <form onSubmit={runSearch} className="flex gap-2">
        <div className="flex-1 flex items-center gap-2 bg-card border border-border rounded-full px-4 py-2">
          <Search className="w-4 h-4 text-secondary" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('streaming.ytSearchPlaceholder', 'Search any song or artist on YouTube Music...')}
            className="flex-1 bg-transparent outline-none text-sm text-primary"
          />
        </div>
        <button type="submit" disabled={loading} className="px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold">
          {loading ? t('common.searching', 'Searching...') : t('common.search', 'Search')}
        </button>
      </form>

      <div className="space-y-1.5">
        {items.map((it) => {
          const inLib = importedIds.has(String(it.id));
          return (
            <div key={it.id} className="flex items-center gap-3 p-2.5 rounded-xl bg-card/50 hover:bg-card border border-border/40">
              <div className="w-12 h-12 shrink-0">
                <Artwork src={it.thumbnail} alt={it.title} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">{it.title}</div>
                <div className="text-[11px] text-secondary truncate">{it.artist}</div>
              </div>
              <span className="text-[10px] font-mono text-secondary">{formatTime(it.duration_sec)}</span>
              {inLib ? (
                <span className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-highq/15 border border-highq/30 text-highq text-xs font-medium shrink-0">
                  <Check className="w-3 h-3" /> In Library
                </span>
              ) : (
                <button
                  onClick={() => addToLibrary(it)}
                  disabled={importingId === it.id}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-panel hover:bg-elevated border border-border text-xs font-medium text-primary shrink-0"
                  title="Save to library"
                >
                  <Plus className="w-3 h-3" />
                  {importingId === it.id ? '...' : 'Library'}
                </button>
              )}
              <button
                onClick={() => playTrack(it)}
                disabled={playingUrl === it.url}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-semibold shrink-0"
              >
                {playingUrl === it.url ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3 fill-current" />}
                {playingUrl === it.url ? '...' : 'Play'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const DirectSpotifyPanel: React.FC = () => {
  const { zones, activeZoneId } = useSonoraStore();
  const [status, setStatus] = useState<any>(null);
  const [clientId, setClientId] = useState('');
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<any[]>([]);
  const [playlists, setPlaylists] = useState<any[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<any | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<any[]>([]);
  const [loadingPlaylist, setLoadingPlaylist] = useState(false);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());

  const load = () => {
    apiGet('/api/library/imported-ids')
      .then((d) => setImportedIds(new Set((d?.ids || []).map(String))))
      .catch(() => {});
    apiGet('/api/streaming/direct/status')
      .then((st) => {
        setStatus(st);
        if (st?.spotifyConnected) {
          apiGet('/api/streaming/spotify/playlists')
            .then((d) => setPlaylists(d.items || []))
            .catch(() => {});
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const connectSpotify = async () => {
    if (clientId.trim()) {
      await apiPost('/api/streaming/spotify/config', { clientId: clientId.trim() });
    }
    const res = await apiGet('/api/streaming/spotify/auth').catch(() => null);
    if (res?.url) {
      window.open(res.url, '_blank');
    } else {
      showToast('Configure your Spotify Client ID first', 'error');
    }
  };

  const searchSpotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSelectedPlaylist(null);
    try {
      const res = await apiGet(`/api/streaming/spotify/search?q=${encodeURIComponent(query.trim())}`);
      setTracks(res.items || []);
    } catch {
      showToast('Spotify search failed', 'error');
    }
  };

  const openPlaylist = async (pl: any) => {
    setSelectedPlaylist(pl);
    setPlaylistTracks([]);
    setPlaylistError(null);
    setLoadingPlaylist(true);
    try {
      const res = await apiGet(`/api/streaming/spotify/playlists/${encodeURIComponent(pl.id)}/tracks`);
      setPlaylistTracks(res.items || []);
    } catch (err: any) {
      setPlaylistError(err?.message || 'Spotify API blocked reading tracks for this playlist (check app scopes or Development Mode).');
    } finally {
      setLoadingPlaylist(false);
    }
  };

  const playViaYt = async (tItem: any) => {
    setPlayingId(tItem.id);
    try {
      const zone = zones.find((z) => z.id === activeZoneId) || zones.find((z) => z.type === 'wasapi');
      await apiPost('/api/streaming/yt/play-query', {
        zoneId: zone?.id || 'wasapi-default',
        query: `${tItem.artist} ${tItem.title} audio`,
        title: tItem.title,
        artist: tItem.artist,
        album: tItem.album || 'Spotify',
        thumbnail: tItem.thumbnail,
        duration_sec: tItem.duration_sec,
      });
      showToast(`Playing: ${tItem.title}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not play track', 'error');
    } finally {
      setPlayingId(null);
    }
  };

  const addToLibrary = async (tItem: any) => {
    setImportingId(tItem.id);
    try {
      await apiPost('/api/library/import-stream', {
        source: 'spotify',
        external_id: tItem.id,
        title: tItem.title,
        artist: tItem.artist,
        album: tItem.album || tItem.title,
        duration_sec: tItem.duration_sec,
        external_url: `https://open.spotify.com/track/${tItem.id}`,
        cover_url: tItem.thumbnail,
        codec: 'STREAM',
      });
      setImportedIds((prev) => new Set(prev).add(String(tItem.id)));
      showToast(`Added to library: ${tItem.title}`, 'success');
    } catch {
      showToast('Could not save track to library', 'error');
    } finally {
      setImportingId(null);
    }
  };

  const renderTrackRow = (tItem: any) => {
    const inLib = importedIds.has(String(tItem.id));
    return (
      <div key={tItem.id} className="flex items-center gap-3 p-2.5 rounded-xl bg-card/50 hover:bg-card border border-border/40">
        <div className="w-10 h-10 shrink-0"><Artwork src={tItem.thumbnail} alt={tItem.title} /></div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold truncate">{tItem.title}</div>
          <div className="text-[11px] text-secondary truncate">{tItem.artist}{tItem.album ? ` · ${tItem.album}` : ''}</div>
        </div>
        <span className="text-[10px] font-mono text-secondary">{formatTime(tItem.duration_sec)}</span>
        {inLib ? (
          <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-highq/15 border border-highq/30 text-highq text-[11px] font-medium shrink-0">
            <Check className="w-3 h-3" /> In Library
          </span>
        ) : (
          <button
            onClick={() => addToLibrary(tItem)}
            disabled={importingId === tItem.id}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-panel hover:bg-elevated border border-border text-[11px] font-medium shrink-0"
          >
            <Plus className="w-3 h-3" /> {importingId === tItem.id ? '...' : 'Library'}
          </button>
        )}
        <button
          onClick={() => playViaYt(tItem)}
          disabled={playingId === tItem.id}
          className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-[11px] font-semibold shrink-0"
        >
          {playingId === tItem.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3 fill-current" />}
          Play
        </button>
      </div>
    );
  };

  if (!status?.spotifyConnected) {
    return (
      <div className="max-w-2xl space-y-4">
        <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold">Connect Spotify Direct (OAuth PKCE)</div>
              <div className="text-xs text-secondary">No Music Assistant or extra server required</div>
            </div>
            <a
              href="https://developer.spotify.com/dashboard"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-semibold"
            >
              Open Spotify Dashboard <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <ol className="text-xs text-secondary space-y-1.5 list-decimal list-inside leading-relaxed">
            <li>Create a free app in Spotify Developer Dashboard.</li>
            <li>
              Paste this exact <strong>Redirect URI</strong> into your app settings:
              <div className="mt-1.5 flex items-center gap-2 bg-panel border border-border rounded-lg px-3 py-1.5 font-mono text-[11px] text-primary">
                <span className="truncate flex-1">{status?.spotifyRedirectUri || 'http://127.0.0.1:4747/api/streaming/spotify/callback'}</span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(status?.spotifyRedirectUri || 'http://127.0.0.1:4747/api/streaming/spotify/callback');
                    showToast('Redirect URI copied', 'success');
                  }}
                  className="text-accent hover:text-accent-hover"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </li>
            <li>Paste your <strong>Client ID</strong> below:</li>
          </ol>
          <div className="flex gap-2">
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Spotify Client ID..."
              className="flex-1 bg-panel border border-border rounded-lg px-3 py-2 text-xs font-mono"
            />
            <button onClick={connectSpotify} className="px-4 py-2 rounded-full bg-emerald-500 text-black text-xs font-semibold">
              Connect Spotify
            </button>
          </div>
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
            placeholder="Search tracks on Spotify..."
            className="flex-1 bg-transparent outline-none text-sm text-primary"
          />
        </div>
        <button type="submit" className="px-5 py-2 rounded-full bg-accent text-white text-xs font-semibold">Search</button>
      </form>

      {selectedPlaylist ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSelectedPlaylist(null)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border text-xs font-medium hover:bg-elevated"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
            <h3 className="font-editorial text-2xl font-semibold truncate">{selectedPlaylist.name}</h3>
          </div>
          {loadingPlaylist ? (
            <div className="text-xs text-secondary py-6 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading tracks...</div>
          ) : playlistError ? (
            <div className="text-xs text-lowq bg-lowq/10 border border-lowq/30 rounded-xl p-4">{playlistError}</div>
          ) : playlistTracks.length === 0 ? (
            <div className="text-xs text-secondary py-6">No tracks returned for this playlist.</div>
          ) : (
            <div className="space-y-1.5">{playlistTracks.map(renderTrackRow)}</div>
          )}
        </div>
      ) : (
        <>
          {tracks.length > 0 && <div className="space-y-1.5">{tracks.map(renderTrackRow)}</div>}

          {playlists.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-editorial text-2xl font-semibold">Your Spotify Playlists</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
                {playlists.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => openPlaylist(p)}
                    className="group text-left space-y-1.5 min-w-0"
                  >
                    <div className="aspect-square rounded-xl overflow-hidden bg-card shadow-sm group-hover:shadow-lg transition">
                      {p.thumbnail ? (
                        <Artwork src={p.thumbnail} alt={p.name} rounded="rounded-xl" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Music2 className="w-8 h-8 text-secondary opacity-50" />
                        </div>
                      )}
                    </div>
                    <div className="text-xs font-semibold truncate group-hover:text-accent">{p.name}</div>
                    <div className="text-[11px] text-secondary truncate">
                      {typeof p.tracks_total === 'number' && p.tracks_total > 0 ? `${p.tracks_total} tracks` : p.owner}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
