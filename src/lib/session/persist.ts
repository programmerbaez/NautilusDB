import type { StorageLike } from '$lib/stores/settings';

export const SESSION_KEY = 'nautilus.session';
export const SESSION_FORMAT = 'nautilusdb-session';
export const SESSION_VERSION = 1;
export const MAX_RESTORED_TABS = 50;

export interface TabSnapshot {
  profileId: string;
  title: string;
  text: string;
  page: number;
  executed: string;
  resultIndex: number;
}

export interface SessionSnapshot {
  format: typeof SESSION_FORMAT;
  version: typeof SESSION_VERSION;
  tabs: TabSnapshot[];
  currentIndex: number;
}

export function emptySessionSnapshot(): SessionSnapshot {
  return {
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    tabs: [],
    currentIndex: 0
  };
}

function nonNegativeInteger(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

function sanitizeTab(raw: unknown): TabSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  if (typeof source.profileId !== 'string' || !source.profileId.trim()) return null;
  return {
    profileId: source.profileId,
    title: typeof source.title === 'string' ? source.title.trim().slice(0, 120) : '',
    text: typeof source.text === 'string' ? source.text : '',
    page: nonNegativeInteger(source.page),
    executed: typeof source.executed === 'string' ? source.executed : '',
    resultIndex: nonNegativeInteger(source.resultIndex)
  };
}

export function sanitizeSessionSnapshot(
  raw: unknown,
  allowedProfiles?: ReadonlySet<string>
): SessionSnapshot {
  if (!raw || typeof raw !== 'object') return emptySessionSnapshot();
  const source = raw as Record<string, unknown>;
  if (source.format !== SESSION_FORMAT || source.version !== SESSION_VERSION) {
    return emptySessionSnapshot();
  }
  if (!Array.isArray(source.tabs)) return emptySessionSnapshot();
  const rawCurrent = nonNegativeInteger(source.currentIndex);
  const tabs: TabSnapshot[] = [];
  let currentIndex = -1;
  for (let index = 0; index < source.tabs.length && tabs.length < MAX_RESTORED_TABS; index += 1) {
    const tab = sanitizeTab(source.tabs[index]);
    if (!tab) continue;
    if (allowedProfiles && !allowedProfiles.has(tab.profileId)) continue;
    if (index === rawCurrent) currentIndex = tabs.length;
    tabs.push(tab);
  }
  if (currentIndex < 0) {
    currentIndex = tabs.length ? Math.min(rawCurrent, tabs.length - 1) : 0;
  }
  return {
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    tabs,
    currentIndex
  };
}

export function loadSessionSnapshot(storage: StorageLike = localStorage): SessionSnapshot {
  try {
    const raw = storage.getItem(SESSION_KEY);
    if (raw === null) return emptySessionSnapshot();
    return sanitizeSessionSnapshot(JSON.parse(raw) as unknown);
  } catch {
    return emptySessionSnapshot();
  }
}

export function saveSessionSnapshot(
  storage: StorageLike,
  snapshot: SessionSnapshot
): SessionSnapshot {
  const clean = sanitizeSessionSnapshot(snapshot);
  try {
    storage.setItem(SESSION_KEY, JSON.stringify(clean));
  } catch {
    /* se mantiene en memoria */
  }
  return clean;
}

/** Hay cambios sin guardar si hay texto y difiere de la última consulta ejecutada. */
export function isTabDirty(text: string, executed: string): boolean {
  return text.trim() !== '' && text !== executed;
}

/** Pestaña que debe quedar activa tras cerrar una pestaña de la barra. */
export function tabSelectionAfterClose(
  ids: readonly string[],
  currentId: string | null,
  closingId: string
): string | null {
  const index = ids.indexOf(closingId);
  const remaining = ids.filter((id) => id !== closingId);
  if (currentId !== closingId) {
    return currentId !== null && remaining.includes(currentId) ? currentId : (remaining[0] ?? null);
  }
  return remaining[Math.max(0, index - 1)] ?? null;
}
