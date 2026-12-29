import React, { useState } from 'react';
import {
  BookOpen,
  Compass,
  Download,
  MonitorSpeaker,
  Radio,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react';
import { apiPost } from '../api';
import { useSonoraStore } from '../store';
import { useI18n } from '../i18n/useI18n';

export const GuideView: React.FC = () => {
  const { setOnboardingOpen, navigate } = useSonoraStore();
  const { t } = useI18n();
  const [statusMsg, setStatusMsg] = useState('');

  const handleSnapshot = async () => {
    setStatusMsg('Guardando snapshot...');
    try {
      const res = await apiPost('/api/metadata/snapshot', {});
      setStatusMsg(`Snapshot guardado (${res.counts?.credits ?? 0} créditos, ${res.counts?.artists ?? 0} artistas) ✓`);
    } catch {
      setStatusMsg('No se pudo guardar el snapshot.');
    }
  };

  const handleRestore = async () => {
    setStatusMsg('Restaurando snapshot...');
    try {
      const res = await apiPost('/api/metadata/restore', {});
      if (res?.ok) {
        setStatusMsg(`Restaurado: ${res.restored?.credits ?? 0} créditos, ${res.restored?.artists ?? 0} artistas ✓`);
      } else {
        setStatusMsg(res?.error || 'No se encontró snapshot.');
      }
    } catch {
      setStatusMsg('Error al restaurar snapshot.');
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-10 space-y-8 max-w-5xl mx-auto pb-20 min-w-0">
      <div className="space-y-2 border-b border-border/40 pb-6">
        <div className="text-xs text-accent font-semibold flex items-center gap-1.5">
          <BookOpen className="w-4 h-4" /> {t('guide.title', 'Guía rápida')}
        </div>
        <h1 className="font-editorial text-4xl sm:text-5xl font-semibold leading-tight">
          {t('guide.title', 'Guía rápida')}
        </h1>
        <p className="text-sm text-secondary max-w-2xl">
          {t(
            'guide.subtitle',
            'Todo lo que necesitás para escuchar en calidad real bit-perfect, explorar tu biblioteca como una revista y conectar tus dispositivos sin complicaciones.'
          )}
        </p>
        <div className="pt-2 flex flex-wrap gap-2">
          <a
            href="https://fbarberis.github.io/sonora/wiki.html"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
          >
            <BookOpen className="w-3.5 h-3.5" /> Abrir Wiki y FAQs completas
          </a>
          <a
            href="https://fbarberis.github.io/sonora/onboarding.html"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            Ver videos tutoriales (5 idiomas)
          </a>
        </div>
      </div>

      {/* Quick actions */}
      <div className="flex flex-wrap gap-2.5">
        <button
          onClick={() => setOnboardingOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
        >
          <Compass className="w-4 h-4" /> Reabrir asistente de inicio
        </button>
        <a
          href="/api/companion/download"
          className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-semibold"
        >
          <Download className="w-4 h-4 text-accent" /> Descargar APK Android
        </a>
        <button
          onClick={handleSnapshot}
          className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
        >
          <Save className="w-4 h-4 text-highq" /> Guardar snapshot
        </button>
        <button
          onClick={handleRestore}
          className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
        >
          <RotateCcw className="w-4 h-4 text-lossless" /> Restaurar snapshot
        </button>
      </div>
      {statusMsg && <div className="text-xs text-highq font-medium">{statusMsg}</div>}

      {/* Architecture */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">Cómo funciona Sonora</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-1.5">
            <Radio className="w-5 h-5 text-accent" />
            <div className="font-semibold text-sm">Sonora Core</div>
            <p className="text-secondary leading-relaxed">Indexa tu música, enriquece metadatos y sincroniza todo en vivo con tus clientes.</p>
          </div>
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-1.5">
            <MonitorSpeaker className="w-5 h-5 text-lossless" />
            <div className="font-semibold text-sm">PC WASAPI</div>
            <p className="text-secondary leading-relaxed">Audio exclusivo directo a tu DAC USB (buffer 75 ms, 0 underruns, formato Auto nativo).</p>
          </div>
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-1.5">
            <Smartphone className="w-5 h-5 text-highq" />
            <div className="font-semibold text-sm">Android Bit-Perfect</div>
            <p className="text-secondary leading-relaxed">App nativa con soporte Android 14+ MIXER_BEHAVIOR_BIT_PERFECT para DACs USB-C.</p>
          </div>
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-1.5">
            <Sparkles className="w-5 h-5 text-enhanced" />
            <div className="font-semibold text-sm">Sonora Bridge</div>
            <p className="text-secondary leading-relaxed">Convierte cualquier Raspberry Pi, Linux o macOS en una zona lossless multi-room.</p>
          </div>
        </div>
      </section>

      {/* Signal Path */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">Entendiendo tu Signal Path veraz</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="flex items-start gap-3 bg-panel border border-border/50 rounded-xl p-4">
            <span className="w-3 h-3 rounded-full bg-lossless shrink-0 mt-1" />
            <div>
              <div className="font-semibold text-lossless">Lossless (Bit-Perfect)</div>
              <p className="text-secondary leading-relaxed mt-0.5">El archivo original llega intacto a tu DAC sin resampling, sin DSP y con volumen al 100%.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-panel border border-border/50 rounded-xl p-4">
            <span className="w-3 h-3 rounded-full bg-enhanced shrink-0 mt-1" />
            <div>
              <div className="font-semibold text-enhanced">Enhanced (DSP / Volumen)</div>
              <p className="text-secondary leading-relaxed mt-0.5">Se aplicó MUSE DSP (EQ paramétrico, crossfeed, nivelación) o volumen digital por software.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-panel border border-border/50 rounded-xl p-4">
            <span className="w-3 h-3 rounded-full bg-highq shrink-0 mt-1" />
            <div>
              <div className="font-semibold text-highq">High Quality (Conversión)</div>
              <p className="text-secondary leading-relaxed mt-0.5">Conversión DSD→PCM, resampling por límite del DAC o modo compartido de Windows.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-panel border border-border/50 rounded-xl p-4">
            <span className="w-3 h-3 rounded-full bg-lowq shrink-0 mt-1" />
            <div>
              <div className="font-semibold text-lowq">Low Quality</div>
              <p className="text-secondary leading-relaxed mt-0.5">Fuente con pérdida de bajo bitrate (&lt; 192 kbps).</p>
            </div>
          </div>
        </div>
      </section>

      {/* Metadata Graph */}
      <section className="space-y-3">
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold flex items-center gap-2">
          <Users className="w-5 h-5 text-accent" /> Metadatos cruzados y Focus
        </h2>
        <p className="text-sm text-secondary leading-relaxed">
          Entrá a cualquier álbum y hacé clic en el <strong className="text-primary">sello discográfico</strong>, un <strong className="text-primary">compositor</strong>, un <strong className="text-primary">productor</strong> o un <strong className="text-primary">género</strong> para descubrir todo lo relacionado en tu biblioteca. Guardá combinaciones en <strong className="text-primary">Focus</strong> como Bookmarks para volver en un toque.
        </p>
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => navigate({ view: 'explore' })}
            className="px-4 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            Explorar Créditos y Sellos
          </button>
          <button
            onClick={() => navigate({ view: 'albums' })}
            className="px-4 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            Ir a Álbumes y Focus
          </button>
        </div>
      </section>

      {/* Continuity Guarantee */}
      <section className="bg-accent/10 border border-accent/30 rounded-2xl p-6 space-y-2">
        <div className="flex items-center gap-2 text-primary font-semibold text-base">
          <ShieldCheck className="w-5 h-5 text-accent" /> Garantía de Continuidad Perpetua (GPL-3.0)
        </div>
        <p className="text-sm text-secondary leading-relaxed">
          Tu biblioteca, tus reseñas, créditos, letras y backups (<code className="font-mono text-primary">data/sonora.db</code> y <code className="font-mono text-primary">data/enrichment_snapshot.json</code>) viven siempre en tu propio equipo, sin DRM ni bloqueo en la nube.{' '}
          <strong className="text-primary">Si el proyecto alguna vez se queda sin soporte oficial, será publicado con código abierto bajo licencia gratuita para uso particular.</strong>
        </p>
        <div className="flex flex-wrap gap-2 pt-2 text-xs">
          <a href="https://ko-fi.com/fbarberis" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-full bg-panel border border-border hover:border-accent">Ko-fi</a>
          <a href="https://cafecito.app/fbarberis" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-full bg-panel border border-border hover:border-accent">Cafecito (AR)</a>
          <a href="https://link.mercadopago.com.ar/fbarberis" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-full bg-panel border border-border hover:border-accent">Mercado Pago</a>
          <a href="https://github.com/sponsors/fbarberis" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-full bg-panel border border-border hover:border-accent">GitHub Sponsors</a>
          <a href="https://fbarberis.github.io/sonora/#donaciones" target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-full bg-panel border border-border hover:border-accent">Crypto</a>
        </div>
      </section>
    </div>
  );
};
