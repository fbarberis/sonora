import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Heart, ShieldCheck, Star, X } from 'lucide-react';
import { apiGet } from '../api';
import { useI18n } from '../i18n/useI18n';

interface DonationWallet {
  network: string;
  address: string;
}

interface DonationChannel {
  enabled: boolean;
  label: string;
  description?: string;
  cta?: string;
  url?: string;
  alias?: string;
  cvu?: string;
  username?: string;
  wallets?: DonationWallet[];
}

interface DonationsConfig {
  projectUrl?: string;
  fundingPageUrl?: string;
  continuityGuarantee?: string;
  fallbackNote?: string;
  channels: Record<string, DonationChannel>;
}

interface DonateModalProps {
  open: boolean;
  onClose: () => void;
}

const CHANNEL_ORDER = ['kofi', 'cafecito', 'mercadopago', 'github_sponsors', 'crypto'];

export const DonateModal: React.FC<DonateModalProps> = ({ open, onClose }) => {
  const { t } = useI18n();
  const [config, setConfig] = useState<DonationsConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    apiGet('/api/donations')
      .then((data) => setConfig(data as DonationsConfig))
      .catch(() => setConfig(null))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const activeChannels = config?.channels
    ? CHANNEL_ORDER.map((key) => ({ key, ch: config.channels[key] })).filter(
        (item): item is { key: string; ch: DonationChannel } => Boolean(item.ch && item.ch.enabled)
      )
    : [];

  const projectUrl = config?.projectUrl || 'https://github.com/fbarberis/sonora';
  const guarantee =
    config?.continuityGuarantee ||
    'Si el proyecto alguna vez se queda sin soporte oficial, será publicado en código abierto con licencia gratuita para uso particular.';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('donate.title', 'Apoyar a Sonora')}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-card border border-border rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/50 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-accent">
              <Heart className="w-4 h-4" /> Sostenido por la comunidad
            </div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">Apoyar a Sonora</h2>
            <p className="text-xs text-secondary max-w-xl leading-relaxed">
              Sonora es 100% gratuito, sin funciones bloqueadas ni suscripciones. Si te ahorra licencias y te gusta la experiencia, cualquier aporte voluntario sostiene el desarrollo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close', 'Cerrar')}
            className="w-9 h-9 rounded-full bg-panel hover:bg-elevated border border-border flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="text-xs text-secondary py-6 text-center">Cargando canales de donación...</div>
        ) : activeChannels.length === 0 ? (
          <div className="bg-panel border border-border/60 rounded-xl p-5 space-y-3">
            <div className="text-sm font-semibold">{t('donate.comingSoonTitle', 'Próximamente canales directos')}</div>
            <p className="text-xs text-secondary leading-relaxed">
              {config?.fallbackNote ||
                'Estamos terminando de habilitar las cuentas oficiales de donación. Mientras tanto, dejar una estrella en GitHub, reportar un bug o compartir Sonora ayuda muchísimo.'}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={projectUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
              >
                <Star className="w-3.5 h-3.5" /> Dejar una estrella en GitHub
              </a>
              <a
                href={`${projectUrl}/issues/new`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-card hover:bg-elevated border border-border text-xs font-medium"
              >
                Sugerir una mejora <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activeChannels.map(({ key, ch }, idx) => {
              const wallets =
                key === 'crypto' && Array.isArray(ch.wallets)
                  ? ch.wallets.filter((w) => w?.address?.trim())
                  : [];
              return (
                <div
                  key={key}
                  className={`bg-panel border border-border/60 rounded-xl p-4 flex flex-col gap-2.5 ${
                    wallets.length > 0 ? 'sm:col-span-2' : ''
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{ch.label || key}</div>
                    {ch.description && (
                      <p className="text-xs text-secondary mt-0.5 leading-relaxed">{ch.description}</p>
                    )}
                  </div>

                  {key === 'mercadopago' && (ch.alias || ch.cvu) && (
                    <div className="space-y-2">
                      {ch.alias && (
                        <div className="flex items-center justify-between gap-2 bg-card border border-border/60 rounded-lg px-3 py-2">
                          <div className="min-w-0">
                            <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">Alias</div>
                            <code className="text-xs font-mono text-primary truncate block">{ch.alias}</code>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(`${key}-alias`, ch.alias!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-elevated hover:bg-accent hover:text-white border border-border text-[11px] font-medium shrink-0"
                          >
                            {copiedKey === `${key}-alias` ? (
                              <>
                                <Check className="w-3 h-3" /> Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copiar
                              </>
                            )}
                          </button>
                        </div>
                      )}
                      {ch.cvu && (
                        <div className="flex items-center justify-between gap-2 bg-card border border-border/60 rounded-lg px-3 py-2">
                          <div className="min-w-0">
                            <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">CVU</div>
                            <code className="text-xs font-mono text-primary truncate block">{ch.cvu}</code>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(`${key}-cvu`, ch.cvu!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-elevated hover:bg-accent hover:text-white border border-border text-[11px] font-medium shrink-0"
                          >
                            {copiedKey === `${key}-cvu` ? (
                              <>
                                <Check className="w-3 h-3" /> Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copiar
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {wallets.length > 0 && (
                    <div className="space-y-2">
                      {wallets.map((w) => {
                        const wKey = `crypto-${w.network}`;
                        return (
                          <div
                            key={w.network}
                            className="flex items-center justify-between gap-2 bg-card border border-border/60 rounded-lg px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="text-[10px] uppercase tracking-wider text-secondary font-semibold">
                                {w.network}
                              </div>
                              <code className="text-xs font-mono text-primary truncate block">{w.address}</code>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyText(wKey, w.address)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-elevated hover:bg-accent hover:text-white border border-border text-[11px] font-medium shrink-0"
                            >
                              {copiedKey === wKey ? (
                                <>
                                  <Check className="w-3 h-3" /> Copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" /> Copiar
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {ch.url && (
                    <div className="pt-1 mt-auto">
                      <a
                        href={ch.url}
                        target="_blank"
                        rel="noreferrer"
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold ${
                          idx === 0
                            ? 'bg-accent hover:bg-accent-hover text-white'
                            : 'bg-card hover:bg-elevated border border-border text-primary'
                        }`}
                      >
                        {ch.cta || 'Apoyar'} <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="bg-accent/10 border border-accent/30 rounded-xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <ShieldCheck className="w-4 h-4 text-accent" /> {t('donate.continuityHeading', 'Garantía de Continuidad Perpetua (GPL-3.0)')}
          </div>
          <p className="text-[11px] text-secondary leading-relaxed">{guarantee}</p>
        </div>
      </div>
    </div>
  );
};
