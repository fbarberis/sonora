import { EventEmitter } from 'node:events';
import os from 'node:os';
import { getDb, getSetting } from '../db/index.js';
import { buildLavfiFilterChain, DEFAULT_DSP_CONFIG, DspConfig } from '../audio/dspEngine.js';
import { computeSignalPath, LiveAudioTelemetry, SignalPathReport } from '../audio/signalPath.js';
import { listWindowsAudioDevices, MpvAudioFormat, MpvAudioParams, MpvZonePlayer } from '../audio/mpvController.js';
import { NetworkDeviceDiscovery, DiscoveredDevice } from './discovery.js';
import { pickNextRadioTrack } from '../radio/sonoraRadio.js';
import { enqueueTrackAnalysis } from '../library/analyzer.js';
import { ytResolveStreamUrl } from '../integrations/directStreaming.js';
import { scrobbleTrack } from '../integrations/scrobbler.js';

export function clampEffectiveVolume(
  requested: number,
  zoneMax: number,
  partyEnabled: boolean,
  partyMax: number
): number {
  const safeReq = Math.max(0, Math.min(100, Number.isFinite(requested) ? requested : 80));
  const safeZoneMax = Math.max(5, Math.min(100, Number.isFinite(zoneMax) ? zoneMax : 100));
  const effectiveCap = partyEnabled
    ? Math.min(safeZoneMax, Math.max(5, Math.min(100, Number.isFinite(partyMax) ? partyMax : 75)))
    : safeZoneMax;
  return Math.round(Math.min(safeReq, effectiveCap));
}

export interface ZoneState {
  id: string;
  name: string;
  type: 'wasapi' | 'web' | 'cast' | 'dlna' | 'bridge';
  deviceId?: string;
  host?: string;
  port?: number;
  location?: string;
  exclusive: boolean;
  audioBufferSec: number;
  audioFormat: MpvAudioFormat;
  volume: number; // 0..100
  isPlaying: boolean;
  isPaused: boolean;
  positionSec: number;
  durationSec: number;
  currentTrack: any | null;
  queue: any[];
  queueIndex: number;
  radioEnabled: boolean;
  repeatMode: 'off' | 'all' | 'one';
  shuffle: boolean;
  dsp: DspConfig;
  signalPath: SignalPathReport | null;
  groupId?: string | null;
  groupLeaderId?: string | null;
  groupMemberIds?: string[];
  syncDelayMs?: number;
  sleepTimerEndsAt?: number | null;
  sleepTimerEndOfTrack?: boolean;
  maxVolume?: number;
}

function getLanIp(targetHost?: string): string {
  const nets = os.networkInterfaces();
  const candidates: Array<{ name: string; addr: string }> = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push({ name, addr: net.address });
      }
    }
  }
  if (targetHost && /^\d+\.\d+\.\d+\.\d+$/.test(targetHost)) {
    const prefix = targetHost.split('.').slice(0, 3).join('.') + '.';
    const sameSubnet = candidates.find((c) => c.addr.startsWith(prefix));
    if (sameSubnet) return sameSubnet.addr;
  }
  const virtualRe = /vEthernet|WSL|Hyper-V|Docker|VMware|VirtualBox|Tailscale/i;
  const physical = candidates.filter((c) => !virtualRe.test(c.name) && !c.addr.startsWith('100.'));
  const lan192 = physical.find((c) => c.addr.startsWith('192.168.'));
  if (lan192) return lan192.addr;
  const lan10 = physical.find((c) => c.addr.startsWith('10.'));
  if (lan10) return lan10.addr;
  return physical[0]?.addr || candidates[0]?.addr || '127.0.0.1';
}

export class ZoneManager extends EventEmitter {
  private zones = new Map<string, ZoneState>();
  private mpvPlayers = new Map<string, MpvZonePlayer>();
  private bridgeSockets = new Map<string, any>();
  private castSessions = new Map<string, { client: any; player: any; timer?: NodeJS.Timeout; seekOffsetSec: number }>();
  private liveTelemetry = new Map<string, LiveAudioTelemetry>();
  private discovery = new NetworkDeviceDiscovery();
  private serverPort = 4747;
  private lastBroadcast = 0;
  private sleepTimers = new Map<string, NodeJS.Timeout>();

  public setPort(port: number) {
    this.serverPort = port;
  }

  public refreshLocalDevices(): number {
    const db = getDb();
    const winDevices = listWindowsAudioDevices();
    let added = 0;
    for (const dev of winDevices) {
      const id = dev.id === 'auto' ? 'wasapi-default' : `wasapi-${dev.id.replace(/[^a-zA-Z0-9]/g, '').slice(-12)}`;
      if (this.zones.has(id)) continue;
      const saved = db.prepare('SELECT * FROM zones_config WHERE zone_id = ?').get(id) as any;
      const zone: ZoneState = {
        id,
        name: saved?.name || dev.name,
        type: 'wasapi',
        deviceId: dev.id,
        exclusive: saved ? Boolean(saved.exclusive) : false,
        audioBufferSec: 0.5,
        audioFormat: 'auto',
        volume: saved?.volume ?? 85,
        maxVolume: saved?.max_volume ?? 100,
        isPlaying: false,
        isPaused: false,
        positionSec: 0,
        durationSec: 0,
        currentTrack: null,
        queue: [],
        queueIndex: -1,
        radioEnabled: saved ? Boolean(saved.radio_enabled) : true,
        repeatMode: 'off',
        shuffle: false,
        dsp: saved?.dsp_json ? { ...DEFAULT_DSP_CONFIG, ...JSON.parse(saved.dsp_json) } : structuredClone(DEFAULT_DSP_CONFIG),
        signalPath: null,
        groupId: null,
        groupLeaderId: null,
        groupMemberIds: [],
        syncDelayMs: 0,
      };
      this.zones.set(id, zone);
      added++;
    }
    if (added > 0) this.broadcastState(true);
    return winDevices.length;
  }

  public init(): void {
    const db = getDb();

    // 1. Enumerate local Windows WASAPI devices
    const foundCount = this.refreshLocalDevices();
    if (foundCount <= 1) {
      setTimeout(() => this.refreshLocalDevices(), 3000);
    }

    // 2. Virtual Web / PWA Browser zone
    const webSaved = db.prepare('SELECT * FROM zones_config WHERE zone_id = ?').get('web-browser') as any;
    this.zones.set('web-browser', {
      id: 'web-browser',
      name: 'Navegador Web / Móvil',
      type: 'web',
      exclusive: false,
      audioBufferSec: 0.5,
      audioFormat: 'auto',
      volume: webSaved?.volume ?? 90,
      isPlaying: false,
      isPaused: false,
      positionSec: 0,
      durationSec: 0,
      currentTrack: null,
      queue: [],
      queueIndex: -1,
      radioEnabled: webSaved ? Boolean(webSaved.radio_enabled) : true,
      repeatMode: 'off',
      shuffle: false,
      dsp: webSaved?.dsp_json ? { ...DEFAULT_DSP_CONFIG, ...JSON.parse(webSaved.dsp_json) } : structuredClone(DEFAULT_DSP_CONFIG),
      signalPath: null,
      groupId: null,
      groupLeaderId: null,
      groupMemberIds: [],
      syncDelayMs: 0,
    });

    // 3. Network discovery (Chromecast & DLNA)
    this.discovery.on('discovered', (dev: DiscoveredDevice) => {
      if (this.zones.has(dev.id)) return;
      const saved = db.prepare('SELECT * FROM zones_config WHERE zone_id = ?').get(dev.id) as any;
      const zone: ZoneState = {
        id: dev.id,
        name: saved?.name || dev.name,
        type: dev.type,
        host: dev.host,
        port: dev.port,
        location: dev.location,
        exclusive: false,
        audioBufferSec: 0.5,
        audioFormat: 'auto',
        volume: saved?.volume ?? 80,
        maxVolume: saved?.max_volume ?? 100,
        isPlaying: false,
        isPaused: false,
        positionSec: 0,
        durationSec: 0,
        currentTrack: null,
        queue: [],
        queueIndex: -1,
        radioEnabled: saved ? Boolean(saved.radio_enabled) : true,
        repeatMode: 'off',
        shuffle: false,
        dsp: saved?.dsp_json ? { ...DEFAULT_DSP_CONFIG, ...JSON.parse(saved.dsp_json) } : structuredClone(DEFAULT_DSP_CONFIG),
        signalPath: null,
        groupId: null,
        groupLeaderId: null,
        groupMemberIds: [],
        syncDelayMs: 0,
      };
      this.zones.set(dev.id, zone);
      this.broadcastState(true);
    });
    this.discovery.start().catch(() => {});
  }

  public registerBridge(
    bridgeId: string,
    name: string,
    socket: any,
    info?: { platform?: string; audioDevice?: string }
  ): ZoneState {
    const id = bridgeId.startsWith('bridge-') ? bridgeId : `bridge-${bridgeId}`;
    this.bridgeSockets.set(id, socket);
    const db = getDb();
    const saved = db.prepare('SELECT * FROM zones_config WHERE zone_id = ?').get(id) as any;
    const zone: ZoneState = {
      id,
      name: saved?.name || name || 'Sonora Bridge',
      type: 'bridge',
      deviceId: info?.audioDevice || 'auto',
      exclusive: saved ? Boolean(saved.exclusive) : true,
      audioBufferSec: 0.5,
      audioFormat: 'auto',
      volume: saved?.volume ?? 100,
      isPlaying: false,
      isPaused: false,
      positionSec: 0,
      durationSec: 0,
      currentTrack: null,
      queue: [],
      queueIndex: -1,
      radioEnabled: saved ? Boolean(saved.radio_enabled) : true,
      repeatMode: 'off',
      shuffle: false,
      dsp: saved?.dsp_json ? { ...DEFAULT_DSP_CONFIG, ...JSON.parse(saved.dsp_json) } : structuredClone(DEFAULT_DSP_CONFIG),
      signalPath: null,
      groupId: null,
      groupLeaderId: null,
      groupMemberIds: [],
      syncDelayMs: 0,
    };
    this.zones.set(id, zone);
    this.broadcastState(true);
    return zone;
  }

  public unregisterBridge(bridgeId: string): void {
    const id = bridgeId.startsWith('bridge-') ? bridgeId : `bridge-${bridgeId}`;
    this.bridgeSockets.delete(id);
    if (this.zones.delete(id)) {
      this.broadcastState(true);
    }
  }

  public handleBridgeMessage(bridgeId: string, msg: any): void {
    const id = bridgeId.startsWith('bridge-') ? bridgeId : `bridge-${bridgeId}`;
    const zone = this.zones.get(id);
    if (!zone || !msg) return;
    if (msg.type === 'position' && typeof msg.positionSec === 'number') {
      zone.positionSec = msg.positionSec;
      if (typeof msg.durationSec === 'number' && msg.durationSec > 0) zone.durationSec = msg.durationSec;
      this.broadcastState(false);
    } else if (msg.type === 'pause' && typeof msg.paused === 'boolean') {
      zone.isPaused = msg.paused;
      zone.isPlaying = !msg.paused && zone.currentTrack !== null;
      this.broadcastState(true);
    } else if (msg.type === 'ended') {
      if (zone.groupLeaderId && zone.groupLeaderId !== zone.id) return;
      this.handleTrackEnd(id).catch(() => {});
    }
  }

  private sendBridgeCmd(zoneId: string, cmd: Record<string, any>): void {
    const sock = this.bridgeSockets.get(zoneId);
    if (!sock || sock.readyState !== 1) return;
    try {
      sock.send(JSON.stringify(cmd));
    } catch {
      // ignore send errors
    }
  }

  public listZones(): ZoneState[] {
    return Array.from(this.zones.values());
  }

  public getZone(zoneId: string): ZoneState | undefined {
    return this.zones.get(zoneId) || this.zones.get('wasapi-default') || this.zones.values().next().value;
  }

  public registerManualDlnaZone(name: string, location: string): ZoneState {
    const cleanName = String(name || 'DLNA Speaker').trim().slice(0, 60);
    const cleanLoc = String(location || '').trim();
    const id = `dlna-manual-${Buffer.from(cleanLoc).toString('hex').slice(0, 10)}`;
    const existing = this.zones.get(id);
    if (existing) return existing;
    const db = getDb();
    const saved = db.prepare('SELECT * FROM zones_config WHERE zone_id = ?').get(id) as any;
    let host: string | undefined;
    let port: number | undefined;
    try {
      const u = new URL(cleanLoc);
      host = u.hostname;
      port = u.port ? Number(u.port) : undefined;
    } catch {
      // ignore invalid url parse
    }
    const zone: ZoneState = {
      id,
      name: saved?.name || cleanName,
      type: 'dlna',
      host,
      port,
      location: cleanLoc,
      exclusive: false,
      audioBufferSec: 0.5,
      audioFormat: 'auto',
      volume: saved?.volume ?? 80,
      maxVolume: saved?.max_volume ?? 100,
      isPlaying: false,
      isPaused: false,
      positionSec: 0,
      durationSec: 0,
      currentTrack: null,
      queue: [],
      queueIndex: -1,
      radioEnabled: saved ? Boolean(saved.radio_enabled) : true,
      repeatMode: 'off',
      shuffle: false,
      dsp: saved?.dsp_json ? { ...DEFAULT_DSP_CONFIG, ...JSON.parse(saved.dsp_json) } : structuredClone(DEFAULT_DSP_CONFIG),
      signalPath: null,
      groupId: null,
      groupLeaderId: null,
      groupMemberIds: [],
      syncDelayMs: 0,
    };
    this.zones.set(id, zone);
    this.persistZone(zone);
    this.broadcastState(true);
    return zone;
  }

  public setZoneMaxVolume(zoneId: string, maxVolume: number): ZoneState | null {
    const zone = this.getZone(zoneId);
    if (!zone) return null;
    const cap = Math.round(Math.max(5, Math.min(100, Number.isFinite(maxVolume) ? maxVolume : 100)));
    zone.maxVolume = cap;
    if (zone.volume > cap) {
      zone.volume = cap;
      if (zone.type === 'wasapi') this.mpvPlayers.get(zone.id)?.setVolume(cap).catch(() => {});
      else if (zone.type === 'bridge') this.sendBridgeCmd(zone.id, { type: 'volume', volume: cap });
    }
    this.persistZone(zone);
    this.broadcastState(true);
    return zone;
  }

  private persistZone(zone: ZoneState) {
    const db = getDb();
    db.prepare(
      `INSERT INTO zones_config (zone_id, name, exclusive, volume, max_volume, dsp_json, radio_enabled, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(zone_id) DO UPDATE SET
         name = excluded.name,
         exclusive = excluded.exclusive,
         volume = excluded.volume,
         max_volume = excluded.max_volume,
         dsp_json = excluded.dsp_json,
         radio_enabled = excluded.radio_enabled,
         updated_at = datetime('now')`
    ).run(
      zone.id,
      zone.name,
      zone.exclusive ? 1 : 0,
      zone.volume,
      zone.maxVolume ?? 100,
      JSON.stringify(zone.dsp),
      zone.radioEnabled ? 1 : 0
    );
  }

  private refreshSignalPath(zone: ZoneState) {
    if (!zone.currentTrack) {
      zone.signalPath = null;
      return;
    }
    const telemetry = this.liveTelemetry.get(zone.id);
    zone.signalPath = computeSignalPath(
      zone.currentTrack,
      zone.dsp,
      {
        id: zone.id,
        name: zone.name,
        type: zone.type,
        exclusive: zone.exclusive,
        deviceId: zone.deviceId,
      },
      {
        ...telemetry,
        volume: zone.volume,
      }
    );
  }

  private broadcastState(force = false) {
    const now = Date.now();
    if (!force && now - this.lastBroadcast < 200) return;
    this.lastBroadcast = now;
    this.emit('state', this.listZones());
  }

  private getOrCreateMpv(zone: ZoneState): MpvZonePlayer {
    let player = this.mpvPlayers.get(zone.id);
    if (!player) {
      player = new MpvZonePlayer(
        zone.id,
        zone.deviceId || 'auto',
        zone.exclusive,
        zone.audioBufferSec,
        zone.audioFormat
      );
      player.on('position', (pos: number) => {
        zone.positionSec = pos;
        this.broadcastState(false);
      });
      player.on('duration', (dur: number) => {
        if (dur > 0) zone.durationSec = dur;
        this.broadcastState(false);
      });
      player.on('pause', (paused: boolean) => {
        zone.isPaused = paused;
        zone.isPlaying = !paused && zone.currentTrack !== null;
        this.broadcastState(true);
      });
      player.on('track-end', () => {
        if (zone.groupLeaderId && zone.groupLeaderId !== zone.id) return;
        this.handleTrackEnd(zone.id).catch(() => {});
      });
      player.on('gapless-advance', () => {
        if (zone.groupLeaderId && zone.groupLeaderId !== zone.id) return;
        this.handleGaplessAdvance(zone.id).catch(() => {});
      });
      player.on('audio-params', (p: MpvAudioParams) => {
        const prev = this.liveTelemetry.get(zone.id) || {};
        this.liveTelemetry.set(zone.id, {
          ...prev,
          decodedRate: p.samplerate ?? prev.decodedRate,
          decodedFormat: p.format ?? prev.decodedFormat,
        });
        this.refreshSignalPath(zone);
        this.broadcastState(true);
      });
      player.on('audio-out-params', (p: MpvAudioParams) => {
        const prev = this.liveTelemetry.get(zone.id) || {};
        this.liveTelemetry.set(zone.id, {
          ...prev,
          outputRate: p.samplerate ?? prev.outputRate,
          outputFormat: p.format ?? prev.outputFormat,
        });
        this.refreshSignalPath(zone);
        this.broadcastState(true);
      });
      this.mpvPlayers.set(zone.id, player);
    }
    return player;
  }

  private loadFullTrack(trackId: number): any | null {
    const db = getDb();
    return (
      db
        .prepare(
          `SELECT t.*, a.title as album_title, a.cover_path, a.year, a.format_summary, a.album_artist
           FROM tracks t
           LEFT JOIN albums a ON a.id = t.album_id
           WHERE t.id = ?`
        )
        .get(trackId) || null
    );
  }

  private recordPlay(zone: ZoneState, track: any) {
    const db = getDb();
    db.prepare("UPDATE tracks SET play_count = play_count + 1, last_played_at = datetime('now') WHERE id = ?").run(track.id);
    if (track.album_id) {
      db.prepare("UPDATE albums SET play_count = play_count + 1, last_played_at = datetime('now') WHERE id = ?").run(track.album_id);
    }
    db.prepare('INSERT INTO play_history (track_id, album_id, zone_id) VALUES (?, ?, ?)').run(
      track.id,
      track.album_id || null,
      zone.id
    );
    scrobbleTrack(
      {
        title: track.title || '',
        artist: track.artist_name || track.album_artist || '',
        album: track.album_title || '',
        durationSec: track.duration_sec || null,
      },
      'scrobble'
    );
  }

  public setSleepTimer(
    zoneId: string,
    minutes?: number | null,
    endOfTrack = false
  ): ZoneState | null {
    let zone = this.getZone(zoneId);
    if (!zone) return null;
    if (zone.groupLeaderId && zone.groupLeaderId !== zone.id) {
      const leader = this.zones.get(zone.groupLeaderId);
      if (leader) zone = leader;
    }

    const existing = this.sleepTimers.get(zone.id);
    if (existing) {
      clearTimeout(existing);
      this.sleepTimers.delete(zone.id);
    }

    if (endOfTrack) {
      zone.sleepTimerEndsAt = null;
      zone.sleepTimerEndOfTrack = true;
      this.broadcastState(true);
      return zone;
    }

    const mins = typeof minutes === 'number' && Number.isFinite(minutes) ? Math.max(0, Math.min(480, minutes)) : 0;
    if (mins <= 0) {
      zone.sleepTimerEndsAt = null;
      zone.sleepTimerEndOfTrack = false;
      this.broadcastState(true);
      return zone;
    }

    const endsAt = Date.now() + mins * 60_000;
    zone.sleepTimerEndsAt = endsAt;
    zone.sleepTimerEndOfTrack = false;
    const targetZoneId = zone.id;
    const timer = setTimeout(() => {
      this.sleepTimers.delete(targetZoneId);
      const z = this.zones.get(targetZoneId);
      if (!z) return;
      z.sleepTimerEndsAt = null;
      z.sleepTimerEndOfTrack = false;
      this.control(targetZoneId, 'pause').catch(() => {});
    }, mins * 60_000);
    this.sleepTimers.set(zone.id, timer);
    this.broadcastState(true);
    return zone;
  }

  public async playTracks(zoneId: string, trackIds: number[], startIndex = 0, startSec = 0): Promise<ZoneState | null> {
    let zone = this.getZone(zoneId);
    if (!zone || trackIds.length === 0) return null;
    if (zone.groupLeaderId && zone.groupLeaderId !== zone.id) {
      const leader = this.zones.get(zone.groupLeaderId);
      if (leader) zone = leader;
    }

    const loaded = trackIds.map((id) => this.loadFullTrack(id)).filter(Boolean);
    if (loaded.length === 0) return null;

    zone.queue = loaded;
    zone.queueIndex = Math.max(0, Math.min(startIndex, loaded.length - 1));
    await this.startCurrentTrack(zone, startSec);
    return zone;
  }

  public async enqueueTracks(zoneId: string, trackIds: number[], mode: 'next' | 'end' = 'end'): Promise<ZoneState | null> {
    let zone = this.getZone(zoneId);
    if (!zone) return null;
    if (zone.groupLeaderId && zone.groupLeaderId !== zone.id) {
      const leader = this.zones.get(zone.groupLeaderId);
      if (leader) zone = leader;
    }
    const loaded = trackIds.map((id) => this.loadFullTrack(id)).filter(Boolean);
    if (loaded.length === 0) return zone;

    if (zone.queue.length === 0) {
      return this.playTracks(zone.id, trackIds, 0);
    }
    if (mode === 'next') {
      zone.queue.splice(zone.queueIndex + 1, 0, ...loaded);
    } else {
      zone.queue.push(...loaded);
    }
    await this.scheduleGaplessNext(zone);
    this.broadcastState(true);
    return zone;
  }

  private async stopOtherLocalZones(keepZoneId: string): Promise<void> {
    const keepZone = this.zones.get(keepZoneId);
    for (const z of this.zones.values()) {
      if (z.id === keepZoneId || z.type !== 'wasapi') continue;
      if (keepZone?.groupId && z.groupId === keepZone.groupId) continue;
      const player = this.mpvPlayers.get(z.id);
      if (!z.isPlaying && !player) continue;

      if (z.isPlaying) {
        await this.control(z.id, 'stop').catch(() => {});
      }
      if (z.exclusive && player) {
        try {
          player.destroy();
        } catch {
          // ignore pipe close errors
        }
        this.mpvPlayers.delete(z.id);
      }
    }
  }

  private getGroupMembers(zone: ZoneState): ZoneState[] {
    if (!zone.groupId) return [zone];
    return Array.from(this.zones.values()).filter((z) => z.groupId === zone.groupId);
  }

  private async scheduleGaplessNext(zone: ZoneState): Promise<void> {
    if (zone.type !== 'wasapi') return;
    const mpv = this.mpvPlayers.get(zone.id);
    if (!mpv) return;
    if (
      !zone.currentTrack ||
      zone.currentTrack.id < 0 ||
      (zone.groupId && (zone.groupMemberIds?.length || 0) > 1)
    ) {
      await mpv.clearQueuedNext();
      return;
    }

    let nextTrack: any | null = null;
    if (zone.repeatMode === 'one') {
      nextTrack = zone.currentTrack;
    } else if (zone.queueIndex + 1 < zone.queue.length) {
      nextTrack = zone.queue[zone.queueIndex + 1];
    } else if (zone.repeatMode === 'all' && zone.queue.length > 0) {
      nextTrack = zone.queue[0];
    }

    if (!nextTrack || nextTrack.id < 0 || !nextTrack.file_path || String(nextTrack.file_path).startsWith('ytmusic://') || String(nextTrack.file_path).startsWith('plex://')) {
      await mpv.clearQueuedNext();
      return;
    }

    const curChain = buildLavfiFilterChain(zone.dsp, zone.currentTrack);
    const nextChain = buildLavfiFilterChain(zone.dsp, nextTrack);
    if (curChain.lavfiArg === nextChain.lavfiArg) {
      await mpv.queueNextFile(nextTrack.file_path).catch(() => {});
    } else {
      await mpv.clearQueuedNext();
    }
  }

  private async handleGaplessAdvance(zoneId: string): Promise<void> {
    const zone = this.zones.get(zoneId);
    if (!zone) return;

    if (zone.repeatMode === 'one' && zone.currentTrack) {
      // keep same queueIndex
    } else if (zone.queueIndex + 1 < zone.queue.length) {
      zone.queueIndex++;
    } else if (zone.repeatMode === 'all' && zone.queue.length > 0) {
      zone.queueIndex = 0;
    } else {
      return;
    }

    const track = zone.queue[zone.queueIndex];
    if (!track) return;

    zone.currentTrack = track;
    zone.positionSec = 0;
    zone.durationSec = track.duration_sec || 0;
    zone.isPlaying = true;
    zone.isPaused = false;
    this.refreshSignalPath(zone);
    this.recordPlay(zone, track);

    if (!track.waveform_peaks_json || track.lufs === null) {
      const tid = track.id;
      setTimeout(() => enqueueTrackAnalysis(tid, true), 3500);
    }

    this.broadcastState(true);
    await this.scheduleGaplessNext(zone);
  }

  public async groupZones(leaderId: string, memberIds: string[]): Promise<ZoneState[]> {
    const leader = this.zones.get(leaderId);
    if (!leader) return this.listZones();

    const uniqueIds = Array.from(
      new Set([leaderId, ...memberIds].filter((id) => this.zones.has(id)))
    );
    if (uniqueIds.length < 2) {
      return this.ungroupZone(leaderId);
    }

    const groupId = `grp-${leaderId}`;
    // Detach any joining member from a previous group
    for (const id of uniqueIds) {
      const z = this.zones.get(id)!;
      if (z.groupId && z.groupId !== groupId) {
        const prevMembers = this.getGroupMembers(z).filter((m) => m.id !== id && !uniqueIds.includes(m.id));
        if (prevMembers.length < 2) {
          for (const pm of prevMembers) {
            pm.groupId = null;
            pm.groupLeaderId = null;
            pm.groupMemberIds = [];
          }
        } else {
          const nextIds = prevMembers.map((pm) => pm.id);
          for (const pm of prevMembers) {
            pm.groupMemberIds = nextIds;
            if (pm.groupLeaderId === id) pm.groupLeaderId = nextIds[0];
          }
        }
      }
    }

    for (const id of uniqueIds) {
      const z = this.zones.get(id)!;
      z.groupId = groupId;
      z.groupLeaderId = leaderId;
      z.groupMemberIds = uniqueIds;
    }

    if (leader.isPlaying && leader.currentTrack) {
      await this.startCurrentTrack(leader, leader.positionSec);
    }

    this.broadcastState(true);
    return this.listZones();
  }

  public async ungroupZone(zoneId: string): Promise<ZoneState[]> {
    const zone = this.zones.get(zoneId);
    if (!zone || !zone.groupId) return this.listZones();

    const members = this.getGroupMembers(zone);
    const isLeader = zone.id === zone.groupLeaderId;

    if (isLeader || members.length <= 2) {
      for (const m of members) {
        const wasFollower = m.id !== zone.groupLeaderId;
        m.groupId = null;
        m.groupLeaderId = null;
        m.groupMemberIds = [];
        if (wasFollower) {
          if (m.type === 'wasapi') await this.mpvPlayers.get(m.id)?.stop().catch(() => {});
          else if (m.type === 'bridge') this.sendBridgeCmd(m.id, { type: 'stop' });
          m.isPlaying = false;
          m.isPaused = false;
        }
      }
    } else {
      const remaining = members.filter((m) => m.id !== zone.id);
      const remainingIds = remaining.map((m) => m.id);
      for (const rm of remaining) {
        rm.groupMemberIds = remainingIds;
      }
      zone.groupId = null;
      zone.groupLeaderId = null;
      zone.groupMemberIds = [];
      if (zone.type === 'wasapi') await this.mpvPlayers.get(zone.id)?.stop().catch(() => {});
      else if (zone.type === 'bridge') this.sendBridgeCmd(zone.id, { type: 'stop' });
      zone.isPlaying = false;
      zone.isPaused = false;
    }

    this.broadcastState(true);
    return this.listZones();
  }

  public setSyncDelay(zoneId: string, delayMs: number): ZoneState | null {
    const zone = this.zones.get(zoneId);
    if (!zone) return null;
    zone.syncDelayMs = Math.round(Math.max(-500, Math.min(500, Number(delayMs) || 0)));
    this.broadcastState(true);
    return zone;
  }

  public async setGroupVolume(zoneId: string, targetVolume: number): Promise<ZoneState[]> {
    const zone = this.getZone(zoneId);
    if (!zone) return this.listZones();
    const vol = Math.max(0, Math.min(100, Number(targetVolume) ?? 80));
    const members = this.getGroupMembers(zone);
    for (const m of members) {
      m.volume = vol;
      this.refreshSignalPath(m);
      if (m.type === 'wasapi') await this.mpvPlayers.get(m.id)?.setVolume(vol).catch(() => {});
      else if (m.type === 'bridge') this.sendBridgeCmd(m.id, { type: 'volume', volume: vol });
      this.persistZone(m);
    }
    this.broadcastState(true);
    return this.listZones();
  }

  private async startCurrentTrack(zone: ZoneState, startSec = 0): Promise<void> {
    const track = zone.queue[zone.queueIndex];
    if (!track) return;

    const isGroupLeader = Boolean(
      zone.groupId && zone.groupLeaderId === zone.id && (zone.groupMemberIds?.length || 0) > 1
    );

    if (zone.type === 'wasapi' || isGroupLeader) {
      await this.stopOtherLocalZones(zone.id);
    }

    zone.currentTrack = track;
    zone.positionSec = startSec;
    zone.durationSec = track.duration_sec || 0;
    zone.isPlaying = true;
    zone.isPaused = false;
    this.liveTelemetry.delete(zone.id);
    this.refreshSignalPath(zone);
    this.recordPlay(zone, track);

    // Prioritize waveform & LUFS analysis after playback starts so ffmpeg doesn't contend with mpv on HDD
    if (!track.waveform_peaks_json || track.lufs === null) {
      const tid = track.id;
      setTimeout(() => enqueueTrackAnalysis(tid, true), 3500);
    }

    if (isGroupLeader) {
      const members = this.getGroupMembers(zone);
      const leadInMs = 350;
      const serverNowMs = Date.now();
      const startAtMs = serverNowMs + leadInMs;
      const ip = getLanIp();

      for (const member of members) {
        member.queue = zone.queue;
        member.queueIndex = zone.queueIndex;
        member.currentTrack = track;
        member.positionSec = startSec;
        member.durationSec = track.duration_sec || 0;
        member.isPlaying = true;
        member.isPaused = false;
        this.liveTelemetry.delete(member.id);
        this.refreshSignalPath(member);

        const memberDelayMs = Math.max(0, leadInMs + (member.syncDelayMs || 0));
        if (member.type === 'wasapi') {
          const mpv = this.getOrCreateMpv(member);
          const chain = buildLavfiFilterChain(member.dsp, track);
          const playablePath = await this.resolveTrackPlayablePath(track);
          await mpv.playFileScheduled(playablePath, chain.lavfiArg, startSec, memberDelayMs);
          await mpv.setVolume(member.volume).catch(() => {});
        } else if (member.type === 'bridge') {
          const url = `http://${ip}:${this.serverPort}/api/stream/${track.id}?zone=${encodeURIComponent(member.id)}&dsp=${member.dsp.enabled ? 1 : 0}`;
          this.sendBridgeCmd(member.id, {
            type: 'play',
            url,
            startSec,
            volume: member.volume,
            serverNowMs,
            startAtMs: startAtMs + (member.syncDelayMs || 0),
          });
        } else if (member.type === 'cast' && member.host) {
          this.playOnCast(member, track, startSec).catch(() => {});
        } else if (member.type === 'dlna' && member.location) {
          this.playOnDlna(member, track).catch(() => {});
        }
      }
      this.broadcastState(true);
      return;
    }

    if (zone.type === 'wasapi') {
      const mpv = this.getOrCreateMpv(zone);
      const chain = buildLavfiFilterChain(zone.dsp, track);
      const playablePath = await this.resolveTrackPlayablePath(track);
      await mpv.playFile(playablePath, chain.lavfiArg, startSec);
      await mpv.setVolume(zone.volume).catch(() => {});
      await this.scheduleGaplessNext(zone);
    } else if (zone.type === 'bridge') {
      const ip = getLanIp();
      const url = `http://${ip}:${this.serverPort}/api/stream/${track.id}?zone=${encodeURIComponent(zone.id)}&dsp=${zone.dsp.enabled ? 1 : 0}`;
      this.sendBridgeCmd(zone.id, { type: 'play', url, startSec, volume: zone.volume });
    } else if (zone.type === 'cast' && zone.host) {
      this.playOnCast(zone, track, startSec).catch(() => {});
    } else if (zone.type === 'dlna' && zone.location) {
      this.playOnDlna(zone, track).catch(() => {});
    }

    this.broadcastState(true);
  }

  private async resolveTrackPlayablePath(track: any): Promise<string> {
    const fp = String(track?.file_path || '');
    if (track?.source === 'plex' || fp.startsWith('plex://')) {
      return `http://127.0.0.1:${this.serverPort}/api/plex/stream/${track.id}`;
    }
    if ((track?.source === 'ytmusic' || fp.startsWith('ytmusic://')) && track?.external_url) {
      try {
        return await ytResolveStreamUrl(String(track.external_url));
      } catch {
        return fp;
      }
    }
    return fp;
  }

  private clearCastSession(zoneId: string, closeClient = true): void {
    const prev = this.castSessions.get(zoneId);
    if (!prev) return;
    if (prev.timer) {
      clearInterval(prev.timer);
      prev.timer = undefined;
    }
    if (closeClient) {
      try {
        prev.client?.close?.();
      } catch {
        // ignore close errors
      }
      this.castSessions.delete(zoneId);
    }
  }

  private buildCastMedia(zone: ZoneState, track: any, startSec = 0) {
    const ip = getLanIp(zone.host);
    const startParam = startSec > 0 ? `&start=${startSec.toFixed(2)}` : '';
    const url = `http://${ip}:${this.serverPort}/api/stream/${track.id}?zone=${encodeURIComponent(zone.id)}&dsp=${zone.dsp.enabled ? 1 : 0}&cast=1${startParam}`;
    const codec = String(track.codec || '').toLowerCase();
    const contentType =
      startSec > 0 ||
      track.is_lossless ||
      track.is_dsd ||
      (track.sample_rate || 0) > 96000 ||
      (track.channels || 2) > 2 ||
      /alac|ape|wv|flac/.test(codec)
        ? 'audio/flac'
        : /mp3|mpeg/.test(codec)
        ? 'audio/mpeg'
        : /aac|m4a|mp4/.test(codec)
        ? 'audio/mp4'
        : /ogg|opus/.test(codec)
        ? 'audio/ogg'
        : /wav|pcm/.test(codec)
        ? 'audio/wav'
        : 'audio/mpeg';
    return {
      url,
      media: {
        contentId: url,
        contentType,
        streamType: 'BUFFERED',
        metadata: {
          type: 0,
          metadataType: 3,
          title: track.title,
          artist: track.artist_name || '',
          albumName: track.album_title || '',
          images: track.cover_path ? [{ url: `http://${ip}:${this.serverPort}${track.cover_path}` }] : [],
        },
      },
    };
  }

  private startCastTicker(zone: ZoneState, player: any): void {
    const session = this.castSessions.get(zone.id);
    if (!session) return;
    if (session.timer) clearInterval(session.timer);
    let ticks = 0;
    session.timer = setInterval(() => {
      ticks++;
      if (zone.isPlaying && !zone.isPaused) {
        const nextPos = (zone.positionSec || 0) + 1;
        zone.positionSec = zone.durationSec > 0 ? Math.min(zone.durationSec, nextPos) : nextPos;
        this.broadcastState(true);
      }
      if (ticks % 10 === 0 && typeof player.getStatus === 'function') {
        try {
          player.getStatus((stErr: any, st: any) => {
            if (stErr || !st) return;
            const cur = this.castSessions.get(zone.id);
            if (typeof st.currentTime === 'number' && st.currentTime >= 0) {
              zone.positionSec = (cur?.seekOffsetSec || 0) + st.currentTime;
            }
            if (typeof st.media?.duration === 'number' && st.media.duration > 0 && !(cur?.seekOffsetSec)) {
              zone.durationSec = st.media.duration;
            }
            this.broadcastState(true);
            if (st.playerState === 'IDLE' && st.idleReason === 'FINISHED') {
              if (!zone.groupLeaderId || zone.groupLeaderId === zone.id) {
                this.handleTrackEnd(zone.id).catch(() => {});
              }
            }
          });
        } catch {
          // ignore status poll errors
        }
      }
    }, 1000);
  }

  private async playOnCast(zone: ZoneState, track: any, startSec = 0): Promise<void> {
    try {
      this.clearCastSession(zone.id);

      const castv2: any = await import('castv2-client');
      const Client = castv2.Client || castv2.default?.Client;
      const DefaultMediaReceiver = castv2.DefaultMediaReceiver || castv2.default?.DefaultMediaReceiver;
      const { media } = this.buildCastMedia(zone, track, startSec);

      const client = new Client();
      client.on('error', (err: any) => {
        console.warn('[Cast]', zone.name, err?.message || err);
        this.clearCastSession(zone.id);
      });

      const target: any = { host: zone.host, port: zone.port || 8009 };
      client.connect(target, () => {
        client.launch(DefaultMediaReceiver, (err: any, player: any) => {
          if (err || !player) {
            console.warn('[Cast] launch failed:', zone.name, err?.message || err);
            try {
              client.close?.();
            } catch {
              // ignore
            }
            return;
          }
          const seekOffsetSec = startSec > 0 ? startSec : 0;
          this.castSessions.set(zone.id, { client, player, seekOffsetSec });
          client.setVolume({ level: Math.max(0, Math.min(1, zone.volume / 100)) }, () => {});
          player.on('status', (st: any) => {
            const cur = this.castSessions.get(zone.id);
            if (typeof st?.currentTime === 'number') {
              zone.positionSec = (cur?.seekOffsetSec || 0) + st.currentTime;
              this.broadcastState(false);
            }
            if (st?.playerState === 'IDLE' && st?.idleReason === 'FINISHED') {
              if (!zone.groupLeaderId || zone.groupLeaderId === zone.id) {
                this.handleTrackEnd(zone.id).catch(() => {});
              }
            }
          });
          player.load(media, { autoplay: true, currentTime: 0 }, (loadErr: any) => {
            if (loadErr) {
              console.warn('[Cast] load failed:', zone.name, loadErr?.message || loadErr);
              return;
            }
            this.startCastTicker(zone, player);
          });
        });
      });
    } catch (err: any) {
      console.warn('[Cast] unavailable:', zone.name, err?.message || err);
    }
  }

  private async playOnDlna(zone: ZoneState, track: any): Promise<void> {
    try {
      const mod: any = await import('upnp-mediarenderer-client');
      const MediaRendererClient = mod.default || mod;
      const ip = getLanIp();
      const url = `http://${ip}:${this.serverPort}/api/stream/${track.id}?zone=${encodeURIComponent(zone.id)}&dsp=${zone.dsp.enabled ? 1 : 0}`;
      const client = new MediaRendererClient(zone.location);
      client.load(
        url,
        {
          autoplay: true,
          contentType: track.is_lossless ? 'audio/flac' : 'audio/mpeg',
          metadata: {
            title: track.title,
            creator: track.artist_name || '',
            type: 'audio',
          },
        },
        () => {}
      );
    } catch {
      // dlna unavailable
    }
  }

  public async handleTrackEnd(zoneId: string): Promise<void> {
    const zone = this.zones.get(zoneId);
    if (!zone) return;

    if (zone.sleepTimerEndOfTrack) {
      zone.sleepTimerEndOfTrack = false;
      zone.sleepTimerEndsAt = null;
      const existing = this.sleepTimers.get(zone.id);
      if (existing) {
        clearTimeout(existing);
        this.sleepTimers.delete(zone.id);
      }
      zone.isPlaying = false;
      zone.isPaused = true;
      zone.positionSec = 0;
      this.broadcastState(true);
      return;
    }

    if (zone.repeatMode === 'one' && zone.currentTrack) {
      await this.startCurrentTrack(zone, 0);
      return;
    }

    if (zone.queueIndex + 1 < zone.queue.length) {
      zone.queueIndex++;
      await this.startCurrentTrack(zone, 0);
      return;
    }

    if (zone.repeatMode === 'all' && zone.queue.length > 0) {
      zone.queueIndex = 0;
      await this.startCurrentTrack(zone, 0);
      return;
    }

    // Sonora Radio auto-pick when queue finishes
    if (zone.radioEnabled && zone.currentTrack) {
      const recentIds = zone.queue.slice(-15).map((t) => t.id);
      const next = pickNextRadioTrack(zone.currentTrack.id, recentIds);
      if (next) {
        zone.queue.push(next);
        zone.queueIndex = zone.queue.length - 1;
        await this.startCurrentTrack(zone, 0);
        return;
      }
    }

    zone.isPlaying = false;
    zone.isPaused = false;
    zone.positionSec = 0;
    this.broadcastState(true);
  }

  public async control(zoneId: string, action: string, payload: any = {}): Promise<ZoneState | null> {
    let zone = this.getZone(zoneId);
    if (!zone) return null;

    const leaderActions = new Set([
      'play', 'pause', 'toggle', 'stop', 'next', 'prev', 'seek', 'jump',
      'enqueue_next', 'enqueue_end', 'clear_queue', 'remove_queue_item',
      'move_queue_item', 'repeat', 'radio',
    ]);
    if (zone.groupLeaderId && zone.groupLeaderId !== zone.id && leaderActions.has(action)) {
      const leader = this.zones.get(zone.groupLeaderId);
      if (leader) zone = leader;
    }

    const isGroupLeader = Boolean(
      zone.groupId && zone.groupLeaderId === zone.id && (zone.groupMemberIds?.length || 0) > 1
    );
    const groupMembers = isGroupLeader ? this.getGroupMembers(zone) : [zone];

    switch (action) {
      case 'play':
        if (payload.trackIds) {
          return this.playTracks(zone.id, payload.trackIds, payload.startIndex || 0, payload.startSec || 0);
        }
        if (isGroupLeader && zone.currentTrack) {
          const leadInMs = 200;
          const serverNowMs = Date.now();
          const startAtMs = serverNowMs + leadInMs;
          for (const m of groupMembers) {
            const delayMs = Math.max(0, leadInMs + (m.syncDelayMs || 0));
            if (m.type === 'wasapi') {
              const mpv = this.getOrCreateMpv(m);
              if (delayMs > 0) setTimeout(() => mpv.setPaused(false).catch(() => {}), delayMs);
              else await mpv.setPaused(false);
            } else if (m.type === 'bridge') {
              this.sendBridgeCmd(m.id, {
                type: 'resume',
                serverNowMs,
                startAtMs: startAtMs + (m.syncDelayMs || 0),
              });
            }
            m.isPaused = false;
            m.isPlaying = m.currentTrack !== null;
          }
          break;
        }
        if (zone.type === 'wasapi' && zone.currentTrack) {
          await this.getOrCreateMpv(zone).setPaused(false);
        } else if (zone.type === 'bridge' && zone.currentTrack) {
          this.sendBridgeCmd(zone.id, { type: 'resume' });
        } else if (zone.type === 'cast' && zone.currentTrack) {
          this.castSessions.get(zone.id)?.player?.play(() => {});
        }
        zone.isPaused = false;
        zone.isPlaying = zone.currentTrack !== null;
        break;
      case 'pause':
        for (const m of groupMembers) {
          if (m.type === 'wasapi') await this.mpvPlayers.get(m.id)?.setPaused(true);
          else if (m.type === 'bridge') this.sendBridgeCmd(m.id, { type: 'pause' });
          else if (m.type === 'cast') this.castSessions.get(m.id)?.player?.pause(() => {});
          m.isPaused = true;
          m.isPlaying = false;
        }
        break;
      case 'toggle':
        if (zone.isPlaying) {
          return this.control(zone.id, 'pause');
        } else if (zone.currentTrack) {
          return this.control(zone.id, 'play');
        }
        break;
      case 'stop':
        for (const m of groupMembers) {
          if (m.type === 'wasapi') await this.mpvPlayers.get(m.id)?.stop();
          else if (m.type === 'bridge') this.sendBridgeCmd(m.id, { type: 'stop' });
          else if (m.type === 'cast') {
            this.castSessions.get(m.id)?.player?.stop(() => {});
            this.clearCastSession(m.id, false);
          }
          m.isPlaying = false;
          m.isPaused = false;
          m.positionSec = 0;
        }
        break;
      case 'next':
        await this.handleTrackEnd(zone.id);
        return zone;
      case 'prev':
        if (zone.positionSec > 5) {
          return this.control(zone.id, 'seek', { positionSec: 0 });
        }
        if (zone.queueIndex > 0) {
          zone.queueIndex--;
          await this.startCurrentTrack(zone, 0);
          return zone;
        }
        break;
      case 'seek': {
        const pos = Number(payload.positionSec) || 0;
        for (const m of groupMembers) {
          m.positionSec = pos;
          if (m.type === 'wasapi') await this.mpvPlayers.get(m.id)?.seek(pos);
          else if (m.type === 'bridge') this.sendBridgeCmd(m.id, { type: 'seek', positionSec: pos });
          else if (m.type === 'cast') {
            const session = this.castSessions.get(m.id);
            if (m.currentTrack && session?.player) {
              session.seekOffsetSec = pos;
              m.positionSec = pos;
              if (session.timer) {
                clearInterval(session.timer);
                session.timer = undefined;
              }
              const { media } = this.buildCastMedia(m, m.currentTrack, pos);
              session.player.load(media, { autoplay: true, currentTime: 0 }, (loadErr: any) => {
                if (loadErr) {
                  console.warn('[Cast] seek reload failed:', m.name, loadErr?.message || loadErr);
                  return;
                }
                this.startCastTicker(m, session.player);
              });
            } else if (m.currentTrack) {
              this.playOnCast(m, m.currentTrack, pos).catch(() => {});
            }
          }
        }
        break;
      }
      case 'volume': {
        const partyEnabled = getSetting('party_mode_enabled', 'false') === 'true';
        const partyMax = Number(getSetting('party_mode_max_volume', '75')) || 75;
        const vol = clampEffectiveVolume(Number(payload.volume) ?? 80, zone.maxVolume ?? 100, partyEnabled, partyMax);
        zone.volume = vol;
        this.refreshSignalPath(zone);
        if (zone.type === 'wasapi') await this.mpvPlayers.get(zone.id)?.setVolume(vol);
        else if (zone.type === 'bridge') this.sendBridgeCmd(zone.id, { type: 'volume', volume: vol });
        else if (zone.type === 'cast') this.castSessions.get(zone.id)?.client?.setVolume({ level: vol / 100 }, () => {});
        this.persistZone(zone);
        break;
      }
      case 'exclusive': {
        zone.exclusive = Boolean(payload.exclusive);
        this.persistZone(zone);
        this.refreshSignalPath(zone);
        if (zone.type === 'wasapi' && this.mpvPlayers.has(zone.id)) {
          const mpv = this.mpvPlayers.get(zone.id)!;
          const wasPlaying = zone.isPlaying;
          const pos = zone.positionSec;
          await mpv.updateOptions({ exclusive: zone.exclusive });
          if (wasPlaying && zone.currentTrack) {
            await this.startCurrentTrack(zone, pos);
          }
        }
        break;
      }
      case 'audio_options': {
        if (typeof payload.audioBufferSec === 'number') {
          zone.audioBufferSec = Math.max(0.2, Math.min(2.0, payload.audioBufferSec));
        }
        if (payload.audioFormat === 'auto' || payload.audioFormat === 's32' || payload.audioFormat === 'float') {
          zone.audioFormat = payload.audioFormat;
        }
        if (typeof payload.exclusive === 'boolean') {
          zone.exclusive = payload.exclusive;
        }
        this.persistZone(zone);
        this.refreshSignalPath(zone);
        if (zone.type === 'wasapi' && this.mpvPlayers.has(zone.id)) {
          const mpv = this.mpvPlayers.get(zone.id)!;
          const wasPlaying = zone.isPlaying;
          const pos = zone.positionSec;
          const changed = await mpv.updateOptions({
            exclusive: zone.exclusive,
            audioBufferSec: zone.audioBufferSec,
            audioFormat: zone.audioFormat,
          });
          if (changed && wasPlaying && zone.currentTrack) {
            await this.startCurrentTrack(zone, pos);
          }
        }
        break;
      }
      case 'radio':
        zone.radioEnabled = Boolean(payload.enabled);
        this.persistZone(zone);
        break;
      case 'repeat':
        zone.repeatMode = payload.mode || (zone.repeatMode === 'off' ? 'all' : zone.repeatMode === 'all' ? 'one' : 'off');
        await this.scheduleGaplessNext(zone);
        break;
      case 'enqueue_next':
        return this.enqueueTracks(zone.id, payload.trackIds || [], 'next');
      case 'enqueue_end':
        return this.enqueueTracks(zone.id, payload.trackIds || [], 'end');
      case 'jump':
        if (typeof payload.index === 'number' && payload.index >= 0 && payload.index < zone.queue.length) {
          zone.queueIndex = payload.index;
          await this.startCurrentTrack(zone, 0);
          return zone;
        }
        break;
      case 'clear_queue':
        zone.queue = zone.currentTrack ? [zone.currentTrack] : [];
        zone.queueIndex = zone.currentTrack ? 0 : -1;
        await this.scheduleGaplessNext(zone);
        break;
      case 'remove_queue_item': {
        const idx = Number(payload.index);
        if (Number.isInteger(idx) && idx >= 0 && idx < zone.queue.length && idx !== zone.queueIndex) {
          zone.queue.splice(idx, 1);
          if (idx < zone.queueIndex) zone.queueIndex--;
          await this.scheduleGaplessNext(zone);
        }
        break;
      }
      case 'move_queue_item': {
        const fromIdx = Number(payload.fromIndex);
        const toIdx = Number(payload.toIndex);
        if (
          Number.isInteger(fromIdx) &&
          Number.isInteger(toIdx) &&
          fromIdx >= 0 &&
          toIdx >= 0 &&
          fromIdx < zone.queue.length &&
          toIdx < zone.queue.length &&
          fromIdx !== toIdx
        ) {
          const [item] = zone.queue.splice(fromIdx, 1);
          zone.queue.splice(toIdx, 0, item);
          if (zone.queueIndex === fromIdx) {
            zone.queueIndex = toIdx;
          } else if (fromIdx < zone.queueIndex && toIdx >= zone.queueIndex) {
            zone.queueIndex--;
          } else if (fromIdx > zone.queueIndex && toIdx <= zone.queueIndex) {
            zone.queueIndex++;
          }
          await this.scheduleGaplessNext(zone);
        }
        break;
      }
      case 'web_position':
        zone.positionSec = Number(payload.positionSec) || 0;
        if (payload.durationSec) zone.durationSec = Number(payload.durationSec);
        this.broadcastState(false);
        return zone;
      case 'web_ended':
        if (zone.groupLeaderId && zone.groupLeaderId !== zone.id) return zone;
        await this.handleTrackEnd(zone.id);
        return zone;
    }

    this.broadcastState(true);
    return zone;
  }

  public async updateDsp(zoneId: string, dsp: DspConfig): Promise<ZoneState | null> {
    const zone = this.getZone(zoneId);
    if (!zone) return null;

    zone.dsp = { ...DEFAULT_DSP_CONFIG, ...dsp };
    this.persistZone(zone);
    this.refreshSignalPath(zone);

    if (zone.type === 'wasapi' && this.mpvPlayers.has(zone.id)) {
      const chain = buildLavfiFilterChain(zone.dsp, zone.currentTrack || {});
      await this.mpvPlayers.get(zone.id)?.setAudioFilter(chain.lavfiArg);
    }

    this.broadcastState(true);
    return zone;
  }

  public async playDirectUrl(
    zoneId: string,
    item: {
      title: string;
      artist_name: string;
      album_title?: string;
      cover_path?: string | null;
      duration_sec?: number;
      streamUrl: string;
      codec?: string;
    }
  ): Promise<ZoneState | null> {
    const zone = this.getZone(zoneId);
    if (!zone) return null;

    const syntheticTrack = {
      id: -Date.now(),
      album_id: 0,
      artist_id: 0,
      title: item.title,
      artist_name: item.artist_name,
      album_title: item.album_title || 'YouTube Music',
      cover_path: item.cover_path || null,
      disc_number: 1,
      track_number: 1,
      duration_sec: item.duration_sec || 0,
      file_path: item.streamUrl,
      codec: item.codec || 'OPUS/AAC',
      sample_rate: 48000,
      bit_depth: 16,
      channels: 2,
      bitrate: 160000,
      is_lossless: 0,
      is_hires: 0,
      is_dsd: 0,
      lufs: null,
      peak_db: null,
      waveform_peaks_json: null,
      play_count: 0,
      is_favorite: 0,
      format_summary: 'YT MUSIC',
    };

    zone.queue = [syntheticTrack];
    zone.queueIndex = 0;
    zone.currentTrack = syntheticTrack;
    zone.positionSec = 0;
    zone.durationSec = item.duration_sec || 0;
    zone.isPlaying = true;
    zone.isPaused = false;
    this.liveTelemetry.delete(zone.id);
    this.refreshSignalPath(zone);

    if (zone.type === 'wasapi') {
      await this.stopOtherLocalZones(zone.id);
      const mpv = this.getOrCreateMpv(zone);
      const chain = buildLavfiFilterChain(zone.dsp, syntheticTrack);
      await mpv.playFile(item.streamUrl, chain.lavfiArg, 0);
      await mpv.setVolume(zone.volume).catch(() => {});
    } else if (zone.type === 'bridge') {
      this.sendBridgeCmd(zone.id, { type: 'play', url: item.streamUrl, startSec: 0, volume: zone.volume });
    } else if (zone.type === 'cast' && zone.host) {
      this.playOnCast(zone, syntheticTrack, 0).catch(() => {});
    }

    this.broadcastState(true);
    return zone;
  }

  public async transferZone(fromZoneId: string, toZoneId: string): Promise<{ from: ZoneState; to: ZoneState } | null> {
    const from = this.zones.get(fromZoneId);
    const to = this.zones.get(toZoneId);
    if (!from || !to || from.id === to.id) return null;

    const currentTrack = from.currentTrack;
    const trackIds = from.queue.map((t) => t.id);
    const idx = Math.max(0, from.queueIndex);
    const pos = from.positionSec;
    const wasPlaying = from.isPlaying && !from.isPaused;

    await this.control(from.id, 'stop').catch(() => {});
    if (from.type === 'wasapi') {
      const player = this.mpvPlayers.get(from.id);
      if (player) {
        try {
          player.destroy();
        } catch {
          // ignore pipe close errors
        }
        this.mpvPlayers.delete(from.id);
      }
    }

    from.queue = [];
    from.queueIndex = -1;
    from.currentTrack = null;
    from.isPlaying = false;
    from.isPaused = false;
    from.signalPath = null;

    if (currentTrack && currentTrack.id < 0 && (currentTrack as any).file_path) {
      await this.playDirectUrl(to.id, {
        title: currentTrack.title,
        artist_name: currentTrack.artist_name || '',
        album_title: currentTrack.album_title,
        cover_path: currentTrack.cover_path,
        duration_sec: currentTrack.duration_sec,
        streamUrl: (currentTrack as any).file_path,
        codec: currentTrack.codec,
      });
      if (!wasPlaying) await this.control(to.id, 'pause').catch(() => {});
    } else if (trackIds.length > 0) {
      await this.playTracks(to.id, trackIds, idx, pos);
      if (!wasPlaying) await this.control(to.id, 'pause').catch(() => {});
    }

    this.broadcastState(true);
    return { from, to };
  }

  public getDisplayInfo() {
    const ip = getLanIp();
    const castDevices = Array.from(this.zones.values())
      .filter((z) => z.type === 'cast' && z.host)
      .map((z) => ({ id: z.id, name: z.name, host: z.host, port: z.port || 8009 }));
    return {
      lanIp: ip,
      port: this.serverPort,
      displayUrl: `http://${ip}:${this.serverPort}/display`,
      castDevices,
    };
  }

  public getStreamBaseForZone(zoneId?: string): string {
    const z = zoneId ? this.getZone(zoneId) : undefined;
    if (z && (z.type === 'cast' || z.type === 'bridge')) {
      return `http://${getLanIp(z.host)}:${this.serverPort}`;
    }
    return `http://127.0.0.1:${this.serverPort}`;
  }

  public async castWebDisplay(
    targetZoneId: string,
    displayUrl: string
  ): Promise<{ ok: boolean; method?: string; fallback?: string; displayUrl: string; error?: string }> {
    const zone = this.zones.get(targetZoneId);
    if (!zone || zone.type !== 'cast' || !zone.host) {
      return { ok: false, fallback: 'manual_url', displayUrl, error: 'Cast device not found' };
    }
    try {
      const castMod: any = await import('castv2-client');
      const Client = castMod.Client || castMod.default?.Client;
      const Application = castMod.Application || castMod.default?.Application;
      const JsonController = castMod.JsonController || castMod.default?.JsonController;
      if (!Client || !Application || !JsonController) {
        return { ok: false, fallback: 'manual_url', displayUrl, error: 'castv2-client unavailable' };
      }

      function DashCastJsonController(this: any, c: any, sourceId: string, destinationId: string) {
        JsonController.call(this, c, sourceId, destinationId, 'urn:x-cast:com.madmod.dashcast');
      }
      DashCastJsonController.prototype = Object.create(JsonController.prototype);
      DashCastJsonController.prototype.constructor = DashCastJsonController;
      DashCastJsonController.prototype.loadUrl = function (this: any, url: string) {
        this.send({ url, force: true, reload: true, reload_time: 0 });
      };

      function DashCastController(this: any, c: any, session: any) {
        Application.call(this, c, session);
        this.ctrl = this.createController(DashCastJsonController);
      }
      DashCastController.prototype = Object.create(Application.prototype);
      DashCastController.prototype.constructor = DashCastController;
      (DashCastController as any).APP_ID = '84912283';
      DashCastController.prototype.loadUrl = function (this: any, url: string, cb: (err?: any) => void) {
        try {
          this.ctrl.loadUrl(url);
          cb();
        } catch (err) {
          cb(err);
        }
      };

      const result = await new Promise<{ ok: boolean; method?: string; fallback?: string; displayUrl: string; error?: string }>((resolve) => {
        const client = new Client();
        const timer = setTimeout(() => {
          try { client.close(); } catch {}
          resolve({ ok: false, fallback: 'manual_url', displayUrl, error: 'DashCast timeout (10s)' });
        }, 10000);

        client.on('error', (err: any) => {
          clearTimeout(timer);
          try { client.close(); } catch {}
          resolve({ ok: false, fallback: 'manual_url', displayUrl, error: err?.message || 'Cast error' });
        });

        client.connect({ host: zone.host, port: zone.port || 8009 }, () => {
          client.launch(DashCastController, (err: any, app: any) => {
            if (err) {
              clearTimeout(timer);
              try { client.close(); } catch {}
              return resolve({ ok: false, fallback: 'manual_url', displayUrl, error: err?.message || 'DashCast launch failed' });
            }
            app.loadUrl(displayUrl, () => {
              clearTimeout(timer);
              setTimeout(() => {
                try { client.close(); } catch {}
              }, 1500);
              resolve({ ok: true, method: 'dashcast', displayUrl });
            });
          });
        });
      });

      return result;
    } catch (err: any) {
      return { ok: false, fallback: 'manual_url', displayUrl, error: err?.message || 'DashCast failed' };
    }
  }

  public destroy(): void {
    this.discovery.stop();
    for (const p of this.mpvPlayers.values()) {
      p.destroy();
    }
    this.mpvPlayers.clear();
    for (const id of Array.from(this.castSessions.keys())) {
      this.clearCastSession(id);
    }
  }
}
