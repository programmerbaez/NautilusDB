import { expect, test } from '@playwright/test';
import {
  DAY_MS,
  HISTORY_FORMAT,
  HISTORY_VERSION,
  buildHistoryExport,
  filterHistory,
  isHistoryExpired,
  sanitizeHistory,
  searchHistory,
  serializeHistory,
  toggleHistoryFavorite,
  type HistoryEntry
} from '../src/lib/history/history';
import { REDACTED, hasSecret, redactSecrets } from '../src/lib/security/secrets';

const SECRET_PATTERNS: [string, string, string][] = [
  ['CREATE USER con PASSWORD', "CREATE USER app WITH PASSWORD 's3cr3t-uno'", 's3cr3t-uno'],
  ['ALTER USER con PASSWORD', "ALTER USER app WITH PASSWORD 's3cr3t-dos'", 's3cr3t-dos'],
  ['CREATE ROLE IDENTIFIED BY', "CREATE ROLE lector IDENTIFIED BY 's3cr3t-tres'", 's3cr3t-tres'],
  ['GRANT IDENTIFIED BY sin comillas', 'GRANT SELECT ON t TO ana IDENTIFIED BY s3cr3t-cuatro', 's3cr3t-cuatro'],
  ['SET PASSWORD FOR', "SET PASSWORD FOR app = 's3cr3t-cinco'", 's3cr3t-cinco'],
  ['función PASSWORD()', "UPDATE mysql.user SET authentication_string = PASSWORD('s3cr3t-funcion')", 's3cr3t-funcion'],
  ['cadena PostgreSQL', 'postgresql://app:s3cr3t-siete@db.example.com:5432/shop', 's3cr3t-siete'],
  ['cadena MongoDB SRV', 'mongodb+srv://app:s3cr3t-ocho@cluster0.example.net/shop', 's3cr3t-ocho'],
  ['cadena Redis sin usuario', 'redis://:s3cr3t-nueve@cache.local:6379/0', 's3cr3t-nueve'],
  ['cabecera Bearer', 'Authorization: Bearer s3cr3t-diez', 's3cr3t-diez'],
  ['cabecera Basic', 'Authorization: Basic czNjcjN0LW9uY2U=', 'czNjcjN0LW9uY2U='],
  ['JSON api_key', '{"api_key": "s3cr3t-doce"}', 's3cr3t-doce'],
  ['variable PGPASSWORD', 'PGPASSWORD=s3cr3t-trece psql shop', 's3cr3t-trece'],
  [
    'token GitHub',
    'SELECT ghp_1234567890abcdefghijklmnopqrstuvwxyz1234',
    'ghp_1234567890abcdefghijklmnopqrstuvwxyz1234'
  ],
  ['clave AWS', 'SELECT AKIAIOSFODNN7EXAMPLE', 'AKIAIOSFODNN7EXAMPLE'],
  ['token Slack', 'SELECT xoxb-123456789012-abcdefghij', 'xoxb-123456789012-abcdefghij'],
  [
    'JWT',
    'SELECT eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXNlY3JldGE',
    'c2lnbmF0dXJlLXNlY3JldGE'
  ],
  [
    'clave privada PEM',
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAsecretkeymaterial\n-----END RSA PRIVATE KEY-----',
    'MIIEowIBAAKCAQEAsecretkeymaterial'
  ],
  ['Redis AUTH', 'AUTH s3cr3t-auth', 's3cr3t-auth'],
  ['Redis HELLO AUTH', 'HELLO 3 AUTH default s3cr3t-hello', 's3cr3t-hello'],
  ['Redis CONFIG SET', 'CONFIG SET requirepass s3cr3t-config', 's3cr3t-config'],
  ['Redis ACL SETUSER', 'ACL SETUSER app on >s3cr3t-acl', 's3cr3t-acl'],
  ['clave OpenAI', 'SELECT sk-proj-abcdefghijklmnopqrstuvwxyz123456', 'sk-proj-abcdefghijklmnopqrstuvwxyz123456']
];

const SAFE_QUERIES = [
  'SELECT 1',
  'SELECT * FROM public.orders LIMIT 500',
  'INSERT INTO orders (id, total) VALUES (1, 12.5)',
  'SELECT password_hash, token_count FROM users WHERE id = 1',
  'CREATE TABLE metrics (id int, name text)',
  'UPDATE orders SET estado = 1 WHERE id = 3',
  'DROP TABLE orders',
  "SELECT 'token' AS word"
];

test('detecta y redacta al menos 10 patrones de secretos', () => {
  expect(SECRET_PATTERNS.length).toBeGreaterThanOrEqual(10);
  for (const [name, query, secret] of SECRET_PATTERNS) {
    expect(hasSecret(query), `${name}: debe detectarse`).toBe(true);
    const redacted = redactSecrets(query);
    expect(redacted, `${name}: no debe conservar el secreto`).not.toContain(secret);
    expect(redacted, `${name}: debe mostrar el marcador`).toContain(REDACTED);
  }
});

test('no marca consultas normales como secretas', () => {
  for (const query of SAFE_QUERIES) {
    expect(hasSecret(query), query).toBe(false);
    expect(redactSecrets(query), query).toBe(query);
  }
});

test('la redacción elimina varios secretos en una misma consulta', () => {
  const query =
    "ALTER USER app WITH PASSWORD 'clave-uno'; SELECT 'postgres://u:clave-dos@host/db'";
  const redacted = redactSecrets(query);
  expect(redacted).not.toContain('clave-uno');
  expect(redacted).not.toContain('clave-dos');
  expect(redacted.match(/\[REDACTADO\]/g)?.length).toBeGreaterThanOrEqual(2);
});

test('sanitizeHistory descarta secretos, entradas inválidas, caducadas y excedentes', () => {
  const now = Date.UTC(2026, 11, 31, 12);
  const entries: unknown[] = [
    { profileId: 'pg', query: 'select reciente', at: now - 1000 },
    { profileId: 'pg', query: "ALTER USER app WITH PASSWORD 'secreto'", at: now },
    { profileId: 'pg', query: 'select vieja', at: now - 40 * DAY_MS },
    { profileId: 'pg', query: '   ', at: now },
    { profileId: 'pg', query: 'select sin fecha', at: 'ayer' },
    null,
    { profileId: 'pg', query: 'select dos-dias', at: now - 2 * DAY_MS }
  ];
  const recent = { profileId: 'pg', query: 'select reciente', at: now - 1000 };
  const twoDays = { profileId: 'pg', query: 'select dos-dias', at: now - 2 * DAY_MS };
  const old = { profileId: 'pg', query: 'select vieja', at: now - 40 * DAY_MS };

  expect(sanitizeHistory(entries, { now, limit: 200, retentionDays: 30 })).toEqual([recent, twoDays]);
  expect(sanitizeHistory(entries, { now, limit: 1, retentionDays: 30 })).toEqual([recent]);
  expect(sanitizeHistory(entries, { now, limit: 200, retentionDays: 0 })).toEqual([recent, old, twoDays]);
  expect(sanitizeHistory(entries, { now, limit: 200, retentionDays: 30, enabled: false })).toEqual([]);
  expect(sanitizeHistory('roto', { now, limit: 200, retentionDays: 30 })).toEqual([]);
  expect(isHistoryExpired(old, now, 0)).toBe(false);
  expect(isHistoryExpired(old, now, 30)).toBe(true);
});

test('la exportación incluye formato, versión, fecha y consultas redactadas', () => {
  const now = new Date('2027-01-01T10:00:00.000Z');
  const at = Date.UTC(2026, 11, 31, 9);
  const entries: HistoryEntry[] = [
    { profileId: 'pg', query: 'select 1', at },
    { profileId: 'redis', query: 'AUTH secreto-export', at }
  ];
  const iso = new Date(at).toISOString();
  const exported = buildHistoryExport(entries, now);
  expect(exported).toEqual({
    format: HISTORY_FORMAT,
    version: HISTORY_VERSION,
    exportedAt: '2027-01-01T10:00:00.000Z',
    entries: [
      { profileId: 'pg', query: 'select 1', at: iso },
      { profileId: 'redis', query: 'AUTH [REDACTADO]', at: iso }
    ]
  });
  const serialized = serializeHistory(entries, now);
  expect(serialized).toBe(JSON.stringify(exported, null, 2));
  expect(serialized).toContain(`${REDACTED}`);
});


test('filterHistory busca por texto, rango de fecha y favoritos', () => {
  const now = Date.UTC(2026, 11, 31, 12);
  const entries: HistoryEntry[] = [
    { profileId: 'pg', query: 'SELECT * FROM orders', at: now - 1_000, favorite: true },
    { profileId: 'pg', query: 'SELECT * FROM customers', at: now - 2 * DAY_MS },
    { profileId: 'pg', query: 'SELECT count(*) FROM orders', at: now - 10 * DAY_MS },
    { profileId: 'redis', query: 'GET orders:1', at: now - 60 * DAY_MS }
  ];

  expect(filterHistory(entries, { now })).toEqual(entries);
  expect(filterHistory(entries, { now, search: 'orders' })).toEqual([
    entries[0],
    entries[2],
    entries[3]
  ]);
  expect(filterHistory(entries, { now, search: '  ORDERS  ' })).toHaveLength(3);
  expect(filterHistory(entries, { now, search: 'no-existe' })).toEqual([]);
  expect(searchHistory(entries, 'customers')).toEqual([entries[1]]);

  expect(filterHistory(entries, { now, range: 'day' })).toEqual([entries[0]]);
  expect(filterHistory(entries, { now, range: 'week' })).toEqual([entries[0], entries[1]]);
  expect(filterHistory(entries, { now, range: 'month' })).toEqual([
    entries[0],
    entries[1],
    entries[2]
  ]);
  expect(filterHistory(entries, { now, range: 'all' })).toEqual(entries);

  expect(filterHistory(entries, { now, favoritesOnly: true })).toEqual([entries[0]]);
  expect(filterHistory(entries, { now, range: 'week', search: 'orders', favoritesOnly: true })).toEqual([
    entries[0]
  ]);
  expect(filterHistory(entries, { now, range: 'week', search: 'orders', favoritesOnly: false })).toEqual([
    entries[0],
    entries[2],
    entries[3]
  ].filter((entry) => entry.at >= now - 7 * DAY_MS));
  expect(entries[0]).toEqual({ profileId: 'pg', query: 'SELECT * FROM orders', at: now - 1_000, favorite: true });
  expect('favorite' in entries[1]).toBe(false);
});

test('los favoritos se conservan al sanear, exportar y alternar', () => {
  const now = Date.UTC(2026, 11, 31, 12);
  const at = now - 5_000;
  const entries = [
    { profileId: 'pg', query: 'SELECT 1', at, favorite: true },
    { profileId: 'pg', query: 'SELECT 2', at, favorite: false }
  ];
  expect(sanitizeHistory(entries, { now, limit: 10, retentionDays: 30 })).toEqual([
    { profileId: 'pg', query: 'SELECT 1', at, favorite: true },
    { profileId: 'pg', query: 'SELECT 2', at }
  ]);

  const exported = buildHistoryExport(
    [
      { profileId: 'pg', query: 'SELECT 1', at, favorite: true },
      { profileId: 'pg', query: 'SELECT 2', at }
    ],
    new Date('2027-01-01T10:00:00.000Z')
  );
  expect(exported.entries[0]).toEqual({
    profileId: 'pg',
    query: 'SELECT 1',
    at: new Date(at).toISOString(),
    favorite: true
  });
  expect('favorite' in exported.entries[1]).toBe(false);

  const started = toggleHistoryFavorite(
    [
      { profileId: 'pg', query: 'SELECT 1', at },
      { profileId: 'redis', query: 'SELECT 1', at }
    ],
    'pg',
    'SELECT 1'
  );
  expect(started[0]).toEqual({ profileId: 'pg', query: 'SELECT 1', at, favorite: true });
  expect('favorite' in started[1]).toBe(false);

  const stopped = toggleHistoryFavorite(started, 'pg', 'SELECT 1');
  expect(stopped[0]).toEqual({ profileId: 'pg', query: 'SELECT 1', at });
  expect('favorite' in stopped[0]).toBe(false);
  expect(toggleHistoryFavorite(started, 'pg', 'SELECT 9')).toEqual(started);
});
