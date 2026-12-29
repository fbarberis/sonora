import { getDb, getSetting, setSetting } from '../db/index.js';
import { callLlm } from '../metadata/aiEditorial.js';
import { emitMetadataUpdated } from '../metadata/metadataEvents.js';

export type NativeLang = 'es' | 'en';

export interface LanguageCatalogEntry {
  code: string;
  label: string;
  kind: 'native' | 'cached' | 'available';
  source?: string;
  updatedAt?: string;
}

export interface LanguageBundle {
  lang: string;
  label: string;
  source: string;
  cached: boolean;
  wasAlreadyCached?: boolean;
  strings: Record<string, string>;
}

export const NATIVE_BUNDLES: Record<NativeLang, Record<string, string>> = {
  es: {
    // Navigation
    'nav.explore': 'Explorar',
    'nav.home': 'Home',
    'nav.queue': 'Cola / Now Playing',
    'nav.streaming': 'Streaming',
    'nav.library': 'Mi Biblioteca',
    'nav.albums': 'Álbumes',
    'nav.folders': 'Carpetas',
    'nav.artists': 'Artistas',
    'nav.creditsLabels': 'Créditos y Sellos',
    'nav.tracks': 'Tracks',
    'nav.genres': 'Géneros',
    'nav.playlists': 'Playlists',
    'nav.system': 'Sistema',
    'nav.downloads': 'Descargas',
    'nav.history': 'Historial',
    'nav.guide': 'Guía rápida',
    'nav.roadmap': 'Roadmap y Feedback',
    'nav.settings': 'Settings',
    'nav.searchPlaceholder': 'Buscar...',
    'nav.searchHint': 'Ctrl+K',
    'nav.mobileStream': 'Stream',
    'nav.mobileQueue': 'Cola',
    'nav.mobileOffline': 'Offline',

    // Common
    'common.play': 'Reproducir',
    'common.pause': 'Pausar',
    'common.save': 'Guardar',
    'common.cancel': 'Cancelar',
    'common.close': 'Cerrar',
    'common.loading': 'Cargando...',
    'common.error': 'Error',
    'common.back': 'Volver',
    'common.all': 'Todos',
    'common.filters': 'Filtros',
    'common.sort': 'Ordenar',
    'common.apply': 'Aplicar',
    'common.reset': 'Limpiar',
    'common.votes': 'votos',
    'common.submit': 'Enviar',
    'common.delete': 'Eliminar',
    'common.refresh': 'Actualizar',
    'common.native': 'Nativo',
    'common.aiCached': 'Caché IA',
    'common.translateOnce': 'Traducir con IA (1 sola vez)',
    'common.translating': 'Traduciendo...',
    'common.use': 'Usar',
    'common.active': 'Activo',

    // Home
    'home.greeting': 'Tu biblioteca',
    'home.subtitle': 'Colección local Hi-Fi enriquecida con metadatos editoriales.',
    'home.albums': 'Álbumes',
    'home.tracks': 'Tracks',
    'home.artists': 'Artistas',
    'home.hires': 'Hi-Res',
    'home.recentlyAdded': 'Agregados recientemente',
    'home.recentlyPlayed': 'Escuchados recientemente',
    'home.discover': 'Descubrir',
    'home.openGuide': 'Guía rápida',

    // Albums
    'albums.title': 'Álbumes',
    'albums.subtitle': 'Explorá tu biblioteca por formato, década, género y sello.',
    'albums.focus': 'Filtros',
    'albums.format': 'Formato',
    'albums.decade': 'Década',
    'albums.genre': 'Género',
    'albums.sortRecent': 'Recientes',
    'albums.sortTitle': 'Título',
    'albums.sortYear': 'Año',
    'albums.sortArtist': 'Artista',
    'albums.empty': 'No se encontraron álbumes con esos filtros.',
    'folders.title': 'Carpetas',
    'folders.subtitle': 'Explorá los archivos reales de tu disco por estructura de carpetas.',
    'folders.playFolder': 'Reproducir carpeta',
    'folders.empty': 'No hay subcarpetas ni pistas indexadas acá.',

    // Transport
    'transport.noTrack': 'Sin reproducción',
    'transport.selectZone': 'Elegir zona de audio',
    'transport.signalPath': 'Signal Path',
    'transport.lyrics': 'Letras',
    'transport.queue': 'Cola',
    'transport.dsp': 'DSP / EQ',
    'transport.thisDevice': 'Este dispositivo (Android)',

    // Settings
    'settings.title': 'Settings',
    'settings.languageTitle': 'Idioma / Language',
    'settings.languageDesc':
      'Español e Inglés son nativos (0 ms, $0). Cualquier otro idioma se traduce una sola vez con tu proveedor LLM configurado y queda cacheado permanentemente en el Core para Desktop, Web y Android Companion.',
    'settings.languageActive': 'Idioma activo',
    'settings.languageCustomPlaceholder': 'Nombre (ej. Català)',
    'settings.languageCustomCodePlaceholder': 'Código (ej. ca)',
    'settings.languageTranslateBtn': 'Traducir y activar',
    'settings.languageRetranslate': 'Re-traducir',
    'settings.languageDelete': 'Eliminar',
    'settings.languageCachedBadge': 'Caché IA · $0',
    'settings.languageNativeBadge': 'Nativo',
    'settings.languageLlmHint': 'Usa el LLM configurado más abajo (Ollama local, FreeLLMAPI, Gemini, GPT, Grok o Claude).',
    'settings.languageNeedsLlm': 'Activá un proveedor LLM en la sección IA Editorial para traducir idiomas nuevos.',
    'settings.downloadsDir': 'Directorio de descargas',
    'settings.aiSection': 'IA Editorial y Traducción',
    'settings.foldersSection': 'Carpetas de música',
    'settings.themeSection': 'Apariencia',

    // Onboarding
    'onboarding.welcomeTitle': 'Bienvenido a Sonora',
    'onboarding.welcomeSubtitle': 'Tu biblioteca Hi-Fi local, bit-perfect y gratuita.',
    'onboarding.chooseLanguage': 'Elegí tu idioma',
    'onboarding.stepFolders': 'Carpetas',
    'onboarding.stepDac': 'Audio y DAC',
    'onboarding.stepCompanion': 'Android',
    'onboarding.stepBridge': 'RPi Bridge',
    'onboarding.stepFinish': 'Listo',
    'onboarding.skip': 'Omitir',
    'onboarding.next': 'Siguiente',
    'onboarding.finish': 'Empezar a escuchar',
    'onboarding.continuityTitle': 'Garantía de Continuidad',
    'onboarding.continuityText':
      'Si Sonora alguna vez queda sin soporte oficial, será publicado en código abierto con licencia gratuita para uso particular.',

    // Guide
    'guide.title': 'Guía rápida',
    'guide.subtitle': 'Todo lo que necesitás para aprovechar Sonora en Desktop, Web, Android y Raspberry Pi.',
    'guide.quickStart': 'Primeros pasos',
    'guide.signalPathTitle': 'Cómo leer el Signal Path',
    'guide.androidTitle': 'Android 14+ Bit-Perfect',
    'guide.bridgeTitle': 'Sonora Bridge para Raspberry Pi',
    'guide.donationsTitle': 'Apoyar el proyecto',

    // Roadmap
    'roadmap.title': 'Roadmap y Feedback',
    'roadmap.subtitle': 'Proponé funciones, reportá errores y votá qué construimos primero.',
    'roadmap.workingOn': 'Trabajando ahora',
    'roadmap.planned': 'Planificado',
    'roadmap.done': 'Completado',
    'roadmap.newIdea': 'Idea',
    'roadmap.bugReport': 'Error',
    'roadmap.featureRequest': 'Función',
    'roadmap.sendFeedback': 'Enviar feedback',
    'roadmap.vote': 'Votar',
    'roadmap.voted': 'Votado',
  },
  en: {
    // Navigation
    'nav.explore': 'Explore',
    'nav.home': 'Home',
    'nav.queue': 'Queue / Now Playing',
    'nav.streaming': 'Streaming',
    'nav.library': 'My Library',
    'nav.albums': 'Albums',
    'nav.folders': 'Folders',
    'nav.artists': 'Artists',
    'nav.creditsLabels': 'Credits & Labels',
    'nav.tracks': 'Tracks',
    'nav.genres': 'Genres',
    'nav.playlists': 'Playlists',
    'nav.system': 'System',
    'nav.downloads': 'Downloads',
    'nav.history': 'History',
    'nav.guide': 'Quick Guide',
    'nav.roadmap': 'Roadmap & Feedback',
    'nav.settings': 'Settings',
    'nav.searchPlaceholder': 'Search...',
    'nav.searchHint': 'Ctrl+K',
    'nav.mobileStream': 'Stream',
    'nav.mobileQueue': 'Queue',
    'nav.mobileOffline': 'Offline',

    // Common
    'common.play': 'Play',
    'common.pause': 'Pause',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.close': 'Close',
    'common.loading': 'Loading...',
    'common.error': 'Error',
    'common.back': 'Back',
    'common.all': 'All',
    'common.filters': 'Filters',
    'common.sort': 'Sort',
    'common.apply': 'Apply',
    'common.reset': 'Clear',
    'common.votes': 'votes',
    'common.submit': 'Submit',
    'common.delete': 'Delete',
    'common.refresh': 'Refresh',
    'common.native': 'Native',
    'common.aiCached': 'AI Cached',
    'common.translateOnce': 'Translate with AI (once)',
    'common.translating': 'Translating...',
    'common.use': 'Use',
    'common.active': 'Active',

    // Home
    'home.greeting': 'Your library',
    'home.subtitle': 'Local Hi-Fi collection enriched with editorial metadata.',
    'home.albums': 'Albums',
    'home.tracks': 'Tracks',
    'home.artists': 'Artists',
    'home.hires': 'Hi-Res',
    'home.recentlyAdded': 'Recently added',
    'home.recentlyPlayed': 'Recently played',
    'home.discover': 'Discover',
    'home.openGuide': 'Quick Guide',

    // Albums
    'albums.title': 'Albums',
    'albums.subtitle': 'Browse your library by format, decade, genre, and label.',
    'albums.focus': 'Filters',
    'albums.format': 'Format',
    'albums.decade': 'Decade',
    'albums.genre': 'Genre',
    'albums.sortRecent': 'Recent',
    'albums.sortTitle': 'Title',
    'albums.sortYear': 'Year',
    'albums.sortArtist': 'Artist',
    'albums.empty': 'No albums matched those filters.',
    'folders.title': 'Folders',
    'folders.subtitle': 'Browse your actual disk folders and files directly.',
    'folders.playFolder': 'Play folder',
    'folders.empty': 'No indexed subfolders or tracks here.',

    // Transport
    'transport.noTrack': 'Nothing playing',
    'transport.selectZone': 'Select audio zone',
    'transport.signalPath': 'Signal Path',
    'transport.lyrics': 'Lyrics',
    'transport.queue': 'Queue',
    'transport.dsp': 'DSP / EQ',
    'transport.thisDevice': 'This device (Android)',

    // Settings
    'settings.title': 'Settings',
    'settings.languageTitle': 'Language / Idioma',
    'settings.languageDesc':
      'Spanish and English are built in (0 ms, $0). Any other language is translated once using your configured LLM provider and permanently cached in the Core for Desktop, Web, and Android Companion.',
    'settings.languageActive': 'Active language',
    'settings.languageCustomPlaceholder': 'Name (e.g. Català)',
    'settings.languageCustomCodePlaceholder': 'Code (e.g. ca)',
    'settings.languageTranslateBtn': 'Translate & activate',
    'settings.languageRetranslate': 'Re-translate',
    'settings.languageDelete': 'Delete',
    'settings.languageCachedBadge': 'AI Cached · $0',
    'settings.languageNativeBadge': 'Native',
    'settings.languageLlmHint': 'Uses the LLM configured below (local Ollama, FreeLLMAPI, Gemini, GPT, Grok, or Claude).',
    'settings.languageNeedsLlm': 'Enable an LLM provider in the Editorial AI section to translate new languages.',
    'settings.downloadsDir': 'Downloads directory',
    'settings.aiSection': 'Editorial AI & Translation',
    'settings.foldersSection': 'Music folders',
    'settings.themeSection': 'Appearance',

    // Onboarding
    'onboarding.welcomeTitle': 'Welcome to Sonora',
    'onboarding.welcomeSubtitle': 'Your local, bit-perfect, donation-funded Hi-Fi library.',
    'onboarding.chooseLanguage': 'Choose your language',
    'onboarding.stepFolders': 'Folders',
    'onboarding.stepDac': 'Audio & DAC',
    'onboarding.stepCompanion': 'Android',
    'onboarding.stepBridge': 'RPi Bridge',
    'onboarding.stepFinish': 'Done',
    'onboarding.skip': 'Skip',
    'onboarding.next': 'Next',
    'onboarding.finish': 'Start listening',
    'onboarding.continuityTitle': 'Continuity Guarantee',
    'onboarding.continuityText':
      'If Sonora ever stops receiving official support, it will be released open source under a free license for personal use.',

    // Guide
    'guide.title': 'Quick Guide',
    'guide.subtitle': 'Everything you need to get the most out of Sonora across Desktop, Web, Android, and Raspberry Pi.',
    'guide.quickStart': 'First steps',
    'guide.signalPathTitle': 'Reading the Signal Path',
    'guide.androidTitle': 'Android 14+ Bit-Perfect',
    'guide.bridgeTitle': 'Sonora Bridge for Raspberry Pi',
    'guide.donationsTitle': 'Support the project',

    // Roadmap
    'roadmap.title': 'Roadmap & Feedback',
    'roadmap.subtitle': 'Suggest features, report bugs, and vote on what we build next.',
    'roadmap.workingOn': 'Working on',
    'roadmap.planned': 'Planned',
    'roadmap.done': 'Done',
    'roadmap.newIdea': 'Idea',
    'roadmap.bugReport': 'Bug',
    'roadmap.featureRequest': 'Feature',
    'roadmap.sendFeedback': 'Submit feedback',
    'roadmap.vote': 'Vote',
    'roadmap.voted': 'Voted',
  },
};

export const LANGUAGE_CATALOG: Array<{ code: string; label: string; native?: boolean }> = [
  { code: 'es', label: 'Español', native: true },
  { code: 'en', label: 'English', native: true },
  { code: 'pt', label: 'Português' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'it', label: 'Italiano' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'zh', label: '中文 (简体)' },
  { code: 'nl', label: 'Nederlands' },
  { code: 'pl', label: 'Polski' },
  { code: 'ru', label: 'Русский' },
];

function normalizeLangCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 12);
}

function extractJsonObject(text: string): Record<string, string> {
  const cleaned = text.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('El LLM no devolvió un objeto JSON válido.');
  }
  const slice = candidate.slice(firstBrace, lastBrace + 1);
  const parsed = JSON.parse(slice);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El resultado JSON no es un diccionario clave/valor.');
  }
  return parsed as Record<string, string>;
}

export function listLanguages(): { activeLang: string; languages: LanguageCatalogEntry[] } {
  const db = getDb();
  const activeLang = normalizeLangCode(getSetting('ui_language', 'es')) || 'es';
  const rows = db
    .prepare('SELECT lang, label, source, updated_at FROM i18n_bundles ORDER BY lang ASC')
    .all() as Array<{ lang: string; label: string; source: string; updated_at: string }>;
  const cachedMap = new Map(rows.map((r) => [r.lang, r]));
  const seen = new Set<string>();
  const languages: LanguageCatalogEntry[] = [];

  for (const item of LANGUAGE_CATALOG) {
    seen.add(item.code);
    if (item.native) {
      languages.push({ code: item.code, label: item.label, kind: 'native', source: 'built-in' });
      continue;
    }
    const cached = cachedMap.get(item.code);
    if (cached) {
      languages.push({
        code: item.code,
        label: cached.label || item.label,
        kind: 'cached',
        source: cached.source,
        updatedAt: cached.updated_at,
      });
    } else {
      languages.push({ code: item.code, label: item.label, kind: 'available' });
    }
  }

  for (const r of rows) {
    if (seen.has(r.lang)) continue;
    languages.push({
      code: r.lang,
      label: r.label,
      kind: 'cached',
      source: r.source,
      updatedAt: r.updated_at,
    });
  }

  return { activeLang, languages };
}

export function getLanguageBundle(rawLang: string): LanguageBundle {
  const lang = normalizeLangCode(rawLang) || 'es';
  if (lang === 'es' || lang === 'en') {
    const label = lang === 'es' ? 'Español' : 'English';
    return {
      lang,
      label,
      source: 'built-in',
      cached: true,
      strings: { ...NATIVE_BUNDLES[lang] },
    };
  }

  const db = getDb();
  const row = db
    .prepare('SELECT lang, label, strings_json, source FROM i18n_bundles WHERE lang = ?')
    .get(lang) as { lang: string; label: string; strings_json: string; source: string } | undefined;

  if (!row) {
    const cat = LANGUAGE_CATALOG.find((c) => c.code === lang);
    return {
      lang,
      label: cat?.label || lang,
      source: 'fallback:en',
      cached: false,
      strings: { ...NATIVE_BUNDLES.en },
    };
  }

  let parsed: Record<string, string> = {};
  try {
    parsed = JSON.parse(row.strings_json);
  } catch {
    parsed = {};
  }

  return {
    lang: row.lang,
    label: row.label,
    source: row.source,
    cached: true,
    strings: { ...NATIVE_BUNDLES.en, ...parsed },
  };
}

export async function translateLanguageOnce(
  rawLang: string,
  customLabel?: string,
  force = false
): Promise<LanguageBundle> {
  const lang = normalizeLangCode(rawLang);
  if (!lang) {
    throw new Error('Código de idioma inválido.');
  }

  if (lang === 'es' || lang === 'en') {
    return { ...getLanguageBundle(lang), wasAlreadyCached: true };
  }

  const cat = LANGUAGE_CATALOG.find((c) => c.code === lang);
  const label = (customLabel || cat?.label || lang).trim().slice(0, 48);

  if (!force) {
    const existing = getLanguageBundle(lang);
    if (existing.cached && existing.source !== 'fallback:en') {
      return { ...existing, wasAlreadyCached: true };
    }
  }

  const sourceDict = NATIVE_BUNDLES.en;
  const prompt = [
    `Translate every value in the following JSON object from English to ${label} (language code: "${lang}").`,
    `Rules:`,
    `- Keep EVERY key identical to the input.`,
    `- Keep product/brand names unchanged: Sonora, Signal Path, WASAPI, DAC, DSD, PCM, Hi-Res, FLAC, DSP, EQ, Ollama, FreeLLMAPI, Gemini, GPT, Grok, Claude, Raspberry Pi, Android, Desktop, Web, Ctrl+K.`,
    `- Keep UI labels concise so they fit cleanly in sidebars, buttons, and mobile tabs.`,
    `- Return ONLY a valid raw JSON object with no markdown fences, no explanations, and no extra text.`,
    ``,
    JSON.stringify(sourceDict, null, 2),
  ].join('\n');

  const res = await callLlm(prompt, {
    maxTokens: 3500,
    temperature: 0.2,
    timeoutMs: 120000,
  });

  const translated = extractJsonObject(res.text);
  const merged: Record<string, string> = {};
  for (const [k, fallbackVal] of Object.entries(sourceDict)) {
    const v = translated[k];
    merged[k] = typeof v === 'string' && v.trim().length > 0 ? v.trim() : fallbackVal;
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO i18n_bundles (lang, label, strings_json, source, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(lang) DO UPDATE SET
       label = excluded.label,
       strings_json = excluded.strings_json,
       source = excluded.source,
       updated_at = datetime('now')`
  ).run(lang, label, JSON.stringify(merged), res.source);

  emitMetadataUpdated({ kind: 'i18n' });

  return {
    lang,
    label,
    source: res.source,
    cached: true,
    wasAlreadyCached: false,
    strings: merged,
  };
}

export function selectActiveLanguage(rawLang: string): LanguageBundle {
  const lang = normalizeLangCode(rawLang);
  if (!lang) throw new Error('Código de idioma inválido.');
  const bundle = getLanguageBundle(lang);
  if (!bundle.cached) {
    throw new Error(`El idioma "${lang}" aún no está traducido. Usá Traducir con IA primero.`);
  }
  setSetting('ui_language', bundle.lang);
  emitMetadataUpdated({ kind: 'i18n' });
  return bundle;
}

export function deleteCachedLanguage(rawLang: string): { ok: boolean; activeLang: string } {
  const lang = normalizeLangCode(rawLang);
  if (lang === 'es' || lang === 'en') {
    throw new Error('No se pueden eliminar los idiomas nativos (es, en).');
  }
  const db = getDb();
  db.prepare('DELETE FROM i18n_bundles WHERE lang = ?').run(lang);
  let activeLang = normalizeLangCode(getSetting('ui_language', 'es')) || 'es';
  if (activeLang === lang) {
    activeLang = 'es';
    setSetting('ui_language', 'es');
  }
  emitMetadataUpdated({ kind: 'i18n' });
  return { ok: true, activeLang };
}
