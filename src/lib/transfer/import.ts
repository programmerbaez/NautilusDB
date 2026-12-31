import type {
  Cell,
  ImportRowError,
  TableColumn
} from '../types/database';
import { parseJsonLossless, JsonNumber, stringifyJsonLossless } from '../results/json';
import { hexToBase64 } from '../results/cells';

export interface CsvTable {
  delimiter: string;
  grid: (string | null)[][];
}

export interface SourceData {
  columns: string[];
  rows: (string | null)[][];
  delimiter: string | null;
  hasHeaderCandidate: boolean;
}

export interface ParsedSource {
  delimiter: string;
  grid: (string | null)[][];
  hasHeaderCandidate: boolean;
}

export interface MappedColumn {
  target: TableColumn;
  sourceIndex: number;
  sourceName: string;
}

export interface PreviewCell {
  column: string;
  raw: string | null;
  error: string | null;
}

export interface PreviewRow {
  row: number;
  cells: PreviewCell[];
}

export interface ImportPlan {
  mappedColumns: MappedColumn[];
  /** Filas validadas listas para enviar al backend (solo si no hay errores). */
  rows: Cell[][];
  errors: ImportRowError[];
  totalRows: number;
  previewRows: PreviewRow[];
}

const DELIMITERS = [',', ';', '\t'];

export function detectDelimiter(text: string): string {
  const lines: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < text.length && lines.length < 10; i++) {
    const char = text[i];
    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      current += char;
    } else if (!inQuotes && (char === '\n' || char === '\r')) {
      if (current.trim() !== '') lines.push(current);
      current = '';
      if (char === '\r' && text[i + 1] === '\n') i++;
    } else {
      current += char;
    }
  }
  if (current.trim() !== '') lines.push(current);
  if (lines.length === 0) return ',';

  let best = ',';
  let bestScore = -1;
  for (const candidate of DELIMITERS) {
    const counts = lines.map((line) => countOutsideQuotes(line, candidate));
    const first = counts[0] ?? 0;
    if (first === 0) continue;
    const consistent = counts.filter((count) => count === first).length;
    const score = consistent * 1000 + first;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function countOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && char === delimiter) {
      count++;
    }
  }
  return count;
}

export function parseCsvGrid(input: string, delimiter?: string): CsvTable {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const sep = delimiter ?? detectDelimiter(text);
  const grid: (string | null)[][] = [];
  let row: (string | null)[] = [];
  let field = '';
  let wasQuoted = false;
  let inQuotes = false;
  let atFieldStart = true;

  const pushField = () => {
    row.push(!wasQuoted && field === '' ? null : field);
    field = '';
    wasQuoted = false;
    atFieldStart = true;
  };
  const pushRow = () => {
    pushField();
    const blank = row.length === 1 && row[0] === null;
    if (!blank) grid.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (atFieldStart && char === '"') {
      inQuotes = true;
      wasQuoted = true;
      atFieldStart = false;
      continue;
    }
    if (char === sep) {
      pushField();
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      pushRow();
      continue;
    }
    field += char;
    atFieldStart = false;
  }
  if (field !== '' || row.length > 0 || wasQuoted) pushRow();

  const width = grid.reduce((max, current) => Math.max(max, current.length), 0);
  for (const current of grid) {
    while (current.length < width) current.push(null);
  }
  return { delimiter: sep, grid };
}

function looksLikeHeader(row: (string | null)[]): boolean {
  const values = row.filter((value): value is string => value !== null && value.trim() !== '');
  if (values.length !== row.length || values.length === 0) return false;
  const unique = new Set(values.map((value) => value.trim().toLowerCase()));
  if (unique.size !== values.length) return false;
  return values.every((value) => /^[^\d\s][^\n\r]*$/.test(value.trim()));
}

export function detectHasHeader(grid: (string | null)[][]): boolean {
  if (grid.length === 0) return true;
  const first = grid[0];
  if (!looksLikeHeader(first)) return false;
  if (grid.length === 1) return true;
  const second = grid[1];
  const firstAllIdentifiers = first.every(
    (value) => value === null || /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ_][\w ÁÉÍÓÚÜÑáéíóúüñ.-]*$/.test(value.trim())
  );
  const secondHasData = second.some(
    (value) => value !== null && (/^-?\d/.test(value.trim()) || /^(true|false|null)$/i.test(value.trim()))
  );
  return firstAllIdentifiers || secondHasData;
}

function dedupeHeaders(raw: (string | null)[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((value, index) => {
    let name = value?.trim() ?? '';
    if (name === '') name = `columna_${index + 1}`;
    const key = name.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return count === 1 ? name : `${name}_${count}`;
  });
}

export function sourceFromGrid(table: CsvTable, hasHeader: boolean): SourceData {
  if (table.grid.length === 0) {
    return {
      columns: [],
      rows: [],
      delimiter: table.delimiter,
      hasHeaderCandidate: true
    };
  }
  const width = table.grid[0].length;
  const columns = hasHeader
    ? dedupeHeaders(table.grid[0])
    : Array.from({ length: width }, (_, index) => `columna_${index + 1}`);
  const rows = hasHeader ? table.grid.slice(1) : table.grid;
  return {
    columns,
    rows,
    delimiter: table.delimiter,
    hasHeaderCandidate: hasHeader
  };
}

export function parseCsv(input: string, hasHeader?: boolean): ParsedSource {
  const table = parseCsvGrid(input);
  const header = hasHeader ?? detectHasHeader(table.grid);
  const source = sourceFromGrid(table, header);
  return {
    delimiter: table.delimiter,
    grid: source.rows,
    hasHeaderCandidate: header
  };
}

function jsonText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof JsonNumber) return value.text;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  return stringifyJsonLossless(value);
}

function collectJsonColumns(records: Record<string, unknown>[]): string[] {
  const seen = new Set<string>();
  const columns: string[] = [];
  for (const record of records) {
    for (const key of Object.keys(record)) {
      if (seen.has(key)) continue;
      seen.add(key);
      columns.push(key);
    }
  }
  return columns;
}

export function parseJsonSource(input: string): SourceData {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  let parsed: unknown;
  try {
    parsed = parseJsonLossless(text);
  } catch {
    throw new Error('El archivo JSON no es válido.');
  }
  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object' && !(parsed instanceof JsonNumber)) {
    const object = parsed as Record<string, unknown>;
    if (Array.isArray(object.rows)) list = object.rows;
    else list = [object];
  } else {
    throw new Error('El archivo JSON debe contener un objeto o un arreglo de objetos.');
  }
  if (list.length === 0) {
    return { columns: [], rows: [], delimiter: null, hasHeaderCandidate: false };
  }
  const records = list.map((item, index) => {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      item instanceof JsonNumber
    ) {
      throw new Error(`La fila ${index + 1} del JSON no es un objeto.`);
    }
    return item as Record<string, unknown>;
  });
  const columns = collectJsonColumns(records);
  const rows = records.map((record) => columns.map((column) => jsonText(record[column])));
  return { columns, rows, delimiter: null, hasHeaderCandidate: true };
}

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function suggestMapping(sourceColumns: string[], targetColumns: TableColumn[]): number[] {
  const normalizedSource = sourceColumns.map((column) => normalizeName(column));
  const normalizedTarget = targetColumns.map((column) => normalizeName(column.name));
  const used = new Set<number>();
  const suggestions: number[] = targetColumns.map(() => -1);

  const assign = (targetIndex: number, sourceIndex: number) => {
    if (sourceIndex < 0 || used.has(sourceIndex)) return;
    suggestions[targetIndex] = sourceIndex;
    used.add(sourceIndex);
  };

  for (let t = 0; t < targetColumns.length; t++) {
    const exact = sourceColumns.findIndex(
      (column, index) => column.trim().toLowerCase() === targetColumns[t].name.trim().toLowerCase() && !used.has(index)
    );
    assign(t, exact);
  }
  for (let t = 0; t < targetColumns.length; t++) {
    if (suggestions[t] >= 0) continue;
    const match = normalizedSource.findIndex(
      (column, index) => column === normalizedTarget[t] && column !== '' && !used.has(index)
    );
    assign(t, match);
  }
  if (suggestions.every((value) => value < 0) && sourceColumns.length === targetColumns.length) {
    return targetColumns.map((_, index) => index);
  }
  return suggestions;
}

const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function validateForColumn(
  raw: string | null | undefined,
  column: TableColumn
): { ok: true; cell: Cell } | { ok: false; message: string } {
  if (raw === null || raw === undefined) {
    if (column.nullable) return { ok: true, cell: { kind: 'null' } };
    return { ok: false, message: 'La columna no admite valores nulos.' };
  }
  const trimmed = raw.trim();
  switch (column.kind) {
    case 'text':
      return { ok: true, cell: { kind: 'text', value: raw } };
    case 'number': {
      if (!NUMBER_PATTERN.test(trimmed)) {
        return { ok: false, message: `Valor numérico no válido: "${raw}".` };
      }
      return { ok: true, cell: { kind: 'number', value: trimmed } };
    }
    case 'bool': {
      const lower = trimmed.toLowerCase();
      if (['true', '1', 't', 'si', 'sí', 'yes', 'y'].includes(lower)) {
        return { ok: true, cell: { kind: 'bool', value: true } };
      }
      if (['false', '0', 'f', 'no', 'n'].includes(lower)) {
        return { ok: true, cell: { kind: 'bool', value: false } };
      }
      return { ok: false, message: `Valor booleano no válido: "${raw}".` };
    }
    case 'date': {
      if (!DATE_PATTERN.test(trimmed) || Number.isNaN(Date.parse(trimmed.replace(' ', 'T')))) {
        return { ok: false, message: `Fecha no válida (use ISO 8601): "${raw}".` };
      }
      return { ok: true, cell: { kind: 'date', value: trimmed } };
    }
    case 'json': {
      try {
        parseJsonLossless(trimmed);
      } catch {
        return { ok: false, message: `JSON no válido: "${raw}".` };
      }
      return { ok: true, cell: { kind: 'json', value: trimmed } };
    }
    case 'binary': {
      const wrapper = /^\s*\{/.test(raw) ? parseBinaryWrapper(trimmed) : null;
      if (wrapper) return { ok: true, cell: { kind: 'binary', ...wrapper } };
      const match = /^(?:0x|\\x)([0-9a-fA-F]*)$/.exec(trimmed);
      if (match) {
        const base64 = hexToBase64(match[1]);
        if (base64 !== null) {
          return { ok: true, cell: { kind: 'binary', base64, length: match[1].length / 2 } };
        }
      }
      return { ok: false, message: `Binario no válido (use 0x... o {"$binary":...}): "${raw}".` };
    }
    case 'null':
    default:
      return { ok: true, cell: { kind: 'text', value: raw } };
  }
}

function parseBinaryWrapper(value: string): { base64: string; length: number } | null {
  try {
    const parsed = parseJsonLossless(value) as Record<string, unknown>;
    const wrapper = parsed?.$binary as Record<string, unknown> | undefined;
    if (!wrapper || typeof wrapper.base64 !== 'string') return null;
    const base64 = wrapper.base64;
    const hex = hexFromBase64(base64);
    if (hex === null) return null;
    const expected = wrapper.length;
    if (expected !== undefined && expected !== null) {
      const length = expected instanceof JsonNumber ? Number(expected.text) : Number(expected);
      if (!Number.isFinite(length) || Math.floor(length) !== hex.length / 2) return null;
    }
    return { base64, length: hex.length / 2 };
  } catch {
    return null;
  }
}

function hexFromBase64(base64: string): string | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.replace(/=+$/, '').length % 4 === 1) return null;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let hex = '';
  let buffer = 0;
  let bits = 0;
  for (const char of base64) {
    if (char === '=') break;
    const value = alphabet.indexOf(char);
    if (value < 0) return null;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      hex += ((buffer >> bits) & 0xff).toString(16).padStart(2, '0');
      buffer &= (1 << bits) - 1;
    }
  }
  return hex;
}

export function buildImportPlan(
  sourceColumns: string[],
  rows: (string | null)[][],
  targetColumns: TableColumn[],
  mapping: number[],
  previewLimit = 5
): ImportPlan {
  const mappedColumns: MappedColumn[] = [];
  targetColumns.forEach((target, index) => {
    const sourceIndex = mapping[index] ?? -1;
    if (sourceIndex >= 0 && sourceIndex < sourceColumns.length) {
      mappedColumns.push({
        target,
        sourceIndex,
        sourceName: sourceColumns[sourceIndex]
      });
    }
  });

  const errors: ImportRowError[] = [];
  for (const target of targetColumns) {
    const mapped = mappedColumns.some((column) => column.target.name === target.name);
    if (!mapped && !target.nullable && !target.defaultValue) {
      errors.push({
        row: 0,
        column: target.name,
        value: null,
        message: 'La columna obligatoria no está asignada.'
      });
    }
  }
  const validatedRows: Cell[][] = [];
  const previewRows: PreviewRow[] = [];
  rows.forEach((rawRow, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const cells: Cell[] = [];
    const previewCells: PreviewCell[] = [];
    for (const mapped of mappedColumns) {
      const raw = rawRow[mapped.sourceIndex];
      const result = validateForColumn(raw, mapped.target);
      if (result.ok) {
        cells.push(result.cell);
        previewCells.push({
          column: mapped.target.name,
          raw: raw === null || raw === undefined ? null : raw,
          error: null
        });
      } else {
        cells.push({ kind: 'null' });
        previewCells.push({
          column: mapped.target.name,
          raw: raw === null || raw === undefined ? null : raw,
          error: result.message
        });
        errors.push({
          row: rowNumber,
          column: mapped.target.name,
          value: raw === null || raw === undefined ? null : raw,
          message: result.message
        });
      }
    }
    validatedRows.push(cells);
    if (rowIndex < previewLimit) previewRows.push({ row: rowNumber, cells: previewCells });
  });

  return {
    mappedColumns,
    rows: validatedRows,
    errors,
    totalRows: rows.length,
    previewRows
  };
}

function summaryField(value: string | number | null): string {
  if (value === null) return '';
  const text = String(value);
  return /[",\n\r]|^\s|\s$/.test(text) || text === '' ? `"${text.replace(/"/g, '""')}"` : text;
}

export function errorSummaryCsv(errors: ImportRowError[]): string {
  const lines = ['fila,columna,valor,error'];
  for (const error of errors) {
    lines.push(
      [error.row, error.column, error.value, error.message].map(summaryField).join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

export function describeSource(input: { delimiter: string | null }): string {
  if (input.delimiter === '\t') return 'tabulador';
  if (input.delimiter === ';') return 'punto y coma';
  if (input.delimiter === ',') return 'coma';
  return 'JSON';
}
