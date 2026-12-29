import fs from 'node:fs';
import path from 'node:path';
import { ARTWORK_DIR, getDb } from '../db/index.js';

const USER_AGENT = 'SonoraMusicPlayer/1.1 (clean-room open-source)';
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png']);
const SCAN_SUBDIRS = ['artwork', 'scans', 'covers', 'cover', 'booklet', 'art'];

export function cleanAlbumTitle(title: string): string {
  return String(title || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*(?:sacd|mfsl|hybrid|remaster|deluxe|edition|version|mono|stereo|flac|dsd|24-\d+|lp|cd|\d{4})[^)]*\)/gi, ' ')
    .replace(/\b(?:flac|dsd|dsf|sacd|mfsl|24-96|24-48|24-192|16-44|hi-res)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normMatch(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function titleMatches(queryTitle: string, candidateTitle: string): boolean {
  const q = normMatch(queryTitle);
  const c = normMatch(candidateTitle);
  if (!q || !c) return false;
  if (c.includes(q) || q.includes(c)) return true;
  // Prefix / word overlap check
  const words = cleanAlbumTitle(queryTitle)
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  if (words.length === 0) return false;
  const hit = words.filter((w) => c.includes(normMatch(w))).length;
  return hit / words.length >= 0.6;
}

function findLocalFolderCover(folderPath: string | null): string | null {
  if (!folderPath || !fs.existsSync(folderPath)) return null;

  const dirsToCheck = [folderPath];
  try {
    const entries = fs.readdirSync(folderPath, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.isDirectory() && SCAN_SUBDIRS.includes(ent.name.toLowerCase())) {
        dirsToCheck.push(path.join(folderPath, ent.name));
      }
    }
  } catch {
    // ignore
  }

  let bestPreferred: { file: string; size: number } | null = null;
  let bestLargest: { file: string; size: number } | null = null;

  for (const dir of dirsToCheck) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (!IMAGE_EXTS.has(ext)) continue;
      const full = path.join(dir, ent.name);
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        continue;
      }
      if (size < 5000) continue;
      const low = ent.name.toLowerCase();
      if (/front|cover|folder|album/.test(low) && !/back|rear|disc|cd|tray|inlay/.test(low)) {
        if (!bestPreferred || size > bestPreferred.size) {
          bestPreferred = { file: full, size };
        }
      }
      if (!/back|rear|tray|inlay/.test(low)) {
        if (!bestLargest || size > bestLargest.size) {
          bestLargest = { file: full, size };
        }
      }
    }
  }

  return bestPreferred?.file || bestLargest?.file || null;
}

async function downloadImage(url: string, albumId: number): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 2048) return null;
    fs.mkdirSync(ARTWORK_DIR, { recursive: true });
    const ext = ct.includes('png') ? 'png' : 'jpg';
    const outPath = path.join(ARTWORK_DIR, `album_${albumId}.${ext}`);
    fs.writeFileSync(outPath, buf);
    return `/artwork/album_${albumId}.${ext}`;
  } catch {
    return null;
  }
}

async function tryItunes(artist: string, cleanTitle: string, albumId: number): Promise<string | null> {
  const term = [artist !== 'Unknown Artist' ? artist : '', cleanTitle].filter(Boolean).join(' ').trim();
  if (!term) return null;
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&limit=5`,
      { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const list = Array.isArray(data?.results) ? data.results : [];
    const hit = list.find((r: any) => titleMatches(cleanTitle, r.collectionName || ''));
    if (!hit?.artworkUrl100) return null;
    const hdUrl = String(hit.artworkUrl100).replace('100x100bb', '1000x1000bb');
    return await downloadImage(hdUrl, albumId);
  } catch {
    return null;
  }
}

async function tryDeezer(artist: string, cleanTitle: string, albumId: number): Promise<string | null> {
  const q = [artist !== 'Unknown Artist' ? artist : '', cleanTitle].filter(Boolean).join(' ').trim();
  if (!q) return null;
  try {
    const res = await fetch(`https://api.deezer.com/search/album?q=${encodeURIComponent(q)}&limit=5`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const list = Array.isArray(data?.data) ? data.data : [];
    const hit = list.find((r: any) => titleMatches(cleanTitle, r.title || ''));
    const imgUrl = hit?.cover_xl || hit?.cover_big || hit?.cover_medium;
    if (!imgUrl) return null;
    return await downloadImage(imgUrl, albumId);
  } catch {
    return null;
  }
}

async function tryCoverArtArchive(artist: string, cleanTitle: string, albumId: number): Promise<string | null> {
  try {
    const parts = [`release:${encodeURIComponent(cleanTitle)}`];
    if (artist && artist !== 'Unknown Artist') {
      parts.push(`AND+artist:${encodeURIComponent(artist)}`);
    }
    const res = await fetch(`https://musicbrainz.org/ws/2/release/?query=${parts.join('+')}&limit=3&fmt=json`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const rels = Array.isArray(data?.releases) ? data.releases : [];
    for (const rel of rels.slice(0, 2)) {
      if (!rel?.id) continue;
      const saved = await downloadImage(`https://coverartarchive.org/release/${rel.id}/front-500`, albumId);
      if (saved) return saved;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchCoverForAlbum(
  albumId: number
): Promise<{ ok: boolean; source: string | null; coverPath: string | null }> {
  const db = getDb();
  const album = db.prepare('SELECT id, title, album_artist, folder_path FROM albums WHERE id = ?').get(albumId) as any;
  if (!album) return { ok: false, source: null, coverPath: null };

  const cleanTitle = cleanAlbumTitle(album.title);
  const artist = String(album.album_artist || '').trim();

  // Tier 1: Local folder / subfolders
  const localFile = findLocalFolderCover(album.folder_path);
  if (localFile) {
    try {
      fs.mkdirSync(ARTWORK_DIR, { recursive: true });
      const ext = path.extname(localFile).toLowerCase() === '.png' ? 'png' : 'jpg';
      const outPath = path.join(ARTWORK_DIR, `album_${albumId}.${ext}`);
      fs.copyFileSync(localFile, outPath);
      const coverPath = `/artwork/album_${albumId}.${ext}`;
      db.prepare('UPDATE albums SET cover_path = ? WHERE id = ?').run(coverPath, albumId);
      return { ok: true, source: 'local-folder', coverPath };
    } catch {
      // continue to online tiers
    }
  }

  // Tier 2: iTunes 1000x1000 HD
  const itunesCover = await tryItunes(artist, cleanTitle, albumId);
  if (itunesCover) {
    db.prepare('UPDATE albums SET cover_path = ? WHERE id = ?').run(itunesCover, albumId);
    return { ok: true, source: 'itunes', coverPath: itunesCover };
  }

  // Tier 3: Deezer 1000x1000 HD
  const deezerCover = await tryDeezer(artist, cleanTitle, albumId);
  if (deezerCover) {
    db.prepare('UPDATE albums SET cover_path = ? WHERE id = ?').run(deezerCover, albumId);
    return { ok: true, source: 'deezer', coverPath: deezerCover };
  }

  // Tier 4: MusicBrainz + Cover Art Archive
  const caaCover = await tryCoverArtArchive(artist, cleanTitle, albumId);
  if (caaCover) {
    db.prepare('UPDATE albums SET cover_path = ? WHERE id = ?').run(caaCover, albumId);
    return { ok: true, source: 'coverartarchive', coverPath: caaCover };
  }

  return { ok: false, source: null, coverPath: null };
}

export async function fetchAllMissingCovers() {
  const db = getDb();
  const missing = db
    .prepare("SELECT id, title, album_artist FROM albums WHERE cover_path IS NULL OR cover_path = '' ORDER BY id")
    .all() as Array<{ id: number; title: string; album_artist: string }>;

  let fetched = 0;
  const sources: Record<string, number> = {};
  const remaining: Array<{ id: number; title: string; album_artist: string }> = [];

  for (const al of missing) {
    const res = await fetchCoverForAlbum(al.id);
    if (res.ok && res.source) {
      fetched++;
      sources[res.source] = (sources[res.source] || 0) + 1;
    } else {
      remaining.push(al);
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return {
    totalMissing: missing.length,
    fetched,
    stillMissing: remaining.length,
    sources,
    remaining,
  };
}

async function downloadArtistImage(url: string, artistId: number): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 3000) return null;
    fs.mkdirSync(ARTWORK_DIR, { recursive: true });
    const ext = ct.includes('png') ? 'png' : 'jpg';
    const outPath = path.join(ARTWORK_DIR, `artist_${artistId}.${ext}`);
    fs.writeFileSync(outPath, buf);
    return `/artwork/artist_${artistId}.${ext}`;
  } catch {
    return null;
  }
}

export async function fetchArtistImage(
  artistId: number
): Promise<{ ok: boolean; source: string | null; imagePath: string | null }> {
  const db = getDb();
  const artist = db.prepare('SELECT id, name FROM artists WHERE id = ?').get(artistId) as
    | { id: number; name: string }
    | undefined;
  if (!artist || !artist.name || artist.name === 'Unknown Artist') {
    return { ok: false, source: null, imagePath: null };
  }

  const targetNorm = normMatch(artist.name);

  // Tier 1: Deezer 1000x1000 HD square artist portrait
  try {
    const res = await fetch(`https://api.deezer.com/search/artist?q=${encodeURIComponent(artist.name)}&limit=5`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = (await res.json()) as any;
      const list = Array.isArray(data?.data) ? data.data : [];
      const hit =
        list.find((it: any) => normMatch(it.name || '') === targetNorm) ||
        list.find((it: any) => {
          const n = normMatch(it.name || '');
          return n.length >= 3 && targetNorm.length >= 3 && (n.includes(targetNorm) || targetNorm.includes(n));
        });
      const imgUrl = hit?.picture_xl || hit?.picture_big;
      if (imgUrl && !String(imgUrl).includes('default')) {
        const saved = await downloadArtistImage(imgUrl, artistId);
        if (saved) {
          db.prepare('UPDATE artists SET image_path = ? WHERE id = ?').run(saved, artistId);
          return { ok: true, source: 'deezer', imagePath: saved };
        }
      }
    }
  } catch {
    // fallback to Wikipedia
  }

  // Tier 2: Wikipedia ES / EN summary thumbnail
  for (const lang of ['es', 'en']) {
    try {
      const sRes = await fetch(
        `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          artist.name
        )}&srlimit=1&format=json`,
        { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(8000) }
      );
      if (!sRes.ok) continue;
      const sData = (await sRes.json()) as any;
      const title = sData?.query?.search?.[0]?.title;
      if (!title) continue;
      const sumRes = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(8000),
      });
      if (!sumRes.ok) continue;
      const sum = (await sumRes.json()) as any;
      const thumb = sum?.thumbnail?.source;
      if (thumb) {
        const saved = await downloadArtistImage(thumb, artistId);
        if (saved) {
          db.prepare('UPDATE artists SET image_path = ? WHERE id = ?').run(saved, artistId);
          return { ok: true, source: `wikipedia-${lang}`, imagePath: saved };
        }
      }
    } catch {
      // continue
    }
  }

  return { ok: false, source: null, imagePath: null };
}

export async function fetchAllMissingArtistImages() {
  const db = getDb();
  const missing = db
    .prepare(
      `SELECT DISTINCT ar.id, ar.name
       FROM artists ar
       LEFT JOIN albums a ON a.artist_id = ar.id
       LEFT JOIN tracks t ON t.artist_id = ar.id
       WHERE (ar.image_path IS NULL OR ar.image_path = '')
         AND ar.name != 'Unknown Artist'
         AND (a.id IS NOT NULL OR t.id IS NOT NULL)
       ORDER BY ar.id`
    )
    .all() as Array<{ id: number; name: string }>;

  let fetched = 0;
  const sources: Record<string, number> = {};
  let cursor = 0;
  const concurrency = 4;

  const worker = async () => {
    while (cursor < missing.length) {
      const idx = cursor++;
      const ar = missing[idx];
      const res = await fetchArtistImage(ar.id);
      if (res.ok && res.source) {
        fetched++;
        sources[res.source] = (sources[res.source] || 0) + 1;
      }
      await new Promise((r) => setTimeout(r, 80));
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  return {
    totalMissing: missing.length,
    fetched,
    stillMissing: missing.length - fetched,
    sources,
  };
}
