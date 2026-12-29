import React from 'react';
import { Radio, ThumbsUp, ThumbsDown, Trash2, X, Maximize2 } from 'lucide-react';
import { ZoneState, formatTime } from '../types';
import { apiPost } from '../api';
import { useSonoraStore } from '../store';
import { Artwork } from './Artwork';
import { useI18n } from '../i18n/useI18n';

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
    <div className="fixed top-0 right-0 bottom-20 w-96 max-w-[92vw] z-40 bg-panel border-l border-border shadow-2xl flex flex-col">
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
            title={t('queue.openFullQueue', 'Ver Cola / Now Playing completa')}
            className="p-1.5 text-secondary hover:text-primary"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button onClick={onClear} title={t('queue.clearQueue', 'Limpiar cola')} className="p-1.5 text-secondary hover:text-primary">
            <Trash2 className="w-4 h-4" />
          </button>
          <button onClick={onClose} className="p-1.5 text-secondary hover:text-primary">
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
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                <button
                  onClick={() => feedback(t.id, true)}
                  title="Me gusta para Radio"
                  className="p-1 text-secondary hover:text-highq"
                >
                  <ThumbsUp className="w-3 h-3" />
                </button>
                <button
                  onClick={() => feedback(t.id, false)}
                  title="Menos como esto"
                  className="p-1 text-secondary hover:text-lowq"
                >
                  <ThumbsDown className="w-3 h-3" />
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
    </div>
  );
};
