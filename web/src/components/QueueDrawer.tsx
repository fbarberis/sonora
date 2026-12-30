import React from 'react';
import { Radio, ThumbsUp, ThumbsDown, Trash2, X, Maximize2 } from 'lucide-react';
import { ZoneState, formatTime } from '../types';
import { apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Artwork } from './Artwork';
import { useI18n } from '../i18n/useI18n';
import { requestConfirm } from './PromptModal';
import { Dialog } from './Dialog';

export const QueueDrawer: React.FC<{
  zone: ZoneState;
  onJump: (index: number) => void;
  onToggleRadio: (enabled: boolean) => void;
  onClear: () => void;
  onClose: () => void;
}> = ({ zone, onJump, onToggleRadio, onClear, onClose }) => {
  const { navigate } = useSonoraStore();
  const { t } = useI18n();
  const feedback = (trackId: number, liked: boolean) => {
    apiPost('/api/radio/feedback', { trackId, liked }).catch(() => {});
  };

  return (
    <Dialog
      onClose={onClose}
      ariaLabel={t('queue.drawerTitle', 'Cola de reproducción')}
      overlayClassName="fixed inset-0 z-40 bg-black/35 flex justify-end"
      className="w-96 max-w-[92vw] h-[calc(100dvh-5rem)] bg-panel border-l border-border shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-border">
        <div>
          <div className="text-sm font-semibold">{t('queue.drawerTitle', 'Cola de reproducción')}</div>
          <div className="text-[11px] text-secondary">{zone.queue.length} {t('common.tracks', 'tracks')} · {zone.name}</div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              navigate({ view: 'queue' });
              onClose();
            }}
            aria-label={t('queue.openFullQueue', 'Ver Cola / Now Playing completa')}
            title={t('queue.openFullQueue', 'Ver Cola / Now Playing completa')}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-secondary hover:text-primary hover:bg-card"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            onClick={async () => {
              const ok = await requestConfirm({
                title: t('queue.clearQueue', 'Limpiar cola'),
                message: t('queue.clearConfirm', 'Se quitarán todas las pistas de la cola actual.'),
                confirmLabel: t('queue.clearQueue', 'Limpiar cola'),
                danger: true,
              });
              if (ok) onClear();
            }}
            aria-label={t('queue.clearQueue', 'Limpiar cola')}
            title={t('queue.clearQueue', 'Limpiar cola')}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-secondary hover:text-lowq hover:bg-card"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            aria-label={t('common.close', 'Cerrar')}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-secondary hover:text-primary hover:bg-card"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sonora Radio Switch */}
      <div className="px-4 py-3 bg-card/60 border-b border-border/60 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Radio className={`w-4 h-4 ${zone.radioEnabled ? 'text-accent' : 'text-secondary'}`} />
          <div>
            <div className="text-xs font-semibold">Sonora Radio</div>
            <div className="text-[10px] text-secondary">{t('queue.radioAutoHint', 'Selección automática similar al terminar')}</div>
          </div>
        </div>
        <button
          onClick={() => onToggleRadio(!zone.radioEnabled)}
          className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition ${
            zone.radioEnabled ? 'bg-accent text-white' : 'bg-panel text-secondary border border-border'
          }`}
        >
          {zone.radioEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {zone.queue.map((t, idx) => {
          const isCurrent = idx === zone.queueIndex;
          return (
            <div
              key={`${t.id}-${idx}`}
              className={`flex items-center gap-2.5 p-2 rounded-lg transition group ${
                isCurrent ? 'bg-accent/15 border border-accent/40' : 'hover:bg-card'
              }`}
            >
              <button onClick={() => onJump(idx)} className="w-10 h-10 shrink-0">
                <Artwork src={t.cover_path} alt={t.title} />
              </button>
              <button onClick={() => onJump(idx)} className="min-w-0 flex-1 text-left">
                <div className={`text-xs font-medium truncate ${isCurrent ? 'text-accent' : 'text-primary'}`}>
                  {t.title}
                </div>
                <div className="text-[11px] text-secondary truncate">{t.artist_name}</div>
              </button>
              <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition">
                <button
                  onClick={() => feedback(t.id, true)}
                  aria-label="Like for Radio"
                  title="Me gusta para Radio"
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-secondary hover:text-highq hover:bg-panel"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => feedback(t.id, false)}
                  aria-label="Less like this"
                  title="Menos como esto"
                  className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-secondary hover:text-lowq hover:bg-panel"
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-[10px] font-mono text-secondary w-9 text-right">{formatTime(t.duration_sec)}</span>
            </div>
          );
        })}
        {zone.queue.length === 0 && (
          <div className="text-center text-xs text-secondary py-12">{t('queue.emptyDrawer', 'Tu cola está vacía.')}</div>
        )}
      </div>
    </Dialog>
  );
};
