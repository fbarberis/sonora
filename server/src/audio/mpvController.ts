import { ChildProcess, spawn, execFileSync } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import { EventEmitter } from 'node:events';

export interface WindowsAudioDevice {
  id: string;
  name: string;
  driver: string;
  isDefault: boolean;
}

export const MPV_BINARY = process.env.MPV_PATH || (fs.existsSync('D:\\AI\\tools\\mpv\\mpv.exe') ? 'D:\\AI\\tools\\mpv\\mpv.exe' : 'mpv');

export function listWindowsAudioDevices(): WindowsAudioDevice[] {
  const probeOnce = (): WindowsAudioDevice[] => {
    const output = execFileSync(MPV_BINARY, ['--no-config', '--audio-device=help'], {
      encoding: 'utf8',
      timeout: 15000,
      windowsHide: true,
    });

    const devices: WindowsAudioDevice[] = [];
    const lines = output.split(/\r?\n/);
    for (const line of lines) {
      // Format: 'wasapi/{guid}' (Device Name)
      const match = line.match(/^\s*'([^']+)'\s*\((.+)\)\s*$/);
      if (!match) continue;
      const id = match[1];
      const name = match[2];
      const driver = id.split('/')[0] || 'auto';
      const allowed = new Set(['wasapi', 'coreaudio', 'pulse', 'pipewire', 'alsa']);
      if (!allowed.has(driver) && id !== 'auto') continue;
      devices.push({
        id,
        name: id === 'auto' ? 'System Default' : name,
        driver,
        isDefault: id === 'auto',
      });
    }
    return devices;
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const devices = probeOnce();
      if (devices.length > 1) return devices;
    } catch {
      // retry once
    }
  }

  return [
    {
      id: 'auto',
      name: 'Windows System Default',
      driver: 'wasapi',
      isDefault: true,
    },
  ];
}

export type MpvAudioFormat = 'auto' | 's32' | 'float';

export interface MpvAudioParams {
  format?: string;
  samplerate?: number;
  channels?: string;
  channelCount?: number;
}

export class MpvZonePlayer extends EventEmitter {
  public readonly zoneId: string;
  public readonly pipePath: string;
  private proc: ChildProcess | null = null;
  private socket: net.Socket | null = null;
  private buffer = '';
  private reqId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();
  private deviceId: string;
  private exclusive: boolean;
  private audioBufferSec: number;
  private audioFormat: MpvAudioFormat;
  private readyPromise: Promise<void> | null = null;
  private destroyed = false;
  private queuedNextPath: string | null = null;
  private scheduledStartTimer: NodeJS.Timeout | null = null;

  constructor(
    zoneId: string,
    deviceId = 'auto',
    exclusive = false,
    audioBufferSec = 1.0,
    audioFormat: MpvAudioFormat = 'auto'
  ) {
    super();
    this.zoneId = zoneId;
    this.deviceId = deviceId;
    this.exclusive = exclusive;
    this.audioBufferSec = audioBufferSec;
    this.audioFormat = audioFormat;
    const safeId = zoneId.replace(/[^a-zA-Z0-9_-]/g, '_');
    this.pipePath = process.platform === 'win32'
      ? `\\\\.\\pipe\\sonora-mpv-${safeId}`
      : `/tmp/sonora-mpv-${safeId}.sock`;
  }

  public async ensureStarted(): Promise<void> {
    if (this.destroyed) throw new Error('Player destroyed');
    if (this.proc && this.socket && !this.socket.destroyed) return;
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      const resolvedFormat = this.audioFormat;
      const effectiveBufSec = Math.max(0.5, Math.min(3.0, this.audioBufferSec || 1.0));
      const args = [
        '--idle=yes',
        '--no-config',
        '--no-video',
        '--no-terminal',
        '--audio-display=no',
        '--ytdl=no',
        `--gapless-audio=${this.exclusive ? 'weak' : 'yes'}`,
        '--keep-open=no',
        '--cache=yes',
        '--demuxer-max-bytes=128MiB',
        '--demuxer-readahead-secs=30',
        `--audio-buffer=${effectiveBufSec}`,
        '--audio-stream-silence=yes',
        '--audio-wait-open=0.15',
        '--audio-pitch-correction=no',
        '--ad-lavc-threads=2',
        '--ao=wasapi',
        `--audio-exclusive=${this.exclusive ? 'yes' : 'no'}`,
        `--audio-device=${this.deviceId}`,
        `--input-ipc-server=${this.pipePath}`,
        '--volume=100',
      ];
      if (this.exclusive) {
        args.push('--wasapi-exclusive-buffer=default');
      }
      if (resolvedFormat !== 'auto') {
        args.push(`--audio-format=${resolvedFormat}`);
      }

      this.proc = spawn(MPV_BINARY, args, {
        windowsHide: true,
        stdio: 'ignore',
      });
      if (this.proc.pid) {
        try {
          os.setPriority(this.proc.pid, os.constants.priority.PRIORITY_HIGH);
        } catch {
          // ignore if OS denies priority elevation
        }
      }

      this.proc.on('exit', () => {
        this.proc = null;
        this.socket?.destroy();
        this.socket = null;
        this.readyPromise = null;
        this.emit('exit');
      });

      let attempts = 0;
      const tryConnect = () => {
        if (this.destroyed || !this.proc) {
          this.readyPromise = null;
          return reject(new Error('mpv exited before IPC connected'));
        }
        attempts++;
        const sock = net.createConnection(this.pipePath);
        sock.once('connect', () => {
          this.socket = sock;
          this.setupSocketHandlers(sock);
          // Observe key properties
          this.sendCommand(['observe_property', 1, 'time-pos']).catch(() => {});
          this.sendCommand(['observe_property', 2, 'duration']).catch(() => {});
          this.sendCommand(['observe_property', 3, 'pause']).catch(() => {});
          this.sendCommand(['observe_property', 4, 'eof-reached']).catch(() => {});
          this.sendCommand(['observe_property', 5, 'audio-params']).catch(() => {});
          this.sendCommand(['observe_property', 6, 'audio-out-params']).catch(() => {});
          this.sendCommand(['observe_property', 7, 'path']).catch(() => {});
          this.readyPromise = null;
          resolve();
        });
        sock.once('error', () => {
          sock.destroy();
          if (attempts >= 80) {
            this.readyPromise = null;
            reject(new Error(`Could not connect to mpv IPC pipe ${this.pipePath}`));
          } else {
            setTimeout(tryConnect, 40);
          }
        });
      };

      setTimeout(tryConnect, 40);
    });

    return this.readyPromise;
  }

  private setupSocketHandlers(sock: net.Socket) {
    sock.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8');
      let nlIdx: number;
      while ((nlIdx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, nlIdx).trim();
        this.buffer = this.buffer.slice(nlIdx + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (typeof msg.request_id === 'number' && this.pending.has(msg.request_id)) {
            const p = this.pending.get(msg.request_id)!;
            this.pending.delete(msg.request_id);
            if (msg.error === 'success') p.resolve(msg.data);
            else p.reject(new Error(msg.error || 'mpv command error'));
          } else if (msg.event === 'property-change') {
            if (msg.name === 'time-pos' && typeof msg.data === 'number') {
              this.emit('position', msg.data);
            } else if (msg.name === 'duration' && typeof msg.data === 'number') {
              this.emit('duration', msg.data);
            } else if (msg.name === 'pause' && typeof msg.data === 'boolean') {
              this.emit('pause', msg.data);
            } else if (msg.name === 'audio-params' && msg.data && typeof msg.data === 'object') {
              const parsed: MpvAudioParams = {
                format: typeof msg.data.format === 'string' ? msg.data.format : undefined,
                samplerate: typeof msg.data.samplerate === 'number' ? msg.data.samplerate : undefined,
                channels: typeof msg.data.channels === 'string' ? msg.data.channels : undefined,
                channelCount: typeof msg.data['channel-count'] === 'number' ? msg.data['channel-count'] : undefined,
              };
              this.emit('audio-params', parsed);
            } else if (msg.name === 'audio-out-params' && msg.data && typeof msg.data === 'object') {
              const parsed: MpvAudioParams = {
                format: typeof msg.data.format === 'string' ? msg.data.format : undefined,
                samplerate: typeof msg.data.samplerate === 'number' ? msg.data.samplerate : undefined,
                channels: typeof msg.data.channels === 'string' ? msg.data.channels : undefined,
                channelCount: typeof msg.data['channel-count'] === 'number' ? msg.data['channel-count'] : undefined,
              };
              this.emit('audio-out-params', parsed);
            } else if (msg.name === 'path' && typeof msg.data === 'string') {
              if (this.queuedNextPath && msg.data === this.queuedNextPath) {
                this.queuedNextPath = null;
                this.emit('gapless-advance');
              }
            }
          } else if (msg.event === 'end-file' && msg.reason === 'eof') {
            if (this.queuedNextPath === null) {
              this.emit('track-end');
            }
          }
        } catch {
          // ignore malformed line
        }
      }
    });
  }

  public sendCommand(command: any[]): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) {
        return reject(new Error('mpv socket not connected'));
      }
      const id = this.reqId++;
      this.pending.set(id, { resolve, reject });
      this.socket.write(JSON.stringify({ command, request_id: id }) + '\n');
    });
  }

  public async playFile(filePath: string, lavfiArg?: string, startSec = 0): Promise<void> {
    this.queuedNextPath = null;
    if (this.scheduledStartTimer) {
      clearTimeout(this.scheduledStartTimer);
      this.scheduledStartTimer = null;
    }
    await this.ensureStarted();
    await this.setAudioFilter(lavfiArg || '');
    const opts = startSec > 0 ? { start: String(startSec) } : undefined;
    if (opts) {
      await this.sendCommand(['loadfile', filePath, 'replace', -1, opts]);
    } else {
      await this.sendCommand(['loadfile', filePath, 'replace']);
    }
    await this.sendCommand(['set_property', 'pause', false]);
  }

  public async playFileScheduled(
    filePath: string,
    lavfiArg?: string,
    startSec = 0,
    startDelayMs = 0
  ): Promise<void> {
    this.queuedNextPath = null;
    if (this.scheduledStartTimer) {
      clearTimeout(this.scheduledStartTimer);
      this.scheduledStartTimer = null;
    }
    if (startDelayMs <= 0) {
      return this.playFile(filePath, lavfiArg, startSec);
    }
    await this.ensureStarted();
    await this.setAudioFilter(lavfiArg || '');
    await this.sendCommand(['set_property', 'pause', true]);
    const opts = startSec > 0 ? { start: String(startSec) } : undefined;
    if (opts) {
      await this.sendCommand(['loadfile', filePath, 'replace', -1, opts]);
    } else {
      await this.sendCommand(['loadfile', filePath, 'replace']);
    }
    this.scheduledStartTimer = setTimeout(() => {
      this.scheduledStartTimer = null;
      this.sendCommand(['set_property', 'pause', false]).catch(() => {});
    }, startDelayMs);
  }

  public async queueNextFile(filePath: string): Promise<void> {
    if (!this.socket || this.socket.destroyed) return;
    await this.sendCommand(['playlist-clear']).catch(() => {});
    await this.sendCommand(['loadfile', filePath, 'append']);
    this.queuedNextPath = filePath;
  }

  public async clearQueuedNext(): Promise<void> {
    this.queuedNextPath = null;
    if (!this.socket || this.socket.destroyed) return;
    await this.sendCommand(['playlist-clear']).catch(() => {});
  }

  public async setPaused(paused: boolean): Promise<void> {
    if (!this.socket || this.socket.destroyed) return;
    await this.sendCommand(['set_property', 'pause', paused]);
  }

  public async seek(positionSec: number): Promise<void> {
    if (!this.socket || this.socket.destroyed) return;
    await this.sendCommand(['seek', Math.max(0, positionSec), 'absolute']);
  }

  public async setVolume(vol0to100: number): Promise<void> {
    if (!this.socket || this.socket.destroyed) return;
    await this.sendCommand(['set_property', 'volume', Math.max(0, Math.min(100, vol0to100))]);
  }

  public async setAudioFilter(lavfiArg: string): Promise<void> {
    if (!this.socket || this.socket.destroyed) return;
    if (!lavfiArg) {
      await this.sendCommand(['set_property', 'af', '']).catch(() => {});
    } else {
      await this.sendCommand(['set_property', 'af', lavfiArg]).catch(() => {});
    }
  }

  public async updateOptions(opts: {
    exclusive?: boolean;
    audioBufferSec?: number;
    audioFormat?: MpvAudioFormat;
  }): Promise<boolean> {
    let changed = false;
    if (typeof opts.exclusive === 'boolean' && opts.exclusive !== this.exclusive) {
      this.exclusive = opts.exclusive;
      changed = true;
    }
    if (typeof opts.audioBufferSec === 'number' && opts.audioBufferSec !== this.audioBufferSec) {
      this.audioBufferSec = opts.audioBufferSec;
      changed = true;
    }
    if (opts.audioFormat && opts.audioFormat !== this.audioFormat) {
      this.audioFormat = opts.audioFormat;
      changed = true;
    }
    if (changed) {
      await this.stop();
      if (this.proc) {
        this.proc.kill();
        this.proc = null;
        this.socket?.destroy();
        this.socket = null;
      }
    }
    return changed;
  }

  public async setExclusiveMode(exclusive: boolean): Promise<void> {
    await this.updateOptions({ exclusive });
  }

  public async stop(): Promise<void> {
    this.queuedNextPath = null;
    if (this.scheduledStartTimer) {
      clearTimeout(this.scheduledStartTimer);
      this.scheduledStartTimer = null;
    }
    if (!this.socket || this.socket.destroyed) return;
    await this.sendCommand(['stop']).catch(() => {});
  }

  public destroy(): void {
    this.destroyed = true;
    this.queuedNextPath = null;
    if (this.scheduledStartTimer) {
      clearTimeout(this.scheduledStartTimer);
      this.scheduledStartTimer = null;
    }
    if (this.socket) {
      this.socket.write(JSON.stringify({ command: ['quit'] }) + '\n');
      this.socket.destroy();
      this.socket = null;
    }
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
  }
}
