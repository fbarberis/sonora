export function parseSqliteDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  // SQLite CURRENT_TIMESTAMP produces "YYYY-MM-DD HH:MM:SS" in UTC
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)
    ? `${s.replace(' ', 'T')}Z`
    : s;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

function resolveLocale(locale?: string): string | undefined {
  if (locale) return locale === 'en' ? 'en-US' : locale;
  if (typeof document !== 'undefined' && document.documentElement?.lang) {
    const docLang = document.documentElement.lang;
    return docLang === 'en' ? 'en-US' : docLang;
  }
  return undefined;
}

export function formatDateTime(raw: string | null | undefined, locale?: string): string {
  const d = parseSqliteDate(raw);
  if (!d) return '';
  try {
    return new Intl.DateTimeFormat(resolveLocale(locale), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function formatRelativeTime(raw: string | null | undefined, locale?: string): string {
  const d = parseSqliteDate(raw);
  if (!d) return '';
  const diffSec = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  try {
    const rtf = new Intl.RelativeTimeFormat(resolveLocale(locale), { numeric: 'auto' });
    if (abs < 60) return rtf.format(diffSec, 'second');
    if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    if (abs < 604800) return rtf.format(Math.round(diffSec / 86400), 'day');
  } catch {
    // fall through
  }
  return formatDateTime(raw, locale);
}
