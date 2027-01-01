import type { Completion, CompletionContext, CompletionResult, CompletionSource } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import { maskSql, resolveStatement } from '../sql/statements';
import type { DbObject, TableColumn } from '../types/database';

export interface CatalogTable {
  schema: string;
  name: string;
  kind: 'table' | 'view';
  columns: TableColumn[];
}

export interface SqlCatalog {
  engine: string;
  schemas: string[];
  tables: CatalogTable[];
  functions: string[];
  keywords: string[];
}

export interface TableReference {
  schema?: string;
  table: string;
  alias?: string;
}

export interface CompletionChoice {
  label: string;
  detail?: string;
  apply?: string;
  type?: string;
  boost?: number;
}

export interface CompletionPlan {
  from: number;
  options: CompletionChoice[];
}

const SQL_KEYWORDS = [
  'SELECT',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS',
  'NULL',
  'LIKE',
  'BETWEEN',
  'EXISTS',
  'JOIN',
  'LEFT',
  'RIGHT',
  'INNER',
  'OUTER',
  'FULL',
  'CROSS',
  'ON',
  'USING',
  'GROUP',
  'BY',
  'ORDER',
  'ASC',
  'DESC',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'DISTINCT',
  'AS',
  'INSERT',
  'INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE',
  'CREATE',
  'ALTER',
  'DROP',
  'TRUNCATE',
  'TABLE',
  'VIEW',
  'INDEX',
  'UNION',
  'ALL',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'WITH',
  'RETURNING',
  'PRIMARY',
  'KEY',
  'FOREIGN',
  'REFERENCES',
  'DEFAULT',
  'CONSTRAINT',
  'UNIQUE',
  'CHECK',
  'BEGIN',
  'COMMIT',
  'ROLLBACK',
  'TRANSACTION',
  'EXPLAIN',
  'ANALYZE',
  'CAST',
  'TRUE',
  'FALSE',
  'IF',
  'REPLACE',
  'CONFLICT',
  'DO',
  'NOTHING',
  'LATERAL',
  'CASCADE',
  'RESTRICT',
  'SCHEMA',
  'SEQUENCE'
] as const;

const ENGINE_KEYWORDS: Record<string, readonly string[]> = {
  postgresql: ['ILIKE', 'MATERIALIZED', 'SERIAL', 'BIGSERIAL', 'JSONB', 'UUID', 'TIMESTAMPTZ', 'VACUUM', 'COPY', 'GRANT', 'REVOKE'],
  mariadb: ['SHOW', 'DATABASES', 'TABLES', 'DESCRIBE', 'USE', 'IGNORE', 'STRAIGHT_JOIN', 'AUTO_INCREMENT', 'ENGINE', 'CHARSET', 'COLLATE', 'UNSIGNED', 'SIGNED', 'REGEXP', 'RLIKE'],
  sqlite: ['PRAGMA', 'VACUUM', 'ATTACH', 'DETACH', 'DATABASE', 'AUTOINCREMENT', 'WITHOUT', 'ROWID', 'GLOB', 'VIRTUAL', 'TRIGGER']
};

const COMMON_FUNCTIONS = [
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'COALESCE',
  'NULLIF',
  'ABS',
  'ROUND',
  'CEIL',
  'FLOOR',
  'LOWER',
  'UPPER',
  'TRIM',
  'SUBSTRING',
  'LENGTH',
  'CONCAT',
  'NOW',
  'CURRENT_DATE',
  'CURRENT_TIMESTAMP',
  'EXTRACT',
  'CAST',
  'GREATEST',
  'LEAST',
  'ROW_NUMBER',
  'RANK',
  'DENSE_RANK'
] as const;

const ENGINE_FUNCTIONS: Record<string, readonly string[]> = {
  postgresql: ['STRING_AGG', 'ARRAY_AGG', 'JSONB_AGG', 'JSON_AGG', 'TO_CHAR', 'DATE_TRUNC', 'GENERATE_SERIES', 'UNNEST', 'LAG', 'LEAD', 'BOOL_AND', 'BOOL_OR', 'MD5', 'GEN_RANDOM_UUID', 'REGEXP_REPLACE', 'SPLIT_PART', 'POSITION', 'AGE'],
  mariadb: ['GROUP_CONCAT', 'IFNULL', 'DATE_FORMAT', 'STR_TO_DATE', 'DATE_ADD', 'DATE_SUB', 'DATEDIFF', 'CURDATE', 'UNIX_TIMESTAMP', 'FROM_UNIXTIME', 'JSON_EXTRACT', 'JSON_OBJECT', 'JSON_ARRAY', 'LOCATE', 'INSTR', 'LPAD', 'RPAD', 'FIND_IN_SET', 'LAST_INSERT_ID', 'CONCAT_WS'],
  sqlite: ['IFNULL', 'IIF', 'TYPEOF', 'JULIANDAY', 'STRFTIME', 'DATE', 'TIME', 'DATETIME', 'GROUP_CONCAT', 'JSON_EXTRACT', 'JSON_GROUP_ARRAY', 'HEX', 'RANDOM', 'LAST_INSERT_ROWID', 'CHANGES', 'SQLITE_VERSION', 'PRINTF', 'INSTR', 'SUBSTR']
};

const STOP_ALIASES = new Set([
  ...SQL_KEYWORDS,
  ...Object.values(ENGINE_KEYWORDS).flat(),
  'WHERE',
  'GROUP',
  'ORDER',
  'LIMIT',
  'OFFSET',
  'HAVING',
  'UNION',
  'ON',
  'USING',
  'JOIN',
  'LEFT',
  'RIGHT',
  'INNER',
  'OUTER',
  'FULL',
  'CROSS',
  'SET',
  'VALUES',
  'RETURNING'
]);

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}

function normalizeEngine(engine: string): string {
  if (engine === 'postgresql') return 'postgresql';
  if (engine === 'mariadb') return 'mariadb';
  if (engine === 'sqlite') return 'sqlite';
  return engine;
}

export function keywordsForEngine(engine: string): string[] {
  const normalized = normalizeEngine(engine);
  return uniqueSorted([...SQL_KEYWORDS, ...(ENGINE_KEYWORDS[normalized] ?? [])]);
}

export function functionsForEngine(engine: string): string[] {
  const normalized = normalizeEngine(engine);
  return uniqueSorted([...COMMON_FUNCTIONS, ...(ENGINE_FUNCTIONS[normalized] ?? [])]);
}

export function buildSqlCatalog(
  engine: string,
  objects: readonly DbObject[],
  columnsFor: (schema: string, name: string) => readonly TableColumn[] | undefined
): SqlCatalog {
  const usables = objects.filter(
    (object): object is DbObject & { kind: 'table' | 'view' } =>
      object.kind === 'table' || object.kind === 'view'
  );
  const tables = usables
    .map((object) => ({
      schema: object.schema,
      name: object.name,
      kind: object.kind,
      columns: [...(columnsFor(object.schema, object.name) ?? [])]
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) ||
        a.schema.localeCompare(b.schema, 'es', { sensitivity: 'base' })
    );
  return {
    engine: normalizeEngine(engine),
    schemas: uniqueSorted(usables.map((object) => object.schema)),
    tables,
    functions: functionsForEngine(engine),
    keywords: keywordsForEngine(engine)
  };
}

function quotedValue(double?: string, backtick?: string): string | undefined {
  return double ?? backtick;
}

/** Referencias a tablas con alias en FROM/JOIN/UPDATE/INTO, ignorando literales y comentarios. */
export function extractTableReferences(sql: string, engine = ''): TableReference[] {
  const masked = maskSql(sql, { engine });
  const reference =
    /\b(?:FROM|JOIN|UPDATE|INTO)\b\s+(?:(?:"([^"]+)"|`([^`]+)`|([A-Za-z_][\w$]*))\s*\.\s*)?(?:"([^"]+)"|`([^`]+)`|([A-Za-z_][\w$]*))(?:\s+(?:AS\s+)?(?:"([^"]+)"|`([^`]+)`|([A-Za-z_][\w$]*)))?/gi;
  const found: TableReference[] = [];
  const seen = new Set<string>();
  for (const match of masked.matchAll(reference)) {
    const schema = quotedValue(match[1], match[2]) ?? match[3];
    const table = quotedValue(match[4], match[5]) ?? match[6];
    if (!table) continue;
    const rawAlias = quotedValue(match[7], match[8]) ?? match[9];
    const alias = rawAlias && !STOP_ALIASES.has(rawAlias.toUpperCase()) ? rawAlias : undefined;
    const key = `${schema?.toLowerCase() ?? ''}.${table.toLowerCase()}.${alias?.toLowerCase() ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      ...(schema ? { schema } : {}),
      table,
      ...(alias ? { alias } : {})
    });
  }
  return found;
}

function findTable(catalog: SqlCatalog, name: string, schema?: string): CatalogTable | undefined {
  const tableName = name.toLowerCase();
  const schemaName = schema?.toLowerCase();
  return catalog.tables.find(
    (table) =>
      table.name.toLowerCase() === tableName &&
      (schemaName === undefined || table.schema.toLowerCase() === schemaName)
  );
}

function findSchema(catalog: SqlCatalog, name: string): string | undefined {
  const lower = name.toLowerCase();
  return catalog.schemas.find((schema) => schema.toLowerCase() === lower);
}

function readPrefix(before: string): { raw: string; from: number } {
  const match = /(?:"[^"]*|`[^`]*`|[A-Za-z_][\w$]*)?$/.exec(before);
  const raw = match?.[0] ?? '';
  let from = before.length - raw.length;
  let value = raw;
  if (value.startsWith('"') || value.startsWith('`')) {
    value = value.slice(1);
    from += 1;
  }
  return { raw: value, from };
}

function readChain(before: string, from: number): string[] | null {
  let rest = before.slice(0, from).trimEnd();
  if (!rest.endsWith('.')) return null;
  const chain: string[] = [];
  while (rest.endsWith('.')) {
    rest = rest.slice(0, -1).trimEnd();
    const part = /(?:"([^"]*)"|`([^`]*)`|([A-Za-z_][\w$]*))$/.exec(rest);
    if (!part) break;
    const value = quotedValue(part[1], part[2]) ?? part[3] ?? '';
    chain.push(value);
    rest = rest.slice(0, rest.length - part[0].length).trimEnd();
  }
  return chain.reverse();
}

function columnChoices(table: CatalogTable, boost: number): CompletionChoice[] {
  return table.columns.map((column) => ({
    label: column.name,
    detail: `${table.schema}.${table.name} · ${column.typeName}`,
    type: 'property',
    boost
  }));
}

function tableChoices(
  catalog: SqlCatalog,
  options: { schema?: string; boost: number; labels?: { table?: string; view?: string } }
): CompletionChoice[] {
  return catalog.tables
    .filter((table) => options.schema === undefined || table.schema === options.schema)
    .map((table) => ({
      label: table.name,
      detail:
        table.schema === 'public' || table.schema === 'main'
          ? (table.kind === 'view' ? options.labels?.view ?? 'view' : options.labels?.table ?? 'table')
          : `${table.schema} · ${table.kind === 'view' ? options.labels?.view ?? 'view' : options.labels?.table ?? 'table'}`,
      apply:
        table.schema === 'public' || table.schema === 'main'
          ? table.name
          : `${table.schema}.${table.name}`,
      type: 'class',
      boost: options.boost
    }));
}

function schemaChoices(catalog: SqlCatalog, boost: number): CompletionChoice[] {
  return catalog.schemas.map((schema) => ({
    label: schema,
    type: 'namespace',
    boost
  }));
}

export function planCompletion(
  doc: string,
  pos: number,
  catalog: SqlCatalog,
  labels: { function?: string; keyword?: string; table?: string; view?: string } = {}
): CompletionPlan | null {
  const before = doc.slice(0, pos);
  const { raw: prefix, from } = readPrefix(before);
  const chain = readChain(before, from);

  if (chain && chain.length) {
    if (chain.length === 1) {
      const name = chain[0];
      const lower = name.toLowerCase();
      const statement = resolveStatement(doc, pos, pos, { engine: catalog.engine });
      const statementText = statement ? doc.slice(statement.from, statement.to) : doc;
      const refs = extractTableReferences(statementText, catalog.engine);
      const ref =
        refs.find((item) => item.alias?.toLowerCase() === lower) ??
        refs.find((item) => item.table.toLowerCase() === lower);
      const table =
        (ref ? findTable(catalog, ref.table, ref.schema) : undefined) ??
        findTable(catalog, name) ??
        catalog.tables.find((item) => item.name.toLowerCase() === lower);
      if (table) {
        return { from, options: columnChoices(table, 99) };
      }
      const schema = findSchema(catalog, name);
      if (schema) {
        return {
          from,
          options: tableChoices(catalog, {
            schema,
            boost: 99,
            labels: { table: labels.table, view: labels.view }
          })
        };
      }
      return null;
    }
    const schema = chain[chain.length - 2];
    const tableName = chain[chain.length - 1];
    const table = findTable(catalog, tableName, schema) ?? findTable(catalog, tableName);
    if (table) return { from, options: columnChoices(table, 99) };
    return null;
  }

  const statement = resolveStatement(doc, pos, pos, { engine: catalog.engine });
  const statementText = statement ? doc.slice(statement.from, statement.to) : doc;
  const refs = extractTableReferences(statementText, catalog.engine);
  const prior = before.slice(0, from).trimEnd();
  const afterTableKeyword = /\b(?:FROM|JOIN|UPDATE|INTO)\s*$/i.test(prior);

  if (afterTableKeyword) {
    return {
      from,
      options: [
        ...tableChoices(catalog, {
          boost: 99,
          labels: { table: labels.table, view: labels.view }
        }),
        ...schemaChoices(catalog, 90)
      ]
    };
  }

  const options: CompletionChoice[] = [];
  const seen = new Set<string>();
  const add = (choice: CompletionChoice) => {
    const key = `${choice.type ?? ''}\u0000${choice.label}\u0000${choice.detail ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    options.push(choice);
  };

  for (const ref of refs) {
    const table =
      findTable(catalog, ref.table, ref.schema) ?? findTable(catalog, ref.table);
    if (!table) continue;
    for (const choice of columnChoices(table, 96)) add(choice);
  }
  for (const table of catalog.tables) {
    for (const choice of columnChoices(table, 46)) add(choice);
  }
  for (const choice of tableChoices(catalog, {
    boost: 72,
    labels: { table: labels.table, view: labels.view }
  })) {
    add(choice);
  }
  for (const choice of schemaChoices(catalog, 68)) add(choice);
  for (const name of catalog.functions) {
    add({
      label: name,
      detail: labels.function,
      type: 'function',
      boost: 58
    });
  }
  for (const name of catalog.keywords) {
    add({
      label: name,
      detail: labels.keyword,
      type: 'keyword',
      boost: 44
    });
  }
  return { from, options };
}

export function sqlCompletionSource(
  getCatalog: () => SqlCatalog,
  labels: { function?: string; keyword?: string; table?: string; view?: string } = {}
): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const node = syntaxTree(context.state).resolveInner(context.pos, -1);
    if (node.name === 'String' || node.name === 'LineComment' || node.name === 'BlockComment') {
      return null;
    }
    const catalog = getCatalog();
    if (!catalog.tables.length && !catalog.keywords.length) return null;
    const doc = context.state.doc.toString();
    const plan = planCompletion(doc, context.pos, catalog, labels);
    if (!plan || !plan.options.length) return null;
    const afterDot = context.pos > 0 && doc[context.pos - 1] === '.';
    if (!context.explicit && plan.from === context.pos && !afterDot) return null;
    const choices: Completion[] = plan.options.map((choice) => ({
      label: choice.label,
      ...(choice.detail ? { detail: choice.detail } : {}),
      ...(choice.apply ? { apply: choice.apply } : {}),
      ...(choice.type ? { type: choice.type } : {}),
      ...(choice.boost !== undefined ? { boost: choice.boost } : {})
    }));
    return {
      from: plan.from,
      options: choices,
      validFor: /^[\w$]*$/
    };
  };
}
