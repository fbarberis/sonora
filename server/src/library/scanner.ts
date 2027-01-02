import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseFile } from 'music-metadata';
import chokidar, { FSWatcher } from 'chokidar';
import { ARTWORK_DIR, getDb, rebuildFtsIndex } from '../db/index.js';
import { isLosslessCodec, formatSampleRate } from '../audio/signalPath.js';

const execFileAsync = promisify(execFile);

export const SUPPORTED_EXTENSIONS = new Set([
  '.flac', '.mp3', '.wav', '.alac', '.m4a', '.ogg', '.opus', '.aiff', '.aif', '.dsf', '.dff', '.wv', '.ape',
]);

export const COVER_FILENAMES = ['cover.jpg', 'cover.jpeg', 'cover.png', 'folder.jpg', 'folder.jpeg', 'folder.png', 'front.jpg', 'front.png'];

export interface ScanProgress {
  running: boolean;
  totalFiles: number;
  processedFiles: number;
  addedTracks: number;
  skippedTracks: number;
  unsupportedCount: number;
  currentPath: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
}

export type CreditCategory = 'Performer' | 'Composer' | 'Production' | 'Ensemble' | 'Conductor';

let scanState: ScanProgress = {
  running: false,
  totalFiles: 0,
  processedFiles: 0,
  addedTracks: 0,
  skippedTracks: 0,
  unsupportedCount: 0,
  currentPath: '',
  startedAt: null,
  finishedAt: null,
  error: null,
};

let watcher: FSWatcher | null = null;
let onProgressCb: ((p: ScanProgress) => void) | null = null;

export function setScanProgressListener(cb: (p: ScanProgress) => void) {
  onProgressCb = cb;
}

export function getScanProgress(): ScanProgress {
  return { ...scanState };
}

function emitProgress() {
  onProgressCb?.(getScanProgress());
}

function walkDir(dir: string, outAudio: string[], outM3u: string[], outUnsupported: Array<{ file: string; ext: string; reason: string }>) {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(full, outAudio, outM3u, outUnsupported);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        outAudio.push(full);
      } else if (ext === '.m3u' || ext === '.m3u8') {
        outM3u.push(full);
      } else if (ext === '.iso') {
        outUnsupported.push({
          file: full,
          ext,
          reason: 'SACD ISO requiere extracción previa (sacd_extract) a .dsf/.dff o FLAC.',
        });
      }
    }
  }
}

async function probeWithFfprobe(filePath: string): Promise<{
  codec?: string;
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  bitrate?: number;
  duration?: number;
  tags?: Record<string, string>;
}> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { timeout: 10000, windowsHide: true }
    );
    const data = JSON.parse(stdout);
    const audioStream = (data.streams || []).find((s: any) => s.codec_type === 'audio') || {};
    const format = data.format || {};
    const tags: Record<string, string> = {};
    for (const [k, v] of Object.entries(format.tags || {})) {
      tags[k.toLowerCase()] = String(v);
    }
    return {
      codec: audioStream.codec_name || undefined,
      sampleRate: audioStream.sample_rate ? Number(audioStream.sample_rate) : undefined,
      bitDepth: audioStream.bits_per_raw_sample
        ? Number(audioStream.bits_per_raw_sample)
        : audioStream.bits_per_sample
        ? Number(audioStream.bits_per_sample)
        : undefined,
      channels: audioStream.channels ? Number(audioStream.channels) : undefined,
      bitrate: format.bit_rate ? Number(format.bit_rate) : audioStream.bit_rate ? Number(audioStream.bit_rate) : undefined,
      duration: format.duration ? Number(format.duration) : undefined,
      tags,
    };
  } catch {
    return {};
  }
}

function findFolderCover(albumDir: string): string | null {
  try {
    const files = fs.readdirSync(albumDir);
    const lowerMap = new Map(files.map((f) => [f.toLowerCase(), f]));
    for (const candidate of COVER_FILENAMES) {
      if (lowerMap.has(candidate)) {
        return path.join(albumDir, lowerMap.get(candidate)!);
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function saveCoverImage(albumId: number, data: Uint8Array | Buffer, format = 'image/jpeg'): string {
  fs.mkdirSync(ARTWORK_DIR, { recursive: true });
  const ext = format.includes('png') ? 'png' : 'jpg';
  const outPath = path.join(ARTWORK_DIR, `album_${albumId}.${ext}`);
  fs.writeFileSync(outPath, data);
  return `/artwork/album_${albumId}.${ext}`;
}

function buildFormatSummary(codec: string, sampleRate: number, bitDepth: number, isDsd: boolean): string {
  if (isDsd) return formatSampleRate(sampleRate) || 'DSD64';
  const c = (codec || 'AUDIO').toUpperCase();
  if (c === 'FLAC' || c === 'ALAC' || c === 'WAV' || c === 'PCM' || c === 'AIFF') {
    const bd = bitDepth || 16;
    const sr = sampleRate >= 1000 ? `${Number((sampleRate / 1000).toFixed(1))}` : '';
    return sr ? `${c} ${bd}/${sr}` : `${c} ${bd}-bit`;
  }
  return c;
}

export async function scanSingleFile(filePath: string, force = false): Promise<'added' | 'updated' | 'skipped' | 'error'> {
  const db = getDb();
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return 'error';
  }

  const mtimeMs = Math.floor(stat.mtimeMs);
  const fileSize = stat.size;

  if (!force) {
    const existing = db.prepare('SELECT id, mtime_ms, file_size FROM tracks WHERE file_path = ?').get(filePath) as any;
    if (existing && existing.mtime_ms === mtimeMs && existing.file_size === fileSize) {
      return 'skipped';
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const isDsdExt = ext === '.dsf' || ext === '.dff';
  const dir = path.dirname(filePath);
  const fallbackTitle = path.basename(filePath, ext).replace(/^\d+[\s._-]+/, '').trim() || path.basename(filePath, ext);
  const fallbackAlbum = path.basename(dir) || 'Unknown Album';
  const parentDir = path.basename(path.dirname(dir));

  let title = fallbackTitle;
  let artistName = parentDir && parentDir !== 'Music' ? parentDir : 'Unknown Artist';
  let albumArtist = artistName;
  let albumTitle = fallbackAlbum;
  let year: number | null = null;
  let discNumber = 1;
  let trackNumber = 0;
  let genres: string[] = [];
  let label: string | null = null;
  let workTitle: string | null = null;
  let durationSec = 0;
  let codec = ext.replace('.', '').toUpperCase();
  let sampleRate = 0;
  let bitDepth = 0;
  let channels = 2;
  let bitrate = 0;
  let embeddedPic: { data: Uint8Array; format: string } | null = null;
  const extractedCredits: Array<{ name: string; role: string; category: CreditCategory }> = [];

  try {
    const mm = await parseFile(filePath, { skipPostHeaders: true, includeChapters: false });
    const c = mm.common;
    const f = mm.format;
    if (c.title) title = c.title.trim();
    if (c.artist) artistName = c.artist.trim();
    if (c.albumArtist) albumArtist = c.albumArtist.trim();
    else albumArtist = artistName;
    if (c.album) albumTitle = c.album.trim();
    if (c.year) year = c.year;
    if (c.discNumber) discNumber = c.discNumber;
    if (c.trackNumber) trackNumber = c.trackNumber;
    if (c.genres && c.genres.length > 0) genres = c.genres.map((g) => g.trim()).filter(Boolean);
    if (c.labels && c.labels.length > 0) label = c.labels[0].trim();
    const anyCommonWork = c as any;
    if (typeof anyCommonWork.work === 'string' && anyCommonWork.work.trim()) {
      workTitle = anyCommonWork.work.trim();
    } else if (typeof c.grouping === 'string' && c.grouping.trim()) {
      workTitle = c.grouping.trim();
    } else if (mm.native) {
      for (const tagList of Object.values(mm.native)) {
        if (!Array.isArray(tagList)) continue;
        for (const tag of tagList) {
          const tid = String(tag?.id || '').toUpperCase();
          if (tid === 'WORK' || tid === 'TIT1' || tid === 'CONTENTGROUP' || tid === '©WRK') {
            const val = typeof tag?.value === 'string' ? tag.value.trim() : '';
            if (val) {
              workTitle = val;
              break;
            }
          }
        }
        if (workTitle) break;
      }
    }
    if (c.picture && c.picture.length > 0) {
      embeddedPic = { data: c.picture[0].data, format: c.picture[0].format || 'image/jpeg' };
    }

    // Extract credits from embedded tags
    if (c.composers) {
      for (const name of c.composers) {
        if (name?.trim()) extractedCredits.push({ name: name.trim(), role: 'Composer', category: 'Composer' });
      }
    }
    if (c.lyricists) {
      for (const name of c.lyricists) {
        if (name?.trim()) extractedCredits.push({ name: name.trim(), role: 'Lyricist', category: 'Composer' });
      }
    }
    if (c.conductors) {
      for (const name of c.conductors) {
        if (name?.trim()) extractedCredits.push({ name: name.trim(), role: 'Conductor', category: 'Conductor' });
      }
    }
    const anyCommon = c as any;
    if (Array.isArray(anyCommon.performerInfo)) {
      for (const p of anyCommon.performerInfo) {
        if (p?.name?.trim()) {
          extractedCredits.push({
            name: p.name.trim(),
            role: p.instrument?.trim() || 'Performer',
            category: 'Performer',
          });
        }
      }
    }
    if (c.engineers) {
      for (const name of c.engineers) {
        if (name?.trim()) extractedCredits.push({ name: name.trim(), role: 'Engineer', category: 'Production' });
      }
    }
    if (c.mixers) {
      for (const name of c.mixers) {
        if (name?.trim()) extractedCredits.push({ name: name.trim(), role: 'Mixing Engineer', category: 'Production' });
      }
    }
    if (c.artists && c.artists.length > 1) {
      for (const name of c.artists) {
        if (name?.trim()) extractedCredits.push({ name: name.trim(), role: 'Featured Artist', category: 'Performer' });
      }
    }

    durationSec = f.duration || 0;
    codec = f.codec || ext.replace('.', '').toUpperCase();
    sampleRate = f.sampleRate || 0;
    bitDepth = f.bitsPerSample || 0;
    channels = f.numberOfChannels || 2;
    bitrate = f.bitrate ? Math.round(f.bitrate) : 0;
  } catch {
    // Fallback to ffprobe below
  }

  // Always supplement DSD or incomplete metadata with ffprobe
  if (isDsdExt || !sampleRate || !durationSec) {
    const probed = await probeWithFfprobe(filePath);
    if (probed.codec) codec = isDsdExt ? (ext === '.dff' ? 'DSD/DFF' : 'DSD/DSF') : probed.codec.toUpperCase();
    if (probed.sampleRate) sampleRate = probed.sampleRate;
    if (probed.bitDepth) bitDepth = probed.bitDepth;
    if (probed.channels) channels = probed.channels;
    if (probed.bitrate) bitrate = Math.round(probed.bitrate);
    if (probed.duration) durationSec = probed.duration;
    if (probed.tags) {
      if (probed.tags.title && title === fallbackTitle) title = probed.tags.title;
      if (probed.tags.artist && artistName.includes('Unknown')) artistName = probed.tags.artist;
      if (probed.tags.album_artist) albumArtist = probed.tags.album_artist;
      if (probed.tags.album && albumTitle === fallbackAlbum) albumTitle = probed.tags.album;
      if (probed.tags.date && !year) {
        const y = parseInt(probed.tags.date.slice(0, 4), 10);
        if (y > 1900 && y < 2100) year = y;
      }
      if (probed.tags.genre && genres.length === 0) {
        genres = probed.tags.genre.split(/[;,/]/).map((g) => g.trim()).filter(Boolean);
      }
    }
  }

  if (isDsdExt) {
    codec = 'DSD';
    if (!sampleRate) sampleRate = 2822400; // DSD64 default
    bitDepth = 1;
  }

  const isDsd = isDsdExt || codec.toUpperCase().includes('DSD') || sampleRate >= 2000000;
  const isLossless = isDsd || isLosslessCodec(codec) || isLosslessCodec(ext);
  const isHires = isDsd || (isLossless && (bitDepth > 16 || sampleRate > 48000));
  const formatSummary = buildFormatSummary(codec, sampleRate, bitDepth, isDsd);

  // Upsert Artist (albumArtist)
  const primaryArtistName = albumArtist || artistName || 'Unknown Artist';
  db.prepare('INSERT OR IGNORE INTO artists (name, sort_name) VALUES (?, ?)').run(primaryArtistName, primaryArtistName);
  const artistRow = db.prepare('SELECT id FROM artists WHERE name = ?').get(primaryArtistName) as { id: number };

  // Also ensure track artist exists
  let trackArtistId = artistRow.id;
  if (artistName && artistName !== primaryArtistName) {
    db.prepare('INSERT OR IGNORE INTO artists (name, sort_name) VALUES (?, ?)').run(artistName, artistName);
    trackArtistId = (db.prepare('SELECT id FROM artists WHERE name = ?').get(artistName) as { id: number }).id;
  }

  // Upsert Album
  let albumRow = db
    .prepare('SELECT id, cover_path FROM albums WHERE title = ? AND album_artist = ? AND folder_path = ?')
    .get(albumTitle, primaryArtistName, dir) as { id: number; cover_path: string | null } | undefined;

  if (!albumRow) {
    const info = db
      .prepare(
        `INSERT INTO albums (title, artist_id, album_artist, folder_path, year, label, format_summary, primary_codec, max_sample_rate, max_bit_depth, is_lossless, is_hires, is_dsd)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        albumTitle,
        artistRow.id,
        primaryArtistName,
        dir,
        year,
        label,
        formatSummary,
        codec,
        sampleRate,
        bitDepth,
        isLossless ? 1 : 0,
        isHires ? 1 : 0,
        isDsd ? 1 : 0
      );
    albumRow = { id: Number(info.lastInsertRowid), cover_path: null };
  } else {
    db.prepare(
      `UPDATE albums SET
        year = COALESCE(year, ?),
        label = COALESCE(label, ?),
        max_sample_rate = MAX(max_sample_rate, ?),
        max_bit_depth = MAX(max_bit_depth, ?),
        is_lossless = MAX(is_lossless, ?),
        is_hires = MAX(is_hires, ?),
        is_dsd = MAX(is_dsd, ?),
        format_summary = COALESCE(NULLIF(format_summary, ''), ?)
       WHERE id = ?`
    ).run(year, label, sampleRate, bitDepth, isLossless ? 1 : 0, isHires ? 1 : 0, isDsd ? 1 : 0, formatSummary, albumRow.id);
  }

  // Save cover art if missing
  if (!albumRow.cover_path) {
    if (embeddedPic) {
      try {
        const url = saveCoverImage(albumRow.id, embeddedPic.data, embeddedPic.format);
        db.prepare('UPDATE albums SET cover_path = ? WHERE id = ?').run(url, albumRow.id);
      } catch {
        // ignore artwork error
      }
    } else {
      const folderCover = findFolderCover(dir);
      if (folderCover) {
        try {
          const buf = fs.readFileSync(folderCover);
          const url = saveCoverImage(albumRow.id, buf, folderCover.endsWith('.png') ? 'image/png' : 'image/jpeg');
          db.prepare('UPDATE albums SET cover_path = ? WHERE id = ?').run(url, albumRow.id);
        } catch {
          // ignore artwork error
        }
      }
    }
  }

  // Genres
  for (const g of genres) {
    db.prepare('INSERT OR IGNORE INTO genres (name) VALUES (?)').run(g);
    const gRow = db.prepare('SELECT id FROM genres WHERE name = ?').get(g) as { id: number };
    db.prepare('INSERT OR IGNORE INTO album_genres (album_id, genre_id) VALUES (?, ?)').run(albumRow.id, gRow.id);
  }

  // Upsert Track
  const existingTrack = db.prepare('SELECT id FROM tracks WHERE file_path = ?').get(filePath) as { id: number } | undefined;
  let trackId: number;
  if (existingTrack) {
    db.prepare(
      `UPDATE tracks SET
        album_id = ?, artist_id = ?, title = ?, artist_name = ?, disc_number = ?, track_number = ?,
        duration_sec = ?, file_size = ?, mtime_ms = ?, codec = ?, sample_rate = ?, bit_depth = ?,
        channels = ?, bitrate = ?, is_lossless = ?, is_hires = ?, is_dsd = ?,
        work_title = COALESCE(?, work_title)
       WHERE id = ?`
    ).run(
      albumRow.id,
      trackArtistId,
      title,
      artistName,
      discNumber,
      trackNumber,
      durationSec,
      fileSize,
      mtimeMs,
      codec,
      sampleRate,
      bitDepth,
      channels,
      bitrate,
      isLossless ? 1 : 0,
      isHires ? 1 : 0,
      isDsd ? 1 : 0,
      workTitle,
      existingTrack.id
    );
    trackId = existingTrack.id;
  } else {
    const info = db
      .prepare(
        `INSERT INTO tracks (album_id, artist_id, title, artist_name, disc_number, track_number, duration_sec, file_path, file_size, mtime_ms, codec, sample_rate, bit_depth, channels, bitrate, is_lossless, is_hires, is_dsd, work_title)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        albumRow.id,
        trackArtistId,
        title,
        artistName,
        discNumber,
        trackNumber,
        durationSec,
        filePath,
        fileSize,
        mtimeMs,
        codec,
        sampleRate,
        bitDepth,
        channels,
        bitrate,
        isLossless ? 1 : 0,
        isHires ? 1 : 0,
        isDsd ? 1 : 0,
        workTitle
      );
    trackId = Number(info.lastInsertRowid);
  }

  // Always add primary artist as Performer credit so credits tab is immediately rich
  const insertCredit = db.prepare(
    `INSERT OR IGNORE INTO credits (album_id, track_id, person_name, role_name, role_category, source)
     VALUES (?, ?, ?, ?, ?, 'tags')`
  );
  if (artistName && artistName !== 'Unknown Artist') {
    insertCredit.run(albumRow.id, trackId, artistName, 'Primary Artist', 'Performer');
  }
  for (const cr of extractedCredits) {
    insertCredit.run(albumRow.id, trackId, cr.name, cr.role, cr.category);
  }

  // Recalculate album totals
  const stats = db
    .prepare('SELECT COUNT(*) as cnt, COALESCE(SUM(duration_sec), 0) as dur FROM tracks WHERE album_id = ?')
    .get(albumRow.id) as { cnt: number; dur: number };
  db.prepare('UPDATE albums SET track_count = ?, total_duration_sec = ? WHERE id = ?').run(
    stats.cnt,
    stats.dur,
    albumRow.id
  );

  return existingTrack ? 'updated' : 'added';
}

function importM3uPlaylist(m3uPath: string) {
  const db = getDb();
  let content: string;
  try {
    content = fs.readFileSync(m3uPath, 'utf8');
  } catch {
    return;
  }
  const name = path.basename(m3uPath, path.extname(m3uPath));
  const dir = path.dirname(m3uPath);
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  if (lines.length === 0) return;

  db.prepare(
    `INSERT INTO playlists (name, description, source_path) VALUES (?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET updated_at = datetime('now')`
  ).run(name, `Importada desde ${m3uPath}`, m3uPath);
  const pl = db.prepare('SELECT id FROM playlists WHERE name = ?').get(name) as { id: number };
  db.prepare('DELETE FROM playlist_tracks WHERE playlist_id = ?').run(pl.id);

  let pos = 0;
  for (const line of lines) {
    const resolved = path.isAbsolute(line) ? line : path.resolve(dir, line);
    const track = db.prepare('SELECT id FROM tracks WHERE file_path = ?').get(resolved) as { id: number } | undefined;
    if (track) {
      db.prepare('INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)').run(
        pl.id,
        track.id,
        pos++
      );
    }
  }
}

export async function runLibraryScan(specificFolders?: string[], maxFiles?: number): Promise<ScanProgress> {
  if (scanState.running) return getScanProgress();

  const db = getDb();
  const folders =
    specificFolders && specificFolders.length > 0
      ? specificFolders
      : (db.prepare('SELECT path FROM watched_folders WHERE enabled = 1').all() as Array<{ path: string }>).map(
          (r) => r.path
        );

  scanState = {
    running: true,
    totalFiles: 0,
    processedFiles: 0,
    addedTracks: 0,
    skippedTracks: 0,
    unsupportedCount: 0,
    currentPath: '',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
  };
  emitProgress();

  try {
    const audioFiles: string[] = [];
    const m3uFiles: string[] = [];
    const unsupported: Array<{ file: string; ext: string; reason: string }> = [];

    for (const folder of folders) {
      if (!fs.existsSync(folder)) continue;
      walkDir(folder, audioFiles, m3uFiles, unsupported);
    }

    const targets = maxFiles ? audioFiles.slice(0, maxFiles) : audioFiles;
    scanState.totalFiles = targets.length;
    scanState.unsupportedCount = unsupported.length;
    emitProgress();

    // Save unsupported (.iso) files
    const insertUnsupported = db.prepare(
      'INSERT OR IGNORE INTO unsupported_files (file_path, ext, reason) VALUES (?, ?, ?)'
    );
    for (const u of unsupported) {
      insertUnsupported.run(u.file, u.ext, u.reason);
    }

    for (const file of targets) {
      scanState.currentPath = file;
      const res = await scanSingleFile(file);
      scanState.processedFiles++;
      if (res === 'added' || res === 'updated') scanState.addedTracks++;
      else if (res === 'skipped') scanState.skippedTracks++;
      if (scanState.processedFiles % 25 === 0 || scanState.processedFiles === scanState.totalFiles) {
        emitProgress();
      }
    }

    // Import M3U playlists
    for (const m3u of m3uFiles) {
      importM3uPlaylist(m3u);
    }

    // Mark folders scanned
    for (const folder of folders) {
      db.prepare("UPDATE watched_folders SET last_scanned_at = datetime('now') WHERE path = ?").run(folder);
    }

    rebuildFtsIndex();
  } catch (err: any) {
    scanState.error = err?.message || String(err);
  } finally {
    scanState.running = false;
    scanState.currentPath = '';
    scanState.finishedAt = new Date().toISOString();
    emitProgress();
  }

  return getScanProgress();
}

export function startFolderWatcher(): void {
  if (watcher) return;
  const db = getDb();
  const folders = (db.prepare('SELECT path FROM watched_folders WHERE enabled = 1').all() as Array<{ path: string }>)
    .map((r) => r.path)
    .filter((f) => fs.existsSync(f));
  if (folders.length === 0) return;

  watcher = chokidar.watch(folders, {
    ignoreInitial: true,
    ignorePermissionErrors: true,
    awaitWriteFinish: { stabilityThreshold: 2000, pollInterval: 500 },
  });

  watcher.on('error', (err: any) => {
    console.warn('[Sonora Watcher] ignored error:', err?.code || err?.message || err);
  });

  watcher.on('add', (filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    if (SUPPORTED_EXTENSIONS.has(ext)) {
      scanSingleFile(filePath).then(() => rebuildFtsIndex()).catch(() => {});
    }
  });
}

export function stopFolderWatcher(): void {
  if (watcher) {
    watcher.close().catch(() => {});
    watcher = null;
  }
}
