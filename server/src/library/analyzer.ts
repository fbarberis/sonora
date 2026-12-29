import { spawn } from 'node:child_process';
import { getDb } from '../db/index.js';

const WAVEFORM_POINTS = 200;
const MAX_CONCURRENCY = 2;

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
    .prepare('SELECT id FROM tracks WHERE waveform_peaks_json IS NULL OR lufs IS NULL LIMIT ?')
    .all(limit) as Array<{ id: number }>;
  for (const r of rows) enqueueTrackAnalysis(r.id, false);
}

function drainQueue(): void {
  if (running && activeWorkers >= MAX_CONCURRENCY) return;
  running = true;

  while (activeWorkers < MAX_CONCURRENCY && queue.length > 0) {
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

export async function analyzeTrackById(trackId: number): Promise<{ lufs: number | null; peakDb: number | null; peaks: number[] }> {
  const db = getDb();
  const row = db.prepare('SELECT id, file_path, duration_sec FROM tracks WHERE id = ?').get(trackId) as
    | { id: number; file_path: string; duration_sec: number }
    | undefined;
  if (!row) return { lufs: null, peakDb: null, peaks: [] };

  const [loudness, peaks] = await Promise.all([
    computeLoudness(row.file_path),
    computeWaveformPeaks(row.file_path, WAVEFORM_POINTS),
  ]);

  db.prepare('UPDATE tracks SET lufs = ?, peak_db = ?, waveform_peaks_json = ? WHERE id = ?').run(
    loudness.lufs,
    loudness.peakDb,
    JSON.stringify(peaks),
    trackId
  );

  return { lufs: loudness.lufs, peakDb: loudness.peakDb, peaks };
}

function computeLoudness(filePath: string): Promise<{ lufs: number | null; peakDb: number | null }> {
  return new Promise((resolve) => {
    const args = ['-hide_banner', '-nostats', '-i', filePath, '-af', 'ebur128=peak=true', '-f', 'null', '-'];
    const proc = spawn('ffmpeg', args, { windowsHide: true });
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill();
      resolve({ lufs: null, peakDb: null });
    }, 30000);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 65536) stderr = stderr.slice(-32768);
    });
    proc.on('close', () => {
      clearTimeout(timer);
      const lufsMatch = stderr.match(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/);
      const peakMatch = stderr.match(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/);
      resolve({
        lufs: lufsMatch ? Number(lufsMatch[1]) : null,
        peakDb: peakMatch ? Number(peakMatch[1]) : null,
      });
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve({ lufs: null, peakDb: null });
    });
  });
}

function computeWaveformPeaks(filePath: string, numBars: number): Promise<number[]> {
  return new Promise((resolve) => {
    // Downsample to 4kHz mono 16-bit PCM for ultra-fast peak computation
    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      '-i', filePath,
      '-ac', '1',
      '-ar', '4000',
      '-f', 's16le',
      'pipe:1',
    ];
    const proc = spawn('ffmpeg', args, { windowsHide: true });
    const samples: number[] = [];
    let leftover: Buffer | null = null;
    const timer = setTimeout(() => {
      proc.kill();
      resolve(fallbackPeaks(numBars));
    }, 30000);

    // Bucket streaming RMS values into chunks to keep memory tiny even for long tracks
    let bucketSum = 0;
    let bucketCount = 0;
    const bucketSize = 1000; // 0.25s buckets at 4kHz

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
      clearTimeout(timer);
      if (bucketCount > 0) {
        samples.push(Math.sqrt(bucketSum / bucketCount));
      }
      if (samples.length === 0) {
        resolve(fallbackPeaks(numBars));
        return;
      }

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
      resolve(out.map((v) => Number(Math.max(0.08, Math.min(1, v / maxVal)).toFixed(3))));
    });

    proc.on('error', () => {
      clearTimeout(timer);
      resolve(fallbackPeaks(numBars));
    });
  });
}

function fallbackPeaks(n: number): number[] {
  return Array.from({ length: n }, () => 0.25);
}
