<script lang="ts">
  import { onMount } from 'svelte';
  import { open as pickFile } from '@tauri-apps/plugin-dialog';
  import AlertMessage from '$lib/components/ui/AlertMessage.svelte';
  import EmptyState from '$lib/components/ui/EmptyState.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';
  import * as bridge from '$lib/services/tauri-bridge';
  import { toasts } from '$lib/stores/toast.svelte';
  import {
    buildImportPlan,
    describeSource,
    detectHasHeader,
    errorSummaryCsv,
    parseCsvGrid,
    parseJsonSource,
    sourceFromGrid,
    suggestMapping,
    type CsvTable,
    type SourceData
  } from '$lib/transfer/import';
  import { saveTransferFile } from '$lib/transfer/save';
  import type {
    ConnectionProfile,
    DbObject,
    ImportRowError,
    TableColumn
  } from '$lib/types/database';

  let {
    profile,
    target = null,
    path = null,
    tables = [],
    onclose,
    onimported
  }: {
    profile: ConnectionProfile;
    target?: DbObject | null;
    path?: string | null;
    tables?: DbObject[];
    onclose: () => void;
    onimported?: () => void;
  } = $props();

  let selectedTable = $state<DbObject | null>(null);
  let tableColumns = $state.raw<TableColumn[]>([]);
  let columnsBusy = $state(false);
  let filePath = $state<string | null>(null);
  let fileName = $state('');
  let rawKind = $state<'csv' | 'json' | null>(null);
  let csvTable = $state.raw<CsvTable | null>(null);
  let hasHeader = $state(true);
  let source = $state.raw<SourceData | null>(null);
  let mapping = $state<number[]>([]);
  let busy = $state(false);
  let loadingFile = $state(false);
  let error = $state('');
  let backendErrors = $state.raw<ImportRowError[]>([]);

  const uid = $props.id();
  const titleId = `${uid}-title`;
  const headerId = `${uid}-header`;

  const tableKey = $derived(
    selectedTable ? `${selectedTable.schema}.${selectedTable.name}` : ''
  );
  const tableOptions = $derived(
    tables.map((table) => ({
      value: `${table.schema}.${table.name}`,
      label: `${table.schema}.${table.name}`
    }))
  );
  const plan = $derived.by(() =>
    source && tableColumns.length
      ? buildImportPlan(source.columns, source.rows, tableColumns, mapping, 5)
      : null
  );
  const activeErrors = $derived(backendErrors.length ? backendErrors : (plan?.errors ?? []));
  const canImport = $derived(
    !!plan &&
      !!selectedTable &&
      !busy &&
      !loadingFile &&
      !columnsBusy &&
      plan.totalRows > 0 &&
      plan.mappedColumns.length > 0 &&
      plan.errors.length === 0
  );

  function baseName(value: string): string {
    return value.split(/[\\/]/).pop() || value;
  }

  onMount(() => {
    void initialize();
  });

  async function initialize() {
    selectedTable = target ?? tables[0] ?? null;
    await loadColumns();
    if (path) await loadFile(path);
  }

  async function loadColumns() {
    const table = selectedTable;
    if (!table) {
      tableColumns = [];
      mapping = [];
      return;
    }
    columnsBusy = true;
    try {
      const columns = await bridge.describeTable(profile.id, table.schema, table.name);
      if (
        !selectedTable ||
        selectedTable.schema !== table.schema ||
        selectedTable.name !== table.name
      ) {
        return;
      }
      tableColumns = columns;
      mapping = source ? suggestMapping(source.columns, columns) : [];
    } catch (e) {
      error = errorMessage(e);
      tableColumns = [];
    } finally {
      columnsBusy = false;
    }
  }

  async function selectTable(key: string) {
    const table = tables.find((item) => `${item.schema}.${item.name}` === key) ?? null;
    if (
      !table ||
      (table.name === selectedTable?.name && table.schema === selectedTable?.schema)
    ) {
      return;
    }
    selectedTable = table;
    backendErrors = [];
    error = '';
    await loadColumns();
  }

  async function chooseFile() {
    if (loadingFile) return;
    const chosen = await pickFile({
      filters: [{ name: t('transfer.importFileFilter'), extensions: ['csv', 'json'] }]
    });
    if (!chosen) return;
    await loadFile(chosen);
  }

  async function loadFile(file: string) {
    loadingFile = true;
    error = '';
    backendErrors = [];
    try {
      const contents = await bridge.readImportFile(file);
      const isJson = file.toLowerCase().endsWith('.json') || /^\s*[[{]/.test(contents);
      if (isJson) {
        const parsed = parseJsonSource(contents);
        rawKind = 'json';
        csvTable = null;
        hasHeader = true;
        source = parsed;
        if (parsed.columns.length === 0) error = t('transfer.emptyJson');
      } else {
        const table = parseCsvGrid(contents);
        const header = detectHasHeader(table.grid);
        rawKind = 'csv';
        csvTable = table;
        hasHeader = header;
        const prepared = sourceFromGrid(table, header);
        source = prepared;
        if (prepared.columns.length === 0) error = t('transfer.emptyCsv');
      }
      filePath = file;
      fileName = baseName(file);
      mapping = source && tableColumns.length ? suggestMapping(source.columns, tableColumns) : [];
    } catch (e) {
      source = null;
      rawKind = null;
      csvTable = null;
      fileName = '';
      filePath = null;
      error = errorMessage(e);
    } finally {
      loadingFile = false;
    }
  }

  function toggleHeader(checked: boolean) {
    hasHeader = checked;
    if (!csvTable) return;
    const prepared = sourceFromGrid(csvTable, checked);
    source = prepared;
    mapping = tableColumns.length ? suggestMapping(prepared.columns, tableColumns) : [];
    backendErrors = [];
  }

  function updateMapping(targetIndex: number, sourceIndex: number) {
    const next = [...mapping];
    next[targetIndex] = sourceIndex;
    mapping = next;
    backendErrors = [];
  }

  function mappingOptions() {
    return [
      { value: -1, label: t('transfer.unmapped') },
      ...(source?.columns ?? []).map((name, index) => ({ value: index, label: name }))
    ];
  }

  function previewText(raw: string | null): string {
    if (raw === null) return t('transfer.previewNull');
    if (raw === '') return '""';
    return raw;
  }

  async function runImport() {
    const currentPlan = plan;
    const table = selectedTable;
    if (!currentPlan || !table || busy || currentPlan.errors.length) return;
    busy = true;
    error = '';
    backendErrors = [];
    toasts.dismissKind('error');
    try {
      const columns = currentPlan.mappedColumns.map((mapped) => mapped.target.name);
      const outcome = await bridge.importRows(
        profile.id,
        table.schema,
        table.name,
        columns,
        currentPlan.rows
      );
      if (outcome.errors.length) {
        backendErrors = outcome.errors;
        return;
      }
      toasts.success('transfer.imported', { count: outcome.inserted });
      onimported?.();
      onclose();
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }

  async function downloadErrors() {
    const errors = activeErrors;
    if (!errors.length) return;
    try {
      const saved = await saveTransferFile({
        title: t('transfer.errorsDialogTitle'),
        filterName: t('transfer.errorsFilter'),
        defaultName: t('transfer.errorsFileName'),
        contents: errorSummaryCsv(errors),
        format: 'csv'
      });
      if (saved) toasts.success('transfer.errorsDownloaded', { path: saved });
    } catch (e) {
      error = errorMessage(e);
    }
  }

  function errorLine(item: ImportRowError): string {
    const where =
      item.row === 0 ? t('transfer.mappingRow') : t('transfer.rowLabel', { row: item.row });
    const column = item.column ? `${item.column}: ` : '';
    const value = item.value === null ? '' : ` (${item.value})`;
    return `${where} — ${column}${item.message}${value}`;
  }
</script>

<dialog aria-labelledby={titleId} {@attach modal} onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[760px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">
      {t('transfer.importDialogTitle')}
    </h2>

    {#if target}
      <p class="text-muted">
        {t('transfer.importTarget', { name: `${target.schema}.${target.name}` })}
      </p>
    {:else if tables.length}
      <div class="grid gap-1">
        <span>{t('transfer.targetTableLabel')}</span>
        <Select label={t('transfer.targetTableLabel')} value={tableKey} options={tableOptions}
          onchange={(value) => void selectTable(value)} />
      </div>
    {:else}
      <AlertMessage message={t('transfer.noTables')} />
    {/if}

    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class="btn" disabled={loadingFile} onclick={chooseFile}>
        {#if loadingFile}<Spinner />{/if}
        {loadingFile
          ? t('transfer.loadingFile')
          : fileName
            ? t('transfer.changeFile')
            : t('transfer.chooseFile')}
      </button>
      {#if fileName}
        <span class="truncate font-mono text-xs" title={filePath ?? fileName}>{fileName}</span>
      {/if}
    </div>

    {#if rawKind === 'csv' && source}
      <label for={headerId} class="flex items-center gap-2">
        <input id={headerId} type="checkbox" checked={hasHeader}
          onchange={(event) => toggleHeader(event.currentTarget.checked)} />
        <span>{t('transfer.containsHeader')}</span>
      </label>
      <p class="text-xs text-muted">
        {t('transfer.detectedDelimiter', { delimiter: describeSource(source) })}
        · {t('transfer.sourceSummary', {
          rows: source.rows.length,
          columns: source.columns.length
        })}
      </p>
    {:else if rawKind === 'json' && source}
      <p class="text-xs text-muted">
        {t('transfer.jsonColumns', { count: source.columns.length })}
        · {t('transfer.sourceSummary', {
          rows: source.rows.length,
          columns: source.columns.length
        })}
      </p>
    {/if}

    {#if error}<AlertMessage message={error} />{/if}

    {#if columnsBusy}
      <div class="flex items-center gap-2 text-muted"><Spinner />{t('transfer.loadingColumns')}</div>
    {:else if source && tableColumns.length}
      <section aria-labelledby={`${uid}-mapping`} class="grid gap-2">
        <h3 id={`${uid}-mapping`} class="font-semibold">{t('transfer.mappingTitle')}</h3>
        <div class="grid gap-1.5">
          {#each tableColumns as column, index (column.name)}
            <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
              <div class="min-w-0">
                <span class="font-mono">{column.name}</span>
                <span class="ml-1 text-xs text-muted">
                  {column.typeName} · {column.nullable
                    ? t('transfer.nullable')
                    : t('transfer.required')}
                </span>
              </div>
              <Select label={t('transfer.mappingLabel', { column: column.name })}
                value={mapping[index] ?? -1} options={mappingOptions()}
                onchange={(value) => updateMapping(index, value)} />
            </div>
          {/each}
        </div>
      </section>

      {#if plan}
        <section aria-labelledby={`${uid}-preview`} class="grid gap-2">
          <h3 id={`${uid}-preview`} class="font-semibold">
            {t('transfer.previewTitle', { count: plan.previewRows.length })}
          </h3>
          {#if plan.previewRows.length === 0}
            <EmptyState text={t('transfer.previewEmpty')} />
          {:else}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <div tabindex="0" class="max-h-56 overflow-auto rounded-lg border border-line">
              <table class="min-w-full text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" class="px-2 py-1 text-muted">{t('transfer.rowColumn')}</th>
                    {#each plan.mappedColumns as mapped (mapped.target.name)}
                      <th scope="col" class="px-2 py-1 font-mono">{mapped.target.name}</th>
                    {/each}
                  </tr>
                </thead>
                <tbody>
                  {#each plan.previewRows as preview (preview.row)}
                    <tr class="border-t border-line">
                      <th scope="row" class="px-2 py-1 text-muted">{preview.row}</th>
                      {#each preview.cells as cell (cell.column)}
                        <td class="px-2 py-1 font-mono {cell.error ? 'text-accent' : ''}"
                          title={cell.error ?? undefined}>
                          {previewText(cell.raw)}
                          {#if cell.error}<span class="ml-1">· {cell.error}</span>{/if}
                        </td>
                      {/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
          <p class="text-muted">
            {t('transfer.rowsDetected', { count: plan.totalRows })}
            {#if plan.errors.length}
              · {t('transfer.validationErrors', { count: plan.errors.length })}
            {/if}
          </p>
        </section>
      {/if}
    {/if}

    {#if activeErrors.length}
      <section aria-labelledby={`${uid}-errors`} class="grid gap-2">
        <h3 id={`${uid}-errors`} class="font-semibold text-accent">
          {t('transfer.errorsHeading', { count: activeErrors.length })}
        </h3>
        <ul class="max-h-32 list-disc overflow-auto pl-5 text-xs">
          {#each activeErrors.slice(0, 100) as item, index (`${item.row}-${item.column}-${index}`)}
            <li>{errorLine(item)}</li>
          {/each}
        </ul>
        {#if activeErrors.length > 100}
          <p class="text-xs text-muted">
            {t('transfer.moreErrors', { count: activeErrors.length - 100 })}
          </p>
        {/if}
        <div>
          <button type="button" class="btn" onclick={downloadErrors}>
            {t('transfer.downloadErrors')}
          </button>
        </div>
      </section>
    {/if}

    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" onclick={onclose}>{t('transfer.cancel')}</button>
      <button type="button" class="btn bg-accent text-bg" disabled={!canImport} onclick={runImport}>
        {#if busy}<Spinner />{/if}
        {busy ? t('transfer.importing') : t('transfer.importButton')}
      </button>
    </div>
  </div>
</dialog>
