import {
  DEFAULT_SETTINGS,
  FONT_SIZES,
  HISTORY_LIMITS,
  HISTORY_RETENTION_DAYS,
  PAGE_SIZES,
  QUERY_TIMEOUT_MAX,
  QUERY_TIMEOUT_MIN,
  loadSettings,
  writeSetting,
  type EditorTabSize,
  type FontSize,
  type HistoryLimit,
  type HistoryRetentionDays,
  type PageSize
} from './settings';
import {
  sanitizeHistory,
  serializeHistory,
  toggleHistoryFavorite,
  type HistoryEntry
} from '../history/history';
import { hasSecret } from '../security/secrets';

export { PAGE_SIZES };
export type { EditorTabSize, FontSize, HistoryEntry, HistoryLimit, HistoryRetentionDays, PageSize };

const HISTORY_KEY = 'nautilus.history';

function readHistory(
  limit: HistoryLimit,
  retentionDays: HistoryRetentionDays,
  enabled: boolean
): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw === null) return [];
    const clean = sanitizeHistory(JSON.parse(raw) as unknown, {
      limit,
      retentionDays,
      enabled
    });
    if (raw !== JSON.stringify(clean)) writeHistory(clean);
    return clean;
  } catch {
    return [];
  }
}

function writeHistory(entries: HistoryEntry[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
  } catch {
    /* se mantiene en memoria */
  }
}

const initial = loadSettings();

class Workbench {
  history = $state.raw<HistoryEntry[]>(
    readHistory(initial.historyLimit, initial.historyRetentionDays, initial.historyEnabled)
  );
  fontSize = $state<FontSize>(initial.fontSize);
  /** Porcentaje de alto del editor. */
  split = $state(initial.split);
  pageSize = $state<PageSize>(initial.pageSize);
  queryTimeout = $state(initial.queryTimeout);
  confirmDestructive = $state(initial.confirmDestructive);
  historyEnabled = $state(initial.historyEnabled);
  historyLimit = $state<HistoryLimit>(initial.historyLimit);
  historyRetentionDays = $state<HistoryRetentionDays>(initial.historyRetentionDays);
  editorLineNumbers = $state(initial.editorLineNumbers);
  editorWordWrap = $state(initial.editorWordWrap);
  editorTabSize = $state<EditorTabSize>(initial.editorTabSize);

  private applyHistory(entries: HistoryEntry[], now = Date.now()) {
    this.history = sanitizeHistory(entries, {
      now,
      limit: this.historyLimit,
      retentionDays: this.historyRetentionDays,
      enabled: this.historyEnabled
    });
    writeHistory(this.history);
  }

  record(profileId: string, query: string) {
    if (!this.historyEnabled || hasSecret(query)) return;
    const previous = this.history.find((h) => h.profileId === profileId && h.query === query);
    const rest = this.history.filter((h) => h.profileId !== profileId || h.query !== query);
    const entry: HistoryEntry = { profileId, query, at: Date.now() };
    if (previous?.favorite) entry.favorite = true;
    this.applyHistory([entry, ...rest]);
  }

  toggleFavorite(profileId: string, query: string) {
    this.applyHistory(toggleHistoryFavorite(this.history, profileId, query));
  }

  clear(profileId: string) {
    this.history = this.history.filter((h) => h.profileId !== profileId);
    writeHistory(this.history);
  }

  clearAll() {
    this.history = [];
    writeHistory([]);
  }

  pruneExpired() {
    if (!this.historyEnabled) return;
    const next = sanitizeHistory(this.history, {
      limit: this.historyLimit,
      retentionDays: this.historyRetentionDays
    });
    if (next.length !== this.history.length) {
      this.history = next;
      writeHistory(next);
    }
  }

  exportHistory(now = new Date()): string {
    return serializeHistory(this.history, now);
  }

  cycleFont() {
    this.setFontSize(FONT_SIZES[(FONT_SIZES.indexOf(this.fontSize) + 1) % FONT_SIZES.length]);
  }

  setFontSize(size: FontSize) {
    if (!FONT_SIZES.includes(size)) return;
    this.fontSize = size;
    writeSetting(localStorage, 'fontSize', size);
  }

  resize(percent: number) {
    this.split = Math.min(75, Math.max(15, percent));
    writeSetting(localStorage, 'split', this.split);
  }

  setPageSize(size: PageSize) {
    if (!PAGE_SIZES.includes(size)) return;
    this.pageSize = size;
    writeSetting(localStorage, 'pageSize', size);
  }

  setQueryTimeout(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    this.queryTimeout = Math.min(
      QUERY_TIMEOUT_MAX,
      Math.max(QUERY_TIMEOUT_MIN, Math.round(seconds))
    );
    writeSetting(localStorage, 'queryTimeout', this.queryTimeout);
  }

  setConfirmDestructive(value: boolean) {
    this.confirmDestructive = value;
    writeSetting(localStorage, 'confirmDestructive', value);
  }

  setHistoryEnabled(value: boolean) {
    this.historyEnabled = value;
    writeSetting(localStorage, 'historyEnabled', value);
    if (!value) {
      this.history = [];
      writeHistory([]);
    } else {
      this.pruneExpired();
    }
  }

  setHistoryLimit(limit: HistoryLimit) {
    if (!HISTORY_LIMITS.includes(limit)) return;
    this.historyLimit = limit;
    writeSetting(localStorage, 'historyLimit', limit);
    this.applyHistory(this.history);
  }

  setHistoryRetentionDays(days: HistoryRetentionDays) {
    if (!HISTORY_RETENTION_DAYS.includes(days)) return;
    this.historyRetentionDays = days;
    writeSetting(localStorage, 'historyRetentionDays', days);
    this.applyHistory(this.history);
  }

  setEditorLineNumbers(value: boolean) {
    this.editorLineNumbers = value;
    writeSetting(localStorage, 'editorLineNumbers', value);
  }

  setEditorWordWrap(value: boolean) {
    this.editorWordWrap = value;
    writeSetting(localStorage, 'editorWordWrap', value);
  }

  setEditorTabSize(size: EditorTabSize) {
    if (![2, 4].includes(size)) return;
    this.editorTabSize = size;
    writeSetting(localStorage, 'editorTabSize', size);
  }

  reset() {
    this.fontSize = DEFAULT_SETTINGS.fontSize;
    this.split = DEFAULT_SETTINGS.split;
    this.pageSize = DEFAULT_SETTINGS.pageSize;
    this.queryTimeout = DEFAULT_SETTINGS.queryTimeout;
    this.confirmDestructive = DEFAULT_SETTINGS.confirmDestructive;
    this.historyEnabled = DEFAULT_SETTINGS.historyEnabled;
    this.historyLimit = DEFAULT_SETTINGS.historyLimit;
    this.historyRetentionDays = DEFAULT_SETTINGS.historyRetentionDays;
    this.editorLineNumbers = DEFAULT_SETTINGS.editorLineNumbers;
    this.editorWordWrap = DEFAULT_SETTINGS.editorWordWrap;
    this.editorTabSize = DEFAULT_SETTINGS.editorTabSize;
    writeSetting(localStorage, 'fontSize', this.fontSize);
    writeSetting(localStorage, 'split', this.split);
    writeSetting(localStorage, 'pageSize', this.pageSize);
    writeSetting(localStorage, 'queryTimeout', this.queryTimeout);
    writeSetting(localStorage, 'confirmDestructive', this.confirmDestructive);
    writeSetting(localStorage, 'historyEnabled', this.historyEnabled);
    writeSetting(localStorage, 'historyLimit', this.historyLimit);
    writeSetting(localStorage, 'historyRetentionDays', this.historyRetentionDays);
    writeSetting(localStorage, 'editorLineNumbers', this.editorLineNumbers);
    writeSetting(localStorage, 'editorWordWrap', this.editorWordWrap);
    writeSetting(localStorage, 'editorTabSize', this.editorTabSize);
    this.applyHistory(this.history);
  }
}

export const workbench = new Workbench();
