import { expect, test } from '@playwright/test';
import {
  extractTableReferences,
  buildSqlCatalog,
  functionsForEngine,
  keywordsForEngine,
  planCompletion
} from '../src/lib/editor/sql-completion';
import { formatSql, supportsSqlFormatting } from '../src/lib/editor/sql-format';
import { lineColumn, resolveStatement, scanSql } from '../src/lib/sql/statements';
import type { DbObject, TableColumn } from '../src/lib/types/database';

const sql = [
  "-- sentencia uno; con 'punto y coma'",
  "SELECT 'a;b' AS texto FROM public.orders WHERE id = 1;",
  '/* bloque; comentado */',
  'SELECT * FROM public.customers;'
].join('\n');

test('extrae sentencias ignorando punto y coma en cadenas, comentarios y dollar quotes', () => {
  const { statements, issues } = scanSql(sql, { engine: 'postgresql' });
  expect(issues).toEqual([]);
  expect(statements).toHaveLength(2);
  expect(statements[0].text).toContain("SELECT 'a;b' AS texto");
  expect(statements[0].text.endsWith('WHERE id = 1')).toBe(true);
  expect(statements[1].text).toContain('SELECT * FROM public.customers');
  expect(statements[1].text.endsWith('customers')).toBe(true);

  const dollar = scanSql('SELECT $$uno;dos$$ AS v; SELECT 2;', { engine: 'postgresql' });
  expect(dollar.statements.map((item) => item.text)).toEqual(['SELECT $$uno;dos$$ AS v', 'SELECT 2']);

  const mysql = scanSql('SELECT 1; # comentario; con ;\nSELECT 2;', { engine: 'mariadb' });
  expect(mysql.statements).toHaveLength(2);
  expect(mysql.statements[1].text).toContain('SELECT 2');

  expect(scanSql('-- solo comentario\n/* nada */', { engine: 'postgresql' }).statements).toEqual([]);
});

test('resuelve la sentencia bajo el cursor o devuelve la selección exacta', () => {
  const first = sql.indexOf("SELECT 'a;b'");
  const second = sql.indexOf('SELECT * FROM public.customers');
  const firstResolved = resolveStatement(sql, first + 4, first + 4, { engine: 'postgresql' });
  expect(firstResolved?.index).toBe(0);
  expect(firstResolved?.total).toBe(2);
  expect(firstResolved?.selection).toBe(false);
  expect(firstResolved?.text).toContain("SELECT 'a;b' AS texto");
  expect(firstResolved?.text).not.toContain('customers');

  const secondResolved = resolveStatement(sql, second + 2, second + 2, {
    engine: 'postgresql'
  });
  expect(secondResolved?.index).toBe(1);
  expect(secondResolved?.text).toContain('/* bloque; comentado */\nSELECT * FROM public.customers');
  expect(secondResolved?.text.endsWith('customers')).toBe(true);

  const semicolon = sql.indexOf(';');
  expect(resolveStatement(sql, semicolon, semicolon, { engine: 'postgresql' })?.index).toBe(0);

  const selection = resolveStatement(sql, first, second);
  expect(selection).toMatchObject({
    from: first,
    to: second,
    selection: true,
    index: -1,
    total: 2,
    text: sql.slice(first, second)
  });

  expect(resolveStatement('-- nada\n', 3, 3)).toBeNull();
});

test('detecta problemas léxicos con posición de línea y columna', () => {
  const broken = "SELECT 'sin cerrar;\nSELECT 2";
  const result = scanSql(broken, { engine: 'postgresql' });
  expect(result.issues).toEqual([{ code: 'unterminated-string', from: 7, to: broken.length }]);

  const parens = scanSql('SELECT (1 + 2', { engine: 'sqlite' });
  expect(parens.issues).toEqual([{ code: 'unclosed-paren', from: 7, to: 8 }]);
  expect(scanSql('SELECT 1 + 2)', { engine: 'sqlite' }).issues).toEqual([
    { code: 'unmatched-paren', from: 12, to: 13 }
  ]);
  expect(scanSql('SELECT 1 /* abierto', { engine: 'postgresql' }).issues[0]?.code).toBe(
    'unterminated-comment'
  );

  expect(lineColumn('uno\ndos\ntres', 5)).toEqual({ line: 2, column: 2 });
  expect(lineColumn('uno\ndos', 100)).toEqual({ line: 2, column: 4 });
});

test('formatea SQL en PostgreSQL, MySQL/MariaDB y SQLite', () => {
  const input =
    "select id,cliente,total from public.orders where total>10 and cliente='Ana' order by total desc;";
  for (const engine of ['postgresql', 'mariadb', 'sqlite']) {
    expect(supportsSqlFormatting(engine)).toBe(true);
    const output = formatSql(input, engine);
    expect(output).toContain('SELECT\n  id,\n  cliente,\n  total\nFROM\n  public.orders');
    expect(output).toContain("WHERE\n  total > 10\n  AND cliente = 'Ana'");
    expect(output).toContain('ORDER BY\n  total DESC;');
    expect(output).not.toMatch(/\bselect\b/);
  }
  expect(formatSql(input, 'postgresql', 4)).toContain('SELECT\n    id,');
  expect(supportsSqlFormatting('mongodb')).toBe(false);
  expect(formatSql('GET clave', 'redis')).toBe('GET clave');
});

const objects: DbObject[] = [
  { schema: 'public', name: 'orders', kind: 'table' },
  { schema: 'public', name: 'customers', kind: 'table' },
  { schema: 'public', name: 'order_summary', kind: 'view' },
  { schema: 'analytics', name: 'daily_revenue', kind: 'table' }
];

const orderColumns: TableColumn[] = [
  { name: 'id', typeName: 'bigint', kind: 'number', nullable: false, primaryKey: true },
  { name: 'cliente', typeName: 'text', kind: 'text', nullable: false, primaryKey: false },
  { name: 'total', typeName: 'numeric', kind: 'number', nullable: true, primaryKey: false }
];
const customerColumns: TableColumn[] = [
  { name: 'id', typeName: 'bigint', kind: 'number', nullable: false, primaryKey: true },
  { name: 'nombre', typeName: 'text', kind: 'text', nullable: false, primaryKey: false },
  { name: 'email', typeName: 'text', kind: 'text', nullable: true, primaryKey: false }
];

function catalog(engine = 'postgresql') {
  return buildSqlCatalog(engine, objects, (schema, name) => {
    if (schema === 'public' && name === 'orders') return orderColumns;
    if (schema === 'public' && name === 'customers') return customerColumns;
    if (schema === 'public' && name === 'order_summary') return orderColumns.slice(0, 2);
    return [];
  });
}

test('autocompleta esquemas, tablas, columnas, funciones y palabras clave reales', () => {
  const pg = catalog();
  expect(pg.schemas).toEqual(['analytics', 'public']);
  expect(pg.tables.map((table) => table.name)).toEqual([
    'customers',
    'daily_revenue',
    'order_summary',
    'orders'
  ]);
  expect(pg.tables.find((table) => table.name === 'orders')?.columns.map((column) => column.name)).toEqual([
    'id',
    'cliente',
    'total'
  ]);

  const fromTable = planCompletion('SELECT * FROM ord', 16, pg);
  expect(fromTable?.options.map((option) => option.label)).toContain('orders');
  expect(fromTable?.options.every((option) => option.type === 'class' || option.type === 'namespace')).toBe(true);

  const schemaTables = planCompletion('SELECT * FROM public.', 21, pg);
  expect(schemaTables?.options.map((option) => option.label)).toEqual(
    expect.arrayContaining(['orders', 'customers', 'order_summary'])
  );
  expect(schemaTables?.options.map((option) => option.label)).not.toContain('daily_revenue');

  const columns = planCompletion('SELECT cl FROM orders', 10, pg);
  expect(columns?.options.slice(0, 3).map((option) => option.label)).toEqual([
    'id',
    'cliente',
    'total'
  ]);
  expect(columns?.options.slice(0, 3).every((option) => option.boost === 96)).toBe(true);

  const alias = planCompletion('SELECT o.cl FROM public.orders o', 11, pg);
  expect(alias?.options.map((option) => option.label)).toEqual(['id', 'cliente', 'total']);

  const qualified = planCompletion('SELECT public.orders.cl', 22, pg);
  expect(qualified?.options.map((option) => option.label)).toEqual(['id', 'cliente', 'total']);

  const selectAll = planCompletion('SELECT  FROM orders', 8, pg);
  expect(selectAll?.options.map((option) => option.label)).toEqual(
    expect.arrayContaining(['cliente', 'COUNT', 'SELECT', 'orders', 'public'])
  );
  expect(selectAll?.options.some((option) => option.type === 'function')).toBe(true);
  expect(selectAll?.options.some((option) => option.type === 'keyword')).toBe(true);

  expect(keywordsForEngine('postgresql')).toEqual(expect.arrayContaining(['ILIKE', 'RETURNING']));
  expect(keywordsForEngine('mariadb')).toEqual(expect.arrayContaining(['SHOW', 'AUTO_INCREMENT']));
  expect(keywordsForEngine('sqlite')).toEqual(expect.arrayContaining(['PRAGMA', 'AUTOINCREMENT']));
  expect(functionsForEngine('postgresql')).toEqual(expect.arrayContaining(['JSONB_AGG', 'DATE_TRUNC']));
  expect(functionsForEngine('mariadb')).toEqual(expect.arrayContaining(['GROUP_CONCAT', 'IFNULL']));
  expect(functionsForEngine('sqlite')).toEqual(expect.arrayContaining(['STRFTIME', 'IFNULL']));
});

test('extrae alias de tablas reales sin confundirse con cadenas ni comentarios', () => {
  const refs = extractTableReferences(
    "SELECT 'FROM customers' -- JOIN orders\nFROM public.orders o JOIN customers AS c ON o.id = c.id",
    'postgresql'
  );
  expect(refs).toEqual([
    { schema: 'public', table: 'orders', alias: 'o' },
    { table: 'customers', alias: 'c' }
  ]);
  expect(
    extractTableReferences('SELECT * FROM "public"."orders" ORDER BY id', 'postgresql')
  ).toEqual([{ schema: 'public', table: 'orders' }]);
});
