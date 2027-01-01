export type SqlEngine = 'postgresql' | 'mariadb' | 'sqlite' | 'mongodb' | 'redis';
export type DestructiveKind = 'drop' | 'truncate' | 'delete' | 'update';

interface Token {
  word: string | null;
  depth: number;
  paren?: '(' | ')';
  semicolon?: boolean;
}

function isWordStart(ch: string): boolean {
  return /[A-Za-z_]/.test(ch);
}

function isWordPart(ch: string): boolean {
  return /[A-Za-z0-9_$]/.test(ch);
}

/** Convierte SQL en tokens de palabras y paréntesis, ignorando comentarios y literales. */
function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  let depth = 0;
  let i = 0;
  const n = sql.length;

  const pushWord = (word: string) => tokens.push({ word: word.toUpperCase(), depth });
  const pushParen = (paren: '(' | ')') => tokens.push({ word: null, depth, paren });
  const pushSemicolon = () => tokens.push({ word: null, depth, semicolon: true });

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
      continue;
    }
    if (isWordStart(ch)) {
      let j = i + 1;
      while (j < n && isWordPart(sql[j])) j += 1;
      pushWord(sql.slice(i, j));
      i = j;
      continue;
    }
    if (ch === '(') {
      pushParen('(');
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      pushParen(')');
      i += 1;
      continue;
    }
    if (ch === ';') {
      pushSemicolon();
      i += 1;
      continue;
    }
    i += 1;
  }
  return tokens;
}

function splitStatements(tokens: Token[]): Token[][] {
  const statements: Token[][] = [];
  let current: Token[] = [];
  for (const token of tokens) {
    if (token.semicolon && token.depth === 0) {
      if (current.length) statements.push(current);
      current = [];
    } else {
      current.push(token);
    }
  }
  if (current.length) statements.push(current);
  return statements;
}

function classify(statement: Token[]): DestructiveKind | null {
  const top = statement.filter((token) => token.word && token.depth === 0);
  if (!top.length) return null;
  let index = 0;
  if (top[0].word === 'WITH') {
    const dml = top.findIndex((token) =>
      ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(token.word ?? '')
    );
    if (dml < 0) return null;
    index = dml;
  }
  const first = top[index].word;
  if (first === 'DROP') return 'drop';
  if (first === 'TRUNCATE') return 'truncate';
  if (first === 'DELETE' || first === 'UPDATE') {
    const hasWhere = top.slice(index + 1).some((token) => token.word === 'WHERE');
    return hasWhere ? null : first === 'DELETE' ? 'delete' : 'update';
  }
  return null;
}

/**
 * Devuelve el tipo de sentencia destructiva encontrada (DROP, TRUNCATE o
 * DELETE/UPDATE sin WHERE de nivel superior), ignorando comentarios y literales.
 */
export function destructiveKind(sql: string): DestructiveKind | null {
  for (const statement of splitStatements(tokenize(sql))) {
    const kind = classify(statement);
    if (kind) return kind;
  }
  return null;
}

const READ_ONLY_KEYWORDS = new Set([
  'SELECT',
  'SHOW',
  'VALUES',
  'TABLE',
  'DESCRIBE',
  'DESC'
]);

function isReadOnlyStatement(statement: Token[]): boolean {
  const top = statement.filter((token) => token.word && token.depth === 0);
  if (!top.length) return false;
  if (top[0].word === 'WITH') {
    if (
      statement.some(
        (token) =>
          token.word !== null &&
          ['INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(token.word)
      )
    ) {
      return false;
    }
    return top.some((token) => READ_ONLY_KEYWORDS.has(token.word ?? ''));
  }
  return READ_ONLY_KEYWORDS.has(top[0].word ?? '');
}

/** Todas las sentencias son lecturas, seguras para reejecutarse automáticamente. */
export function isReadOnlySql(sql: string): boolean {
  const statements = splitStatements(tokenize(sql));
  return statements.length > 0 && statements.every(isReadOnlyStatement);
}

export function isSqlEngine(engine: string): engine is SqlEngine {
  return engine === 'postgresql' || engine === 'mariadb' || engine === 'sqlite';
}
