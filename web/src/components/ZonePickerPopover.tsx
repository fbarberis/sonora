import React, { useEffect, useMemo, useState } from 'react';
import { MonitorSpeaker, Cast, Globe, ArrowRightLeft, Volume2, X, ShieldCheck, RefreshCw, Layers, Link2, Unlink, Sliders } from 'lucide-react';
import { ZoneState } from '../types';
import { apiPost } from '../api';
import { useI18n } from '../i18n/useI18n';

const VIRTUAL_REGEX = /steam streaming|vb-audio|voicemeeter|virtual|boom audio/i;

function classifyZone(z: ZoneState): 'local' | 'network' | 'virtual' {
  if (z.type === 'cast' || z.type === 'dlna' || z.type === 'bridge') return 'network';
  if (z.type === 'web') return 'virtual';
  if (VIRTUAL_REGEX.test(z.name)) return 'virtual';
  return 'local';
}

export const ZonePickerPopover: React.FC<{
  zones: ZoneState[];
  activeZoneId: string;
  nativeDac?: {
    available: boolean;
    dacStatus: any;
    onToggleBitPerfect: (enabled: boolean) => void;
    onRequestUsb: () => void;
  };
  onSelect: (id: string) => void;
  onToggleExclusive: (zoneId: string, exclusive: boolean) => void;
  onAudioOptions: (zoneId: string, opts: { audioBufferSec?: number; audioFormat?: 'auto' | 's32' | 'float' }) => void;
  onVolume: (zoneId: string, vol: number) => void;
  onTransferred: (zones: ZoneState[]) => void;
  onClose: () => void;
}> = ({ zones, activeZoneId, nativeDac, onSelect, onToggleExclusive, onAudioOptions, onVolume, onTransferred, onClose }) => {
  const { t } = useI18n();
  const [refreshing, setRefreshing] = useState(false);

  const grouped = useMemo(() => {
    const thisDevice: ZoneState[] = [];
    const local: ZoneState[] = [];
    const network: ZoneState[] = [];
    const virtual: ZoneState[] = [];
    const isAndroidCtx = Boolean(nativeDac?.available || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || ''));
    for (const z of zones) {
      if (isAndroidCtx && z.type === 'web') {
        thisDevice.push(z);
        continue;
      }
      const cat = classifyZone(z);
      if (cat === 'local') local.push(z);
      else if (cat === 'network') network.push(z);
      else virtual.push(z);
    }
    const groups = [];
    if (thisDevice.length > 0) {
      groups.push({
        key: 'this-device',
        title: nativeDac?.available ? t('zones.thisDeviceAndroid', 'Este dispositivo (Android)') : t('zones.thisDeviceBrowser', 'Este dispositivo / Navegador'),
        icon: <Globe className="w-3.5 h-3.5 text-accent" />,
        items: thisDevice,
      });
    }
    groups.push(
      { key: 'local', title: t('zones.localDevices', 'Dispositivos Locales (PC / DAC)'), icon: <MonitorSpeaker className="w-3.5 h-3.5" />, items: local },
      { key: 'network', title: t('zones.networkDevices', 'Streaming y Red (Sonora Bridge / Cast / DLNA)'), icon: <Cast className="w-3.5 h-3.5" />, items: network },
      { key: 'virtual', title: t('zones.virtualDevices', 'Virtuales y Navegador'), icon: <Layers className="w-3.5 h-3.5" />, items: virtual }
    );
    return groups.filter((g) => g.items.length > 0);
  }, [zones, nativeDac?.available]);

  const iconFor = (z: ZoneState) => {
    if (z.type === 'cast' || z.type === 'dlna' || z.type === 'bridge') return <Cast className="w-4 h-4" />;
    if (z.type === 'web') return <Globe className="w-4 h-4" />;
    if (VIRTUAL_REGEX.test(z.name)) return <Layers className="w-4 h-4" />;
    return <MonitorSpeaker className="w-4 h-4" />;
  };

  const handleTransfer = async (toId: string) => {
    if (toId === activeZoneId) return;
    await apiPost('/api/zones/transfer', { fromZoneId: activeZoneId, toZoneId: toId });
    onSelect(toId);
    onTransferred(zones);
  };

  const activeZone = zones.find((z) => z.id === activeZoneId);
  const activeGroupMembers = useMemo(() => {
    if (!activeZone?.groupId) return [];
    return zones.filter((z) => z.groupId === activeZone.groupId);
  }, [zones, activeZone?.groupId]);

  const handleGroupToggle = async (targetZone: ZoneState) => {
    if (!activeZone || targetZone.id === activeZone.id) return;
    if (activeZone.groupId && targetZone.groupId === activeZone.groupId) {
      const updated = await apiPost<ZoneState[]>(`/api/zones/${targetZone.id}/ungroup`, {});
      if (Array.isArray(updated)) onTransferred(updated);
      return;
    }
    const leaderId = activeZone.groupLeaderId || activeZone.id;
    const currentMembers = activeZone.groupMemberIds?.length ? activeZone.groupMemberIds : [activeZone.id];
    const memberIds = Array.from(new Set([...currentMembers, targetZone.id]));
    const updated = await apiPost<ZoneState[]>('/api/zones/group', { leaderId, memberIds });
    if (Array.isArray(updated)) onTransferred(updated);
  };

  const handleUngroupAll = async () => {
    if (!activeZone?.groupId) return;
    const updated = await apiPost<ZoneState[]>(`/api/zones/${activeZone.groupLeaderId || activeZone.id}/ungroup`, {});
    if (Array.isArray(updated)) onTransferred(updated);
  };

  const handleSyncDelay = async (zoneId: string, delayMs: number) => {
    const updated = await apiPost<ZoneState>(`/api/zones/${zoneId}/sync-delay`, { delayMs });
    if (updated?.id) {
      onTransferred(zones.map((z) => (z.id === updated.id ? updated : z)));
    }
  };

  const handleSelectZone = async (targetId: string) => {
    if (targetId === activeZoneId) return;
    if (activeZone?.isPlaying) {
      await handleTransfer(targetId);
    } else {
      onSelect(targetId);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const updated = await apiPost<ZoneState[]>('/api/zones/refresh', {});
      if (Array.isArray(updated)) onTransferred(updated);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/60 md:bg-black/20 flex items-end md:block"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('zones.title', 'Zonas de Audio')}
        className="w-full md:w-[400px] md:absolute md:bottom-20 md:right-4 bg-panel border border-border rounded-t-2xl md:rounded-xl shadow-2xl p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[82dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-border/60 shrink-0">
          <div className="min-w-0">
            <div className="text-base md:text-sm font-semibold">{t('zones.title', 'Zonas de Audio')}</div>
            <div className="text-[11px] text-secondary">{zones.length} {t('zones.devicesAvailable', 'dispositivos disponibles')}</div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={handleRefresh}
              title={t('zones.refreshDevices', 'Refrescar dispositivos de audio')}
              aria-label={t('zones.refreshDevices', 'Refrescar dispositivos de audio')}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-secondary hover:text-primary hover:bg-card transition"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              aria-label={t('common.close', 'Cerrar')}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-secondary hover:text-primary hover:bg-card"
            >
              <X className="w-5 h-5 md:w-4 md:h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-4 overflow-y-auto pr-1 flex-1">
        {activeGroupMembers.length > 1 && (
          <div className="rounded-xl border border-accent/50 bg-accent/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Link2 className="w-3.5 h-3.5 text-accent" />
                {t('zones.multiRoomGroup', 'Grupo Multi-Room')} ({activeGroupMembers.length} {t('zones.zonesCount', 'zonas')})
              </div>
              <button
                onClick={handleUngroupAll}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-panel border border-border hover:border-accent text-[11px] font-medium text-secondary hover:text-primary transition"
              >
                <Unlink className="w-3 h-3" /> {t('zones.ungroupAll', 'Desagrupar todo')}
              </button>
            </div>
            <div className="space-y-2">
              {activeGroupMembers.map((m) => (
                <div key={m.id} className="rounded-lg bg-panel/80 border border-border/50 px-2.5 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium truncate">
                      {m.name} {m.id === m.groupLeaderId ? <span className="text-accent">({t('zones.leader', 'Líder')})</span> : null}
                    </span>
                    {m.id !== m.groupLeaderId && (
                      <button
                        onClick={() => handleGroupToggle(m)}
                        title={t('zones.removeFromGroup', 'Quitar del grupo')}
                        className="text-secondary hover:text-primary p-1 rounded hover:bg-card"
                      >
                        <Unlink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-3 h-3 text-secondary shrink-0" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={m.volume}
                      onChange={(e) => onVolume(m.id, Number(e.target.value))}
                      className="flex-1 accent-accent"
                    />
                    <span className="text-[10px] font-mono text-secondary w-7 text-right">{m.volume}%</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Sliders className="w-3 h-3 text-secondary shrink-0" />
                    <span className="text-[10px] text-secondary shrink-0">{t('zones.syncDelay', 'Sincronía')}</span>
                    <input
                      type="range"
                      min={-500}
                      max={500}
                      step={10}
                      value={m.syncDelayMs ?? 0}
                      onChange={(e) => handleSyncDelay(m.id, Number(e.target.value))}
                      className="flex-1 accent-accent"
                    />
                    <span className="text-[10px] font-mono text-secondary w-11 text-right">
                      {(m.syncDelayMs ?? 0) > 0 ? `+${m.syncDelayMs}` : m.syncDelayMs ?? 0} ms
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {grouped.map((group) => (
          <div key={group.key} className="space-y-1.5">
            <div className="flex items-center justify-between px-1 text-[10px] uppercase tracking-wider font-semibold text-secondary">
              <span className="flex items-center gap-1.5">
                {group.icon} {group.title}
              </span>
              <span className="font-mono opacity-70">{group.items.length}</span>
            </div>

            {group.items.map((z) => {
              const isActive = z.id === activeZoneId;
              return (
                <div
                  key={z.id}
                  className={`rounded-xl border transition ${
                    isActive ? 'p-3 bg-card border-accent/70' : 'px-3 py-2 bg-canvas/60 border-border/40 hover:bg-card/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-h-[44px]">
                    <button
                      onClick={() => handleSelectZone(z.id)}
                      className="flex items-center gap-3 text-left min-w-0 flex-1 py-1"
                    >
                      <span className={isActive ? 'text-accent' : 'text-secondary'}>{iconFor(z)}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {z.type === 'web' && nativeDac?.available
                            ? nativeDac.dacStatus?.dacName ||
                              nativeDac.dacStatus?.usbProduct ||
                              'Este dispositivo (Android)'
                            : z.name}
                        </div>
                        <div className="text-[10px] text-secondary uppercase tracking-wide">
                          {z.type === 'web' && nativeDac?.available
                            ? nativeDac.dacStatus?.bitPerfectActive
                              ? `USB DAC · Bit-Perfect${nativeDac.dacStatus.negotiatedRate ? ` ${(nativeDac.dacStatus.negotiatedRate / 1000).toFixed(1)} kHz` : ''}`
                              : nativeDac.dacStatus?.isUsbConnected
                              ? 'USB DAC conectado'
                              : 'Audio nativo Android'
                            : z.type}{' '}
                          {z.isPlaying ? `· ${t('zones.playing', 'Reproduciendo')}` : ''}
                        </div>
                      </div>
                    </button>
                    {!isActive && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleGroupToggle(z)}
                          title={
                            activeZone?.groupId && z.groupId === activeZone.groupId
                              ? 'Quitar del grupo'
                              : 'Agrupar con zona activa (Multi-Room)'
                          }
                          className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl border transition ${
                            activeZone?.groupId && z.groupId === activeZone.groupId
                              ? 'bg-accent/15 border-accent text-accent'
                              : 'bg-panel border-border hover:border-accent text-secondary hover:text-primary'
                          }`}
                        >
                          {activeZone?.groupId && z.groupId === activeZone.groupId ? (
                            <Unlink className="w-3.5 h-3.5" />
                          ) : (
                            <Link2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => handleTransfer(z.id)}
                          title={t('zones.transferHere', 'Transferir reproducción aquí')}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl bg-panel border border-border hover:border-accent text-secondary hover:text-primary shrink-0"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isActive && (
                    <>
                      <div className="mt-2.5 flex items-center gap-2">
                        <Volume2 className="w-3.5 h-3.5 text-secondary shrink-0" />
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={z.volume}
                          onChange={(e) => onVolume(z.id, Number(e.target.value))}
                          className="flex-1 accent-accent"
                        />
                        <span className="text-[10px] font-mono text-secondary w-7 text-right">{z.volume}%</span>
                      </div>

                      {z.type === 'web' && nativeDac?.available && (
                        <div className="mt-2.5 space-y-2.5">
                          <label className="flex items-center gap-2.5 text-xs text-secondary cursor-pointer select-none min-h-[36px]">
                            <input
                              type="checkbox"
                              checked={Boolean(nativeDac.dacStatus?.bitPerfectEnabled ?? true)}
                              onChange={(e) => nativeDac.onToggleBitPerfect(e.target.checked)}
                              className="accent-accent w-4 h-4"
                            />
                            <ShieldCheck className="w-4 h-4 text-lossless shrink-0" />
                            <span>{t('zones.bitPerfectUsb', 'Modo Bit-Perfect (USB DAC)')}</span>
                          </label>
                          {nativeDac.dacStatus?.isUsbConnected && !nativeDac.dacStatus?.hasUsbPermission && (
                            <button
                              onClick={nativeDac.onRequestUsb}
                              className="w-full px-3 py-2.5 min-h-[42px] rounded-xl bg-accent/15 hover:bg-accent/25 text-accent text-xs font-semibold"
                            >
                              {t('zones.authorizeUsb', 'Autorizar DAC USB')}
                            </button>
                          )}
                        </div>
                      )}

                      {z.type === 'wasapi' && (
                        <div className="mt-2.5 space-y-2.5">
                          <label className="flex items-center gap-2.5 text-xs text-secondary cursor-pointer select-none min-h-[36px]">
                            <input
                              type="checkbox"
                              checked={z.exclusive}
                              onChange={(e) => onToggleExclusive(z.id, e.target.checked)}
                              className="accent-accent w-4 h-4"
                            />
                            <ShieldCheck className="w-4 h-4 text-lossless shrink-0" />
                            <span>{t('zones.wasapiExclusive', 'WASAPI Exclusivo (Bit-Perfect)')}</span>
                          </label>
                          <div className="flex items-center gap-2 text-xs">
                            <select
                              value={z.audioBufferSec ?? 0.5}
                              onChange={(e) => onAudioOptions(z.id, { audioBufferSec: Number(e.target.value) })}
                              className="flex-1 bg-panel border border-border rounded-lg px-2 py-2 text-primary"
                              title={t('zones.bufferTooltip', 'Tamaño de buffer de audio')}
                            >
                              <option value={0.2}>Buffer 0.2s</option>
                              <option value={0.5}>Buffer 0.5s (Recommended)</option>
                              <option value={1.0}>Buffer 1.0s</option>
                              <option value={1.5}>Buffer 1.5s</option>
                            </select>
                            <select
                              value={z.audioFormat ?? 'auto'}
                              onChange={(e) => onAudioOptions(z.id, { audioFormat: e.target.value as any })}
                              className="flex-1 bg-panel border border-border rounded-lg px-2 py-2 text-primary"
                              title="Formato de salida PCM hacia el DAC"
                            >
                              <option value="auto">Auto (Bit-Perfect)</option>
                              <option value="s32">32-bit (s32)</option>
                              <option value="float">Float (f32)</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        </div>
      </div>
    </div>
  );
};
