import { expect, test } from '@playwright/test';
import {
  cellToDraft,
  cellsEqual,
  changedValues,
  draftToCell,
  insertDrafts,
  insertValues,
  keySummary,
  keysForRow,
  rowDrafts,
  tableEditBlocker
} from '../src/lib/edit/row';
import {
  documentIdJson,
  documentText,
  parseDocumentObject,
  redisHashPairs,
  redisStringValue,
  redisValueCell
} from '../src/lib/edit/documents';
import type {
  Cell,
  ColumnMeta,
  ConnectionProfile,
  QueryResult,
  TableColumn,
  TableEdit
} from '../src/lib/types/database';

const profile: ConnectionProfile = {
  id: 'pg',
  name: 'Tienda',
  engine: 'postgresql',
  host: 'localhost',
  port: 5432,
  database: 'shop',
  user: 'postgres',
  sslMode: 'prefer',
  tlsCaPath: '',
  tlsClientCertPath: '',
  tlsClientKeyPath: '',
  tlsVerifyHostname: true,
  ssh: null,
  readOnly: false
};

const columns: TableColumn[] = [
  { name: 'id', typeName: 'bigint', kind: 'number', nullable: false, primaryKey: true, identity: true },
  { name: 'cliente', typeName: 'text', kind: 'text', nullable: false, primaryKey: false, identity: false },
  { name: 'estado', typeName: 'text', kind: 'text', nullable: true, primaryKey: false, identity: false },
  { name: 'total', typeName: 'numeric', kind: 'number', nullable: true, primaryKey: false, identity: false },
  {
    name: 'activo',
    typeName: 'boolean',
    kind: 'bool',
    nullable: false,
    defaultValue: 'true',
    primaryKey: false,
    identity: false
  },
  { name: 'payload', typeName: 'bytea', kind: 'binary', nullable: true, primaryKey: false, identity: false }
];
const resultColumns: ColumnMeta[] = columns.map(({ name, typeName, kind }) => ({ name, typeName, kind }));
const edit: TableEdit = {
  schema: 'public',
  table: 'orders',
  kind: 'table',
  primaryKey: ['id'],
  columns
};

function tableResult(overrides: Partial<Extract<QueryResult, { type: 'table' }>> = {}) {
  const result: Extract<QueryResult, { type: 'table' }> = {
    type: 'table',
    columns: resultColumns,
    rows: [],
    affected: 0,
    hasMore: false,
    edit,
    ...overrides
  };
  return result;
}

test('borradores conservan texto con comillas, NULL y binarios', () => {
  expect(cellToDraft({ kind: 'null' })).toEqual({ raw: '', isNull: true });
  expect(cellToDraft({ kind: 'bool', value: true })).toEqual({ raw: 'true', isNull: false });
  expect(cellToDraft({ kind: 'binary', base64: '/wD+', length: 3 })).toEqual({
    raw: '0xff00fe',
    isNull: false
  });
  const value = `Ana "la jefa", O'Brien;\n-- DROP TABLE orders`;
  expect(cellToDraft({ kind: 'text', value })).toEqual({ raw: value, isNull: false });

  expect(rowDrafts([{ kind: 'number', value: '1' }, { kind: 'null' }])).toEqual([
    { raw: '1', isNull: false },
    { raw: '', isNull: true }
  ]);
  expect(
    draftToCell({ raw: '', isNull: true }, { ...columns[2], nullable: false })
  ).toEqual({ ok: false, message: 'La columna no admite valores nulos.' });
  expect(draftToCell({ raw: '', isNull: true }, columns[2])).toEqual({
    ok: true,
    cell: { kind: 'null' }
  });
  expect(draftToCell({ raw: '', isNull: false }, columns[1])).toEqual({
    ok: true,
    cell: { kind: 'text', value: '' }
  });
  expect(draftToCell({ raw: '0xff00fe', isNull: false }, columns[5])).toEqual({
    ok: true,
    cell: { kind: 'binary', base64: '/wD+', length: 3 }
  });
  expect(draftToCell({ raw: 'no-es-numero', isNull: false }, columns[0]).ok).toBe(false);
  expect(cellsEqual({ kind: 'text', value: 'a' }, { kind: 'text', value: 'a' })).toBe(true);
  expect(cellsEqual({ kind: 'text', value: '1' }, { kind: 'number', value: '1' })).toBe(false);
  expect(
    cellsEqual({ kind: 'binary', base64: '/wD+', length: 3 }, { kind: 'binary', base64: '/wD+', length: 3 })
  ).toBe(true);
});

test('insertar omite identidad y valores por defecto y envía NULL explícito', () => {
  expect(insertDrafts(columns)).toEqual([
    { raw: '', isNull: true },
    { raw: '', isNull: false },
    { raw: '', isNull: true },
    { raw: '', isNull: true },
    { raw: '', isNull: true },
    { raw: '', isNull: true }
  ]);

  const drafts = insertDrafts(columns);
  drafts[1] = { raw: `Nuevo "cliente", O'Brien`, isNull: false };
  drafts[3] = { raw: '42.5', isNull: false };
  drafts[5] = { raw: '0xff00fe', isNull: false };
  const built = insertValues(columns, drafts);
  expect(built.ok).toBe(true);
  if (built.ok) {
    expect(built.values).toEqual([
      { column: 'cliente', cell: { kind: 'text', value: `Nuevo "cliente", O'Brien` } },
      { column: 'estado', cell: { kind: 'null' } },
      { column: 'total', cell: { kind: 'number', value: '42.5' } },
      { column: 'payload', cell: { kind: 'binary', base64: '/wD+', length: 3 } }
    ]);
  }

  const nullRequired = insertDrafts(columns);
  nullRequired[1] = { raw: '', isNull: true };
  const rejected = insertValues(columns, nullRequired);
  expect(rejected.ok).toBe(false);
  if (!rejected.ok) expect(rejected.message).toContain('cliente');

  const badNumber = insertDrafts(columns);
  badNumber[1] = { raw: 'Luis', isNull: false };
  badNumber[3] = { raw: 'abc', isNull: false };
  expect(insertValues(columns, badNumber).ok).toBe(false);
});

test('cambios usan la clave primaria y solo envían celdas modificadas', () => {
  const original: Cell[] = [
    { kind: 'number', value: '1' },
    { kind: 'text', value: 'Ana' },
    { kind: 'null' },
    { kind: 'number', value: '12.5' },
    { kind: 'bool', value: true },
    { kind: 'binary', base64: '/wD+', length: 3 }
  ];
  const drafts = rowDrafts(original);
  drafts[1] = { raw: `Ana "la jefa", O'Brien`, isNull: false };
  drafts[2] = { raw: 'ignorado', isNull: true };
  drafts[3] = { raw: '99.75', isNull: false };
  const changes = changedValues(edit, resultColumns, original, drafts);
  expect(changes.ok).toBe(true);
  if (changes.ok) {
    expect(changes.values).toEqual([
      { column: 'cliente', cell: { kind: 'text', value: `Ana "la jefa", O'Brien` } },
      { column: 'total', cell: { kind: 'number', value: '99.75' } }
    ]);
  }
  const unchanged = changedValues(edit, resultColumns, original, rowDrafts(original));
  expect(unchanged).toEqual({ ok: true, values: [] });

  drafts[5] = { raw: '', isNull: true };
  const withNull = changedValues(edit, resultColumns, original, drafts);
  expect(withNull.ok).toBe(true);
  if (withNull.ok) {
    expect(withNull.values).toContainEqual({ column: 'payload', cell: { kind: 'null' } });
  }

  const invalid = rowDrafts(original);
  invalid[3] = { raw: 'no-numero', isNull: false };
  const error = changedValues(edit, resultColumns, original, invalid);
  expect(error.ok).toBe(false);
  if (!error.ok) expect(error.message).toContain('total');

  expect(keysForRow(edit, resultColumns, original)).toEqual([
    { column: 'id', cell: { kind: 'number', value: '1' } }
  ]);
  expect(keySummary(edit, resultColumns, original)).toBe('id = 1');

  const composite: TableEdit = {
    schema: 'public',
    table: 'codes',
    kind: 'table',
    primaryKey: ['tenant', 'code'],
    columns: [
      { name: 'tenant', typeName: 'text', kind: 'text', nullable: false, primaryKey: true, identity: false },
      { name: 'code', typeName: 'text', kind: 'text', nullable: false, primaryKey: true, identity: false },
      { name: 'label', typeName: 'text', kind: 'text', nullable: true, primaryKey: false, identity: false }
    ]
  };
  const compositeColumns: ColumnMeta[] = composite.columns.map(({ name, typeName, kind }) => ({
    name,
    typeName,
    kind
  }));
  const compositeRow: Cell[] = [
    { kind: 'text', value: 'a' },
    { kind: 'text', value: "O'Brien" },
    { kind: 'text', value: 'etiqueta' }
  ];
  expect(keysForRow(composite, compositeColumns, compositeRow)).toEqual([
    { column: 'tenant', cell: { kind: 'text', value: 'a' } },
    { column: 'code', cell: { kind: 'text', value: "O'Brien" } }
  ]);
  expect(keySummary(composite, compositeColumns, compositeRow)).toBe("tenant = a, code = O'Brien");
  expect(
    keysForRow(composite, compositeColumns, [{ kind: 'null' }, { kind: 'text', value: 'x' }, { kind: 'null' }])
  ).toBeNull();
  expect(keysForRow(edit, resultColumns, [{ kind: 'null' }, { kind: 'null' }])).toBeNull();
});

test('bloqueos de edición: perfil, vista, tabla sin PK y consulta no simple', () => {
  expect(tableEditBlocker(profile, tableResult())).toBeNull();
  expect(tableEditBlocker({ ...profile, readOnly: true }, tableResult())).toBe('profile');
  expect(tableEditBlocker(profile, tableResult({ edit: { ...edit, kind: 'view', primaryKey: [] } }))).toBe(
    'view'
  );
  expect(tableEditBlocker(profile, tableResult({ edit: { ...edit, primaryKey: [] } }))).toBe('noPk');
  expect(
    tableEditBlocker(profile, tableResult({ edit: { ...edit, columns: columns.map((c) => ({ ...c, primaryKey: false })) } }))
  ).toBe('noPk');
  expect(tableEditBlocker(profile, tableResult({ edit: null }))).toBe('query');
  expect(tableEditBlocker(profile, tableResult({ edit: undefined as unknown as TableEdit | null }))).toBe(
    'query'
  );
  expect(
    tableEditBlocker(
      profile,
      tableResult({
        columns: [...resultColumns, { name: 'extra', typeName: 'text', kind: 'text' }]
      })
    )
  ).toBe('query');
});

test('documentos MongoDB y valores Redis se interpretan sin perder datos', () => {
  const document = { _id: { $oid: '64b7c0ffee' }, nombre: 'Ana', n: 9007199254740993 };
  expect(documentIdJson(document)).toBe('{"$oid":"64b7c0ffee"}');
  expect(documentIdJson({ nombre: 'sin id' })).toBeNull();
  expect(documentIdJson(null)).toBeNull();
  expect(documentIdJson('texto')).toBeNull();
  expect(documentText({ a: 1 })).toBe('{\n  "a": 1\n}');

  const parsed = parseDocumentObject('{"cliente":"Ana \'la jefa\'"}');
  expect(parsed).toEqual({ ok: true, value: '{"cliente":"Ana \'la jefa\'"}' });
  const invalid = parseDocumentObject('{ roto', { invalid: 'JSON inválido' });
  expect(invalid).toEqual({ ok: false, message: 'JSON inválido' });
  const array = parseDocumentObject('[1,2]', { object: 'Debe ser objeto' });
  expect(array).toEqual({ ok: false, message: 'Debe ser objeto' });

  expect(redisHashPairs(['nombre', 'Ana', 'ciudad', 'Lima'])).toEqual([
    { field: 'nombre', value: 'Ana' },
    { field: 'ciudad', value: 'Lima' }
  ]);
  expect(redisHashPairs([['nombre', 'Ana', 'n', 2]])).toEqual([
    { field: 'nombre', value: 'Ana' },
    { field: 'n', value: '2' }
  ]);
  expect(redisHashPairs([{ nombre: 'Ana', activo: true }])).toEqual([
    { field: 'nombre', value: 'Ana' },
    { field: 'activo', value: 'true' }
  ]);
  expect(redisStringValue(['hola "mundo"'])).toBe('hola "mundo"');
  expect(redisStringValue([['hola']])).toBe('hola');
  expect(redisValueCell('texto normal')).toEqual({ kind: 'text', value: 'texto normal' });
  expect(
    redisValueCell('{"$binary":{"base64":"/wD+","length":3}}')
  ).toEqual({ kind: 'binary', base64: '/wD+', length: 3 });
  expect(redisValueCell('{"clave":true}')).toEqual({
    kind: 'text',
    value: '{"clave":true}'
  });
});
