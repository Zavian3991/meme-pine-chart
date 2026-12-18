import type { DisplayMode, Timeframe, TokenPair } from '../types/chart';
import type { ActiveIndicatorInstance, SavedIndicator } from '../types/pine';
import { POPULAR_MEMECOINS } from './marketData';

const STORAGE_KEYS = {
  USER_INDICATORS: 'memepine:v1:user_indicators',
  ACTIVE_INDICATORS: 'memepine:v1:active_indicators',
  WATCHLIST: 'memepine:v1:watchlist',
  RECENT_TOKENS: 'memepine:v1:recent_tokens',
  SETTINGS: 'memepine:v1:settings',
} as const;

const MAX_RECENT_TOKENS = 25;

export interface RecentTokenEntry {
  pair: TokenPair;
  viewedAt: number;
}

export interface UserSettings {
  selectedPair?: TokenPair;
  timeframe: Timeframe;
  displayMode: DisplayMode;
  showVolume: boolean;
  rightPanelOpen: boolean;
}

const DEFAULT_SETTINGS: UserSettings = {
  timeframe: '15m',
  displayMode: 'price',
  showVolume: true,
  rightPanelOpen: true,
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return fallback;
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / private-mode storage errors
  }
}

/** Load user-imported/custom Pine Script indicators from localStorage. */
export function loadUserIndicators(): SavedIndicator[] {
  const list = safeReadJson<SavedIndicator[]>(STORAGE_KEYS.USER_INDICATORS, []);
  return Array.isArray(list) ? list : [];
}

/** Save or update a user-imported Pine Script indicator in localStorage. */
export function saveUserIndicator(indicator: SavedIndicator): SavedIndicator[] {
  const existing = loadUserIndicators();
  const idx = existing.findIndex((item) => item.id === indicator.id);
  const updated =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? indicator : item))
      : [indicator, ...existing];
  safeWriteJson(STORAGE_KEYS.USER_INDICATORS, updated);
  return updated;
}

/** Delete a user-imported Pine Script indicator by ID. */
export function deleteUserIndicator(id: string): SavedIndicator[] {
  const existing = loadUserIndicators();
  const updated = existing.filter((item) => item.id !== id);
  safeWriteJson(STORAGE_KEYS.USER_INDICATORS, updated);
  return updated;
}

/** Load active indicator instances attached to the chart. */
export function loadActiveIndicators(): ActiveIndicatorInstance[] {
  const list = safeReadJson<ActiveIndicatorInstance[]>(
    STORAGE_KEYS.ACTIVE_INDICATORS,
    []
  );
  return Array.isArray(list) ? list : [];
}

/** Persist active indicator instances attached to the chart. */
export function saveActiveIndicators(instances: ActiveIndicatorInstance[]): void {
  safeWriteJson(STORAGE_KEYS.ACTIVE_INDICATORS, instances);
}

/** Load user watchlist (defaults to top popular memecoins on first visit). */
export function loadWatchlist(): TokenPair[] {
  const list = safeReadJson<TokenPair[] | null>(STORAGE_KEYS.WATCHLIST, null);
  if (Array.isArray(list) && list.length > 0) {
    return list;
  }
  return POPULAR_MEMECOINS.slice(0, 6);
}

/** Persist user watchlist. */
export function saveWatchlist(pairs: TokenPair[]): void {
  safeWriteJson(STORAGE_KEYS.WATCHLIST, pairs);
}

/** Add or remove a pair from the watchlist and return the updated list. */
export function toggleWatchlistPair(pair: TokenPair): TokenPair[] {
  const current = loadWatchlist();
  const exists = current.some(
    (p) => p.pairAddress.toLowerCase() === pair.pairAddress.toLowerCase()
  );
  const updated = exists
    ? current.filter(
        (p) => p.pairAddress.toLowerCase() !== pair.pairAddress.toLowerCase()
      )
    : [pair, ...current];
  saveWatchlist(updated);
  return updated;
}

/** Check whether a pair address is currently in the watchlist. */
export function isPairInWatchlist(
  pairAddress: string,
  watchlist?: TokenPair[]
): boolean {
  const list = watchlist ?? loadWatchlist();
  const target = pairAddress.toLowerCase();
  return list.some((p) => p.pairAddress.toLowerCase() === target);
}

/** Load recently viewed tokens history (most recent first). */
export function loadRecentTokens(): RecentTokenEntry[] {
  const list = safeReadJson<RecentTokenEntry[]>(STORAGE_KEYS.RECENT_TOKENS, []);
  if (!Array.isArray(list)) return [];
  return list.filter(
    (entry) =>
      entry &&
      typeof entry.viewedAt === 'number' &&
      entry.pair &&
      typeof entry.pair.pairAddress === 'string' &&
      entry.pair.pairAddress.length > 0
  );
}

/** Record a viewed token pair at the front of history (deduped by pairAddress, capped at 25). */
export function recordRecentToken(pair: TokenPair): RecentTokenEntry[] {
  if (!pair?.pairAddress) return loadRecentTokens();
  const target = pair.pairAddress.toLowerCase();
  const existing = loadRecentTokens().filter(
    (entry) => entry.pair.pairAddress.toLowerCase() !== target
  );
  const updated: RecentTokenEntry[] = [
    { pair, viewedAt: Date.now() },
    ...existing,
  ].slice(0, MAX_RECENT_TOKENS);
  safeWriteJson(STORAGE_KEYS.RECENT_TOKENS, updated);
  return updated;
}

/** Remove a single token pair from recently viewed history by pairAddress. */
export function removeRecentToken(pairAddress: string): RecentTokenEntry[] {
  const target = pairAddress.toLowerCase();
  const updated = loadRecentTokens().filter(
    (entry) => entry.pair.pairAddress.toLowerCase() !== target
  );
  safeWriteJson(STORAGE_KEYS.RECENT_TOKENS, updated);
  return updated;
}

/** Clear all recently viewed token history. */
export function clearRecentTokens(): void {
  safeWriteJson<RecentTokenEntry[]>(STORAGE_KEYS.RECENT_TOKENS, []);
}

/** Load persisted chart & workspace settings. */
export function loadSettings(): UserSettings {
  const stored = safeReadJson<Partial<UserSettings>>(STORAGE_KEYS.SETTINGS, {});
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
  };
}

/** Merge and persist partial chart & workspace settings. */
export function saveSettings(partial: Partial<UserSettings>): UserSettings {
  const merged: UserSettings = {
    ...loadSettings(),
    ...partial,
  };
  safeWriteJson(STORAGE_KEYS.SETTINGS, merged);
  return merged;
}

/** Trigger a browser download of a Pine Script indicator as a `.pine` file. */
export function exportPineScriptFile(name: string, sourceCode: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  const safeSlug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'indicator';
  const filename = safeSlug.endsWith('.pine') ? safeSlug : `${safeSlug}.pine`;

  const blob = new Blob([sourceCode], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Read a user-uploaded `.pine` or `.txt` file into an indicator name and source code. */
export function readPineScriptFile(
  file: File
): Promise<{ name: string; sourceCode: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const sourceCode = typeof reader.result === 'string' ? reader.result : '';
      const name = file.name.replace(/\.(pine|txt|pinescript)$/i, '') || 'Imported Indicator';
      resolve({ name, sourceCode });
    };
    reader.onerror = () => {
      reject(new Error(`Failed to read file "${file.name}"`));
    };
    reader.readAsText(file);
  });
}
