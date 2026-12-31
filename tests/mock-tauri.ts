import type { ImportRowError } from '../src/lib/types/database';

export interface MockOptions {
  delays?: Record<string, number>;
  openPath?: string | null;
  savePath?: string | null;
  totalRows?: number;
  importFiles?: Record<string, string>;
  importOutcome?: { inserted: number; errors: ImportRowError[] } | null;
  readOnly?: boolean;
  editFailure?: string | null;
  mongo?: boolean;
}

/**
 * Se ejecuta dentro de la página antes de cargar la app. Simula los comandos
 * Tauri usados por la interfaz para poder probar sin binario nativo.
 */
export function mockTauri(options: MockOptions = {}) {
  const delays = options.delays ?? {};
  const profiles: Record<string, any>[] = [
    {
      id: 'pg',
      name: 'Tienda',
      engine: 'postgresql',
      host: 'localhost',
      port: 5432,
      database: 'shop',
      user: 'postgres',
      sslMode: 'prefer',
      ssh: null,
      readOnly: !!options.readOnly
    },
    {
      id: 'redis',
      name: 'Caché',
      engine: 'redis',
      host: 'localhost',
      port: 6379,
      database: '0',
      user: '',
      sslMode: 'disable',
      ssh: null,
      readOnly: false
    }
  ];
  if (options.mongo) {
    profiles.push({
      id: 'mongo',
      name: 'Documentos',
      engine: 'mongodb',
      host: 'localhost',
      port: 27017,
      database: 'shop',
      user: '',
      sslMode: 'disable',
      ssh: null,
      readOnly: false
    });
  }

  const pgObjects = [
    { schema: 'public', name: 'orders', kind: 'table' },
    { schema: 'public', name: 'customers', kind: 'table' },
    { schema: 'public', name: 'order_summary', kind: 'view' },
    { schema: 'analytics', name: 'daily_revenue', kind: 'table' }
  ];
  const redisObjects = [
    { schema: 'db0', name: 'session:42', kind: 'key' },
    { schema: 'db0', name: 'queue', kind: 'key' },
    { schema: 'db0', name: 'more-keys', kind: 'notice' }
  ];
  const mongoObjects = [{ schema: 'shop', name: 'pedidos', kind: 'collection' }];

  const orderColumns = [
    { name: 'id', typeName: 'bigint', kind: 'number', nullable: false, primaryKey: true, identity: true },
    { name: 'cliente', typeName: 'text', kind: 'text', nullable: false, primaryKey: false, identity: false },
    { name: 'estado', typeName: 'text', kind: 'text', nullable: true, primaryKey: false, identity: false },
    { name: 'total', typeName: 'numeric', kind: 'number', nullable: true, primaryKey: false, identity: false },
    { name: 'notas', typeName: 'text', kind: 'text', nullable: true, primaryKey: false, identity: false }
  ];
  const orderResultColumns = orderColumns.map(({ name, typeName, kind }) => ({ name, typeName, kind }));
  const orderEdit = {
    schema: 'public',
    table: 'orders',
    kind: 'table',
    primaryKey: ['id'],
    columns: orderColumns
  };
  const customerColumns = [
    { name: 'id', typeName: 'bigint', kind: 'number', nullable: false, primaryKey: true, identity: true },
    { name: 'nombre', typeName: 'text', kind: 'text', nullable: false, primaryKey: false, identity: false },
    { name: 'email', typeName: 'text', kind: 'text', nullable: true, primaryKey: false, identity: false },
    {
      name: 'activo',
      typeName: 'boolean',
      kind: 'bool',
      nullable: true,
      defaultValue: 'true',
      primaryKey: false,
      identity: false
    }
  ];
  const customerEdit = {
    schema: 'public',
    table: 'customers',
    kind: 'table',
    primaryKey: ['id'],
    columns: customerColumns
  };
  const customerRows = [
    [
      { kind: 'number', value: '1' },
      { kind: 'text', value: 'Ana' },
      { kind: 'text', value: 'ana@example.com' },
      { kind: 'bool', value: true }
    ],
    [
      { kind: 'number', value: '2' },
      { kind: 'text', value: 'Luis' },
      { kind: 'null' },
      { kind: 'bool', value: false }
    ]
  ];
  const viewColumns = orderColumns.slice(0, 4);
  const viewEdit = {
    schema: 'public',
    table: 'order_summary',
    kind: 'view',
    primaryKey: [],
    columns: viewColumns
  };
  const noPkColumns = [
    { name: 'dia', typeName: 'date', kind: 'date', nullable: false, primaryKey: false, identity: false },
    { name: 'ingresos', typeName: 'numeric', kind: 'number', nullable: true, primaryKey: false, identity: false }
  ];
  const noPkEdit = {
    schema: 'analytics',
    table: 'daily_revenue',
    kind: 'table',
    primaryKey: [],
    columns: noPkColumns
  };

  let currentProfiles = [...profiles];
  let ordersRows: any[][] | null = null;
  let nextOrderId = 0;
  let mongoDocs: Record<string, any>[] = [
    { _id: 'p1', cliente: 'Ana', total: 12.5, estado: 'pendiente' },
    { _id: 'p2', cliente: 'Luis', total: 20, estado: null }
  ];
  let mongoSeq = 2;
  const redisStrings: Record<string, string> = { greeting: 'hola mundo', 'session:42': 'abc' };
  const redisHashes: Record<string, Record<string, string>> = {
    'profile:1': { nombre: 'Ana', ciudad: 'Lima' }
  };

  function ensureOrders() {
    if (!ordersRows) {
      const total = options.totalRows ?? 150;
      ordersRows = Array.from({ length: total }, (_, i) => {
        const id = i + 1;
        return [
          { kind: 'number', value: String(id) },
          { kind: 'text', value: ['Ana', 'Luis', 'Marta'][i % 3] },
          i % 4 === 0
            ? { kind: 'null' }
            : { kind: 'text', value: ['pending', 'paid', 'shipped'][i % 3] },
          { kind: 'number', value: String((i + 1) * 12.5) },
          {
            kind: 'text',
            value: `Nota larga ${id} para probar el truncado y el desplazamiento horizontal`
          }
        ];
      });
      nextOrderId = total + 1;
    }
    return ordersRows;
  }

  function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
  }

  function recordEdit(command: string, args: Record<string, any>) {
    const calls = ((globalThis as any).__editCalls ??= []) as Record<string, any>[];
    calls.push({ command, ...clone(args) });
  }

  function failEdit() {
    if (!options.editFailure) return;
    throw {
      code: 'invalid',
      message: options.editFailure,
      action: '',
      detail: ''
    };
  }

  function ensureWritable(id: unknown) {
    const profile = currentProfiles.find((item) => item.id === String(id));
    if (profile?.readOnly) {
      throw {
        code: 'readonly',
        message: 'El perfil está configurado como solo lectura.',
        action: 'Desactiva el modo solo lectura en la conexión para editar datos.',
        detail: ''
      };
    }
  }

  function cellText(cell: any): string {
    if (!cell || cell.kind === 'null') {
      throw {
        code: 'invalid',
        message: 'Redis no admite NULL como valor.',
        action: '',
        detail: ''
      };
    }
    if (cell.kind === 'binary') {
      try {
        const binary = atob(cell.base64 ?? '');
        return `0x${[...binary]
          .map((char) => char.charCodeAt(0).toString(16).padStart(2, '0'))
          .join('')}`;
      } catch {
        return '0x';
      }
    }
    if (cell.kind === 'bool') return cell.value ? '1' : '0';
    return String(cell.value ?? '');
  }

  function sameCell(a: any, b: any) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  const keyIndex = (column: string) =>
    orderColumns.findIndex((item) => item.name === column);

  const wait = (name: string) =>
    delays[name] ? new Promise<void>((resolve) => setTimeout(resolve, delays[name])) : Promise.resolve();

  async function invoke(command: string, args: Record<string, any> = {}) {
    await wait(command);
    switch (command) {
      case 'app_info':
        return {
          version: '0.1.0',
          os: 'macOS',
          license: 'MIT',
          repository: 'https://github.com/programmerbaez/NautilusDB',
          configPath: '/tmp/nautilusdb-config'
        };
      case 'list_profiles':
        return currentProfiles;
      case 'connect':
        return args.id === 'ios'
          ? []
          : args.id === 'redis'
            ? redisObjects
            : args.id === 'mongo'
              ? mongoObjects
              : pgObjects;
      case 'disconnect':
        return null;
      case 'default_query': {
        if (args.id === 'mongo') {
          return `{\n  "database": "shop",\n  "collection": "${args.name}"\n}`;
        }
        const prefix = ['public', 'main'].includes(args.schema) ? '' : `${args.schema}.`;
        return `SELECT * FROM ${prefix}${args.name};`;
      }
      case 'execute_query': {
        const query = String(args.query ?? '');
        const calls = ((globalThis as any).__queryCalls ??= []) as {
          query: string;
          page: number;
          pageSize: number;
          timeoutSecs: number;
        }[];
        const timeoutSecs = Number(args.timeoutSecs ?? 60);
        calls.push({
          query,
          page: Number(args.page ?? 0),
          pageSize: Number(args.pageSize ?? 500),
          timeoutSecs
        });
        if (/timeout/i.test(query)) {
          throw {
            code: 'timeout',
            message: `La consulta superó los ${timeoutSecs} segundos.`,
            action: '',
            detail: ''
          };
        }
        if (query.includes('fail')) {
          throw {
            code: 'auth',
            message: 'Fallo de autenticación',
            action: 'Revisa el usuario y la contraseña del perfil.',
            detail: 'Contraseña incorrecta'
          };
        }
        if (/^\s*\{/.test(query) && /"collection"\s*:/.test(query)) {
          return {
            type: 'documents',
            documents: clone(mongoDocs),
            hasMore: false,
            edit: { engine: 'mongo', database: 'shop', collection: 'pedidos' }
          };
        }
        if (/^\s*get\s+greeting\b/i.test(query)) {
          const exists = Object.prototype.hasOwnProperty.call(redisStrings, 'greeting');
          return {
            type: 'documents',
            documents: exists ? [redisStrings.greeting] : [],
            hasMore: false,
            edit: { engine: 'redis', key: 'greeting', kind: exists ? 'string' : 'none' }
          };
        }
        const hgetall = /^\s*hgetall\s+(.+?)\s*;?\s*$/i.exec(query);
        if (hgetall) {
          const key = hgetall[1].replace(/^["']|["']$/g, '');
          const exists = Object.prototype.hasOwnProperty.call(redisHashes, key);
          const hash = redisHashes[key] ?? {};
          const documents = Object.entries(hash).flatMap(([field, value]) => [field, value]);
          return {
            type: 'documents',
            documents,
            hasMore: false,
            edit: { engine: 'redis', key, kind: exists ? 'hash' : 'none' }
          };
        }
        if (/^\s*lrange\b/i.test(query)) {
          const key = String(query.trim().split(/\s+/)[1] ?? 'queue').replace(/^["']|["']$/g, '');
          return {
            type: 'documents',
            documents: ['uno', 'dos'],
            hasMore: false,
            edit: { engine: 'redis', key, kind: 'list' }
          };
        }
        if (/^\s*get\b/i.test(query)) {
          return {
            type: 'documents',
            documents: [
              {
                key: 'session:42',
                value: 'abc',
                nested: { activo: true, intentos: 2, etiquetas: ['web', 'movil'] }
              }
            ],
            hasMore: false,
            edit: { engine: 'redis', key: 'session:42', kind: 'string' }
          };
        }
        if (/typed/i.test(query)) {
          return {
            type: 'table',
            columns: [
              { name: 'id', typeName: 'bigint', kind: 'number' },
              { name: 'cliente', typeName: 'text', kind: 'text' },
              { name: 'nota', typeName: 'text', kind: 'text' },
              { name: 'activo', typeName: 'boolean', kind: 'bool' },
              { name: 'creado', typeName: 'timestamptz', kind: 'date' },
              { name: 'meta', typeName: 'jsonb', kind: 'json' },
              { name: 'payload', typeName: 'bytea', kind: 'binary' },
              { name: 'grande', typeName: 'numeric', kind: 'number' }
            ],
            rows: [
              [
                { kind: 'number', value: '1' },
                { kind: 'text', value: 'Ana' },
                { kind: 'null' },
                { kind: 'bool', value: true },
                { kind: 'date', value: '2026-12-30T12:34:56+00:00' },
                {
                  kind: 'json',
                  value:
                    '{"n":9007199254740993,"activo":true,"extra":{"a":1,"b":[2,3]},"bin":{"$binary":{"base64":"/wD+","length":3}}}'
                },
                { kind: 'binary', base64: '/wD+', length: 3 },
                { kind: 'number', value: '90071992547409931234567890.123456789' }
              ],
              [
                { kind: 'number', value: '2' },
                { kind: 'text', value: 'Luis' },
                { kind: 'text', value: 'Nota con texto' },
                { kind: 'bool', value: false },
                { kind: 'date', value: '2026-12-30T00:00:00+00:00' },
                { kind: 'json', value: '{"vacia":true,"lista":[1,2]}' },
                { kind: 'binary', base64: '', length: 0 },
                { kind: 'number', value: '9223372036854775807' }
              ]
            ],
            affected: 0,
            hasMore: false
          };
        }
        if (/^\s*select\s+(?!\*)[\s\S]*\bfrom\s+(?:public\.)?orders\b/i.test(query)) {
          const rows = ensureOrders().slice(0, 2).map((row) => [row[0], row[1]]);
          return {
            type: 'table',
            columns: [
              { name: 'id', typeName: 'bigint', kind: 'number' },
              { name: 'cliente', typeName: 'text', kind: 'text' }
            ],
            rows,
            affected: 0,
            hasMore: false,
            edit: null
          };
        }
        if (/^\s*(insert|update|delete|drop|truncate)\b/i.test(query)) {
          return { type: 'table', columns: [], rows: [], affected: 3, hasMore: false };
        }
        if (/\bcustomers\b/i.test(query)) {
          return {
            type: 'table',
            columns: customerColumns.map(({ name, typeName, kind }) => ({ name, typeName, kind })),
            rows: clone(customerRows),
            affected: 0,
            hasMore: false,
            edit: customerEdit
          };
        }
        if (/order_summary/i.test(query)) {
          return {
            type: 'table',
            columns: viewColumns.map(({ name, typeName, kind }) => ({ name, typeName, kind })),
            rows: ensureOrders().slice(0, 2).map((row) => row.slice(0, 4)),
            affected: 0,
            hasMore: false,
            edit: viewEdit
          };
        }
        if (/daily_revenue/i.test(query)) {
          return {
            type: 'table',
            columns: noPkColumns.map(({ name, typeName, kind }) => ({ name, typeName, kind })),
            rows: [
              [
                { kind: 'date', value: '2026-12-30T00:00:00+00:00' },
                { kind: 'number', value: '120.5' }
              ],
              [
                { kind: 'date', value: '2026-12-31T00:00:00+00:00' },
                { kind: 'number', value: '80' }
              ]
            ],
            affected: 0,
            hasMore: false,
            edit: noPkEdit
          };
        }
        const page = Number(args.page ?? 0);
        const pageSize = Number(args.pageSize ?? 500);
        const all = ensureOrders();
        const offset = page * pageSize;
        const rows = clone(all.slice(offset, offset + pageSize));
        return {
          type: 'table',
          columns: orderResultColumns,
          rows,
          affected: 0,
          hasMore: offset + rows.length < all.length,
          edit: orderEdit
        };
      }
      case 'update_row': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const rows = ensureOrders();
        const keys = (args.keys ?? []) as { column: string; cell: any }[];
        const changes = (args.changes ?? []) as { column: string; cell: any }[];
        const index = rows.findIndex((row) =>
          keys.every((key) => {
            const col = keyIndex(key.column);
            return col >= 0 && sameCell(row[col], key.cell);
          })
        );
        if (index < 0) return { affected: 0 };
        const next = rows.map((row) => [...row]);
        for (const change of changes) {
          const col = keyIndex(change.column);
          if (col >= 0) next[index][col] = clone(change.cell);
        }
        ordersRows = next;
        return { affected: 1 };
      }
      case 'insert_row': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const rows = ensureOrders();
        const values = (args.values ?? []) as { column: string; cell: any }[];
        const row = orderColumns.map(() => ({ kind: 'null' }));
        let hasId = false;
        for (const value of values) {
          const col = keyIndex(value.column);
          if (col < 0) continue;
          row[col] = clone(value.cell);
          if (value.column === 'id' && value.cell?.kind !== 'null') hasId = true;
        }
        if (!hasId) row[0] = { kind: 'number', value: String(nextOrderId++) };
        ordersRows = [...rows, row];
        return { affected: 1 };
      }
      case 'delete_row': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const rows = ensureOrders();
        const keys = (args.keys ?? []) as { column: string; cell: any }[];
        const kept = rows.filter(
          (row) =>
            !keys.every((key) => {
              const col = keyIndex(key.column);
              return col >= 0 && sameCell(row[col], key.cell);
            })
        );
        const affected = rows.length - kept.length;
        ordersRows = kept;
        return { affected };
      }
      case 'insert_document': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const document = JSON.parse(String(args.document ?? '{}'));
        if (!document._id) document._id = `m${++mongoSeq}`;
        mongoDocs = [...mongoDocs, document];
        return { affected: 1 };
      }
      case 'update_document': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const document = JSON.parse(String(args.document ?? '{}'));
        delete document._id;
        const index = mongoDocs.findIndex(
          (doc) => JSON.stringify(doc._id) === String(args.documentId)
        );
        if (index < 0) return { affected: 0 };
        mongoDocs = mongoDocs.map((doc, i) =>
          i === index ? { ...doc, ...document, _id: doc._id } : doc
        );
        return { affected: 1 };
      }
      case 'delete_document': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const kept = mongoDocs.filter(
          (doc) => JSON.stringify(doc._id) !== String(args.documentId)
        );
        const affected = mongoDocs.length - kept.length;
        mongoDocs = kept;
        return { affected };
      }
      case 'redis_edit': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const key = String(args.key ?? '');
        const action = String(args.action ?? '');
        const field = args.field ? String(args.field) : '';
        const value = args.value;
        if (!key) {
          throw { code: 'invalid', message: 'Indica la clave a editar.', action: '', detail: '' };
        }
        if (action === 'set') {
          redisStrings[key] = cellText(value);
          return { affected: 1 };
        }
        if (action === 'hset') {
          if (!field) {
            throw {
              code: 'invalid',
              message: 'Indica el campo del hash.',
              action: '',
              detail: ''
            };
          }
          redisHashes[key] = { ...(redisHashes[key] ?? {}), [field]: cellText(value) };
          return { affected: 1 };
        }
        if (action === 'hdel') {
          if (!field || !redisHashes[key] || !(field in redisHashes[key])) {
            return { affected: 0 };
          }
          const next = { ...redisHashes[key] };
          delete next[field];
          redisHashes[key] = next;
          return { affected: 1 };
        }
        if (action === 'del') {
          let existed = false;
          if (Object.prototype.hasOwnProperty.call(redisStrings, key)) {
            delete redisStrings[key];
            existed = true;
          }
          if (Object.prototype.hasOwnProperty.call(redisHashes, key)) {
            delete redisHashes[key];
            existed = true;
          }
          return { affected: existed ? 1 : 0 };
        }
        throw new Error(`Acción Redis no simulada: ${action}`);
      }
      case 'save_profile': {
        const profile = { ...args.profile, id: args.profile.id || `new-${currentProfiles.length + 1}` };
        const index = currentProfiles.findIndex((p) => p.id === profile.id);
        currentProfiles =
          index >= 0
            ? currentProfiles.map((p, i) => (i === index ? { ...p, ...profile } : p))
            : [...currentProfiles, profile];
        return profile;
      }
      case 'delete_profile':
        currentProfiles = currentProfiles.filter((p) => p.id !== args.id);
        return null;
      case 'test_connection':
        if (args.profile?.name === 'Falla') {
          throw {
            code: 'network',
            message: 'No se pudo conectar',
            action: 'Comprueba que el servidor esté accesible.',
            detail: 'Conexión rechazada'
          };
        }
        return null;
      case 'import_sql':
        return 7;
      case 'read_import_file': {
        const path = String(args.path);
        if (options.importFiles && path in options.importFiles) return options.importFiles[path];
        throw {
          code: 'storage',
          message: 'No se pudo leer el archivo de importación',
          action: 'Comprueba que el archivo existe y es accesible.',
          detail: path
        };
      }
      case 'describe_table': {
        if (args.table === 'customers') {
          return customerColumns.map((column) => ({ ...column }));
        }
        return orderColumns.map((column) => ({ ...column }));
      }
      case 'export_table': {
        const calls = ((globalThis as any).__exportCalls ??= []) as {
          id: string;
          schema: string;
          table: string;
          format: string;
        }[];
        calls.push({
          id: String(args.id),
          schema: String(args.schema),
          table: String(args.table),
          format: String(args.format)
        });
        const table = String(args.table);
        const schema = String(args.schema);
        const rowCount = 2;
        let contents: string;
        if (args.format === 'csv') {
          contents = 'id,cliente,estado,total\n1,Ana,paid,12.5\n2,Luis,,25\n';
        } else if (args.format === 'json') {
          contents =
            '[{"id":1,"cliente":"Ana","estado":"paid","total":12.5},{"id":2,"cliente":"Luis","estado":null,"total":25}]\n';
        } else if (args.format === 'sql') {
          contents =
            `INSERT INTO "${schema}"."${table}" ("id", "cliente", "estado", "total") VALUES (1, 'Ana', 'paid', 12.5);\n` +
            `INSERT INTO "${schema}"."${table}" ("id", "cliente", "estado", "total") VALUES (2, 'Luis', NULL, 25);\n`;
        } else if (args.format === 'sql-dump') {
          contents =
            `-- NautilusDB: volcado de ${table}\nBEGIN;\n` +
            `CREATE TABLE "${table}" ("id" bigint PRIMARY KEY, "cliente" text, "estado" text, "total" numeric);\n` +
            `INSERT INTO "${schema}"."${table}" ("id", "cliente", "estado", "total") VALUES (1, 'Ana', 'paid', 12.5);\n` +
            `INSERT INTO "${schema}"."${table}" ("id", "cliente", "estado", "total") VALUES (2, 'Luis', NULL, 25);\nCOMMIT;\n`;
        } else {
          throw new Error(`Formato de exportación no simulado: ${args.format}`);
        }
        return { format: String(args.format), contents, rowCount };
      }
      case 'import_rows': {
        const calls = ((globalThis as any).__importCalls ??= []) as {
          id: string;
          schema: string;
          table: string;
          columns: string[];
          rows: unknown[];
        }[];
        calls.push({
          id: String(args.id),
          schema: String(args.schema),
          table: String(args.table),
          columns: args.columns,
          rows: args.rows
        });
        if (options.importOutcome) return options.importOutcome;
        return { inserted: (args.rows ?? []).length, errors: [] };
      }
      case 'export_diagnostics':
        return args.path ?? options.savePath ?? '/tmp/nautilus-diagnostico.json';
      case 'save_export_file': {
        const files = ((globalThis as any).__exportedFiles ??= []) as {
          path: string;
          contents: string;
        }[];
        files.push({ path: String(args.path), contents: String(args.contents) });
        return String(args.path);
      }
      case 'check_update':
      case 'install_update':
        return null;
      case 'plugin:dialog|open':
        return options.openPath ?? null;
      case 'plugin:dialog|save': {
        const title = String(args.options?.title ?? '');
        const defaultPath = String(args.options?.defaultPath ?? '');
        const name = defaultPath.split(/[\\/]/).pop();
        const fallback = name
          ? `/tmp/${name}`
          : /result|resultado/i.test(title)
            ? '/tmp/nautilus-resultados.json'
            : /historial|history/i.test(title)
              ? '/tmp/nautilus-historial.json'
              : /ajuste|setting/i.test(title)
                ? '/tmp/nautilus-ajustes.json'
                : '/tmp/nautilus-diagnostico.json';
        return options.savePath ?? fallback;
      }
      default:
        throw new Error(`Comando no simulado: ${command}`);
    }
  }

  const globals = globalThis as typeof globalThis & {
    isTauri?: boolean;
    __TAURI_INTERNALS__?: { invoke: typeof invoke };
  };
  globals.isTauri = true;
  globals.__TAURI_INTERNALS__ = { invoke };
}
