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
