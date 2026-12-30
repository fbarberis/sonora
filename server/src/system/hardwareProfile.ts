import os from 'node:os';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { getSetting } from '../db/index.js';
import { MPV_BINARY } from '../audio/mpvController.js';
import { YTDLP_BINARY } from '../integrations/directStreaming.js';

export type HardwareProfileMode = 'auto' | 'low_power' | 'balanced' | 'high';
export type ResolvedHardwareProfile = 'low_power' | 'balanced' | 'high';
export type ResamplerQualityPreset = 'soxr_high' | 'soxr_balanced' | 'swr';

export interface EffectiveHardwareProfile {
  configuredMode: HardwareProfileMode;
  recommendedProfile: ResolvedHardwareProfile;
  profile: ResolvedHardwareProfile;
  analyzerConcurrency: number;
  defaultResamplerQuality: ResamplerQualityPreset;
  lanFlacCompression: number;
  recommendedOllamaModels: string[];
}

export interface BinaryStatus {
  available: boolean;
  path: string;
}

export interface HardwareDiagnostics {
  cpuModel: string;
  cpuCount: number;
  arch: string;
  platform: string;
  totalRamMb: number;
  freeRamMb: number;
  binaries: {
    ffmpeg: BinaryStatus;
    mpv: BinaryStatus;
    ytdlp: BinaryStatus;
  };
  profile: EffectiveHardwareProfile;
}

export function detectRecommendedProfile(
  cpuCount = Math.max(1, os.cpus().length),
  totalRamMb = Math.round(os.totalmem() / (1024 * 1024)),
  arch = os.arch()
): ResolvedHardwareProfile {
  if (
    cpuCount <= 2 ||
    totalRamMb < 3500 ||
    (arch.startsWith('arm') && cpuCount <= 4 && totalRamMb < 6000)
  ) {
    return 'low_power';
  }
  if (cpuCount <= 4 || totalRamMb < 12000 || arch.startsWith('arm')) {
    return 'balanced';
  }
  return 'high';
}

function readConfiguredMode(): HardwareProfileMode {
  try {
    const raw = getSetting('hardware_profile', 'auto').trim();
    if (raw === 'low_power' || raw === 'balanced' || raw === 'high' || raw === 'auto') {
      return raw;
    }
  } catch {
    // DB may not be initialized yet (e.g. unit tests)
  }
  return 'auto';
}

export function getEffectiveHardwareProfile(overrideMode?: HardwareProfileMode): EffectiveHardwareProfile {
  const configuredMode: HardwareProfileMode = overrideMode ?? readConfiguredMode();
  const recommendedProfile = detectRecommendedProfile();
  const profile: ResolvedHardwareProfile =
    configuredMode === 'auto' ? recommendedProfile : configuredMode;

  const analyzerConcurrency = profile === 'high' ? 2 : 1;
  const defaultResamplerQuality: ResamplerQualityPreset =
    profile === 'low_power' ? 'swr' : profile === 'balanced' ? 'soxr_balanced' : 'soxr_high';
  const lanFlacCompression = profile === 'high' ? 2 : 0;
  const recommendedOllamaModels =
    profile === 'low_power'
      ? ['qwen2.5:1.5b', 'llama3.2:3b']
      : profile === 'balanced'
      ? ['qwen3:4b', 'gemma3:4b', 'llama3.2:3b']
      : ['qwen3.5:9b', 'gemma4:12b', 'qwen3:8b'];

  return {
    configuredMode,
    recommendedProfile,
    profile,
    analyzerConcurrency,
    defaultResamplerQuality,
    lanFlacCompression,
    recommendedOllamaModels,
  };
}

let cachedBinaries: HardwareDiagnostics['binaries'] | null = null;
let cachedBinariesAt = 0;

function checkBinary(bin: string, versionArg = '--version'): BinaryStatus {
  if (bin.includes('\\') || bin.includes('/')) {
    if (fs.existsSync(bin)) {
      return { available: true, path: bin };
    }
  }
  try {
    execFileSync(bin, [versionArg], { timeout: 3000, stdio: 'ignore', windowsHide: true });
    return { available: true, path: bin };
  } catch {
    return { available: false, path: bin };
  }
}

function getBinariesStatus(): HardwareDiagnostics['binaries'] {
  const now = Date.now();
  if (cachedBinaries && now - cachedBinariesAt < 60_000) {
    return cachedBinaries;
  }
  cachedBinaries = {
    ffmpeg: checkBinary('ffmpeg', '-version'),
    mpv: checkBinary(MPV_BINARY, '--version'),
    ytdlp: checkBinary(YTDLP_BINARY, '--version'),
  };
  cachedBinariesAt = now;
  return cachedBinaries;
}

export function getHardwareDiagnostics(): HardwareDiagnostics {
  const cpus = os.cpus();
  return {
    cpuModel: cpus[0]?.model?.trim() || 'Unknown CPU',
    cpuCount: Math.max(1, cpus.length),
    arch: os.arch(),
    platform: os.platform(),
    totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
    freeRamMb: Math.round(os.freemem() / (1024 * 1024)),
    binaries: getBinariesStatus(),
    profile: getEffectiveHardwareProfile(),
  };
}
