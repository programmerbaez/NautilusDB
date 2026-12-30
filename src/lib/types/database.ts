export type Engine = 'mariadb' | 'postgresql' | 'mongodb' | 'redis';

export interface AppInfo {
  version: string;
  os: string;
}
