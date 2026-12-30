export type Engine = 'mariadb' | 'postgresql' | 'mongodb' | 'redis';

export interface AppInfo {
  version: string;
  os: string;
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
}

export interface DbObject {
  schema: string;
  name: string;
  kind: 'table' | 'view';
}
