import React, { useEffect, useState } from 'react';
import {
  FolderPlus,
  MonitorSpeaker,
  Sparkles,
  ExternalLink,
  X,
  CheckCircle2,
  ShieldCheck,
  Smartphone,
  Volume2,
  Sun,
  Moon,
  Download,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { useI18n } from '../i18n/useI18n';
import { showToast } from './ToastHost';

export const OnboardingModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { zones, activeZoneId, setActiveZoneId, navigate, theme, setTheme, scanStatus } = useSonoraStore();
  const { lang, t, languages, selectLanguage } = useI18n();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [folder, setFolder] = useState('');
  const [suggested, setSuggested] = useState<Array<{ path: string; audioFiles: number; truncated: boolean }>>([]);
  const [autoEnrich, setAutoEnrich] = useState(true);
  const [scanStarted, setScanStarted] = useState(false);
  const [toneStatus, setToneStatus] = useState('');
  const [urls, setUrls] = useState<Array<{ label: string; url: string }>>([]);

  useEffect(() => {
    apiGet('/api/onboarding/suggest-folders')
      .then((d) => {
        const list = d?.folders || [];
        setSuggested(list);
        if (list.length > 0) setFolder((prev) => prev || list[0].path);
      })
      .catch(() => {});
    apiGet('/api/settings')
      .then((d) => {
        if (Array.isArray(d?.networkUrls)) setUrls(d.networkUrls);
      })
      .catch(() => {});
  }, []);

  const dismiss = () => {
    localStorage.setItem('sonora-onboarding-done', '1');
    onClose();
  };

  const addAndScan = async () => {
    const clean = folder.trim();
    if (!clean) return;
    try {
      await apiPost('/api/library/folders', { path: clean });
      await apiPost('/api/settings', { auto_enrich: autoEnrich ? 'true' : 'false' });
      await apiPost('/api/library/scan', {});
      setScanStarted(true);
    } catch (err: any) {
      showToast(err?.message || 'No se pudo agregar la carpeta ni iniciar el escaneo.', 'error');
    }
  };

  const playTestTone = async () => {
    setToneStatus('Emitiendo tono...');
    try {
      const res = await apiPost(`/api/zones/${encodeURIComponent(activeZoneId)}/test-tone`, {});
      setToneStatus(res?.mode === 'browser' ? res.message : `Tono enviado a ${res?.zoneName || 'tu DAC'} ✓`);
    } catch {
      setToneStatus('No se pudo emitir el tono en esta salida.');
    }
    setTimeout(() => setToneStatus(''), 4000);
  };

  const activeZone = zones.find((z) => z.id === activeZoneId);
  const lanUrl = urls.find((u) => u.label.startsWith('LAN'))?.url || urls[0]?.url || window.location.origin;

  return (
    <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-panel border border-border rounded-2xl shadow-2xl w-full max-w-2xl min-w-0 overflow-hidden overflow-x-hidden flex flex-col max-h-[90dvh]">
        {/* Header + progress */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-border/60 shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] text-accent font-semibold">Paso {step} de 5</div>
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold leading-tight">
                {t('onboarding.welcomeTitle', 'Bienvenido a Sonora')}
              </h2>
            </div>
            <button
              onClick={dismiss}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-secondary hover:text-primary hover:bg-card"
              aria-label="Cerrar asistente"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                onClick={() => setStep(n as any)}
                className={`h-1.5 rounded-full transition ${n <= step ? 'bg-accent' : 'bg-card'}`}
                aria-label={`Ir al paso ${n}`}
              />
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {step === 1 && (
            <div className="space-y-5">
              <p className="text-sm text-secondary leading-relaxed">
                {t(
                  'onboarding.welcomeSubtitle',
                  'Tu biblioteca Hi-Fi editorial, bit-perfect y multi-room. Todo corre en tu propio equipo, sin cuentas obligatorias ni suscripciones mensuales.'
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2 bg-canvas/60 border border-border/40 rounded-xl p-3">
                <span className="text-xs font-medium text-secondary mr-1">
                  {t('onboarding.chooseLanguage', 'Elegí tu idioma')}:
                </span>
                {(languages.length > 0
                  ? languages.filter((l) => l.kind === 'native' || l.kind === 'cached')
                  : [
                      { code: 'es', label: 'Español', kind: 'native' as const },
                      { code: 'en', label: 'English', kind: 'native' as const },
                    ]
                ).map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => selectLanguage(l.code).catch(() => {})}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                      lang === l.code
                        ? 'bg-accent text-white border-accent'
                        : 'bg-panel border-border text-secondary hover:text-primary'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-canvas/60 border border-border/40 rounded-xl p-3.5 space-y-1">
                  <div className="font-semibold text-primary">Metadatos cruzados</div>
                  <div className="text-secondary leading-snug">Compositores, productores, sellos, estudios y letras reactivas.</div>
                </div>
                <div className="bg-canvas/60 border border-border/40 rounded-xl p-3.5 space-y-1">
                  <div className="font-semibold text-primary">Signal Path veraz</div>
                  <div className="text-secondary leading-snug">WASAPI Exclusivo en PC y USB DAC Bit-Perfect en Android 14+.</div>
                </div>
                <div className="bg-canvas/60 border border-border/40 rounded-xl p-3.5 space-y-1">
                  <div className="font-semibold text-primary">Sincronizado en vivo</div>
                  <div className="text-secondary leading-snug">Lo que enriquecés queda guardado en el Core para todos tus clientes.</div>
                </div>
              </div>

              <div className="bg-accent/10 border border-accent/30 rounded-xl p-4 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <strong className="text-primary block mb-0.5">Garantía de Continuidad Perpetua</strong>
                  <span className="text-secondary">
                    Sin DRM ni servidores obligatorios. Si el proyecto alguna vez queda sin soporte oficial, será publicado en código abierto con licencia gratuita para uso particular.
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-secondary font-medium">Tema visual</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => setTheme('dark')}
                    className={`flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-xl text-xs font-medium border ${
                      theme === 'dark' ? 'bg-accent text-white border-accent' : 'bg-card border-border text-secondary'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" /> Dark
                  </button>
                  <button
                    onClick={() => setTheme('light')}
                    className={`flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-xl text-xs font-medium border ${
                      theme === 'light' ? 'bg-accent text-white border-accent' : 'bg-card border-border text-secondary'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" /> Light
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <FolderPlus className="w-6 h-6 text-accent shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Indicá tu carpeta de música</div>
                  <div className="text-xs text-secondary">FLAC, DSD (.dsf/.dff), WAV, ALAC, MP3 y playlists .m3u</div>
                </div>
              </div>

              {suggested.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] text-secondary font-medium">Carpetas detectadas en este equipo:</div>
                  <div className="space-y-1.5">
                    {suggested.map((f) => (
                      <button
                        key={f.path}
                        onClick={() => setFolder(f.path)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 min-h-[44px] rounded-xl border text-left text-xs transition ${
                          folder === f.path
                            ? 'bg-accent/15 border-accent text-primary font-semibold'
                            : 'bg-canvas/60 border-border/50 text-secondary hover:text-primary'
                        }`}
                      >
                        <span className="font-mono truncate">{f.path}</span>
                        <span className="text-[11px] shrink-0 ml-2 text-secondary">
                          {f.audioFiles}{f.truncated ? '+' : ''} audios
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <input
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="Ej: D:\Music o C:\Users\TuUsuario\Music"
                className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2.5 min-h-[44px] text-xs font-mono text-primary"
              />

              <label className="flex items-center gap-2.5 text-xs text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoEnrich}
                  onChange={(e) => setAutoEnrich(e.target.checked)}
                  className="accent-accent w-4 h-4"
                />
                <span>Enriquecer bios, créditos, carátulas y letras automáticamente ($0)</span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={addAndScan}
                  className="px-5 py-2.5 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
                >
                  {scanStarted ? 'Escaneo iniciado ✓' : 'Agregar y escanear'}
                </button>
                {(scanStarted || scanStatus?.running) && (
                  <span className="text-xs text-highq flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {scanStatus?.running
                      ? `Escaneando ${scanStatus.processedFiles}/${scanStatus.totalFiles}...`
                      : 'Podés continuar mientras escanea en segundo plano.'}
                  </span>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <MonitorSpeaker className="w-6 h-6 text-accent shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Elegí y probá tu salida de audio</div>
                  <div className="text-xs text-secondary">Seleccioná tu DAC o altavoces principales.</div>
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {zones.filter((z) => z.type === 'wasapi').map((z) => (
                  <button
                    key={z.id}
                    onClick={() => setActiveZoneId(z.id)}
                    className={`w-full text-left px-3.5 py-2.5 min-h-[44px] rounded-xl border text-xs transition ${
                      z.id === activeZoneId
                        ? 'bg-accent/15 border-accent text-primary font-semibold'
                        : 'bg-canvas/60 border-border/50 text-secondary hover:text-primary'
                    }`}
                  >
                    {z.name}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  onClick={playTestTone}
                  className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-semibold"
                >
                  <Volume2 className="w-4 h-4 text-accent" /> Probar sonido en {activeZone?.name || 'salida'}
                </button>
                {toneStatus && <span className="text-xs text-highq">{toneStatus}</span>}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <Smartphone className="w-6 h-6 text-accent shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Tu celular Android y otros cuartos</div>
                  <div className="text-xs text-secondary">Manejá Sonora desde el teléfono o escuchá Bit-Perfect con un DAC USB-C.</div>
                </div>
              </div>

              <div className="bg-canvas/60 border border-border/50 rounded-xl p-4 space-y-2.5">
                <div className="text-xs font-semibold text-primary">Direcciones de acceso en tu red</div>
                {urls.map((u, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-secondary">{u.label}</span>
                    <code className="text-accent font-mono select-all break-all">{u.url}</code>
                  </div>
                ))}
                <div className="pt-2">
                  <a
                    href="/api/companion/download"
                    className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
                  >
                    <Download className="w-4 h-4" /> Descargar APK Android Bit-Perfect
                  </a>
                </div>
              </div>

              <div className="bg-canvas/60 border border-border/50 rounded-xl p-4 space-y-2">
                <div className="text-xs font-semibold text-primary">Sonora Bridge (Raspberry Pi / Linux)</div>
                <div className="text-[11px] text-secondary">Convertí cualquier Raspberry Pi con DAC USB en una zona lossless en 1 comando:</div>
                <code className="block bg-panel border border-border/50 rounded-lg p-2.5 text-[11px] font-mono text-highq break-all select-all">
                  bash bridge/install-rpi.sh {lanUrl.replace(/^http/, 'ws')}/ws/bridge "Living RPi DAC" auto
                </code>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <Sparkles className="w-6 h-6 text-lossless shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Streaming e Inteligencia Musical (opcional)</div>
                  <div className="text-xs text-secondary">YouTube Music ($0) ya funciona directo sin configurar nada.</div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <a href="https://ollama.com/download" target="_blank" rel="noreferrer" className="flex items-center justify-between bg-canvas/60 border border-border/50 hover:border-accent rounded-xl px-3.5 py-3 min-h-[44px] sm:col-span-2">
                  <span>Ollama Local ($0 — 100% privado)</span>
                  <ExternalLink className="w-3.5 h-3.5 text-highq" />
                </a>
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="flex items-center justify-between bg-canvas/60 border border-border/50 hover:border-accent rounded-xl px-3.5 py-3 min-h-[44px]">
                  <span>Google Gemini API Key</span>
                  <ExternalLink className="w-3.5 h-3.5 text-accent" />
                </a>
                <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="flex items-center justify-between bg-canvas/60 border border-border/50 hover:border-accent rounded-xl px-3.5 py-3 min-h-[44px]">
                  <span>OpenAI GPT API Key</span>
                  <ExternalLink className="w-3.5 h-3.5 text-accent" />
                </a>
                <a href="https://console.x.ai" target="_blank" rel="noreferrer" className="flex items-center justify-between bg-canvas/60 border border-border/50 hover:border-accent rounded-xl px-3.5 py-3 min-h-[44px]">
                  <span>xAI Grok API Key</span>
                  <ExternalLink className="w-3.5 h-3.5 text-accent" />
                </a>
                <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer" className="flex items-center justify-between bg-canvas/60 border border-border/50 hover:border-accent rounded-xl px-3.5 py-3 min-h-[44px]">
                  <span>Spotify Developer App</span>
                  <ExternalLink className="w-3.5 h-3.5 text-accent" />
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-t border-border/60 shrink-0">
          <button
            onClick={() => (step > 1 ? setStep((step - 1) as any) : dismiss())}
            className="px-4 min-h-[40px] text-xs font-medium text-secondary hover:text-primary"
          >
            {step === 1 ? 'Saltar' : 'Atrás'}
          </button>
          {step < 5 ? (
            <button
              onClick={() => setStep((step + 1) as any)}
              className="px-6 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
            >
              Siguiente
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => {
                  dismiss();
                  navigate({ view: 'guide' });
                }}
                className="px-4 min-h-[42px] rounded-full bg-card border border-border text-xs font-medium"
              >
                Ver guía rápida
              </button>
              <button
                onClick={dismiss}
                className="px-6 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
              >
                Empezar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
