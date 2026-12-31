import {
  DEFAULT_SETTINGS,
  FONT_SIZES,
  HISTORY_LIMITS,
  PAGE_SIZES,
  QUERY_TIMEOUT_MAX,
  QUERY_TIMEOUT_MIN,
  loadSettings,
  writeSetting,
  type EditorTabSize,
  type FontSize,
  type HistoryLimit,
  type PageSize
} from './settings';

export { PAGE_SIZES };
export type { EditorTabSize, FontSize, HistoryLimit, PageSize };

export interface HistoryEntry {
  profileId: string;
  query: string;
  at: number;
}

/** No se guardan consultas que parezcan contener credenciales. */
const SECRET = /password|identified\s+by|^\s*(auth|hello|config\s+set)\b/i;
const HISTORY_KEY = 'nautilus.history';

function readHistory(): HistoryEntry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '') as unknown;
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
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
  history = $state.raw<HistoryEntry[]>(readHistory());
  fontSize = $state<FontSize>(initial.fontSize);
  /** Porcentaje de alto del editor. */
  split = $state(initial.split);
  pageSize = $state<PageSize>(initial.pageSize);
  queryTimeout = $state(initial.queryTimeout);
  confirmDestructive = $state(initial.confirmDestructive);
  historyEnabled = $state(initial.historyEnabled);
  historyLimit = $state<HistoryLimit>(initial.historyLimit);
  editorLineNumbers = $state(initial.editorLineNumbers);
  editorWordWrap = $state(initial.editorWordWrap);
  editorTabSize = $state<EditorTabSize>(initial.editorTabSize);

  record(profileId: string, query: string) {
    if (!this.historyEnabled) return;
    if (SECRET.test(query)) return;
    const rest = this.history.filter((h) => h.profileId !== profileId || h.query !== query);
    this.history = [{ profileId, query, at: Date.now() }, ...rest].slice(0, this.historyLimit);
    writeHistory(this.history);
  }

  clear(profileId: string) {
    this.history = this.history.filter((h) => h.profileId !== profileId);
    writeHistory(this.history);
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
  }

  setHistoryLimit(limit: HistoryLimit) {
    if (!HISTORY_LIMITS.includes(limit)) return;
    this.historyLimit = limit;
    writeSetting(localStorage, 'historyLimit', limit);
    if (this.history.length > limit) {
      this.history = this.history.slice(0, limit);
      writeHistory(this.history);
    }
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
    writeSetting(localStorage, 'editorLineNumbers', this.editorLineNumbers);
    writeSetting(localStorage, 'editorWordWrap', this.editorWordWrap);
    writeSetting(localStorage, 'editorTabSize', this.editorTabSize);
    if (this.history.length > this.historyLimit) {
      this.history = this.history.slice(0, this.historyLimit);
      writeHistory(this.history);
    }
  }
}

export const workbench = new Workbench();
