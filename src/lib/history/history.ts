import { hasSecret, redactSecrets } from '../security/secrets';

export const HISTORY_FORMAT = 'nautilusdb-history';
export const HISTORY_VERSION = 1;
export const DAY_MS = 86_400_000;

export interface HistoryEntry {
  profileId: string;
  query: string;
  at: number;
}

export interface HistoryExportEntry {
  profileId: string;
  query: string;
  at: string;
}

export interface HistoryExport {
  format: typeof HISTORY_FORMAT;
  version: typeof HISTORY_VERSION;
  exportedAt: string;
  entries: HistoryExportEntry[];
}

export interface HistorySanitizeOptions {
  now?: number;
  limit: number;
  retentionDays: number;
  enabled?: boolean;
}

export function isHistoryExpired(entry: HistoryEntry, now: number, retentionDays: number): boolean {
  if (retentionDays <= 0) return false;
  return entry.at < now - retentionDays * DAY_MS;
}

export function sanitizeHistory(raw: unknown, options: HistorySanitizeOptions): HistoryEntry[] {
  if (options.enabled === false || !Array.isArray(raw)) return [];
  const now = options.now ?? Date.now();
  const clean: HistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { profileId, query, at } = item as Record<string, unknown>;
    if (typeof profileId !== 'string' || typeof query !== 'string') continue;
    if (typeof at !== 'number' || !Number.isFinite(at)) continue;
    if (!query.trim() || hasSecret(query)) continue;
    const entry: HistoryEntry = { profileId, query, at };
    if (isHistoryExpired(entry, now, options.retentionDays)) continue;
    clean.push(entry);
    if (clean.length >= options.limit) break;
  }
  return clean;
}

export function buildHistoryExport(entries: HistoryEntry[], now = new Date()): HistoryExport {
  return {
    format: HISTORY_FORMAT,
    version: HISTORY_VERSION,
    exportedAt: now.toISOString(),
    entries: entries
      .filter(
        (entry) =>
          typeof entry.profileId === 'string' &&
          typeof entry.query === 'string' &&
          Number.isFinite(entry.at)
      )
      .map((entry) => ({
        profileId: entry.profileId,
        query: redactSecrets(entry.query),
        at: new Date(entry.at).toISOString()
      }))
  };
}

export function serializeHistory(entries: HistoryEntry[], now = new Date()): string {
  return JSON.stringify(buildHistoryExport(entries, now), null, 2);
}
