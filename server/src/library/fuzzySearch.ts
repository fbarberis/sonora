/**
 * Zero-dependency offline fuzzy matching for library search.
 * Combines accent-insensitive normalization, Dice bigram similarity,
 * and bounded Levenshtein distance for typo tolerance (<20 ms on local DBs).
 */

export function normalizeForSearch(input: string): string {
  return String(input || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function diceBigrams(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const counts = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) || 0) + 1);
  }
  let matches = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const c = counts.get(bg) || 0;
    if (c > 0) {
      counts.set(bg, c - 1);
      matches++;
    }
  }
  return (2 * matches) / (a.length - 1 + (b.length - 1));
}

function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  const lenB = b.length;
  let prev = new Array<number>(lenB + 1);
  let curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lenB; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lenB];
}

export function fuzzyMatchScore(rawQuery: string, rawCandidate: string): number {
  const q = normalizeForSearch(rawQuery);
  const c = normalizeForSearch(rawCandidate);
  if (!q || !c) return 0;
  if (c === q) return 1.0;
  if (c.startsWith(q)) return 0.94;
  if (c.includes(q)) return 0.86;

  let best = diceBigrams(q, c) * 0.82;

  const qTokens = q.split(' ').filter(Boolean);
  const cTokens = c.split(' ').filter(Boolean);
  if (qTokens.length > 0 && cTokens.length > 0) {
    let tokenSum = 0;
    for (const qt of qTokens) {
      let bestTok = 0;
      const allowedDist = qt.length >= 6 ? 2 : 1;
      for (const ct of cTokens) {
        if (ct === qt) {
          bestTok = 1;
          break;
        }
        if (ct.startsWith(qt) || qt.startsWith(ct)) {
          bestTok = Math.max(bestTok, 0.88);
          continue;
        }
        const dist = boundedLevenshtein(qt, ct, allowedDist);
        if (dist <= allowedDist) {
          const score = 1 - dist / Math.max(qt.length, ct.length, 1);
          bestTok = Math.max(bestTok, score * 0.9);
          continue;
        }
        const bg = diceBigrams(qt, ct);
        if (bg > 0.55) bestTok = Math.max(bestTok, bg * 0.78);
      }
      tokenSum += bestTok;
    }
    best = Math.max(best, tokenSum / qTokens.length);
  }

  return Number(Math.min(1, best).toFixed(4));
}
