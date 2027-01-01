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
      if (text.startsWith('/*')) {
        const end = text.indexOf('*/', 2);
        if (end < 0) return true;
        text = text.slice(end + 2);
        continue;
      }
      return false;
    }
  }

  function splitSqlStatements(query: string): string[] {
    const statements: string[] = [];
    let start = 0;
    let i = 0;
    while (i < query.length) {
      const ch = query[i];
      if (ch === "'" || ch === '"' || ch === '`') {
        i += 1;
        while (i < query.length) {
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
      if (ch === '-' && query[i + 1] === '-') {
        i += 2;
        while (i < query.length && query[i] !== '\n') i += 1;
        continue;
      }
      if (ch === '/' && query[i + 1] === '*') {
        i += 2;
        while (i < query.length && !(query[i] === '*' && query[i + 1] === '/')) i += 1;
        i = i + 1 < query.length ? i + 2 : query.length;
        continue;
      }
      if (ch === ';') {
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
      tlsCaPath: '',
      tlsClientCertPath: '',
      tlsClientKeyPath: '',
      tlsVerifyHostname: true,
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
      tlsCaPath: '',
      tlsClientCertPath: '',
      tlsClientKeyPath: '',
      tlsVerifyHostname: true,
      ssh: null,
      readOnly: false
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
      readOnly: false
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
        return clone(pgObjects);
      }
      case 'disconnect':
        return null;
      case 'list_databases':
        if (args.id === 'pg') return clone(pgDatabases);
        if (args.id === 'mysql') return clone(mysqlDatabases);
        return [];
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
      case 'execute_query': {
        const query = String(args.query ?? '');
        const calls = ((globalThis as any).__queryCalls ??= []) as {
          query: string;
          page: number;
          pageSize: number;
          timeoutSecs: number;
        }[];
        const timeoutSecs = Number(args.timeoutSecs ?? 60);
        if (!args.__multiChild) {
          calls.push({
            query,
            page: Number(args.page ?? 0),
            pageSize: Number(args.pageSize ?? 500),
            timeoutSecs
          });
        }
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
      case 'save_profile': {
        const profile = { ...args.profile, id: args.profile.id || `new-${currentProfiles.length + 1}` };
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
