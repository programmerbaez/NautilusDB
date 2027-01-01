import { localizeBackendDetail, type ErrorCodeKey } from '$lib/i18n/catalog';
import { i18n } from '$lib/stores/locale.svelte';

export interface AppErrorInfo {
  code: string;
  message: string;
  action: string;
  detail: string;
  fingerprint?: string;
  host?: string;
  port?: number;
  algorithm?: string;
}

export interface SshHostInfo {
  fingerprint: string;
  host: string;
  port: number;
  algorithm: string;
}

export function parseError(error: unknown): AppErrorInfo {
  if (typeof error === 'object' && error && 'message' in error) {
    const data = error as Record<string, unknown>;
    const info: AppErrorInfo = {
      code: typeof data.code === 'string' ? data.code : '',
      message: String(data.message),
      action: typeof data.action === 'string' ? data.action : '',
      detail: typeof data.detail === 'string' ? data.detail : ''
    };
    if (typeof data.fingerprint === 'string') info.fingerprint = data.fingerprint;
    if (typeof data.host === 'string') info.host = data.host;
    if (typeof data.port === 'number') info.port = data.port;
    if (typeof data.algorithm === 'string') info.algorithm = data.algorithm;
    return info;
  }
  return { code: '', message: String(error), action: '', detail: '' };
}

/** Extrae los datos de un host SSH desconocido que requiere confirmación explícita. */
export function sshHostUnknown(error: unknown): SshHostInfo | null {
  const info = parseError(error);
  if (
    info.code === 'ssh-host-unknown' &&
    info.fingerprint &&
    info.host &&
    typeof info.port === 'number'
  ) {
    return {
      fingerprint: info.fingerprint,
      host: info.host,
      port: info.port,
      algorithm: info.algorithm ?? ''
    };
  }
  return null;
}

export function errorMessage(error: unknown): string {
  const { code, message, detail } = parseError(error);
  const catalog = i18n.catalog;
  if (!code) {
    return localizeBackendDetail(detail || message, catalog.backend);
  }
  const raw = localizeBackendDetail(detail || message, catalog.backend);
  if (code === 'invalid') {
    return `${raw || catalog.errors.invalid.title} [${code}]`;
  }
  const entry = catalog.errors[code as ErrorCodeKey] ?? catalog.errors.unknown;
  return `${[entry.title, raw, entry.action].filter(Boolean).join(' ')} [${code}]`;
}
