import { i18n } from './locale.svelte';
import { theme } from './theme.svelte';
import { updates } from './updates.svelte';
import { workbench } from './workbench.svelte';
import type { SettingsValues } from './settings';

export function currentSettings(): SettingsValues {
  return {
    theme: theme.preference,
    locale: i18n.preference,
    updateChannel: updates.channel,
    fontSize: workbench.fontSize,
    split: workbench.split,
    pageSize: workbench.pageSize,
    queryTimeout: workbench.queryTimeout,
    confirmDestructive: workbench.confirmDestructive,
    historyEnabled: workbench.historyEnabled,
    historyLimit: workbench.historyLimit,
    historyRetentionDays: workbench.historyRetentionDays,
    editorLineNumbers: workbench.editorLineNumbers,
    editorWordWrap: workbench.editorWordWrap,
    editorTabSize: workbench.editorTabSize
  };
}

export function resetAllSettings() {
  theme.set('system');
  i18n.set('system');
  updates.setChannel('stable');
  workbench.reset();
}
