import React from 'react';
import { SignalPathReport } from '../types';
import { Sparkles, X } from 'lucide-react';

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
  if (!report) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/60 md:bg-transparent md:pointer-events-none flex items-end md:block"
      onClick={onClose}
    >
      <div
        className="w-full md:w-80 md:absolute md:bottom-20 md:left-4 md:pointer-events-auto bg-panel border border-border rounded-t-2xl md:rounded-xl shadow-2xl p-5 md:p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[82dvh] overflow-y-auto"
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

        <button
          onClick={() => {
            onClose();
            onOpenDsp();
          }}
          className="w-full mt-2 py-2.5 min-h-[44px] text-xs font-semibold rounded-xl bg-card hover:bg-elevated border border-border text-primary transition"
        >
          Abrir MUSE DSP
        </button>
      </div>
    </div>
  );
};
