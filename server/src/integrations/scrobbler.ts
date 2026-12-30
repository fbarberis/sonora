import crypto from 'node:crypto';
import { getSetting } from '../db/index.js';

export interface ScrobbleTrackInput {
  title: string;
  artist?: string | null;
  album?: string | null;
  durationSec?: number | null;
  timestampSec?: number;
}

const FETCH_TIMEOUT_MS = 6000;

function signLastFmParams(params: Record<string, string>, secret: string): string {
  const keys = Object.keys(params)
    .filter((k) => k !== 'format' && k !== 'callback')
    .sort();
  const base = keys.map((k) => `${k}${params[k]}`).join('') + secret;
  return crypto.createHash('md5').update(base, 'utf8').digest('hex');
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function submitListenBrainz(
  track: ScrobbleTrackInput,
  listenType: 'playing_now' | 'single',
  overrideToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const token = (overrideToken ?? getSetting('listenbrainz_token', '')).trim();
  if (!token) return { ok: false, error: 'Missing ListenBrainz token' };

  const metadata: Record<string, any> = {
    artist_name: String(track.artist || 'Unknown Artist'),
    track_name: String(track.title || 'Unknown Track'),
  };
  if (track.album) metadata.release_name = String(track.album);
  if (track.durationSec && track.durationSec > 0) {
    metadata.additional_info = { duration_ms: Math.round(track.durationSec * 1000) };
  }

  const payloadItem: Record<string, any> = { track_metadata: metadata };
  if (listenType === 'single') {
    payloadItem.listened_at = track.timestampSec || Math.floor(Date.now() / 1000);
  }

  try {
    const res = await fetchWithTimeout('https://api.listenbrainz.org/1/submit-listens', {
      method: 'POST',
      headers: {
        Authorization: `Token ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ listen_type: listenType, payload: [payloadItem] }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, error: `ListenBrainz HTTP ${res.status}: ${txt.slice(0, 120)}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'ListenBrainz request failed' };
  }
}

export async function submitLastFm(
  track: ScrobbleTrackInput,
  method: 'track.updateNowPlaying' | 'track.scrobble'
): Promise<{ ok: boolean; error?: string }> {
  const apiKey = getSetting('lastfm_api_key', '').trim();
  const apiSecret = getSetting('lastfm_api_secret', '').trim();
  const sessionKey = getSetting('lastfm_session_key', '').trim();
  if (!apiKey || !apiSecret || !sessionKey) {
    return { ok: false, error: 'Missing Last.fm credentials' };
  }

  const params: Record<string, string> = {
    method,
    api_key: apiKey,
    sk: sessionKey,
    artist: String(track.artist || 'Unknown Artist'),
    track: String(track.title || 'Unknown Track'),
  };
  if (track.album) params.album = String(track.album);
  if (method === 'track.scrobble') {
    params.timestamp = String(track.timestampSec || Math.floor(Date.now() / 1000));
  } else if (track.durationSec && track.durationSec > 0) {
    params.duration = String(Math.round(track.durationSec));
  }

  params.api_sig = signLastFmParams(params, apiSecret);
  params.format = 'json';

  try {
    const res = await fetchWithTimeout('https://ws.audioscrobbler.com/2.0/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
    if (!res.ok) {
      return { ok: false, error: `Last.fm HTTP ${res.status}` };
    }
    const json = (await res.json().catch(() => null)) as any;
    if (json?.error) {
      return { ok: false, error: json.message || `Last.fm error ${json.error}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Last.fm request failed' };
  }
}

export async function validateListenBrainzToken(token: string): Promise<{ ok: boolean; user?: string; error?: string }> {
  const clean = token.trim();
  if (!clean) return { ok: false, error: 'Token vacío' };
  try {
    const res = await fetchWithTimeout('https://api.listenbrainz.org/1/validate-token', {
      method: 'GET',
      headers: { Authorization: `Token ${clean}` },
    });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok || !data?.valid) {
      return { ok: false, error: data?.message || `HTTP ${res.status}` };
    }
    return { ok: true, user: data.user_name };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'No se pudo conectar con ListenBrainz' };
  }
}

/**
 * Non-blocking fire-and-forget scrobble hook invoked on track play.
 */
export function scrobbleTrack(track: ScrobbleTrackInput, mode: 'playing_now' | 'scrobble' = 'scrobble'): void {
  const lbEnabled = getSetting('listenbrainz_enabled', 'false') === 'true';
  const lfEnabled = getSetting('lastfm_enabled', 'false') === 'true';
  if (!lbEnabled && !lfEnabled) return;

  if (lbEnabled) {
    submitListenBrainz(track, mode === 'playing_now' ? 'playing_now' : 'single').catch(() => {});
  }
  if (lfEnabled) {
    submitLastFm(track, mode === 'playing_now' ? 'track.updateNowPlaying' : 'track.scrobble').catch(() => {});
  }
}
