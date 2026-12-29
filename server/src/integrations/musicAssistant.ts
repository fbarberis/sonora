import { getSetting, setSetting } from '../db/index.js';

export const DEFAULT_MA_URL = 'http://192.168.68.137:8095';

export interface MaConfig {
  url: string;
  hasToken: boolean;
}

export interface MaStatus {
  url: string;
  hasToken: boolean;
  reachable: boolean;
  authenticated: boolean;
  serverName?: string;
  serverVersion?: string;
  providers: Array<{ domain: string; name: string; instance_id?: string; available?: boolean }>;
  playersCount: number;
  error?: string;
}

export interface NormalizedMaItem {
  item_id: string;
  uri: string;
  name: string;
  subtitle: string;
  provider: string; // 'tidal' | 'spotify' | 'ytmusic' | 'builtin' | ...
  media_type: 'track' | 'album' | 'artist' | 'playlist' | 'radio';
  image: string | null;
  duration_sec?: number;
  year?: number | null;
}

export function getMaConfig(): MaConfig {
  const url = (getSetting('ma_url', DEFAULT_MA_URL) || DEFAULT_MA_URL).replace(/\/+$/, '');
  const token = getSetting('ma_token', '').trim();
  return { url, hasToken: token.length > 0 };
}

export function saveMaConfig(input: { url?: string; token?: string }): MaConfig {
  if (typeof input.url === 'string' && input.url.trim()) {
    setSetting('ma_url', input.url.trim().replace(/\/+$/, ''));
  }
  if (typeof input.token === 'string') {
    setSetting('ma_token', input.token.trim());
  }
  return getMaConfig();
}

function getAuthHeaders(): Record<string, string> {
  const token = getSetting('ma_token', '').trim();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function maCommand<T = any>(command: string, args: Record<string, any> = {}): Promise<T> {
  const { url, hasToken } = getMaConfig();
  if (!hasToken) {
    throw new Error('Music Assistant token not configured');
  }

  const res = await fetch(`${url}/api`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ command, args }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`MA API ${command} failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

function resolveImageProxy(rawPath: string | null | undefined, maUrl: string): string | null {
  if (!rawPath) return null;
  if (rawPath.startsWith('/')) {
    return `/api/ma/image?url=${encodeURIComponent(`${maUrl}${rawPath}`)}`;
  }
  if (rawPath.startsWith(maUrl)) {
    return `/api/ma/image?url=${encodeURIComponent(rawPath)}`;
  }
  if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    return `/api/ma/image?url=${encodeURIComponent(rawPath)}`;
  }
  return null;
}

export function normalizeMaItem(raw: any, mediaType: NormalizedMaItem['media_type'], maUrl = DEFAULT_MA_URL): NormalizedMaItem {
  const mappings: any[] = Array.isArray(raw?.provider_mappings) ? raw.provider_mappings : [];
  const rawProv = String(
    mappings[0]?.provider_domain || raw?.provider || ''
  ).toLowerCase();

  let provider = rawProv || 'music_assistant';
  if (rawProv.includes('tidal')) provider = 'tidal';
  else if (rawProv.includes('spotify')) provider = 'spotify';
  else if (rawProv.includes('ytmusic') || rawProv.includes('youtube')) provider = 'ytmusic';
  else if (rawProv.includes('filesystem') || rawProv.includes('builtin')) provider = 'local';

  const artists = Array.isArray(raw?.artists)
    ? raw.artists.map((a: any) => a?.name || a).filter(Boolean).join(', ')
    : '';
  const albumName = raw?.album?.name || '';
  let subtitle = '';
  if (mediaType === 'track') subtitle = [artists, albumName].filter(Boolean).join(' · ');
  else if (mediaType === 'album') subtitle = [artists, raw?.year].filter(Boolean).join(' · ');
  else if (mediaType === 'playlist') subtitle = raw?.owner || provider.toUpperCase();
  else subtitle = provider.toUpperCase();

  const imgObj = raw?.image || raw?.metadata?.images?.[0] || raw?.album?.metadata?.images?.[0] || null;
  const imgPath = typeof imgObj === 'string' ? imgObj : imgObj?.path || null;

  return {
    item_id: String(raw?.item_id || ''),
    uri: String(raw?.uri || ''),
    name: String(raw?.name || 'Sin título'),
    subtitle,
    provider,
    media_type: mediaType,
    image: resolveImageProxy(imgPath, maUrl),
    duration_sec: typeof raw?.duration === 'number' ? raw.duration : undefined,
    year: typeof raw?.year === 'number' ? raw.year : null,
  };
}

export async function getMaStatus(): Promise<MaStatus> {
  const { url, hasToken } = getMaConfig();
  let reachable = false;
  let serverName: string | undefined;
  let serverVersion: string | undefined;

  try {
    const res = await fetch(`${url}/info`, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const info = (await res.json()) as any;
      reachable = true;
      serverName = info.name;
      serverVersion = info.server_version;
    }
  } catch (err: any) {
    return {
      url,
      hasToken,
      reachable: false,
      authenticated: false,
      providers: [],
      playersCount: 0,
      error: err?.message || 'No se pudo conectar con Music Assistant',
    };
  }

  if (!hasToken) {
    return {
      url,
      hasToken: false,
      reachable,
      authenticated: false,
      serverName,
      serverVersion,
      providers: [],
      playersCount: 0,
    };
  }

  try {
    const players = (await maCommand<any[]>('players/all')) || [];
    let providers: MaStatus['providers'] = [];
    try {
      const rawProviders = (await maCommand<any[]>('config/providers')) || [];
      providers = rawProviders
        .filter((p: any) => p?.type === 'music' && p?.enabled !== false)
        .map((p: any) => ({
          domain: p.domain,
          name: p.name || p.domain,
          instance_id: p.instance_id,
          available: p.available !== false,
        }));
    } catch {
      // fallback silently if config/providers unavailable
    }

    return {
      url,
      hasToken: true,
      reachable: true,
      authenticated: true,
      serverName,
      serverVersion,
      providers,
      playersCount: Array.isArray(players) ? players.length : 0,
    };
  } catch (err: any) {
    return {
      url,
      hasToken: true,
      reachable: true,
      authenticated: false,
      serverName,
      serverVersion,
      providers: [],
      playersCount: 0,
      error: err?.message || 'Token inválido o rechazado',
    };
  }
}

export async function maSearch(query: string, limit = 15) {
  const { url } = getMaConfig();
  const q = query.trim();
  if (!q) return { tracks: [], albums: [], artists: [], playlists: [] };

  const res = await maCommand<any>('music/search', {
    search_query: q,
    media_types: ['track', 'album', 'artist', 'playlist'],
    limit,
  });

  return {
    tracks: (res?.tracks || []).map((t: any) => normalizeMaItem(t, 'track', url)),
    albums: (res?.albums || []).map((a: any) => normalizeMaItem(a, 'album', url)),
    artists: (res?.artists || []).map((ar: any) => normalizeMaItem(ar, 'artist', url)),
    playlists: (res?.playlists || []).map((p: any) => normalizeMaItem(p, 'playlist', url)),
  };
}

export async function maLibraryItems(kind: 'albums' | 'artists' | 'playlists' | 'tracks', limit = 48) {
  const { url } = getMaConfig();
  const res = await maCommand<any[]>(`music/${kind}/library_items`, { limit, offset: 0 });
  const mediaType: NormalizedMaItem['media_type'] =
    kind === 'albums' ? 'album' : kind === 'artists' ? 'artist' : kind === 'playlists' ? 'playlist' : 'track';
  return (Array.isArray(res) ? res : []).map((it) => normalizeMaItem(it, mediaType, url));
}

export async function maAlbumTracks(itemId: string, provider: string) {
  const { url } = getMaConfig();
  const res = await maCommand<any[]>('music/albums/album_tracks', {
    item_id: itemId,
    provider_instance_id_or_domain: provider,
  });
  return (Array.isArray(res) ? res : []).map((t) => normalizeMaItem(t, 'track', url));
}

export async function maPlaylistTracks(itemId: string, provider: string) {
  const { url } = getMaConfig();
  const res = await maCommand<any[]>('music/playlists/playlist_tracks', {
    item_id: itemId,
    provider_instance_id_or_domain: provider,
  });
  return (Array.isArray(res) ? res : []).map((t) => normalizeMaItem(t, 'track', url));
}

export async function maListPlayers() {
  const raw = (await maCommand<any[]>('players/all')) || [];
  return raw
    .filter((p) => p?.available !== false)
    .map((p) => ({
      player_id: p.player_id,
      name: p.display_name || p.name || p.player_id,
      state: p.state || 'idle',
      volume_level: typeof p.volume_level === 'number' ? p.volume_level : 50,
      type: p.type || 'player',
      current_media: p.current_media
        ? {
            title: p.current_media.title || '',
            artist: p.current_media.artist || '',
            album: p.current_media.album || '',
            image_url: p.current_media.image_url || null,
          }
        : null,
    }));
}

export async function maPlayMedia(playerId: string, uri: string, option = 'play') {
  return maCommand('player_queues/play_media', {
    queue_id: playerId,
    media: uri,
    option,
  });
}

export async function maPlayerCmd(playerId: string, cmd: string, volume?: number) {
  switch (cmd) {
    case 'play': return maCommand('players/cmd/play', { player_id: playerId });
    case 'pause': return maCommand('players/cmd/pause', { player_id: playerId });
    case 'toggle': return maCommand('players/cmd/play_pause', { player_id: playerId });
    case 'next': return maCommand('players/cmd/next', { player_id: playerId });
    case 'previous': return maCommand('players/cmd/previous', { player_id: playerId });
    case 'stop': return maCommand('players/cmd/stop', { player_id: playerId });
    case 'volume_set':
      return maCommand('players/cmd/volume_set', {
        player_id: playerId,
        volume_level: Math.max(0, Math.min(100, Math.round(volume ?? 50))),
      });
    default:
      throw new Error(`Unsupported MA player command: ${cmd}`);
  }
}

export async function fetchMaImage(rawUrl: string): Promise<{ buffer: Buffer; contentType: string } | null> {
  const { url } = getMaConfig();
  const headers: Record<string, string> = {};
  if (rawUrl.startsWith(url)) {
    const token = getSetting('ma_token', '').trim();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  try {
    const res = await fetch(rawUrl, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const buffer = Buffer.from(await res.arrayBuffer());
    return { buffer, contentType };
  } catch {
    return null;
  }
}
