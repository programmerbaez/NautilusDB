import { localizeBackendDetail, type ErrorCodeKey } from '$lib/i18n/catalog';
import { i18n } from '$lib/stores/locale.svelte';

export interface AppErrorInfo {
  code: string;
  message: string;
  action: string;
  detail: string;
}

export function parseError(error: unknown): AppErrorInfo {
  if (typeof error === 'object' && error && 'message' in error) {
    const data = error as Record<string, unknown>;
    return {
      code: typeof data.code === 'string' ? data.code : '',
      message: String(data.message),
      action: typeof data.action === 'string' ? data.action : '',
      detail: typeof data.detail === 'string' ? data.detail : ''
    };
  }
  return { code: '', message: String(error), action: '', detail: '' };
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
