import { invoke, isTauri } from '@tauri-apps/api/core';
import type { AppInfo, ConnectionProfile, DbObject, QueryResult, UpdateInfo } from '$lib/types/database';

/** Devuelve null cuando la interfaz corre en un navegador (npm run dev). */
export async function getAppInfo(): Promise<AppInfo | null> {
  return isTauri() ? invoke<AppInfo>('app_info') : null;
}

export const listProfiles = async () =>
  isTauri() ? invoke<ConnectionProfile[]>('list_profiles') : [];
export const saveProfile = (
  profile: ConnectionProfile,
  password: string | null,
  sshSecret: string | null
) => invoke<ConnectionProfile>('save_profile', { profile, password, sshSecret });
export const deleteProfile = (id: string) => invoke<void>('delete_profile', { id });
export const testConnection = (
  profile: ConnectionProfile,
  password: string | null,
  sshSecret: string | null
) => invoke<void>('test_connection', { profile, password, sshSecret });
export const connect = (id: string) => invoke<DbObject[]>('connect', { id });
export const disconnect = (id: string) => invoke<void>('disconnect', { id });

export const executeQuery = (id: string, query: string, page: number) =>
  invoke<QueryResult>('execute_query', { id, query, page });
export const defaultQuery = (id: string, schema: string, name: string) =>
  invoke<string>('default_query', { id, schema, name });
export const importSql = (id: string, path: string) => invoke<number>('import_sql', { id, path });
export const exportDiagnostics = (path: string | null) =>
  invoke<string>('export_diagnostics', { path });
export const checkUpdate = (channel: 'stable' | 'beta') =>
  isTauri() ? invoke<UpdateInfo | null>('check_update', { channel }) : Promise.resolve(null);
export const installUpdate = (channel: 'stable' | 'beta') =>
  invoke<void>('install_update', { channel });

export interface AppErrorInfo {
  code: string;
  message: string;
  action: string;
}

export function parseError(error: unknown): AppErrorInfo {
  if (typeof error === 'object' && error && 'message' in error) {
    const data = error as Record<string, unknown>;
    return {
      code: typeof data.code === 'string' ? data.code : '',
      message: String(data.message),
      action: typeof data.action === 'string' ? data.action : ''
    };
  }
  return { code: '', message: String(error), action: '' };
}

export function errorMessage(error: unknown): string {
  const { code, message, action } = parseError(error);
  const text = [message, action].filter(Boolean).join(' ');
  return code ? `${text} [${code}]` : text;
}
