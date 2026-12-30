import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Tv, Copy, Check, ExternalLink, Loader2 } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useSonoraStore } from '../store';
import { useI18n } from '../i18n/useI18n';
import { Dialog } from './Dialog';
import { openExternal } from '../utils/openExternal';

export const DisplayCastModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { activeZoneId } = useSonoraStore();
  const { t } = useI18n();
  const [info, setInfo] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [castingId, setCastingId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null);

  useEffect(() => {
    apiGet('/api/display/info').then(setInfo).catch(() => {});
  }, []);

  const displayUrl = info?.displayUrl
    ? `${info.displayUrl}?zone=${encodeURIComponent(activeZoneId || 'wasapi-default')}`
    : `${window.location.origin}/display?zone=${encodeURIComponent(activeZoneId || 'wasapi-default')}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(displayUrl, { width: 160, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [displayUrl]);

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(displayUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const castToDevice = async (targetZoneId: string, name: string) => {
    setCastingId(targetZoneId);
    setStatusMsg(null);
    try {
      const res = await apiPost('/api/display/cast', {
        targetZoneId,
        sourceZoneId: activeZoneId || 'wasapi-default',
      });
      if (res?.ok) {
        setStatusMsg({ kind: 'ok', text: `${t('display.castSent', 'Display enviado a')} ${name} (DashCast).` });
      } else {
        setStatusMsg({
          kind: 'warn',
          text: t('display.castFallback', 'Este dispositivo no soporta DashCast web receiver. Abrí la URL en el navegador de tu TV o tablet:'),
        });
      }
    } catch (err: any) {
      setStatusMsg({
        kind: 'warn',
        text: err?.message || t('display.castFallback', 'No se pudo lanzar en este Chromecast. Usá la URL directa.'),
      });
    } finally {
      setCastingId(null);
    }
  };

  return (
    <Dialog
      onClose={onClose}
      ariaLabel={t('display.title', 'Enviar a Pantalla / TV')}
      overlayClassName="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      className="bg-panel border border-border rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent/15 border border-accent/30 flex items-center justify-center">
            <Tv className="w-5 h-5 text-accent" />
          </div>
          <div>
            <h2 className="font-editorial text-2xl font-semibold leading-none">{t('display.title', 'Enviar a Pantalla / TV')}</h2>
            <p className="text-xs text-secondary mt-1">
              {t('display.subtitle', 'Mostrá Now Playing a pantalla completa con foto del artista, waveform y letras.')}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label={t('common.close', 'Cerrar')}
          className="p-2 rounded-lg text-secondary hover:text-primary hover:bg-card"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* URL + Offline Local QR */}
      <div className="bg-card/70 border border-border/60 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="QR Display"
            className="w-28 h-28 rounded-lg bg-white p-1.5 shrink-0"
          />
        ) : (
          <div className="w-28 h-28 rounded-lg bg-panel border border-border flex items-center justify-center text-[10px] text-secondary shrink-0">
            QR...
          </div>
        )}
        <div className="flex-1 min-w-0 space-y-2.5 w-full">
          <div className="text-xs font-semibold">{t('display.openAnywhere', 'Abrir en Smart TV, tablet o monitor')}</div>
          <div className="bg-panel border border-border rounded-lg px-3 py-2 text-[11px] font-mono truncate select-all">
            {displayUrl}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={copyUrl}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-panel hover:bg-elevated border border-border text-xs font-medium"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-highq" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t('display.copied', 'Copiado') : t('display.copyUrl', 'Copiar URL')}
            </button>
            <button
              onClick={() => openExternal(displayUrl)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t('display.openBtn', 'Abrir Display')}
            </button>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`text-xs px-3.5 py-2.5 rounded-xl border ${
            statusMsg.kind === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-amber-500/10 border-amber-400/30 text-amber-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Discovered Chromecast TVs */}
      <div className="space-y-2">
        <div className="text-[11px] uppercase tracking-wider font-semibold text-secondary">
          {t('display.castDevices', 'Dispositivos Chromecast / TV detectados')}
        </div>
        {(info?.castDevices || []).length === 0 ? (
          <div className="text-xs text-secondary bg-card/40 border border-dashed border-border rounded-xl p-4 text-center">
            {t('display.noDevices', 'No se detectaron dispositivos Chromecast en la red.')}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {(info.castDevices || []).map((dev: any) => (
              <div
                key={dev.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-card border border-border/50"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{dev.name}</div>
                  <div className="text-[10px] font-mono text-secondary">{dev.host}</div>
                </div>
                <button
                  onClick={() => castToDevice(dev.id, dev.name)}
                  disabled={castingId === dev.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-[11px] font-semibold shrink-0"
                >
                  {castingId === dev.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Tv className="w-3 h-3" />}
                  {t('display.castBtn', 'Enviar Display')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
};
