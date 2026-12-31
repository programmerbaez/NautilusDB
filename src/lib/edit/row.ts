import { base64ToHex, cellPreview } from '../results/cells';
import { validateForColumn } from '../transfer/import';
import type {
  Cell,
  ColumnMeta,
  ConnectionProfile,
  EditValue,
  QueryResult,
  TableColumn,
  TableEdit
} from '../types/database';

export interface DraftCell {
  raw: string;
  isNull: boolean;
}

export type DraftResult = { ok: true; cell: Cell } | { ok: false; message: string };
export type RowResult<T> =
  | { ok: true; values: T }
  | { ok: false; message: string };

export function cellToDraft(cell: Cell): DraftCell {
  switch (cell.kind) {
    case 'null':
      return { raw: '', isNull: true };
    case 'bool':
      return { raw: cell.value ? 'true' : 'false', isNull: false };
    case 'binary':
      return { raw: `0x${base64ToHex(cell.base64)}`, isNull: false };
    case 'text':
    case 'number':
    case 'json':
    case 'date':
      return { raw: cell.value, isNull: false };
  }
}

export function rowDrafts(row: Cell[]): DraftCell[] {
  return row.map(cellToDraft);
}

export function hasDefault(column: TableColumn): boolean {
  return column.defaultValue !== null && column.defaultValue !== undefined;
}

export function insertDrafts(columns: TableColumn[]): DraftCell[] {
  return columns.map((column) => {
    if (column.identity || hasDefault(column) || column.nullable) {
      return { raw: '', isNull: true };
    }
    return { raw: '', isNull: false };
  });
}

export function draftToCell(draft: DraftCell, column: TableColumn): DraftResult {
  if (draft.isNull) {
    if (column.nullable) return { ok: true, cell: { kind: 'null' } };
    return { ok: false, message: 'La columna no admite valores nulos.' };
  }
  const result = validateForColumn(draft.raw, column);
  return result.ok ? { ok: true, cell: result.cell } : { ok: false, message: result.message };
}

export function cellsEqual(a: Cell, b: Cell): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'null':
      return true;
    case 'bool':
      return a.value === (b as typeof a).value;
    case 'binary':
      return a.base64 === (b as typeof a).base64 && a.length === (b as typeof a).length;
    default:
      return a.value === (b as typeof a).value;
  }
}

export function tableColumnFor(
  edit: TableEdit,
  resultColumn: ColumnMeta
): TableColumn | undefined {
  return (
    edit.columns.find((column) => column.name === resultColumn.name) ??
    edit.columns.find((column) => column.name.toLowerCase() === resultColumn.name.toLowerCase())
  );
}

export function tableColumnsForResult(
  edit: TableEdit,
  resultColumns: ColumnMeta[]
): (TableColumn | undefined)[] {
  return resultColumns.map((column) => tableColumnFor(edit, column));
}

export function changedValues(
  edit: TableEdit,
  resultColumns: ColumnMeta[],
  original: Cell[],
  drafts: DraftCell[]
): RowResult<EditValue[]> {
  const columns = tableColumnsForResult(edit, resultColumns);
  const changes: EditValue[] = [];
  for (let index = 0; index < resultColumns.length; index++) {
    const column = columns[index];
    if (!column) {
      return {
        ok: false,
        message: `No se puede editar la columna "${resultColumns[index].name}".`
      };
    }
    const before = original[index] ?? { kind: 'null' as const };
    const draft = drafts[index] ?? cellToDraft(before);
    const converted = draftToCell(draft, column);
    if (!converted.ok) {
      return { ok: false, message: `${column.name}: ${converted.message}` };
    }
    if (!cellsEqual(converted.cell, before)) {
      changes.push({ column: column.name, cell: converted.cell });
    }
  }
  return { ok: true, values: changes };
}

export function insertValues(
  columns: TableColumn[],
  drafts: DraftCell[]
): RowResult<EditValue[]> {
  const values: EditValue[] = [];
  const included = new Set<string>();
  for (let index = 0; index < columns.length; index++) {
    const column = columns[index];
    const draft = drafts[index] ?? insertDrafts(columns)[index];
    if (draft.isNull) {
      if (column.identity || hasDefault(column)) continue;
      if (column.nullable) {
        values.push({ column: column.name, cell: { kind: 'null' } });
        included.add(column.name);
        continue;
      }
      return { ok: false, message: `${column.name}: La columna no admite valores nulos.` };
    }
    const converted = draftToCell(draft, column);
    if (!converted.ok) {
      return { ok: false, message: `${column.name}: ${converted.message}` };
    }
    values.push({ column: column.name, cell: converted.cell });
    included.add(column.name);
  }
  for (const column of columns) {
    if (
      !included.has(column.name) &&
      !column.identity &&
      !column.nullable &&
      !hasDefault(column)
    ) {
      return { ok: false, message: `${column.name}: La columna obligatoria no tiene valor.` };
    }
  }
  return { ok: true, values };
}

export function keysForRow(
  edit: TableEdit,
  resultColumns: ColumnMeta[],
  row: Cell[]
): EditValue[] | null {
  const keys: EditValue[] = [];
  for (const name of edit.primaryKey) {
    const column =
      edit.columns.find((item) => item.name === name) ??
      edit.columns.find((item) => item.name.toLowerCase() === name.toLowerCase());
    const index = resultColumns.findIndex(
      (item) => item.name === name || item.name.toLowerCase() === name.toLowerCase()
    );
    const cell = index >= 0 ? row[index] : undefined;
    if (!column || !cell || cell.kind === 'null') return null;
    keys.push({ column: column.name, cell });
  }
  return keys.length ? keys : null;
}

export function keySummary(
  edit: TableEdit,
  resultColumns: ColumnMeta[],
  row: Cell[]
): string | null {
  const keys = keysForRow(edit, resultColumns, row);
  if (!keys) return null;
  return keys
    .map((key) => `${key.column} = ${cellPreview(key.cell, 80)}`)
    .join(', ');
}

export type TableBlocker = 'profile' | 'view' | 'noPk' | 'query';

export function tableEditBlocker(
  profile: ConnectionProfile,
  result: Extract<QueryResult, { type: 'table' }>
): TableBlocker | null {
  if (profile.readOnly) return 'profile';
  const edit = result.edit;
  if (!edit) return 'query';
  if (edit.kind === 'view') return 'view';
  if (
    edit.primaryKey.length === 0 ||
    !edit.primaryKey.every((name) =>
      edit.columns.some((column) => column.name === name && column.primaryKey)
    )
  ) {
    return 'noPk';
  }
  if (!result.columns.every((column) => !!tableColumnFor(edit, column))) return 'query';
  return null;
}
