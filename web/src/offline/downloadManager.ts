import { Track, Album } from '../types';

const DB_NAME = 'sonora-offline-db';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';
export const AUDIO_CACHE_NAME = 'sonora-offline-audio-v1';

export type DownloadQuality = 'original' | 'mp3_320';

export interface DownloadedTrackRecord {
  id: number;
  title: string;
  artist_name: string;
  album_id: number;
  album_title: string;
  cover_path: string | null;
  duration_sec: number;
  format_summary: string;
  quality: DownloadQuality;
  sizeBytes: number;
  cacheUrl: string;
  downloadedAt: string;
  lyrics_lrc?: string | null;
  lyrics_plain?: string | null;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listDownloadedTracks(): Promise<DownloadedTrackRecord[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result || []) as DownloadedTrackRecord[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function isTrackDownloaded(trackId: number): Promise<boolean> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getKey(trackId);
      req.onsuccess = () => resolve(req.result !== undefined);
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function downloadTrack(
  track: Track,
  quality: DownloadQuality = 'mp3_320',
  album?: Partial<Album>
): Promise<DownloadedTrackRecord> {
  const cacheUrl = `/api/download/${track.id}?quality=${quality}`;
  const res = await fetch(cacheUrl);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);

  const blob = await res.blob();
  const sizeBytes = blob.size;

  if ('caches' in window) {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    await cache.put(cacheUrl, new Response(blob, { headers: { 'Content-Type': blob.type || 'audio/mpeg' } }));
    const cover = album?.cover_path || track.cover_path;
    if (cover) {
      try {
        const imgRes = await fetch(cover);
        if (imgRes.ok) await cache.put(cover, imgRes.clone());
      } catch {
        // ignore cover cache failure
      }
    }
  }

  let lyricsLrc: string | null = (track as any).lyrics_lrc || null;
  let lyricsPlain: string | null = (track as any).lyrics_plain || null;
  if (!lyricsLrc && !lyricsPlain) {
    try {
      const metaRes = await fetch(`/api/tracks/${track.id}`);
      if (metaRes.ok) {
        const meta = await metaRes.json();
        lyricsLrc = meta?.lyrics_lrc || meta?.track?.lyrics_lrc || null;
        lyricsPlain = meta?.lyrics_plain || meta?.track?.lyrics_plain || null;
      }
    } catch {
      // best-effort offline lyrics caching
    }
  }

  const record: DownloadedTrackRecord = {
    id: track.id,
    title: track.title,
    artist_name: track.artist_name || album?.album_artist || '',
    album_id: track.album_id || album?.id || 0,
    album_title: track.album_title || album?.title || '',
    cover_path: album?.cover_path || track.cover_path || null,
    duration_sec: track.duration_sec || 0,
    format_summary: quality === 'mp3_320' ? 'MP3 320k' : track.format_summary || track.codec || 'FLAC',
    quality,
    sizeBytes,
    cacheUrl,
    downloadedAt: new Date().toISOString(),
    lyrics_lrc: lyricsLrc,
    lyrics_plain: lyricsPlain,
  };

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return record;
}

export async function downloadAlbum(
  album: Album,
  tracks: Track[],
  quality: DownloadQuality,
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  let done = 0;
  for (const t of tracks) {
    await downloadTrack(t, quality, album);
    done++;
    onProgress?.(done, tracks.length);
  }
  return done;
}

export async function getOfflineAudioObjectUrl(trackId: number): Promise<string | null> {
  const all = await listDownloadedTracks();
  const rec = all.find((r) => r.id === trackId);
  if (!rec || !('caches' in window)) return null;
  const cache = await caches.open(AUDIO_CACHE_NAME);
  const match = await cache.match(rec.cacheUrl);
  if (!match) return null;
  const blob = await match.blob();
  return URL.createObjectURL(blob);
}

export async function deleteDownloadedTrack(trackId: number): Promise<void> {
  const all = await listDownloadedTracks();
  const rec = all.find((r) => r.id === trackId);
  if (rec && 'caches' in window) {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    await cache.delete(rec.cacheUrl);
  }
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(trackId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllDownloads(): Promise<void> {
  if ('caches' in window) {
    await caches.delete(AUDIO_CACHE_NAME);
  }
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineStorageBytes(): Promise<number> {
  const all = await listDownloadedTracks();
  return all.reduce((sum, r) => sum + (r.sizeBytes || 0), 0);
}
