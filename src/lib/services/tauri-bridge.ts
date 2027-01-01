import { invoke, isTauri } from '@tauri-apps/api/core';
import type {
  AppInfo,
  Cell,
  ConnectionProfile,
  DbObject,
  EditOutcome,
  EditValue,
  ExportPayload,
  ImportOutcome,
  ImportStrategy,
  ObjectDetail,
  ProfileImportPreview,
  ProfileImportResult,
  QueryResult,
  RedisScanPage,
  TableColumn,
  UpdateInfo
} from '$lib/types/database';

/** Devuelve null cuando la interfaz corre en un navegador (npm run dev). */
export async function getAppInfo(): Promise<AppInfo | null> {
  return isTauri() ? invoke<AppInfo>('app_info') : null;
}

export const listProfiles = async () =>
  isTauri() ? invoke<ConnectionProfile[]>('list_profiles') : [];
export const saveProfile = (
  profile: ConnectionProfile,
  password: string | null,
  sshSecret: string | null,
  tlsKeyPassphrase: string | null = null
) => invoke<ConnectionProfile>('save_profile', { profile, password, sshSecret, tlsKeyPassphrase });
export const deleteProfile = (id: string) => invoke<void>('delete_profile', { id });
export const duplicateProfile = (id: string) =>
  invoke<ConnectionProfile>('duplicate_profile', { id });
export const exportProfiles = () => invoke<string>('export_profiles');
export const previewProfileImport = (contents: string) =>
  invoke<ProfileImportPreview>('preview_profile_import', { contents });
export const importProfiles = (contents: string, strategy: ImportStrategy) =>
  invoke<ProfileImportResult>('import_profiles', { contents, strategy });
export const testConnection = (
  profile: ConnectionProfile,
  password: string | null,
  sshSecret: string | null,
  tlsKeyPassphrase: string | null = null,
  trustedFingerprint: string | null = null
) =>
  invoke<void>('test_connection', {
    profile,
    password,
    sshSecret,
    tlsKeyPassphrase,
    trustedFingerprint
  });
export const connect = (id: string, trustedFingerprint: string | null = null) =>
  invoke<DbObject[]>('connect', { id, trustedFingerprint });
export const disconnect = (id: string) => invoke<void>('disconnect', { id });
export const listDatabases = (id: string) => invoke<string[]>('list_databases', { id });
export const listSchemas = (id: string) => invoke<string[]>('list_schemas', { id });
export const listObjects = (id: string, schema?: string | null) =>
  invoke<DbObject[]>('list_objects', { id, schema: schema ?? null });
export const describeObject = (id: string, schema: string, name: string) =>
  invoke<ObjectDetail>('describe_object', { id, schema, name });
export const selectDatabase = (id: string, database: string) =>
  invoke<DbObject[]>('select_database', { id, database });

export const executeQuery = (
  id: string,
  query: string,
  page: number,
  pageSize: number,
  timeoutSecs: number,
  queryId: string
) => invoke<QueryResult>('execute_query', { id, query, page, pageSize, timeoutSecs, queryId });
export const cancelQuery = (queryId: string) =>
  invoke<boolean>('cancel_query', { queryId });
export const defaultQuery = (id: string, schema: string, name: string) =>
  invoke<string>('default_query', { id, schema, name });
export const importSql = (id: string, path: string) => invoke<number>('import_sql', { id, path });
export const readImportFile = (path: string) => invoke<string>('read_import_file', { path });
export const describeTable = (id: string, schema: string, table: string) =>
  invoke<TableColumn[]>('describe_table', { id, schema, table });
export const exportTable = (
  id: string,
  schema: string,
  table: string,
  format: 'csv' | 'json' | 'sql' | 'sql-dump'
) => invoke<ExportPayload>('export_table', { id, schema, table, format });
export const importRows = (
  id: string,
  schema: string,
  table: string,
  columns: string[],
  rows: Cell[][]
) => invoke<ImportOutcome>('import_rows', { id, schema, table, columns, rows });
export const updateRow = (
  id: string,
  schema: string,
  table: string,
  keys: EditValue[],
  changes: EditValue[]
) => invoke<EditOutcome>('update_row', { id, schema, table, keys, changes });
export const insertRow = (
  id: string,
  schema: string,
  table: string,
  values: EditValue[]
) => invoke<EditOutcome>('insert_row', { id, schema, table, values });
export const deleteRow = (
  id: string,
  schema: string,
  table: string,
  keys: EditValue[]
) => invoke<EditOutcome>('delete_row', { id, schema, table, keys });
export const insertDocument = (
  id: string,
  database: string,
  collection: string,
  document: string
) => invoke<EditOutcome>('insert_document', { id, database, collection, document });
export const updateDocument = (
  id: string,
  database: string,
  collection: string,
  documentId: string,
  document: string
) =>
  invoke<EditOutcome>('update_document', {
    id,
    database,
    collection,
    documentId,
    document
  });
export const deleteDocument = (
  id: string,
  database: string,
  collection: string,
  documentId: string
) => invoke<EditOutcome>('delete_document', { id, database, collection, documentId });
export const redisEdit = (
  id: string,
  key: string,
  action: 'set' | 'hset' | 'hdel' | 'del',
  field: string | null,
  value: Cell | null
) => invoke<EditOutcome>('redis_edit', { id, key, action, field, value });
export const redisScan = (
  id: string,
  cursor = '0',
  search: string | null = null,
  count = 200
) => invoke<RedisScanPage>('redis_scan', { id, cursor, search, count });
export const redisSelectDatabase = (id: string, db: number) =>
  invoke<void>('redis_select_database', { id, db });
export const exportDiagnostics = (path: string | null) =>
  invoke<string>('export_diagnostics', { path });
export const saveExportFile = (path: string, contents: string) =>
  invoke<string>('save_export_file', { path, contents });
export const checkUpdate = (channel: 'stable' | 'beta') =>
  isTauri() ? invoke<UpdateInfo | null>('check_update', { channel }) : Promise.resolve(null);
export const installUpdate = (channel: 'stable' | 'beta') =>
  invoke<void>('install_update', { channel });
