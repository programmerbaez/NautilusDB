import { invoke, isTauri } from '@tauri-apps/api/core';
import type { AppInfo, ConnectionProfile, DbObject } from '$lib/types/database';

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

export function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error && 'message' in error) return String(error.message);
  return String(error);
}
