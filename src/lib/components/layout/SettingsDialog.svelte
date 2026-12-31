<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import { save } from '@tauri-apps/plugin-dialog';
  import { errorMessage, i18n, t, type LocalePreference } from '$lib/i18n';
  import Select from '$lib/components/ui/Select.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { currentSettings, resetAllSettings } from '$lib/stores/app-settings.svelte';
  import {
    EDITOR_TAB_SIZES,
    FONT_SIZES,
    HISTORY_LIMITS,
    HISTORY_RETENTION_DAYS,
    PAGE_SIZES,
    QUERY_TIMEOUT_MAX,
    QUERY_TIMEOUT_MIN,
    serializeSettings,
    type EditorTabSize,
    type FontSize,
    type HistoryLimit,
    type HistoryRetentionDays,
    type PageSize
  } from '$lib/stores/settings';
  import { theme, type ThemePreference } from '$lib/stores/theme.svelte';
  import { workbench } from '$lib/stores/workbench.svelte';
  import { saveExportFile } from '$lib/services/tauri-bridge';

  let { onclose }: { onclose: () => void } = $props();

  let exporting = $state(false);
  let statusKey = $state<'exported' | 'reset' | null>(null);
  let savedPath = $state('');
  let failure = $state<unknown>(null);

  const themes = $derived<{ value: ThemePreference; label: string }[]>([
    { value: 'system', label: t('theme.system') },
    { value: 'light', label: t('theme.light') },
    { value: 'dark', label: t('theme.dark') }
  ]);
  const languages = $derived<{ value: LocalePreference; label: string }[]>([
    { value: 'system', label: t('language.system') },
    { value: 'es', label: t('language.es') },
    { value: 'en', label: t('language.en') }
  ]);
  const fonts = $derived<{ value: FontSize; label: string }[]>(
    FONT_SIZES.map((size) => ({ value: size, label: t('settings.fontSizeOption', { size }) }))
  );
  const tabSizes = $derived<{ value: EditorTabSize; label: string }[]>(
    EDITOR_TAB_SIZES.map((size) => ({
      value: size,
      label: t('settings.editorTabSizeOption', { size })
    }))
  );
  const historyLimits = $derived<{ value: HistoryLimit; label: string }[]>(
    HISTORY_LIMITS.map((count) => ({
      value: count,
      label: t('settings.historyLimitOption', { count })
    }))
  );
  const historyRetentions = $derived<{ value: HistoryRetentionDays; label: string }[]>(
    HISTORY_RETENTION_DAYS.map((days) => ({
      value: days,
      label:
        days === 0
          ? t('settings.historyRetentionNever')
          : t('settings.historyRetentionOption', { days })
    }))
  );
  const pageSizes = $derived<{ value: PageSize; label: string }[]>(
    PAGE_SIZES.map((size) => ({ value: size, label: t('settings.pageSizeOption', { size }) }))
  );

  const statusText = $derived.by(() => {
    if (failure) return errorMessage(failure);
    if (statusKey === 'exported') return t('settings.exported', { path: savedPath });
    if (statusKey === 'reset') return t('settings.resetDone');
    return '';
  });

  function setStatus(key: 'exported' | 'reset') {
    statusKey = key;
    failure = null;
  }

  function changeTimeout(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const value = input.valueAsNumber;
    if (Number.isFinite(value)) workbench.setQueryTimeout(value);
    input.value = String(workbench.queryTimeout);
  }

  async function exportSettings() {
    if (exporting) return;
    exporting = true;
    statusKey = null;
    savedPath = '';
    failure = null;
    try {
      const contents = serializeSettings(currentSettings());
      let path: string;
      if (isTauri()) {
        const chosen = await save({
          title: t('settings.exportDialogTitle'),
          defaultPath: t('settings.exportFileName'),
          filters: [{ name: t('settings.exportFilter'), extensions: ['json'] }]
        });
        if (!chosen) return;
        path = await saveExportFile(chosen, contents);
      } else {
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = t('settings.exportFileName');
        link.click();
        URL.revokeObjectURL(url);
        path = link.download;
      }
      savedPath = path;
      setStatus('exported');
    } catch (error) {
      failure = error;
    } finally {
      exporting = false;
    }
  }

  function resetSettings() {
    resetAllSettings();
    setStatus('reset');
  }
</script>

<dialog aria-labelledby="settings-title" {@attach modal} {onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[440px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id="settings-title" data-dialog-title tabindex="-1" class="text-base font-semibold">{t('settings.title')}</h2>
    <section class="grid gap-2">
      <h3 class="text-sm font-semibold">{t('settings.appearance')}</h3>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('app.themeLabel')}</span>
        <Select label={t('app.themeLabel')} value={theme.preference} options={themes}
          onchange={(value) => theme.set(value)} />
      </div>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.language')}</h3>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('language.label')}</span>
        <Select label={t('language.label')} value={i18n.preference} options={languages}
          onchange={(value) => i18n.set(value)} />
      </div>
      <p class="text-muted">{t('language.hint')}</p>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.editor')}</h3>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('settings.fontSize')}</span>
        <Select label={t('settings.fontSize')} value={workbench.fontSize} options={fonts}
          onchange={(value) => workbench.setFontSize(value)} />
      </div>
      <label class="check-row">
        <input type="checkbox" class="size-4" checked={workbench.editorLineNumbers}
          onchange={(e) => workbench.setEditorLineNumbers(e.currentTarget.checked)} />
        <span>{t('settings.editorLineNumbers')}</span>
      </label>
      <label class="check-row">
        <input type="checkbox" class="size-4" checked={workbench.editorWordWrap}
          onchange={(e) => workbench.setEditorWordWrap(e.currentTarget.checked)} />
        <span>{t('settings.editorWordWrap')}</span>
      </label>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('settings.editorTabSize')}</span>
        <Select label={t('settings.editorTabSize')} value={workbench.editorTabSize} options={tabSizes}
          onchange={(value) => workbench.setEditorTabSize(value)} />
      </div>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.queries')}</h3>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <label for="settings-query-timeout">{t('settings.queryTimeout')}</label>
        <input id="settings-query-timeout" class="field w-24" type="number"
          min={QUERY_TIMEOUT_MIN} max={QUERY_TIMEOUT_MAX} step="5"
          value={workbench.queryTimeout} onchange={changeTimeout} />
      </div>
      <p class="text-muted">{t('settings.queryTimeoutHint')}</p>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.history')}</h3>
      <label class="check-row">
        <input type="checkbox" class="size-4" checked={workbench.historyEnabled}
          onchange={(e) => workbench.setHistoryEnabled(e.currentTarget.checked)} />
        <span>{t('settings.historyEnabled')}</span>
      </label>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('settings.historyLimit')}</span>
        <Select label={t('settings.historyLimit')} value={workbench.historyLimit} options={historyLimits}
          onchange={(value) => workbench.setHistoryLimit(value)} />
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('settings.historyRetention')}</span>
        <Select label={t('settings.historyRetention')} value={workbench.historyRetentionDays}
          options={historyRetentions} onchange={(value) => workbench.setHistoryRetentionDays(value)} />
      </div>
      <p class="text-muted">{t('settings.historyHint')}</p>
      <p class="text-muted">{t('settings.historyPrivacy')}</p>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.security')}</h3>
      <label class="check-row">
        <input type="checkbox" class="size-4" checked={workbench.confirmDestructive}
          onchange={(e) => workbench.setConfirmDestructive(e.currentTarget.checked)} />
        <span>{t('settings.confirmDestructive')}</span>
      </label>
      <p class="text-muted">{t('settings.confirmDestructiveHint')}</p>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.results')}</h3>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('settings.pageSize')}</span>
        <Select label={t('settings.pageSize')} value={workbench.pageSize} options={pageSizes}
          onchange={(value) => workbench.setPageSize(value)} />
      </div>
      <p class="text-muted">{t('settings.pageSizeHint')}</p>
    </section>
    <p role={failure ? 'alert' : 'status'} class="min-h-5 break-words text-muted select-text {failure ? 'text-accent' : ''}">
      {#if exporting}<Spinner />{/if}
      {exporting ? t('settings.exporting') : statusText}
    </p>
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" disabled={exporting} onclick={exportSettings}>
        {exporting ? t('settings.exporting') : t('settings.export')}
      </button>
      <button type="button" class="btn" onclick={resetSettings}>{t('settings.reset')}</button>
      <button type="button" class="btn" onclick={onclose}>{t('settings.close')}</button>
    </div>
  </div>
</dialog>
