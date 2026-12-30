import { invoke, isTauri } from '@tauri-apps/api/core';
import type { AppInfo } from '$lib/types/database';

/** Devuelve null cuando la interfaz corre en un navegador (npm run dev). */
export async function getAppInfo(): Promise<AppInfo | null> {
  return isTauri() ? invoke<AppInfo>('app_info') : null;
}
