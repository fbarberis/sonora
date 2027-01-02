import React, { useEffect } from 'react';
import { SignalPathReport } from '../types';
import { Sparkles, X, Download } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';

const DOT_COLORS: Record<string, string> = {
  lossless: '#9797F6',
  enhanced: '#5D9CE0',
  high_quality: '#57C6B9',
  low_quality: '#C9544B',
};

export const SignalPathPopover: React.FC<{
  report: SignalPathReport | null;
  onClose: () => void;
  onOpenDsp: () => void;
}> = ({ report, onClose, onOpenDsp }) => {
  const { t } = useI18n();
  useEffect(() => {
    if (!report) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [report, onClose]);

  if (!report) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/60 md:bg-black/20 flex items-end md:block"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Signal Path"
        className="w-full md:w-80 md:absolute md:bottom-20 md:left-4 bg-panel border border-border rounded-t-2xl md:rounded-xl shadow-2xl p-5 md:p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[82dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-border/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-5 h-5 md:w-4 md:h-4 shrink-0" style={{ color: report.color }} />
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider text-secondary font-semibold">Signal Path</div>
              <div className="text-base md:text-sm font-semibold leading-tight" style={{ color: report.color }}>
                {report.label}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Signal Path"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-secondary hover:text-primary hover:bg-card"
          >
            <X className="w-5 h-5 md:w-4 md:h-4" />
          </button>
        </div>

        <div className="space-y-0">
          {report.stages.map((st, idx) => {
            const color = DOT_COLORS[st.quality] || '#9797F6';
            const isLast = idx === report.stages.length - 1;
            return (
              <div key={idx} className="flex gap-3 relative pb-4">
                {!isLast && (
                  <div
                    className="absolute left-[6px] top-4 bottom-0 w-[2px]"
                    style={{ backgroundColor: color, opacity: 0.4 }}
                  />
                )}
                <div
                  className="w-3.5 h-3.5 rounded-full shrink-0 mt-0.5 border-2 border-panel z-10"
                  style={{ backgroundColor: color }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-primary leading-tight break-words">{st.title}</div>
                  <div className="text-[11px] text-secondary leading-snug break-words mt-0.5">{st.subtitle}</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-2 mt-2">
          <button
            onClick={() => {
              const canvas = document.createElement('canvas');
              canvas.width = 960;
              canvas.height = 540;
              const ctx = canvas.getContext('2d');
              if (!ctx) return;

              const bg = ctx.createLinearGradient(0, 0, 960, 540);
              bg.addColorStop(0, '#0f1018');
              bg.addColorStop(1, '#1a1c2a');
              ctx.fillStyle = bg;
              ctx.fillRect(0, 0, 960, 540);

              ctx.strokeStyle = 'rgba(255,255,255,0.12)';
              ctx.lineWidth = 2;
              ctx.strokeRect(28, 28, 904, 484);

              ctx.fillStyle = '#9ca3af';
              ctx.font = '600 18px sans-serif';
              ctx.fillText('SONORA HI-FI SIGNAL PATH', 64, 78);

              ctx.fillStyle = report.color;
              ctx.font = '700 42px sans-serif';
              ctx.fillText(report.label, 64, 130);

              let y = 195;
              const maxStages = report.stages.slice(0, 5);
              maxStages.forEach((st, idx) => {
                const c = DOT_COLORS[st.quality] || '#9797F6';
                if (idx < maxStages.length - 1) {
                  ctx.strokeStyle = c;
                  ctx.globalAlpha = 0.35;
                  ctx.lineWidth = 3;
                  ctx.beginPath();
                  ctx.moveTo(76, y + 10);
                  ctx.lineTo(76, y + 58);
                  ctx.stroke();
                  ctx.globalAlpha = 1;
                }
                ctx.fillStyle = c;
                ctx.beginPath();
                ctx.arc(76, y, 10, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#f8fafc';
                ctx.font = '600 22px sans-serif';
                ctx.fillText(st.title.slice(0, 54), 108, y - 2);

                ctx.fillStyle = '#a1a1aa';
                ctx.font = '400 16px sans-serif';
                ctx.fillText(st.subtitle.slice(0, 72), 108, y + 22);
                y += 64;
              });

              ctx.fillStyle = '#71717a';
              ctx.font = '500 14px monospace';
              ctx.fillText('github.com/fbarberis/sonora · Bit-Perfect Local-First Audio', 64, 492);

              const link = document.createElement('a');
              link.download = 'sonora-signal-path.png';
              link.href = canvas.toDataURL('image/png');
              link.click();
            }}
            className="w-full py-2 min-h-[40px] flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl bg-accent/15 hover:bg-accent/25 border border-accent/40 text-accent transition"
          >
            <Download className="w-3.5 h-3.5" /> {t('signalPath.downloadCard', 'Descargar Tarjeta Hi-Fi (.png)')}
          </button>
          <button
            onClick={() => {
              onClose();
              onOpenDsp();
            }}
            className="w-full py-2.5 min-h-[44px] text-xs font-semibold rounded-xl bg-card hover:bg-elevated border border-border text-primary transition"
          >
            Abrir MUSE DSP
          </button>
        </div>
      </div>
    </div>
  );
};
