export function formatCount(count: number, singular: string, plural: string): string {
  const n = Number.isFinite(count) ? count : 0;
  return `${n.toLocaleString()} ${Math.abs(n) === 1 ? singular : plural}`;
}
