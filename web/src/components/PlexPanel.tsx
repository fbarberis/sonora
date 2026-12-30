import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, RefreshCw, Trash2, ExternalLink, Loader2, Server } from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api';
import { useI18n } from '../i18n/useI18n';
import { requestConfirm } from './PromptModal';
import { formatDateTime } from '../utils/formatDate';

export const PlexPanel: React.FC = () => {
  const { t } = useI18n();
  const [status, setStatus] = useState<any>(null);
  const [url, setUrl] = useState('http://127.0.0.1:32400');
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [pinInfo, setPinInfo] = useState<{ id: number; code: string; authUrl: string } | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const pollRef = useRef<number | null>(null);

  const loadStatus = async () => {
    const st = await apiGet('/api/plex/status').catch(() => null);
    if (!st) return;
    setStatus(st);
    if (st.url) setUrl(st.url);
  };

  useEffect(() => {
    loadStatus();
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const flash = (kind: 'ok' | 'err', text: string) => {
    setMessage({ kind, text });
    window.setTimeout(() => setMessage(null), 5000);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, string> = { url: url.trim() };
      if (token.trim()) payload.token = token.trim();
      const res = await apiPost('/api/plex/config', payload);
      setToken('');
      if (res.connected) {
        flash('ok', `${t('plex.connectedTo', 'Conectado a')} ${res.serverName || 'Plex Media Server'}`);
      } else {
        flash('err', res.error || t('plex.connectFailed', 'No se pudo conectar con Plex'));
      }
      await loadStatus();
    } catch (err: any) {
      flash('err', err?.message || t('plex.connectFailed', 'No se pudo conectar con Plex'));
    } finally {
      setSaving(false);
    }
  };

  const startPinAuth = async () => {
    try {
      const pin = await apiPost('/api/plex/pin', {});
      setPinInfo(pin);
      window.open(pin.authUrl, '_blank', 'noopener,noreferrer');
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        try {
          const check = await apiGet(`/api/plex/pin/${pin.id}`);
          if (check.authenticated) {
            if (pollRef.current) window.clearInterval(pollRef.current);
            pollRef.current = null;
            setPinInfo(null);
            flash('ok', t('plex.pinLinked', 'Cuenta de Plex vinculada correctamente.'));
            await loadStatus();
          }
        } catch {
          // keep polling briefly
        }
      }, 2500);
    } catch (err: any) {
      flash('err', err?.message || t('plex.pinError', 'Error iniciando login con Plex.tv'));
    }
  };

  const handleSync = async (sectionKey?: string) => {
    setSyncing(true);
    try {
      const res = await apiPost('/api/plex/sync', sectionKey ? { sectionKey } : {});
      flash(
        'ok',
        `${t('plex.synced', 'Sincronizado')}: ${res.albums} ${t('common.albums', 'álbumes')}, ${res.tracks} tracks, ${res.playlists} playlists.`
      );
      await loadStatus();
    } catch (err: any) {
      flash('err', err?.message || t('plex.syncFailed', 'Error sincronizando biblioteca de Plex'));
    } finally {
      setSyncing(false);
    }
  };

  const handleRemove = async () => {
    const count = status?.counts?.albums || 0;
    const ok = await requestConfirm({
      title: t('plex.removeBtn', 'Quitar de biblioteca'),
      message: `${t('plex.removeConfirm', 'Se quitarán los álbumes importados de Plex de Sonora')} (${count}). Tu servidor Plex no se modifica.`,
      confirmLabel: t('plex.removeBtn', 'Quitar de biblioteca'),
      danger: true,
    });
    if (!ok) return;
    setRemoving(true);
    try {
      const res = await apiDelete('/api/plex/library');
      flash('ok', `${t('plex.removed', 'Biblioteca Plex eliminada')}: ${res.removedAlbums} ${t('common.albums', 'álbumes')}`);
      await loadStatus();
    } catch (err: any) {
      flash('err', err?.message || 'Error');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="bg-card/70 border border-border/60 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
            <Server className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <div className="font-semibold text-sm">{t('plex.title', 'Plex Music Library')}</div>
            <div className="text-xs text-secondary max-w-xl leading-relaxed">
              {t(
                'plex.subtitle',
                'Importa tus álbumes, artistas, tracks y playlists de Plex a la biblioteca unificada de Sonora con reproducción bit-perfect directa.'
              )}
            </div>
          </div>
        </div>
        {status?.connected ? (
          <span className="flex items-center gap-1.5 text-xs font-semibold text-highq">
            <CheckCircle2 className="w-4 h-4" />
            {status.serverName || 'Connected'}
          </span>
        ) : status?.localDetected?.found ? (
          <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <AlertCircle className="w-4 h-4" />
            {t('plex.localFound', 'Plex detectado en 127.0.0.1:32400')}
          </span>
        ) : (
          <span className="text-xs text-secondary">{t('plex.notConnected', 'Sin conectar')}</span>
        )}
      </div>

      {message && (
        <div
          className={`text-xs px-4 py-2.5 rounded-xl border ${
            message.kind === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="bg-card border border-border/60 rounded-2xl p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-secondary">{t('plex.serverUrl', 'URL del servidor Plex')}</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="http://127.0.0.1:32400"
              className="w-full bg-panel border border-border rounded-lg px-3 py-2 font-mono text-primary outline-none focus:border-accent"
            />
          </label>
          <label className="space-y-1">
            <span className="text-secondary">
              X-Plex-Token {status?.tokenConfigured ? `(${t('plex.tokenSaved', 'guardado')})` : ''}
            </span>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={status?.tokenConfigured ? '••••••••••••' : t('plex.tokenPlaceholder', 'Pegá tu X-Plex-Token o usá Plex.tv')}
              className="w-full bg-panel border border-border rounded-lg px-3 py-2 font-mono text-primary outline-none focus:border-accent"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white font-semibold"
          >
            {saving ? t('common.saving', 'Guardando...') : t('plex.testSave', 'Guardar y probar')}
          </button>
          <button
            onClick={startPinAuth}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-semibold"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {t('plex.signInBtn', 'Iniciar sesión con Plex.tv')}
          </button>
        </div>

        {pinInfo && (
          <div className="bg-amber-500/10 border border-amber-400/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-amber-200">
                {t('plex.pinWaiting', 'Esperando autorización en Plex.tv...')}
              </div>
              <div className="text-[11px] text-secondary">
                {t('plex.pinCode', 'Código')}: <span className="font-mono text-primary">{pinInfo.code}</span>
              </div>
            </div>
            <a
              href={pinInfo.authUrl}
              target="_blank"
              rel="noreferrer"
              className="text-amber-300 underline font-medium"
            >
              {t('plex.openAuth', 'Abrir ventana de Plex')}
            </a>
          </div>
        )}
      </div>

      {status?.connected && (
        <div className="bg-card border border-border/60 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">{t('plex.syncTitle', 'Sincronización unificada')}</div>
              <div className="text-xs text-secondary">
                {status.counts?.albums || 0} {t('common.albums', 'álbumes')} · {status.counts?.tracks || 0} tracks ·{' '}
                {status.counts?.playlists || 0} playlists
                {status.lastSync ? ` · ${formatDateTime(status.lastSync)}` : ''}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleSync()}
                disabled={syncing}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold"
              >
                {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                {syncing ? t('plex.syncing', 'Sincronizando...') : t('plex.syncBtn', 'Sincronizar ahora')}
              </button>
              {(status.counts?.tracks || 0) > 0 && (
                <button
                  onClick={handleRemove}
                  disabled={removing}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-panel hover:bg-red-500/15 border border-border text-xs text-secondary hover:text-red-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('plex.removeBtn', 'Quitar de biblioteca')}
                </button>
              )}
            </div>
          </div>

          {Array.isArray(status.musicSections) && status.musicSections.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {status.musicSections.map((sec: any) => (
                <button
                  key={sec.key}
                  onClick={() => handleSync(sec.key)}
                  disabled={syncing}
                  className="px-3 py-1.5 rounded-full bg-panel hover:bg-elevated border border-border text-[11px] font-medium"
                >
                  {t('plex.syncSection', 'Sincronizar')}: {sec.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
