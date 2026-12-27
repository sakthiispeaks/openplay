import { CustomAppearance, EqualizerPreset, PerVideoSettings, RecentMediaItem, SceneBookmark, SubtitleStyle, ThemeId } from '../types';

export const DEFAULT_APPEARANCE: CustomAppearance = {
  accentColor: null,
  wallpaperDataUrl: null,
  showContinueWatching: true,
  showDropHint: true,
};

export const ACCENT_SWATCHES = [
  '#ff0033',
  '#f43f5e',
  '#f97316',
  '#f59e0b',
  '#10b981',
  '#06b6d4',
  '#38bdf8',
  '#6366f1',
  '#a855f7',
  '#f1f1f1',
];

export interface ThemeOption {
  id: ThemeId;
  name: string;
  bg: string;
  accent: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'youtube-dark', name: 'Dark Red', bg: '#0f0f0f', accent: '#ff0033' },
  { id: 'oled', name: 'OLED Black', bg: '#000000', accent: '#f1f1f1' },
  { id: 'light', name: 'Light', bg: '#f9f9f9', accent: '#ff0033' },
  { id: 'midnight', name: 'Midnight', bg: '#0b1220', accent: '#38bdf8' },
  { id: 'amber', name: 'Amber', bg: '#141210', accent: '#f59e0b' },
];

export const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_PRESETS: EqualizerPreset[] = [
  { id: 'flat', name: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass', name: 'Bass Boost', gains: [7, 6, 4, 2, 0, 0, 0, 1, 2, 2] },
  { id: 'vocal', name: 'Vocal Clarity', gains: [-2, -2, -1, 1, 4, 5, 4, 2, 0, -1] },
  { id: 'cinema', name: 'Cinema', gains: [4, 3, 1, 0, -1, 1, 3, 4, 4, 3] },
  { id: 'treble', name: 'Treble Boost', gains: [-1, 0, 0, 0, 1, 2, 4, 6, 7, 6] },
  { id: 'night', name: 'Night Mode', gains: [-4, -3, -1, 1, 3, 3, 1, -1, -3, -4] },
];

const RECENT_KEY = 'openplay:recent-media:v1';
const MAX_RECENT = 12;

export function loadRecentMedia(): RecentMediaItem[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecentMedia(items: RecentMediaItem[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(items.slice(0, MAX_RECENT)));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertRecentMedia(
  currentList: RecentMediaItem[],
  item: RecentMediaItem
): RecentMediaItem[] {
  const key = item.path || item.name;
  const filtered = currentList.filter((x) => (x.path || x.name) !== key);
  const next = [item, ...filtered].slice(0, MAX_RECENT);
  saveRecentMedia(next);
  return next;
}

export function formatBandLabel(freq: number): string {
  return freq >= 1000 ? `${freq / 1000}k` : `${freq}`;
}

export interface PersistedSettings {
  volume: number;
  playbackRate: number;
  eqEnabled: boolean;
  eqPresetId: string;
  eqGains: number[];
  audioBoost: number;
  subtitleStyle: SubtitleStyle;
  theme: ThemeId;
  appearance: CustomAppearance;
  ambientMode: boolean;
  stableVolume: boolean;
  naturalScroll: boolean;
}

const SETTINGS_KEY = 'openplay:settings:v1';

export function loadSettings(): Partial<PersistedSettings> {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveSettings(settings: PersistedSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

const BOOKMARKS_KEY = 'openplay:bookmarks:v1';

export function loadAllBookmarks(): Record<string, SceneBookmark[]> {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveAllBookmarks(map: Record<string, SceneBookmark[]>): void {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

const VIDEO_PREFS_KEY = 'openplay:per-video-prefs:v1';

export function loadPerVideoSettings(key: string): PerVideoSettings | null {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(VIDEO_PREFS_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, PerVideoSettings>;
    return map?.[key] ?? null;
  } catch {
    return null;
  }
}

export function savePerVideoSettings(key: string, patch: PerVideoSettings): void {
  if (!key) return;
  try {
    const raw = localStorage.getItem(VIDEO_PREFS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, PerVideoSettings>) : {};
    map[key] = { ...(map[key] ?? {}), ...patch };
    localStorage.setItem(VIDEO_PREFS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

const FAVORITES_KEY = 'openplay:favorites:v1';

export function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFavorites(paths: string[]): void {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(paths));
  } catch {
    // ignore storage quota errors
  }
}
