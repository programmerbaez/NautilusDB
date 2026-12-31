<script lang="ts">
  import { tick } from 'svelte';
  import { isTauri } from '@tauri-apps/api/core';
  import { save } from '@tauri-apps/plugin-dialog';
  import QueryEditor from '$lib/components/editor/QueryEditor.svelte';
  import DataGrid from '$lib/components/viewers/DataGrid.svelte';
  import JsonTree from '$lib/components/viewers/JsonTree.svelte';
  import EmptyState from '$lib/components/ui/EmptyState.svelte';
  import ExportMenu from '$lib/components/ui/ExportMenu.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { errorMessage, t } from '$lib/i18n';
  import { resultToJson } from '$lib/results/export';
  import { saveExportFile } from '$lib/services/tauri-bridge';
  import {
    documentsToCsv,
    documentsToJson,
    sqlDialect,
    tableToCsv,
    tableToJson,
    tableToSqlInserts,
    type ExportFormat
  } from '$lib/transfer/formats';
  import { safeFileName, saveTransferFile, transferFilterName } from '$lib/transfer/save';
  import { toasts } from '$lib/stores/toast.svelte';
  import { workbench } from '$lib/stores/workbench.svelte';
  import DestructiveConfirmDialog from './DestructiveConfirmDialog.svelte';
  import { destructiveKind, isSqlEngine, type DestructiveKind } from '$lib/sql/destructive';
  import type { Tab } from '$lib/stores/session.svelte';

  let { tab }: { tab: Tab } = $props();
  let editor: ReturnType<typeof QueryEditor>;
  let section: HTMLElement;
  let showHistory = $state(false);
  let exporting = $state(false);
  let exportingData = $state(false);
  let exportingHistory = $state(false);
  let pendingRun = $state<{ query: string; kind: DestructiveKind } | null>(null);
  const entries = $derived(workbench.history.filter((h) => h.profileId === tab.profile.id));
  const run = () => {
    toasts.dismissKind('error');
    const query = editor.current();
    if (workbench.confirmDestructive && isSqlEngine(tab.profile.engine)) {
      const kind = destructiveKind(query);
      if (kind) {
        pendingRun = { query, kind };
        return;
      }
    }
    return tab.run(query);
  };

  function toggleHistory() {
    showHistory = !showHistory;
    if (showHistory) workbench.pruneExpired();
  }

  async function exportHistory() {
    if (exportingHistory || !workbench.history.length) return;
    exportingHistory = true;
    toasts.dismissKind('error');
    try {
      const contents = workbench.exportHistory();
      let path: string;
      if (isTauri()) {
        const chosen = await save({
          title: t('workspace.exportHistoryDialogTitle'),
          defaultPath: t('workspace.exportHistoryFileName'),
          filters: [{ name: t('workspace.exportHistoryFilter'), extensions: ['json'] }]
        });
        if (!chosen) return;
        path = await saveExportFile(chosen, contents);
      } else {
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = t('workspace.exportHistoryFileName');
        link.click();
        URL.revokeObjectURL(url);
        path = link.download;
      }
      toasts.success('workspace.historyExported', { path });
    } catch (error) {
      toasts.errorText(errorMessage(error));
    } finally {
      exportingHistory = false;
    }
  }

  function clearAllHistory() {
    workbench.clearAll();
    toasts.success('workspace.historyCleared');
  }

  async function exportResult() {
    if (!tab.result || exporting) return;
    exporting = true;
    toasts.dismissKind('error');
    try {
      const contents = resultToJson(tab.result);
      let path: string;
      if (isTauri()) {
        const chosen = await save({
          title: t('workspace.exportDialogTitle'),
          defaultPath: t('workspace.exportFileName'),
          filters: [{ name: t('workspace.exportFilter'), extensions: ['json'] }]
        });
        if (!chosen) return;
        path = await saveExportFile(chosen, contents);
      } else {
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = t('workspace.exportFileName');
        link.click();
        URL.revokeObjectURL(url);
        path = link.download;
      }
      toasts.success('workspace.exported', { path });
    } catch (error) {
      toasts.errorText(errorMessage(error));
    } finally {
      exporting = false;
    }
  }

  function resultTarget(tab: Tab): { schema: string | null; name: string } {
    const title = tab.title.trim();
    if (title.includes('.')) {
      const [schema, ...rest] = title.split('.');
      const name = rest.join('.');
      if (schema && name) return { schema, name };
    }
    const match =
      /\bfrom\s+((?:"[^"]+"|`[^`]+`|[a-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|`[^`]+`|[a-z_][\w$]*))?)/i.exec(
        tab.text
      );
    if (match) {
      const parts = match[1]
        .split('.')
        .map((part) => part.trim().replace(/^["`]|["`]$/g, ''));
      if (parts.length === 2 && parts[0] && parts[1]) return { schema: parts[0], name: parts[1] };
      if (parts.length === 1 && parts[0]) return { schema: null, name: parts[0] };
    }
    return { schema: null, name: 'resultados' };
  }

  const exportItems = $derived.by(() => {
    const result = tab.result;
    const sqlEnabled =
      result?.type === 'table' && !!tab.profile.engine && isSqlEngine(tab.profile.engine);
    return [
      { format: 'csv' as ExportFormat, label: t('transfer.formatCsv') },
      { format: 'json' as ExportFormat, label: t('transfer.formatJson') },
      { format: 'sql' as ExportFormat, label: t('transfer.formatSql'), disabled: !sqlEnabled }
    ];
  });

  async function exportData(format: ExportFormat) {
    const result = tab.result;
    if (!result || exportingData || format === 'sql-dump') return;
    exportingData = true;
    toasts.dismissKind('error');
    try {
      let contents: string;
      let base: string;
      if (result.type === 'table') {
        if (format === 'sql') {
          const target = resultTarget(tab);
          contents = tableToSqlInserts(
            result.columns,
            result.rows,
            target.name,
            sqlDialect(tab.profile.engine),
            target.schema
          );
          base = target.name;
        } else {
          contents =
            format === 'csv'
              ? tableToCsv(result.columns, result.rows)
              : tableToJson(result.columns, result.rows);
          base = resultTarget(tab).name;
        }
      } else {
        if (format === 'sql') return;
        contents =
          format === 'csv'
            ? documentsToCsv(result.documents)
            : documentsToJson(result.documents);
        base = 'documentos';
      }
      const extension = format === 'sql' ? 'sql' : format;
      const path = await saveTransferFile({
        title: t('workspace.exportDataDialogTitle'),
        filterName: transferFilterName(format),
        defaultName: `nautilus-${safeFileName(base)}.${extension}`,
        contents,
        format
      });
      if (path) toasts.success('transfer.exported', { path });
    } catch (error) {
      toasts.errorText(errorMessage(error));
    } finally {
      exportingData = false;
    }
  }

  function drag(event: PointerEvent) {
    if (!event.buttons) return;
    const box = section.getBoundingClientRect();
    workbench.resize(((event.clientY - box.top) / box.height) * 100);
  }

  function resizeKey(event: KeyboardEvent) {
    const step = event.shiftKey ? 10 : 2;
    let next: number | null = null;
    if (event.key === 'ArrowUp') next = workbench.split - step;
    else if (event.key === 'ArrowDown') next = workbench.split + step;
    else if (event.key === 'Home') next = 15;
    else if (event.key === 'End') next = 75;
    if (next === null) return;
    event.preventDefault();
    workbench.resize(next);
  }

  async function useHistory(query: string) {
    tab.text = query;
    showHistory = false;
    await tick();
    editor?.focus();
  }
</script>

<section bind:this={section} id="workspace-panel" aria-labelledby={tab.id}
  class="relative grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(60px,var(--split))_auto_auto_minmax(80px,1fr)] overflow-auto"
  style="--split: {workbench.split}%">
  <div class="min-h-0" style="font-size: {workbench.fontSize}px"><QueryEditor bind:this={editor} {tab} {run} /></div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div role="separator" tabindex="0" aria-orientation="horizontal" aria-label={t('workspace.splitterAria')}
    aria-valuemin={15} aria-valuemax={75} aria-valuenow={Math.round(workbench.split)}
    class="splitter" onkeydown={resizeKey}
    onpointerdown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onpointermove={drag}></div>
  <div class="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
    <button type="button" class="btn bg-accent text-bg" disabled={tab.busy} onclick={run}>
      {#if tab.busy}<Spinner />{/if}
      {t('workspace.run')}
    </button>
    <span class="min-w-0 max-w-48 truncate text-muted">{tab.profile.name}</span>
    <button type="button" class="btn" aria-expanded={showHistory}
      aria-controls={showHistory ? 'history-panel' : undefined}
      onclick={toggleHistory}>{t('workspace.history')}</button>
    <div class="ml-auto flex flex-wrap items-center gap-2">
      <button type="button" class="btn" disabled={tab.busy || exporting || !tab.result}
        title={t('workspace.exportTitle')} onclick={exportResult}>
        {exporting ? t('workspace.exporting') : t('workspace.export')}
      </button>
      <ExportMenu items={exportItems} disabled={tab.busy || exportingData || !tab.result}
        label={exportingData ? t('workspace.exporting') : t('workspace.exportData')}
        title={t('workspace.exportDataTitle')} onselect={(format) => void exportData(format)} />
      <span class="whitespace-nowrap">{t('workspace.page', { page: tab.page + 1 })}</span>
      <button type="button" class="btn" disabled={tab.busy || tab.page === 0} onclick={() => tab.turn(-1)}>{t('workspace.previous')}</button>
      <button type="button" class="btn" disabled={tab.busy || !tab.result?.hasMore} onclick={() => tab.turn(1)}>{t('workspace.next')}</button>
    </div>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div role="region" aria-label={t('workspace.resultsAria')} tabindex="0" aria-busy={tab.busy}
    class="flex min-h-0 flex-col overflow-hidden">
    {#if showHistory}
      <div class="min-h-0 flex-1 overflow-auto">
        <div class="grid gap-2 border-b border-line p-3">
          <p class="text-muted">{t('workspace.historyPrivacy')}</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn" disabled={!workbench.history.length || exportingHistory}
              onclick={exportHistory}>
              {exportingHistory ? t('workspace.exporting') : t('workspace.exportHistory')}
            </button>
            <button type="button" class="btn" disabled={!workbench.history.length}
              onclick={clearAllHistory}>{t('workspace.clearAllHistory')}</button>
          </div>
        </div>
        <ul id="history-panel" class="grid gap-0.5 p-2">
          {#each entries as h (h.at + h.query)}
            <li><button type="button" class="min-h-8 w-full truncate rounded px-2 py-1 text-left font-mono hover:bg-panel"
              title={new Date(h.at).toLocaleString()} onclick={() => useHistory(h.query)}>{h.query}</button></li>
          {:else}
            <li><EmptyState text={t('workspace.noHistory')} class="p-2" /></li>
          {/each}
        </ul>
        {#if entries.length}<button type="button" class="btn m-3" onclick={() => workbench.clear(tab.profile.id)}>{t('workspace.clearHistory')}</button>{/if}
      </div>
    {:else}
    {#if tab.busy}
      <div class="min-h-0 flex-1 overflow-auto p-3"><Spinner label={t('workspace.running')} /></div>
    {:else if tab.result}
      {#if tab.result.hasMore}
        <p role="status" class="border-b border-line bg-panel px-3 py-1.5 text-muted">
          {t('workspace.limitNotice', { limit: tab.pageSize })}
        </p>
      {/if}
      {#if tab.result.type === 'table'}
        {#if tab.result.columns.length}
          <div class="min-h-0 flex-1">
            {#key tab.result}<DataGrid columns={tab.result.columns} rows={tab.result.rows} />{/key}
          </div>
        {:else}
          <div class="min-h-0 flex-1 overflow-auto">
            <EmptyState text={t('workspace.noRows', { affected: tab.result.affected })} class="p-3" />
          </div>
        {/if}
      {:else}
        <div class="min-h-0 flex-1 overflow-auto p-3">
          {#key tab.result}
            {#each tab.result.documents as document, i (i)}
              <JsonTree name={String(tab.page * tab.pageSize + i + 1)} value={document} open={tab.result.documents.length === 1} />
            {:else}
              <EmptyState text={t('workspace.noResults')} />
            {/each}
          {/key}
        </div>
      {/if}
    {/if}
    {/if}
  </div>
</section>

{#if pendingRun}
  <DestructiveConfirmDialog query={pendingRun.query} kind={pendingRun.kind}
    onconfirm={() => {
      const query = pendingRun?.query;
      pendingRun = null;
      if (query !== undefined) void tab.run(query);
    }}
    oncancel={() => (pendingRun = null)} />
{/if}
