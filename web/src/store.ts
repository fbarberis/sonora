import { create } from 'zustand';
import { FocusFilters, ThemeMode, ViewRoute, ZoneState } from './types';
import { apiDelete, apiGet, apiPost } from './api';

export interface LanguageEntry {
  code: string;
  label: string;
  kind: 'native' | 'cached' | 'available';
  source?: string;
  updatedAt?: string;
}

interface SonoraStore {
  theme: ThemeMode;
  uiLang: string;
  i18nStrings: Record<string, string>;
  i18nLanguages: LanguageEntry[];
  route: ViewRoute;
  historyStack: ViewRoute[];
  zones: ZoneState[];
  activeZoneId: string;
  focus: FocusFilters;
  scanStatus: any;
  analysisStatus: any;
  enrichmentStatus: any;
  metadataVersion: number;
  mobileQuality: 'original' | 'mp3_320';
  searchOpen: boolean;
  dspOpen: boolean;
  queueOpen: boolean;
  nowPlayingOpen: boolean;
  trackDetailId: number | null;
  onboardingOpen: boolean;
  setTheme: (theme: ThemeMode) => void;
  loadLanguages: () => Promise<void>;
  loadLanguage: (lang?: string) => Promise<void>;
  selectLanguage: (lang: string) => Promise<void>;
  translateLanguage: (lang: string, label?: string, force?: boolean) => Promise<any>;
  deleteLanguage: (lang: string) => Promise<void>;
  navigate: (route: ViewRoute) => void;
  goBack: () => void;
  setZones: (zones: ZoneState[]) => void;
  setActiveZoneId: (id: string) => void;
  setFocus: (focus: FocusFilters) => void;
  setScanStatus: (s: any) => void;
  setAnalysisStatus: (a: any) => void;
  setEnrichmentStatus: (e: any) => void;
  bumpMetadataVersion: () => void;
  setMobileQuality: (q: 'original' | 'mp3_320') => void;
  setSearchOpen: (open: boolean) => void;
  setDspOpen: (open: boolean) => void;
  setQueueOpen: (open: boolean) => void;
  setNowPlayingOpen: (open: boolean) => void;
  setTrackDetailId: (id: number | null) => void;
  setOnboardingOpen: (open: boolean) => void;
  zoneControl: (action: string, payload?: any, targetZoneId?: string) => Promise<void>;
  playAlbumTracks: (trackIds: number[], startIndex?: number) => Promise<void>;
}

function isMobileOrNative(): boolean {
  if (typeof window === 'undefined') return false;
  const native = (window as any).SonoraNative;
  if (native && typeof native.isAvailable === 'function' && native.isAvailable()) return true;
  return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
}

export const useSonoraStore = create<SonoraStore>((set, get) => ({
  theme: (localStorage.getItem('sonora-theme') as ThemeMode) || 'dark',
  uiLang: localStorage.getItem('sonora-lang') || 'es',
  i18nStrings: {},
  i18nLanguages: [],
  route: { view: 'home' },
  historyStack: [],
  zones: [],
  activeZoneId: localStorage.getItem('sonora-zone') || (isMobileOrNative() ? 'web-browser' : 'wasapi-default'),
  focus: { sort: 'recent' },
  scanStatus: null,
  analysisStatus: null,
  enrichmentStatus: null,
  metadataVersion: 0,
  mobileQuality: (localStorage.getItem('sonora-mobile-quality') as 'original' | 'mp3_320') || 'mp3_320',
  searchOpen: false,
  dspOpen: false,
  queueOpen: false,
  nowPlayingOpen: false,
  trackDetailId: null,
  onboardingOpen: false,

  setTheme: (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('sonora-theme', theme);
    set({ theme });
  },

  loadLanguages: async () => {
    try {
      const data = await apiGet<{ activeLang: string; languages: LanguageEntry[] }>('/api/i18n/languages');
      if (data?.languages) {
        set({ i18nLanguages: data.languages });
      }
      const target = data?.activeLang || get().uiLang || 'es';
      await get().loadLanguage(target);
    } catch {
      // ignore offline
    }
  },

  loadLanguage: async (lang) => {
    const code = (lang || get().uiLang || 'es').trim().toLowerCase();
    try {
      const bundle = await apiGet<{ lang: string; strings: Record<string, string> }>(
        `/api/i18n/${encodeURIComponent(code)}`
      );
      if (bundle?.strings) {
        document.documentElement.lang = bundle.lang || code;
        localStorage.setItem('sonora-lang', bundle.lang || code);
        set({ uiLang: bundle.lang || code, i18nStrings: bundle.strings });
      }
    } catch {
      // ignore
    }
  },

  selectLanguage: async (lang) => {
    const bundle = await apiPost<{ lang: string; strings: Record<string, string> }>('/api/i18n/select', { lang });
    if (bundle?.strings) {
      document.documentElement.lang = bundle.lang;
      localStorage.setItem('sonora-lang', bundle.lang);
      set({ uiLang: bundle.lang, i18nStrings: bundle.strings });
    }
  },

  translateLanguage: async (lang, label, force = false) => {
    const bundle = await apiPost<any>('/api/i18n/translate', { lang, label, force, activate: true });
    if (bundle?.strings) {
      document.documentElement.lang = bundle.lang;
      localStorage.setItem('sonora-lang', bundle.lang);
      set({ uiLang: bundle.lang, i18nStrings: bundle.strings });
    }
    const list = await apiGet<{ activeLang: string; languages: LanguageEntry[] }>('/api/i18n/languages').catch(
      () => null
    );
    if (list?.languages) set({ i18nLanguages: list.languages });
    return bundle;
  },

  deleteLanguage: async (lang) => {
    const res = await apiDelete<{ ok: boolean; activeLang: string }>(`/api/i18n/${encodeURIComponent(lang)}`);
    const list = await apiGet<{ activeLang: string; languages: LanguageEntry[] }>('/api/i18n/languages').catch(
      () => null
    );
    if (list?.languages) set({ i18nLanguages: list.languages });
    await get().loadLanguage(res?.activeLang || 'es');
  },

  navigate: (route) =>
    set((s) => ({
      route,
      historyStack: [...s.historyStack.slice(-20), s.route],
    })),

  goBack: () =>
    set((s) => {
      if (s.historyStack.length === 0) return s;
      const prev = s.historyStack[s.historyStack.length - 1];
      return { route: prev, historyStack: s.historyStack.slice(0, -1) };
    }),

  setZones: (zones) => {
    const saved = localStorage.getItem('sonora-zone');
    const current = get().activeZoneId;
    if (!saved && isMobileOrNative() && zones.some((z) => z.id === 'web-browser')) {
      set({ zones, activeZoneId: 'web-browser' });
      return;
    }
    const exists = zones.some((z) => z.id === current);
    set({
      zones,
      activeZoneId: exists ? current : zones[0]?.id || (isMobileOrNative() ? 'web-browser' : 'wasapi-default'),
    });
  },

  setActiveZoneId: (id) => {
    localStorage.setItem('sonora-zone', id);
    set({ activeZoneId: id });
  },

  setFocus: (focus) => set({ focus }),
  setScanStatus: (scanStatus) => set({ scanStatus }),
  setAnalysisStatus: (analysisStatus) => set({ analysisStatus }),
  setEnrichmentStatus: (enrichmentStatus) => set({ enrichmentStatus }),
  bumpMetadataVersion: () => set((s) => ({ metadataVersion: s.metadataVersion + 1 })),
  setMobileQuality: (mobileQuality) => {
    localStorage.setItem('sonora-mobile-quality', mobileQuality);
    set({ mobileQuality });
  },
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setDspOpen: (dspOpen) => set({ dspOpen }),
  setQueueOpen: (queueOpen) => set({ queueOpen }),
  setNowPlayingOpen: (nowPlayingOpen) => set({ nowPlayingOpen }),
  setTrackDetailId: (trackDetailId) => set({ trackDetailId }),
  setOnboardingOpen: (onboardingOpen) => set({ onboardingOpen }),

  zoneControl: async (action, payload = {}, targetZoneId) => {
    const zid = targetZoneId || get().activeZoneId;
    const updated = await apiPost<ZoneState>(`/api/zones/${encodeURIComponent(zid)}/control`, {
      action,
      payload,
    });
    if (updated?.id) {
      set((s) => ({
        zones: s.zones.map((z) => (z.id === updated.id ? updated : z)),
      }));
    }
  },

  playAlbumTracks: async (trackIds, startIndex = 0) => {
    if (trackIds.length === 0) return;
    await get().zoneControl('play', { trackIds, startIndex });
  },
}));
