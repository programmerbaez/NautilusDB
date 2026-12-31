import { isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { t } from '$lib/i18n';
import { saveExportFile } from '$lib/services/tauri-bridge';
import type { ExportFormat } from './formats';

export function exportExtension(format: ExportFormat): string {
  if (format === 'csv') return 'csv';
  if (format === 'json') return 'json';
  return 'sql';
}

function exportMime(format: ExportFormat): string {
  if (format === 'csv') return 'text/csv';
  if (format === 'json') return 'application/json';
  return 'application/sql';
}

function exportFilterKey(format: ExportFormat): 'csv' | 'json' | 'sql' {
  if (format === 'csv') return 'csv';
  if (format === 'json') return 'json';
  return 'sql';
}

export function safeFileName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'datos';
}

export interface SaveTransferOptions {
  title: string;
  filterName: string;
  defaultName: string;
  contents: string;
  format: ExportFormat;
}

/** Guarda un archivo exportado en Tauri o lo descarga en el navegador. Devuelve null si se cancela. */
export async function saveTransferFile(options: SaveTransferOptions): Promise<string | null> {
  if (isTauri()) {
    const chosen = await save({
      title: options.title,
      defaultPath: options.defaultName,
      filters: [{ name: options.filterName, extensions: [exportExtension(options.format)] }]
    });
    if (!chosen) return null;
    return saveExportFile(chosen, options.contents);
  }
  const url = URL.createObjectURL(new Blob([options.contents], { type: exportMime(options.format) }));
  const link = document.createElement('a');
  link.href = url;
  link.download = options.defaultName;
  link.click();
  URL.revokeObjectURL(url);
  return link.download;
}

export function transferFilterName(format: ExportFormat): string {
  return t(`transfer.filter.${exportFilterKey(format)}`);
}
