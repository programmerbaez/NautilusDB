import type { SqlDialect } from './formats';

export type ResultExportFormat = 'csv' | 'json' | 'sql';

export interface ResultExportOptions {
  format: ResultExportFormat;
  delimiter: string;
  headers: boolean;
  nullText: string;
  pretty: boolean;
  table: string;
  schema: string | null;
  dialect: SqlDialect;
}
