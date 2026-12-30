export interface DominantPalette {
  r: number;
  g: number;
  b: number;
  hex: string;
  darkGradient: string;
  barBg: string;
  barText: string;
  barSubText: string;
  accentSoft: string;
  isLight: boolean;
}

const DEFAULT_PALETTE: DominantPalette = {
  r: 107,
  g: 110,
  b: 217,
  hex: '#6b6ed9',
  darkGradient: 'radial-gradient(circle at 20% 15%, rgba(107,110,217,0.45), rgba(20,20,26,0.96) 65%)',
  barBg: 'rgba(107,110,217,0.82)',
  barText: '#ffffff',
  barSubText: 'rgba(255,255,255,0.78)',
  accentSoft: 'rgba(107,110,217,0.22)',
  isLight: false,
};

const cache = new Map<string, DominantPalette>();

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

function makePalette(r: number, g: number, b: number): DominantPalette {
  const rr = Math.round(Math.max(0, Math.min(255, r)));
  const gg = Math.round(Math.max(0, Math.min(255, g)));
  const bb = Math.round(Math.max(0, Math.min(255, b)));
  const lum = (0.299 * rr + 0.587 * gg + 0.114 * bb) / 255;
  const isLight = lum > 0.6;
  const darkR = Math.round(rr * 0.38);
  const darkG = Math.round(gg * 0.38);
  const darkB = Math.round(bb * 0.38);
  const hex = `#${toHex(rr)}${toHex(gg)}${toHex(bb)}`;
  return {
    r: rr,
    g: gg,
    b: bb,
    hex,
    darkGradient: `radial-gradient(circle at 22% 18%, rgba(${rr},${gg},${bb},0.55) 0%, rgba(${darkR},${darkG},${darkB},0.88) 48%, rgba(14,14,18,0.98) 100%)`,
    barBg: `rgba(${rr},${gg},${bb},0.86)`,
    barText: isLight ? '#18181b' : '#ffffff',
    barSubText: isLight ? 'rgba(24,24,27,0.72)' : 'rgba(255,255,255,0.78)',
    accentSoft: `rgba(${rr},${gg},${bb},0.22)`,
    isLight,
  };
}

export async function extractDominantColor(imageUrl: string | null | undefined): Promise<DominantPalette> {
  if (!imageUrl) return DEFAULT_PALETTE;
  const cached = cache.get(imageUrl);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(DEFAULT_PALETTE);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;

        let allR = 0;
        let allG = 0;
        let allB = 0;
        let allCount = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 128) continue;

          allR += r;
          allG += g;
          allB += b;
          allCount++;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const bri = max / 255;

          if (bri > 0.14 && bri < 0.94 && sat > 0.15) {
            const weight = 0.5 + sat * 2;
            rSum += r * weight;
            gSum += g * weight;
            bSum += b * weight;
            wSum += weight;
          }
        }

        const palette =
          wSum > 0
            ? makePalette(rSum / wSum, gSum / wSum, bSum / wSum)
            : allCount > 0
            ? makePalette(allR / allCount, allG / allCount, allB / allCount)
            : DEFAULT_PALETTE;
        cache.set(imageUrl, palette);
        resolve(palette);
      } catch {
        resolve(DEFAULT_PALETTE);
      }
    };
    img.onerror = () => resolve(DEFAULT_PALETTE);
    img.src = imageUrl;
  });
}

export { DEFAULT_PALETTE };
