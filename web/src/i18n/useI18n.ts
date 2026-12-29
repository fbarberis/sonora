import { useSonoraStore } from '../store';

export function useI18n() {
  const uiLang = useSonoraStore((s) => s.uiLang);
  const strings = useSonoraStore((s) => s.i18nStrings);
  const languages = useSonoraStore((s) => s.i18nLanguages);
  const selectLanguage = useSonoraStore((s) => s.selectLanguage);
  const translateLanguage = useSonoraStore((s) => s.translateLanguage);
  const deleteLanguage = useSonoraStore((s) => s.deleteLanguage);
  const loadLanguages = useSonoraStore((s) => s.loadLanguages);

  const t = (key: string, fallback?: string): string => {
    const val = strings[key];
    if (typeof val === 'string' && val.length > 0) return val;
    return fallback ?? key;
  };

  return {
    lang: uiLang,
    t,
    languages,
    selectLanguage,
    translateLanguage,
    deleteLanguage,
    loadLanguages,
  };
}
