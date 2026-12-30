import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { getSetting, setSetting } from '../db/index.js';

const execFileAsync = promisify(execFile);

export const YTDLP_BINARY =
  process.env.YTDLP_PATH || (fs.existsSync('D:\\AI\\tools\\yt-dlp\\yt-dlp.exe') ? 'D:\\AI\\tools\\yt-dlp\\yt-dlp.exe' : 'yt-dlp');

const SPOTIFY_REDIRECT_URI = 'http://127.0.0.1:4747/api/streaming/spotify/callback';
let pkceVerifier = '';

export function isYtDlpAvailable(): boolean {
  if (fs.existsSync(YTDLP_BINARY)) return true;
  return false;
}

export async function getDirectStreamingStatus() {
  return {
    ytdlpAvailable: isYtDlpAvailable(),
    ytdlpPath: YTDLP_BINARY,
    spotifyClientIdConfigured: Boolean(getSetting('spotify_client_id', '').trim()),
    spotifyConnected: Boolean(getSetting('spotify_access_token', '').trim()),
    spotifyRedirectUri: SPOTIFY_REDIRECT_URI,
    spotifyDashboardUrl: 'https://developer.spotify.com/dashboard',
    tidalDocsUrl: 'https://developer.tidal.com/dashboard',
    maConfigured: Boolean(getSetting('ma_token', '').trim()),
  };
}

export interface YtSearchItem {
  id: string;
  title: string;
  artist: string;
  duration_sec: number;
  thumbnail: string | null;
  url: string;
  provider: 'ytmusic';
}

export async function ytSearch(query: string, limit = 12): Promise<YtSearchItem[]> {
  const q = query.trim();
  if (!q) return [];
  const { stdout } = await execFileAsync(
    YTDLP_BINARY,
    ['--dump-json', '--flat-playlist', '--no-warnings', `ytsearch${Math.min(20, limit)}:${q} audio`],
    { timeout: 20000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }
  );

  const items: YtSearchItem[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const data = JSON.parse(line);
      const id = String(data.id || '');
      if (!id) continue;
      const thumb =
        data.thumbnail ||
        (Array.isArray(data.thumbnails) && data.thumbnails.length > 0
          ? data.thumbnails[data.thumbnails.length - 1].url
          : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
      items.push({
        id,
        title: String(data.title || 'Sin título'),
        artist: String(data.uploader || data.channel || 'YouTube Music'),
        duration_sec: Number(data.duration) || 0,
        thumbnail: thumb,
        url: data.url && String(data.url).startsWith('http') ? data.url : `https://www.youtube.com/watch?v=${id}`,
        provider: 'ytmusic',
      });
    } catch {
      // skip malformed line
    }
  }
  return items;
}

export async function ytResolveStreamUrl(videoUrl: string): Promise<string> {
  const { stdout } = await execFileAsync(
    YTDLP_BINARY,
    ['-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-warnings', '-g', videoUrl],
    { timeout: 20000, windowsHide: true }
  );
  const url = stdout.split(/\r?\n/).find((l) => l.startsWith('http'));
  if (!url) throw new Error('No se pudo resolver la URL de audio.');
  return url.trim();
}

// ===== Spotify OAuth PKCE =====

export function saveSpotifyClientId(clientId: string) {
  setSetting('spotify_client_id', clientId.trim());
}

export function getSpotifyAuthUrl(): string {
  const clientId = getSetting('spotify_client_id', '').trim();
  if (!clientId) throw new Error('Configurá primero tu Spotify Client ID.');

  pkceVerifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(pkceVerifier).digest('base64url');

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: SPOTIFY_REDIRECT_URI,
    scope: 'playlist-read-private playlist-read-collaborative user-library-read user-read-private',
    code_challenge_method: 'S256',
    code_challenge: challenge,
  });

  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

export async function handleSpotifyCallback(code: string): Promise<void> {
  const clientId = getSetting('spotify_client_id', '').trim();
  if (!clientId || !pkceVerifier) throw new Error('Sesión PKCE inválida.');

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: SPOTIFY_REDIRECT_URI,
    client_id: clientId,
    code_verifier: pkceVerifier,
  });

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    throw new Error(`Spotify token error ${res.status}: ${err.slice(0, 160)}`);
  }
  const data = (await res.json()) as any;
  if (data.access_token) setSetting('spotify_access_token', data.access_token);
  if (data.refresh_token) setSetting('spotify_refresh_token', data.refresh_token);
}

async function spotifyApi(endpoint: string): Promise<any> {
  const token = getSetting('spotify_access_token', '').trim();
  if (!token) throw new Error('Spotify no conectado.');
  let res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    const refresh = getSetting('spotify_refresh_token', '').trim();
    const clientId = getSetting('spotify_client_id', '').trim();
    if (refresh && clientId) {
      const rBody = new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refresh,
        client_id: clientId,
      });
      const rRes = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: rBody.toString(),
      });
      if (rRes.ok) {
        const rd = (await rRes.json()) as any;
        if (rd.access_token) {
          setSetting('spotify_access_token', rd.access_token);
          res = await fetch(`https://api.spotify.com/v1${endpoint}`, {
            headers: { Authorization: `Bearer ${rd.access_token}` },
          });
        }
      }
    }
  }
  if (!res.ok) throw new Error(`Spotify API error ${res.status}`);
  return res.json();
}

export async function spotifySearch(query: string, limit = 12) {
  const data = await spotifyApi(`/search?q=${encodeURIComponent(query)}&type=track&limit=${limit}`);
  const tracks = data?.tracks?.items || [];
  return tracks.map((t: any) => ({
    id: t.id,
    title: t.name,
    artist: (t.artists || []).map((a: any) => a.name).join(', '),
    album: t.album?.name || '',
    duration_sec: Math.round((t.duration_ms || 0) / 1000),
    thumbnail: t.album?.images?.[0]?.url || null,
    provider: 'spotify',
  }));
}

export async function spotifyUserPlaylists() {
  const data = await spotifyApi('/me/playlists?limit=30');
  const items = data?.items || [];
  return items
    .filter(Boolean)
    .map((p: any) => ({
      id: p.id,
      name: p.name,
      owner: p.owner?.display_name || 'Spotify',
      tracks_total: p.tracks?.total ?? p.items?.total ?? null,
      thumbnail: p.images?.[0]?.url || null,
    }));
}

export async function spotifyPlaylistTracks(playlistId: string, limit = 50) {
  let data: any;
  try {
    data = await spotifyApi(`/playlists/${encodeURIComponent(playlistId)}/tracks?limit=${Math.min(100, limit)}`);
  } catch {
    data = await spotifyApi(`/playlists/${encodeURIComponent(playlistId)}/items?limit=${Math.min(100, limit)}`);
  }
  const rows = data?.items || [];
  return rows
    .map((it: any) => it?.track || it?.item || it)
    .filter((t: any) => t && t.id && t.name)
    .map((t: any) => ({
      id: t.id,
      title: t.name,
      artist: (t.artists || []).map((a: any) => a.name).join(', ') || 'Spotify',
      album: t.album?.name || '',
      duration_sec: Math.round((t.duration_ms || 0) / 1000),
      thumbnail: t.album?.images?.[0]?.url || null,
      provider: 'spotify',
    }));
}
