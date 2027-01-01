<script lang="ts">
  import { tick } from 'svelte';
  import Play from '@lucide/svelte/icons/play';
  import Square from '@lucide/svelte/icons/square';
  import Star from '@lucide/svelte/icons/star';
  import Lock from '@lucide/svelte/icons/lock';
  import { isTauri } from '@tauri-apps/api/core';
  import { save } from '@tauri-apps/plugin-dialog';
  import QueryEditor from '$lib/components/editor/QueryEditor.svelte';
  import DataGrid from '$lib/components/viewers/DataGrid.svelte';
  import JsonTree from '$lib/components/viewers/JsonTree.svelte';
  import RedisValueView from '$lib/components/viewers/RedisValueView.svelte';
  import EmptyState from '$lib/components/ui/EmptyState.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import ExportMenu from '$lib/components/ui/ExportMenu.svelte';
  import ExportOptionsDialog from './ExportOptionsDialog.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { errorMessage, t } from '$lib/i18n';
  import { resultToJson } from '$lib/results/export';
  import { orderByQuery } from '$lib/sql/order';
  import type { ResultExportFormat, ResultExportOptions } from '$lib/transfer/result-export';
  import { filterHistory, type HistoryRange } from '$lib/history/history';
  import ConfirmDeleteDialog from '$lib/components/ui/ConfirmDeleteDialog.svelte';
  import TextEditDialog from '$lib/components/ui/TextEditDialog.svelte';
  import RedisHashDialog from '$lib/components/ui/RedisHashDialog.svelte';
  import {
    deleteDocument as apiDeleteDocument,
    deleteRow as apiDeleteRow,
    insertDocument as apiInsertDocument,
    insertRow as apiInsertRow,
    redisEdit as apiRedisEdit,
    redisSelectDatabase as apiRedisSelectDatabase,
    saveExportFile,
    updateDocument as apiUpdateDocument,
    updateRow as apiUpdateRow
  } from '$lib/services/tauri-bridge';
  import {
    documentIdJson,
    documentText,
    parseDocumentObject,
    redisHashPairs,
    redisStringValue,
    type RedisField
  } from '$lib/edit/documents';
  import { tableEditBlocker, type TableBlocker } from '$lib/edit/row';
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
  import { redisState } from '$lib/stores/redis.svelte';
  import { redisBlockingCommand, redisWriteCommand } from '$lib/redis/commands';
  import { workbench } from '$lib/stores/workbench.svelte';
  import DestructiveConfirmDialog from './DestructiveConfirmDialog.svelte';
  import RedisWriteConfirmDialog from './RedisWriteConfirmDialog.svelte';
  import { destructiveKind, isSqlEngine, type DestructiveKind } from '$lib/sql/destructive';
  import type { Tab } from '$lib/stores/session.svelte';
  import type { Cell, EditValue } from '$lib/types/database';

  let { tab }: { tab: Tab } = $props();
  let editor: ReturnType<typeof QueryEditor>;
  let section: HTMLElement;
  let showHistory = $state(false);
  let historySearch = $state('');
  let historyRange = $state<HistoryRange>('all');
  let historyFavorites = $state(false);
  let exporting = $state(false);
  let exportingData = $state(false);
  let exportingHistory = $state(false);
  let exportDialog = $state<{
    format: ResultExportFormat;
    initialTable: string;
    initialSchema: string | null;
  } | null>(null);
  let sortState = $state<{ column: number; direction: 'asc' | 'desc' } | null>(null);
  let rowFilter = $state('');
  let pendingRun = $state<{ query: string; kind: DestructiveKind } | null>(null);
  let pendingRedisWrite = $state<{ query: string; command: string } | null>(null);
  let mongoDialog = $state<
    | { mode: 'insert'; database: string; collection: string; initial: string }
    | { mode: 'edit'; database: string; collection: string; documentId: string; initial: string }
    | null
  >(null);
  let mongoDelete = $state<{
    database: string;
    collection: string;
    documentId: string;
  } | null>(null);
  let redisStringDialog = $state<{ key: string; initial: string } | null>(null);
  let redisHashDialog = $state<{ key: string; fields: RedisField[] } | null>(null);
  let redisDelete = $state<{ key: string } | null>(null);

  const activeResult = $derived(tab.activeResult);
  const resultCount = $derived(tab.results.length);
  const sqlEditor = $derived(isSqlEngine(tab.profile.engine));
  const isMulti = $derived(tab.result?.type === 'multi');
  const tableResult = $derived(activeResult?.type === 'table' ? activeResult : null);
  const tableBlocker = $derived.by<TableBlocker | null>(() =>
    tableResult ? tableEditBlocker(tab.profile, tableResult) : null
  );
  const tableEditable = $derived(
    !isMulti && !!tableResult && !!tableResult.edit && tableBlocker === null
  );
  const tableReadOnlyReason = $derived.by(() => {
    if (!tableResult) return '';
    if (isMulti) return t('grid.readOnlyMulti');
    if (tab.profile.readOnly) return t('grid.readOnlyProfile');
    if (tableBlocker === 'view') return t('grid.readOnlyView');
    if (tableBlocker === 'noPk') return t('grid.readOnlyNoPk');
    if (tableBlocker === 'query') return t('grid.readOnlyQuery');
    return '';
  });
  const documentResult = $derived(activeResult?.type === 'documents' ? activeResult : null);
  const documentEdit = $derived(documentResult?.edit ?? null);
  const mongoEdit = $derived(documentEdit?.engine === 'mongo' ? documentEdit : null);
  const redisTarget = $derived(documentEdit?.engine === 'redis' ? documentEdit : null);
  const canEditDocuments = $derived(!tab.profile.readOnly);
  const initialRedisDb = (() => {
    const db = Number(tab.profile.database);
    return Number.isInteger(db) && db >= 0 ? db : 0;
  })();
  const redisDb = $derived(redisState.database(tab.profile.id, initialRedisDb));
  const redisDbOptions = $derived.by(() => {
    const max = Math.max(15, redisDb);
    return Array.from({ length: max + 1 }, (_, db) => ({
      value: db,
      label: t('redis.databaseOption', { db })
    }));
  });

  async function changeRedisDatabase(value: number) {
    if (value === redisDb || tab.busy) return;
    toasts.dismissKind('error');
    try {
      await apiRedisSelectDatabase(tab.profile.id, value);
      redisState.setDatabase(tab.profile.id, value);
      toasts.success('redis.databaseChanged', { db: value });
      await tab.refresh();
    } catch (error) {
      toasts.errorText(errorMessage(error));
    }
  }

  async function updateRow(keys: EditValue[], changes: EditValue[]) {
    const target = tableResult?.edit;
    if (!target) throw new Error(t('grid.readOnlyQuery'));
    const outcome = await apiUpdateRow(
      tab.profile.id,
      target.schema,
      target.table,
      keys,
      changes
    );
    toasts.success('grid.updated', { count: outcome.affected });
    await tab.refresh();
    return outcome.affected;
  }

  async function insertRow(values: EditValue[]) {
    const target = tableResult?.edit;
    if (!target) throw new Error(t('grid.readOnlyQuery'));
    const outcome = await apiInsertRow(tab.profile.id, target.schema, target.table, values);
    toasts.success('grid.inserted', { count: outcome.affected });
    await tab.refresh();
    return outcome.affected;
  }

  async function deleteRow(keys: EditValue[]) {
    const target = tableResult?.edit;
    if (!target) throw new Error(t('grid.readOnlyQuery'));
    const outcome = await apiDeleteRow(tab.profile.id, target.schema, target.table, keys);
    toasts.success('grid.deleted', { count: outcome.affected });
    await tab.refresh();
    return outcome.affected;
  }

  function openMongoInsert() {
    const target = mongoEdit;
    if (!target || !canEditDocuments) return;
    mongoDialog = {
      mode: 'insert',
      database: target.database,
      collection: target.collection,
      initial: '{\n  \n}'
    };
  }

  function openMongoEdit(index: number, document: unknown) {
    const target = mongoEdit;
    if (!target || !canEditDocuments) return;
    const documentId = documentIdJson(document);
    if (!documentId) {
      toasts.errorText(t('grid.documentIdMissing'));
      return;
    }
    mongoDialog = {
      mode: 'edit',
      database: target.database,
      collection: target.collection,
      documentId,
      initial: documentText(document)
    };
  }

  function openMongoDelete(document: unknown) {
    const target = mongoEdit;
    if (!target || !canEditDocuments) return;
    const documentId = documentIdJson(document);
    if (!documentId) {
      toasts.errorText(t('grid.documentIdMissing'));
      return;
    }
    mongoDelete = {
      database: target.database,
      collection: target.collection,
      documentId
    };
  }

  async function saveMongo(text: string) {
    const dialog = mongoDialog;
    if (!dialog) return;
    if (dialog.mode === 'insert') {
      const outcome = await apiInsertDocument(
        tab.profile.id,
        dialog.database,
        dialog.collection,
        text
      );
      toasts.success('grid.documentInserted', { count: outcome.affected });
    } else {
      const outcome = await apiUpdateDocument(
        tab.profile.id,
        dialog.database,
        dialog.collection,
        dialog.documentId,
        text
      );
      toasts.success('grid.documentUpdated', { count: outcome.affected });
    }
    await tab.refresh();
  }

  async function confirmMongoDelete() {
    const target = mongoDelete;
    if (!target) return;
    const outcome = await apiDeleteDocument(
      tab.profile.id,
      target.database,
      target.collection,
      target.documentId
    );
    toasts.success('grid.documentDeleted', { count: outcome.affected });
    await tab.refresh();
  }

  function openRedisString() {
    const target = redisTarget;
    if (!target || !canEditDocuments || !documentResult || target.kind !== 'string') return;
    redisStringDialog = {
      key: target.key,
      initial: redisStringValue(documentResult.documents)
    };
  }

  function openRedisHash() {
    const target = redisTarget;
    if (!target || !canEditDocuments || !documentResult || target.kind !== 'hash') return;
    redisHashDialog = {
      key: target.key,
      fields: redisHashPairs(documentResult.documents)
    };
  }

  async function saveRedisString(text: string) {
    const dialog = redisStringDialog;
    if (!dialog) return;
    const outcome = await apiRedisEdit(tab.profile.id, dialog.key, 'set', null, {
      kind: 'text',
      value: text
    });
    toasts.success('grid.redisSaved', { count: outcome.affected });
    await tab.refresh();
  }

  async function redisHashAction(
    key: string,
    action: 'hset' | 'hdel',
    field: string,
    value?: Cell
  ) {
    const outcome = await apiRedisEdit(
      tab.profile.id,
      key,
      action,
      field,
      action === 'hset' ? (value ?? null) : null
    );
    toasts.success(action === 'hset' ? 'grid.redisSaved' : 'grid.redisRemoved', {
      count: outcome.affected
    });
    await tab.refresh();
  }

  async function redisHashDelete(key: string) {
    const outcome = await apiRedisEdit(tab.profile.id, key, 'del', null, null);
    toasts.success('grid.redisRemoved', { count: outcome.affected });
    redisState.bump(tab.profile.id);
    await tab.refresh();
  }

  async function confirmRedisDelete() {
    const target = redisDelete;
    if (!target) return;
    const outcome = await apiRedisEdit(tab.profile.id, target.key, 'del', null, null);
    toasts.success('grid.redisRemoved', { count: outcome.affected });
    redisState.bump(tab.profile.id);
    await tab.refresh();
  }
  const profileHistory = $derived(workbench.history.filter((h) => h.profileId === tab.profile.id));
  const entries = $derived(
    filterHistory(profileHistory, {
      search: historySearch,
      range: historyRange,
      favoritesOnly: historyFavorites
    })
  );
  const historyRanges = $derived<{ value: HistoryRange; label: string }[]>([
    { value: 'all', label: t('workspace.historyRange.all') },
    { value: 'day', label: t('workspace.historyRange.day') },
    { value: 'week', label: t('workspace.historyRange.week') },
    { value: 'month', label: t('workspace.historyRange.month') }
  ]);

  async function executeRedis(query: string) {
    await tab.run(query);
    if (!tab.error && redisWriteCommand(query)) redisState.bump(tab.profile.id);
  }

  function runQueryText(query: string) {
    toasts.dismissKind('error');
    sortState = null;
    rowFilter = '';
    if (tab.profile.engine === 'redis') {
      const blocked = redisBlockingCommand(query);
      if (blocked) {
        toasts.errorText(t('redis.blockedCommand', { command: blocked }));
        return;
      }
      if (workbench.confirmDestructive) {
        const command = redisWriteCommand(query);
        if (command) {
          pendingRedisWrite = { query, command };
          return;
        }
      }
      return executeRedis(query);
    }
    if (workbench.confirmDestructive && isSqlEngine(tab.profile.engine)) {
      const kind = destructiveKind(query);
      if (kind) {
        pendingRun = { query, kind };
        return;
      }
    }
    return tab.run(query);
  }

  const run = () => runQueryText(editor.current());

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
    const result = activeResult;
    const sqlEnabled =
      result?.type === 'table' && !!tab.profile.engine && isSqlEngine(tab.profile.engine);
    return [
      { format: 'csv' as ExportFormat, label: t('transfer.formatCsv') },
      { format: 'json' as ExportFormat, label: t('transfer.formatJson') },
      { format: 'sql' as ExportFormat, label: t('transfer.formatSql'), disabled: !sqlEnabled }
    ];
  });

  function openExportOptions(format: ExportFormat) {
    const result = activeResult;
    if (!result || exportingData || format === 'sql-dump') return;
    const target = result.type === 'table' ? resultTarget(tab) : { schema: null, name: 'documentos' };
    exportDialog = {
      format: format === 'sql' ? 'sql' : format === 'csv' ? 'csv' : 'json',
      initialTable: target.name,
      initialSchema: target.schema
    };
  }

  async function exportData(options: ResultExportOptions) {
    const result = activeResult;
    if (!result || exportingData) return;
    exportingData = true;
    toasts.dismissKind('error');
    try {
      const target = resultTarget(tab);
      const format = options.format;
      let contents: string;
      let base: string;
      if (result.type === 'table') {
        if (format === 'sql') {
          const tableName = options.table.trim() || target.name;
          contents = tableToSqlInserts(
            result.columns,
            result.rows,
            tableName,
            options.dialect,
            options.schema
          );
          base = tableName;
        } else {
          contents =
            format === 'csv'
              ? tableToCsv(result.columns, result.rows, options.delimiter, {
                  headers: options.headers,
                  nullText: options.nullText
                })
              : tableToJson(result.columns, result.rows, options.pretty);
          base = target.name;
        }
      } else {
        if (format === 'sql') throw new Error(t('workspace.exportOptionsFormat', { format: 'SQL' }));
        contents =
          format === 'csv'
            ? documentsToCsv(result.documents, options.delimiter, {
                headers: options.headers,
                nullText: options.nullText
              })
            : documentsToJson(result.documents, options.pretty);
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
      throw error;
    } finally {
      exportingData = false;
    }
  }

  async function sortColumn(column: number) {
    if (!tableResult || tab.busy) return;
    const current = sortState;
    sortState =
      !current || current.column !== column
        ? { column, direction: 'asc' }
        : current.direction === 'asc'
          ? { column, direction: 'desc' }
          : null;
    if (!isSqlEngine(tab.profile.engine)) return;
    const targetColumn = tableResult.columns[column];
    const base = tab.lastExecuted;
    if (!targetColumn || !base.trim()) return;
    const ordered = sortState
      ? orderByQuery(base, targetColumn.name, sortState.direction, sqlDialect(tab.profile.engine))
      : base;
    if (!ordered || ordered === tab.appliedQuery) return;
    await tab.run(ordered, 0, false, true);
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

  async function rerunHistory(query: string) {
    tab.text = query;
    showHistory = false;
    await tick();
    editor?.focus();
    runQueryText(query);
  }

  async function selectResultTab(index: number, focus = false) {
    tab.selectResult(index);
    if (!focus) return;
    await tick();
    document.getElementById(`${tab.id}-result-tab-${tab.resultIndex}`)?.focus();
  }

  function onResultTabKeydown(event: KeyboardEvent, index: number) {
    const count = resultCount;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (index + 1) % count;
    else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next === null) return;
    event.preventDefault();
    void selectResultTab(next, true);
  }
</script>

<section bind:this={section} id="workspace-panel" aria-labelledby={tab.id}
  class="relative grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(60px,var(--split))_auto_auto_minmax(200px,1fr)] overflow-auto"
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
    <button type="button" class="btn" disabled={!tab.busy} title={t('workspace.stopTitle')}
      onclick={() => void tab.cancel()}>
      <Square size={12} aria-hidden="true" />
      {t('workspace.stop')}
    </button>
    <button type="button" class="btn" title={t('workspace.formatTitle')} disabled={!sqlEditor}
      onclick={() => editor?.format()}>{t('workspace.format')}</button>
    <button type="button" class="btn" title={t('workspace.commentTitle')} disabled={!sqlEditor}
      onclick={() => editor?.toggleComment()}>{t('workspace.comment')}</button>
    <span class="min-w-0 max-w-48 truncate text-muted">{tab.profile.name}</span>
    {#if tab.profile.readOnly}
      <span class="inline-flex shrink-0 items-center gap-1 rounded-full border border-control px-2 py-0.5 text-xs text-muted"
        title={t('workspace.readOnlyTitle')}>
        <Lock size={12} aria-hidden="true" />
        {t('workspace.readOnlyBadge')}
      </span>
    {/if}
    {#if tab.profile.engine === 'redis'}
      <div class="w-28">
        <Select label={t('redis.database')} value={redisDb} options={redisDbOptions}
          onchange={(value) => void changeRedisDatabase(value)} />
      </div>
    {/if}
    <button type="button" class="btn" aria-expanded={showHistory}
      aria-controls={showHistory ? 'history-panel' : undefined}
      onclick={toggleHistory}>{t('workspace.history')}</button>
    <div class="ml-auto flex flex-wrap items-center gap-2">
      <button type="button" class="btn" disabled={tab.busy || exporting || !tab.result}
        title={t('workspace.exportTitle')} onclick={exportResult}>
        {exporting ? t('workspace.exporting') : t('workspace.export')}
      </button>
      <ExportMenu items={exportItems} disabled={tab.busy || exportingData || !activeResult}
        label={exportingData ? t('workspace.exporting') : t('workspace.exportData')}
        title={t('workspace.exportDataTitle')} onselect={openExportOptions} />
      {#if !isMulti}
        <span class="whitespace-nowrap">{t('workspace.page', { page: tab.page + 1 })}</span>
      {/if}
      <button type="button" class="btn" disabled={tab.busy || isMulti || tab.page === 0} onclick={() => tab.turn(-1)}>{t('workspace.previous')}</button>
      <button type="button" class="btn" disabled={tab.busy || isMulti || !activeResult?.hasMore} onclick={() => tab.turn(1)}>{t('workspace.next')}</button>
    </div>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div role="region" aria-label={t('workspace.resultsAria')} tabindex="0" aria-busy={tab.busy}
    class="flex min-h-0 flex-col overflow-hidden">
    {#if showHistory}
      <div class="min-h-0 flex-1 overflow-auto">
        <div class="grid gap-2 border-b border-line p-3">
          <p class="text-muted">{t('workspace.historyPrivacy')}</p>
          <div class="flex flex-wrap items-center gap-2">
            <input type="search" class="field min-w-40 flex-1" placeholder={t('workspace.historySearchPlaceholder')}
              aria-label={t('workspace.historySearchAria')} autocomplete="off" spellcheck="false"
              bind:value={historySearch} />
            <div class="w-44">
              <Select label={t('workspace.historyRange')} value={historyRange} options={historyRanges}
                onchange={(value) => (historyRange = value)} />
            </div>
            <label class="flex min-h-8 items-center gap-1.5 text-sm">
              <input type="checkbox" bind:checked={historyFavorites} />
              {t('workspace.historyFavoritesOnly')}
            </label>
          </div>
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
          {#each entries as h (h.profileId + '\u0000' + h.query)}
            <li class="flex items-center gap-0.5">
              <button type="button" class="icon-btn" aria-pressed={h.favorite ? 'true' : 'false'}
                aria-label={h.favorite ? t('workspace.historyUnfavorite', { query: h.query }) : t('workspace.historyFavorite', { query: h.query })}
                title={h.favorite ? t('workspace.historyUnfavorite', { query: h.query }) : t('workspace.historyFavorite', { query: h.query })}
                onclick={() => workbench.toggleFavorite(tab.profile.id, h.query)}>
                <Star size={14} aria-hidden="true" fill={h.favorite ? 'currentColor' : 'none'} />
              </button>
              <button type="button" class="min-h-8 min-w-0 flex-1 truncate rounded px-2 py-1 text-left font-mono hover:bg-panel"
                title={new Date(h.at).toLocaleString()} onclick={() => useHistory(h.query)}>{h.query}</button>
              <button type="button" class="icon-btn" aria-label={t('workspace.historyRerunQuery', { query: h.query })}
                title={t('workspace.historyRerun')} onclick={() => void rerunHistory(h.query)}>
                <Play size={14} aria-hidden="true" />
              </button>
            </li>
          {:else}
            <li><EmptyState text={profileHistory.length ? t('workspace.noHistoryMatch') : t('workspace.noHistory')} class="p-2" /></li>
          {/each}
        </ul>
        {#if profileHistory.length}<button type="button" class="btn m-3" onclick={() => workbench.clear(tab.profile.id)}>{t('workspace.clearHistory')}</button>{/if}
      </div>
    {:else}
    {#if tab.busy}
      <div class="min-h-0 flex-1 overflow-auto p-3"><Spinner label={t('workspace.running')} /></div>
    {:else if tab.result}
      {#if resultCount > 1}
        <div role="tablist" aria-label={t('workspace.resultsTabsAria')}
          class="flex shrink-0 flex-wrap gap-1 border-b border-line bg-panel px-2 py-1">
          {#each tab.results as _, index (index)}
            <button type="button" role="tab" id={`${tab.id}-result-tab-${index}`}
              aria-selected={tab.resultIndex === index}
              aria-controls={`${tab.id}-result-panel`}
              tabindex={tab.resultIndex === index ? 0 : -1}
              class="btn min-h-8 {tab.resultIndex === index ? 'border-accent bg-accent/15 text-fg' : ''}"
              onclick={() => void selectResultTab(index)}
              onkeydown={(event) => onResultTabKeydown(event, index)}>
              {t('workspace.resultTab', { index: index + 1 })}
            </button>
          {/each}
        </div>
      {/if}
      <div role={resultCount > 1 ? 'tabpanel' : undefined}
        id={resultCount > 1 ? `${tab.id}-result-panel` : undefined}
        aria-labelledby={resultCount > 1 ? `${tab.id}-result-tab-${tab.resultIndex}` : undefined}
        class="flex min-h-0 flex-1 flex-col overflow-hidden">
        {#if activeResult?.hasMore}
          <p role="status" class="border-b border-line bg-panel px-3 py-1.5 text-muted">
            {t('workspace.limitNotice', { limit: tab.pageSize })}
          </p>
        {/if}
        {#if tableResult}
          {#if tableResult.columns.length}
            <div class="min-h-0 flex-1">
              {#key activeResult}
                <DataGrid columns={tableResult.columns} rows={tableResult.rows}
                  edit={tableResult.edit ?? null} editable={tableEditable}
                  readOnlyReason={tableReadOnlyReason}
                  bind:sort={sortState} bind:filter={rowFilter}
                  columnWidths={tab.columnWidths}
                  onsort={(column) => void sortColumn(column)}
                  onwidthschange={(widths) => (tab.columnWidths = widths)}
                  onupdate={updateRow} oninsert={insertRow} ondelete={deleteRow} />
              {/key}
            </div>
          {:else}
            <div class="min-h-0 flex-1 overflow-auto">
              <EmptyState text={t('workspace.noRows', { affected: tableResult.affected })} class="p-3" />
            </div>
          {/if}
        {:else if documentResult}
          <div class="flex min-h-0 flex-1 flex-col">
            {#if mongoEdit && canEditDocuments}
              <div role="toolbar" aria-label={t('grid.editToolbar')}
                class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
                <span class="min-w-0 truncate text-xs text-muted">
                  {t('grid.documentsTarget', { collection: `${mongoEdit.database}.${mongoEdit.collection}` })}
                </span>
                <button type="button" class="btn ml-auto" onclick={openMongoInsert}>
                  {t('grid.insertDocument')}
                </button>
              </div>
            {:else if tab.profile.readOnly && (mongoEdit || redisTarget)}
              <p role="status" class="shrink-0 border-b border-line bg-panel px-3 py-1.5 text-xs text-muted">
                {t('grid.readOnlyProfile')}
              </p>
            {:else if redisTarget && canEditDocuments}
              <div role="toolbar" aria-label={t('grid.editToolbar')}
                class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
                <span class="min-w-0 truncate font-mono text-xs text-muted" title={redisTarget.key}>
                  {redisTarget.key}
                </span>
                {#if redisTarget.kind === 'string'}
                  <button type="button" class="btn ml-auto" onclick={openRedisString}>
                    {t('grid.editValue')}
                  </button>
                {:else if redisTarget.kind === 'hash'}
                  <button type="button" class="btn ml-auto" onclick={openRedisHash}>
                    {t('grid.editHash')}
                  </button>
                {/if}
                <button type="button" class={redisTarget.kind === 'string' || redisTarget.kind === 'hash' ? 'btn' : 'btn ml-auto'}
                  onclick={() => (redisDelete = { key: redisTarget.key })}>
                  {t('grid.deleteKey')}
                </button>
              </div>
              {#if redisTarget.kind !== 'string' && redisTarget.kind !== 'hash'}
                <p role="status" class="shrink-0 border-b border-line bg-panel px-3 py-1.5 text-xs text-muted">
                  {t('grid.redisReadOnlyType', { kind: redisTarget.kind || 'unknown' })}
                </p>
              {/if}
            {/if}
            <div class="min-h-0 flex-1 overflow-auto p-3">
              {#key activeResult}
                {#if tab.profile.engine === 'redis' && redisTarget}
                  <RedisValueView documents={documentResult.documents} kind={redisTarget.kind} keyName={redisTarget.key} />
                {:else}
                  {#each documentResult.documents as document, i (i)}
                    <div class="mb-3 grid gap-2">
                      <JsonTree name={String(tab.page * tab.pageSize + i + 1)} value={document} open={documentResult.documents.length === 1} />
                      {#if mongoEdit && canEditDocuments}
                        <div class="flex flex-wrap gap-2">
                          <button type="button" class="btn" disabled={!documentIdJson(document)}
                            onclick={() => openMongoEdit(i, document)}>
                            {t('grid.editDocument')}
                          </button>
                          <button type="button" class="btn" disabled={!documentIdJson(document)}
                            onclick={() => openMongoDelete(document)}>
                            {t('grid.deleteDocument')}
                          </button>
                        </div>
                      {/if}
                    </div>
                  {:else}
                    <EmptyState text={t('workspace.noResults')} />
                  {/each}
                {/if}
              {/key}
            </div>
          </div>
        {:else}
          <div class="min-h-0 flex-1 overflow-auto p-3"><EmptyState text={t('workspace.noResults')} /></div>
        {/if}
      </div>
    {/if}
    {/if}
  </div>
</section>

{#if exportDialog}
  <ExportOptionsDialog
    format={exportDialog.format}
    kind={tableResult ? 'table' : 'documents'}
    initialTable={exportDialog.initialTable}
    initialSchema={exportDialog.initialSchema}
    engine={tab.profile.engine}
    onconfirm={exportData}
    onclose={() => (exportDialog = null)} />
{/if}

{#if pendingRun}
  <DestructiveConfirmDialog query={pendingRun.query} kind={pendingRun.kind}
    onconfirm={() => {
      const query = pendingRun?.query;
      pendingRun = null;
      if (query !== undefined) void tab.run(query);
    }}
    oncancel={() => (pendingRun = null)} />
{/if}

{#if pendingRedisWrite}
  <RedisWriteConfirmDialog query={pendingRedisWrite.query} command={pendingRedisWrite.command}
    onconfirm={() => {
      const query = pendingRedisWrite?.query;
      pendingRedisWrite = null;
      if (query !== undefined) void executeRedis(query);
    }}
    oncancel={() => (pendingRedisWrite = null)} />
{/if}

{#if mongoDialog}
  <TextEditDialog
    title={mongoDialog.mode === 'insert' ? t('grid.insertDocument') : t('grid.editDocument')}
    label={t('grid.documentJson')}
    initial={mongoDialog.initial}
    saveLabel={mongoDialog.mode === 'insert' ? t('grid.insertDocument') : t('grid.saveDocument')}
    validate={(text) =>
      parseDocumentObject(text, {
        invalid: t('grid.documentJsonInvalid'),
        object: t('grid.documentObjectRequired')
      })}
    onsave={saveMongo}
    onclose={() => (mongoDialog = null)} />
{/if}

{#if mongoDelete}
  <ConfirmDeleteDialog
    title={t('grid.deleteDocumentTitle')}
    message={t('grid.deleteDocumentConfirm', {
      collection: `${mongoDelete.database}.${mongoDelete.collection}`,
      keys: mongoDelete.documentId
    })}
    confirmLabel={t('grid.deleteDocument')}
    onconfirm={confirmMongoDelete}
    onclose={() => (mongoDelete = null)} />
{/if}

{#if redisStringDialog}
  <TextEditDialog
    title={t('grid.redisValueTitle', { key: redisStringDialog.key })}
    label={t('grid.redisValueLabel')}
    initial={redisStringDialog.initial}
    saveLabel={t('grid.saveRow')}
    onsave={saveRedisString}
    onclose={() => (redisStringDialog = null)} />
{/if}

{#if redisHashDialog}
  <RedisHashDialog
    keyName={redisHashDialog.key}
    fields={redisHashDialog.fields}
    onaction={(action, field, value) =>
      redisHashAction(redisHashDialog?.key ?? '', action, field, value)}
    ondelete={() => redisHashDelete(redisHashDialog?.key ?? '')}
    onclose={() => (redisHashDialog = null)} />
{/if}

{#if redisDelete}
  <ConfirmDeleteDialog
    title={t('grid.deleteKeyTitle')}
    message={t('grid.deleteKeyConfirm', { key: redisDelete.key })}
    confirmLabel={t('grid.deleteKey')}
    onconfirm={confirmRedisDelete}
    onclose={() => (redisDelete = null)} />
{/if}
