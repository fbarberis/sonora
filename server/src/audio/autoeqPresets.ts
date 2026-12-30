export type PeqFilterType = 'peaking' | 'lowshelf' | 'highshelf' | 'lowpass' | 'highpass';

export interface PeqBand {
  id: string;
  enabled: boolean;
  type: PeqFilterType;
  freq: number; // Hz (20 - 20000)
  gain: number; // dB (-18 to +18)
  q: number;    // 0.1 - 18
}

export interface AutoEqPreset {
  id: string;
  name: string;
  brand: string;
  category: 'Over-Ear' | 'IEM' | 'Reference';
  preampDb: number;
  bands: PeqBand[];
}

function b(index: number, type: PeqFilterType, freq: number, gain: number, q: number): PeqBand {
  return { id: `band-${index}`, enabled: true, type, freq, gain, q };
}

export const BUILTIN_AUTOEQ_PRESETS: AutoEqPreset[] = [
  {
    id: 'flat',
    name: 'Flat (Neutral)',
    brand: 'Sonora',
    category: 'Reference',
    preampDb: 0,
    bands: [
      b(1, 'lowshelf', 105, 0, 0.71),
      b(2, 'peaking', 250, 0, 1.0),
      b(3, 'peaking', 1000, 0, 1.0),
      b(4, 'peaking', 3500, 0, 1.2),
      b(5, 'highshelf', 8000, 0, 0.71),
    ],
  },
  {
    id: 'sennheiser-hd600',
    name: 'Sennheiser HD 600',
    brand: 'Sennheiser',
    category: 'Over-Ear',
    preampDb: -5.4,
    bands: [
      b(1, 'lowshelf', 105, 5.2, 0.7),
      b(2, 'peaking', 180, -1.6, 0.8),
      b(3, 'peaking', 1450, -0.7, 1.8),
      b(4, 'peaking', 3300, -1.8, 2.2),
      b(5, 'peaking', 4600, 1.2, 4.0),
      b(6, 'peaking', 6000, -1.4, 3.5),
      b(7, 'highshelf', 10000, 1.5, 0.71),
    ],
  },
  {
    id: 'sennheiser-hd650',
    name: 'Sennheiser HD 650 / HD 6XX',
    brand: 'Sennheiser',
    category: 'Over-Ear',
    preampDb: -5.6,
    bands: [
      b(1, 'lowshelf', 105, 5.5, 0.71),
      b(2, 'peaking', 220, -2.0, 0.9),
      b(3, 'peaking', 1650, -0.6, 2.0),
      b(4, 'peaking', 3500, -1.5, 2.4),
      b(5, 'peaking', 5700, 1.9, 3.8),
      b(6, 'highshelf', 10000, 2.2, 0.71),
    ],
  },
  {
    id: 'sennheiser-hd800s',
    name: 'Sennheiser HD 800 S',
    brand: 'Sennheiser',
    category: 'Over-Ear',
    preampDb: -5.8,
    bands: [
      b(1, 'lowshelf', 105, 5.8, 0.71),
      b(2, 'peaking', 210, -1.2, 1.1),
      b(3, 'peaking', 1850, 1.8, 2.2),
      b(4, 'peaking', 4200, -1.1, 3.5),
      b(5, 'peaking', 6000, -4.6, 4.2),
      b(6, 'highshelf', 11000, -1.5, 0.71),
    ],
  },
  {
    id: 'beyerdynamic-dt770',
    name: 'Beyerdynamic DT 770 Pro',
    brand: 'Beyerdynamic',
    category: 'Over-Ear',
    preampDb: -4.8,
    bands: [
      b(1, 'lowshelf', 90, -2.5, 0.71),
      b(2, 'peaking', 215, 3.6, 1.4),
      b(3, 'peaking', 3600, 4.1, 2.6),
      b(4, 'peaking', 5900, -3.5, 4.0),
      b(5, 'peaking', 8400, -5.8, 3.8),
      b(6, 'highshelf', 12000, -1.5, 0.71),
    ],
  },
  {
    id: 'beyerdynamic-dt990',
    name: 'Beyerdynamic DT 990 Pro',
    brand: 'Beyerdynamic',
    category: 'Over-Ear',
    preampDb: -5.2,
    bands: [
      b(1, 'lowshelf', 95, 2.4, 0.71),
      b(2, 'peaking', 165, -2.8, 0.9),
      b(3, 'peaking', 2900, 2.0, 2.1),
      b(4, 'peaking', 5800, -3.8, 3.2),
      b(5, 'peaking', 8300, -6.5, 3.5),
      b(6, 'highshelf', 11500, -2.0, 0.71),
    ],
  },
  {
    id: 'hifiman-sundara',
    name: 'HiFiMAN Sundara',
    brand: 'HiFiMAN',
    category: 'Over-Ear',
    preampDb: -5.2,
    bands: [
      b(1, 'lowshelf', 105, 5.2, 0.71),
      b(2, 'peaking', 950, -0.8, 1.8),
      b(3, 'peaking', 2200, 2.6, 1.7),
      b(4, 'peaking', 3800, -1.9, 3.2),
      b(5, 'peaking', 6000, 1.5, 3.0),
      b(6, 'peaking', 8200, -2.8, 4.5),
    ],
  },
  {
    id: 'sony-wh1000xm4',
    name: 'Sony WH-1000XM4',
    brand: 'Sony',
    category: 'Over-Ear',
    preampDb: -4.2,
    bands: [
      b(1, 'lowshelf', 105, -4.5, 0.71),
      b(2, 'peaking', 240, -3.1, 0.8),
      b(3, 'peaking', 800, 1.5, 1.4),
      b(4, 'peaking', 2600, 3.8, 2.0),
      b(5, 'peaking', 4800, -2.5, 3.0),
      b(6, 'highshelf', 9500, 2.2, 0.71),
    ],
  },
  {
    id: 'sony-wh1000xm5',
    name: 'Sony WH-1000XM5',
    brand: 'Sony',
    category: 'Over-Ear',
    preampDb: -4.0,
    bands: [
      b(1, 'lowshelf', 100, -3.8, 0.71),
      b(2, 'peaking', 210, -2.6, 0.9),
      b(3, 'peaking', 1200, 1.2, 1.5),
      b(4, 'peaking', 3100, 3.4, 2.1),
      b(5, 'peaking', 6500, -2.1, 3.5),
      b(6, 'highshelf', 10500, 1.8, 0.71),
    ],
  },
  {
    id: 'ath-m50x',
    name: 'Audio-Technica ATH-M50x',
    brand: 'Audio-Technica',
    category: 'Over-Ear',
    preampDb: -4.8,
    bands: [
      b(1, 'lowshelf', 95, -2.2, 0.71),
      b(2, 'peaking', 180, -3.2, 1.1),
      b(3, 'peaking', 420, 2.1, 1.5),
      b(4, 'peaking', 2400, 2.8, 2.0),
      b(5, 'peaking', 4200, -3.6, 3.2),
      b(6, 'peaking', 9200, -3.2, 4.0),
    ],
  },
  {
    id: 'focal-clear',
    name: 'Focal Clear',
    brand: 'Focal',
    category: 'Over-Ear',
    preampDb: -4.5,
    bands: [
      b(1, 'lowshelf', 105, 4.5, 0.71),
      b(2, 'peaking', 1400, -1.6, 2.2),
      b(3, 'peaking', 3400, 1.5, 2.4),
      b(4, 'peaking', 5800, -2.2, 3.8),
      b(5, 'highshelf', 10000, 1.4, 0.71),
    ],
  },
  {
    id: 'airpods-pro-2',
    name: 'Apple AirPods Pro 2',
    brand: 'Apple',
    category: 'IEM',
    preampDb: -2.5,
    bands: [
      b(1, 'lowshelf', 110, 1.5, 0.71),
      b(2, 'peaking', 260, -1.2, 1.1),
      b(3, 'peaking', 2400, 2.1, 1.9),
      b(4, 'peaking', 5500, -1.4, 3.0),
      b(5, 'highshelf', 11000, 1.6, 0.71),
    ],
  },
  {
    id: 'hifiman-edition-xs',
    name: 'HiFiMAN Edition XS',
    brand: 'HiFiMAN',
    category: 'Over-Ear',
    preampDb: -5.5,
    bands: [
      b(1, 'lowshelf', 105, 5.2, 0.71),
      b(2, 'peaking', 1800, 2.8, 1.8),
      b(3, 'peaking', 3800, -1.4, 2.8),
      b(4, 'peaking', 7800, -2.5, 3.6),
      b(5, 'highshelf', 11000, -1.8, 0.71),
    ],
  },
  {
    id: 'hifiman-arya',
    name: 'HiFiMAN Arya',
    brand: 'HiFiMAN',
    category: 'Over-Ear',
    preampDb: -4.8,
    bands: [
      b(1, 'lowshelf', 105, 4.5, 0.71),
      b(2, 'peaking', 1750, 2.2, 2.0),
      b(3, 'peaking', 4600, -1.8, 3.2),
      b(4, 'peaking', 8200, -3.2, 4.0),
      b(5, 'highshelf', 12000, -1.2, 0.71),
    ],
  },
  {
    id: 'beyerdynamic-dt1990',
    name: 'Beyerdynamic DT 1990 Pro',
    brand: 'Beyerdynamic',
    category: 'Over-Ear',
    preampDb: -5.0,
    bands: [
      b(1, 'lowshelf', 105, 3.2, 0.71),
      b(2, 'peaking', 200, -1.8, 1.2),
      b(3, 'peaking', 3200, 1.6, 2.4),
      b(4, 'peaking', 8300, -6.2, 3.8),
      b(5, 'highshelf', 11000, -1.5, 0.71),
    ],
  },
  {
    id: 'sennheiser-hd660s2',
    name: 'Sennheiser HD 660S2',
    brand: 'Sennheiser',
    category: 'Over-Ear',
    preampDb: -4.2,
    bands: [
      b(1, 'lowshelf', 105, 3.8, 0.71),
      b(2, 'peaking', 220, -1.5, 1.0),
      b(3, 'peaking', 1800, -0.8, 1.9),
      b(4, 'peaking', 3600, 2.1, 2.5),
      b(5, 'peaking', 5200, -2.0, 3.6),
      b(6, 'highshelf', 10000, 1.4, 0.71),
    ],
  },
  {
    id: 'audeze-lcd-x',
    name: 'Audeze LCD-X',
    brand: 'Audeze',
    category: 'Over-Ear',
    preampDb: -5.8,
    bands: [
      b(1, 'lowshelf', 105, 4.8, 0.71),
      b(2, 'peaking', 320, -1.1, 1.4),
      b(3, 'peaking', 3100, 4.5, 1.9),
      b(4, 'peaking', 5600, -2.6, 3.5),
      b(5, 'highshelf', 10000, 1.8, 0.71),
    ],
  },
  {
    id: 'sony-wh1000xm5',
    name: 'Sony WH-1000XM5',
    brand: 'Sony',
    category: 'Over-Ear',
    preampDb: -4.5,
    bands: [
      b(1, 'lowshelf', 105, -2.8, 0.71),
      b(2, 'peaking', 200, -3.5, 0.9),
      b(3, 'peaking', 1200, 1.2, 1.6),
      b(4, 'peaking', 3500, 3.8, 2.0),
      b(5, 'highshelf', 9000, 2.0, 0.71),
    ],
  },
  {
    id: 'moondrop-blessing-3',
    name: 'Moondrop Blessing 3',
    brand: 'Moondrop',
    category: 'IEM',
    preampDb: -3.2,
    bands: [
      b(1, 'lowshelf', 105, 2.8, 0.71),
      b(2, 'peaking', 280, -1.2, 1.1),
      b(3, 'peaking', 2900, -1.5, 2.2),
      b(4, 'peaking', 5800, 1.4, 3.0),
      b(5, 'highshelf', 11000, -1.0, 0.71),
    ],
  },
  {
    id: 'truthear-hexa',
    name: 'Truthear Hexa',
    brand: 'Truthear',
    category: 'IEM',
    preampDb: -3.6,
    bands: [
      b(1, 'lowshelf', 105, 3.4, 0.71),
      b(2, 'peaking', 300, -1.0, 1.2),
      b(3, 'peaking', 3300, -1.4, 2.4),
      b(4, 'peaking', 6500, 1.2, 3.5),
      b(5, 'highshelf', 12000, -1.2, 0.71),
    ],
  },
  {
    id: 'akg-k371',
    name: 'AKG K371',
    brand: 'AKG',
    category: 'Over-Ear',
    preampDb: -2.6,
    bands: [
      b(1, 'lowshelf', 95, -1.2, 0.71),
      b(2, 'peaking', 210, 1.4, 1.5),
      b(3, 'peaking', 3900, 2.2, 2.6),
      b(4, 'peaking', 6200, -1.5, 3.2),
      b(5, 'highshelf', 11000, 1.0, 0.71),
    ],
  },
  {
    id: 'audiotechnica-m50x',
    name: 'Audio-Technica ATH-M50x',
    brand: 'Audio-Technica',
    category: 'Over-Ear',
    preampDb: -4.6,
    bands: [
      b(1, 'lowshelf', 105, -2.5, 0.71),
      b(2, 'peaking', 180, -3.2, 1.1),
      b(3, 'peaking', 3400, 2.8, 2.1),
      b(4, 'peaking', 5100, -3.6, 3.4),
      b(5, 'highshelf', 10000, -1.4, 0.71),
    ],
  },
  {
    id: 'philips-shp9500',
    name: 'Philips SHP9500',
    brand: 'Philips',
    category: 'Over-Ear',
    preampDb: -5.8,
    bands: [
      b(1, 'lowshelf', 105, 5.8, 0.71),
      b(2, 'peaking', 250, -1.4, 1.0),
      b(3, 'peaking', 1800, -0.8, 2.0),
      b(4, 'peaking', 5800, -4.2, 3.5),
      b(5, 'highshelf', 11000, -1.5, 0.71),
    ],
  },
];

/**
 * Parses standard AutoEQ / Equalizer APO ParametricEQ.txt content.
 * Example line: "Filter 1: ON PK Fc 105 Hz Gain 5.2 dB Q 0.70"
 * Also supports "Preamp: -5.4 dB"
 */
export function parseAutoEqTxt(text: string): { preampDb: number; bands: PeqBand[] } {
  let preampDb = 0;
  const bands: PeqBand[] = [];
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const preampMatch = line.match(/^Preamp:\s*([+-]?\d+(?:\.\d+)?)\s*dB/i);
    if (preampMatch) {
      preampDb = clamp(parseFloat(preampMatch[1]), -18, 0);
      continue;
    }

    const filterMatch = line.match(
      /^Filter\s+\d+:\s*(ON|OFF)\s+(PK|LSC|HSC|LS|HS|LP|HP)\s+Fc\s+(\d+(?:\.\d+)?)\s*Hz(?:\s+Gain\s+([+-]?\d+(?:\.\d+)?)\s*dB)?(?:\s+Q\s+(\d+(?:\.\d+)?))?/i
    );
    if (filterMatch) {
      const enabled = filterMatch[1].toUpperCase() === 'ON';
      const code = filterMatch[2].toUpperCase();
      const freq = clamp(parseFloat(filterMatch[3]), 20, 20000);
      const gain = filterMatch[4] ? clamp(parseFloat(filterMatch[4]), -18, 18) : 0;
      const q = filterMatch[5] ? clamp(parseFloat(filterMatch[5]), 0.1, 18) : 1.0;

      let type: PeqFilterType = 'peaking';
      if (code === 'LSC' || code === 'LS') type = 'lowshelf';
      else if (code === 'HSC' || code === 'HS') type = 'highshelf';
      else if (code === 'LP') type = 'lowpass';
      else if (code === 'HP') type = 'highpass';

      bands.push({
        id: `band-${bands.length + 1}`,
        enabled,
        type,
        freq,
        gain,
        q,
      });
    }
  }

  return { preampDb, bands: bands.slice(0, 10) };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
