import type { Cell } from '../types/database';

export interface RedisField {
  field: string;
  value: string;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };

export function documentIdJson(document: unknown): string | null {
  if (!document || typeof document !== 'object' || Array.isArray(document)) return null;
  if (!('_id' in document)) return null;
  const id = (document as Record<string, unknown>)._id;
  if (id === undefined) return null;
  return JSON.stringify(id);
}

export function documentText(document: unknown): string {
  try {
    return JSON.stringify(document, null, 2) ?? '{}';
  } catch {
    return '{}';
  }
}

/** Valida que el texto sea un objeto JSON; conserva el texto original para enviarlo al backend. */
export function parseDocumentObject(
  text: string,
  messages?: { invalid?: string; object?: string }
): ParseResult<string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      message:
        messages?.invalid ?? (error instanceof Error ? error.message : 'JSON no válido.')
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, message: messages?.object ?? 'El documento debe ser un objeto JSON.' };
  }
  return { ok: true, value: text };
}

function scalarText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** HGETALL llega como pares alternos campo/valor, normalmente dentro de un único elemento. */
export function redisHashPairs(documents: unknown[]): RedisField[] {
  let items = documents;
  if (items.length === 1 && Array.isArray(items[0])) items = items[0];
  if (items.length === 1 && items[0] && typeof items[0] === 'object' && !Array.isArray(items[0])) {
    return Object.entries(items[0] as Record<string, unknown>).map(([field, value]) => ({
      field,
      value: scalarText(value)
    }));
  }
  const pairs: RedisField[] = [];
  for (let index = 0; index + 1 < items.length; index += 2) {
    pairs.push({
      field: scalarText(items[index]),
      value: scalarText(items[index + 1])
    });
  }
  return pairs;
}

export function redisStringValue(documents: unknown[]): string {
  const first = documents[0];
  const value = Array.isArray(first) ? first[0] : first;
  return scalarText(value);
}

export function redisValueCell(raw: string): Cell {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { $binary?: { base64?: unknown; length?: unknown } };
      const wrapper = parsed?.$binary;
      if (
        wrapper &&
        typeof wrapper.base64 === 'string' &&
        typeof wrapper.length === 'number'
      ) {
        return { kind: 'binary', base64: wrapper.base64, length: wrapper.length };
      }
    } catch {
      // Texto normal que empieza por llave.
    }
  }
  return { kind: 'text', value: raw };
}

export interface RedisZsetRow {
  member: string;
  score: string | null;
}

export interface RedisStreamEntry {
  id: string;
  fields: RedisField[];
}

function flattenDocuments(documents: unknown[]): unknown[] {
  if (documents.length === 1 && Array.isArray(documents[0])) return documents[0];
  return documents;
}

/** Lista ordenada: cada documento es un valor, o el primer documento contiene el arreglo. */
export function redisListValues(documents: unknown[]): string[] {
  return flattenDocuments(documents).map(scalarText);
}

/** Conjunto: cada documento es un miembro, o el primer documento contiene el arreglo. */
export function redisSetMembers(documents: unknown[]): string[] {
  return flattenDocuments(documents).map(scalarText);
}

/** ZRANGE WITHSCORES llega como miembros y puntuaciones alternos. */
export function redisZsetRows(documents: unknown[]): RedisZsetRow[] {
  const items = flattenDocuments(documents);
  const numeric = (value: unknown) => {
    if (typeof value === 'number') return Number.isFinite(value);
    if (typeof value !== 'string' || value.trim() === '') return false;
    return Number.isFinite(Number(value));
  };
  const paired =
    items.length % 2 === 0 &&
    items.length > 0 &&
    items.every((item, index) => index % 2 === 0 || numeric(item));
  if (!paired) return items.map((item) => ({ member: scalarText(item), score: null }));
  const rows: RedisZsetRow[] = [];
  for (let index = 0; index + 1 < items.length; index += 2) {
    rows.push({ member: scalarText(items[index]), score: scalarText(items[index + 1]) });
  }
  return rows;
}

function streamEntry(raw: unknown): RedisStreamEntry | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const [id, fields] = raw;
  if (!Array.isArray(fields)) return null;
  const pairs: RedisField[] = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    pairs.push({ field: scalarText(fields[index]), value: scalarText(fields[index + 1]) });
  }
  return { id: scalarText(id), fields: pairs };
}

/** XRANGE devuelve entradas [id, [campo, valor, ...]]. */
export function redisStreamEntries(documents: unknown[]): RedisStreamEntry[] {
  let items = documents;
  if (
    items.length === 1 &&
    Array.isArray(items[0]) &&
    items[0].length > 0 &&
    Array.isArray(items[0][0])
  ) {
    items = items[0];
  }
  const entries: RedisStreamEntry[] = [];
  for (const item of items) {
    const entry = streamEntry(item);
    if (entry) entries.push(entry);
  }
  return entries;
}

/** GET devuelve un valor escalar; objetos o arreglos se muestran como árbol JSON. */
export function redisScalarString(documents: unknown[]): string | null {
  const items = flattenDocuments(documents);
  if (items.length !== 1) return null;
  const value = items[0];
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return scalarText(value);
  }
  if (value === null || value === undefined) return '';
  return null;
}
