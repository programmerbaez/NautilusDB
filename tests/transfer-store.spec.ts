import { expect, test } from '@playwright/test';
import {
  buildImportPlan,
  describeSource,
  detectDelimiter,
  detectHasHeader,
  errorSummaryCsv,
  parseCsv,
  parseCsvGrid,
  parseJsonSource,
  sourceFromGrid,
  suggestMapping,
  validateForColumn
} from '../src/lib/transfer/import';
import {
  buildInsert,
  documentsToCsv,
  documentsToJson,
  quoteIdentifier,
  quoteTableRef,
  sqlLiteral,
  tableToCsv,
  tableToJson,
  tableToSqlDump,
  tableToSqlInserts
} from '../src/lib/transfer/formats';
import type { Cell, ColumnMeta, TableColumn } from '../src/lib/types/database';

const columns: ColumnMeta[] = [
  { name: 'id', typeName: 'numeric', kind: 'number' },
  { name: 'nombre', typeName: 'text', kind: 'text' },
  { name: 'nota', typeName: 'text', kind: 'text' },
  { name: 'activo', typeName: 'boolean', kind: 'bool' },
  { name: 'creado', typeName: 'timestamptz', kind: 'date' },
  { name: 'meta', typeName: 'jsonb', kind: 'json' },
  { name: 'payload', typeName: 'bytea', kind: 'binary' },
  { name: 'vacio', typeName: 'text', kind: 'text' }
];

const targetColumns: TableColumn[] = columns.map((column) => ({
  ...column,
  nullable: column.name !== 'id'
}));

const rows: Cell[][] = [
  [
    { kind: 'number', value: '90071992547409931234567890.123456789' },
    { kind: 'text', value: 'Ana "la jefa", línea 1\nlínea 2' },
    { kind: 'text', value: '' },
    { kind: 'bool', value: true },
    { kind: 'date', value: '2026-12-30T12:34:56+00:00' },
    { kind: 'json', value: '{"n":9007199254740993,"lista":[1,2]}' },
    { kind: 'binary', base64: '/wD+', length: 3 },
    { kind: 'text', value: '  espacios  ' }
  ],
  [
    { kind: 'number', value: '2' },
    { kind: 'text', value: "O'Brien" },
    { kind: 'null' },
    { kind: 'bool', value: false },
    { kind: 'null' },
    { kind: 'json', value: '{"vacia":true}' },
    { kind: 'binary', base64: '', length: 0 },
    { kind: 'null' }
  ]
];

test('CSV ida y vuelta conserva todos los tipos, nulos y texto vacío', () => {
  const csv = tableToCsv(columns, rows);
  expect(csv).toContain('id,nombre,nota,activo,creado,meta,payload,vacio\n');
  expect(csv).toContain('"Ana ""la jefa"", línea 1\nlínea 2"');
  expect(csv).toContain(',"",true,');
  expect(csv).toContain(',0xff00fe,"  espacios  "\n');
  expect(csv.endsWith('\n')).toBe(true);

  const table = parseCsvGrid(csv);
  expect(table.delimiter).toBe(',');
  expect(detectHasHeader(table.grid)).toBe(true);
  const source = sourceFromGrid(table, true);
  expect(source.columns).toEqual(columns.map((column) => column.name));
  expect(source.rows[1][2]).toBeNull();
  expect(source.rows[1][4]).toBeNull();
  expect(source.rows[1][7]).toBeNull();
  expect(source.rows[0][2]).toBe('');

  const mapping = suggestMapping(source.columns, targetColumns);
  expect(mapping).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  const plan = buildImportPlan(source.columns, source.rows, targetColumns, mapping);
  expect(plan.errors).toEqual([]);
  expect(plan.rows).toEqual(rows);
  expect(plan.totalRows).toBe(2);
  expect(plan.previewRows).toHaveLength(2);
});

test('JSON ida y vuelta conserva números exactos, JSON anidado y binarios', () => {
  const json = tableToJson(columns, rows);
  expect(json).toContain('"id": 90071992547409931234567890.123456789');
  expect(json).toContain('"meta": {"n":9007199254740993,"lista":[1,2]}');
  expect(json).toContain('"payload": {"$binary":{"base64":"/wD+","length":3}}');
  expect(json).toContain('"vacio": null');
  expect(json.endsWith('\n')).toBe(true);
  expect(JSON.parse(json)).toHaveLength(2);

  const source = parseJsonSource(json);
  expect(source.delimiter).toBeNull();
  expect(source.columns).toEqual(columns.map((column) => column.name));
  expect(source.rows[0][0]).toBe('90071992547409931234567890.123456789');
  expect(source.rows[0][5]).toBe('{"n":9007199254740993,"lista":[1,2]}');
  expect(source.rows[1][2]).toBeNull();

  const mapping = suggestMapping(source.columns, targetColumns);
  expect(mapping).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  const plan = buildImportPlan(source.columns, source.rows, targetColumns, mapping);
  expect(plan.errors).toEqual([]);
  expect(plan.rows).toEqual(rows);
});

test('JSON anidado no redondea números ni pierde estructuras al importar', () => {
  const source = parseJsonSource(
    '[{"id":1,"meta":{"big":9007199254740993,"ok":true},"tags":["a",2]}]'
  );
  expect(source.columns).toEqual(['id', 'meta', 'tags']);
  expect(source.rows[0]).toEqual(['1', '{"big":9007199254740993,"ok":true}', '["a",2]']);

  expect(() => parseJsonSource('{malo')).toThrow('El archivo JSON no es válido.');
  expect(() => parseJsonSource('[1,2]')).toThrow('La fila 1 del JSON no es un objeto.');
  expect(() => parseJsonSource('"texto"')).toThrow(
    'El archivo JSON debe contener un objeto o un arreglo de objetos.'
  );
  expect(parseJsonSource('[]').columns).toEqual([]);
  expect(parseJsonSource('{"rows":[{"a":1}]}').rows).toEqual([['1']]);
});

test('CSV detecta delimitadores, cabeceras, BOM y comillas escapadas', () => {
  expect(detectDelimiter('id;nombre;nota\n1;Ana;hola')).toBe(';');
  expect(detectDelimiter('id\tnombre\tnota\n1\tAna\thola')).toBe('\t');
  expect(detectDelimiter('id,nombre\n1,"Ana; Luis"')).toBe(',');

  const semicolon = 'id;nombre;nota\r\n1;"Ana; la jefa";"línea 1\nlínea 2"\r\n2;"";\r\n';
  const table = parseCsvGrid(semicolon);
  expect(table.delimiter).toBe(';');
  expect(table.grid).toEqual([
    ['id', 'nombre', 'nota'],
    ['1', 'Ana; la jefa', 'línea 1\nlínea 2'],
    ['2', '', null]
  ]);

  const bom = parseCsvGrid('\uFEFFid,nombre\n1,Ana\n2');
  expect(bom.grid).toEqual([
    ['id', 'nombre'],
    ['1', 'Ana'],
    ['2', null]
  ]);

  expect(detectHasHeader([['id', 'nombre'], ['1', 'Ana']])).toBe(true);
  expect(detectHasHeader([['1', 'Ana'], ['2', 'Luis']])).toBe(false);
  expect(detectHasHeader([['nombre', 'email']])).toBe(true);

  const deduped = sourceFromGrid(
    { delimiter: ',', grid: [['id', 'id', ''], ['1', '2', '3']] },
    true
  );
  expect(deduped.columns).toEqual(['id', 'id_2', 'columna_3']);
  expect(deduped.rows).toEqual([['1', '2', '3']]);

  const noHeader = sourceFromGrid({ delimiter: ',', grid: [['1', 'Ana']] }, false);
  expect(noHeader.columns).toEqual(['columna_1', 'columna_2']);
  expect(noHeader.rows).toEqual([['1', 'Ana']]);

  const parsed = parseCsv('\uFEFFnombre;ciudad\nAna;Bogotá\n');
  expect(parsed.delimiter).toBe(';');
  expect(parsed.hasHeaderCandidate).toBe(true);
  expect(parsed.grid).toEqual([['Ana', 'Bogotá']]);
  expect(describeSource({ delimiter: '\t' })).toBe('tabulador');
  expect(describeSource({ delimiter: ';' })).toBe('punto y coma');
  expect(describeSource({ delimiter: ',' })).toBe('coma');
  expect(describeSource({ delimiter: null })).toBe('JSON');
});

test('sugiere mapeo por nombre exacto, normalizado o posicional', () => {
  const target: TableColumn[] = [
    { name: 'id', typeName: 'bigint', kind: 'number', nullable: false },
    { name: 'cliente', typeName: 'text', kind: 'text', nullable: false },
    { name: 'estado', typeName: 'text', kind: 'text', nullable: true },
    { name: 'teléfono', typeName: 'text', kind: 'text', nullable: true }
  ];
  expect(suggestMapping(['ID', 'Cliente', 'ESTADO', 'Telefono'], target)).toEqual([0, 1, 2, 3]);
  expect(suggestMapping(['Correo_Electronico', 'Cliente'], target)).toEqual([-1, 1, -1, -1]);
  expect(
    suggestMapping(['Telefono', 'estado'], [
      { name: 'teléfono', typeName: '', kind: 'text', nullable: true },
      { name: 'ESTADO', typeName: '', kind: 'text', nullable: true }
    ])
  ).toEqual([0, 1]);
  expect(
    suggestMapping(
      ['a', 'b'],
      [
        { name: 'x', typeName: '', kind: 'text', nullable: true },
        { name: 'y', typeName: '', kind: 'text', nullable: true }
      ]
    )
  ).toEqual([0, 1]);
  expect(
    suggestMapping(
      ['a', 'b', 'c'],
      [
        { name: 'x', typeName: '', kind: 'text', nullable: true },
        { name: 'y', typeName: '', kind: 'text', nullable: true }
      ]
    )
  ).toEqual([-1, -1]);
});

test('valida tipos por columna y rechaza valores no válidos', () => {
  const text: TableColumn = { name: 't', typeName: 'text', kind: 'text', nullable: false };
  const number: TableColumn = { name: 'n', typeName: 'numeric', kind: 'number', nullable: false };
  const bool: TableColumn = { name: 'b', typeName: 'boolean', kind: 'bool', nullable: false };
  const date: TableColumn = { name: 'd', typeName: 'date', kind: 'date', nullable: false };
  const json: TableColumn = { name: 'j', typeName: 'json', kind: 'json', nullable: false };
  const binary: TableColumn = { name: 'x', typeName: 'bytea', kind: 'binary', nullable: false };

  expect(validateForColumn('hola', text)).toEqual({ ok: true, cell: { kind: 'text', value: 'hola' } });
  expect(validateForColumn(null, text)).toEqual({
    ok: false,
    message: 'La columna no admite valores nulos.'
  });
  expect(validateForColumn(null, { ...text, nullable: true })).toEqual({
    ok: true,
    cell: { kind: 'null' }
  });
  expect(validateForColumn(' +1.5e3 ', number)).toEqual({
    ok: true,
    cell: { kind: 'number', value: '+1.5e3' }
  });
  expect(validateForColumn('12,5', number).ok).toBe(false);
  expect(validateForColumn('si', bool)).toEqual({ ok: true, cell: { kind: 'bool', value: true } });
  expect(validateForColumn('0', bool)).toEqual({ ok: true, cell: { kind: 'bool', value: false } });
  expect(validateForColumn('quizá', bool).ok).toBe(false);
  expect(validateForColumn('2026-12-30', date)).toEqual({
    ok: true,
    cell: { kind: 'date', value: '2026-12-30' }
  });
  expect(validateForColumn('30/12/2026', date).ok).toBe(false);
  expect(validateForColumn('{"a":1}', json)).toEqual({
    ok: true,
    cell: { kind: 'json', value: '{"a":1}' }
  });
  expect(validateForColumn('{malo', json).ok).toBe(false);
  expect(validateForColumn('0xff00fe', binary)).toEqual({
    ok: true,
    cell: { kind: 'binary', base64: '/wD+', length: 3 }
  });
  expect(
    validateForColumn('{"$binary":{"base64":"/wD+","length":3}}', binary)
  ).toEqual({ ok: true, cell: { kind: 'binary', base64: '/wD+', length: 3 } });
  expect(validateForColumn('{"$binary":{"base64":"/wD+","length":2}}', binary).ok).toBe(false);
  expect(validateForColumn('0xzz', binary).ok).toBe(false);
});

test('plan de importación reporta errores por fila y vista previa antes de confirmar', () => {
  const target: TableColumn[] = [
    { name: 'id', typeName: 'bigint', kind: 'number', nullable: false },
    { name: 'nombre', typeName: 'text', kind: 'text', nullable: false },
    { name: 'email', typeName: 'text', kind: 'text', nullable: true },
    { name: 'activo', typeName: 'boolean', kind: 'bool', nullable: true },
    { name: 'creado', typeName: 'date', kind: 'date', nullable: true },
    { name: 'meta', typeName: 'json', kind: 'json', nullable: true },
    { name: 'datos', typeName: 'bytea', kind: 'binary', nullable: true }
  ];
  const sourceColumns = ['id', 'nombre', 'email', 'activo', 'creado', 'meta', 'datos'];
  const mapping = [0, 1, 2, 3, 4, 5, 6];
  const sourceRows: (string | null)[][] = [
    ['1', 'Ana', 'ana@example.com', 'true', '2026-12-30', '{"a":1}', '0x00'],
    ['dos', '', null, 'quizá', '30/12/2026', '{malo', '0xzz'],
    ['3', 'Luis', null, 'si', '2026-12-30T10:00:00Z', '{"b":2}', '0x'],
    ['4', null, '', 'no', null, null, null]
  ];

  const plan = buildImportPlan(sourceColumns, sourceRows, target, mapping, 2);
  expect(plan.totalRows).toBe(4);
  expect(plan.mappedColumns.map((item) => item.target.name)).toEqual(sourceColumns);
  expect(plan.previewRows).toHaveLength(2);
  expect(plan.previewRows[0].cells.every((cell) => cell.error === null)).toBe(true);
  expect(plan.previewRows[1].cells[0].raw).toBe('dos');
  expect(plan.previewRows[1].cells[1].raw).toBe('');
  expect(plan.previewRows[1].cells[1].error).toBeNull();

  const rowErrors = plan.errors.filter((error) => error.row === 2);
  expect(rowErrors.map((error) => error.column)).toEqual([
    'id',
    'activo',
    'creado',
    'meta',
    'datos'
  ]);
  expect(rowErrors[0].value).toBe('dos');
  expect(rowErrors[0].message).toContain('Valor numérico no válido');
  const lastRow = plan.errors.filter((error) => error.row === 4);
  expect(lastRow).toHaveLength(1);
  expect(lastRow[0].column).toBe('nombre');
  expect(plan.rows[1][0]).toEqual({ kind: 'null' });

  const unassigned = buildImportPlan(['id'], [['1']], target.slice(0, 2), [0, -1]);
  expect(unassigned.errors).toEqual([
    {
      row: 0,
      column: 'nombre',
      value: null,
      message: 'La columna obligatoria no está asignada.'
    }
  ]);
  expect(unassigned.mappedColumns.map((item) => item.target.name)).toEqual(['id']);

  const summary = errorSummaryCsv(plan.errors);
  expect(summary.startsWith('fila,columna,valor,error\n')).toBe(true);
  expect(summary).toContain('2,id,dos,"Valor numérico no válido: ""dos""."');
  expect(summary).toContain('2,activo,quizá,"Valor booleano no válido: ""quizá""."');
  expect(errorSummaryCsv([])).toBe('fila,columna,valor,error\n');
});

test('genera SQL citado por motor, INSERT por fila y volcado completo', () => {
  expect(quoteIdentifier('a"b', 'postgresql')).toBe('"a""b"');
  expect(quoteIdentifier('a`b', 'mariadb')).toBe('`a``b`');
  expect(quoteTableRef('orders', 'postgresql', 'public')).toBe('"public"."orders"');
  expect(quoteTableRef('public.orders', 'postgresql', null)).toBe('"public"."orders"');
  expect(quoteTableRef('orders', 'postgresql', '')).toBe('"orders"');
  expect(quoteTableRef('orders', 'mariadb', 'shop')).toBe('`shop`.`orders`');
  expect(quoteTableRef('orders', 'sqlite', 'main')).toBe('"orders"');

  expect(sqlLiteral({ kind: 'null' }, 'sqlite')).toBe('NULL');
  expect(sqlLiteral({ kind: 'bool', value: true }, 'sqlite')).toBe('TRUE');
  expect(sqlLiteral({ kind: 'number', value: '42.50' }, 'mariadb')).toBe('42.50');
  expect(sqlLiteral({ kind: 'text', value: "O'Brien" }, 'postgresql')).toBe("'O''Brien'");
  expect(sqlLiteral({ kind: 'json', value: '{"a":1}' }, 'sqlite')).toBe("'{\"a\":1}'");
  const binary: Cell = { kind: 'binary', base64: '/wD+', length: 3 };
  expect(sqlLiteral(binary, 'sqlite')).toBe("X'ff00fe'");
  expect(sqlLiteral(binary, 'mariadb')).toBe("X'ff00fe'");
  expect(sqlLiteral(binary, 'postgresql')).toBe("'\\xff00fe'::bytea");

  const sqlColumns: ColumnMeta[] = [
    { name: 'id', typeName: 'int', kind: 'number' },
    { name: 'cliente', typeName: 'text', kind: 'text' }
  ];
  const sqlRows: Cell[][] = [
    [
      { kind: 'number', value: '1' },
      { kind: 'text', value: 'Ana' }
    ],
    [
      { kind: 'number', value: '2' },
      { kind: 'null' }
    ]
  ];
  expect(buildInsert('"public"."orders"', sqlColumns, sqlRows[0], 'postgresql')).toBe(
    'INSERT INTO "public"."orders" ("id", "cliente") VALUES (1, \'Ana\');'
  );
  expect(tableToSqlInserts(sqlColumns, sqlRows, 'orders', 'postgresql', 'public')).toBe(
    'INSERT INTO "public"."orders" ("id", "cliente") VALUES (1, \'Ana\');\n' +
      'INSERT INTO "public"."orders" ("id", "cliente") VALUES (2, NULL);\n'
  );
  expect(tableToSqlInserts(sqlColumns, sqlRows, 'orders', 'mariadb', 'shop')).toBe(
    'INSERT INTO `shop`.`orders` (`id`, `cliente`) VALUES (1, \'Ana\');\n' +
      'INSERT INTO `shop`.`orders` (`id`, `cliente`) VALUES (2, NULL);\n'
  );
  expect(tableToSqlInserts(sqlColumns, sqlRows, 'orders', 'sqlite', 'main')).toBe(
    'INSERT INTO "orders" ("id", "cliente") VALUES (1, \'Ana\');\n' +
      'INSERT INTO "orders" ("id", "cliente") VALUES (2, NULL);\n'
  );
  expect(tableToSqlInserts(sqlColumns, [], 'orders', 'sqlite', 'main')).toBe('');

  expect(
    tableToSqlDump(
      sqlColumns,
      sqlRows,
      'orders',
      'CREATE TABLE orders (id int, cliente text)',
      'postgresql',
      'public'
    )
  ).toBe(
    '-- NautilusDB: volcado de orders\n' +
      'BEGIN;\n' +
      'CREATE TABLE orders (id int, cliente text);\n' +
      'INSERT INTO "public"."orders" ("id", "cliente") VALUES (1, \'Ana\');\n' +
      'INSERT INTO "public"."orders" ("id", "cliente") VALUES (2, NULL);\n' +
      'COMMIT;\n'
  );
  expect(
    tableToSqlDump(sqlColumns, [], 'orders', 'CREATE TABLE orders (id int);', 'sqlite')
  ).toBe('-- NautilusDB: volcado de orders\nBEGIN;\nCREATE TABLE orders (id int);\nCOMMIT;\n');
});

test('documentos de MongoDB se exportan a JSON y CSV', () => {
  const documents = [
    { key: 'session:42', value: 'abc', nested: { activo: true } },
    { key: 'queue', value: 3 }
  ];
  expect(documentsToJson(documents)).toBe(`${JSON.stringify(documents, null, 2)}\n`);
  expect(documentsToCsv(documents)).toBe(
    'key,value,nested\nsession:42,abc,"{""activo"":true}"\nqueue,3,\n'
  );
});
