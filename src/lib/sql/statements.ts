export interface StatementOptions {
  engine?: string;
}

export interface SqlStatement {
  from: number;
  to: number;
  end: number;
  text: string;
  index: number;
}

export interface ResolvedStatement {
  from: number;
  to: number;
  text: string;
  index: number;
  total: number;
  selection: boolean;
}

export type SqlIssueCode =
  | 'unterminated-string'
  | 'unterminated-identifier'
  | 'unterminated-comment'
  | 'unterminated-dollar'
  | 'unclosed-paren'
  | 'unmatched-paren';

export interface SqlIssue {
  code: SqlIssueCode;
  from: number;
  to: number;
}

export interface SqlScanResult {
  statements: SqlStatement[];
  issues: SqlIssue[];
}

interface TextRange {
  from: number;
  to: number;
}

interface InternalScan extends SqlScanResult {
  masked: string | null;
}

const WORD = /[A-Za-z0-9_$]/;

function quoteEnd(
  sql: string,
  start: number,
  quote: string,
  engine: string
): { end: number; closed: boolean } {
  let i = start + 1;
  const prev = start > 0 ? sql[start - 1] : '';
  const prevPrev = start > 1 ? sql[start - 2] : '';
  const backslash =
    (engine === 'mariadb' && quote !== '`') ||
    (engine === 'postgresql' &&
      quote === "'" &&
      (prev === 'E' || prev === 'e') &&
      !WORD.test(prevPrev));
  while (i < sql.length) {
    if (backslash && sql[i] === '\\') {
      i += 2;
      continue;
    }
    if (sql[i] === quote) {
      if (sql[i + 1] === quote) {
        i += 2;
        continue;
      }
      return { end: i + 1, closed: true };
    }
    i += 1;
  }
  return { end: sql.length, closed: false };
}

function scanInternal(sql: string, options: StatementOptions, withMask: boolean): InternalScan {
  const engine = options.engine ?? '';
  const statements: SqlStatement[] = [];
  const issues: SqlIssue[] = [];
  const maskedRanges: TextRange[] = [];
  const openParens: number[] = [];
  let i = 0;
  let segmentStart = 0;
  let segmentHasCode = false;
  let depth = 0;

  const blank = (from: number, to: number) => {
    if (withMask) maskedRanges.push({ from, to });
  };

  const finish = (rawTo: number, delimiter: boolean) => {
    if (segmentHasCode) {
      let from = segmentStart;
      while (from < rawTo && /\s/.test(sql[from])) from += 1;
      let to = rawTo;
      while (to > from && /\s/.test(sql[to - 1])) to -= 1;
      if (to > from) {
        statements.push({
          from,
          to,
          end: delimiter ? rawTo + 1 : sql.length,
          text: sql.slice(from, to),
          index: statements.length
        });
      }
    }
    segmentStart = rawTo + (delimiter ? 1 : 0);
    segmentHasCode = false;
  };

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '-' && next === '-') {
      const start = i;
      i += 2;
      while (i < sql.length && sql[i] !== '\n') i += 1;
      blank(start, i);
      continue;
    }
    if (ch === '#' && engine === 'mariadb') {
      const start = i;
      while (i < sql.length && sql[i] !== '\n') i += 1;
      blank(start, i);
      continue;
    }
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      let nested = 0;
      let closed = false;
      while (i < sql.length) {
        if (engine === 'postgresql' && sql[i] === '/' && sql[i + 1] === '*') {
          nested += 1;
          i += 2;
          continue;
        }
        if (sql[i] === '*' && sql[i + 1] === '/') {
          if (nested > 0) {
            nested -= 1;
            i += 2;
            continue;
          }
          i += 2;
          closed = true;
          break;
        }
        i += 1;
      }
      blank(start, i);
      if (!closed) issues.push({ code: 'unterminated-comment', from: start, to: sql.length });
      continue;
    }
    if (ch === '$') {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (tag) {
        const start = i;
        const delimiter = tag[0];
        const end = sql.indexOf(delimiter, i + delimiter.length);
        segmentHasCode = true;
        if (end < 0) {
          i = sql.length;
          issues.push({ code: 'unterminated-dollar', from: start, to: sql.length });
        } else {
          i = end + delimiter.length;
        }
        blank(start, i);
        continue;
      }
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const start = i;
      const result = quoteEnd(sql, start, ch, engine);
      segmentHasCode = true;
      i = result.end;
      if (ch === "'") blank(start, i);
      if (!result.closed) {
        issues.push({
          code: ch === "'" ? 'unterminated-string' : 'unterminated-identifier',
          from: start,
          to: sql.length
        });
      }
      continue;
    }
    if (ch === '(') {
      openParens.push(i);
      depth += 1;
      segmentHasCode = true;
      i += 1;
      continue;
    }
    if (ch === ')') {
      segmentHasCode = true;
      if (openParens.length) {
        openParens.pop();
        depth = Math.max(0, depth - 1);
      } else {
        issues.push({ code: 'unmatched-paren', from: i, to: i + 1 });
      }
      i += 1;
      continue;
    }
    if (ch === ';' && depth === 0) {
      finish(i, true);
      i += 1;
      continue;
    }
    segmentHasCode = true;
    i += 1;
  }
  finish(sql.length, false);

  for (const pos of openParens) {
    issues.push({ code: 'unclosed-paren', from: pos, to: Math.min(sql.length, pos + 1) });
  }

  let masked: string | null = null;
  if (withMask) {
    let out = '';
    let cursor = 0;
    for (const range of maskedRanges) {
      if (range.from < cursor) continue;
      out += sql.slice(cursor, range.from) + ' '.repeat(range.to - range.from);
      cursor = range.to;
    }
    masked = out + sql.slice(cursor);
  }
  return { statements, issues, masked };
}

/** Divide el SQL en sentencias de nivel superior ignorando literales, identificadores y comentarios. */
export function scanSql(sql: string, options: StatementOptions = {}): SqlScanResult {
  const { statements, issues } = scanInternal(sql, options, false);
  return { statements, issues };
}

/** Sustituye literales y comentarios por espacios conservando las posiciones. */
export function maskSql(sql: string, options: StatementOptions = {}): string {
  return scanInternal(sql, options, true).masked ?? sql;
}

/** Devuelve la sentencia que contiene el cursor o la más cercana si está en espacio/comentario. */
export function resolveStatement(
  sql: string,
  from: number,
  to = from,
  options: StatementOptions = {}
): ResolvedStatement | null {
  const { statements } = scanSql(sql, options);
  if (from !== to) {
    return {
      from,
      to,
      text: sql.slice(from, to),
      index: -1,
      total: statements.length,
      selection: true
    };
  }
  if (!statements.length) return null;
  let target = statements.find((statement) => from >= statement.from && from < statement.end);
  if (!target) {
    let distance = Number.POSITIVE_INFINITY;
    for (const statement of statements) {
      const next =
        from < statement.from
          ? statement.from - from
          : from > statement.end
            ? from - statement.end
            : 0;
      if (next < distance) {
        distance = next;
        target = statement;
      }
    }
  }
  if (!target) return null;
  return {
    from: target.from,
    to: target.to,
    text: target.text,
    index: target.index,
    total: statements.length,
    selection: false
  };
}

export function lineColumn(text: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(text.length, offset));
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < clamped; i += 1) {
    if (text[i] === '\n') {
      line += 1;
      lineStart = i + 1;
    }
  }
  return { line, column: clamped - lineStart + 1 };
}
