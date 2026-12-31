export interface MockOptions {
  delays?: Record<string, number>;
  openPath?: string | null;
  savePath?: string | null;
  totalRows?: number;
}

/**
 * Se ejecuta dentro de la página antes de cargar la app. Simula los comandos
 * Tauri usados por la interfaz para poder probar sin binario nativo.
 */
export function mockTauri(options: MockOptions = {}) {
  const delays = options.delays ?? {};
  const profiles = [
    {
      id: 'pg',
      name: 'Tienda',
      engine: 'postgresql',
      host: 'localhost',
      port: 5432,
      database: 'shop',
      user: 'postgres',
      sslMode: 'prefer',
      ssh: null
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
      ssh: null
    }
  ];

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

  let currentProfiles = [...profiles];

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
        return args.id === 'ios' ? [] : args.id === 'redis' ? redisObjects : pgObjects;
      case 'disconnect':
        return null;
      case 'default_query': {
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
            hasMore: false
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
        if (/^\s*(insert|update|delete|drop|truncate)\b/i.test(query)) {
          return { type: 'table', columns: [], rows: [], affected: 3, hasMore: false };
        }
        const page = Number(args.page ?? 0);
        const pageSize = Number(args.pageSize ?? 500);
        const total = options.totalRows ?? 150;
        const offset = page * pageSize;
        const count = Math.max(0, Math.min(pageSize, total - offset));
        const rows = Array.from({ length: count }, (_, i) => {
          const id = offset + i + 1;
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
        return {
          type: 'table',
          columns: [
            { name: 'id', typeName: 'bigint', kind: 'number' },
            { name: 'cliente', typeName: 'text', kind: 'text' },
            { name: 'estado', typeName: 'text', kind: 'text' },
            { name: 'total', typeName: 'numeric', kind: 'number' },
            { name: 'notas', typeName: 'text', kind: 'text' }
          ],
          rows,
          affected: 0,
          hasMore: offset + rows.length < total
        };
      }
      case 'save_profile': {
        const profile = { ...args.profile, id: args.profile.id || `new-${currentProfiles.length + 1}` };
        if (!currentProfiles.some((p) => p.id === profile.id)) currentProfiles = [...currentProfiles, profile];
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
        const fallback = /result|resultado/i.test(title)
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
