import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cell, ConnectionProfile, DbObject } from '$lib/types/database';

const core = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauri: vi.fn(() => true)
}));

vi.mock('@tauri-apps/api/core', () => core);

import * as bridge from './tauri-bridge';

const profile: ConnectionProfile = {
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
  ssh: null
};

const object: DbObject = { schema: 'public', name: 'orders', kind: 'table' };

beforeEach(() => {
  core.invoke.mockReset();
  core.invoke.mockResolvedValue(undefined);
  core.isTauri.mockReset();
  core.isTauri.mockReturnValue(true);
});

describe('tauri-bridge fuera de Tauri', () => {
  it('devuelve valores neutros sin invocar comandos', async () => {
    core.isTauri.mockReturnValue(false);

    await expect(bridge.getAppInfo()).resolves.toBeNull();
    await expect(bridge.listProfiles()).resolves.toEqual([]);
    await expect(bridge.checkUpdate('stable')).resolves.toBeNull();
    expect(core.invoke).not.toHaveBeenCalled();
  });
});

describe('tauri-bridge: perfiles', () => {
  it('mapea getAppInfo, listProfiles y checkUpdate', async () => {
    const info = { version: '0.1.0', os: 'macos', license: 'MIT', repository: 'r', configPath: null };
    core.invoke.mockResolvedValueOnce(info);
    await expect(bridge.getAppInfo()).resolves.toBe(info);
    expect(core.invoke).toHaveBeenLastCalledWith('app_info');

    core.invoke.mockResolvedValueOnce([profile]);
    await expect(bridge.listProfiles()).resolves.toEqual([profile]);
    expect(core.invoke).toHaveBeenLastCalledWith('list_profiles');

    core.invoke.mockResolvedValueOnce(null);
    await expect(bridge.checkUpdate('beta')).resolves.toBeNull();
    expect(core.invoke).toHaveBeenLastCalledWith('check_update', { channel: 'beta' });
  });

  it('mapea guardar, eliminar, duplicar y exportar perfiles', async () => {
    await bridge.saveProfile(profile, 'clave', 'ssh-secreta');
    expect(core.invoke).toHaveBeenLastCalledWith('save_profile', {
      profile,
      password: 'clave',
      sshSecret: 'ssh-secreta',
      tlsKeyPassphrase: null
    });

    await bridge.saveProfile(profile, null, null, 'frase');
    expect(core.invoke).toHaveBeenLastCalledWith('save_profile', {
      profile,
      password: null,
      sshSecret: null,
      tlsKeyPassphrase: 'frase'
    });

    await bridge.deleteProfile('pg');
    expect(core.invoke).toHaveBeenLastCalledWith('delete_profile', { id: 'pg' });

    await bridge.duplicateProfile('pg');
    expect(core.invoke).toHaveBeenLastCalledWith('duplicate_profile', { id: 'pg' });

    await bridge.exportProfiles();
    expect(core.invoke).toHaveBeenLastCalledWith('export_profiles');
  });

  it('mapea importación y prueba de perfiles', async () => {
    await bridge.previewProfileImport('{"format":"x"}');
    expect(core.invoke).toHaveBeenLastCalledWith('preview_profile_import', {
      contents: '{"format":"x"}'
    });

    await bridge.importProfiles('{"format":"x"}', 'rename');
    expect(core.invoke).toHaveBeenLastCalledWith('import_profiles', {
      contents: '{"format":"x"}',
      strategy: 'rename'
    });

    await bridge.testConnection(profile, 'clave', null);
    expect(core.invoke).toHaveBeenLastCalledWith('test_connection', {
      profile,
      password: 'clave',
      sshSecret: null,
      tlsKeyPassphrase: null,
      trustedFingerprint: null
    });

    await bridge.testConnection(profile, null, null, 'frase', 'SHA256:abc');
    expect(core.invoke).toHaveBeenLastCalledWith('test_connection', {
      profile,
      password: null,
      sshSecret: null,
      tlsKeyPassphrase: 'frase',
      trustedFingerprint: 'SHA256:abc'
    });
  });
});

describe('tauri-bridge: conexión y objetos', () => {
  it('mapea conexión, bases, esquemas y objetos', async () => {
    core.invoke.mockResolvedValueOnce([object]);
    await expect(bridge.connect('pg')).resolves.toEqual([object]);
    expect(core.invoke).toHaveBeenLastCalledWith('connect', {
      id: 'pg',
      trustedFingerprint: null
    });

    await bridge.connect('pg', 'SHA256:abc');
    expect(core.invoke).toHaveBeenLastCalledWith('connect', {
      id: 'pg',
      trustedFingerprint: 'SHA256:abc'
    });

    await bridge.disconnect('pg');
    expect(core.invoke).toHaveBeenLastCalledWith('disconnect', { id: 'pg' });

    await bridge.listDatabases('pg');
    expect(core.invoke).toHaveBeenLastCalledWith('list_databases', { id: 'pg' });

    await bridge.listSchemas('pg');
    expect(core.invoke).toHaveBeenLastCalledWith('list_schemas', { id: 'pg' });

    await bridge.listObjects('pg');
    expect(core.invoke).toHaveBeenLastCalledWith('list_objects', { id: 'pg', schema: null });

    await bridge.listObjects('pg', 'public');
    expect(core.invoke).toHaveBeenLastCalledWith('list_objects', { id: 'pg', schema: 'public' });

    await bridge.describeObject('pg', 'public', 'orders');
    expect(core.invoke).toHaveBeenLastCalledWith('describe_object', {
      id: 'pg',
      schema: 'public',
      name: 'orders'
    });

    await bridge.selectDatabase('pg', 'analytics');
    expect(core.invoke).toHaveBeenLastCalledWith('select_database', {
      id: 'pg',
      database: 'analytics'
    });
  });
});

describe('tauri-bridge: consultas y tablas', () => {
  it('mapea ejecución, cancelación y consulta predeterminada', async () => {
    core.invoke.mockResolvedValueOnce({ type: 'table' });
    await expect(
      bridge.executeQuery('pg', 'SELECT 1', 0, 500, 60, 'q-1')
    ).resolves.toEqual({ type: 'table' });
    expect(core.invoke).toHaveBeenLastCalledWith('execute_query', {
      id: 'pg',
      query: 'SELECT 1',
      page: 0,
      pageSize: 500,
      timeoutSecs: 60,
      queryId: 'q-1'
    });

    await bridge.cancelQuery('q-1');
    expect(core.invoke).toHaveBeenLastCalledWith('cancel_query', { queryId: 'q-1' });

    await bridge.defaultQuery('pg', 'public', 'orders');
    expect(core.invoke).toHaveBeenLastCalledWith('default_query', {
      id: 'pg',
      schema: 'public',
      name: 'orders'
    });
  });

  it('mapea importación de SQL, lectura de archivo y metadatos de tabla', async () => {
    await bridge.importSql('pg', '/tmp/datos.sql');
    expect(core.invoke).toHaveBeenLastCalledWith('import_sql', {
      id: 'pg',
      path: '/tmp/datos.sql'
    });

    await bridge.readImportFile('/tmp/datos.sql');
    expect(core.invoke).toHaveBeenLastCalledWith('read_import_file', { path: '/tmp/datos.sql' });

    await bridge.describeTable('pg', 'public', 'orders');
    expect(core.invoke).toHaveBeenLastCalledWith('describe_table', {
      id: 'pg',
      schema: 'public',
      table: 'orders'
    });

    await bridge.exportTable('pg', 'public', 'orders', 'csv');
    expect(core.invoke).toHaveBeenLastCalledWith('export_table', {
      id: 'pg',
      schema: 'public',
      table: 'orders',
      format: 'csv'
    });
  });

  it('mapea edición de filas', async () => {
    const keys = [{ column: 'id', cell: { kind: 'number', value: '1' } as const }];
    const changes = [{ column: 'cliente', cell: { kind: 'text', value: 'Ana' } as const }];
    const values = [{ column: 'cliente', cell: { kind: 'text', value: 'Luis' } as const }];

    const importedRow: Cell[] = [
      { kind: 'number', value: '1' },
      { kind: 'text', value: 'Ana' }
    ];

    await bridge.importRows('pg', 'public', 'orders', ['id', 'cliente'], [importedRow]);
    expect(core.invoke).toHaveBeenLastCalledWith('import_rows', {
      id: 'pg',
      schema: 'public',
      table: 'orders',
      columns: ['id', 'cliente'],
      rows: [importedRow]
    });

    await bridge.updateRow('pg', 'public', 'orders', keys, changes);
    expect(core.invoke).toHaveBeenLastCalledWith('update_row', {
      id: 'pg',
      schema: 'public',
      table: 'orders',
      keys,
      changes
    });

    await bridge.insertRow('pg', 'public', 'orders', values);
    expect(core.invoke).toHaveBeenLastCalledWith('insert_row', {
      id: 'pg',
      schema: 'public',
      table: 'orders',
      values
    });

    await bridge.deleteRow('pg', 'public', 'orders', keys);
    expect(core.invoke).toHaveBeenLastCalledWith('delete_row', {
      id: 'pg',
      schema: 'public',
      table: 'orders',
      keys
    });
  });
});

describe('tauri-bridge: documentos, Redis y diagnósticos', () => {
  it('mapea edición de documentos', async () => {
    await bridge.insertDocument('mongo', 'shop', 'orders', '{"a":1}');
    expect(core.invoke).toHaveBeenLastCalledWith('insert_document', {
      id: 'mongo',
      database: 'shop',
      collection: 'orders',
      document: '{"a":1}'
    });

    await bridge.updateDocument('mongo', 'shop', 'orders', 'oid-1', '{"a":2}');
    expect(core.invoke).toHaveBeenLastCalledWith('update_document', {
      id: 'mongo',
      database: 'shop',
      collection: 'orders',
      documentId: 'oid-1',
      document: '{"a":2}'
    });

    await bridge.deleteDocument('mongo', 'shop', 'orders', 'oid-1');
    expect(core.invoke).toHaveBeenLastCalledWith('delete_document', {
      id: 'mongo',
      database: 'shop',
      collection: 'orders',
      documentId: 'oid-1'
    });
  });

  it('mapea comandos de Redis con sus valores predeterminados', async () => {
    await bridge.redisEdit('redis', 'clave', 'set', null, { kind: 'text', value: 'v' });
    expect(core.invoke).toHaveBeenLastCalledWith('redis_edit', {
      id: 'redis',
      key: 'clave',
      action: 'set',
      field: null,
      value: { kind: 'text', value: 'v' }
    });

    await bridge.redisScan('redis');
    expect(core.invoke).toHaveBeenLastCalledWith('redis_scan', {
      id: 'redis',
      cursor: '0',
      search: null,
      count: 200
    });

    await bridge.redisScan('redis', '42', 'user:*', 50);
    expect(core.invoke).toHaveBeenLastCalledWith('redis_scan', {
      id: 'redis',
      cursor: '42',
      search: 'user:*',
      count: 50
    });

    await bridge.redisSelectDatabase('redis', 2);
    expect(core.invoke).toHaveBeenLastCalledWith('redis_select_database', {
      id: 'redis',
      db: 2
    });
  });

  it('mapea diagnósticos, exportación y actualización', async () => {
    await bridge.exportDiagnostics(null);
    expect(core.invoke).toHaveBeenLastCalledWith('export_diagnostics', { path: null });

    await bridge.exportDiagnostics('/tmp/diag.json');
    expect(core.invoke).toHaveBeenLastCalledWith('export_diagnostics', {
      path: '/tmp/diag.json'
    });

    await bridge.saveExportFile('/tmp/export.csv', 'id\n1');
    expect(core.invoke).toHaveBeenLastCalledWith('save_export_file', {
      path: '/tmp/export.csv',
      contents: 'id\n1'
    });

    await bridge.installUpdate('stable');
    expect(core.invoke).toHaveBeenLastCalledWith('install_update', { channel: 'stable' });
  });
});
