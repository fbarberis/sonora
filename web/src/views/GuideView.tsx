import React, { useState } from 'react';
import {
  BookOpen,
  Compass,
  Download,
  Heart,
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
import { DonateModal } from '../components/DonateModal';
import { requestConfirm } from '../components/PromptModal';

export const GuideView: React.FC = () => {
  const { setOnboardingOpen, navigate } = useSonoraStore();
  const { t } = useI18n();
  const [statusMsg, setStatusMsg] = useState('');
  const [donateOpen, setDonateOpen] = useState(false);

  const handleSnapshot = async () => {
    setStatusMsg(t('guide.savingSnapshot', 'Guardando snapshot...'));
    try {
      const res = await apiPost('/api/metadata/snapshot', {});
      setStatusMsg(`${t('guide.snapshotSaved', 'Snapshot guardado')} (${res.counts?.credits ?? 0} ${t('common.credits', 'créditos')}, ${res.counts?.artists ?? 0} ${t('common.artists', 'artistas')}) ✓`);
    } catch {
      setStatusMsg(t('guide.snapshotError', 'No se pudo guardar el snapshot.'));
    }
  };

  const handleRestore = async () => {
    const ok = await requestConfirm({
      title: t('guide.restoreSnapshot', 'Restaurar snapshot'),
      message: t('guide.restoreConfirm', 'Esto sobrescribirá los créditos y biografías actuales con los del snapshot guardado.'),
      confirmLabel: t('guide.restoreSnapshot', 'Restaurar snapshot'),
      danger: true,
    });
    if (!ok) return;
    setStatusMsg(t('guide.restoringSnapshot', 'Restaurando snapshot...'));
    try {
      const res = await apiPost('/api/metadata/restore', {});
      if (res?.ok) {
        setStatusMsg(`${t('guide.restoredLabel', 'Restaurado')}: ${res.restored?.credits ?? 0} ${t('common.credits', 'créditos')}, ${res.restored?.artists ?? 0} ${t('common.artists', 'artistas')} ✓`);
      } else {
        setStatusMsg(res?.error || t('guide.snapshotNotFound', 'No se encontró snapshot.'));
      }
    } catch {
      setStatusMsg(t('guide.restoreError', 'Error al restaurar snapshot.'));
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
            <BookOpen className="w-3.5 h-3.5" /> {t('guide.openWiki', 'Abrir Wiki y FAQs completas')}
          </a>
          <a
            href="https://fbarberis.github.io/sonora/onboarding.html"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            {t('guide.watchVideos', 'Ver videos tutoriales (5 idiomas)')}
          </a>
        </div>
      </div>

      {/* Quick actions */}
      <div className="flex flex-wrap gap-2.5">
        <button
          onClick={() => setOnboardingOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
        >
          <Compass className="w-4 h-4" /> {t('guide.reopenWizard', 'Reabrir asistente de inicio')}
        </button>
        <a
          href="/api/companion/download"
          className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-semibold"
        >
          <Download className="w-4 h-4 text-accent" /> {t('guide.downloadApk', 'Descargar APK Android')}
        </a>
        <button
          onClick={handleSnapshot}
          className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
        >
          <Save className="w-4 h-4 text-highq" /> {t('guide.saveSnapshot', 'Guardar snapshot')}
        </button>
        <button
          onClick={handleRestore}
          className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
        >
          <RotateCcw className="w-4 h-4 text-lossless" /> {t('guide.restoreSnapshot', 'Restaurar snapshot')}
        </button>
      </div>
      {statusMsg && <div className="text-xs text-highq font-medium">{statusMsg}</div>}

      {/* Architecture */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">{t('guide.howItWorks', 'Cómo funciona Sonora')}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-1.5">
            <Radio className="w-5 h-5 text-accent" />
            <div className="font-semibold text-sm">Sonora Core</div>
            <p className="text-secondary leading-relaxed">{t('guide.coreDesc', 'Indexa tu música, enriquece metadatos y sincroniza todo en vivo con tus clientes.')}</p>
          </div>
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-1.5">
            <MonitorSpeaker className="w-5 h-5 text-lossless" />
            <div className="font-semibold text-sm">PC WASAPI</div>
            <p className="text-secondary leading-relaxed">{t('guide.wasapiDesc', 'Audio exclusivo directo a tu DAC USB (buffer WASAPI nativo, 0 underruns, formato Auto nativo).')}</p>
          </div>
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-1.5">
            <Smartphone className="w-5 h-5 text-highq" />
            <div className="font-semibold text-sm">Android Bit-Perfect</div>
            <p className="text-secondary leading-relaxed">{t('guide.androidDesc', 'App nativa con soporte Android 14+ MIXER_BEHAVIOR_BIT_PERFECT para DACs USB-C.')}</p>
          </div>
          <div className="bg-panel border border-border/50 rounded-xl p-4 space-y-1.5">
            <Sparkles className="w-5 h-5 text-enhanced" />
            <div className="font-semibold text-sm">Sonora Bridge</div>
            <p className="text-secondary leading-relaxed">{t('guide.bridgeDesc', 'Convierte cualquier Raspberry Pi, Linux o macOS en una zona lossless multi-room.')}</p>
          </div>
        </div>
      </section>

      {/* Signal Path */}
      <section className="space-y-4">
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">{t('guide.signalPathTitle', 'Entendiendo tu Signal Path veraz')}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="flex items-start gap-3 bg-panel border border-border/50 rounded-xl p-4">
            <span className="w-3 h-3 rounded-full bg-lossless shrink-0 mt-1" />
            <div>
              <div className="font-semibold text-lossless">Lossless (Bit-Perfect)</div>
              <p className="text-secondary leading-relaxed mt-0.5">{t('guide.spLosslessDesc', 'El archivo original llega intacto a tu DAC sin resampling, sin DSP y con volumen al 100%.')}</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-panel border border-border/50 rounded-xl p-4">
            <span className="w-3 h-3 rounded-full bg-enhanced shrink-0 mt-1" />
            <div>
              <div className="font-semibold text-enhanced">{t('guide.spEnhancedTitle', 'Enhanced (DSP / Volumen)')}</div>
              <p className="text-secondary leading-relaxed mt-0.5">{t('guide.spEnhancedDesc', 'Se aplicó MUSE DSP (EQ paramétrico, crossfeed, nivelación) o volumen digital por software.')}</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-panel border border-border/50 rounded-xl p-4">
            <span className="w-3 h-3 rounded-full bg-highq shrink-0 mt-1" />
            <div>
              <div className="font-semibold text-highq">{t('guide.spHighQTitle', 'High Quality (Conversión)')}</div>
              <p className="text-secondary leading-relaxed mt-0.5">{t('guide.spHighQDesc', 'Conversión DSD→PCM, resampling por límite del DAC o modo compartido de Windows.')}</p>
            </div>
          </div>
          <div className="flex items-start gap-3 bg-panel border border-border/50 rounded-xl p-4">
            <span className="w-3 h-3 rounded-full bg-lowq shrink-0 mt-1" />
            <div>
              <div className="font-semibold text-lowq">Low Quality</div>
              <p className="text-secondary leading-relaxed mt-0.5">{t('guide.spLowQDesc', 'Fuente con pérdida de bajo bitrate (< 192 kbps).')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Metadata Graph */}
      <section className="space-y-3">
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold flex items-center gap-2">
          <Users className="w-5 h-5 text-accent" /> {t('guide.crossMetaTitle', 'Metadatos cruzados y Focus')}
        </h2>
        <p className="text-sm text-secondary leading-relaxed">
          {t('guide.crossMetaDesc', 'Entrá a cualquier álbum y hacé clic en el sello discográfico, un compositor, un productor o un género para descubrir todo lo relacionado en tu biblioteca. Guardá combinaciones en Focus como Bookmarks para volver en un toque.')}
        </p>
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => navigate({ view: 'explore' })}
            className="px-4 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            {t('guide.exploreCreditsBtn', 'Explorar Créditos y Sellos')}
          </button>
          <button
            onClick={() => navigate({ view: 'albums' })}
            className="px-4 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
          >
            {t('guide.goAlbumsFocusBtn', 'Ir a Álbumes y Focus')}
          </button>
        </div>
      </section>

      {/* Continuity Guarantee */}
      <section className="bg-accent/10 border border-accent/30 rounded-2xl p-6 space-y-2">
        <div className="flex items-center gap-2 text-primary font-semibold text-base">
          <ShieldCheck className="w-5 h-5 text-accent" /> {t('guide.continuityTitle', 'Garantía de Continuidad Perpetua (GPL-3.0)')}
        </div>
        <p className="text-sm text-secondary leading-relaxed">
          {t('guide.continuityBody', 'Tu biblioteca, tus reseñas, créditos, letras y backups (data/sonora.db y data/enrichment_snapshot.json) viven siempre en tu propio equipo, sin DRM ni bloqueo en la nube.')}{' '}
          <strong className="text-primary">{t('guide.continuityStrong', 'Si el proyecto alguna vez se queda sin soporte oficial, será publicado con código abierto bajo licencia gratuita para uso particular.')}</strong>
        </p>
        <div className="flex flex-wrap gap-2 pt-2 text-xs">
          <button
            type="button"
            onClick={() => setDonateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white font-semibold"
          >
            <Heart className="w-3.5 h-3.5" /> {t('guide.supportSonora', 'Apoyar a Sonora')}
          </button>
          <a
            href="https://github.com/fbarberis/sonora"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-panel border border-border hover:border-accent font-medium"
          >
            {t('guide.viewOnGithub', 'Ver en GitHub')}
          </a>
        </div>
      </section>

      <DonateModal open={donateOpen} onClose={() => setDonateOpen(false)} />
    </div>
  );
};
