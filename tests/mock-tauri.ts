import type { ImportRowError } from '../src/lib/types/database';

export interface MockOptions {
  delays?: Record<string, number>;
  openPath?: string | null;
  openPaths?: Record<string, string>;
  savePath?: string | null;
  totalRows?: number;
  importFiles?: Record<string, string>;
  importOutcome?: { inserted: number; errors: ImportRowError[] } | null;
  readOnly?: boolean;
  editFailure?: string | null;
  mongo?: boolean;
  mysql?: boolean;
  sqlite?: boolean;
}

/**
 * Se ejecuta dentro de la página antes de cargar la app. Simula los comandos
 * Tauri usados por la interfaz para poder probar sin binario nativo.
 */
export function mockTauri(options: MockOptions = {}) {
  function isSqlTrivia(rest: string): boolean {
    let text = rest;
    for (;;) {
      text = text.trimStart();
      if (!text) return true;
      if (text.startsWith(';')) {
        text = text.slice(1);
        continue;
      }
      if (text.startsWith('--')) {
        const newline = text.indexOf('\n');
        text = newline < 0 ? '' : text.slice(newline + 1);
        continue;
      }
      if (text.startsWith('#')) {
        const newline = text.indexOf('\n');
        text = newline < 0 ? '' : text.slice(newline + 1);
        continue;
      }
      if (text.startsWith('/*')) {
        let depth = 1;
        let i = 2;
        while (i < text.length && depth > 0) {
          if (text[i] === '/' && text[i + 1] === '*') {
            depth += 1;
            i += 2;
          } else if (text[i] === '*' && text[i + 1] === '/') {
            depth -= 1;
            i += 2;
          } else {
            i += 1;
          }
        }
        if (depth > 0) return true;
        text = text.slice(i);
        continue;
      }
      return false;
    }
  }

  function splitSqlStatements(query: string): string[] {
    const statements: string[] = [];
    let start = 0;
    let i = 0;
    let depth = 0;
    while (i < query.length) {
      const ch = query[i];
      if (ch === "'" || ch === '"' || ch === '`') {
        const backslash = ch !== '`';
        i += 1;
        while (i < query.length) {
          if (backslash && query[i] === '\\') {
            i += 2;
            continue;
          }
          if (query[i] === ch) {
            if (query[i + 1] === ch) {
              i += 2;
              continue;
            }
            i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }
      if (ch === '[') {
        i += 1;
        while (i < query.length && query[i] !== ']') i += 1;
        if (i < query.length) i += 1;
        continue;
      }
      if (ch === '$' && (i === 0 || !/[A-Za-z0-9_$]/.test(query[i - 1]))) {
        const tag = query.slice(i).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);
        if (tag) {
          const delimiter = tag[0];
          const end = query.indexOf(delimiter, i + delimiter.length);
          i = end < 0 ? query.length : end + delimiter.length;
          continue;
        }
      }
      if (ch === '-' && query[i + 1] === '-') {
        i += 2;
        while (i < query.length && query[i] !== '\n') i += 1;
        continue;
      }
      if (ch === '#') {
        i += 1;
        while (i < query.length && query[i] !== '\n') i += 1;
        continue;
      }
      if (ch === '/' && query[i + 1] === '*') {
        let level = 1;
        i += 2;
        while (i < query.length && level > 0) {
          if (query[i] === '/' && query[i + 1] === '*') {
            level += 1;
            i += 2;
          } else if (query[i] === '*' && query[i + 1] === '/') {
            level -= 1;
            i += 2;
          } else {
            i += 1;
          }
        }
        continue;
      }
      if (ch === '(') {
        depth += 1;
        i += 1;
        continue;
      }
      if (ch === ')') {
        depth = Math.max(0, depth - 1);
        i += 1;
        continue;
      }
      if (ch === ';' && depth === 0) {
        const part = query.slice(start, i).trim();
        if (part && !isSqlTrivia(part)) statements.push(part);
        start = i + 1;
      }
      i += 1;
    }
    const tail = query.slice(start).trim();
    if (tail && !isSqlTrivia(tail)) statements.push(tail);
    return statements;
  }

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
      tlsCaPath: '',
      tlsClientCertPath: '',
      tlsClientKeyPath: '',
      tlsVerifyHostname: true,
      ssh: null,
      readOnly: !!options.readOnly,
      group: '',
      color: '',
      order: 0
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
      tlsCaPath: '',
      tlsClientCertPath: '',
      tlsClientKeyPath: '',
      tlsVerifyHostname: true,
      ssh: null,
      readOnly: false,
      group: '',
      color: '',
      order: 1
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
      tlsCaPath: '',
      tlsClientCertPath: '',
      tlsClientKeyPath: '',
      tlsVerifyHostname: true,
      ssh: null,
      readOnly: false,
      group: '',
      color: '',
      order: profiles.length
    });
  }
  if (options.mysql) {
    profiles.push({
      id: 'mysql',
      name: 'Facturación',
      engine: 'mariadb',
      host: 'localhost',
      port: 3306,
      database: 'billing',
      user: 'root',
      sslMode: 'disable',
      tlsCaPath: '',
      tlsClientCertPath: '',
      tlsClientKeyPath: '',
      tlsVerifyHostname: true,
      ssh: null,
      readOnly: false,
      group: '',
      color: '',
      order: profiles.length
    });
  }
  if (options.sqlite) {
    profiles.push({
      id: 'sqlite',
      name: 'Notas',
      engine: 'sqlite',
      host: '',
      port: 0,
      database: '/tmp/notas.sqlite',
      user: '',
      sslMode: 'disable',
      tlsCaPath: '',
      tlsClientCertPath: '',
      tlsClientKeyPath: '',
      tlsVerifyHostname: true,
      ssh: null,
      readOnly: false,
      group: '',
      color: '',
      order: profiles.length
    });
  }

  const pgObjects = [
    { schema: 'public', name: 'orders', kind: 'table' },
    { schema: 'public', name: 'customers', kind: 'table' },
    { schema: 'public', name: 'order_summary', kind: 'view' },
    { schema: 'analytics', name: 'daily_revenue', kind: 'table' }
  ];
  const mongoObjects = [{ schema: 'shop', name: 'pedidos', kind: 'collection' }];
  const pgDatabases = ['shop', 'warehouse'];
  const pgObjectsByDatabase: Record<string, Record<string, any>[]> = {
    shop: pgObjects,
    warehouse: [
      { schema: 'public', name: 'shipments', kind: 'table' },
      { schema: 'reporting', name: 'monthly_sales', kind: 'table' },
      { schema: 'reporting', name: 'sales_summary', kind: 'view' }
    ]
  };
  const sqliteObjects = [
    { schema: 'main', name: 'notes', kind: 'table' },
    { schema: 'main', name: 'notes_summary', kind: 'view' }
  ];
  const mysqlDatabases = ['billing', 'archive'];
  const mysqlObjectsByDatabase: Record<string, Record<string, any>[]> = {
    billing: [
      { schema: 'billing', name: 'invoices', kind: 'table' },
      { schema: 'billing', name: 'pending_balance', kind: 'view' }
    ],
    archive: [{ schema: 'archive', name: 'old_invoices', kind: 'table' }]
  };
  let activePgDatabase = 'shop';
  let activeMysqlDatabase = 'billing';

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
  const mongoDbs: Record<string, Record<string, Record<string, any>[]>> = {
    shop: {
      pedidos: [
        { _id: 'p1', cliente: 'Ana', total: 12.5, estado: 'pendiente' },
        { _id: 'p2', cliente: 'Luis', total: 20, estado: null }
      ]
    }
  };
  let mongoSeq = 2;

  interface MockRedisDb {
    strings: Record<string, string>;
    hashes: Record<string, Record<string, string>>;
    lists: Record<string, string[]>;
    sets: Record<string, string[]>;
    zsets: Record<string, Record<string, number>>;
    streams: Record<string, [string, string[]][]>;
  }

  function emptyRedisDb(): MockRedisDb {
    return { strings: {}, hashes: {}, lists: {}, sets: {}, zsets: {}, streams: {} };
  }

  function seedRedisDb(db: MockRedisDb, cacheCount: number) {
    Object.assign(db.strings, { greeting: 'hola mundo', 'session:42': 'abc' });
    db.hashes['profile:1'] = { nombre: 'Ana', ciudad: 'Lima' };
    db.lists['queue'] = ['uno', 'dos'];
    db.sets['tags'] = ['web', 'movil', 'api'];
    db.zsets['ranking'] = { ana: 10, luis: 20, marta: 15 };
    db.streams['events'] = [
      ['1-0', ['tipo', 'pedido', 'total', '10']],
      ['2-0', ['tipo', 'pago', 'total', '25']]
    ];
    for (let i = 0; i < cacheCount; i += 1) db.strings[`cache:item:${i}`] = `valor ${i}`;
  }

  const redisDbs: Record<number, MockRedisDb> = { 0: emptyRedisDb(), 1: emptyRedisDb() };
  seedRedisDb(redisDbs[0], 520);
  redisDbs[1].strings['entorno:dev'] = 'beta';
  redisDbs[1].strings['db1:clave'] = 'uno';
  redisDbs[1].sets['tags'] = ['solo-db1'];
  let redisDbIndex = 0;
  const currentRedis = () => redisDbs[redisDbIndex];
  const redisKeys = (db: MockRedisDb) =>
    [
      ...new Set([
        ...Object.keys(db.strings),
        ...Object.keys(db.hashes),
        ...Object.keys(db.lists),
        ...Object.keys(db.sets),
        ...Object.keys(db.zsets),
        ...Object.keys(db.streams)
      ])
    ].sort();
  const redisType = (db: MockRedisDb, key: string) => {
    if (Object.prototype.hasOwnProperty.call(db.strings, key)) return 'string';
    if (Object.prototype.hasOwnProperty.call(db.hashes, key)) return 'hash';
    if (Object.prototype.hasOwnProperty.call(db.lists, key)) return 'list';
    if (Object.prototype.hasOwnProperty.call(db.sets, key)) return 'set';
    if (Object.prototype.hasOwnProperty.call(db.zsets, key)) return 'zset';
    if (Object.prototype.hasOwnProperty.call(db.streams, key)) return 'stream';
    return 'none';
  };
  const deleteRedisKey = (db: MockRedisDb, key: string) => {
    let removed = false;
    for (const bucket of [db.strings, db.hashes, db.lists, db.sets, db.zsets, db.streams]) {
      if (Object.prototype.hasOwnProperty.call(bucket, key)) {
        delete (bucket as Record<string, unknown>)[key];
        removed = true;
      }
    }
    return removed;
  };

  function activePgObjects(): Record<string, any>[] {
    return pgObjectsByDatabase[activePgDatabase] ?? pgObjects;
  }

  function activeMysqlObjects(): Record<string, any>[] {
    return mysqlObjectsByDatabase[activeMysqlDatabase] ?? mysqlObjectsByDatabase.billing;
  }

  function sqlObjectsAll(profileId: string): Record<string, any>[] {
    if (profileId === 'mysql') return Object.values(mysqlObjectsByDatabase).flat();
    if (profileId === 'sqlite') return sqliteObjects;
    return Object.values(pgObjectsByDatabase).flat();
  }

  function sqlBaseColumns(name: string): Record<string, any>[] {
    if (name === 'customers') return customerColumns;
    if (name === 'notes' || name === 'notes_summary') {
      return [
        { name: 'id', typeName: 'integer', kind: 'number', nullable: false, primaryKey: true, identity: false },
        { name: 'title', typeName: 'text', kind: 'text', nullable: false, primaryKey: false, identity: false },
        { name: 'body', typeName: 'text', kind: 'text', nullable: true, primaryKey: false, identity: false }
      ];
    }
    if (name === 'order_summary' || name === 'sales_summary') {
      return viewColumns;
    }
    if (name === 'daily_revenue') return noPkColumns;
    if (name === 'shipments') {
      return [
        { name: 'id', typeName: 'integer', kind: 'number', nullable: false, primaryKey: true, identity: false },
        { name: 'destination', typeName: 'text', kind: 'text', nullable: false, primaryKey: false, identity: false }
      ];
    }
    if (name === 'monthly_sales') {
      return [
        { name: 'month', typeName: 'text', kind: 'text', nullable: false, primaryKey: true, identity: false },
        { name: 'total', typeName: 'integer', kind: 'number', nullable: false, primaryKey: false, identity: false }
      ];
    }
    if (name === 'invoices' || name === 'pending_balance') {
      return [
        { name: 'id', typeName: 'int', kind: 'number', nullable: false, primaryKey: true, identity: false },
        { name: 'customer', typeName: 'varchar(100)', kind: 'text', nullable: false, primaryKey: false, identity: false },
        { name: 'total', typeName: 'int', kind: 'number', nullable: false, primaryKey: false, identity: false }
      ];
    }
    if (name === 'old_invoices') {
      return [
        { name: 'id', typeName: 'int', kind: 'number', nullable: false, primaryKey: true, identity: false },
        { name: 'customer', typeName: 'varchar(100)', kind: 'text', nullable: false, primaryKey: false, identity: false }
      ];
    }
    return orderColumns;
  }

  function buildSqlDetail(profileId: string, schema: string, name: string) {
    const mysql = profileId === 'mysql';
    const kind =
      sqlObjectsAll(profileId).find((object) => object.schema === schema && object.name === name)?.kind ??
      'table';
    const quote = (value: string) =>
      mysql ? `\`${value.replace(/`/g, '``')}\`` : `"${value.replace(/"/g, '""')}"`;
    const qualified = `${quote(schema)}.${quote(name)}`;
    const columns = sqlBaseColumns(name).map((column) => ({
      ...column,
      defaultValue: column.defaultValue ?? null,
      references: null as string | null
    }));
    const foreignKeys: Record<string, any>[] = [];
    let indexes: Record<string, any>[] = [];
    if (kind === 'table') {
      const pk = columns.filter((column) => column.primaryKey).map((column) => column.name);
      if (pk.length) {
        indexes.push({
          name: `${name}_pkey`,
          columns: pk,
          unique: true,
          primary: true,
          definition: mysql
            ? `PRIMARY KEY (${pk.map(quote).join(', ')})`
            : `ALTER TABLE ONLY ${qualified} ADD CONSTRAINT ${quote(`${name}_pkey`)} PRIMARY KEY (${pk.map(quote).join(', ')})`
        });
      }
      if (name === 'orders') {
        columns.find((column) => column.name === 'cliente')!.references = 'public.customers.nombre';
        foreignKeys.push({
          name: 'orders_cliente_fkey',
          columns: ['cliente'],
          referencedSchema: 'public',
          referencedTable: 'customers',
          referencedColumns: ['nombre']
        });
        indexes.push({
          name: 'idx_orders_estado',
          columns: ['estado'],
          unique: false,
          primary: false,
          definition: `CREATE INDEX ${quote('idx_orders_estado')} ON ${qualified} (${quote('estado')})`
        });
      }
      if (name === 'customers') {
        indexes.push({
          name: 'customers_email_key',
          columns: ['email'],
          unique: true,
          primary: false,
          definition: `CREATE UNIQUE INDEX ${quote('customers_email_key')} ON ${qualified} (${quote('email')})`
        });
      }
      if (name === 'invoices') {
        indexes.push({
          name: 'idx_invoices_customer',
          columns: ['customer'],
          unique: false,
          primary: false,
          definition: `CREATE INDEX ${quote('idx_invoices_customer')} ON ${qualified} (${quote('customer')})`
        });
      }
    }
    const columnSql = columns
      .map((column) => {
        const parts = [quote(column.name), column.typeName];
        if (!column.nullable) parts.push('NOT NULL');
        if (column.primaryKey && !mysql) parts.push('PRIMARY KEY');
        if (column.defaultValue !== null && column.defaultValue !== undefined) {
          parts.push(`DEFAULT ${column.defaultValue}`);
        }
        return `  ${parts.join(' ')}`;
      })
      .join(',\n');
    let ddl: string;
    if (kind === 'view') {
      const selected = columns.map((column) => quote(column.name)).join(', ');
      ddl = `CREATE VIEW ${qualified} AS SELECT ${selected} FROM ${quote(schema)}.${quote(name === 'order_summary' ? 'orders' : name === 'sales_summary' ? 'monthly_sales' : name === 'notes_summary' ? 'notes' : 'invoices')};`;
    } else {
      const constraints = [
        ...foreignKeys.map(
          (fk) =>
            `  CONSTRAINT ${quote(fk.name)} FOREIGN KEY (${fk.columns.map(quote).join(', ')}) REFERENCES ${quote(fk.referencedSchema)}.${quote(fk.referencedTable)} (${fk.referencedColumns.map(quote).join(', ')})`
        ),
        ...indexes
          .filter((index) => index.primary && mysql)
          .map((index) => `  PRIMARY KEY (${index.columns.map(quote).join(', ')})`)
      ];
      ddl = `CREATE TABLE ${qualified} (\n${columnSql}${constraints.length ? `,\n${constraints.join(',\n')}` : ''}\n);`;
      for (const index of indexes) {
        if (index.primary) continue;
        ddl += `\n${index.definition};`;
      }
    }
    return {
      schema,
      name,
      kind,
      objectType: null,
      columns,
      indexes,
      foreignKeys,
      ddl
    };
  }

  function mongoValueType(value: any): string {
    if (value === null || value === undefined) return 'null';
    if (Array.isArray(value)) return 'array';
    if (typeof value === 'string') return 'string';
    if (typeof value === 'boolean') return 'bool';
    if (typeof value === 'number') return Number.isInteger(value) ? 'int' : 'double';
    if (typeof value === 'object') return 'object';
    return 'mixed';
  }

  function buildMongoDetail(schema: string, name: string) {
    if (!mongoDbs[schema] || !(name in mongoDbs[schema])) {
      throw {
        code: 'invalid',
        message: `No se encontró la colección "${name}".`,
        action: '',
        detail: ''
      };
    }
    const docs = mongoDbs[schema][name];
    const sample = docs[0] ?? {};
    const fields = ['_id', ...Object.keys(sample).filter((key) => key !== '_id')];
    const columns = fields.map((field) => ({
      name: field,
      typeName: field === '_id' ? 'objectId' : mongoValueType(sample[field]),
      nullable: field !== '_id',
      defaultValue: null,
      primaryKey: field === '_id',
      identity: false,
      references: null
    }));
    const indexes = [
      {
        name: '_id_',
        columns: ['_id'],
        unique: true,
        primary: true,
        definition: '{ "key": { "_id": 1 }, "name": "_id_" }'
      }
    ];
    if (name === 'pedidos' && columns.some((column) => column.name === 'cliente')) {
      indexes.push({
        name: 'idx_pedidos_cliente',
        columns: ['cliente'],
        unique: false,
        primary: false,
        definition: '{ "key": { "cliente": 1 }, "name": "idx_pedidos_cliente" }'
      });
    }
    const escaped = name.replace(/"/g, '\\"');
    let ddl = `db.createCollection("${escaped}");`;
    for (const index of indexes) {
      const keys = index.columns.map((column) => `"${column}": 1`).join(', ');
      ddl += `\ndb.${escaped}.createIndex({ ${keys} }, { "name": "${index.name}"${index.unique ? ', "unique": true' : ''} });`;
    }
    return {
      schema,
      name,
      kind: 'collection',
      objectType: 'collection',
      columns,
      indexes,
      foreignKeys: [],
      ddl
    };
  }

  function buildRedisDetail(schema: string, name: string) {
    const dbMatch = /^db(\d+)$/.exec(schema);
    const dbIndex = dbMatch ? Number(dbMatch[1]) : redisDbIndex;
    const db = redisDbs[dbIndex] ?? currentRedis();
    const type = redisType(db, name);
    if (type === 'none') {
      throw {
        code: 'invalid',
        message: `No se encontró la clave "${name}".`,
        action: '',
        detail: ''
      };
    }
    let size = 0;
    if (type === 'string') size = db.strings[name].length;
    else if (type === 'hash') size = Object.keys(db.hashes[name]).length;
    else if (type === 'list') size = db.lists[name].length;
    else if (type === 'set') size = db.sets[name].length;
    else if (type === 'zset') size = Object.keys(db.zsets[name]).length;
    else if (type === 'stream') size = db.streams[name].length;
    const escaped = name.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return {
      schema,
      name,
      kind: 'key',
      objectType: type,
      columns: [
        { name: 'tipo', typeName: type, nullable: false, defaultValue: null, primaryKey: false, identity: false, references: null },
        { name: 'ttl', typeName: 'sin expiración', nullable: false, defaultValue: '-1', primaryKey: false, identity: false, references: null },
        { name: 'tamaño', typeName: type === 'string' ? 'bytes' : 'elementos', nullable: false, defaultValue: String(size), primaryKey: false, identity: false, references: null }
      ],
      indexes: [],
      foreignKeys: [],
      ddl: `TYPE "${escaped}" -> ${type}\nTTL "${escaped}" -> sin expiración\nBASE db${dbIndex}`
    };
  }

  function buildObjectDetail(profileId: string, schema: string, name: string) {
    if (profileId === 'redis') return buildRedisDetail(schema, name);
    if (profileId === 'mongo') return buildMongoDetail(schema, name);
    return buildSqlDetail(profileId, schema, name);
  }

  function mockSchemas(profileId: string): string[] {
    if (profileId === 'pg') {
      return [...new Set(activePgObjects().map((object) => String(object.schema)))].sort();
    }
    if (profileId === 'mysql') {
      return [...new Set(activeMysqlObjects().map((object) => String(object.schema)))].sort();
    }
    if (profileId === 'mongo') return Object.keys(mongoDbs).sort();
    if (profileId === 'redis') return [`db${redisDbIndex}`];
    const profile = currentProfiles.find((item) => item.id === profileId);
    if (profile?.engine === 'sqlite' || profileId === 'sqlite') return ['main'];
    return ['public'];
  }

  function mockObjects(profileId: string, schema?: string | null): Record<string, any>[] {
    let objects: Record<string, any>[] = [];
    if (profileId === 'pg') {
      objects = activePgObjects();
    } else if (profileId === 'mysql') {
      objects = activeMysqlObjects();
    } else if (profileId === 'mongo') {
      objects = Object.entries(mongoDbs).flatMap(([database, collections]) =>
        Object.keys(collections).map((name) => ({
          schema: database,
          name,
          kind: 'collection'
        }))
      );
    } else if (profileId === 'redis') {
      const dbMatch = /^db(\d+)$/.exec(schema ?? '');
      const dbIndex = dbMatch ? Number(dbMatch[1]) : redisDbIndex;
      const db = redisDbs[dbIndex] ?? currentRedis();
      objects = redisKeys(db).map((name) => ({
        schema: `db${dbIndex}`,
        name,
        kind: 'key'
      }));
    } else if (
      profileId === 'sqlite' ||
      currentProfiles.find((item) => item.id === profileId)?.engine === 'sqlite'
    ) {
      objects = sqliteObjects;
    } else {
      objects = activePgObjects();
    }
    if (schema) {
      objects = objects.filter((object) => object.schema === schema);
    }
    return clone(objects);
  }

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

  const MONGO_OPERATIONS = [
    'find',
    'aggregate',
    'countDocuments',
    'distinct',
    'insertOne',
    'updateMany',
    'deleteMany'
  ];
  const MONGO_FIELDS = [
    'operation',
    'database',
    'collection',
    'filter',
    'sort',
    'projection',
    'pipeline',
    'field',
    'document',
    'update'
  ];
  const MONGO_ALLOWED: Record<string, string[]> = {
    find: ['operation', 'database', 'collection', 'filter', 'sort', 'projection'],
    aggregate: ['operation', 'database', 'collection', 'pipeline'],
    countDocuments: ['operation', 'database', 'collection', 'filter'],
    distinct: ['operation', 'database', 'collection', 'filter', 'field'],
    insertOne: ['operation', 'database', 'collection', 'document'],
    updateMany: ['operation', 'database', 'collection', 'filter', 'update'],
    deleteMany: ['operation', 'database', 'collection', 'filter']
  };

  function mongoInvalid(message: string): never {
    throw { code: 'invalid', message, action: '', detail: '' };
  }

  function mongoDocs(database: string, collection: string): Record<string, any>[] {
    return mongoDbs[database]?.[collection] ?? [];
  }

  function mongoWritableDocs(database: string, collection: string): Record<string, any>[] {
    const db = (mongoDbs[database] ??= {});
    return (db[collection] ??= []);
  }

  function mongoField(document: any, path: string): any {
    let current = document;
    for (const part of path.split('.')) {
      if (current === null || current === undefined || typeof current !== 'object') return undefined;
      current = current[part];
    }
    return current;
  }

  function mongoEquals(a: any, b: any): boolean {
    return JSON.stringify(a) === JSON.stringify(b) || a === b;
  }

  function mongoMatches(document: any, filter: any): boolean {
    if (!filter || typeof filter !== 'object') return true;
    return Object.entries(filter).every(([key, condition]) => {
      if (key === '$and') {
        return Array.isArray(condition) && condition.every((item) => mongoMatches(document, item));
      }
      if (key === '$or') {
        return Array.isArray(condition) && condition.some((item) => mongoMatches(document, item));
      }
      if (key === '$nor') {
        return Array.isArray(condition) && !condition.some((item) => mongoMatches(document, item));
      }
      const value = mongoField(document, key);
      if (
        condition &&
        typeof condition === 'object' &&
        !Array.isArray(condition) &&
        Object.keys(condition).some((name) => name.startsWith('$'))
      ) {
        return Object.entries(condition).every(([operator, target]) => {
          if (operator === '$gt') return value !== null && value !== undefined && value > (target as any);
          if (operator === '$gte') return value !== null && value !== undefined && value >= (target as any);
          if (operator === '$lt') return value !== null && value !== undefined && value < (target as any);
          if (operator === '$lte') return value !== null && value !== undefined && value <= (target as any);
          if (operator === '$ne') return !mongoEquals(value, target);
          if (operator === '$in') {
            return Array.isArray(target) && target.some((item) => mongoEquals(value, item));
          }
          if (operator === '$nin') {
            return Array.isArray(target) && !target.some((item) => mongoEquals(value, item));
          }
          if (operator === '$exists') return target ? value !== undefined : value === undefined;
          if (operator === '$regex') return new RegExp(String(target)).test(String(value ?? ''));
          return true;
        });
      }
      return mongoEquals(value, condition);
    });
  }

  function mongoSortDocs(docs: Record<string, any>[], sort: any): Record<string, any>[] {
    if (!sort || typeof sort !== 'object') return [...docs];
    const entries = Object.entries(sort);
    if (!entries.length) return [...docs];
    return [...docs].sort((a, b) => {
      for (const [field, direction] of entries) {
        const left = mongoField(a, field);
        const right = mongoField(b, field);
        if (left === right) continue;
        if (left === null || left === undefined) return 1;
        if (right === null || right === undefined) return -1;
        if (left < right) return Number(direction) < 0 ? 1 : -1;
        if (left > right) return Number(direction) < 0 ? -1 : 1;
      }
      return 0;
    });
  }

  function mongoProject(document: Record<string, any>, projection: any): Record<string, any> {
    if (!projection || typeof projection !== 'object') return clone(document);
    const entries = Object.entries(projection);
    if (!entries.length) return clone(document);
    const includes = entries
      .filter(([field, value]) => field !== '_id' && Boolean(value))
      .map(([field]) => field);
    if (includes.length) {
      const out: Record<string, any> = {};
      for (const field of includes) {
        const value = mongoField(document, field);
        if (value !== undefined) out[field] = clone(value);
      }
      if (projection._id !== 0 && document._id !== undefined) out._id = clone(document._id);
      return out;
    }
    const out = clone(document);
    for (const [field, value] of entries) {
      if (!value) delete out[field];
    }
    return out;
  }

  function mongoExpression(document: Record<string, any>, expression: any): any {
    if (typeof expression === 'string' && expression.startsWith('$')) {
      return mongoField(document, expression.slice(1));
    }
    if (expression && typeof expression === 'object' && !Array.isArray(expression)) {
      const out: Record<string, any> = {};
      for (const [key, value] of Object.entries(expression)) {
        out[key] = mongoExpression(document, value);
      }
      return out;
    }
    return expression;
  }

  function mongoAggregate(
    docs: Record<string, any>[],
    pipeline: any[]
  ): Record<string, any>[] {
    let result = clone(docs);
    for (const stage of pipeline) {
      if (!stage || typeof stage !== 'object' || Array.isArray(stage)) {
        mongoInvalid('Cada etapa del pipeline debe ser un objeto JSON.');
      }
      const entries = Object.entries(stage);
      if (!entries.length) continue;
      const [operator, argument] = entries[0];
      if (operator === '$match') {
        result = result.filter((document) => mongoMatches(document, argument));
      } else if (operator === '$sort') {
        result = mongoSortDocs(result, argument);
      } else if (operator === '$skip') {
        result = result.slice(Math.max(0, Number(argument) || 0));
      } else if (operator === '$limit') {
        result = result.slice(0, Math.max(0, Number(argument) || 0));
      } else if (operator === '$project') {
        result = result.map((document) => mongoProject(document, argument));
      } else if (operator === '$count') {
        result = [{ [String(argument || 'count')]: result.length }];
      } else if (operator === '$group') {
        const spec = (argument ?? {}) as Record<string, any>;
        const idExpression = spec._id;
        const groups = new Map<string, { id: any; rows: Record<string, any>[] }>();
        for (const document of result) {
          const id = mongoExpression(document, idExpression);
          const key = JSON.stringify(id ?? null);
          const group = groups.get(key) ?? { id: clone(id ?? null), rows: [] };
          group.rows.push(document);
          groups.set(key, group);
        }
        result = [...groups.values()].map((group) => {
          const out: Record<string, any> = { _id: group.id };
          for (const [field, value] of Object.entries(spec)) {
            if (field === '_id' || !value || typeof value !== 'object') continue;
            const operation = Object.keys(value)[0];
            const expression = (value as Record<string, any>)[operation];
            if (operation === '$sum') {
              out[field] =
                expression === 1
                  ? group.rows.length
                  : group.rows.reduce(
                      (total, row) => total + Number(mongoExpression(row, expression) ?? 0),
                      0
                    );
            } else if (operation === '$avg') {
              const values = group.rows
                .map((row) => Number(mongoExpression(row, expression)))
                .filter((value) => Number.isFinite(value));
              out[field] =
                values.length > 0
                  ? values.reduce((total, value) => total + value, 0) / values.length
                  : null;
            } else if (operation === '$push') {
              out[field] = group.rows.map((row) => {
                if (expression === '$$ROOT') return clone(row);
                return clone(mongoExpression(row, expression));
              });
            } else if (operation === '$count') {
              out[field] = group.rows.length;
            }
          }
          return out;
        });
      } else {
        mongoInvalid(`Etapa de agregación no simulada: ${operator}`);
      }
    }
    return result;
  }

  function mongoCell(value: any): any {
    if (value === null || value === undefined) return { kind: 'null' };
    if (typeof value === 'boolean') return { kind: 'bool', value };
    if (typeof value === 'number') return { kind: 'number', value: String(value) };
    if (typeof value === 'string') return { kind: 'text', value };
    return { kind: 'json', value: JSON.stringify(value) };
  }

  function mongoTableAffected(affected: number) {
    return { type: 'table', columns: [], rows: [], affected, hasMore: false, edit: null };
  }

  function parseMongoQuery(query: string): Record<string, any> {
    let parsed: any;
    try {
      parsed = JSON.parse(query);
    } catch (error) {
      mongoInvalid(`JSON no válido: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      mongoInvalid('La consulta MongoDB debe ser un objeto JSON.');
    }
    const rawOperation = parsed.operation;
    let operation = 'find';
    if (rawOperation !== undefined && rawOperation !== null) {
      if (typeof rawOperation !== 'string') {
        mongoInvalid('La operación MongoDB debe ser texto.');
      }
      operation =
        MONGO_OPERATIONS.find(
          (candidate) => candidate.toLowerCase() === rawOperation.toLowerCase()
        ) ?? '';
      if (!operation) {
        mongoInvalid(
          `Operación MongoDB no admitida: "${rawOperation}". Usa find, aggregate, countDocuments, distinct, insertOne, updateMany o deleteMany.`
        );
      }
    }
    const allowed = MONGO_ALLOWED[operation];
    for (const key of Object.keys(parsed)) {
      if (!MONGO_FIELDS.includes(key)) {
        mongoInvalid(`Campo no admitido en la consulta MongoDB: "${key}".`);
      }
      if (!allowed.includes(key)) {
        mongoInvalid(`El campo "${key}" no se usa con la operación ${operation}.`);
      }
    }
    return { ...parsed, operation };
  }

  function runMockMongoQuery(query: string, args: Record<string, any>, profileId: string) {
    const parsed = parseMongoQuery(query);
    const operation = parsed.operation as string;
    const profile = currentProfiles.find((item) => item.id === profileId);
    if (parsed.database !== undefined && parsed.database !== null && typeof parsed.database !== 'string') {
      mongoInvalid('El campo "database" debe ser texto.');
    }
    const database =
      typeof parsed.database === 'string' && parsed.database.trim()
        ? parsed.database.trim()
        : String(profile?.database ?? '');
    if (!database) mongoInvalid('Indica "database" en la consulta.');
    if (parsed.collection === undefined || parsed.collection === null) {
      mongoInvalid('Indica "collection" en la consulta.');
    }
    if (typeof parsed.collection !== 'string') {
      mongoInvalid('El campo "collection" debe ser texto.');
    }
    const collection = parsed.collection.trim();
    if (!collection) mongoInvalid('Indica "collection" en la consulta.');

    const documentField = (field: string, invalidMessage: string): Record<string, any> | null => {
      const value = parsed[field];
      if (value === undefined || value === null) return null;
      if (typeof value !== 'object' || Array.isArray(value)) mongoInvalid(invalidMessage);
      return value as Record<string, any>;
    };
    const filter = documentField('filter', 'Filtro de MongoDB no válido.') ?? {};
    const sort = documentField('sort', 'La ordenación de MongoDB no es válida.') ?? {};
    const projection = documentField('projection', 'La proyección de MongoDB no es válida.') ?? {};
    const page = Number(args.page ?? 0);
    const pageSize = Number(args.pageSize ?? 500);
    const start = page * pageSize;
    const slicePage = (items: any[]) => {
      const slice = items.slice(start, start + pageSize);
      return { rows: slice, hasMore: items.length > start + pageSize };
    };

    if (operation === 'find') {
      const matched = mongoSortDocs(
        mongoDocs(database, collection).filter((document) => mongoMatches(document, filter)),
        sort
      ).map((document) => mongoProject(document, projection));
      const pageResult = slicePage(matched);
      return {
        type: 'documents',
        documents: clone(pageResult.rows),
        hasMore: pageResult.hasMore,
        edit: { engine: 'mongo', database, collection }
      };
    }
    if (operation === 'aggregate') {
      if (parsed.pipeline === undefined || parsed.pipeline === null) {
        mongoInvalid('Indica el pipeline de agregación en "pipeline".');
      }
      if (!Array.isArray(parsed.pipeline)) {
        mongoInvalid('El pipeline de agregación debe ser una lista JSON.');
      }
      const result = mongoAggregate(mongoDocs(database, collection), parsed.pipeline);
      const pageResult = slicePage(result);
      return {
        type: 'documents',
        documents: clone(pageResult.rows),
        hasMore: pageResult.hasMore,
        edit: null
      };
    }
    if (operation === 'countDocuments') {
      const count = mongoDocs(database, collection).filter((document) =>
        mongoMatches(document, filter)
      ).length;
      return {
        type: 'table',
        columns: [{ name: 'count', typeName: 'int64', kind: 'number' }],
        rows: [[{ kind: 'number', value: String(count) }]],
        affected: 0,
        hasMore: false,
        edit: null
      };
    }
    if (operation === 'distinct') {
      if (parsed.field === undefined || parsed.field === null) {
        mongoInvalid('Indica el campo para distinct en "field".');
      }
      if (typeof parsed.field !== 'string') {
        mongoInvalid('El campo para distinct debe ser texto.');
      }
      const field = parsed.field.trim();
      if (!field) mongoInvalid('Indica el campo para distinct en "field".');
      const seen = new Set<string>();
      const values: any[] = [];
      for (const document of mongoDocs(database, collection)) {
        if (!mongoMatches(document, filter)) continue;
        const value = mongoField(document, field);
        if (value === undefined) continue;
        const key = JSON.stringify(value);
        if (seen.has(key)) continue;
        seen.add(key);
        values.push(value);
      }
      const pageResult = slicePage(values);
      const cells = pageResult.rows.map(mongoCell);
      return {
        type: 'table',
        columns: [
          {
            name: field,
            typeName: 'mixed',
            kind: cells[0]?.kind === 'bool' ? 'bool' : (cells[0]?.kind ?? 'text')
          }
        ],
        rows: cells.map((cell) => [cell]),
        affected: 0,
        hasMore: pageResult.hasMore,
        edit: null
      };
    }
    if (operation === 'insertOne') {
      ensureWritable(profileId);
      if (parsed.document === undefined || parsed.document === null) {
        mongoInvalid('Indica el documento a insertar en "document".');
      }
      if (typeof parsed.document !== 'object' || Array.isArray(parsed.document)) {
        mongoInvalid('El documento a insertar debe ser un objeto JSON.');
      }
      const document = clone(parsed.document);
      if (!document._id) document._id = `m${++mongoSeq}`;
      mongoWritableDocs(database, collection).push(document);
      return mongoTableAffected(1);
    }
    if (operation === 'updateMany') {
      ensureWritable(profileId);
      if (parsed.update === undefined || parsed.update === null) {
        mongoInvalid('Indica la actualización en "update".');
      }
      if (typeof parsed.update !== 'object' || Array.isArray(parsed.update)) {
        mongoInvalid('La actualización debe ser un objeto JSON.');
      }
      const update = parsed.update as Record<string, any>;
      const keys = Object.keys(update);
      if (!keys.length) mongoInvalid('La actualización no puede estar vacía.');
      if (keys.some((key) => !key.startsWith('$'))) {
        mongoInvalid('La actualización debe usar operadores como $set, $inc o $unset.');
      }
      const docs = mongoWritableDocs(database, collection);
      let modified = 0;
      for (const document of docs) {
        if (!mongoMatches(document, filter)) continue;
        modified += 1;
        for (const [operator, value] of Object.entries(update)) {
          if (operator === '$set' && value && typeof value === 'object') {
            Object.assign(document, clone(value));
          } else if (operator === '$unset' && value && typeof value === 'object') {
            for (const field of Object.keys(value)) delete document[field];
          } else if (operator === '$inc' && value && typeof value === 'object') {
            for (const [field, amount] of Object.entries(value)) {
              document[field] = Number(document[field] ?? 0) + Number(amount);
            }
          } else if (operator === '$push' && value && typeof value === 'object') {
            for (const [field, item] of Object.entries(value)) {
              if (!Array.isArray(document[field])) document[field] = [];
              document[field].push(clone(item));
            }
          }
        }
      }
      return mongoTableAffected(modified);
    }
    if (operation === 'deleteMany') {
      ensureWritable(profileId);
      const docs = mongoWritableDocs(database, collection);
      const kept = docs.filter((document) => !mongoMatches(document, filter));
      const affected = docs.length - kept.length;
      docs.splice(0, docs.length, ...kept);
      return mongoTableAffected(affected);
    }
    mongoInvalid(`Operación MongoDB no admitida: "${operation}".`);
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

  const PROFILE_COLORS = ['red', 'amber', 'green', 'blue', 'purple', 'slate'];
  const READONLY_QUERY_ERROR =
    'El perfil está en modo solo lectura; solo se permiten consultas de lectura.';
  const READONLY_SCRIPT_ERROR =
    'El perfil está en modo solo lectura; el script contiene sentencias de escritura.';
  const READONLY_ACTION =
    'Desactiva el modo solo lectura en los datos de la conexión para ejecutar escrituras.';
  let duplicateSeq = 0;
  let importSeq = 0;
  let querySeq = 0;
  const pendingQueries = new Map<
    string,
    { reject: (error: unknown) => void; timer?: ReturnType<typeof setTimeout> }
  >();

  function invalidError(message: string) {
    return { code: 'invalid', message, action: '', detail: '' };
  }

  function readonlyError(detail: string) {
    return {
      code: 'readonly',
      message: `Solo lectura: ${detail}`,
      action: READONLY_ACTION,
      detail
    };
  }

  function networkError(detail = 'connection reset by peer') {
    return {
      code: 'network',
      message: 'Error de red: conexión interrumpida.',
      action:
        'Comprueba que el servidor esté encendido y accesible, y revisa el host, el puerto, la red y el firewall.',
      detail
    };
  }

  function cancelledError() {
    return {
      code: 'cancelled',
      message: 'Consulta cancelada: La consulta fue cancelada por el usuario.',
      action:
        'Vuelve a ejecutar la consulta cuando quieras o ajusta los datos antes de reintentar.',
      detail: 'La consulta fue cancelada por el usuario.'
    };
  }

  function normalizeProfile(input: Record<string, any>) {
    const profile = clone(input ?? {});
    profile.id = String(profile.id ?? '');
    profile.group = String(profile.group ?? '').trim();
    profile.color = String(profile.color ?? '').trim().toLowerCase();
    profile.order = Number(profile.order ?? 0);
    profile.timeoutSecs = Number(profile.timeoutSecs ?? 60);
    profile.readOnly = !!profile.readOnly;
    profile.tlsCaPath = String(profile.tlsCaPath ?? '');
    profile.tlsClientCertPath = String(profile.tlsClientCertPath ?? '');
    profile.tlsClientKeyPath = String(profile.tlsClientKeyPath ?? '');
    profile.tlsVerifyHostname = profile.tlsVerifyHostname !== false;
    profile.ssh = profile.ssh ?? null;
    return profile;
  }

  function validateProfileMeta(profile: Record<string, any>) {
    const blank = (value: unknown) => !String(value ?? '').trim();
    const sql = profile.engine === 'postgresql' || profile.engine === 'mariadb';
    const invalid =
      profile.engine === 'sqlite'
        ? blank(profile.name) || blank(profile.database) || profile.ssh !== null
        : blank(profile.name) ||
          blank(profile.host) ||
          !Number(profile.port) ||
          (sql && blank(profile.user));
    if (invalid) throw invalidError('Completa los campos obligatorios.');
    if (!sql && profile.sslMode === 'prefer') {
      throw invalidError('Este motor no admite "Preferir SSL".');
    }
    if ([...String(profile.group ?? '').trim()].length > 80) {
      throw invalidError('El grupo no puede superar los 80 caracteres.');
    }
    const color = String(profile.color ?? '').trim();
    if (color && !PROFILE_COLORS.includes(color)) {
      throw invalidError(`Color de perfil no admitido: "${color}".`);
    }
    if (Number(profile.order ?? 0) < 0) {
      throw invalidError('El orden del perfil no puede ser negativo.');
    }
    const timeout = Number(profile.timeoutSecs ?? 60);
    if (!Number.isInteger(timeout) || timeout < 1 || timeout > 600) {
      throw invalidError('Tiempo de espera no válido (1 a 600 segundos).');
    }
  }

  function uniqueProfileName(base: string, existing: Record<string, any>[], suffix: string) {
    const taken = (candidate: string) =>
      existing.some(
        (profile) => String(profile.name ?? '').trim().toLowerCase() === candidate.toLowerCase()
      );
    const first = `${base.trim()} (${suffix})`;
    if (!taken(first)) return first;
    let counter = 2;
    for (;;) {
      const candidate = `${base.trim()} (${suffix} ${counter})`;
      if (!taken(candidate)) return candidate;
      counter += 1;
    }
  }

  function nextProfileOrder(profiles: Record<string, any>[]) {
    return Math.max(-1, ...profiles.map((profile) => Number(profile.order ?? 0))) + 1;
  }

  function profileConflict(existing: Record<string, any>[], incoming: Record<string, any>) {
    if (incoming.id) {
      const found = existing.find((profile) => profile.id === incoming.id);
      if (found) {
        return { kind: 'id', existingId: found.id, existingName: found.name };
      }
    }
    const name = String(incoming.name ?? '').trim().toLowerCase();
    const found = existing.find(
      (profile) => String(profile.name ?? '').trim().toLowerCase() === name
    );
    return found ? { kind: 'name', existingId: found.id, existingName: found.name } : null;
  }

  function parseProfileExport(contents: string) {
    let document: any;
    try {
      document = JSON.parse(contents);
    } catch (e) {
      throw invalidError(
        `No se pudo leer la exportación de perfiles: ${e instanceof Error ? e.message : String(e)}`
      );
    }
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
      throw invalidError('El archivo no es una exportación de perfiles de NautilusDB.');
    }
    if (document.format !== 'nautilusdb-profiles') {
      throw invalidError('El archivo no es una exportación de perfiles de NautilusDB.');
    }
    if (Number(document.version) !== 1) {
      throw invalidError(`Versión de exportación no admitida: ${document.version}.`);
    }
    if (!Array.isArray(document.profiles)) {
      throw invalidError('No se pudo leer la exportación de perfiles: falta "profiles".');
    }
    if (document.profiles.length > 500) {
      throw invalidError('La exportación supera el máximo de 500 perfiles.');
    }
    const ids = new Set<string>();
    const parsedProfiles = document.profiles.map((entry: any) => {
      const profile = normalizeProfile(entry);
      validateProfileMeta(profile);
      if (profile.id) {
        if (ids.has(profile.id)) {
          throw invalidError(`La exportación repite el identificador "${profile.id}".`);
        }
        ids.add(profile.id);
      }
      return profile;
    });
    return {
      format: String(document.format),
      version: Number(document.version),
      exportedAt: String(document.exportedAt ?? ''),
      profiles: parsedProfiles
    };
  }

  function freshImportId(working: Record<string, any>[]) {
    for (;;) {
      importSeq += 1;
      const id = `import-${importSeq}`;
      if (working.every((profile) => profile.id !== id)) return id;
    }
  }

  function connectionMatches(a: Record<string, any>, b: Record<string, any>) {
    const fields = [
      'engine', 'host', 'port', 'database', 'user', 'sslMode', 'tlsCaPath',
      'tlsClientCertPath', 'tlsClientKeyPath', 'tlsVerifyHostname', 'ssh'
    ];
    for (const field of fields) {
      const left = field === 'ssh' ? JSON.stringify(a.ssh ?? null) : a[field];
      const right = field === 'ssh' ? JSON.stringify(b.ssh ?? null) : b[field];
      if (left !== right) return false;
    }
    return true;
  }

  function ensureWritable(id: unknown) {
    const profile = currentProfiles.find((item) => item.id === String(id));
    if (profile?.readOnly) {
      throw readonlyError('El perfil está en modo solo lectura; la edición está deshabilitada.');
    }
  }

  function sqlTokens(sql: string, engine: string) {
    const tokens: { text: string; depth: number; fn: boolean }[] = [];
    let i = 0;
    let depth = 0;
    while (i < sql.length) {
      const ch = sql[i];
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }
      if (ch === '-' && sql[i + 1] === '-') {
        i += 2;
        while (i < sql.length && sql[i] !== '\n') i += 1;
        continue;
      }
      if (engine === 'mariadb' && ch === '#') {
        while (i < sql.length && sql[i] !== '\n') i += 1;
        continue;
      }
      if (ch === '/' && sql[i + 1] === '*') {
        if (sql[i + 2] === '!') {
          i += 3;
          continue;
        }
        i += 2;
        while (i + 1 < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i += 1;
        i = Math.min(i + 2, sql.length);
        continue;
      }
      if (ch === '$') {
        let end = i + 1;
        while (end < sql.length && /[A-Za-z0-9_]/.test(sql[end])) end += 1;
        if (sql[end] === '$') {
          const delimiter = sql.slice(i, end + 1);
          const found = sql.indexOf(delimiter, end + 1);
          i = found < 0 ? sql.length : found + delimiter.length;
          continue;
        }
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        const quote = ch;
        i += 1;
        while (i < sql.length) {
          if (sql[i] === quote) {
            if (sql[i + 1] === quote) {
              i += 2;
              continue;
            }
            i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        const start = i;
        i += 1;
        while (i < sql.length && /[A-Za-z0-9_$]/.test(sql[i])) i += 1;
        tokens.push({ text: sql.slice(start, i).toUpperCase(), depth, fn: sql[i] === '(' });
        continue;
      }
      if (ch === '(') {
        depth += 1;
        i += 1;
        continue;
      }
      if (ch === ')') {
        depth = Math.max(0, depth - 1);
        i += 1;
        continue;
      }
      if (ch === ';' && depth === 0) {
        tokens.push({ text: ';', depth: 0, fn: false });
        i += 1;
        continue;
      }
      i += 1;
    }
    return tokens;
  }

  const SQL_FORBIDDEN = new Set([
    'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'UPSERT', 'REPLACE', 'CREATE', 'ALTER',
    'DROP', 'TRUNCATE', 'RENAME', 'GRANT', 'REVOKE', 'COMMENT', 'CALL', 'DO', 'COPY',
    'VACUUM', 'REINDEX', 'CLUSTER', 'REFRESH', 'ANALYZE', 'LOCK', 'UNLOCK', 'SET',
    'RESET', 'ATTACH', 'DETACH', 'INTO', 'LOAD', 'IMPORT', 'EXPORT', 'HANDLER',
    'OPTIMIZE', 'REPAIR', 'INSTALL', 'UNINSTALL', 'SHUTDOWN', 'KILL', 'NEXTVAL',
    'SETVAL', 'SET_CONFIG', 'GET_LOCK', 'RELEASE_LOCK', 'RELEASE_ALL_LOCKS',
    'PG_ADVISORY_LOCK', 'PG_ADVISORY_LOCK_SHARED', 'PG_ADVISORY_XACT_LOCK',
    'PG_ADVISORY_XACT_LOCK_SHARED', 'PG_TRY_ADVISORY_LOCK',
    'PG_TRY_ADVISORY_XACT_LOCK', 'LO_IMPORT', 'LO_EXPORT', 'LO_CREAT', 'LO_UNLINK'
  ]);
  const SQL_READ_STARTS = new Set([
    'SELECT', 'WITH', 'VALUES', 'TABLE', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN'
  ]);
  const SQLITE_READ_PRAGMAS = new Set([
    'TABLE_INFO', 'TABLE_XINFO', 'TABLE_LIST', 'INDEX_LIST', 'INDEX_INFO',
    'INDEX_XINFO', 'FOREIGN_KEY_LIST', 'DATABASE_LIST', 'COLLATION_LIST',
    'FUNCTION_LIST', 'PRAGMA_LIST', 'COMPILE_OPTIONS', 'INTEGRITY_CHECK',
    'QUICK_CHECK', 'FREELIST_COUNT', 'PAGE_COUNT', 'PAGE_SIZE', 'ENCODING'
  ]);

  function sqlReadOnly(query: string, engine: string) {
    const tokens = sqlTokens(query, engine);
    const statements: { text: string; depth: number; fn: boolean }[][] = [];
    let current: { text: string; depth: number; fn: boolean }[] = [];
    for (const token of tokens) {
      if (token.text === ';') {
        statements.push(current);
        current = [];
      } else {
        current.push(token);
      }
    }
    statements.push(current);
    for (const words of statements) {
      if (!words.length) continue;
      for (const token of words) {
        if (['INSERT', 'UPDATE', 'DELETE', 'MERGE', 'REPLACE'].includes(token.text) && token.fn) {
          continue;
        }
        if (SQL_FORBIDDEN.has(token.text)) return false;
      }
      const top = words.filter((token) => token.depth === 0).map((token) => token.text);
      if (!top.length) continue;
      for (let index = 0; index + 1 < top.length; index += 1) {
        if (top[index] === 'FOR' && ['SHARE', 'UPDATE', 'KEY', 'NO'].includes(top[index + 1])) {
          return false;
        }
      }
      if (top[0] === 'PRAGMA') {
        if (engine !== 'sqlite' || top.length < 2) return false;
        if (!SQLITE_READ_PRAGMAS.has(top[1])) return false;
        continue;
      }
      if (!SQL_READ_STARTS.has(top[0])) return false;
      if (top[0] === 'WITH' && !top.some((word) => ['SELECT', 'VALUES', 'TABLE'].includes(word))) {
        return false;
      }
      if (
        top[0] === 'EXPLAIN' &&
        !top.slice(1).some((word) => ['SELECT', 'WITH', 'VALUES', 'TABLE', 'SHOW'].includes(word))
      ) {
        return false;
      }
    }
    return true;
  }

  const REDIS_READ_COMMANDS = new Set([
    'GET', 'MGET', 'GETRANGE', 'STRLEN', 'EXISTS', 'TYPE', 'TTL', 'PTTL', 'EXPIRETIME',
    'PEXPIRETIME', 'KEYS', 'SCAN', 'HSCAN', 'SSCAN', 'ZSCAN', 'HGET', 'HMGET', 'HGETALL',
    'HKEYS', 'HVALS', 'HLEN', 'HEXISTS', 'HSTRLEN', 'HRANDFIELD', 'LRANGE', 'LLEN',
    'LINDEX', 'LPOS', 'SMEMBERS', 'SISMEMBER', 'SMISMEMBER', 'SCARD', 'SRANDMEMBER',
    'SDIFF', 'SINTER', 'SUNION', 'ZRANGE', 'ZREVRANGE', 'ZRANGEBYSCORE',
    'ZREVRANGEBYSCORE', 'ZRANGEBYLEX', 'ZREVRANGEBYLEX', 'ZRANK', 'ZREVRANK', 'ZSCORE',
    'ZMSCORE', 'ZCARD', 'ZCOUNT', 'ZLEXCOUNT', 'ZRANDMEMBER', 'ZDIFF', 'ZINTER', 'ZUNION',
    'XRANGE', 'XREVRANGE', 'XLEN', 'XINFO', 'XPENDING', 'XREAD', 'PFCOUNT', 'BITCOUNT',
    'BITPOS', 'BITFIELD_RO', 'GETBIT', 'DUMP', 'OBJECT', 'RANDOMKEY', 'DBSIZE', 'INFO',
    'TIME', 'ECHO', 'PING', 'LASTSAVE', 'ROLE', 'COMMAND', 'MEMORY'
  ]);

  function redisReadOnly(query: string) {
    const name = (splitRedisCommand(query)[0] ?? '').toUpperCase();
    return !name || REDIS_READ_COMMANDS.has(name);
  }

  function mongoHasWriteStage(value: unknown): boolean {
    if (Array.isArray(value)) return value.some(mongoHasWriteStage);
    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      if ('$out' in record || '$merge' in record) return true;
      return Object.values(record).some(mongoHasWriteStage);
    }
    return false;
  }

  function mongoReadOnly(query: string) {
    let value: unknown;
    try {
      value = JSON.parse(query);
    } catch {
      return true;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return true;
    const record = value as Record<string, unknown>;
    const operation = typeof record.operation === 'string' ? record.operation.toLowerCase() : '';
    if (['insertone', 'updatemany', 'deletemany'].includes(operation)) return false;
    if (operation === 'aggregate' && mongoHasWriteStage(record.pipeline)) return false;
    return true;
  }

  function ensureQueryReadOnly(profileId: unknown, query: string) {
    const profile = currentProfiles.find((item) => item.id === String(profileId));
    if (!profile?.readOnly) return;
    let allowed = true;
    if (profile.engine === 'redis') allowed = redisReadOnly(query);
    else if (profile.engine === 'mongodb') allowed = mongoReadOnly(query);
    else allowed = sqlReadOnly(query, String(profile.engine ?? ''));
    if (!allowed) throw readonlyError(READONLY_QUERY_ERROR);
  }

  function ensureScriptReadOnly(profileId: unknown, script: string) {
    const profile = currentProfiles.find((item) => item.id === String(profileId));
    if (!profile?.readOnly) return;
    if (!sqlReadOnly(script, String(profile.engine ?? ''))) {
      throw readonlyError(READONLY_SCRIPT_ERROR);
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

  const BLOCKING_REDIS = new Set([
    'SUBSCRIBE', 'PSUBSCRIBE', 'SSUBSCRIBE', 'MONITOR', 'BLPOP', 'BRPOP',
    'BZPOPMIN', 'BZPOPMAX', 'BLMOVE', 'BRPOPLPUSH', 'BLMPOP', 'BZMPOP',
    'WAIT', 'WAITAOF', 'SELECT'
  ]);

  function splitRedisCommand(query: string): string[] {
    const result: string[] = [];
    let current: string | null = null;
    let quote: string | null = null;
    let escaped = false;
    for (const ch of query) {
      if (quote) {
        if (escaped) {
          current = (current ?? '') + ch;
          escaped = false;
        } else if (quote === '"' && ch === '\\') {
          escaped = true;
        } else if (ch === quote) {
          quote = null;
        } else {
          current = (current ?? '') + ch;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        current ??= '';
      } else if (/\s/.test(ch)) {
        if (current !== null) {
          result.push(current);
          current = null;
        }
      } else {
        current = (current ?? '') + ch;
      }
    }
    if (current !== null) result.push(current);
    return result;
  }

  function validateTls(profile: Record<string, any>, passphrase: string | null) {
    if (profile.engine === 'sqlite' || profile.sslMode === 'disable') return;
    const ca = String(profile.tlsCaPath ?? '').trim();
    const cert = String(profile.tlsClientCertPath ?? '').trim();
    const key = String(profile.tlsClientKeyPath ?? '').trim();
    if (!!cert !== !!key) {
      throw {
        code: 'invalid',
        message: 'Selecciona el certificado de cliente y la clave privada de cliente juntos.',
        action: '',
        detail: ''
      };
    }
    for (const [path, label] of [
      [ca, 'el archivo de CA'],
      [cert, 'el archivo del certificado de cliente'],
      [key, 'el archivo de la clave privada']
    ] as const) {
      if (!path) continue;
      if (/missing|no-existe|inexistente/i.test(path)) {
        throw {
          code: 'invalid',
          message: `No existe o no se puede leer ${label}: ${path}`,
          action: '',
          detail: ''
        };
      }
    }
    if (key && key.includes('legacy')) {
      throw {
        code: 'invalid',
        message: 'No se pudo leer la clave privada cifrada; usa el formato PKCS#8 (ENCRYPTED PRIVATE KEY).',
        action: '',
        detail: ''
      };
    }
    if (key && key.includes('encrypted')) {
      if (!passphrase) {
        throw {
          code: 'invalid',
          message: 'La clave privada está cifrada; escribe la passphrase de la clave de cliente.',
          action: '',
          detail: ''
        };
      }
      if (passphrase !== 'nautilus-tls-test') {
        throw {
          code: 'invalid',
          message: 'No se pudo descifrar la clave privada; revisa la passphrase de la clave de cliente.',
          action: '',
          detail: ''
        };
      }
    }
  }

  const MOCK_SSH_FINGERPRINT = 'SHA256:MockFingerprintAbCdEf0123456789NautilusDB';
  function checkSshTrust(profile: Record<string, any> | undefined, trustedFingerprint: unknown) {
    const ssh = profile?.ssh;
    if (!ssh || profile?.engine === 'sqlite') return;
    const host = String(ssh.host ?? '').trim();
    if (!host) return;
    const port = Number(ssh.port ?? 22);
    if (host === 'changed.example') {
      throw {
        code: 'ssh-host-changed',
        message:
          'Clave del servidor SSH cambiada: La clave del servidor SSH no coincide con known_hosts.',
        action:
          'La clave registrada en known_hosts no coincide con la del servidor; verifica el servidor y resuelve la entrada manualmente antes de continuar.',
        detail: 'La clave del servidor SSH no coincide con known_hosts.',
        fingerprint: 'SHA256:ChangedFingerprint0123456789NautilusDB',
        host,
        port,
        algorithm: 'ssh-ed25519'
      };
    }
    if (host === 'unknown.example') {
      const trusted = typeof trustedFingerprint === 'string' ? trustedFingerprint.trim() : '';
      if (trusted !== MOCK_SSH_FINGERPRINT) {
        throw {
          code: 'ssh-host-unknown',
          message: 'Servidor SSH desconocido: El servidor SSH no está en known_hosts.',
          action:
            'Compara la huella SHA256 con el administrador del servidor y confirma solo si coincide para añadirla a ~/.ssh/known_hosts.',
          detail: 'El servidor SSH no está en known_hosts.',
          fingerprint: MOCK_SSH_FINGERPRINT,
          host,
          port,
          algorithm: 'ssh-ed25519'
        };
      }
    }
  }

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
      case 'connect': {
        const connectCalls = ((globalThis as any).__connectCalls ??= []) as {
          id: string;
          trustedFingerprint: string | null;
        }[];
        connectCalls.push({
          id: String(args.id),
          trustedFingerprint: args.trustedFingerprint ?? null
        });
        checkSshTrust(
          currentProfiles.find((p) => p.id === String(args.id)),
          args.trustedFingerprint
        );
        const connectFailures = Number((globalThis as any).__mockConnectFailures ?? 0);
        if (connectFailures > 0) {
          (globalThis as any).__mockConnectFailures = connectFailures - 1;
          throw networkError('connect: connection refused');
        }
        if (args.id === 'ios' || args.id === 'redis') return [];
        if (args.id === 'mongo') return mongoObjects;
        if (args.id === 'mysql') {
          const configured = String(currentProfiles.find((p) => p.id === 'mysql')?.database ?? 'billing');
          activeMysqlDatabase = configured in mysqlObjectsByDatabase ? configured : 'billing';
          return clone(mysqlObjectsByDatabase[activeMysqlDatabase]);
        }
        if (args.id === 'pg') {
          const configured = String(currentProfiles.find((p) => p.id === 'pg')?.database ?? 'shop');
          activePgDatabase = configured in pgObjectsByDatabase ? configured : 'shop';
          return clone(pgObjectsByDatabase[activePgDatabase]);
        }
        if (
          args.id === 'sqlite' ||
          currentProfiles.find((p) => p.id === String(args.id))?.engine === 'sqlite'
        ) {
          return clone(sqliteObjects);
        }
        return clone(pgObjects);
      }
      case 'disconnect':
        return null;
      case 'list_databases':
        if (args.id === 'pg') return clone(pgDatabases);
        if (args.id === 'mysql') return clone(mysqlDatabases);
        return [];
      case 'list_schemas':
        return mockSchemas(String(args.id));
      case 'list_objects': {
        const calls = ((globalThis as any).__listObjectsCalls ??= []) as {
          id: string;
          schema: string | null;
        }[];
        const schema = args.schema === undefined || args.schema === null ? null : String(args.schema);
        calls.push({ id: String(args.id), schema });
        return mockObjects(String(args.id), schema);
      }
      case 'describe_object': {
        const calls = ((globalThis as any).__describeObjectCalls ??= []) as {
          id: string;
          schema: string;
          name: string;
        }[];
        calls.push({
          id: String(args.id),
          schema: String(args.schema),
          name: String(args.name)
        });
        return clone(
          buildObjectDetail(String(args.id), String(args.schema), String(args.name))
        );
      }
      case 'select_database': {
        const database = String(args.database ?? '').trim();
        if (!database) {
          throw { code: 'invalid', message: 'Selecciona una base de datos.', action: '', detail: '' };
        }
        if (args.id !== 'pg' && args.id !== 'mysql') {
          throw {
            code: 'invalid',
            message: 'Este motor no permite cambiar la base de datos.',
            action: '',
            detail: ''
          };
        }
        const calls = ((globalThis as any).__databaseSelectCalls ??= []) as {
          id: string;
          database: string;
        }[];
        if (args.id === 'pg') {
          if (!(database in pgObjectsByDatabase)) {
            throw {
              code: 'invalid',
              message: `La base de datos no existe: ${database}.`,
              action: '',
              detail: ''
            };
          }
          activePgDatabase = database;
          calls.push({ id: String(args.id), database });
          return clone(pgObjectsByDatabase[database]);
        }
        if (!(database in mysqlObjectsByDatabase)) {
          throw {
            code: 'invalid',
            message: `La base de datos no existe: ${database}.`,
            action: '',
            detail: ''
          };
        }
        activeMysqlDatabase = database;
        calls.push({ id: String(args.id), database });
        return clone(mysqlObjectsByDatabase[database]);
      }
      case 'default_query': {
        if (args.id === 'mongo') {
          return `{\n  "operation": "find",\n  "database": "shop",\n  "collection": "${args.name}",\n  "filter": {}\n}`;
        }
        if (args.id === 'redis') {
          const key = String(args.name ?? '');
          const type = redisType(currentRedis(), key);
          const quoted = `"${key.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
          if (type === 'hash') return `HGETALL ${quoted}`;
          if (type === 'list') return `LRANGE ${quoted} 0 -1`;
          if (type === 'set') return `SMEMBERS ${quoted}`;
          if (type === 'zset') return `ZRANGE ${quoted} 0 -1 WITHSCORES`;
          if (type === 'stream') return `XRANGE ${quoted} - + COUNT 100`;
          return `GET ${quoted}`;
        }
        const profile = currentProfiles.find((item) => item.id === String(args.id));
        const engine = String(profile?.engine ?? 'postgresql');
        const schema = String(args.schema ?? '');
        const name = String(args.name ?? '');
        if (engine === 'mariadb') {
          const quote = (value: string) => value.replace(/`/g, '``');
          return `SELECT * FROM \`${quote(schema)}\`.\`${quote(name)}\`;`;
        }
        if (engine === 'sqlite') {
          return `SELECT * FROM "${name.replace(/"/g, '""')}";`;
        }
        const quote = (value: string) => value.replace(/"/g, '""');
        return `SELECT * FROM "${quote(schema)}"."${quote(name)}";`;
      }
      case 'redis_scan': {
        const db = currentRedis();
        const cursorText = String(args.cursor ?? '0').trim();
        const cursor = cursorText === '' ? 0 : Number(cursorText);
        if (!Number.isInteger(cursor) || cursor < 0) {
          throw {
            code: 'invalid',
            message: 'Cursor de SCAN no válido.',
            action: '',
            detail: ''
          };
        }
        if (cursorText !== '' && !/^\d+$/.test(cursorText)) {
          throw {
            code: 'invalid',
            message: 'Cursor de SCAN no válido.',
            action: '',
            detail: ''
          };
        }
        const count = Math.min(1000, Math.max(1, Number(args.count ?? 200) || 200));
        const search = String(args.search ?? '').trim().toLowerCase();
        const matched = redisKeys(db).filter((key) =>
          search ? key.toLowerCase().includes(search) : true
        );
        const keys = matched.slice(cursor, cursor + count);
        const next = cursor + count < matched.length ? cursor + count : 0;
        const calls = ((globalThis as any).__redisScanCalls ??= []) as Record<string, any>[];
        calls.push({
          id: args.id,
          cursor: cursorText || '0',
          search: String(args.search ?? ''),
          count,
          database: redisDbIndex,
          returned: keys.length
        });
        return {
          keys: clone(keys),
          cursor: String(next),
          hasMore: next !== 0,
          database: redisDbIndex
        };
      }
      case 'redis_select_database': {
        const db = Number(args.db);
        if (!Number.isInteger(db) || db < 0) {
          throw {
            code: 'invalid',
            message: 'La base de Redis debe ser un número positivo.',
            action: '',
            detail: ''
          };
        }
        redisDbIndex = db;
        if (!redisDbs[db]) redisDbs[db] = emptyRedisDb();
        const calls = ((globalThis as any).__redisSelectCalls ??= []) as Record<string, any>[];
        calls.push({ id: args.id, db });
        return null;
      }
      case 'cancel_query': {
        const queryId = String(args.queryId ?? '');
        const pending = pendingQueries.get(queryId);
        const cancelCalls = ((globalThis as any).__cancelCalls ??= []) as {
          queryId: string;
          found: boolean;
        }[];
        cancelCalls.push({ queryId, found: !!pending });
        if (!pending) return false;
        pendingQueries.delete(queryId);
        if (pending.timer) clearTimeout(pending.timer);
        pending.reject(cancelledError());
        return true;
      }
      case 'execute_query': {
        const query = String(args.query ?? '');
        const queryId = String(args.queryId ?? `mock-query-${++querySeq}`);
        const calls = ((globalThis as any).__queryCalls ??= []) as {
          query: string;
          page: number;
          pageSize: number;
          timeoutSecs: number;
          queryId: string;
        }[];
        const timeoutSecs = Number(args.timeoutSecs ?? 60);
        if (!args.__multiChild) {
          calls.push({
            query,
            page: Number(args.page ?? 0),
            pageSize: Number(args.pageSize ?? 500),
            timeoutSecs,
            queryId
          });
        }
        const networkDrop = (globalThis as any).__mockQueryNetworkFailure;
        if (networkDrop) {
          if (typeof networkDrop === 'number' && networkDrop > 1) {
            (globalThis as any).__mockQueryNetworkFailure = networkDrop - 1;
          } else {
            (globalThis as any).__mockQueryNetworkFailure = 0;
          }
          throw networkError();
        }
        ensureQueryReadOnly(args.id, query);
        if (/timeout/i.test(query)) {
          throw {
            code: 'timeout',
            message: `La consulta superó los ${timeoutSecs} segundos.`,
            action: '',
            detail: ''
          };
        }
        const holdFlag = (globalThis as any).__mockQueryHold;
        const holdRequested = typeof holdFlag === 'number' ? holdFlag > 0 : !!holdFlag;
        if (typeof holdFlag === 'number' && holdFlag > 0) {
          (globalThis as any).__mockQueryHold = holdFlag - 1;
        }
        if (holdRequested || /pg_sleep|\bsleep\s*\(|\bslow\b/i.test(query)) {
          return await new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              pendingQueries.delete(queryId);
              reject({
                code: 'timeout',
                message: `La consulta superó los ${timeoutSecs} segundos.`,
                action: '',
                detail: ''
              });
            }, Math.max(1, timeoutSecs) * 1000);
            pendingQueries.set(queryId, { reject, timer });
          });
        }
        if (query.includes('fail')) {
          throw {
            code: 'auth',
            message: 'Fallo de autenticación',
            action: 'Revisa el usuario y la contraseña del perfil.',
            detail: 'Contraseña incorrecta'
          };
        }
        if (/^\s*\{/.test(query)) {
          return runMockMongoQuery(query, args, String(args.id));
        }
        const redisArgs = splitRedisCommand(query);
        const redisName = (redisArgs[0] ?? '').toUpperCase();
        const redisRest = redisArgs.slice(1);
        const redisProfile = String(args.id) === 'redis';
        const redisCommands = new Set([
          'GET', 'SET', 'INCR', 'DECR', 'EXPIRE', 'DEL', 'UNLINK', 'HGETALL', 'HGET',
          'HSET', 'HDEL', 'LRANGE', 'LPUSH', 'RPUSH', 'SMEMBERS', 'SADD', 'SREM',
          'ZRANGE', 'ZADD', 'ZREM', 'XRANGE', 'XADD', 'XLEN', 'TYPE', 'PING', 'SCAN',
          'SELECT', 'SUBSCRIBE', 'PSUBSCRIBE', 'MONITOR', 'BLPOP', 'BRPOP', 'BZPOPMIN',
          'BZPOPMAX', 'WAIT', 'XREAD', 'XREADGROUP', 'EXISTS', 'TTL', 'STRLEN'
        ]);
        const isRedisQuery =
          redisName !== '' &&
          redisCommands.has(redisName) &&
          (redisProfile || redisName !== 'SELECT');
        if (isRedisQuery) {
          const blocked =
            BLOCKING_REDIS.has(redisName) ||
            ((redisName === 'XREAD' || redisName === 'XREADGROUP') &&
              redisRest.some((arg) => arg.toUpperCase() === 'BLOCK'));
          if (blocked) {
            throw {
              code: 'invalid',
              message: `${redisName} no está permitido en el editor.`,
              action: '',
              detail: ''
            };
          }
          const db = currentRedis();
          const key = redisRest[0] ?? '';
          const edit = (kind: string) => ({ engine: 'redis', key, kind });
          const documentsResult = (documents: unknown[], editValue: unknown = null) => ({
            type: 'documents',
            documents: clone(documents),
            hasMore: false,
            edit: editValue
          });
          if (redisName === 'PING') return documentsResult(['PONG']);
          if (redisName === 'TYPE') {
            return documentsResult([redisType(db, key)], edit(redisType(db, key)));
          }
          if (redisName === 'GET') {
            if (!redisProfile && key === 'session:42') {
              return documentsResult(
                [
                  {
                    key: 'session:42',
                    value: 'abc',
                    nested: { activo: true, intentos: 2, etiquetas: ['web', 'movil'] }
                  }
                ],
                edit('string')
              );
            }
            const exists = Object.prototype.hasOwnProperty.call(db.strings, key);
            return documentsResult(
              exists ? [db.strings[key]] : [],
              edit(exists ? 'string' : 'none')
            );
          }
          if (redisName === 'SET') {
            deleteRedisKey(db, key);
            db.strings[key] = redisRest[1] ?? '';
            return documentsResult(['OK']);
          }
          if (redisName === 'INCR' || redisName === 'DECR') {
            const current = Number.parseInt(db.strings[key] ?? '0', 10) || 0;
            const next = redisName === 'INCR' ? current + 1 : current - 1;
            db.strings[key] = String(next);
            return documentsResult([next]);
          }
          if (redisName === 'EXPIRE') {
            return documentsResult([db.strings[key] !== undefined || redisType(db, key) !== 'none' ? 1 : 0]);
          }
          if (redisName === 'DEL' || redisName === 'UNLINK') {
            let removed = 0;
            for (const target of redisRest) if (deleteRedisKey(db, target)) removed += 1;
            return documentsResult([removed]);
          }
          if (redisName === 'HGETALL') {
            const exists = Object.prototype.hasOwnProperty.call(db.hashes, key);
            const hash = db.hashes[key] ?? {};
            return documentsResult(
              Object.entries(hash).flatMap(([field, value]) => [field, value]),
              edit(exists ? 'hash' : 'none')
            );
          }
          if (redisName === 'HGET') {
            const field = redisRest[1] ?? '';
            const exists = Object.prototype.hasOwnProperty.call(db.hashes, key);
            const hash = db.hashes[key] ?? {};
            return documentsResult(
              field in hash ? [hash[field]] : [],
              edit(exists ? 'hash' : 'none')
            );
          }
          if (redisName === 'HSET') {
            const field = redisRest[1] ?? '';
            if (!field) {
              throw { code: 'invalid', message: 'Indica el campo del hash.', action: '', detail: '' };
            }
            db.hashes[key] = { ...(db.hashes[key] ?? {}), [field]: redisRest[2] ?? '' };
            return documentsResult([1]);
          }
          if (redisName === 'HDEL') {
            const field = redisRest[1] ?? '';
            const hash = db.hashes[key];
            if (!hash || !(field in hash)) return documentsResult([0]);
            const next = { ...hash };
            delete next[field];
            db.hashes[key] = next;
            return documentsResult([1]);
          }
          if (redisName === 'LRANGE') {
            const exists = Object.prototype.hasOwnProperty.call(db.lists, key);
            const list = db.lists[key] ?? [];
            const start = Number(redisRest[1] ?? 0);
            const stop = Number(redisRest[2] ?? -1);
            const from = start < 0 ? Math.max(0, list.length + start) : Math.min(list.length, start);
            const to = stop < 0 ? list.length + stop : Math.min(list.length - 1, stop);
            const slice = from <= to && from < list.length ? list.slice(from, to + 1) : [];
            return documentsResult(slice, edit(exists ? 'list' : 'none'));
          }
          if (redisName === 'LPUSH' || redisName === 'RPUSH') {
            const values = redisRest.slice(1);
            const list = db.lists[key] ?? [];
            const next = redisName === 'LPUSH' ? [...values.reverse(), ...list] : [...list, ...values];
            db.lists[key] = next;
            return documentsResult([next.length]);
          }
          if (redisName === 'SMEMBERS') {
            const exists = Object.prototype.hasOwnProperty.call(db.sets, key);
            return documentsResult([...(db.sets[key] ?? [])], edit(exists ? 'set' : 'none'));
          }
          if (redisName === 'SADD') {
            const set = new Set(db.sets[key] ?? []);
            let added = 0;
            for (const member of redisRest.slice(1)) {
              if (!set.has(member)) {
                set.add(member);
                added += 1;
              }
            }
            db.sets[key] = [...set];
            return documentsResult([added]);
          }
          if (redisName === 'SREM') {
            const set = new Set(db.sets[key] ?? []);
            let removed = 0;
            for (const member of redisRest.slice(1)) {
              if (set.delete(member)) removed += 1;
            }
            db.sets[key] = [...set];
            return documentsResult([removed]);
          }
          if (redisName === 'ZRANGE') {
            const exists = Object.prototype.hasOwnProperty.call(db.zsets, key);
            const zset = db.zsets[key] ?? {};
            const entries = Object.entries(zset).sort(
              (a, b) => a[1] - b[1] || a[0].localeCompare(b[0])
            );
            const start = Number(redisRest[1] ?? 0);
            const stop = Number(redisRest[2] ?? -1);
            const from = start < 0 ? Math.max(0, entries.length + start) : Math.min(entries.length, start);
            const to = stop < 0 ? entries.length + stop : Math.min(entries.length - 1, stop);
            const slice = from <= to && from < entries.length ? entries.slice(from, to + 1) : [];
            const withScores = redisRest.some((arg) => arg.toUpperCase() === 'WITHSCORES');
            const documents = withScores
              ? slice.flatMap(([member, score]) => [member, String(score)])
              : slice.map(([member]) => member);
            return documentsResult(documents, edit(exists ? 'zset' : 'none'));
          }
          if (redisName === 'ZADD') {
            const zset = { ...(db.zsets[key] ?? {}) };
            let added = 0;
            for (let i = 1; i + 1 < redisRest.length; i += 2) {
              const score = Number(redisRest[i]);
              const member = redisRest[i + 1];
              if (!(member in zset)) added += 1;
              zset[member] = Number.isFinite(score) ? score : 0;
            }
            db.zsets[key] = zset;
            return documentsResult([added]);
          }
          if (redisName === 'ZREM') {
            const zset = { ...(db.zsets[key] ?? {}) };
            let removed = 0;
            for (const member of redisRest.slice(1)) {
              if (member in zset) {
                delete zset[member];
                removed += 1;
              }
            }
            db.zsets[key] = zset;
            return documentsResult([removed]);
          }
          if (redisName === 'XRANGE') {
            const exists = Object.prototype.hasOwnProperty.call(db.streams, key);
            const entries = db.streams[key] ?? [];
            let result = [...entries];
            const countIndex = redisRest.findIndex((arg) => arg.toUpperCase() === 'COUNT');
            if (countIndex >= 0) {
              const limit = Number(redisRest[countIndex + 1]);
              if (Number.isFinite(limit) && limit >= 0) result = result.slice(0, limit);
            }
            return documentsResult(result, edit(exists ? 'stream' : 'none'));
          }
          if (redisName === 'XLEN') {
            const exists = Object.prototype.hasOwnProperty.call(db.streams, key);
            return documentsResult([(db.streams[key] ?? []).length], edit(exists ? 'stream' : 'none'));
          }
          if (redisName === 'XADD') {
            const entries = [...(db.streams[key] ?? [])];
            let id = redisRest[1] ?? '*';
            if (id === '*') id = `${Date.now()}-${entries.length}`;
            entries.push([id, redisRest.slice(2)]);
            db.streams[key] = entries;
            return documentsResult([id]);
          }
          if (redisName === 'EXISTS') {
            return documentsResult([redisType(db, key) === 'none' ? 0 : 1]);
          }
          if (redisName === 'STRLEN') {
            return documentsResult([(db.strings[key] ?? '').length]);
          }
          if (redisName === 'TTL') {
            return documentsResult([redisType(db, key) === 'none' ? -2 : -1]);
          }
          if (redisName === 'SCAN') {
            const all = redisKeys(db);
            return documentsResult([0, all.slice(0, 100)]);
          }
          throw {
            code: 'invalid',
            message: `Redis: ERR unknown command '${redisName}'`,
            action: '',
            detail: ''
          };
        }
        if (Number(args.page ?? 0) === 0 && !args.__multiChild) {
          const statements = splitSqlStatements(query);
          if (statements.length > 1) {
            const results = [];
            for (const statement of statements) {
              results.push(
                await invoke('execute_query', {
                  ...args,
                  query: statement,
                  page: 0,
                  __multiChild: true
                })
              );
            }
            return { type: 'multi', results };
          }
        }
        if (/grid_sample/i.test(query)) {
          const longDetail =
            'Línea 1 con "comillas", coma y salto\n' + 'x'.repeat(340) + ' FIN';
          return {
            type: 'table',
            columns: [
              { name: 'id', typeName: 'bigint', kind: 'number' },
              { name: 'nombre', typeName: 'text', kind: 'text' },
              { name: 'detalle', typeName: 'text', kind: 'text' },
              { name: 'activo', typeName: 'boolean', kind: 'bool' },
              { name: 'creado', typeName: 'timestamptz', kind: 'date' },
              { name: 'payload', typeName: 'bytea', kind: 'binary' },
              { name: 'meta', typeName: 'jsonb', kind: 'json' }
            ],
            rows: [
              [
                { kind: 'number', value: '10' },
                { kind: 'text', value: 'Ana "la jefa"' },
                { kind: 'text', value: longDetail },
                { kind: 'bool', value: true },
                { kind: 'date', value: '2026-12-30T12:34:56+00:00' },
                { kind: 'binary', base64: '/wD+', length: 3 },
                {
                  kind: 'json',
                  value:
                    '{"n":9007199254740993,"activo":true,"texto":"a,b","nulos":{"x":null}}'
                }
              ],
              [
                { kind: 'number', value: '2' },
                { kind: 'text', value: 'Luis' },
                { kind: 'text', value: '' },
                { kind: 'bool', value: false },
                { kind: 'date', value: '2026-12-29T00:00:00+00:00' },
                { kind: 'binary', base64: '', length: 0 },
                { kind: 'json', value: '{"vacio":true}' }
              ],
              [
                { kind: 'number', value: '100' },
                { kind: 'text', value: 'Ángela' },
                { kind: 'text', value: "O'Brien" },
                { kind: 'null' },
                { kind: 'null' },
                { kind: 'null' },
                { kind: 'null' }
              ],
              [
                { kind: 'number', value: '3' },
                { kind: 'text', value: 'Zoe' },
                { kind: 'null' },
                { kind: 'bool', value: true },
                { kind: 'date', value: '2026-12-31T23:59:59+00:00' },
                { kind: 'binary', base64: 'AQID', length: 3 },
                { kind: 'json', value: '{roto' }
              ]
            ],
            affected: 0,
            hasMore: false,
            edit: null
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
        if (/^\s*select\s+';'\s+(?:as\s+)?sep\b/i.test(query)) {
          return {
            type: 'table',
            columns: [{ name: 'sep', typeName: 'text', kind: 'text' }],
            rows: [[{ kind: 'text', value: ';' }]],
            affected: 0,
            hasMore: false,
            edit: null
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
        if (activePgDatabase === 'warehouse' && /\bshipments\b/i.test(query)) {
          return {
            type: 'table',
            columns: [
              { name: 'id', typeName: 'bigint', kind: 'number' },
              { name: 'destino', typeName: 'text', kind: 'text' },
              { name: 'estado', typeName: 'text', kind: 'text' }
            ],
            rows: [
              [
                { kind: 'number', value: '1' },
                { kind: 'text', value: 'Lima' },
                { kind: 'text', value: 'en ruta' }
              ],
              [
                { kind: 'number', value: '2' },
                { kind: 'text', value: 'Quito' },
                { kind: 'null' }
              ]
            ],
            affected: 0,
            hasMore: false,
            edit: null
          };
        }
        if (activePgDatabase === 'warehouse' && /(monthly_sales|sales_summary)/i.test(query)) {
          return {
            type: 'table',
            columns: [
              { name: 'mes', typeName: 'text', kind: 'text' },
              { name: 'total', typeName: 'numeric', kind: 'number' }
            ],
            rows: [
              [
                { kind: 'text', value: '2026-11' },
                { kind: 'number', value: '340.5' }
              ],
              [
                { kind: 'text', value: '2026-12' },
                { kind: 'number', value: '410' }
              ]
            ],
            affected: 0,
            hasMore: false,
            edit: null
          };
        }
        if (args.id === 'mysql' && /\bold_invoices\b/i.test(query)) {
          return {
            type: 'table',
            columns: [
              { name: 'id', typeName: 'bigint', kind: 'number' },
              { name: 'cliente', typeName: 'text', kind: 'text' },
              { name: 'total', typeName: 'numeric', kind: 'number' }
            ],
            rows: [
              [
                { kind: 'number', value: '10' },
                { kind: 'text', value: 'Marta' },
                { kind: 'number', value: '95' }
              ]
            ],
            affected: 0,
            hasMore: false,
            edit: null
          };
        }
        if (args.id === 'mysql' && /pending_balance/i.test(query)) {
          return {
            type: 'table',
            columns: [
              { name: 'cliente', typeName: 'text', kind: 'text' },
              { name: 'saldo', typeName: 'numeric', kind: 'number' }
            ],
            rows: [[{ kind: 'text', value: 'Ana' }, { kind: 'number', value: '25' }]],
            affected: 0,
            hasMore: false,
            edit: null
          };
        }
        if (args.id === 'mysql' && /\binvoices\b/i.test(query)) {
          return {
            type: 'table',
            columns: [
              { name: 'id', typeName: 'bigint', kind: 'number' },
              { name: 'cliente', typeName: 'text', kind: 'text' },
              { name: 'total', typeName: 'numeric', kind: 'number' }
            ],
            rows: [
              [
                { kind: 'number', value: '1' },
                { kind: 'text', value: 'Ana' },
                { kind: 'number', value: '120' }
              ]
            ],
            affected: 0,
            hasMore: false,
            edit: null
          };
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
        mongoWritableDocs(String(args.database ?? 'shop'), String(args.collection ?? 'pedidos')).push(
          document
        );
        return { affected: 1 };
      }
      case 'update_document': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const document = JSON.parse(String(args.document ?? '{}'));
        delete document._id;
        const docs = mongoWritableDocs(
          String(args.database ?? 'shop'),
          String(args.collection ?? 'pedidos')
        );
        const index = docs.findIndex(
          (doc) => JSON.stringify(doc._id) === String(args.documentId)
        );
        if (index < 0) return { affected: 0 };
        docs[index] = { ...docs[index], ...document, _id: docs[index]._id };
        return { affected: 1 };
      }
      case 'delete_document': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const docs = mongoWritableDocs(
          String(args.database ?? 'shop'),
          String(args.collection ?? 'pedidos')
        );
        const index = docs.findIndex(
          (doc) => JSON.stringify(doc._id) === String(args.documentId)
        );
        if (index < 0) return { affected: 0 };
        docs.splice(index, 1);
        return { affected: 1 };
      }
      case 'redis_edit': {
        ensureWritable(args.id);
        recordEdit(command, args);
        failEdit();
        const db = currentRedis();
        const key = String(args.key ?? '');
        const action = String(args.action ?? '');
        const field = args.field ? String(args.field) : '';
        const value = args.value;
        if (!key) {
          throw { code: 'invalid', message: 'Indica la clave a editar.', action: '', detail: '' };
        }
        if (action === 'set') {
          deleteRedisKey(db, key);
          db.strings[key] = cellText(value);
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
          db.hashes[key] = { ...(db.hashes[key] ?? {}), [field]: cellText(value) };
          return { affected: 1 };
        }
        if (action === 'hdel') {
          if (!field || !db.hashes[key] || !(field in db.hashes[key])) {
            return { affected: 0 };
          }
          const next = { ...db.hashes[key] };
          delete next[field];
          db.hashes[key] = next;
          return { affected: 1 };
        }
        if (action === 'del') {
          return { affected: deleteRedisKey(db, key) ? 1 : 0 };
        }
        throw new Error(`Acción Redis no simulada: ${action}`);
      }
      case 'duplicate_profile': {
        const source = currentProfiles.find((profile) => profile.id === String(args.id));
        if (!source) throw invalidError('El perfil ya no existe.');
        duplicateSeq += 1;
        const copy = normalizeProfile({
          ...source,
          id: `copy-${duplicateSeq}`,
          name: uniqueProfileName(String(source.name), currentProfiles, 'copia'),
          order: nextProfileOrder(currentProfiles)
        });
        const duplicateCalls = ((globalThis as any).__duplicateCalls ??= []) as Record<string, any>[];
        duplicateCalls.push({ sourceId: source.id, copyId: copy.id });
        currentProfiles = [...currentProfiles, copy];
        return clone(copy);
      }
      case 'export_profiles': {
        const document = {
          format: 'nautilusdb-profiles',
          version: 1,
          exportedAt: new Date().toISOString(),
          profiles: clone(currentProfiles)
        };
        return JSON.stringify(document, null, 2);
      }
      case 'preview_profile_import': {
        const document = parseProfileExport(String(args.contents ?? ''));
        const entries = document.profiles.map((profile: Record<string, any>) => ({
          profile: clone(profile),
          conflict: profileConflict(currentProfiles, profile)
        }));
        return {
          format: document.format,
          version: document.version,
          exportedAt: document.exportedAt,
          profiles: entries,
          conflicts: entries.filter((entry) => entry.conflict).length
        };
      }
      case 'import_profiles': {
        const document = parseProfileExport(String(args.contents ?? ''));
        const strategy = String(args.strategy ?? '').trim().toLowerCase();
        if (!['skip', 'replace', 'rename'].includes(strategy)) {
          throw invalidError(`Estrategia de importación no admitida: "${strategy}".`);
        }
        let working = clone(currentProfiles);
        let added = 0;
        let replaced = 0;
        let renamed = 0;
        let skipped = 0;
        for (const incoming of document.profiles as Record<string, any>[]) {
          const conflict = profileConflict(working, incoming);
          if (strategy === 'skip' && conflict) {
            skipped += 1;
            continue;
          }
          if (strategy === 'replace') {
            if (conflict) {
              const index = working.findIndex((profile) => profile.id === conflict.existingId);
              const replacement = clone(incoming);
              if (conflict.kind === 'name') replacement.id = working[index].id;
              working[index] = replacement;
              replaced += 1;
            } else {
              const copy = clone(incoming);
              if (!copy.id) copy.id = freshImportId(working);
              working.push(copy);
              added += 1;
            }
            continue;
          }
          if (strategy === 'rename' && conflict) {
            const copy = clone(incoming);
            copy.id = freshImportId(working);
            copy.name = uniqueProfileName(String(incoming.name), working, 'importada');
            working.push(copy);
            renamed += 1;
            continue;
          }
          const copy = clone(incoming);
          if (!copy.id) copy.id = freshImportId(working);
          working.push(copy);
          added += 1;
        }
        const closed: string[] = [];
        for (const old of currentProfiles) {
          const updated = working.find((profile) => profile.id === old.id);
          if (!updated || !connectionMatches(old, updated)) closed.push(old.id);
        }
        const storedPass = ((globalThis as any).__tlsPassphrases ??= {}) as Record<string, string>;
        for (const id of closed) delete storedPass[id];
        if (closed.length) {
          const closedCalls = ((globalThis as any).__closedConnections ??= []) as string[];
          closedCalls.push(...closed);
        }
        currentProfiles = working;
        return {
          added,
          replaced,
          renamed,
          skipped,
          profiles: clone(working)
        };
      }
      case 'save_profile': {
        const profile = normalizeProfile({
          ...args.profile,
          id: args.profile.id || `new-${currentProfiles.length + 1}`
        });
        validateProfileMeta(profile);
        const storedPass = ((globalThis as any).__tlsPassphrases ??= {}) as Record<string, string>;
        const passphrase = args.tlsKeyPassphrase ?? storedPass[profile.id] ?? null;
        validateTls(profile, passphrase);
        if (profile.tlsClientKeyPath && profile.tlsClientKeyPath.includes('encrypted')) {
          storedPass[profile.id] = args.tlsKeyPassphrase ?? '';
        } else {
          storedPass[profile.id] = '';
        }
        const calls = ((globalThis as any).__profileCalls ??= []) as Record<string, any>[];
        calls.push({
          command: 'save_profile',
          id: profile.id,
          password: args.password ?? null,
          sshSecret: args.sshSecret ?? null,
          tlsKeyPassphrase: args.tlsKeyPassphrase ?? null,
          profile: clone(profile)
        });
        const index = currentProfiles.findIndex((p) => p.id === profile.id);
        currentProfiles =
          index >= 0
            ? currentProfiles.map((p, i) => (i === index ? { ...p, ...profile } : p))
            : [...currentProfiles, profile];
        return profile;
      }
      case 'delete_profile': {
        delete (((globalThis as any).__tlsPassphrases ??= {}) as Record<string, string>)[args.id];
        currentProfiles = currentProfiles.filter((p) => p.id !== args.id);
        return null;
      }
      case 'test_connection': {
        const calls = ((globalThis as any).__profileCalls ??= []) as Record<string, any>[];
        calls.push({
          command: 'test_connection',
          id: args.profile?.id ?? null,
          password: args.password ?? null,
          sshSecret: args.sshSecret ?? null,
          tlsKeyPassphrase: args.tlsKeyPassphrase ?? null,
          trustedFingerprint: args.trustedFingerprint ?? null,
          profile: clone(args.profile)
        });
        if (args.profile?.name === 'Falla') {
          throw {
            code: 'network',
            message: 'No se pudo conectar',
            action: 'Comprueba que el servidor esté accesible.',
            detail: 'Conexión rechazada'
          };
        }
        checkSshTrust(args.profile, args.trustedFingerprint);
        const storedPass = ((globalThis as any).__tlsPassphrases ??= {}) as Record<string, string>;
        const passphrase = args.tlsKeyPassphrase ?? storedPass[args.profile?.id ?? ''] ?? null;
        validateTls(args.profile ?? {}, passphrase);
        return null;
      }
      case 'import_sql': {
        const path = String(args.path ?? '');
        const files = {
          ...(options.importFiles ?? {}),
          ...((globalThis as any).__importFiles as Record<string, string> | undefined)
        };
        ensureScriptReadOnly(args.id, files[path] ?? '');
        return 7;
      }
      case 'read_import_file': {
        const path = String(args.path);
        const files = {
          ...(options.importFiles ?? {}),
          ...((globalThis as any).__importFiles as Record<string, string> | undefined)
        };
        if (path in files) return files[path];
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
        if (args.table === 'order_summary') {
          return viewColumns.map((column) => ({ ...column }));
        }
        if (args.table === 'daily_revenue') {
          return noPkColumns.map((column) => ({ ...column }));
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
        const importingProfile = currentProfiles.find((item) => item.id === String(args.id));
        if (importingProfile?.readOnly) {
          throw readonlyError('El perfil está en modo solo lectura; no se pueden importar filas.');
        }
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
      case 'plugin:dialog|open': {
        const title = String(args.options?.title ?? '');
        if (options.openPaths) {
          const match = Object.keys(options.openPaths).find((needle) => title.includes(needle));
          if (match) return options.openPaths[match];
        }
        return options.openPath ?? null;
      }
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
