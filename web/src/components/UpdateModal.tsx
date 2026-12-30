import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Smartphone,
  ShieldCheck,
  Loader2,
  ArrowUpCircle,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n/useI18n';

export interface UpdateAssetRef {
  name: string;
  url: string;
  size: number;
}

export interface UpdateCheckInfo {
  tagName: string;
  latestVersion: string;
  currentVersion: string;
  updateAvailable: boolean;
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
  platformAsset: UpdateAssetRef | null;
  platform: string;
  checkedAt: string;
  autoCheckEnabled?: boolean;
  error?: string;
}

interface UpdateDownloadStatus {
  state: 'idle' | 'downloading' | 'verifying' | 'ready' | 'error';
  version: string | null;
  fileName: string | null;
  filePath: string | null;
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
  sha256Verified: boolean;
  error: string | null;
}

interface UpdateModalProps {
  open: boolean;
  onClose: () => void;
  updateInfo: UpdateCheckInfo | null;
  onRefresh?: () => void;
}

function openExternalUrl(url: string) {
  const desktop = (window as any).sonoraDesktop;
  if (desktop?.openExternal) {
    desktop.openExternal(url).catch(() => window.open(url, '_blank', 'noreferrer'));
    return;
  }
  window.open(url, '_blank', 'noreferrer');
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({ open, onClose, updateInfo, onRefresh }) => {
  const { t } = useI18n();
  const isElectron = Boolean((window as any).sonoraDesktop?.isElectron);
  const [dlStatus, setDlStatus] = useState<UpdateDownloadStatus>({
    state: 'idle',
    version: null,
    fileName: null,
    filePath: null,
    bytesDownloaded: 0,
    totalBytes: 0,
    percent: 0,
    sha256Verified: false,
    error: null,
  });
  const [installError, setInstallError] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopPolling();
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    apiGet('/api/updates/status')
      .then((s) => {
        if (s && s.state) {
          setDlStatus(s);
          if (s.state === 'downloading' || s.state === 'verifying') {
            startPolling();
          }
        }
      })
      .catch(() => {});
    return () => {
      window.removeEventListener('keydown', onKey);
      stopPolling();
    };
  }, [open]);

  const startPolling = () => {
    stopPolling();
    pollRef.current = window.setInterval(async () => {
      try {
        const s: UpdateDownloadStatus = await apiGet('/api/updates/status');
        setDlStatus(s);
        if (s.state === 'ready' || s.state === 'error' || s.state === 'idle') {
          stopPolling();
        }
      } catch {
        stopPolling();
      }
    }, 500);
  };

  const handleStartDownload = async () => {
    setInstallError(null);
    try {
      const s: UpdateDownloadStatus = await apiPost('/api/updates/download', {});
      setDlStatus(s);
      startPolling();
    } catch (err: any) {
      setInstallError(err?.message || t('updates.error', 'Error al comprobar o descargar la actualización'));
    }
  };

  const handleInstallAndRestart = async () => {
    if (!dlStatus.filePath) return;
    setInstallError(null);
    setInstalling(true);
    try {
      const desktop = (window as any).sonoraDesktop;
      if (desktop?.installUpdate) {
        const res = await desktop.installUpdate(dlStatus.filePath);
        if (res && !res.ok) {
          setInstallError(res.error || 'Could not launch installer');
          setInstalling(false);
        }
      }
    } catch (err: any) {
      setInstallError(err?.message || 'Could not launch installer');
      setInstalling(false);
    }
  };

  if (!open || !updateInfo) return null;

  const isBusy = dlStatus.state === 'downloading' || dlStatus.state === 'verifying';
  const notesPreview = (updateInfo.notes || '').trim().slice(0, 1200);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-panel border border-border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <ArrowUpCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-semibold text-base truncate">
                {updateInfo.updateAvailable
                  ? `${t('updates.availableBanner', 'Nueva versión disponible')}: v${updateInfo.latestVersion}`
                  : t('updates.title', 'Actualizaciones')}
              </h2>
              <div className="text-xs text-secondary flex items-center gap-2">
                <span>
                  {t('updates.currentVersion', 'Versión actual')}:{' '}
                  <code className="font-mono text-primary">v{updateInfo.currentVersion}</code>
                </span>
                <span>→</span>
                <span>
                  {t('updates.latestVersion', 'Última versión')}:{' '}
                  <code className="font-mono text-accent">v{updateInfo.latestVersion}</code>
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-secondary hover:text-primary hover:bg-card transition"
            aria-label={t('common.close', 'Cerrar')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {updateInfo.error && (
            <div className="flex items-center gap-2 text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{updateInfo.error}</span>
            </div>
          )}

          {!updateInfo.updateAvailable && !updateInfo.error && (
            <div className="flex items-center justify-between gap-3 text-xs text-highq bg-highq/10 border border-highq/30 rounded-xl px-3 py-2.5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{t('updates.upToDate', 'Tenés la última versión instalada.')}</span>
              </div>
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-panel border border-border text-primary hover:border-accent"
                >
                  <RefreshCw className="w-3 h-3" /> {t('updates.checkNow', 'Buscar ahora')}
                </button>
              )}
            </div>
          )}

          {/* Desktop Clean In-App Update */}
          {updateInfo.platformAsset && (
            <div className="rounded-xl bg-card border border-border/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold">
                  {isElectron
                    ? t('updates.title', 'Actualizaciones')
                    : t('updates.downloadDesktop', 'Descargar instalador')}
                </div>
                <span className="text-[11px] font-mono text-secondary truncate">
                  {updateInfo.platformAsset.name}
                  {updateInfo.platformAsset.size > 0 ? ` · ${formatMb(updateInfo.platformAsset.size)}` : ''}
                </span>
              </div>

              {isBusy && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-secondary">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin text-accent" />
                      {dlStatus.state === 'verifying'
                        ? t('updates.verifying', 'Verificando firma SHA-256...')
                        : t('updates.downloading', 'Descargando instalador...')}
                    </span>
                    <span className="font-mono">
                      {dlStatus.percent}% ({formatMb(dlStatus.bytesDownloaded)}
                      {dlStatus.totalBytes > 0 ? ` / ${formatMb(dlStatus.totalBytes)}` : ''})
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-panel overflow-hidden border border-border/50">
                    <div
                      className="h-full bg-accent transition-all duration-300"
                      style={{ width: `${Math.max(3, dlStatus.percent)}%` }}
                    />
                  </div>
                </div>
              )}

              {dlStatus.state === 'ready' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-highq bg-highq/10 border border-highq/30 rounded-lg px-3 py-2">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    {t('updates.readyToInstall', 'Instalador listo para ejecutar')}
                    {dlStatus.sha256Verified ? ` · ${t('updates.shaVerified', 'SHA-256 verificado')}` : ''}
                  </span>
                </div>
              )}

              {(dlStatus.error || installError) && (
                <div className="flex items-center gap-2 text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{installError || dlStatus.error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {isElectron ? (
                  dlStatus.state === 'ready' ? (
                    <button
                      type="button"
                      disabled={installing}
                      onClick={handleInstallAndRestart}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-semibold"
                    >
                      {installing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      {t('updates.installAndRestart', 'Instalar y reiniciar')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleStartDownload}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-semibold"
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      {isBusy ? t('updates.downloading', 'Descargando instalador...') : t('updates.updateNow', 'Actualizar')}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => openExternalUrl(updateInfo.platformAsset!.url)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" /> {t('updates.downloadDesktop', 'Descargar instalador')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openExternalUrl(updateInfo.releaseUrl)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-panel hover:bg-elevated border border-border text-xs font-medium"
                >
                  {t('updates.viewOnGithub', 'Ver en GitHub')} <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {!isElectron && (
                <div className="text-[11px] text-secondary pt-1">
                  {t('updates.dockerHint', 'En Docker/NAS actualizá con:')}{' '}
                  <code className="font-mono text-primary bg-panel px-1.5 py-0.5 rounded border border-border/50">
                    docker compose pull &amp;&amp; docker compose up -d
                  </code>
                </div>
              )}
            </div>
          )}

          {/* Matching Android Companion APK */}
          {updateInfo.apkUrl && (
            <div className="rounded-xl bg-card border border-border/60 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Smartphone className="w-4 h-4 text-accent" />
                  Android Companion APK (v{updateInfo.latestVersion})
                </div>
                <p className="text-[11px] text-secondary">
                  {t('updates.apkMatchingHint', 'Descargá la APK correspondiente a esta misma versión para mantener Android Companion sincronizado.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openExternalUrl(updateInfo.apkUrl!)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-panel hover:bg-elevated border border-accent/40 text-accent text-xs font-semibold shrink-0"
              >
                <Download className="w-3.5 h-3.5" /> {t('updates.downloadApk', 'Descargar APK Android')}
              </button>
            </div>
          )}

          {/* Release Notes */}
          {notesPreview && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-secondary">
                {t('updates.releaseNotes', 'Novedades')}
              </div>
              <pre className="text-[11px] leading-relaxed text-secondary bg-card border border-border/50 rounded-xl p-3 max-h-48 overflow-y-auto whitespace-pre-wrap font-sans">
                {notesPreview}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
