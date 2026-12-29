import React, { useEffect, useState } from 'react';
import { RefreshCw, FolderPlus, Trash2, Sun, Moon, Wifi, Activity, Sparkles, Tag, ExternalLink, Compass, FolderOpen, Globe2, Loader2, Heart } from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { useI18n } from '../i18n/useI18n';
import { DonateModal } from '../components/DonateModal';

export const SettingsView: React.FC = () => {
  const { theme, setTheme, scanStatus, analysisStatus, enrichmentStatus, setOnboardingOpen } = useSonoraStore();
  const { lang, t, languages, selectLanguage, translateLanguage, deleteLanguage, loadLanguages } = useI18n();
  const [stats, setStats] = useState<any>(null);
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
  const [donateOpen, setDonateOpen] = useState(false);

  const load = () => {
    loadLanguages();
    apiGet('/api/library/stats').then(setStats).catch(() => {});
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
  }, []);

  const addFolder = async () => {
    if (!newFolder.trim()) return;
    await apiPost('/api/library/folders', { path: newFolder.trim() });
    setNewFolder('');
    load();
  };

  const removeFolder = async (id: number) => {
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
            <Heart className="w-3.5 h-3.5 text-accent" /> Apoyar a Sonora
          </button>
          <button
            onClick={() => setOnboardingOpen(true)}
            className="flex items-center gap-1.5 px-4 min-h-[40px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            <Compass className="w-3.5 h-3.5 text-accent" /> {t('settings.quickWizard', 'Asistente de inicio rápido')}
          </button>
        </div>
      </div>

      {/* Language / i18n (Native es/en + One-Time LLM Translation Cache) */}
      <section className="bg-card border border-border/50 rounded-2xl p-5 sm:p-6 space-y-4">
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
        <div className="pt-2 border-t border-border/40 flex flex-col sm:flex-row gap-2">
          <input
            value={customLangCode}
            onChange={(e) => setCustomLangCode(e.target.value)}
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
      <section className="bg-card border border-border/50 rounded-2xl p-6 flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold">Tema visual</div>
          <div className="text-xs text-secondary">Paletas Dark y Creamsicle Light diseñadas para lectura editorial y largas sesiones</div>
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
      </section>

      {/* Watched Folders & Scanner */}
      <section className="bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">{t('settings.watchedFolders', 'Carpetas de música vigiladas')}</div>
            <div className="text-xs text-secondary">FLAC, MP3, WAV, ALAC, DSD (.dsf/.dff) y playlists .m3u</div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => apiPost('/api/library/analyze', { limit: 200 })}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated"
            >
              <Activity className="w-3.5 h-3.5 text-highq" /> Analizar Waveforms/LUFS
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
          <div className="text-xs text-highq bg-highq/10 rounded-lg px-3 py-2 font-mono">
            Analizando audio (LUFS + Waveform): {analysisStatus.totalAnalyzed} / {analysisStatus.totalTracks} tracks
          </div>
        )}

        <div className="space-y-2">
          {(stats?.folders || []).map((f: any) => (
            <div key={f.id} className="flex items-center justify-between bg-panel rounded-lg px-3 py-2 border border-border/50">
              <div>
                <div className="text-xs font-mono">{f.path}</div>
                <div className="text-[10px] text-secondary">
                  {t('settings.lastScan', 'Último escaneo')}: {f.last_scanned_at || t('settings.pending', 'Pendiente')}
                </div>
              </div>
              <button onClick={() => removeFolder(f.id)} className="text-secondary hover:text-lowq p-1">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            value={newFolder}
            onChange={(e) => setNewFolder(e.target.value)}
            placeholder="Agregar ruta (ej: D:\Music)"
            className="flex-1 bg-panel border border-border rounded-lg px-3 py-2 text-xs font-mono"
          />
          <button
            onClick={addFolder}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-panel border border-border hover:border-accent text-xs font-medium"
          >
            <FolderPlus className="w-3.5 h-3.5" /> Agregar
          </button>
        </div>

        <div className="pt-4 border-t border-border/50 space-y-2">
          <div>
            <div className="text-xs font-semibold">Carpeta de descargas en disco</div>
            <div className="text-[11px] text-secondary">
              Destino cuando usás &ldquo;Guardar en disco&rdquo; (se organiza como Artista / Álbum).
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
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
              {downloadDirSaved ? 'Guardado ✓' : 'Guardar'}
            </button>
            <button
              onClick={() => apiPost('/api/downloads/open-folder', {}).catch(() => {})}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-panel border border-border hover:border-accent text-xs font-medium"
            >
              <FolderOpen className="w-3.5 h-3.5" /> Abrir carpeta
            </button>
          </div>
        </div>
      </section>

      {/* Centro de Metadata y Enriquecimiento ($0) */}
      <section className="bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-lossless" /> Centro de Metadata, Letras y Recomendaciones ($0)
            </div>
            <div className="text-xs text-secondary">
              Wikipedia ES/EN · Deezer (fotos HD) · MusicBrainz (créditos) · Cover Art Archive · LRCLIB (letras sincronizadas)
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={async () => {
                const res = await apiPost('/api/library/normalize-genres', {});
                alert(`Géneros normalizados: ${res.beforeCount} → ${res.afterCount} (${res.remappedLinks} vínculos limpiados)`);
                load();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated"
            >
              <Tag className="w-3.5 h-3.5 text-accent" /> Normalizar géneros
            </button>
            <button
              onClick={async () => {
                const res = await apiPost('/api/library/clean-credits', {});
                alert(`Créditos spam eliminados: ${res.deleted}`);
                load();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated"
            >
              <Trash2 className="w-3.5 h-3.5 text-lowq" /> Limpiar créditos spam
            </button>
            <button
              onClick={async () => {
                const res = await apiPost('/api/enrich/missing-covers', {});
                alert(`Carátulas: ${res.fetched} de ${res.totalMissing} recuperadas (${res.stillMissing} pendientes).`);
                load();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated"
            >
              <Sparkles className="w-3.5 h-3.5 text-highq" /> Carátulas faltantes
            </button>
            <button
              onClick={async () => {
                const res = await apiPost('/api/enrich/missing-artist-images', {});
                alert(`Fotos de artistas: ${res.fetched} de ${res.totalMissing} recuperadas (${res.stillMissing} sin foto).`);
                load();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel border border-border text-xs hover:bg-elevated"
            >
              <Sparkles className="w-3.5 h-3.5 text-lossless" /> Fotos de artistas
            </button>
            {enrichmentStatus?.running ? (
              <button
                onClick={() => apiPost('/api/enrich/batch/stop', {})}
                className="px-4 py-1.5 rounded-lg bg-lowq text-white text-xs font-semibold"
              >
                Detener
              </button>
            ) : (
              <>
                <button
                  onClick={() => apiPost('/api/enrich/batch', { artistsLimit: 30, albumsLimit: 30, lyricsLimit: 50 })}
                  className="px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
                >
                  Enriquecer lote
                </button>
                <button
                  onClick={() =>
                    apiPost('/api/enrich/batch', { artistsLimit: 60, albumsLimit: 400, lyricsLimit: 0, deepCredits: true })
                  }
                  className="px-4 py-1.5 rounded-lg bg-lossless hover:opacity-90 text-white text-xs font-semibold"
                >
                  Enriquecimiento profundo (361 álbumes)
                </button>
              </>
            )}
          </div>
        </div>

        {stats?.metadataCoverage && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">Bios artistas</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.artistsWithBio}/{stats.artists}</div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">Fotos artistas</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.artistsWithImage}/{stats.artists}</div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">Reseñas álbumes</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.albumsWithReview}/{stats.albums}</div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">Créditos</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.creditsCount}</div>
            </div>
            <div className="bg-panel rounded-lg p-2.5 border border-border/40">
              <div className="text-secondary text-[10px]">Letras</div>
              <div className="font-semibold font-mono">{stats.metadataCoverage.tracksWithLyrics}/{stats.tracks}</div>
            </div>
          </div>
        )}

        {enrichmentStatus?.running && (
          <div className="text-xs text-lossless bg-lossless/10 rounded-lg px-3 py-2 font-mono truncate">
            [{enrichmentStatus.stage}] {enrichmentStatus.processed}/{enrichmentStatus.total} — {enrichmentStatus.currentItem}
          </div>
        )}
      </section>

      {/* Music Assistant Integration (Optional / Homelab) */}
      <section className="bg-card border border-border/50 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">Avanzado / Homelab (Opcional)</div>
            <div className="text-sm font-semibold">Puente Music Assistant (Tidal · Spotify · Multi-room)</div>
            <div className="text-xs text-secondary">
              {maStatus?.authenticated
                ? `Conectado a ${maStatus.serverName || 'Music Assistant'} v${maStatus.serverVersion} (${maStatus.playersCount} players)`
                : maStatus?.reachable
                ? `Detectado v${maStatus.serverVersion} — falta Long-Lived Access Token`
                : 'No requerido para usuarios nuevos (podés usar YouTube Music y Spotify directo desde Streaming)'}
            </div>
          </div>
          {maStatus?.authenticated && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-highq/15 text-highq font-semibold">Conectado</span>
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
              placeholder={maStatus?.hasToken ? 'Token guardado (pegar para cambiar)' : 'Pegar token de Music Assistant...'}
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
              alert(st.authenticated ? `Conectado a ${st.serverName} (${st.playersCount} players)` : st.error || 'No se pudo autenticar');
            }}
            className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
          >
            Guardar y probar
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
                  <div className="text-sm font-semibold">Inteligencia Musical (IA Editorial)</div>
                  <div className="text-xs text-secondary">
                    {info?.docsNote || 'Elegí un modelo local gratuito o tu API key de Gemini, OpenAI, Grok o Claude.'}
                  </div>
                </div>
                {info?.keyUrl && (
                  <a
                    href={info.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent/15 text-accent hover:bg-accent/25 text-xs font-semibold"
                  >
                    {info.needsKey ? 'Obtener API Key' : 'Descargar / Info'} <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-secondary">Proveedor</span>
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
                    <span className="text-secondary">Modelo</span>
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
                      API Key {settings.has_ai_api_key === 'true' ? '(ya guardada — pegá para reemplazar)' : ''}
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={aiApiKey}
                        onChange={(e) => setAiApiKey(e.target.value)}
                        placeholder="Pegá tu API key acá..."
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
                        Guardar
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
                    {testingAi ? 'Probando...' : 'Probar conexión'}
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

      {/* LAN & Tailscale Remote URLs */}
      <section className="bg-card border border-border/50 rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Wifi className="w-4 h-4 text-accent" /> Acceso Remoto Web / Móvil (LAN & Tailscale)
        </div>
        <div className="text-xs text-secondary">
          Abrí cualquiera de estas direcciones desde tu celular o tablet para controlar Sonora o escuchar como zona web:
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
    </div>
  );
};
