export type Engine = 'mariadb' | 'postgresql' | 'mongodb' | 'redis' | 'sqlite';

export interface AppInfo {
  version: string;
  os: string;
}

export interface UpdateInfo {
  version: string;
  currentVersion: string;
  date: string | null;
  body: string | null;
  channel: 'stable' | 'beta';
}

export type SslMode = 'disable' | 'prefer' | 'require' | 'verify-full';

export interface ConnectionProfile {
  id: string;
  name: string;
  engine: Engine;
  host: string;
  port: number;
  database: string;
  user: string;
  sslMode: SslMode;
  ssh: SshConfig | null;
}

export interface DbObject {
  schema: string;
  name: string;
  kind: 'table' | 'view' | 'collection' | 'key' | 'notice';
}

export interface SshConfig {
  host: string;
  port: number;
  user: string;
  keyPath: string;
}

export type QueryResult =
  | { type: 'table'; columns: string[]; rows: (string | null)[][]; affected: number; hasMore: boolean }
  | { type: 'documents'; documents: unknown[]; hasMore: boolean };
