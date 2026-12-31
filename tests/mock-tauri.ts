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
        return args.id === 'ios' || args.id === 'redis'
          ? []
          : args.id === 'mongo'
            ? mongoObjects
            : pgObjects;
      case 'disconnect':
        return null;
      case 'default_query': {
        if (args.id === 'mongo') {
          return `{\n  "database": "shop",\n  "collection": "${args.name}"\n}`;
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
        const prefix = ['public', 'main'].includes(args.schema) ? '' : `${args.schema}.`;
        return `SELECT * FROM ${prefix}${args.name};`;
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
