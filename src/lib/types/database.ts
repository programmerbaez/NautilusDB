export type Engine = 'mariadb' | 'postgresql' | 'mongodb' | 'redis' | 'sqlite';

export interface AppInfo {
  version: string;
  os: string;
  license: string;
  repository: string;
  configPath: string | null;
}

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  date: string | null;
  body: string | null;
  channel: 'stable' | 'beta';
}

export type SslMode = 'disable' | 'prefer' | 'require' | 'verify-full';

export type ProfileColor = 'red' | 'amber' | 'green' | 'blue' | 'purple' | 'slate';

export interface ConnectionProfile {
  id: string;
  name: string;
  engine: Engine;
  host: string;
  port: number;
  database: string;
  user: string;
  sslMode: SslMode;
  tlsCaPath: string;
  tlsClientCertPath: string;
  tlsClientKeyPath: string;
  tlsVerifyHostname: boolean;
  ssh: SshConfig | null;
  readOnly?: boolean;
  group?: string;
  color?: ProfileColor | '';
  order?: number;
  timeoutSecs?: number;
}

export type ImportStrategy = 'skip' | 'replace' | 'rename';

export interface ProfileImportConflict {
  kind: 'id' | 'name' | string;
  existingId: string;
  existingName: string;
}

export interface ProfileImportEntry {
  profile: ConnectionProfile;
  conflict: ProfileImportConflict | null;
}

export interface ProfileImportPreview {
  format: string;
  version: number;
  exportedAt: string;
  profiles: ProfileImportEntry[];
  conflicts: number;
}

export interface ProfileImportResult {
  added: number;
  replaced: number;
  renamed: number;
  skipped: number;
  profiles: ConnectionProfile[];
}

export interface DbObject {
  schema: string;
  name: string;
  kind: 'table' | 'view' | 'collection' | 'key' | 'notice';
}

export interface ObjectColumn {
  name: string;
  typeName: string;
  nullable: boolean;
  defaultValue?: string | null;
  primaryKey?: boolean;
  identity?: boolean;
  references?: string | null;
}

export interface ObjectIndex {
  name: string;
  columns: string[];
  unique: boolean;
  primary: boolean;
  definition?: string | null;
}

export interface ObjectForeignKey {
  name: string;
  columns: string[];
  referencedSchema: string;
  referencedTable: string;
  referencedColumns: string[];
}

export interface ObjectDetail {
  schema: string;
  name: string;
  kind: string;
  objectType?: string | null;
  columns: ObjectColumn[];
  indexes: ObjectIndex[];
  foreignKeys: ObjectForeignKey[];
  ddl: string;
}

export interface RedisScanPage {
  keys: string[];
  cursor: string;
  hasMore: boolean;
  database: number;
}

export type SshAuth = 'password' | 'key' | 'agent';

export interface SshConfig {
  host: string;
  port: number;
  user: string;
  keyPath: string;
  auth?: SshAuth | null;
}

export type CellKind = 'null' | 'text' | 'number' | 'bool' | 'json' | 'date' | 'binary';

export type Cell =
  | { kind: 'null' }
  | { kind: 'text'; value: string }
  | { kind: 'number'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'json'; value: string }
  | { kind: 'date'; value: string }
  | { kind: 'binary'; base64: string; length: number };

export interface ColumnMeta {
  name: string;
  typeName: string;
  kind: CellKind;
}

export interface TableColumn extends ColumnMeta {
  nullable: boolean;
  defaultValue?: string | null;
  primaryKey?: boolean;
  identity?: boolean;
}

export interface TableEdit {
  schema: string;
  table: string;
  kind: 'table' | 'view';
  primaryKey: string[];
  columns: TableColumn[];
}

export type DocumentEdit =
  | { engine: 'mongo'; database: string; collection: string }
  | { engine: 'redis'; key: string; kind: string };

export interface EditValue {
  column: string;
  cell: Cell;
}

export interface EditOutcome {
  affected: number;
}

export interface ImportRowError {
  row: number;
  column: string | null;
  value: string | null;
  message: string;
}

export interface ImportOutcome {
  inserted: number;
  errors: ImportRowError[];
}

export interface ExportPayload {
  format: string;
  contents: string;
  rowCount: number;
}

export type TableQueryResult = {
  type: 'table';
  columns: ColumnMeta[];
  rows: Cell[][];
  affected: number;
  hasMore: boolean;
  edit?: TableEdit | null;
};

export type DocumentsQueryResult = {
  type: 'documents';
  documents: unknown[];
  hasMore: boolean;
  edit?: DocumentEdit | null;
};

export type SingleQueryResult = TableQueryResult | DocumentsQueryResult;

export type QueryResult =
  | SingleQueryResult
  | {
      type: 'multi';
      results: SingleQueryResult[];
    };
