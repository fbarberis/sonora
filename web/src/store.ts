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
  lowPowerMode: boolean;
  viewMode: 'simple' | 'advanced';
  uiLang: string;
  userPickedZone: boolean;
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
  displayCastOpen: boolean;
  trackDetailId: number | null;
  onboardingOpen: boolean;
  setTheme: (theme: ThemeMode) => void;
  setLowPowerMode: (enabled: boolean) => void;
  setViewMode: (mode: 'simple' | 'advanced', persist?: boolean) => void;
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
  setDisplayCastOpen: (open: boolean) => void;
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

function readCachedI18n(lang: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(`sonora-i18n-cache-${lang}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

function writeCachedI18n(lang: string, strings: Record<string, string>): void {
  try {
    localStorage.setItem(`sonora-i18n-cache-${lang}`, JSON.stringify(strings));
  } catch {
    // ignore
  }
}

function readInitialLowPowerMode(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = localStorage.getItem('sonora-low-power');
  const enabled =
    saved === 'true'
      ? true
      : saved === 'false'
      ? false
      : Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  document.documentElement.setAttribute('data-low-power', enabled ? 'true' : 'false');
  return enabled;
}

export const useSonoraStore = create<SonoraStore>((set, get) => ({
  theme: (localStorage.getItem('sonora-theme') as ThemeMode) || 'dark',
  lowPowerMode: readInitialLowPowerMode(),
  viewMode: (localStorage.getItem('sonora-view-mode') as 'simple' | 'advanced') || 'advanced',
  uiLang: localStorage.getItem('sonora-lang') || 'es',
  userPickedZone: false,
  i18nStrings: readCachedI18n(localStorage.getItem('sonora-lang') || 'es'),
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
  mobileQuality:
    (localStorage.getItem('sonora-mobile-quality') as 'original' | 'mp3_320') ||
    (isMobileOrNative() ? 'mp3_320' : 'original'),
  searchOpen: false,
  dspOpen: false,
  queueOpen: false,
  nowPlayingOpen: false,
  displayCastOpen: false,
  trackDetailId: null,
  onboardingOpen: false,

  setTheme: (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('sonora-theme', theme);
    set({ theme });
  },

  setLowPowerMode: (enabled) => {
    document.documentElement.setAttribute('data-low-power', enabled ? 'true' : 'false');
    localStorage.setItem('sonora-low-power', enabled ? 'true' : 'false');
    set({ lowPowerMode: enabled });
  },

  setViewMode: (mode, persist = true) => {
    localStorage.setItem('sonora-view-mode', mode);
    set({ viewMode: mode });
    if (persist) {
      apiPost('/api/settings', { ui_view_mode: mode }).catch(() => {});
    }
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
        const activeCode = bundle.lang || code;
        document.documentElement.lang = activeCode;
        localStorage.setItem('sonora-lang', activeCode);
        writeCachedI18n(activeCode, bundle.strings);
        set({ uiLang: activeCode, i18nStrings: bundle.strings });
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
      writeCachedI18n(bundle.lang, bundle.strings);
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
    const current = get().activeZoneId;
    const picked = get().userPickedZone;
    const playingZone = zones.find((z) => z.isPlaying && z.currentTrack) || zones.find((z) => z.currentTrack);
    if (!picked && playingZone) {
      set({ zones, activeZoneId: playingZone.id });
      return;
    }
    const saved = localStorage.getItem('sonora-zone');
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
    set({ activeZoneId: id, userPickedZone: true });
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
  setDisplayCastOpen: (displayCastOpen) => set({ displayCastOpen }),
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
