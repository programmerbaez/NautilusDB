import { expect, test } from '@playwright/test';
import {
  DEFAULT_SETTINGS,
  QUERY_TIMEOUT_MAX,
  QUERY_TIMEOUT_MIN,
  SETTINGS_FORMAT,
  SETTINGS_VERSION,
  STORAGE_KEYS,
  buildSettingsExport,
  formatTimeout,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  serializeSettings,
  writeSetting,
  type SettingsValues,
  type StorageLike
} from '../src/lib/stores/settings';
import { destructiveKind, isReadOnlySql, isSqlEngine } from '../src/lib/sql/destructive';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    }
  };
}

const CUSTOM: SettingsValues = {
  theme: 'dark',
  locale: 'en',
  updateChannel: 'beta',
  fontSize: 15,
  split: 60,
  pageSize: 1000,
  queryTimeout: 45,
  confirmDestructive: false,
  historyEnabled: false,
  historyLimit: 50,
  historyRetentionDays: 7,
  editorLineNumbers: false,
  editorWordWrap: true,
  editorTabSize: 4
};

test('sin datos guardados se usan los valores predeterminados', () => {
  const storage = memoryStorage();
  expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  expect(DEFAULT_SETTINGS).toMatchObject({
    confirmDestructive: true,
    queryTimeout: 60,
    historyEnabled: true,
    historyLimit: 200,
    historyRetentionDays: 30,
    pageSize: 500,
    editorLineNumbers: true,
    editorWordWrap: false,
    editorTabSize: 2
  });
});

test('todos los ajustes se guardan y recuperan con sus claves y formatos', () => {
  const storage = memoryStorage();
  saveSettings(storage, CUSTOM);
  expect(loadSettings(storage)).toEqual(CUSTOM);
  expect(storage.getItem(STORAGE_KEYS.theme)).toBe('dark');
  expect(storage.getItem(STORAGE_KEYS.locale)).toBe('en');
  expect(storage.getItem(STORAGE_KEYS.updateChannel)).toBe('beta');
  expect(storage.getItem(STORAGE_KEYS.fontSize)).toBe('15');
  expect(storage.getItem(STORAGE_KEYS.pageSize)).toBe('1000');
  expect(storage.getItem(STORAGE_KEYS.queryTimeout)).toBe('45');
  expect(storage.getItem(STORAGE_KEYS.confirmDestructive)).toBe('false');
  expect(storage.getItem(STORAGE_KEYS.historyEnabled)).toBe('false');
  expect(storage.getItem(STORAGE_KEYS.historyLimit)).toBe('50');
  expect(storage.getItem(STORAGE_KEYS.historyRetentionDays)).toBe('7');
  expect(storage.getItem(STORAGE_KEYS.editorLineNumbers)).toBe('false');
  expect(storage.getItem(STORAGE_KEYS.editorWordWrap)).toBe('true');
  expect(storage.getItem(STORAGE_KEYS.editorTabSize)).toBe('4');
});

test('writeSetting guarda cadenas simples o JSON según la clave', () => {
  const storage = memoryStorage();
  writeSetting(storage, 'theme', 'light');
  writeSetting(storage, 'fontSize', 12);
  writeSetting(storage, 'confirmDestructive', false);
  expect(storage.getItem(STORAGE_KEYS.theme)).toBe('light');
  expect(storage.getItem(STORAGE_KEYS.fontSize)).toBe('12');
  expect(storage.getItem(STORAGE_KEYS.confirmDestructive)).toBe('false');
  expect(loadSettings(storage)).toMatchObject({
    theme: 'light',
    fontSize: 12,
    confirmDestructive: false
  });
});

test('los valores inválidos o corruptos caen a predeterminados y el timeout se limita', () => {
  expect(
    sanitizeSettings({
      theme: 'neon',
      locale: 'fr',
      updateChannel: 'nightly',
      fontSize: 99,
      split: 120,
      pageSize: 250,
      queryTimeout: 9999,
      confirmDestructive: 'yes',
      historyEnabled: 0,
      historyLimit: 10,
      historyRetentionDays: 3,
      editorLineNumbers: null,
      editorWordWrap: 1,
      editorTabSize: 8
    })
  ).toEqual({
    ...DEFAULT_SETTINGS,
    split: 75,
    queryTimeout: QUERY_TIMEOUT_MAX
  });

  expect(sanitizeSettings({ queryTimeout: 1 }).queryTimeout).toBe(QUERY_TIMEOUT_MIN);
  expect(sanitizeSettings({ historyRetentionDays: 0 }).historyRetentionDays).toBe(0);
  expect(sanitizeSettings({ historyRetentionDays: 2 }).historyRetentionDays).toBe(30);
  expect(sanitizeSettings({ queryTimeout: 20.6 }).queryTimeout).toBe(21);
  expect(sanitizeSettings({ queryTimeout: Number.NaN }).queryTimeout).toBe(DEFAULT_SETTINGS.queryTimeout);
  expect(sanitizeSettings({ split: 5 }).split).toBe(15);
  expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);

  const storage = memoryStorage({
    [STORAGE_KEYS.fontSize]: '{roto',
    [STORAGE_KEYS.queryTimeout]: 'mucho',
    [STORAGE_KEYS.theme]: 'desconocido'
  });
  expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
});

test('la exportación incluye formato, versión, fecha y ajustes saneados', () => {
  const now = new Date('2026-12-31T10:20:30.000Z');
  const exported = buildSettingsExport({ ...CUSTOM, queryTimeout: 5000 }, now);
  expect(exported.format).toBe(SETTINGS_FORMAT);
  expect(exported.version).toBe(SETTINGS_VERSION);
  expect(exported.exportedAt).toBe('2026-12-31T10:20:30.000Z');
  expect(exported.settings).toEqual({ ...CUSTOM, queryTimeout: QUERY_TIMEOUT_MAX });

  const serialized = serializeSettings(CUSTOM, now);
  expect(JSON.parse(serialized)).toEqual(buildSettingsExport(CUSTOM, now));
  expect(serialized).toContain('\n  "settings": {');

  expect(formatTimeout(2)).toBe(String(QUERY_TIMEOUT_MIN));
  expect(formatTimeout(1200)).toBe(String(QUERY_TIMEOUT_MAX));
  expect(formatTimeout(80.4)).toBe('80');
});

test('detecta DROP, TRUNCATE y DELETE/UPDATE sin WHERE', () => {
  expect(destructiveKind('DROP TABLE users')).toBe('drop');
  expect(destructiveKind('  drop database if exists "app";')).toBe('drop');
  expect(destructiveKind('DROP /* comentario */ TABLE users')).toBe('drop');
  expect(destructiveKind('TRUNCATE TABLE orders')).toBe('truncate');
  expect(destructiveKind('truncate orders')).toBe('truncate');
  expect(destructiveKind('DELETE FROM orders')).toBe('delete');
  expect(destructiveKind('delete\n  from orders')).toBe('delete');
  expect(destructiveKind('UPDATE orders SET estado = 1')).toBe('update');
  expect(destructiveKind('update orders set estado = 1 where id = 3')).toBeNull();
  expect(destructiveKind('DELETE FROM orders WHERE id = 3')).toBeNull();
  expect(destructiveKind('DELETE FROM orders -- WHERE id = 3')).toBe('delete');
  expect(destructiveKind("UPDATE orders SET nota = 'WHERE id = 3'")).toBe('update');
  expect(destructiveKind('DELETE FROM t USING (SELECT * FROM u WHERE x) s')).toBe('delete');
  expect(destructiveKind('DELETE FROM t WHERE id IN (SELECT id FROM u WHERE x)')).toBeNull();
});

test('ignora comentarios, literales y sentencias que no son destructivas', () => {
  expect(destructiveKind('SELECT 1')).toBeNull();
  expect(destructiveKind('INSERT INTO t VALUES (1)')).toBeNull();
  expect(destructiveKind('CREATE TABLE t (id int)')).toBeNull();
  expect(destructiveKind('SELECT \'DELETE FROM t\'')).toBeNull();
  expect(destructiveKind('SELECT "DROP" FROM t')).toBeNull();
  expect(destructiveKind('-- DROP TABLE t')).toBeNull();
  expect(destructiveKind('# DELETE FROM t')).toBeNull();
  expect(destructiveKind('/* UPDATE t SET x = 1 */ SELECT 1')).toBeNull();
  expect(destructiveKind('SELECT $$DROP TABLE t$$')).toBeNull();
  expect(destructiveKind('SELECT $tag$TRUNCATE t$tag$')).toBeNull();
  expect(destructiveKind('')).toBeNull();
  expect(destructiveKind('   ;  ')).toBeNull();
});

test('analiza múltiples sentencias y CTE', () => {
  expect(destructiveKind('SELECT 1; DROP TABLE t')).toBe('drop');
  expect(destructiveKind('SELECT 1; SELECT 2')).toBeNull();
  expect(destructiveKind('WITH x AS (SELECT 1) DELETE FROM t')).toBe('delete');
  expect(destructiveKind('WITH x AS (SELECT * FROM t WHERE a = 1) UPDATE t SET b = 2')).toBe('update');
  expect(destructiveKind('WITH x AS (SELECT 1) DELETE FROM t WHERE id IN (SELECT id FROM x)')).toBeNull();
  expect(destructiveKind('WITH x AS (SELECT 1) SELECT * FROM x')).toBeNull();
});

test('isReadOnlySql reconoce lecturas y rechaza escrituras', () => {
  expect(isReadOnlySql('SELECT * FROM orders')).toBe(true);
  expect(isReadOnlySql('  -- comentario\n select 1; SELECT 2')).toBe(true);
  expect(isReadOnlySql("SELECT 'DELETE FROM orders'")).toBe(true);
  expect(isReadOnlySql('WITH x AS (SELECT 1) SELECT * FROM x')).toBe(true);
  expect(isReadOnlySql('SHOW TABLES')).toBe(true);
  expect(isReadOnlySql('VALUES (1)')).toBe(true);
  expect(isReadOnlySql('SELECT 1; DELETE FROM orders')).toBe(false);
  expect(isReadOnlySql('DELETE FROM orders WHERE id = 1')).toBe(false);
  expect(isReadOnlySql('UPDATE orders SET estado = 1 WHERE id = 1')).toBe(false);
  expect(isReadOnlySql('INSERT INTO orders VALUES (1)')).toBe(false);
  expect(isReadOnlySql('DROP TABLE orders')).toBe(false);
  expect(isReadOnlySql('WITH x AS (DELETE FROM orders RETURNING *) SELECT * FROM x')).toBe(false);
  expect(isReadOnlySql('')).toBe(false);
});

test('isSqlEngine reconoce solo los motores SQL', () => {
  expect(isSqlEngine('postgresql')).toBe(true);
  expect(isSqlEngine('mariadb')).toBe(true);
  expect(isSqlEngine('sqlite')).toBe(true);
  expect(isSqlEngine('mongodb')).toBe(false);
  expect(isSqlEngine('redis')).toBe(false);
});
