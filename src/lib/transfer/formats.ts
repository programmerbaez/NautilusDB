import type { Cell, ColumnMeta, Engine } from '../types/database';
import { parseJsonLossless, JsonNumber, stringifyJsonLossless } from '../results/json';
import { base64ToHex, hexToBase64 } from '../results/cells';

export type ExportFormat = 'csv' | 'json' | 'sql' | 'sql-dump';
export type SqlDialect = 'sqlite' | 'postgresql' | 'mariadb';

export function sqlDialect(engine: Engine): SqlDialect {
  if (engine === 'postgresql') return 'postgresql';
  if (engine === 'sqlite') return 'sqlite';
  return 'mariadb';
}

export function isSqlEngine(engine: Engine): boolean {
  return engine === 'sqlite' || engine === 'postgresql' || engine === 'mariadb';
}

function needsCsvQuotes(value: string, delimiter: string): boolean {
  return (
    value === '' ||
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r') ||
    /^\s|\s$/.test(value)
  );
}

function csvField(value: string, delimiter: string): string {
  return needsCsvQuotes(value, delimiter) ? `"${value.replace(/"/g, '""')}"` : value;
}

export interface CsvOptions {
  headers?: boolean;
  nullText?: string;
  lineEnding?: '\n' | '\r\n';
}

function csvHeader(columns: ColumnMeta[], delimiter: string): string {
  return columns.map((column) => csvField(column.name, delimiter)).join(delimiter);
}

/** Convierte una celda en el texto que se usa en CSV y en resúmenes de errores. */
export function cellToPlainString(cell: Cell): string {
  switch (cell.kind) {
    case 'null':
      return '';
    case 'bool':
      return cell.value ? 'true' : 'false';
    case 'binary':
      return `0x${base64ToHex(cell.base64)}`;
    case 'text':
    case 'number':
    case 'date':
    case 'json':
      return cell.value;
  }
}

function csvCell(cell: Cell, delimiter: string, nullText = ''): string {
  if (cell.kind === 'null') return nullText === '' ? '' : csvField(nullText, delimiter);
  return csvField(cellToPlainString(cell), delimiter);
}

export function tableToCsv(
  columns: ColumnMeta[],
  rows: Cell[][],
  delimiter = ',',
  options: CsvOptions = {}
): string {
  const lines: string[] = [];
  if (options.headers !== false) lines.push(csvHeader(columns, delimiter));
  const nullText = options.nullText ?? '';
  for (const row of rows) {
    lines.push(row.map((cell) => csvCell(cell, delimiter, nullText)).join(delimiter));
  }
  return `${lines.join(options.lineEnding ?? '\n')}${options.lineEnding ?? '\n'}`;
}

function jsonValue(cell: Cell): string {
  switch (cell.kind) {
    case 'null':
      return 'null';
    case 'bool':
      return cell.value ? 'true' : 'false';
    case 'number':
      return /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(cell.value.trim())
        ? cell.value.trim()
        : JSON.stringify(cell.value);
    case 'json':
      try {
        parseJsonLossless(cell.value);
        return cell.value;
      } catch {
        return JSON.stringify(cell.value);
      }
    case 'binary':
      return JSON.stringify({
        $binary: { base64: cell.base64, length: cell.length }
      });
    case 'text':
    case 'date':
      return JSON.stringify(cell.value);
  }
}

export function tableToJson(columns: ColumnMeta[], rows: Cell[][], pretty = false): string {
  if (rows.length === 0) return '[]\n';
  const lines = rows.map((row) => {
    const entries = columns.map(
      (column, index) => `${JSON.stringify(column.name)}: ${jsonValue(row[index] ?? { kind: 'null' })}`
    );
    if (pretty) {
      return `  {\n${entries.map((entry) => `    ${entry}`).join(',\n')}\n  }`;
    }
    return `    { ${entries.join(', ')} }`;
  });
  return `[\n${lines.join(',\n')}\n]\n`;
}

export function quoteIdentifier(name: string, dialect: SqlDialect): string {
  if (dialect === 'mariadb') return `\`${name.replace(/`/g, '``')}\``;
  return `"${name.replace(/"/g, '""')}"`;
}

/** Referencia de tabla citada: PostgreSQL y MySQL cualifican con esquema/base; SQLite usa la tabla. */
export function quoteTableRef(
  table: string,
  dialect: SqlDialect,
  schema?: string | null
): string {
  const dot = table.indexOf('.');
  const rawSchema = schema || (dot > 0 && dot < table.length - 1 ? table.slice(0, dot) : '');
  const rawTable = dot > 0 && dot < table.length - 1 ? table.slice(dot + 1) : table;
  if ((dialect === 'postgresql' || dialect === 'mariadb') && rawSchema) {
    return `${quoteIdentifier(rawSchema, dialect)}.${quoteIdentifier(rawTable, dialect)}`;
  }
  return quoteIdentifier(rawTable, dialect);
}

export function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function sqlLiteral(cell: Cell, dialect: SqlDialect): string {
  switch (cell.kind) {
    case 'null':
      return 'NULL';
    case 'bool':
      return cell.value ? 'TRUE' : 'FALSE';
    case 'number':
      return /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(cell.value.trim())
        ? cell.value.trim()
        : sqlString(cell.value);
    case 'text':
    case 'date':
    case 'json':
      return sqlString(cell.value);
    case 'binary': {
      const hex = base64ToHex(cell.base64);
      if (dialect === 'sqlite') return `X'${hex}'`;
      if (dialect === 'mariadb') return `X'${hex}'`;
      return `'\\x${hex}'::bytea`;
    }
  }
}

export function buildInsert(
  tableRef: string,
  columns: ColumnMeta[],
  row: Cell[],
  dialect: SqlDialect
): string {
  const names = columns.map((column) => quoteIdentifier(column.name, dialect)).join(', ');
  const values = row.map((cell) => sqlLiteral(cell, dialect)).join(', ');
  return `INSERT INTO ${tableRef} (${names}) VALUES (${values});`;
}

export function tableToSqlInserts(
  columns: ColumnMeta[],
  rows: Cell[][],
  table: string,
  dialect: SqlDialect,
  schema?: string | null
): string {
  const tableRef = quoteTableRef(table, dialect, schema);
  if (rows.length === 0) return '';
  return `${rows.map((row) => buildInsert(tableRef, columns, row, dialect)).join('\n')}\n`;
}

function ensureTrailingSemicolon(ddl: string): string {
  const trimmed = ddl.trim();
  if (!trimmed) return '';
  return trimmed.endsWith(';') ? `${trimmed}\n` : `${trimmed};\n`;
}

export function tableToSqlDump(
  columns: ColumnMeta[],
  rows: Cell[][],
  table: string,
  ddl: string,
  dialect: SqlDialect,
  schema?: string | null
): string {
  const inserts = tableToSqlInserts(columns, rows, table, dialect, schema);
  const body = inserts.replace(/\n$/, '');
  const header = `-- NautilusDB: volcado de ${table}\n`;
  const lines = [header, 'BEGIN;\n', ensureTrailingSemicolon(ddl)];
  if (!ddl.trim()) lines.push('');
  if (body) lines.push(`${body}\n`);
  lines.push('COMMIT;\n');
  return lines.join('');
}

function documentCell(value: unknown): Cell {
  if (value === null || value === undefined) return { kind: 'null' };
  if (typeof value === 'boolean') return { kind: 'bool', value };
  if (typeof value === 'number') return { kind: 'number', value: String(value) };
  if (typeof value === 'string') return { kind: 'text', value };
  return { kind: 'json', value: JSON.stringify(value) };
}

function documentColumns(documents: unknown[]): ColumnMeta[] {
  const seen = new Set<string>();
  const columns: ColumnMeta[] = [];
  for (const document of documents) {
    if (!document || typeof document !== 'object' || Array.isArray(document)) continue;
    for (const key of Object.keys(document as Record<string, unknown>)) {
      if (seen.has(key)) continue;
      seen.add(key);
      columns.push({ name: key, typeName: '', kind: 'text' });
    }
  }
  return columns;
}

export function documentsToJson(documents: unknown[], pretty = true): string {
  if (documents.length === 0) return '[]\n';
  return `${JSON.stringify(documents, null, pretty ? 2 : 0)}\n`;
}

export function documentsToCsv(
  documents: unknown[],
  delimiter = ',',
  options: CsvOptions = {}
): string {
  const flatColumns = documentColumns(documents);
  const hasScalar = documents.some(
    (document) => !document || typeof document !== 'object' || Array.isArray(document)
  );
  const columns = hasScalar
    ? [...flatColumns, { name: 'valor', typeName: '', kind: 'text' as const }]
    : flatColumns;
  if (columns.length === 0) columns.push({ name: 'valor', typeName: '', kind: 'text' });
  const rows = documents.map((document) => {
    const record =
      document && typeof document === 'object' && !Array.isArray(document)
        ? (document as Record<string, unknown>)
        : { valor: document };
    return columns.map((column) => documentCell(record[column.name]));
  });
  return tableToCsv(columns, rows, delimiter, options);
}

/** Convierte el valor crudo de un JSON lossless a celda de texto para importación. */
export function jsonTokenText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof JsonNumber) return value.text;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  return stringifyJsonLossless(value);
}

export function binaryToImportHex(base64: string): string {
  return `0x${base64ToHex(base64)}`;
}

/** Envuelve base64 en el formato JSON de binarios (`$binary`). */
export function binaryJsonPayload(base64: string, length: number): string {
  return JSON.stringify({ $binary: { base64, length } });
}

export function decodeHexLiteral(text: string): { base64: string; length: number } | null {
  const trimmed = text.trim();
  const match = /^(?:0x|\\x)([0-9a-fA-F]*)$/.exec(trimmed);
  if (!match) return null;
  const base64 = hexToBase64(match[1]);
  if (base64 === null) return null;
  return { base64, length: match[1].length / 2 };
}

/** Devuelve el valor base64 de un texto con forma `{"$binary":{"base64":...}}`. */
export function decodeBinaryWrapper(value: unknown): { base64: string; length: number } | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = parseJsonLossless(value) as Record<string, unknown>;
    const wrapper = parsed && typeof parsed === 'object' ? (parsed.$binary as Record<string, unknown>) : null;
    if (!wrapper || typeof wrapper.base64 !== 'string') return null;
    const base64 = wrapper.base64;
    const length =
      typeof wrapper.length === 'number'
        ? wrapper.length
        : typeof wrapper.length === 'string'
          ? Number(wrapper.length)
          : Number.NaN;
    const decodedLength = (base64.replace(/=+$/, '').length * 6) / 8;
    const resolved = Number.isFinite(length) && length >= 0 ? Math.floor(length) : Math.floor(decodedLength);
    if (base64ToHex(base64).length !== resolved * 2) return null;
    return { base64, length: resolved };
  } catch {
    return null;
  }
}
