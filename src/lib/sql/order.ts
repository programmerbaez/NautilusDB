import { quoteIdentifier, type SqlDialect } from '../transfer/formats';
import { isReadOnlySql } from './destructive';
import type { SortDirection } from '../results/grid';

interface ScanToken {
  kind: 'word' | 'semicolon';
  word: string;
  start: number;
  end: number;
  depth: number;
}

function scan(sql: string): { tokens: ScanToken[]; lastEnd: number } {
  const tokens: ScanToken[] = [];
  let depth = 0;
  let i = 0;
  let lastEnd = 0;
  const n = sql.length;
  const pushWord = (start: number, end: number) => {
    tokens.push({ kind: 'word', word: sql.slice(start, end).toUpperCase(), start, end, depth });
    lastEnd = Math.max(lastEnd, end);
  };

  while (i < n) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < n && sql[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '#') {
      while (i < n && sql[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(sql[i] === '*' && sql[i + 1] === '/')) i += 1;
      i = Math.min(n, i + 2);
      continue;
    }
    if (ch === '$') {
      const tag = sql.slice(i).match(/^\$[A-Za-z_0-9]*\$/);
      if (tag) {
        const delimiter = tag[0];
        const end = sql.indexOf(delimiter, i + delimiter.length);
        i = end < 0 ? n : end + delimiter.length;
        lastEnd = Math.max(lastEnd, i);
        continue;
      }
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < n) {
        if (sql[i] === '\\' && quote !== '`') {
          i += 2;
          continue;
        }
        if (sql[i] === quote) {
          if (sql[i + 1] === quote) {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      lastEnd = Math.max(lastEnd, Math.min(i, n));
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(sql[j])) j += 1;
      pushWord(i, j);
      i = j;
      continue;
    }
    if (ch === '(') {
      depth += 1;
      i += 1;
      lastEnd = Math.max(lastEnd, i);
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      i += 1;
      lastEnd = Math.max(lastEnd, i);
      continue;
    }
    if (ch === ';') {
      tokens.push({ kind: 'semicolon', word: ';', start: i, end: i + 1, depth });
      i += 1;
      continue;
    }
    i += 1;
    lastEnd = Math.max(lastEnd, i);
  }
  return { tokens, lastEnd };
}

const BEFORE_ORDER = new Set(['LIMIT', 'OFFSET', 'FETCH', 'FOR', 'OPTION', 'LOCK']);
const UNSUPPORTED = new Set(['UNION', 'INTERSECT', 'EXCEPT', 'INTO', 'ORDER']);

/**
 * Añade ORDER BY a una única lectura SQL segura sin ORDER BY previo.
 * Devuelve null si la sentencia no es apta para reordenar en el servidor.
 */
export function orderByQuery(
  sql: string,
  column: string,
  direction: SortDirection,
  dialect: SqlDialect
): string | null {
  if (!column.trim() || !isReadOnlySql(sql)) return null;
  const { tokens, lastEnd } = scan(sql);
  const statements: ScanToken[][] = [];
  let current: ScanToken[] = [];
  for (const token of tokens) {
    if (token.kind === 'semicolon' && token.depth === 0) {
      if (current.length) statements.push(current);
      current = [];
    } else {
      current.push(token);
    }
  }
  if (current.length) statements.push(current);
  if (statements.length !== 1) return null;

  const words = statements[0].filter((token) => token.depth === 0);
  if (!words.length) return null;
  const first = words[0].word;
  const supportedStart =
    first === 'SELECT' ||
    (first === 'WITH' && words.some((token) => token.word === 'SELECT'));
  if (!supportedStart) return null;
  if (words.some((token) => UNSUPPORTED.has(token.word))) return null;
  if (words.some((token) => ['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(token.word))) {
    return null;
  }

  const clause = `ORDER BY ${quoteIdentifier(column, dialect)} ${direction.toUpperCase()}`;
  const boundary = words.find((token) => BEFORE_ORDER.has(token.word));
  if (boundary) {
    const prefix = sql.slice(0, boundary.start);
    const separator = /[\s(]$/.test(prefix) ? '' : ' ';
    return `${prefix}${separator}${clause} ${sql.slice(boundary.start).trimStart()}`;
  }
  const last = tokens[tokens.length - 1];
  const insertAt = last?.kind === 'semicolon' && last.depth === 0 ? last.start : lastEnd;
  if (!insertAt) return null;
  return `${sql.slice(0, insertAt).trimEnd()} ${clause}${sql.slice(insertAt)}`;
}
