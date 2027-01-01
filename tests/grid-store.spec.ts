import { expect, test } from '@playwright/test';
import {
  documentsToCsv,
  documentsToJson,
  sqlLiteral,
  tableToCsv,
  tableToJson,
  tableToSqlInserts
} from '../src/lib/transfer/formats';
import {
  compareNumbers,
  filterRows,
  sortRows,
  type IndexedRow
} from '../src/lib/results/grid';
import { orderByQuery } from '../src/lib/sql/order';
import { parseJsonLossless, prettyJsonLossless } from '../src/lib/results/json';
import { sanitizeSessionSnapshot, SESSION_FORMAT, SESSION_VERSION } from '../src/lib/session/persist';
import type { Cell, ColumnMeta } from '../src/lib/types/database';

const columns: ColumnMeta[] = [
  { name: 'id', typeName: 'bigint', kind: 'number' },
  { name: 'nombre', typeName: 'text', kind: 'text' },
  { name: 'nota', typeName: 'text', kind: 'text' },
  { name: 'activo', typeName: 'boolean', kind: 'bool' },
  { name: 'meta', typeName: 'jsonb', kind: 'json' },
  { name: 'payload', typeName: 'bytea', kind: 'binary' }
];

const rows: Cell[][] = [
  [
    { kind: 'number', value: '10' },
    { kind: 'text', value: 'Ana "la jefa", línea 1\nlínea 2' },
    { kind: 'null' },
    { kind: 'bool', value: true },
    { kind: 'json', value: '{"n":9007199254740993,"texto":"a,b"}' },
    { kind: 'binary', base64: '/wD+', length: 3 }
  ],
  [
    { kind: 'number', value: '2' },
    { kind: 'text', value: 'Luis' },
    { kind: 'text', value: '' },
    { kind: 'bool', value: false },
    { kind: 'json', value: '{"vacia":true}' },
    { kind: 'binary', base64: '', length: 0 }
  ],
  [
    { kind: 'number', value: '90071992547409931234567890.123456789' },
    { kind: 'text', value: 'Ángela' },
    { kind: 'text', value: 'NULL literal' },
    { kind: 'null' },
    { kind: 'null' },
    { kind: 'null' }
  ]
];

test('CSV/TSV con opciones escapan comillas, saltos de línea y NULL', () => {
  const csv = tableToCsv(columns, rows, ',', { headers: true, nullText: '' });
  expect(csv.startsWith('id,nombre,nota,activo,meta,payload\n')).toBe(true);
  expect(csv).toContain('10,"Ana ""la jefa"", línea 1\nlínea 2",,true,"{""n"":9007199254740993,""texto"":""a,b""}",0xff00fe\n');
  expect(csv).toContain('2,Luis,"",false,"{""vacia"":true}",0x\n');
  expect(csv).toContain('90071992547409931234567890.123456789,Ángela,NULL literal,,,\n');

  const tsv = tableToCsv(columns, rows.slice(0, 2), '\t', {
    headers: true,
    nullText: 'NULL',
    lineEnding: '\r\n'
  });
  expect(tsv).toContain('id\tnombre\tnota\tactivo\tmeta\tpayload\r\n');
  expect(tsv).toContain('10\t"Ana ""la jefa"", línea 1\nlínea 2"\tNULL\ttrue\t');
  expect(tsv.endsWith('\r\n')).toBe(true);

  const noHeaders = tableToCsv(columns, rows.slice(1, 2), ';', {
    headers: false,
    nullText: 'NULL'
  });
  expect(noHeaders).toBe('2;Luis;"";false;"{""vacia"":true}";0x\n');
});

test('JSON de resultados y documentos conserva precisión y opciones de formato', () => {
  const compact = tableToJson(columns, rows);
  expect(compact).toContain('"id": 90071992547409931234567890.123456789');
  expect(compact).toContain('"meta": {"n":9007199254740993,"texto":"a,b"}');
  expect(compact).toContain('"nota": null');
  expect(compact).not.toContain('9007199254740992');
  expect(JSON.parse(compact)).toHaveLength(3);

  const pretty = tableToJson(columns, rows.slice(0, 1), true);
  expect(pretty).toContain('  {\n    "id": 10,\n');
  expect(pretty).toContain('"n":9007199254740993');
  expect(JSON.parse(pretty)).toHaveLength(1);

  expect(documentsToJson([{ id: 1 }], false)).toBe('[{"id":1}]\n');
  expect(documentsToJson([{ id: 1 }], true)).toBe('[\n  {\n    "id": 1\n  }\n]\n');
  expect(documentsToCsv([{ a: 'x,y', b: null }], ';', { nullText: 'NULL' })).toBe(
    'a;b\nx,y;NULL\n'
  );
});

test('SQL INSERT escapa comillas, saltos de línea, NULL y binarios por dialecto', () => {
  const sql = tableToSqlInserts(columns, rows.slice(0, 2), 'orders', 'postgresql', 'public');
  expect(sql).toContain('"public"."orders"');
  expect(sql).toContain('NULL, TRUE');
  expect(sql).toContain('\'Ana "la jefa", línea 1\nlínea 2\'');
  expect(sql).toContain("'\\xff00fe'::bytea");
  expect(sql).toContain('FALSE,');
  expect(
    tableToSqlInserts(columns.slice(0, 2), [rows[1]], 'orders', 'mariadb')
  ).toContain('`orders` (`id`, `nombre`)');
  expect(sqlLiteral({ kind: 'text', value: 'O\'Brien\n' }, 'sqlite')).toBe("'O''Brien\n'");
});

test('JSON formateado conserva números grandes sin redondear', () => {
  const parsed = parseJsonLossless(
    '{"n":9007199254740993,"nested":{"ok":true,"lista":[1,2]},"nulo":null}'
  );
  const formatted = prettyJsonLossless(parsed);
  expect(formatted).toContain('"n": 9007199254740993');
  expect(formatted).toContain('"nulo": null');
  expect(formatted).not.toContain('9007199254740992');
});

test('compareNumbers ordena decimales, exponentes y valores enormes con exactitud', () => {
  expect(compareNumbers('2', '10')).toBeLessThan(0);
  expect(compareNumbers('10', '10.0')).toBe(0);
  expect(compareNumbers('-5', '3')).toBeLessThan(0);
  expect(compareNumbers('1e3', '999')).toBeGreaterThan(0);
  expect(compareNumbers('9007199254740993', '9007199254740992')).toBeGreaterThan(0);
  expect(
    compareNumbers(
      '90071992547409931234567890.123456789',
      '90071992547409931234567890.123456788'
    )
  ).toBeGreaterThan(0);
});

test('sortRows ordena de forma estable por tipo con NULL al final', () => {
  const indexed: IndexedRow[] = rows.map((row, index) => ({ row, index }));
  const byNumberAsc = sortRows(indexed, 0, 'asc').map((entry) => entry.index);
  expect(byNumberAsc).toEqual([1, 0, 2]);
  const byNumberDesc = sortRows(indexed, 0, 'desc').map((entry) => entry.index);
  expect(byNumberDesc).toEqual([2, 0, 1]);

  const byText = sortRows(indexed, 1, 'asc').map((entry) => entry.index);
  expect(byText).toEqual([0, 2, 1]);

  const byNote = sortRows(indexed, 2, 'asc').map((entry) => entry.index);
  expect(byNote).toEqual([1, 2, 0]);

  const byBool = sortRows(indexed, 3, 'asc').map((entry) => entry.index);
  expect(byBool).toEqual([1, 0, 2]);
  expect(sortRows(indexed, 3, 'desc').map((entry) => entry.index)).toEqual([0, 1, 2]);

  const stable: IndexedRow[] = [
    { row: [{ kind: 'text', value: 'b' }, { kind: 'number', value: '1' }], index: 0 },
    { row: [{ kind: 'text', value: 'a' }, { kind: 'number', value: '2' }], index: 1 },
    { row: [{ kind: 'text', value: 'b' }, { kind: 'number', value: '3' }], index: 2 }
  ];
  expect(sortRows(stable, 0, 'asc').map((entry) => entry.index)).toEqual([1, 0, 2]);
});

test('filterRows busca sin distinguir mayúsculas ni acentos y conserva los datos', () => {
  expect(filterRows(rows, columns, '').map((entry) => entry.index)).toEqual([0, 1, 2]);
  expect(filterRows(rows, columns, 'angela').map((entry) => entry.index)).toEqual([2]);
  expect(filterRows(rows, columns, 'LUIS').map((entry) => entry.index)).toEqual([1]);
  expect(filterRows(rows, columns, 'ff00fe').map((entry) => entry.index)).toEqual([0]);
  expect(filterRows(rows, columns, 'o\'brien')).toEqual([]);
  expect(filterRows(rows, columns, 'NULL').map((entry) => entry.index)).toEqual([0, 2]);
  expect(filterRows(rows, columns, 'no existe')).toEqual([]);
  expect(filterRows(rows, columns, 'Luis')[0].row).toBe(rows[1]);
});

test('orderByQuery añade ORDER BY solo a lecturas SQL seguras', () => {
  expect(orderByQuery('SELECT * FROM orders', 'cliente', 'asc', 'postgresql')).toBe(
    'SELECT * FROM orders ORDER BY "cliente" ASC'
  );
  expect(orderByQuery('SELECT * FROM orders;', 'cliente', 'desc', 'mariadb')).toBe(
    'SELECT * FROM orders ORDER BY `cliente` DESC;'
  );
  expect(orderByQuery('SELECT * FROM orders LIMIT 10;', 'id', 'asc', 'sqlite')).toBe(
    'SELECT * FROM orders ORDER BY "id" ASC LIMIT 10;'
  );
  expect(
    orderByQuery('SELECT * FROM orders WHERE nota = \'ORDER BY x\' -- final', 'id', 'desc', 'postgresql')
  ).toBe('SELECT * FROM orders WHERE nota = \'ORDER BY x\' ORDER BY "id" DESC -- final');
  expect(
    orderByQuery('WITH x AS (SELECT 1 AS id) SELECT * FROM x', 'id', 'asc', 'postgresql')
  ).toBe('WITH x AS (SELECT 1 AS id) SELECT * FROM x ORDER BY "id" ASC');

  expect(orderByQuery('SELECT * FROM orders ORDER BY id', 'cliente', 'asc', 'postgresql')).toBeNull();
  expect(orderByQuery('SELECT 1; SELECT 2', 'id', 'asc', 'postgresql')).toBeNull();
  expect(orderByQuery('UPDATE orders SET cliente = \'x\'', 'id', 'asc', 'postgresql')).toBeNull();
  expect(orderByQuery('DELETE FROM orders', 'id', 'asc', 'postgresql')).toBeNull();
  expect(orderByQuery("SELECT * FROM a UNION SELECT * FROM b", 'id', 'asc', 'postgresql')).toBeNull();
  expect(orderByQuery('SHOW TABLES', 'id', 'asc', 'postgresql')).toBeNull();
  expect(orderByQuery('SELECT * INTO copia FROM orders', 'id', 'asc', 'postgresql')).toBeNull();
  expect(orderByQuery('   ', 'id', 'asc', 'postgresql')).toBeNull();
});

test('los anchos de columna se sanean y persisten en la instantánea', () => {
  const clean = sanitizeSessionSnapshot({
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    tabs: [
      {
        profileId: 'pg',
        title: 't',
        text: 'select 1',
        page: 0,
        executed: 'select 1',
        resultIndex: 0,
        columnWidths: { cliente: 240, roto: 'ancho', mínimo: 5, máximo: 9999 }
      }
    ],
    currentIndex: 0
  });
  expect(clean.tabs[0].columnWidths).toEqual({ cliente: 240, mínimo: 48, máximo: 800 });
  const none = sanitizeSessionSnapshot({
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    tabs: [{ profileId: 'pg', title: 't', text: '', page: 0, executed: '', resultIndex: 0 }],
    currentIndex: 0
  });
  expect(none.tabs[0]).not.toHaveProperty('columnWidths');
});
