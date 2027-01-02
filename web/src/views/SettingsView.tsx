import React, { useEffect, useState } from 'react';
import { RefreshCw, FolderPlus, Trash2, Sun, Moon, Wifi, Activity, Sparkles, Tag, ExternalLink, Compass, FolderOpen, Globe2, Loader2, Heart, ArrowUpCircle, Download, Smartphone, CheckCircle2, Cpu } from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { useI18n } from '../i18n/useI18n';
import { DonateModal } from '../components/DonateModal';
import { UpdateModal, UpdateCheckInfo } from '../components/UpdateModal';
import { showToast } from '../components/ToastHost';
import { requestConfirm, requestPrompt } from '../components/PromptModal';
import { formatDateTime } from '../utils/formatDate';

export const SettingsView: React.FC = () => {
  const { theme, setTheme, lowPowerMode, setLowPowerMode, scanStatus, analysisStatus, enrichmentStatus, setOnboardingOpen } = useSonoraStore();
  const { lang, t, languages, selectLanguage, translateLanguage, deleteLanguage, loadLanguages } = useI18n();
  const [stats, setStats] = useState<any>(null);
  const [hardwareInfo, setHardwareInfo] = useState<any>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [urls, setUrls] = useState<Array<{ label: string; url: string }>>([]);
  const [newFolder, setNewFolder] = useState('');
  const [downloadDir, setDownloadDir] = useState('D:\\SonoraDownloads');
  const [downloadDirSaved, setDownloadDirSaved] = useState(false);
  const [maStatus, setMaStatus] = useState<any>(null);
  const [maUrl, setMaUrl] = useState('http://192.168.68.137:8095');
  const [maToken, setMaToken] = useState('');
  const [aiProviders, setAiProviders] = useState<any[]>([]);
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiTestResult, setAiTestResult] = useState<any>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [translatingLang, setTranslatingLang] = useState<string | null>(null);
  const [langError, setLangError] = useState<string | null>(null);
  const [customLangCode, setCustomLangCode] = useState('');
  const [customLangLabel, setCustomLangLabel] = useState('');
  const [busyMetaAction, setBusyMetaAction] = useState<string | null>(null);
  const [busyMetaLabel, setBusyMetaLabel] = useState<string>('');
  const [metaActionNotice, setMetaActionNotice] = useState<{ text: string; tone: 'success' | 'info' | 'error' } | null>(null);

  const runMetaAction = async (
    id: string,
    runningLabel: string,
    fn: () => Promise<{ text: string; tone: 'success' | 'info' | 'error' }>
  ) => {
    if (busyMetaAction) return;
    setBusyMetaAction(id);
    setBusyMetaLabel(runningLabel);
    setMetaActionNotice(null);
    try {
      const res = await fn();
      setMetaActionNotice(res);
      showToast(res.text, res.tone);
      load();
    } catch (err: any) {
      const msg = err?.message || 'Ocurrió un error al ejecutar la acción';
      setMetaActionNotice({ text: msg, tone: 'error' });
      showToast(msg, 'error');
    } finally {
      setBusyMetaAction(null);
      setBusyMetaLabel('');
    }
  };
  const [donateOpen, setDonateOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckInfo | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  const checkUpdates = async (force = true) => {
    setCheckingUpdates(true);
    try {
      const info: UpdateCheckInfo = await apiGet(`/api/updates/check${force ? '?force=1' : ''}`);
      setUpdateInfo(info);
    } catch (err: any) {
      showToast(err?.message || t('updates.error', 'Error al comprobar o descargar la actualización'), 'error');
    } finally {
      setCheckingUpdates(false);
    }
  };

  const load = () => {
    loadLanguages();
    apiGet('/api/library/stats').then(setStats).catch(() => {});
    apiGet('/api/system/hardware').then(setHardwareInfo).catch(() => {});
    apiGet('/api/ai/providers').then((d) => setAiProviders(d.providers || [])).catch(() => {});
    apiGet('/api/settings')
      .then((d) => {
        setSettings(d.settings || {});
        if (d.settings?.download_dir) setDownloadDir(d.settings.download_dir);
        setUrls(d.networkUrls || []);
      })
      .catch(() => {});
    apiGet('/api/ma/status')
      .then((st) => {
        setMaStatus(st);
        if (st?.url) setMaUrl(st.url);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
    apiGet('/api/updates/check')
      .then((info: UpdateCheckInfo) => setUpdateInfo(info))
      .catch(() => {});
  }, []);

  const addFolder = async () => {
    const trimmed = newFolder.trim();
    if (!trimmed) return;
    try {
      await apiPost('/api/library/folders', { path: trimmed });
      setNewFolder('');
      load();
    } catch {
      showToast(t('settings.folderInvalid', 'La carpeta no existe o no es accesible.'), 'error');
    }
  };

  const removeFolder = async (id: number, folderPath?: string) => {
    const ok = await requestConfirm({
      title: t('settings.removeFolderTitle', 'Quitar carpeta vigilada'),
      message: `${t('settings.removeFolderConfirm', 'Se dejará de vigilar esta carpeta en Sonora:')} ${folderPath || ''}`.trim(),
      confirmLabel: t('common.delete', 'Eliminar'),
      danger: true,
    });
    if (!ok) return;
    await apiDelete(`/api/library/folders/${id}`);
    load();
  };

  const saveSettings = async (patch: Record<string, string>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await apiPost('/api/settings', patch);
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8 max-w-4xl mx-auto min-w-0 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">{t('settings.title', 'Settings')}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDonateOpen(true)}
            className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            <Heart className="w-3.5 h-3.5 text-accent" /> {t('settings.supportSonora', 'Apoyar a Sonora')}
          </button>
          <button
            onClick={() => setOnboardingOpen(true)}
            className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            <Compass className="w-3.5 h-3.5 text-accent" /> {t('settings.quickWizard', 'Asistente de inicio rápido')}
          </button>
        </div>
      </div>

      <nav
        aria-label="Settings sections"
        className="sticky top-0 z-10 -mx-4 sm:-mx-6 md:-mx-8 px-4 sm:px-6 md:px-8 py-2.5 bg-canvas/90 backdrop-blur border-b border-border/50 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
      >
        {([
          ['sec-updates', t('updates.title', 'Actualizaciones')],
          ['sec-language', t('settings.languageTitle', 'Idioma')],
          ['sec-appearance', t('settings.themeSection', 'Apariencia')],
          ['sec-library', t('settings.watchedFolders', 'Biblioteca')],
          ['sec-metadata', t('settings.idxMetadata', 'Metadata')],
          ['sec-hardware', t('settings.idxHardware', 'Hardware')],
          ['sec-homelab', t('settings.idxHomelab', 'Homelab / MA')],
          ['sec-ai', t('settings.idxAi', 'AI')],
          ['sec-backup', t('settings.idxBackup', 'Backup')],
          ['sec-scrobble', t('settings.idxScrobble', 'Scrobbling')],
          ['sec-party', t('settings.idxParty', 'Party Mode')],
          ['sec-network', t('settings.idxNetwork', 'Red')],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="shrink-0 px-3 py-1.5 rounded-full bg-panel hover:bg-card border border-border/60 text-[11px] font-medium text-secondary hover:text-primary transition whitespace-nowrap"
          >
            {label}
          </button>
        ))}
      </nav>

      {/* Updates */}
      <section id="sec-updates" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ArrowUpCircle className="w-4 h-4 text-accent" />
              {t('updates.title', 'Actualizaciones')}
            </div>
            <p className="text-xs text-secondary max-w-2xl leading-relaxed">
              {t(
                'updates.desc',
                'Comprobá nuevas versiones desde GitHub Releases, instalá de forma limpia en Desktop y descargá la APK correspondiente para Android.'
              )}
            </p>
          </div>
          {updateInfo && (
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-panel border border-border font-mono shrink-0">
              {t('updates.currentVersion', 'Versión actual')}: v{updateInfo.currentVersion}
            </span>
          )}
        </div>

        <label className="flex items-start gap-3 cursor-pointer select-none bg-panel/60 border border-border/50 rounded-xl p-3.5">
          <input
            type="checkbox"
            checked={settings.check_updates !== 'false'}
            onChange={(e) => saveSettings({ check_updates: e.target.checked ? 'true' : 'false' })}
            className="mt-0.5 accent-accent w-4 h-4 shrink-0"
          />
          <div className="space-y-0.5">
            <div className="text-xs font-semibold">
              {t('updates.autoCheckLabel', 'Buscar actualizaciones automáticamente')}
            </div>
            <div className="text-[11px] text-secondary">
              {t(
                'updates.autoCheckDesc',
                'Activado por defecto. Solo consulta GitHub Releases de forma ligera (sin telemetría) y muestra un aviso si hay una versión nueva.'
              )}
            </div>
          </div>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checkingUpdates}
              onClick={() => checkUpdates(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-panel hover:bg-elevated border border-border text-xs font-semibold disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
              {checkingUpdates ? t('updates.checking', 'Buscando...') : t('updates.checkNow', 'Buscar ahora')}
            </button>

            {updateInfo?.updateAvailable && (
              <button
                type="button"
                onClick={() => setUpdateModalOpen(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                {t('updates.updateNow', 'Actualizar')} (v{updateInfo.latestVersion})
              </button>
            )}

            {updateInfo?.apkUrl && (
              <a
                href={updateInfo.apkUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-panel hover:bg-elevated border border-accent/40 text-accent text-xs font-semibold"
              >
                <Smartphone className="w-3.5 h-3.5" />
                {t('updates.downloadApk', 'Descargar APK Android')} (v{updateInfo.latestVersion})
              </a>
            )}
          </div>

          {updateInfo && !updateInfo.error && (
            <span className={`text-xs flex items-center gap-1.5 ${updateInfo.updateAvailable ? 'text-accent font-semibold' : 'text-highq'}`}>
              {updateInfo.updateAvailable ? (
                <>
                  <ArrowUpCircle className="w-3.5 h-3.5" />
                  {t('updates.availableBanner', 'Nueva versión disponible')}: v{updateInfo.latestVersion}
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t('updates.upToDate', 'Tenés la última versión instalada.')}
                </>
              )}
            </span>
          )}
        </div>
      </section>

      {/* Language / i18n (Native es/en + One-Time LLM Translation Cache) */}
      <section id="sec-language" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Globe2 className="w-4 h-4 text-accent" />
              {t('settings.languageTitle', 'Idioma / Language')}
            </div>
            <p className="text-xs text-secondary max-w-2xl leading-relaxed">
              {t(
                'settings.languageDesc',
                'Español e Inglés son nativos (0 ms, $0). Cualquier otro idioma se traduce una sola vez con tu proveedor LLM configurado y queda cacheado permanentemente en el Core para Desktop, Web y Android Companion.'
              )}
            </p>
          </div>
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-accent/15 text-accent font-semibold shrink-0">
            {t('settings.languageActive', 'Idioma activo')}: {lang.toUpperCase()}
          </span>
        </div>

        {langError && (
          <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {langError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {languages.map((item) => {
            const isActive = item.code === lang;
            const isBusy = translatingLang === item.code;
            return (
              <div
                key={item.code}
                className={`rounded-xl border p-3 flex flex-col gap-2 transition ${
                  isActive
                    ? 'bg-accent/10 border-accent/60'
                    : 'bg-panel/70 border-border/50 hover:border-border'
                }`}
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{item.label}</div>
                    <div className="text-[10px] text-secondary font-mono uppercase truncate">
                      {item.code}
                      {item.kind === 'native'
                        ? ` · ${t('settings.languageNativeBadge', 'Nativo')}`
                        : item.kind === 'cached'
                        ? ` · ${t('settings.languageCachedBadge', 'Caché IA · $0')}`
                        : ''}
                    </div>
                  </div>
                  {isActive && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-accent text-white shrink-0">
                      {t('common.active', 'Activo')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 mt-auto">
                  {item.kind === 'available' ? (
                    <button
                      disabled={isBusy || Boolean(translatingLang)}
                      onClick={async () => {
                        setLangError(null);
                        setTranslatingLang(item.code);
                        try {
                          await translateLanguage(item.code, item.label, false);
                        } catch (err: any) {
                          setLangError(err?.message || 'Error al traducir');
                        } finally {
                          setTranslatingLang(null);
                        }
                      }}
                      className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      {isBusy ? t('common.translating', 'Traduciendo...') : t('common.translateOnce', 'Traducir con IA (1 sola vez)')}
                    </button>
                  ) : (
                    <>
                      {!isActive && (
                        <button
                          onClick={async () => {
                            setLangError(null);
                            try {
                              await selectLanguage(item.code);
                            } catch (err: any) {
                              setLangError(err?.message || 'Error al cambiar idioma');
                            }
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-card hover:bg-elevated border border-border text-[11px] font-medium"
                        >
                          {t('common.use', 'Usar')}
                        </button>
                      )}
                      {item.kind === 'cached' && (
                        <>
                          <button
                            disabled={isBusy || Boolean(translatingLang)}
                            onClick={async () => {
                              setLangError(null);
                              setTranslatingLang(item.code);
                              try {
                                await translateLanguage(item.code, item.label, true);
                              } catch (err: any) {
                                setLangError(err?.message || 'Error al re-traducir');
                              } finally {
                                setTranslatingLang(null);
                              }
                            }}
                            className="px-2 py-1.5 rounded-lg bg-card hover:bg-elevated border border-border text-[11px] text-secondary hover:text-primary"
                            title={t('settings.languageRetranslate', 'Re-traducir')}
                          >
                            {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                          </button>
                          <button
                            onClick={async () => {
                              setLangError(null);
                              try {
                                await deleteLanguage(item.code);
                              } catch (err: any) {
                                setLangError(err?.message || 'Error al eliminar');
                              }
                            }}
                            className="px-2 py-1.5 rounded-lg bg-card hover:bg-red-500/15 border border-border text-[11px] text-secondary hover:text-red-400"
                            title={t('settings.languageDelete', 'Eliminar')}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Custom language one-time translation */}
        <p id="custom-lang-help" className="text-[11px] text-secondary">
          {t('settings.languageCustomHelp', 'Ingresá código ISO (ej. ca, it, pt) y nombre del idioma para traducir la interfaz una sola vez.')}
        </p>
        <div className="pt-2 border-t border-border/40 flex flex-col sm:flex-row gap-2">
          <input
            value={customLangCode}
            onChange={(e) => setCustomLangCode(e.target.value)}
            aria-label={t('settings.languageCustomCodePlaceholder', 'Código (ej. ca)')}
            aria-describedby="custom-lang-help"
            placeholder={t('settings.languageCustomCodePlaceholder', 'Código (ej. ca)')}
            className="sm:w-36 bg-panel border border-border rounded-lg px-3 py-2 text-xs font-mono"
          />
          <input
            value={customLangLabel}
            onChange={(e) => setCustomLangLabel(e.target.value)}
            placeholder={t('settings.languageCustomPlaceholder', 'Nombre (ej. Català)')}
            className="flex-1 bg-panel border border-border rounded-lg px-3 py-2 text-xs"
          />
          <button
            disabled={!customLangCode.trim() || !customLangLabel.trim() || Boolean(translatingLang)}
            onClick={async () => {
              const code = customLangCode.trim().toLowerCase();
              const label = customLangLabel.trim();
              setLangError(null);
              setTranslatingLang(code);
              try {
                await translateLanguage(code, label, false);
                setCustomLangCode('');
                setCustomLangLabel('');
              } catch (err: any) {
                setLangError(err?.message || 'Error al traducir idioma personalizado');
              } finally {
                setTranslatingLang(null);
              }
            }}
            className="px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            {translatingLang && translatingLang === customLangCode.trim().toLowerCase() ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {t('settings.languageTranslateBtn', 'Traducir y activar')}
          </button>
        </div>

        <div className="text-[11px] text-secondary">
          {settings.ai_provider === 'off'
            ? t('settings.languageNeedsLlm', 'Activá un proveedor LLM en la sección IA Editorial para traducir idiomas nuevos.')
            : t('settings.languageLlmHint', 'Usa el LLM configurado más abajo (Ollama local, FreeLLMAPI, Gemini, GPT, Grok o Claude).')}
        </div>
      </section>

      {/* Theme */}
      <section className="bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">{t('settings.themeSection', 'Tema visual')}</div>
            <div className="text-xs text-secondary">{t('settings.appearanceSub', 'Paletas Dark y Creamsicle Light diseñadas para lectura editorial.')}</div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setTheme('dark')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                theme === 'dark' ? 'bg-accent text-white border-accent' : 'bg-panel border-border text-secondary'
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> Dark
            </button>
            <button
              onClick={() => setTheme('light')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                theme === 'light' ? 'bg-accent text-white border-accent' : 'bg-panel border-border text-secondary'
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> Light
            </button>
          </div>
        </div>
        <div className="pt-3 border-t border-border/40 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">{t('settings.closeBehaviorTitle', 'Al cerrar la ventana (Desktop)')}</div>
            <div className="text-xs text-secondary">{t('settings.closeBehaviorDesc', 'Elegí si minimizar a la bandeja del sistema o salir por completo.')}</div>
          </div>
          <select
            aria-label={t('settings.closeBehaviorTitle', 'Al cerrar la ventana (Desktop)')}
            value={settings.desktop_close_behavior || 'minimize_tray'}
            onChange={(e) => saveSettings({ desktop_close_behavior: e.target.value })}
            className="bg-panel border border-border rounded-lg px-3 py-2 text-xs text-primary"
          >
            <option value="minimize_tray">{t('settings.closeMinimizeTray', 'Minimizar a la bandeja del sistema')}</option>
            <option value="quit">{t('settings.closeQuit', 'Cerrar Sonora por completo')}</option>
          </select>
        </div>
      </section>

      {/* Watched Folders & Scanner */}
      <section id="sec-library" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold">{t('settings.watchedFolders', 'Carpetas de música vigiladas')}</div>
            <div className="text-xs text-secondary">
              {t('settings.watchedFoldersFormats', 'FLAC, MP3, WAV, ALAC, DSD (.dsf/.dff) y playlists .m3u')}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={() => apiPost('/api/library/analyze', { limit: 200 })}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated"
            >
              <Activity className="w-3.5 h-3.5 text-highq" /> {t('settings.analyzeWaveforms', 'Analizar Waveforms/LUFS')}
            </button>
            <button
              onClick={() => apiPost('/api/library/scan', {})}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanStatus?.running ? 'animate-spin' : ''}`} />
              {scanStatus?.running ? t('settings.scanning', 'Escaneando...') : t('settings.scanNow', 'Escanear ahora')}
            </button>
          </div>
        </div>

        {scanStatus?.running && (
          <div className="text-xs text-accent bg-accent/10 rounded-lg px-3 py-2 font-mono truncate">
            {scanStatus.processedFiles} / {scanStatus.totalFiles} — {scanStatus.currentPath}
          </div>
        )}

        {analysisStatus && analysisStatus.active > 0 && (
          <div role="status" aria-live="polite" className="text-xs text-highq bg-highq/10 rounded-lg px-3 py-2 font-mono">
            {t('settings.analyzingAudio', 'Analizando audio (LUFS + Waveform)')}: {analysisStatus.totalAnalyzed} / {analysisStatus.totalTracks} {t('common.tracks', 'tracks')}
          </div>
        )}

        <div className="space-y-2">
          {(stats?.folders || []).map((f: any) => (
            <div key={f.id} className="flex items-center justify-between bg-panel rounded-lg px-3 py-2 border border-border/50">
              <div>
                <div className="text-xs font-mono">{f.path}</div>
                <div className="text-[10px] text-secondary">
                  {t('settings.lastScan', 'Último escaneo')}: {f.last_scanned_at ? formatDateTime(f.last_scanned_at, lang) : t('settings.pending', 'Pendiente')}
                </div>
              </div>
              <button
                onClick={() => removeFolder(f.id, f.path)}
                aria-label={`${t('common.delete', 'Eliminar')} ${f.path}`}
                className="text-secondary hover:text-lowq p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-card"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            aria-label={t('settings.addFolderPlaceholder', 'Agregar ruta (ej: D:\\Music)')}
            value={newFolder}
            onChange={(e) => setNewFolder(e.target.value)}
            placeholder={t('settings.addFolderPlaceholder', 'Agregar ruta (ej: D:\\Music)')}
            className="flex-1 min-w-[180px] bg-panel border border-border rounded-lg px-3 py-2 text-xs font-mono"
          />
          {Boolean((window as any).sonoraDesktop?.pickFolder) && (
            <button
              type="button"
              onClick={async () => {
                const picked = await (window as any).sonoraDesktop.pickFolder();
                if (picked) {
                  setNewFolder(picked);
                }
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-panel border border-border hover:border-accent text-xs font-medium"
            >
              <FolderOpen className="w-3.5 h-3.5" /> {t('settings.pickFolder', 'Elegir carpeta')}
            </button>
          )}
          <button
            onClick={addFolder}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-panel border border-border hover:border-accent text-xs font-medium"
          >
            <FolderPlus className="w-3.5 h-3.5" /> {t('settings.addFolderBtn', 'Agregar')}
          </button>
        </div>

        <div className="pt-4 border-t border-border/50 space-y-2">
          <div>
            <div className="text-xs font-semibold">{t('settings.downloadDirTitle', 'Carpeta de descargas en disco')}</div>
            <div className="text-[11px] text-secondary">
              {t('settings.downloadDirDesc', 'Destino cuando usás "Guardar en disco" (se organiza como Artista / Álbum).')}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label={t('settings.downloadDirTitle', 'Carpeta de descargas en disco')}
              value={downloadDir}
              onChange={(e) => {
                setDownloadDir(e.target.value);
                setDownloadDirSaved(false);
              }}
              placeholder="D:\SonoraDownloads"
              className="flex-1 min-w-[220px] bg-panel border border-border rounded-lg px-3 py-2 text-xs font-mono"
            />
            <button
              onClick={async () => {
                const clean = downloadDir.trim() || 'D:\\SonoraDownloads';
                setDownloadDir(clean);
                await saveSettings({ download_dir: clean });
                setDownloadDirSaved(true);
                setTimeout(() => setDownloadDirSaved(false), 2000);
              }}
              className="px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
            >
              {downloadDirSaved ? t('settings.savedCheck', 'Guardado ✓') : t('common.save', 'Guardar')}
            </button>
            <button
              onClick={() => apiPost('/api/downloads/open-folder', {}).catch(() => {})}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-panel border border-border hover:border-accent text-xs font-medium"
            >
              <FolderOpen className="w-3.5 h-3.5" /> {t('settings.openFolder', 'Abrir carpeta')}
            </button>
          </div>
        </div>
      </section>

      {/* Centro de Metadata y Enriquecimiento ($0) */}
      <section id="sec-metadata" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-lossless" /> {t('settings.metaHubTitle', 'Centro de Metadata, Letras y Recomendaciones ($0)')}
            </div>
            <div className="text-xs text-secondary">
              {t('settings.metaHubDesc', 'Wikipedia ES/EN · Deezer (fotos HD) · MusicBrainz (créditos) · Cover Art Archive · LRCLIB (letras sincronizadas)')}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={Boolean(busyMetaAction)}
              onClick={() =>
                runMetaAction('genres', t('settings.runningGenres', 'Normalizando géneros...'), async () => {
                  const res = await apiPost('/api/library/normalize-genres', {});
                  return {
                    text: `${t('settings.genresNormalized', 'Géneros normalizados')}: ${res.beforeCount} → ${res.afterCount} (${res.remappedLinks} ${t('settings.linksCleaned', 'vínculos limpiados')})`,
                    tone: 'success',
                  };
                })
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated disabled:opacity-50"
            >
              {busyMetaAction === 'genres' ? (
                <Loader2 className="w-3.5 h-3.5 text-accent animate-spin" />
              ) : (
                <Tag className="w-3.5 h-3.5 text-accent" />
              )}{' '}
              {t('settings.normalizeGenres', 'Normalizar géneros')}
            </button>
            <button
              disabled={Boolean(busyMetaAction)}
              onClick={() =>
                runMetaAction('clean-credits', t('settings.runningCleanCredits', 'Limpiando créditos spam...'), async () => {
                  const res = await apiPost('/api/library/clean-credits', {});
                  return {
                    text: `${t('settings.spamDeleted', 'Créditos spam eliminados')}: ${res.deleted ?? 0}`,
                    tone: (res.deleted ?? 0) > 0 ? 'success' : 'info',
                  };
                })
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated disabled:opacity-50"
            >
              {busyMetaAction === 'clean-credits' ? (
                <Loader2 className="w-3.5 h-3.5 text-lowq animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5 text-lowq" />
              )}{' '}
              {t('settings.cleanSpamCredits', 'Limpiar créditos spam')}
            </button>
            <button
              disabled={Boolean(busyMetaAction)}
              onClick={() =>
                runMetaAction('covers', t('settings.runningCovers', 'Buscando carátulas faltantes (MusicBrainz / iTunes / Deezer)...'), async () => {
                  const res = await apiPost('/api/enrich/missing-covers', {});
                  return {
                    text: `${t('settings.coversResult', 'Carátulas')}: ${res.fetched} / ${res.totalMissing} (${res.stillMissing} ${t('settings.pending', 'pendientes')})`,
                    tone: res.fetched > 0 ? 'success' : 'info',
                  };
                })
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated disabled:opacity-50"
            >
              {busyMetaAction === 'covers' ? (
                <Loader2 className="w-3.5 h-3.5 text-highq animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-highq" />
              )}{' '}
              {t('settings.missingCovers', 'Carátulas faltantes')}
            </button>
            <button
              disabled={Boolean(busyMetaAction)}
              onClick={() =>
                runMetaAction('artist-images', t('settings.runningArtistImages', 'Descargando fotos de artistas faltantes...'), async () => {
                  const res = await apiPost('/api/enrich/missing-artist-images', {});
                  return {
                    text: `${t('settings.artistImages', 'Fotos de artistas')}: ${res.fetched} / ${res.totalMissing} (${res.stillMissing} ${t('settings.pending', 'pendientes')})`,
                    tone: res.fetched > 0 ? 'success' : 'info',
                  };
                })
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated disabled:opacity-50"
            >
              {busyMetaAction === 'artist-images' ? (
                <Loader2 className="w-3.5 h-3.5 text-lossless animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-lossless" />
              )}{' '}
              {t('settings.artistImages', 'Fotos de artistas')}
            </button>
            {enrichmentStatus?.running ? (
              <button
                onClick={() => apiPost('/api/enrich/batch/stop', {})}
                className="px-4 py-1.5 rounded-lg bg-lowq text-white text-xs font-semibold"
              >
                {t('common.stop', 'Detener')}
              </button>
            ) : (
              <>
                <button
                  disabled={Boolean(busyMetaAction)}
                  onClick={() =>
                    runMetaAction('batch', t('settings.runningBatch', 'Iniciando enriquecimiento solo sobre archivos nuevos...'), async () => {
                      const res = await apiPost('/api/enrich/batch', { artistsLimit: 30, albumsLimit: 30, lyricsLimit: 50 });
                      if (res?.total === 0) {
                        return { text: t('settings.batchAllUpToDate', '¡Todo al día! No hay archivos nuevos pendientes para enriquecer.'), tone: 'info' };
                      }
                      return {
                        text: t('settings.batchStarted', 'Enriquecimiento iniciado ({count} nuevos, salteando los ya enriquecidos).').replace('{count}', String(res?.total ?? 0)),
                        tone: 'success',
                      };
                    })
                  }
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold disabled:opacity-50"
                >
                  {busyMetaAction === 'batch' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t('settings.enrichBatch', 'Enriquecer lote')}
                  {typeof stats?.metadataCoverage?.pendingEnrichAlbums === 'number' &&
                    ` (${stats.metadataCoverage.pendingEnrichAlbums} ${t('settings.newItemsCount', 'nuevos')})`}
                </button>
                <button
                  disabled={Boolean(busyMetaAction)}
                  onClick={() =>
                    runMetaAction('deep', t('settings.runningDeep', 'Iniciando enriquecimiento profundo solo en álbumes nuevos...'), async () => {
                      const res = await apiPost('/api/enrich/batch', {
                        artistsLimit: 60,
                        albumsLimit: 400,
                        lyricsLimit: 0,
                        deepCredits: true,
                      });
                      if (res?.total === 0) {
                        return { text: t('settings.deepAllUpToDate', '¡Todo al día! No hay álbumes nuevos pendientes de Deep Enrich.'), tone: 'info' };
                      }
                      return {
                        text: t('settings.deepStarted', 'Deep Enrich iniciado sobre {count} elementos nuevos.').replace('{count}', String(res?.total ?? 0)),
                        tone: 'success',
                      };
                    })
                  }
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-lossless hover:opacity-90 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {busyMetaAction === 'deep' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t('settings.deepEnrich', 'Enriquecimiento profundo')} (
                  {stats?.metadataCoverage?.pendingDeepAlbums ?? stats?.albums ?? 0} {t('settings.newItemsCount', 'nuevos')})
                </button>
              </>
            )}
          </div>
        </div>

        {busyMetaAction && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 text-xs text-accent bg-accent/10 border border-accent/30 rounded-lg px-3 py-2"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{busyMetaLabel}</span>
          </div>
        )}

        {metaActionNotice && !busyMetaAction && (
          <div
            role={metaActionNotice.tone === 'error' ? 'alert' : 'status'}
            aria-live={metaActionNotice.tone === 'error' ? 'assertive' : 'polite'}
            className={`text-xs rounded-lg px-3 py-2 border ${
              metaActionNotice.tone === 'error'
                ? 'bg-lowq/10 text-lowq border-lowq/30'
                : metaActionNotice.tone === 'success'
                ? 'bg-highq/10 text-highq border-highq/30'
                : 'bg-panel text-secondary border-border/60'
            }`}
          >
            {metaActionNotice.text}
          </div>
        )}

        {stats?.metadataCoverage && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">{t('settings.covBios', 'Bios artistas')}</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.artistsWithBio}/{stats.artists}</div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">{t('settings.covPhotos', 'Fotos artistas')}</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.artistsWithImage}/{stats.artists}</div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">{t('settings.covReviews', 'Reseñas álbumes')}</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.albumsWithReview}/{stats.albums}</div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">{t('settings.covCredits', 'Créditos')}</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.creditsCount}</div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">{t('settings.covLyrics', 'Letras')}</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.tracksWithLyrics}/{stats.tracks}</div>
            </div>
          </div>
        )}

        {enrichmentStatus?.running && (
          <div
            role="status"
            aria-live="polite"
            className="space-y-1.5 text-xs text-lossless bg-lossless/10 border border-lossless/30 rounded-lg px-3 py-2.5"
          >
            <div className="flex items-center justify-between gap-2 font-mono">
              <span className="truncate">
                [{enrichmentStatus.stage}] {enrichmentStatus.processed}/{enrichmentStatus.total} — {enrichmentStatus.currentItem}
              </span>
              <span className="shrink-0">
                {enrichmentStatus.total > 0
                  ? `${Math.round((enrichmentStatus.processed / enrichmentStatus.total) * 100)}%`
                  : '0%'}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-panel overflow-hidden">
              <div
                className="h-full bg-lossless transition-all duration-300"
                style={{
                  width: `${
                    enrichmentStatus.total > 0
                      ? Math.min(100, Math.round((enrichmentStatus.processed / enrichmentStatus.total) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Hardware & Performance */}
      <section id="sec-hardware" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Cpu className="w-4 h-4 text-accent" />
              {t('settings.hwTitle', 'Hardware y Rendimiento')}
            </div>
            <p className="text-xs text-secondary max-w-2xl leading-relaxed">
              {t(
                'settings.hwDesc',
                'Ajustá el uso de CPU, resampling y animaciones para que Sonora corra fluido tanto en una PC potente como en una Raspberry Pi o NAS modesto.'
              )}
            </p>
          </div>
          {hardwareInfo?.profile && (
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-panel border border-border font-mono shrink-0">
              {t('settings.hwRecommended', 'Recomendado')}: {hardwareInfo.profile.recommendedProfile}
            </span>
          )}
        </div>

        {hardwareInfo && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-panel rounded-lg p-2.5 border border-border/40 col-span-2 sm:col-span-2">
              <div className="text-secondary text-[10px]">CPU ({hardwareInfo.arch})</div>
              <div className="font-semibold truncate" title={hardwareInfo.cpuModel}>
                {hardwareInfo.cpuModel} · {hardwareInfo.cpuCount} cores
              </div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">{t('settings.hwRamLabel', 'RAM libre / total')}</div>
              <div className="font-semibold font-mono">
                {(hardwareInfo.freeRamMb / 1024).toFixed(1)} / {(hardwareInfo.totalRamMb / 1024).toFixed(1)} GB
              </div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">{t('settings.hwBinaries', 'Binarios')}</div>
              <div className="font-semibold font-mono flex flex-wrap gap-1.5 mt-0.5 text-[10px]">
                <span className={hardwareInfo.binaries?.mpv?.available ? 'text-highq' : 'text-lowq'}>mpv</span>
                <span className={hardwareInfo.binaries?.ffmpeg?.available ? 'text-highq' : 'text-lowq'}>ffmpeg</span>
                <span className={hardwareInfo.binaries?.ytdlp?.available ? 'text-highq' : 'text-lowq'}>yt-dlp</span>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-secondary font-medium">{t('settings.hwProfileLabel', 'Perfil del servidor (Core)')}</span>
            <select
              value={settings.hardware_profile || 'auto'}
              onChange={async (e) => {
                await saveSettings({ hardware_profile: e.target.value });
                apiGet('/api/system/hardware').then(setHardwareInfo).catch(() => {});
              }}
              className="w-full bg-panel border border-border rounded-lg px-3 py-2 text-xs text-primary"
            >
              <option value="auto">{t('settings.hwAuto', 'Automático (según CPU/RAM)')}</option>
              <option value="low_power">{t('settings.hwLowPower', 'Ligero (RPi 4 / NAS ARM / 2–4 GB RAM)')}</option>
              <option value="balanced">{t('settings.hwBalanced', 'Equilibrado (RPi 5 / N100 / PC sin GPU)')}</option>
              <option value="high">{t('settings.hwHigh', 'Alto rendimiento (PC / Mac / Workstation)')}</option>
            </select>
          </label>

          <label className="flex items-start gap-3 cursor-pointer select-none bg-panel/60 border border-border/50 rounded-xl p-3">
            <input
              type="checkbox"
              checked={lowPowerMode}
              onChange={(e) => setLowPowerMode(e.target.checked)}
              className="mt-0.5 accent-accent w-4 h-4 shrink-0"
            />
            <div className="space-y-0.5">
              <div className="text-xs font-semibold">{t('settings.hwUiLowPowerTitle', 'Modo bajo consumo en la interfaz')}</div>
              <div className="text-[11px] text-secondary">
                {t('settings.hwUiLowPowerDesc', 'Reduce animaciones, desactiva blur y limita letras/waveform a ~15 FPS.')}
              </div>
            </div>
          </label>
        </div>
      </section>

      {/* Music Assistant Integration (Optional / Homelab) */}
      <section id="sec-homelab" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">{t('settings.maKicker', 'Avanzado / Homelab (Opcional)')}</div>
            <div className="text-sm font-semibold">{t('settings.maTitle', 'Puente Music Assistant (Tidal · Spotify · Multi-room)')}</div>
            <div className="text-xs text-secondary">
              {maStatus?.authenticated
                ? `${t('settings.maConnectedTo', 'Conectado a')} ${maStatus.serverName || 'Music Assistant'} v${maStatus.serverVersion} (${maStatus.playersCount} players)`
                : maStatus?.reachable
                ? `${t('settings.maDetected', 'Detectado')} v${maStatus.serverVersion} — ${t('settings.maNeedsToken', 'falta Long-Lived Access Token')}`
                : t('settings.maOptionalHint', 'No requerido para usuarios nuevos (podés usar YouTube Music y Spotify directo desde Streaming)')}
            </div>
          </div>
          {maStatus?.authenticated && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-highq/15 text-highq font-semibold">{t('settings.maConnectedBadge', 'Conectado')}</span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-secondary">URL</span>
            <input
              value={maUrl}
              onChange={(e) => setMaUrl(e.target.value)}
              className="w-full bg-panel border border-border rounded-lg px-3 py-2 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-secondary">Long-Lived Access Token</span>
            <input
              type="password"
              value={maToken}
              onChange={(e) => setMaToken(e.target.value)}
              placeholder={maStatus?.hasToken ? t('settings.maTokenSaved', 'Token guardado (pegar para cambiar)') : t('settings.maTokenPlaceholder', 'Pegar token de Music Assistant...')}
              className="w-full bg-panel border border-border rounded-lg px-3 py-2 font-mono"
            />
          </label>
        </div>
        <div className="flex justify-end">
          <button
            onClick={async () => {
              const st = await apiPost('/api/ma/config', { url: maUrl.trim(), ...(maToken.trim() ? { token: maToken.trim() } : {}) });
              setMaStatus(st);
              setMaToken('');
              showToast(
                st.authenticated ? `${t('settings.maConnectedTo', 'Conectado a')} ${st.serverName} (${st.playersCount} players)` : st.error || t('settings.maAuthFailed', 'No se pudo autenticar'),
                st.authenticated ? 'success' : 'error'
              );
            }}
            className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
          >
            {t('plex.testSave', 'Guardar y probar')}
          </button>
        </div>
      </section>

      {/* AI Editorial Provider (Local $0 + Cloud Pagos) */}
      <section className="bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        {(() => {
          const activeId = settings.ai_provider || 'ollama';
          const info = aiProviders.find((p) => p.id === activeId);
          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">{t('settings.aiTitle', 'Inteligencia Musical (IA Editorial)')}</div>
                  <div className="text-xs text-secondary">
                    {info?.docsNote || t('settings.aiDefaultNote', 'Elegí un modelo local gratuito o tu API key de Gemini, OpenAI, Grok o Claude.')}
                  </div>
                </div>
                {info?.keyUrl && (
                  <a
                    href={info.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/15 text-accent hover:bg-accent/25 text-xs font-semibold"
                  >
                    {info.needsKey ? t('settings.aiGetKey', 'Obtener API Key') : t('settings.aiDownloadInfo', 'Descargar / Info')} <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-secondary">{t('settings.aiProvider', 'Proveedor')}</span>
                  <select
                    value={activeId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const nextInfo = aiProviders.find((p) => p.id === nextId);
                      saveSettings({ ai_provider: nextId, ai_model: nextInfo?.defaultModel || '' });
                      setAiTestResult(null);
                    }}
                    className="w-full bg-panel border border-border rounded-lg px-3 py-2"
                  >
                    {aiProviders.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </label>

                {activeId !== 'off' && (
                  <label className="space-y-1">
                    <span className="text-secondary">{t('settings.aiModel', 'Modelo')}</span>
                    <input
                      list="sonora-ai-models"
                      value={settings.ai_model || info?.defaultModel || ''}
                      onChange={(e) => saveSettings({ ai_model: e.target.value })}
                      className="w-full bg-panel border border-border rounded-lg px-3 py-2 font-mono"
                    />
                    <datalist id="sonora-ai-models">
                      {(info?.models || []).map((m: string) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </label>
                )}

                {activeId === 'custom' && (
                  <label className="space-y-1 md:col-span-2">
                    <span className="text-secondary">Base URL (OpenAI-compatible /v1)</span>
                    <input
                      value={settings.ai_custom_url || 'https://openrouter.ai/api/v1'}
                      onChange={(e) => saveSettings({ ai_custom_url: e.target.value })}
                      className="w-full bg-panel border border-border rounded-lg px-3 py-2 font-mono"
                    />
                  </label>
                )}

                {info?.needsKey && (
                  <label className="space-y-1 md:col-span-2">
                    <span className="text-secondary">
                      API Key {settings.has_ai_api_key === 'true' ? t('settings.aiKeySaved', '(ya guardada — pegá para reemplazar)') : ''}
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={aiApiKey}
                        onChange={(e) => setAiApiKey(e.target.value)}
                        placeholder={t('settings.aiKeyPlaceholder', 'Pegá tu API key acá...')}
                        className="flex-1 bg-panel border border-border rounded-lg px-3 py-2 font-mono"
                      />
                      <button
                        onClick={async () => {
                          if (!aiApiKey.trim()) return;
                          await saveSettings({ ai_api_key: aiApiKey.trim() });
                          setAiApiKey('');
                          load();
                        }}
                        className="px-4 py-2 rounded-lg bg-panel border border-border hover:border-accent font-semibold"
                      >
                        {t('common.save', 'Guardar')}
                      </button>
                    </div>
                  </label>
                )}
              </div>

              {activeId !== 'off' && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    onClick={async () => {
                      setTestingAi(true);
                      setAiTestResult(null);
                      try {
                        setAiTestResult(await apiPost('/api/ai/test', {}));
                      } finally {
                        setTestingAi(false);
                      }
                    }}
                    disabled={testingAi}
                    className="px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
                  >
                    {testingAi ? t('settings.aiTesting', 'Probando...') : t('settings.aiTestBtn', 'Probar conexión')}
                  </button>
                  {aiTestResult && (
                    <span className={`text-xs ${aiTestResult.ok ? 'text-highq' : 'text-lowq'}`}>
                      {aiTestResult.ok
                        ? `OK (${aiTestResult.latencyMs} ms) — ${aiTestResult.source}`
                        : `Error: ${aiTestResult.error}`}
                    </span>
                  )}
                </div>
              )}
            </>
          );
        })()}
      </section>

      {/* Backup & Restore (v2.1) */}
      <section id="sec-backup" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Download className="w-4 h-4 text-accent" /> {t('settings.backupTitle', 'Backup y Restauración (1-clic)')}
        </div>
        <div className="text-xs text-secondary">
          {t(
            'settings.backupDesc',
            'Exportá tu configuración, perfiles, playlists, smart playlists, presets DSP, Listen Later y notas personales en JSON, o descargá una copia directa de'
          )}{' '}
          <code>sonora.db</code>.
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/api/backup/export"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition"
          >
            <Download className="w-3.5 h-3.5" /> {t('settings.backupExportJson', 'Exportar Backup (.json)')}
          </a>
          <a
            href="/api/backup/db"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-panel border border-border hover:border-accent text-xs font-semibold transition"
          >
            {t('settings.backupDownloadDb', 'Descargar sonora.db')}
          </a>
          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-panel border border-border hover:border-accent text-xs font-semibold cursor-pointer transition">
            {t('settings.backupRestoreJson', 'Restaurar JSON')}
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const text = await file.text();
                  const parsed = JSON.parse(text);
                  const plCount = Array.isArray(parsed?.playlists) ? parsed.playlists.length : 0;
                  const noteCount =
                    (Array.isArray(parsed?.personal_notes?.albums) ? parsed.personal_notes.albums.length : 0) +
                    (Array.isArray(parsed?.personal_notes?.artists) ? parsed.personal_notes.artists.length : 0) +
                    (Array.isArray(parsed?.personal_notes?.tracks) ? parsed.personal_notes.tracks.length : 0);
                  const ok = await requestConfirm({
                    title: t('settings.restoreBackupTitle', 'Restaurar backup JSON'),
                    message: `${file.name}: ${plCount} playlists, ${noteCount} notas. Esto sobrescribirá los datos coincidentes actuales.`,
                    confirmLabel: t('settings.restoreBackupBtn', 'Restaurar'),
                    danger: true,
                  });
                  if (!ok) return;
                  const res = await apiPost('/api/backup/import', parsed);
                  showToast(`Backup restaurado (${res?.restored?.playlists ?? 0} playlists, ${res?.restored?.notes ?? 0} notas)`, 'success');
                } catch {
                  showToast('No se pudo importar el archivo JSON de backup', 'error');
                } finally {
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>
      </section>

      {/* Scrobbling: ListenBrainz & Last.fm (v2.1) */}
      <section id="sec-scrobble" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Activity className="w-4 h-4 text-accent" /> Scrobbling (ListenBrainz &amp; Last.fm)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-2.5">
            <label className="flex items-center justify-between font-semibold">
              <span>ListenBrainz</span>
              <input
                type="checkbox"
                checked={settings.listenbrainz_enabled === 'true'}
                onChange={async (e) => {
                  const val = e.target.checked ? 'true' : 'false';
                  setSettings({ ...settings, listenbrainz_enabled: val });
                  await apiPost('/api/settings', { listenbrainz_enabled: val });
                }}
                className="accent-accent"
              />
            </label>
            <input
              type="password"
              aria-label="ListenBrainz User Token"
              value={settings.listenbrainz_token || ''}
              onChange={(e) => setSettings({ ...settings, listenbrainz_token: e.target.value })}
              placeholder={settings.has_listenbrainz_token === 'true' ? '•••••••• (guardado — pegá para reemplazar)' : 'User Token de ListenBrainz'}
              className="w-full bg-card border border-border rounded-lg px-3 py-1.5 font-mono"
            />
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  const trimmed = (settings.listenbrainz_token || '').trim();
                  if (trimmed) {
                    await apiPost('/api/settings', { listenbrainz_token: trimmed });
                  }
                  const res = await apiPost('/api/scrobble/test', {
                    provider: 'listenbrainz',
                    ...(trimmed ? { token: trimmed } : {}),
                  });
                  if (trimmed) {
                    setSettings((prev) => ({ ...prev, listenbrainz_token: '' }));
                  }
                  load();
                  showToast(res?.ok ? `ListenBrainz OK (${res.user || 'valid'})` : `Error: ${res?.error}`, res?.ok ? 'success' : 'error');
                }}
                className="px-3 py-1.5 rounded-full bg-accent text-white font-semibold"
              >
                {t('settings.saveAndTest', 'Guardar y probar')}
              </button>
            </div>
          </div>
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-2.5">
            <label className="flex items-center justify-between font-semibold">
              <span>Last.fm</span>
              <input
                type="checkbox"
                checked={settings.lastfm_enabled === 'true'}
                onChange={async (e) => {
                  const val = e.target.checked ? 'true' : 'false';
                  setSettings({ ...settings, lastfm_enabled: val });
                  await apiPost('/api/settings', { lastfm_enabled: val });
                }}
                className="accent-accent"
              />
            </label>
            <input
              value={settings.lastfm_api_key || ''}
              onChange={(e) => setSettings({ ...settings, lastfm_api_key: e.target.value })}
              placeholder="API Key"
              className="w-full bg-card border border-border rounded-lg px-3 py-1.5 font-mono"
            />
            <input
              type="password"
              aria-label="Last.fm API Secret"
              value={settings.lastfm_api_secret || ''}
              onChange={(e) => setSettings({ ...settings, lastfm_api_secret: e.target.value })}
              placeholder={settings.has_lastfm_api_secret === 'true' ? '•••••••• (guardado — pegá para reemplazar)' : 'API Secret'}
              className="w-full bg-card border border-border rounded-lg px-3 py-1.5 font-mono"
            />
            <input
              type="password"
              aria-label="Last.fm Session Key"
              value={settings.lastfm_session_key || ''}
              onChange={(e) => setSettings({ ...settings, lastfm_session_key: e.target.value })}
              placeholder={settings.has_lastfm_session_key === 'true' ? '•••••••• (guardado — pegá para reemplazar)' : 'Session Key'}
              className="w-full bg-card border border-border rounded-lg px-3 py-1.5 font-mono"
            />
            <button
              onClick={async () => {
                const patch: Record<string, string> = {};
                if (settings.lastfm_api_key?.trim()) patch.lastfm_api_key = settings.lastfm_api_key.trim();
                if (settings.lastfm_api_secret?.trim()) patch.lastfm_api_secret = settings.lastfm_api_secret.trim();
                if (settings.lastfm_session_key?.trim()) patch.lastfm_session_key = settings.lastfm_session_key.trim();
                if (Object.keys(patch).length > 0) {
                  await apiPost('/api/settings', patch);
                }
                const res = await apiPost('/api/scrobble/test', { provider: 'lastfm' });
                if (Object.keys(patch).length > 0) {
                  setSettings((prev) => ({
                    ...prev,
                    lastfm_api_key: '',
                    lastfm_api_secret: '',
                    lastfm_session_key: '',
                  }));
                }
                load();
                showToast(res?.ok ? res.message : res?.error, res?.ok ? 'success' : 'error');
              }}
              className="px-3 py-1.5 rounded-full bg-accent text-white font-semibold"
            >
              {t('settings.saveAndValidate', 'Guardar y validar')}
            </button>
          </div>
        </div>
      </section>

      {/* Party Mode ("Do No Harm"), Volume Limits & Manual DLNA (v2.2) */}
      <section id="sec-party" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">{t('settings.partyTitle', 'Modo Fiesta ("Do No Harm") y límite de volumen')}</div>
            <div id="party-mode-desc" className="text-xs text-secondary mt-0.5">
              {t('settings.partyDesc', 'Bloquea edición de tags, DSP, backups y eliminación de carpetas. Ideal para invitados o familia.')}
            </div>
          </div>
          <button
            onClick={async () => {
              const isOn = settings.party_mode_enabled === 'true';
              let pin = '';
              if (isOn) {
                const entered = await requestPrompt({
                  title: t('settings.partyDisableTitle', 'Desactivar Modo Fiesta'),
                  subtitle: t('settings.partyDisablePrompt', 'Ingresá tu PIN si configuraste uno.'),
                  placeholder: 'PIN',
                  inputType: 'password',
                  inputMode: 'numeric',
                  confirmLabel: t('settings.partyDisableBtn', 'Desactivar'),
                });
                if (entered === null) return;
                pin = entered;
              }
              try {
                const res = await apiPost('/api/party-mode', {
                  enabled: !isOn,
                  pin,
                  maxVolume: Number(settings.party_mode_max_volume || 75),
                });
                setSettings({
                  ...settings,
                  party_mode_enabled: res.enabled ? 'true' : 'false',
                  party_mode_max_volume: String(res.maxVolume),
                });
                showToast(res.enabled ? 'Modo Fiesta activado' : 'Modo Fiesta desactivado', 'success');
              } catch {
                showToast(t('settings.partyInvalidPin', 'PIN incorrecto para desactivar Modo Fiesta.'), 'error');
              }
            }}
            className={`px-4 py-2 rounded-full text-xs font-semibold transition ${
              settings.party_mode_enabled === 'true'
                ? 'bg-accent text-white'
                : 'bg-panel border border-border text-primary hover:border-accent'
            }`}
          >
            {settings.party_mode_enabled === 'true' ? t('settings.partyDisableBtn', 'Desactivar Modo Fiesta') : t('settings.partyEnableBtn', 'Activar Modo Fiesta')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="bg-panel border border-border/50 rounded-xl p-3.5 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-secondary">{t('settings.partyMaxVol', 'Tope global de volumen (Modo Fiesta)')}</span>
              <span className="font-mono text-accent">{settings.party_mode_max_volume || 75}%</span>
            </div>
            <input
              type="range"
              aria-label={t('settings.partyMaxVol', 'Volumen máximo en Modo Fiesta')}
              aria-describedby="party-mode-desc"
              min={15}
              max={100}
              step={5}
              value={Number(settings.party_mode_max_volume || 75)}
              onChange={async (e) => {
                const val = Number(e.target.value);
                setSettings({ ...settings, party_mode_max_volume: String(val) });
                await apiPost('/api/party-mode', { maxVolume: val });
              }}
              className="w-full accent-accent"
            />
          </div>
          <div className="bg-panel border border-border/50 rounded-xl p-3.5 flex items-center gap-2">
            <input
              type="password"
              placeholder="PIN opcional (4 dígitos)"
              value={settings._draftPartyPin || ''}
              onChange={(e) => setSettings({ ...settings, _draftPartyPin: e.target.value })}
              className="flex-1 bg-card border border-border rounded-lg px-2.5 py-1.5 font-mono"
            />
            <button
              onClick={async () => {
                await apiPost('/api/party-mode', { newPin: settings._draftPartyPin || '' });
                setSettings({ ...settings, _draftPartyPin: '' });
                showToast('PIN actualizado', 'success');
              }}
              className="px-3 py-1.5 rounded-full bg-card border border-border hover:border-accent font-semibold"
            >
              Guardar PIN
            </button>
          </div>
        </div>

        <div className="bg-panel border border-border/50 rounded-xl p-3.5 space-y-2 text-xs">
          <div className="font-semibold">Agregar endpoint UPnP / DLNA manual (WiiM, Eversolo, Sonos, KEF)</div>
          <div className="flex flex-wrap gap-2">
            <input
              placeholder="Nombre (ej: WiiM Pro Living)"
              value={settings._dlnaName || ''}
              onChange={(e) => setSettings({ ...settings, _dlnaName: e.target.value })}
              className="bg-card border border-border rounded-lg px-2.5 py-1.5 flex-1 min-w-[150px]"
            />
            <input
              placeholder="http://192.168.1.50:49152/description.xml"
              value={settings._dlnaUrl || ''}
              onChange={(e) => setSettings({ ...settings, _dlnaUrl: e.target.value })}
              className="bg-card border border-border rounded-lg px-2.5 py-1.5 flex-[2] min-w-[220px] font-mono"
            />
            <button
              onClick={async () => {
                try {
                  await apiPost('/api/zones/register-dlna', {
                    name: settings._dlnaName || '',
                    location: settings._dlnaUrl || '',
                  });
                  setSettings({ ...settings, _dlnaName: '', _dlnaUrl: '' });
                  showToast('Endpoint UPnP/DLNA registrado', 'success');
                } catch {
                  showToast('Ingresá un nombre y una URL http(s) válida', 'error');
                }
              }}
              className="px-3.5 py-1.5 rounded-full bg-accent text-white font-semibold"
            >
              Agregar
            </button>
          </div>
        </div>
      </section>

      {/* LAN & Tailscale Remote URLs */}
      <section id="sec-network" className="scroll-mt-16 bg-card border border-border/50 rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Wifi className="w-4 h-4 text-accent" /> {t('settings.remoteAccessTitle', 'Acceso Remoto Web / Móvil (LAN & Tailscale)')}
        </div>
        <div className="text-xs text-secondary">
          {t('settings.remoteAccessDesc', 'Abrí cualquiera de estas direcciones desde tu celular o tablet para controlar Sonora o escuchar como zona web:')}
        </div>
        <div className="space-y-1.5">
          {urls.map((u, i) => (
            <div key={i} className="flex items-center justify-between bg-panel rounded-lg px-3 py-2 border border-border/50 text-xs">
              <span className="text-secondary">{u.label}</span>
              <code className="text-accent font-mono select-all">{u.url}</code>
            </div>
          ))}
        </div>
      </section>

      <DonateModal open={donateOpen} onClose={() => setDonateOpen(false)} />
      <UpdateModal
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        updateInfo={updateInfo}
        onRefresh={() => checkUpdates(true)}
      />
    </div>
  );
};
