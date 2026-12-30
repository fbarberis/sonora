import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';

export const GITHUB_REPO = 'fbarberis/sonora';
export const UPDATES_TEMP_DIR = path.join(os.tmpdir(), 'sonora-updates');
const CACHE_TTL_MS = 15 * 60 * 1000;

export interface ReleaseAssetRef {
  name: string;
  url: string;
  size: number;
}

export interface ParsedReleaseAssets {
  tagName: string;
  latestVersion: string;
  releaseUrl: string;
  publishedAt: string | null;
  notes: string;
  windowsInstallerUrl: string | null;
  windowsInstallerName: string | null;
  windowsPortableUrl: string | null;
  macosUrl: string | null;
  macosName: string | null;
  linuxUrl: string | null;
  linuxName: string | null;
  apkUrl: string | null;
  apkName: string | null;
  checksumsUrl: string | null;
  platformAsset: ReleaseAssetRef | null;
}

export interface UpdateCheckResult extends ParsedReleaseAssets {
  currentVersion: string;
  updateAvailable: boolean;
  checkedAt: string;
  platform: NodeJS.Platform;
  error?: string;
}

export type UpdateDownloadState = 'idle' | 'downloading' | 'verifying' | 'ready' | 'error';

export interface UpdateDownloadStatus {
  state: UpdateDownloadState;
  version: string | null;
  fileName: string | null;
  filePath: string | null;
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
  sha256Verified: boolean;
  error: string | null;
}

let cachedCheck: { ts: number; data: UpdateCheckResult } | null = null;
let downloadStatus: UpdateDownloadStatus = {
  state: 'idle',
  version: null,
  fileName: null,
  filePath: null,
  bytesDownloaded: 0,
  totalBytes: 0,
  percent: 0,
  sha256Verified: false,
  error: null,
};
let activeDownloadPromise: Promise<UpdateDownloadStatus> | null = null;

export function getCurrentVersion(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'package.json'),
    path.resolve(process.cwd(), '..', 'package.json'),
    path.resolve(here, '../../package.json'),
    path.resolve(here, '../../../package.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const pkg = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (typeof pkg?.version === 'string' && pkg.version.trim()) {
        return pkg.version.trim().replace(/^v/i, '');
      }
    } catch {
      // keep trying next candidate
    }
  }
  return '2.0.0';
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    String(v || '0.0.0')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => {
        const parsed = parseInt(n, 10);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
      });
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function parseGitHubReleaseAssets(
  release: any,
  platform: NodeJS.Platform = process.platform
): ParsedReleaseAssets {
  const assets: Array<{ name?: string; browser_download_url?: string; size?: number }> = Array.isArray(release?.assets)
    ? release.assets
    : [];

  const findAsset = (matcher: (name: string) => boolean): ReleaseAssetRef | null => {
    const found = assets.find((a) => typeof a?.name === 'string' && typeof a?.browser_download_url === 'string' && matcher(a.name));
    if (!found || !found.name || !found.browser_download_url) return null;
    return {
      name: found.name,
      url: found.browser_download_url,
      size: typeof found.size === 'number' ? found.size : 0,
    };
  };

  const tagName = String(release?.tag_name || '').trim();
  const latestVersion = tagName.replace(/^v/i, '') || '0.0.0';
  const winExe = findAsset((n) => /\.exe$/i.test(n));
  const winZip = findAsset((n) => /\.zip$/i.test(n) && /win|sonora/i.test(n));
  const macDmg = findAsset((n) => /\.dmg$/i.test(n));
  const linuxAppImage = findAsset((n) => /\.AppImage$/i.test(n));
  const linuxDeb = findAsset((n) => /\.deb$/i.test(n));
  const linuxPrimary = linuxAppImage || linuxDeb;
  const apk = findAsset((n) => /\.apk$/i.test(n));
  const checksums = findAsset((n) => /^SHA256SUMS\.txt$/i.test(n));

  let platformAsset: ReleaseAssetRef | null = null;
  if (platform === 'win32') platformAsset = winExe || winZip;
  else if (platform === 'darwin') platformAsset = macDmg;
  else if (platform === 'linux') platformAsset = linuxPrimary;

  return {
    tagName,
    latestVersion,
    releaseUrl: String(release?.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`),
    publishedAt: typeof release?.published_at === 'string' ? release.published_at : null,
    notes: typeof release?.body === 'string' ? release.body : '',
    windowsInstallerUrl: winExe?.url ?? null,
    windowsInstallerName: winExe?.name ?? null,
    windowsPortableUrl: winZip?.url ?? null,
    macosUrl: macDmg?.url ?? null,
    macosName: macDmg?.name ?? null,
    linuxUrl: linuxPrimary?.url ?? null,
    linuxName: linuxPrimary?.name ?? null,
    apkUrl: apk?.url ?? null,
    apkName: apk?.name ?? null,
    checksumsUrl: checksums?.url ?? null,
    platformAsset,
  };
}

export async function checkForUpdates(force = false): Promise<UpdateCheckResult> {
  const currentVersion = getCurrentVersion();
  const now = Date.now();
  if (!force && cachedCheck && now - cachedCheck.ts < CACHE_TTL_MS && cachedCheck.data.currentVersion === currentVersion) {
    return cachedCheck.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: {
        'User-Agent': `Sonora-Updater/${currentVersion}`,
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`GitHub API HTTP ${res.status}`);
    }
    const release = await res.json();
    const parsed = parseGitHubReleaseAssets(release, process.platform);
    const result: UpdateCheckResult = {
      ...parsed,
      currentVersion,
      updateAvailable: compareSemver(parsed.latestVersion, currentVersion) > 0,
      checkedAt: new Date().toISOString(),
      platform: process.platform,
    };
    cachedCheck = { ts: now, data: result };
    return result;
  } catch (err: any) {
    const fallback: UpdateCheckResult = {
      tagName: `v${currentVersion}`,
      latestVersion: currentVersion,
      releaseUrl: `https://github.com/${GITHUB_REPO}/releases/latest`,
      publishedAt: null,
      notes: '',
      windowsInstallerUrl: null,
      windowsInstallerName: null,
      windowsPortableUrl: null,
      macosUrl: null,
      macosName: null,
      linuxUrl: null,
      linuxName: null,
      apkUrl: null,
      apkName: null,
      checksumsUrl: null,
      platformAsset: null,
      currentVersion,
      updateAvailable: false,
      checkedAt: new Date().toISOString(),
      platform: process.platform,
      error: err?.message || 'Update check failed',
    };
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

export function getUpdateDownloadStatus(): UpdateDownloadStatus {
  return { ...downloadStatus };
}

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

function parseExpectedSha256(checksumsText: string, fileName: string): string | null {
  const lines = checksumsText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const name = path.basename(match[2].trim());
    if (name.toLowerCase() === fileName.toLowerCase()) {
      return hash;
    }
  }
  return null;
}

export function startUpdateDownload(): UpdateDownloadStatus {
  if (activeDownloadPromise) return getUpdateDownloadStatus();
  downloadStatus = {
    state: 'downloading',
    version: null,
    fileName: null,
    filePath: null,
    bytesDownloaded: 0,
    totalBytes: 0,
    percent: 0,
    sha256Verified: false,
    error: null,
  };
  activeDownloadPromise = downloadLatestUpdate().finally(() => {
    activeDownloadPromise = null;
  });
  return getUpdateDownloadStatus();
}

export async function downloadLatestUpdate(): Promise<UpdateDownloadStatus> {
  try {
    const info = await checkForUpdates(false);
    if (!info.platformAsset) {
      throw new Error(`No installer found for platform ${process.platform}`);
    }

    const safeName = path.basename(info.platformAsset.name);
    fs.mkdirSync(UPDATES_TEMP_DIR, { recursive: true });
    const destPath = path.join(UPDATES_TEMP_DIR, safeName);

    downloadStatus = {
      state: 'downloading',
      version: info.latestVersion,
      fileName: safeName,
      filePath: destPath,
      bytesDownloaded: 0,
      totalBytes: info.platformAsset.size || 0,
      percent: 0,
      sha256Verified: false,
      error: null,
    };

    const res = await fetch(info.platformAsset.url, {
      headers: { 'User-Agent': `Sonora-Updater/${info.currentVersion}` },
    });
    if (!res.ok || !res.body) {
      throw new Error(`Download failed (HTTP ${res.status})`);
    }

    const headerLen = Number(res.headers.get('content-length') || 0);
    const totalBytes = headerLen > 0 ? headerLen : info.platformAsset.size || 0;
    downloadStatus.totalBytes = totalBytes;

    const tempWritePath = `${destPath}.part`;
    const fileStream = fs.createWriteStream(tempWritePath);
    const nodeStream = Readable.fromWeb(res.body as any);

    await new Promise<void>((resolve, reject) => {
      let downloaded = 0;
      nodeStream.on('data', (chunk: Buffer) => {
        downloaded += chunk.length;
        downloadStatus.bytesDownloaded = downloaded;
        if (totalBytes > 0) {
          downloadStatus.percent = Math.min(99, Math.round((downloaded / totalBytes) * 100));
        }
      });
      nodeStream.on('error', (err) => {
        fileStream.destroy();
        reject(err);
      });
      fileStream.on('error', reject);
      fileStream.on('finish', () => resolve());
      nodeStream.pipe(fileStream);
    });

    fs.renameSync(tempWritePath, destPath);

    let sha256Verified = false;
    if (info.checksumsUrl) {
      downloadStatus.state = 'verifying';
      downloadStatus.percent = 99;
      const sumRes = await fetch(info.checksumsUrl, {
        headers: { 'User-Agent': `Sonora-Updater/${info.currentVersion}` },
      });
      if (sumRes.ok) {
        const text = await sumRes.text();
        const expected = parseExpectedSha256(text, safeName);
        if (expected) {
          const actual = await computeFileSha256(destPath);
          if (actual !== expected) {
            try { fs.unlinkSync(destPath); } catch { /* ignore */ }
            throw new Error(`SHA-256 verification failed for ${safeName}`);
          }
          sha256Verified = true;
        }
      }
    }

    downloadStatus = {
      ...downloadStatus,
      state: 'ready',
      filePath: destPath,
      percent: 100,
      sha256Verified,
      error: null,
    };
    return getUpdateDownloadStatus();
  } catch (err: any) {
    downloadStatus = {
      ...downloadStatus,
      state: 'error',
      error: err?.message || 'Update download failed',
    };
    return getUpdateDownloadStatus();
  }
}
