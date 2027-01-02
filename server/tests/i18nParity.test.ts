import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NATIVE_BUNDLES } from '../src/i18n/translations.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('i18n ES/EN parity', () => {
  it('keeps identical key sets between es and en native bundles', () => {
    const esKeys = new Set(Object.keys(NATIVE_BUNDLES.es));
    const enKeys = new Set(Object.keys(NATIVE_BUNDLES.en));

    const missingInEn = [...esKeys].filter((k) => !enKeys.has(k));
    const missingInEs = [...enKeys].filter((k) => !esKeys.has(k));

    expect(missingInEn).toEqual([]);
    expect(missingInEs).toEqual([]);
  });

  it('covers every t(key, fallback) key used in web/src in both ES and EN bundles', () => {
    const webSrc = path.resolve(__dirname, '../../web/src');
    const files = walkSourceFiles(webSrc);
    const missingInEn: string[] = [];
    const missingInEs: string[] = [];

    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(/\bt\(\s*'([^']+)'\s*,\s*'[^']*'\s*\)/g)) {
        const key = m[1];
        if (!(key in NATIVE_BUNDLES.en)) missingInEn.push(`${key} (${path.basename(file)})`);
        if (!(key in NATIVE_BUNDLES.es)) missingInEs.push(`${key} (${path.basename(file)})`);
      }
    }

    expect(missingInEn).toEqual([]);
    expect(missingInEs).toEqual([]);
  });
});
