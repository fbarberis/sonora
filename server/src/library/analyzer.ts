import os from 'node:os';
import { spawn } from 'node:child_process';
import { getDb } from '../db/index.js';
import { getEffectiveHardwareProfile } from '../system/hardwareProfile.js';

const WAVEFORM_POINTS = 200;

let activeWorkers = 0;
let queue: number[] = [];
let queuedSet = new Set<number>();
let running = false;

export interface AnalysisProgress {
  pending: number;
  active: number;
  totalAnalyzed: number;
  totalTracks: number;
}

let onAnalysisCb: ((p: AnalysisProgress) => void) | null = null;

export function setAnalysisProgressListener(cb: (p: AnalysisProgress) => void) {
  onAnalysisCb = cb;
}

function getMaxConcurrency(): number {
  return getEffectiveHardwareProfile().analyzerConcurrency;
}

export function getAnalysisProgress(): AnalysisProgress {
  const db = getDb();
  const total = (db.prepare('SELECT COUNT(*) as c FROM tracks').get() as any).c;
  const done = (db.prepare('SELECT COUNT(*) as c FROM tracks WHERE waveform_peaks_json IS NOT NULL').get() as any).c;
  return {
    pending: queue.length,
    active: activeWorkers,
    totalAnalyzed: done,
    totalTracks: total,
  };
}

export function enqueueTrackAnalysis(trackId: number, priority = false): void {
  if (queuedSet.has(trackId)) return;
  queuedSet.add(trackId);
  if (priority) queue.unshift(trackId);
  else queue.push(trackId);
  drainQueue();
}

export function enqueueMissingAnalysis(limit = 100): void {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id FROM tracks WHERE (waveform_peaks_json IS NULL OR lufs IS NULL OR dynamic_range IS NULL) AND COALESCE(source, 'local') = 'local' LIMIT ?"
    )
    .all(limit) as Array<{ id: number }>;
  for (const r of rows) enqueueTrackAnalysis(r.id, false);
}

function drainQueue(): void {
  const maxConcurrency = getMaxConcurrency();
  if (running && activeWorkers >= maxConcurrency) return;
  running = true;

  while (activeWorkers < maxConcurrency && queue.length > 0) {
    const trackId = queue.shift()!;
    activeWorkers++;
    analyzeTrackById(trackId)
      .catch(() => {})
      .finally(() => {
        queuedSet.delete(trackId);
        activeWorkers--;
        onAnalysisCb?.(getAnalysisProgress());
        drainQueue();
      });
  }

  if (activeWorkers === 0 && queue.length === 0) {
    running = false;
  }
}

export async function analyzeTrackById(
  trackId: number
): Promise<{ lufs: number | null; peakDb: number | null; dynamicRange: number | null; peaks: number[] }> {
  const db = getDb();
  const row = db.prepare('SELECT id, album_id, file_path, duration_sec FROM tracks WHERE id = ?').get(trackId) as
    | { id: number; album_id: number | null; file_path: string; duration_sec: number }
    | undefined;
  if (!row) return { lufs: null, peakDb: null, dynamicRange: null, peaks: [] };

  const result = await analyzeAudioSinglePass(row.file_path, row.duration_sec, WAVEFORM_POINTS);

  db.prepare(
    'UPDATE tracks SET lufs = ?, peak_db = ?, dynamic_range = ?, waveform_peaks_json = ? WHERE id = ?'
  ).run(result.lufs, result.peakDb, result.dynamicRange, JSON.stringify(result.peaks), trackId);

  if (row.album_id && result.dynamicRange !== null) {
    const avgRow = db
      .prepare(
        'SELECT ROUND(AVG(dynamic_range), 1) as avgDr FROM tracks WHERE album_id = ? AND dynamic_range IS NOT NULL'
      )
      .get(row.album_id) as { avgDr: number | null } | undefined;
    if (avgRow && avgRow.avgDr !== null) {
      db.prepare('UPDATE albums SET dynamic_range = ? WHERE id = ?').run(avgRow.avgDr, row.album_id);
    }
  }

  return result;
}

/**
 * Pure Crest-Factor / DR14-style dynamic range estimate from RMS block samples.
 * Takes active blocks (> 0.001), averages the loudest 20% in RMS, and compares
 * against peak dBFS (measured by ebur128 or estimated from max block level).
 */
export function computeDynamicRange(samples: number[], peakDb: number | null): number | null {
  const active = samples.filter((s) => Number.isFinite(s) && s > 0.001);
  if (active.length < 4) return null;
  active.sort((a, b) => b - a);
  const topCount = Math.max(1, Math.floor(active.length * 0.2));
  let sumSq = 0;
  for (let i = 0; i < topCount; i++) {
    sumSq += active[i] * active[i];
  }
  const top20Rms = Math.sqrt(sumSq / topCount);
  if (top20Rms <= 0.0001) return null;
  const top20RmsDb = 20 * Math.log10(top20Rms);
  const effectivePeakDb =
    typeof peakDb === 'number' && Number.isFinite(peakDb)
      ? peakDb
      : 20 * Math.log10(Math.max(active[0], 0.0001));
  const rawDr = effectivePeakDb - top20RmsDb;
  if (!Number.isFinite(rawDr)) return null;
  return Number(Math.max(1, Math.min(24, rawDr)).toFixed(1));
}

function analyzeAudioSinglePass(
  filePath: string,
  durationSec: number,
  numBars: number
): Promise<{ lufs: number | null; peakDb: number | null; dynamicRange: number | null; peaks: number[] }> {
  return new Promise((resolve) => {
    const args = [
      '-hide_banner',
      '-nostats',
      '-i',
      filePath,
      '-filter_complex',
      '[0:a]asplit=2[a][b];[a]ebur128=peak=true[nullout];[b]aresample=4000,aformat=channel_layouts=mono[pcmout]',
      '-map',
      '[nullout]',
      '-f',
      'null',
      '-',
      '-map',
      '[pcmout]',
      '-f',
      's16le',
      'pipe:1',
    ];
    const proc = spawn('ffmpeg', args, { windowsHide: true });
    if (proc.pid) {
      try {
        os.setPriority(proc.pid, os.constants.priority.PRIORITY_LOW);
      } catch {
        // ignore if unsupported by OS/permissions
      }
    }

    const timeoutMs = Math.max(45000, Math.min(300000, Math.round((durationSec || 240) * 350)));
    let stderr = '';
    const samples: number[] = [];
    let leftover: Buffer | null = null;
    let bucketSum = 0;
    let bucketCount = 0;
    const bucketSize = 1000; // 0.25s buckets at 4kHz
    let settled = false;

    const finish = (
      lufs: number | null,
      peakDb: number | null,
      dynamicRange: number | null,
      peaks: number[]
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ lufs, peakDb, dynamicRange, peaks });
    };

    const timer = setTimeout(() => {
      proc.kill();
      finish(null, null, null, fallbackPeaks(numBars));
    }, timeoutMs);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 65536) stderr = stderr.slice(-32768);
    });

    proc.stdout.on('data', (chunk: Buffer) => {
      const buf = leftover ? Buffer.concat([leftover, chunk]) : chunk;
      const evenLen = buf.length - (buf.length % 2);
      for (let i = 0; i < evenLen; i += 2) {
        const s = buf.readInt16LE(i) / 32768;
        bucketSum += s * s;
        bucketCount++;
        if (bucketCount >= bucketSize) {
          samples.push(Math.sqrt(bucketSum / bucketCount));
          bucketSum = 0;
          bucketCount = 0;
        }
      }
      leftover = evenLen < buf.length ? buf.subarray(evenLen) : null;
    });

    proc.on('close', () => {
      const lufsMatch = stderr.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
      const peakMatch = stderr.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/);
      const lufs = lufsMatch ? Number(lufsMatch[1]) : null;
      const peakDb = peakMatch ? Number(peakMatch[1]) : null;

      if (bucketCount > 0) {
        samples.push(Math.sqrt(bucketSum / bucketCount));
      }
      if (samples.length === 0) {
        finish(lufs, peakDb, null, fallbackPeaks(numBars));
        return;
      }

      const dynamicRange = computeDynamicRange(samples, peakDb);

      const out: number[] = [];
      for (let i = 0; i < numBars; i++) {
        const start = Math.floor((i * samples.length) / numBars);
        const end = Math.max(start + 1, Math.floor(((i + 1) * samples.length) / numBars));
        let peak = 0;
        for (let j = start; j < end && j < samples.length; j++) {
          if (samples[j] > peak) peak = samples[j];
        }
        out.push(peak);
      }

      const maxVal = Math.max(...out, 0.001);
      const peaks = out.map((v) => Number(Math.max(0.08, Math.min(1, v / maxVal)).toFixed(3)));
      finish(lufs, peakDb, dynamicRange, peaks);
    });

    proc.on('error', () => {
      finish(null, null, null, fallbackPeaks(numBars));
    });
  });
}

function fallbackPeaks(n: number): number[] {
  return Array.from({ length: n }, () => 0.25);
}
