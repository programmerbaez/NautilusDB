import type { Cell, ColumnMeta } from '../types/database';
import { base64ToHex, cellCopyText } from './cells';

export type SortDirection = 'asc' | 'desc';

export interface IndexedRow {
  row: Cell[];
  index: number;
}

export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function searchText(cell: Cell): string {
  if (cell.kind === 'binary') return `0x${base64ToHex(cell.base64)} ${cellCopyText(cell)}`;
  if (cell.kind === 'date') return `${cellCopyText(cell)} ${cell.value.replace('T', ' ')}`;
  return cellCopyText(cell);
}

/** Filtra las filas de la página mostrada sin modificar los datos originales. */
export function filterRows(
  rows: readonly Cell[][],
  columns: readonly ColumnMeta[],
  query: string
): IndexedRow[] {
  const needle = normalizeSearchText(query.trim());
  const indexed = rows.map((row, index) => ({ row, index }));
  if (!needle) return indexed;
  return indexed.filter(({ row }) =>
    columns.some((_, col) => {
      const cell = row[col];
      return cell ? normalizeSearchText(searchText(cell)).includes(needle) : false;
    })
  );
}

function parseDecimal(
  raw: string
): { sign: -1 | 0 | 1; digits: string; scale: number } | null {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw.trim());
  if (!match) return null;
  const sign: -1 | 0 | 1 = match[1] === '-' ? -1 : 1;
  const integer = match[2].replace(/^0+/, '');
  const fraction = match[3] ?? '';
  const exponent = Number(match[4] ?? 0);
  let digits = `${integer}${fraction}`.replace(/^0+/, '');
  if (!digits) return { sign: 0, digits: '0', scale: 0 };
  let scale = exponent - fraction.length;
  while (digits.endsWith('0')) {
    digits = digits.slice(0, -1);
    scale += 1;
  }
  return { sign, digits, scale };
}

export function compareNumbers(a: string, b: string): number {
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  if (!left || !right) return a.localeCompare(b, 'es', { numeric: true });
  if (left.sign !== right.sign) return left.sign < right.sign ? -1 : 1;
  if (left.sign === 0) return 0;
  const leftMagnitude = left.digits.length + left.scale;
  const rightMagnitude = right.digits.length + right.scale;
  let cmp = 0;
  if (leftMagnitude !== rightMagnitude) cmp = leftMagnitude < rightMagnitude ? -1 : 1;
  else if (left.digits !== right.digits) {
    const length = Math.max(left.digits.length, right.digits.length);
    const leftDigits = left.digits.padEnd(length, '0');
    const rightDigits = right.digits.padEnd(length, '0');
    cmp = leftDigits < rightDigits ? -1 : leftDigits > rightDigits ? 1 : 0;
  }
  return left.sign < 0 ? -cmp : cmp;
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
}

// Los NULL quedan siempre al final, tanto en orden ascendente como descendente.
export function compareCells(a: Cell | undefined, b: Cell | undefined): number {
  const left = a ?? { kind: 'null' };
  const right = b ?? { kind: 'null' };
  if (left.kind === 'null' && right.kind === 'null') return 0;
  if (left.kind === 'null') return 1;
  if (right.kind === 'null') return -1;
  if (left.kind === 'number' && right.kind === 'number') {
    return compareNumbers(left.value, right.value);
  }
  if (left.kind === 'bool' && right.kind === 'bool') {
    return Number(left.value) - Number(right.value);
  }
  if (left.kind === 'date' && right.kind === 'date') {
    const leftTime = Date.parse(left.value);
    const rightTime = Date.parse(right.value);
    if (!Number.isNaN(leftTime) && !Number.isNaN(rightTime) && leftTime !== rightTime) {
      return leftTime < rightTime ? -1 : 1;
    }
    return compareText(left.value, right.value);
  }
  return compareText(cellCopyText(left), cellCopyText(right));
}

/** Ordena en cliente de forma estable; no muta las filas recibidas. */
export function sortRows(
  rows: readonly IndexedRow[],
  column: number,
  direction: SortDirection
): IndexedRow[] {
  const factor = direction === 'asc' ? 1 : -1;
  return rows
    .map((entry, position) => ({ entry, position }))
    .sort((a, b) => {
      const left = a.entry.row[column];
      const right = b.entry.row[column];
      const leftNull = !left || left.kind === 'null';
      const rightNull = !right || right.kind === 'null';
      if (leftNull !== rightNull) return leftNull ? 1 : -1;
      const compared = compareCells(left, right) * factor;
      return compared !== 0 ? compared : a.position - b.position;
    })
    .map(({ entry }) => entry);
}
