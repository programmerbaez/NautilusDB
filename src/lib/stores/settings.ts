export type ThemePreference = 'system' | 'light' | 'dark';
export type LocalePreference = 'system' | 'es' | 'en';
export type UpdateChannel = 'stable' | 'beta';

export const FONT_SIZES = [12, 13, 15] as const;
export type FontSize = (typeof FONT_SIZES)[number];

export const PAGE_SIZES = [100, 500, 1000, 5000] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

export const HISTORY_LIMITS = [50, 100, 200, 500] as const;
export type HistoryLimit = (typeof HISTORY_LIMITS)[number];

export const HISTORY_RETENTION_DAYS = [1, 7, 30, 90, 0] as const;
export type HistoryRetentionDays = (typeof HISTORY_RETENTION_DAYS)[number];

export const EDITOR_TAB_SIZES = [2, 4] as const;
export type EditorTabSize = (typeof EDITOR_TAB_SIZES)[number];

export const QUERY_TIMEOUT_MIN = 5;
export const QUERY_TIMEOUT_MAX = 600;
export const DEFAULT_QUERY_TIMEOUT = 60;
export const DEFAULT_HISTORY_LIMIT: HistoryLimit = 200;
export const DEFAULT_HISTORY_RETENTION_DAYS: HistoryRetentionDays = 30;

export const SETTINGS_FORMAT = 'nautilusdb-settings';
export const SETTINGS_VERSION = 1;

export const STORAGE_KEYS = {
  theme: 'nautilus.theme',
  locale: 'nautilus.locale',
  updateChannel: 'nautilus.updateChannel',
  history: 'nautilus.history',
  fontSize: 'nautilus.font',
  split: 'nautilus.split',
  pageSize: 'nautilus.pageSize',
  queryTimeout: 'nautilus.queryTimeout',
  confirmDestructive: 'nautilus.confirmDestructive',
  historyEnabled: 'nautilus.historyEnabled',
  historyLimit: 'nautilus.historyLimit',
  historyRetentionDays: 'nautilus.historyRetentionDays',
  editorLineNumbers: 'nautilus.editorLineNumbers',
  editorWordWrap: 'nautilus.editorWordWrap',
  editorTabSize: 'nautilus.editorTabSize'
} as const;

export interface SettingsValues {
  theme: ThemePreference;
  locale: LocalePreference;
  updateChannel: UpdateChannel;
  fontSize: FontSize;
  split: number;
  pageSize: PageSize;
  queryTimeout: number;
  confirmDestructive: boolean;
  historyEnabled: boolean;
  historyLimit: HistoryLimit;
  historyRetentionDays: HistoryRetentionDays;
  editorLineNumbers: boolean;
  editorWordWrap: boolean;
  editorTabSize: EditorTabSize;
}

export const DEFAULT_SETTINGS: SettingsValues = {
  theme: 'system',
  locale: 'system',
  updateChannel: 'stable',
  fontSize: 13,
  split: 35,
  pageSize: 500,
  queryTimeout: DEFAULT_QUERY_TIMEOUT,
  confirmDestructive: true,
  historyEnabled: true,
  historyLimit: DEFAULT_HISTORY_LIMIT,
  historyRetentionDays: DEFAULT_HISTORY_RETENTION_DAYS,
  editorLineNumbers: true,
  editorWordWrap: false,
  editorTabSize: 2
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const isOneOf = <T extends string | number>(value: unknown, options: readonly T[]): value is T =>
  options.includes(value as T);

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';

function clampTimeout(value: number): number {
  return Math.min(QUERY_TIMEOUT_MAX, Math.max(QUERY_TIMEOUT_MIN, Math.round(value)));
}

export function sanitizeSettings(raw: unknown): SettingsValues {
  const source = typeof raw === 'object' && raw ? (raw as Record<string, unknown>) : {};
  const split =
    typeof source.split === 'number' && Number.isFinite(source.split)
      ? Math.min(75, Math.max(15, source.split))
      : DEFAULT_SETTINGS.split;
  return {
    theme: isOneOf(source.theme, ['system', 'light', 'dark'] as const)
      ? source.theme
      : DEFAULT_SETTINGS.theme,
    locale: isOneOf(source.locale, ['system', 'es', 'en'] as const)
      ? source.locale
      : DEFAULT_SETTINGS.locale,
    updateChannel: isOneOf(source.updateChannel, ['stable', 'beta'] as const)
      ? source.updateChannel
      : DEFAULT_SETTINGS.updateChannel,
    fontSize: isOneOf(source.fontSize, FONT_SIZES) ? source.fontSize : DEFAULT_SETTINGS.fontSize,
    split,
    pageSize: isOneOf(source.pageSize, PAGE_SIZES) ? source.pageSize : DEFAULT_SETTINGS.pageSize,
    queryTimeout:
      typeof source.queryTimeout === 'number' && Number.isFinite(source.queryTimeout)
        ? clampTimeout(source.queryTimeout)
        : DEFAULT_SETTINGS.queryTimeout,
    confirmDestructive: isBoolean(source.confirmDestructive)
      ? source.confirmDestructive
      : DEFAULT_SETTINGS.confirmDestructive,
    historyEnabled: isBoolean(source.historyEnabled)
      ? source.historyEnabled
      : DEFAULT_SETTINGS.historyEnabled,
    historyLimit: isOneOf(source.historyLimit, HISTORY_LIMITS)
      ? source.historyLimit
      : DEFAULT_SETTINGS.historyLimit,
    historyRetentionDays: isOneOf(source.historyRetentionDays, HISTORY_RETENTION_DAYS)
      ? source.historyRetentionDays
      : DEFAULT_SETTINGS.historyRetentionDays,
    editorLineNumbers: isBoolean(source.editorLineNumbers)
      ? source.editorLineNumbers
      : DEFAULT_SETTINGS.editorLineNumbers,
    editorWordWrap: isBoolean(source.editorWordWrap)
      ? source.editorWordWrap
      : DEFAULT_SETTINGS.editorWordWrap,
    editorTabSize: isOneOf(source.editorTabSize, EDITOR_TAB_SIZES)
      ? source.editorTabSize
      : DEFAULT_SETTINGS.editorTabSize
  };
}

function readRaw(storage: StorageLike, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function readJson(storage: StorageLike, key: string): unknown {
  const value = readRaw(storage, key);
  if (value === null) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export function loadSettings(storage: StorageLike = localStorage): SettingsValues {
  return sanitizeSettings({
    theme: readRaw(storage, STORAGE_KEYS.theme) ?? undefined,
    locale: readRaw(storage, STORAGE_KEYS.locale) ?? undefined,
    updateChannel: readRaw(storage, STORAGE_KEYS.updateChannel) ?? undefined,
    fontSize: readJson(storage, STORAGE_KEYS.fontSize),
    split: readJson(storage, STORAGE_KEYS.split),
    pageSize: readJson(storage, STORAGE_KEYS.pageSize),
    queryTimeout: readJson(storage, STORAGE_KEYS.queryTimeout),
    confirmDestructive: readJson(storage, STORAGE_KEYS.confirmDestructive),
    historyEnabled: readJson(storage, STORAGE_KEYS.historyEnabled),
    historyLimit: readJson(storage, STORAGE_KEYS.historyLimit),
    historyRetentionDays: readJson(storage, STORAGE_KEYS.historyRetentionDays),
    editorLineNumbers: readJson(storage, STORAGE_KEYS.editorLineNumbers),
    editorWordWrap: readJson(storage, STORAGE_KEYS.editorWordWrap),
    editorTabSize: readJson(storage, STORAGE_KEYS.editorTabSize)
  });
}

const RAW_KEYS = new Set<keyof SettingsValues>(['theme', 'locale', 'updateChannel']);

export function writeSetting<K extends keyof SettingsValues>(
  storage: StorageLike,
  key: K,
  value: SettingsValues[K]
): void {
  try {
    storage.setItem(
      STORAGE_KEYS[key],
      RAW_KEYS.has(key) ? String(value) : JSON.stringify(value)
    );
  } catch {
    /* se mantiene en memoria */
  }
}

export function saveSettings(storage: StorageLike, values: SettingsValues): void {
  const clean = sanitizeSettings(values);
  (Object.keys(clean) as (keyof SettingsValues)[]).forEach((key) =>
    writeSetting(storage, key, clean[key])
  );
}

export interface SettingsExport {
  format: typeof SETTINGS_FORMAT;
  version: typeof SETTINGS_VERSION;
  exportedAt: string;
  settings: SettingsValues;
}

export function buildSettingsExport(values: SettingsValues, now = new Date()): SettingsExport {
  return {
    format: SETTINGS_FORMAT,
    version: SETTINGS_VERSION,
    exportedAt: now.toISOString(),
    settings: sanitizeSettings(values)
  };
}

export function serializeSettings(values: SettingsValues, now = new Date()): string {
  return JSON.stringify(buildSettingsExport(values, now), null, 2);
}

export function formatTimeout(seconds: number): string {
  return String(clampTimeout(seconds));
}
