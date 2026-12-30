import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { useSonoraStore } from '../store';

export function resolveArtworkUrl(src: string | null | undefined, version = 0): string | null {
  if (!src) return null;
  if (src.startsWith('/artwork/') && version > 0 && !src.includes('?')) {
    return `${src}?v=${version}`;
  }
  return src;
}

export const Artwork: React.FC<{
  src?: string | null;
  alt: string;
  className?: string;
  rounded?: string;
}> = ({ src, alt, className = 'w-full h-full', rounded = 'rounded-md' }) => {
  const metadataVersion = useSonoraStore((s) => s.metadataVersion);
  const url = resolveArtworkUrl(src, metadataVersion);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url || failed) {
    return (
      <div
        aria-hidden={alt === '' ? true : undefined}
        className={`${className} ${rounded} bg-card border border-border/40 flex items-center justify-center text-secondary`}
      >
        <Disc3 className="w-1/3 h-1/3 opacity-40" />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${className} ${rounded} object-cover bg-card select-none`}
    />
  );
};

export const FormatBadge: React.FC<{ label?: string | null; isDsd?: number; isHires?: number }> = ({
  label,
  isDsd,
  isHires,
}) => {
  if (!label) return null;
  const color = isDsd
    ? 'bg-amber-500/20 text-amber-300 border-amber-400/30'
    : isHires
    ? 'bg-lossless/20 text-lossless border-lossless/30'
    : 'bg-elevated text-secondary border-border/50';
  return (
    <span className={`inline-block text-[10px] font-semibold tracking-wide px-1.5 py-0.5 rounded border ${color}`}>
      {label}
    </span>
  );
};
