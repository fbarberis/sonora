import React, { useMemo } from 'react';

interface Props {
  peaksJson?: string | null;
  positionSec: number;
  durationSec: number;
  onSeek?: (sec: number) => void;
  height?: number;
  interactive?: boolean;
}

export const WaveformScrubber: React.FC<Props> = ({
  peaksJson,
  positionSec,
  durationSec,
  onSeek,
  height,
  interactive = true,
}) => {
  const peaks = useMemo<number[]>(() => {
    if (peaksJson) {
      try {
        const parsed = JSON.parse(peaksJson);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {
        // fallback below
      }
    }
    return Array.from({ length: 120 }, (_, i) => {
      const v = Math.abs(Math.sin(i * 0.23) * 0.5 + Math.cos(i * 0.07) * 0.3 + Math.sin(i * 0.51) * 0.2);
      return Math.max(0.14, Math.min(0.95, v));
    });
  }, [peaksJson]);

  const progress = durationSec > 0 ? Math.max(0, Math.min(1, positionSec / durationSec)) : 0;
  const canSeek = interactive && typeof onSeek === 'function' && durationSec > 0;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek!(pct * durationSec);
  };

  return (
    <div
      onClick={canSeek ? handleClick : undefined}
      role={canSeek ? 'slider' : 'progressbar'}
      aria-label="Playback progress"
      aria-valuemin={0}
      aria-valuemax={Math.round(durationSec || 0)}
      aria-valuenow={Math.round(positionSec || 0)}
      className={`relative flex items-center gap-[1.5px] select-none ${canSeek ? 'cursor-pointer group' : ''}`}
      style={{ height: height ? `${height}px` : '1.75rem' }}
      title={canSeek ? 'Seek position' : undefined}
    >
      {peaks.map((p, idx) => {
        const barPct = idx / peaks.length;
        const active = barPct <= progress;
        return (
          <div
            key={idx}
            className="flex-1 rounded-full transition-colors duration-75"
            style={{
              height: `${Math.max(12, Math.round(p * 100))}%`,
              backgroundColor: active ? 'var(--waveform-active)' : 'var(--waveform)',
              opacity: active ? 1 : 0.45,
            }}
          />
        );
      })}
    </div>
  );
};
