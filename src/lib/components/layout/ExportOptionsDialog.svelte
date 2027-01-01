<script lang="ts">
  import AlertMessage from '$lib/components/ui/AlertMessage.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';
  import { sqlDialect, type SqlDialect } from '$lib/transfer/formats';
  import type { ResultExportFormat, ResultExportOptions } from '$lib/transfer/result-export';
  import type { Engine } from '$lib/types/database';

  let {
    format,
    kind,
    initialTable,
    initialSchema,
    engine,
    onconfirm,
    onclose
  }: {
    format: ResultExportFormat;
    kind: 'table' | 'documents';
    initialTable: string;
    initialSchema: string | null;
    engine: Engine;
    onconfirm: (options: ResultExportOptions) => Promise<void> | void;
    onclose: () => void;
  } = $props();

  let delimiter = $state(',');
  let headers = $state(true);
  let nullMode = $state<'empty' | 'NULL'>('empty');
  let pretty = $state(true);
  // svelte-ignore state_referenced_locally
  let table = $state(initialTable);
  // svelte-ignore state_referenced_locally
  let schema = $state(initialSchema ?? '');
  // svelte-ignore state_referenced_locally
  let dialect = $state<SqlDialect>(sqlDialect(engine));
  let busy = $state(false);
  let error = $state('');
  const uid = $props.id();
  const titleId = `${uid}-title`;

  const formatLabels = $derived({
    csv: t('transfer.formatCsv'),
    json: t('transfer.formatJson'),
    sql: t('transfer.formatSql')
  });
  const delimiterOptions = $derived([
    { value: ',', label: t('transfer.delimiterComma') },
    { value: ';', label: t('transfer.delimiterSemicolon') },
    { value: '\t', label: t('transfer.delimiterTab') }
  ]);
  const nullOptions = $derived([
    { value: 'empty' as const, label: t('transfer.nullEmpty') },
    { value: 'NULL' as const, label: t('transfer.nullWord') }
  ]);
  const dialectOptions = $derived([
    { value: 'postgresql' as const, label: t('transfer.dialectPostgresql') },
    { value: 'mariadb' as const, label: t('transfer.dialectMariadb') },
    { value: 'sqlite' as const, label: t('transfer.dialectSqlite') }
  ]);

  async function confirm() {
    if (busy) return;
    error = '';
    const tableName = table.trim();
    if (format === 'sql' && !tableName) {
      error = t('transfer.sqlTableRequired');
      return;
    }
    busy = true;
    try {
      await onconfirm({
        format,
        delimiter,
        headers,
        nullText: nullMode === 'NULL' ? 'NULL' : '',
        pretty,
        table: tableName,
        schema: schema.trim() || null,
        dialect
      });
      onclose();
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }
</script>

<dialog aria-labelledby={titleId} {@attach modal} onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[500px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">
      {t('workspace.exportOptionsTitle')}
    </h2>
    <p class="text-muted">
      {t('workspace.exportOptionsHeading', { format: formatLabels[format] })}
    </p>

    {#if format === 'csv'}
      <div class="grid gap-1">
        <span>{t('transfer.delimiterLabel')}</span>
        <Select label={t('transfer.delimiterLabel')} value={delimiter} options={delimiterOptions}
          onchange={(value) => (delimiter = value)} />
      </div>
      <label class="flex min-h-8 items-center gap-2 text-sm">
        <input type="checkbox" bind:checked={headers} />
        {t('transfer.headersLabel')}
      </label>
      <div class="grid gap-1">
        <span>{t('transfer.nullLabel')}</span>
        <Select label={t('transfer.nullLabel')} value={nullMode} options={nullOptions}
          onchange={(value) => (nullMode = value)} />
      </div>
    {:else if format === 'json'}
      <label class="flex min-h-8 items-center gap-2 text-sm">
        <input type="checkbox" bind:checked={pretty} />
        {t('transfer.prettyLabel')}
      </label>
    {:else}
      <label class="grid gap-1">
        <span>{t('transfer.sqlTableLabel')}</span>
        <input type="text" class="field" bind:value={table} spellcheck="false" autocomplete="off" />
      </label>
      <label class="grid gap-1">
        <span>{t('transfer.sqlSchemaLabel')}</span>
        <input type="text" class="field" bind:value={schema} spellcheck="false" autocomplete="off" />
      </label>
      <div class="grid gap-1">
        <span>{t('transfer.sqlDialectLabel')}</span>
        <Select label={t('transfer.sqlDialectLabel')} value={dialect} options={dialectOptions}
          onchange={(value) => (dialect = value)} />
      </div>
      {#if kind === 'documents'}
        <p class="text-xs text-muted">{t('workspace.exportOptionsFormat', { format: formatLabels[format] })}</p>
      {/if}
    {/if}

    {#if error}<AlertMessage message={error} />{/if}
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" disabled={busy} onclick={onclose}>{t('transfer.cancel')}</button>
      <button type="button" class="btn bg-accent text-bg" disabled={busy} onclick={confirm}>
        {#if busy}<Spinner />{/if}
        {busy ? t('transfer.exporting') : t('transfer.exportButton')}
      </button>
    </div>
  </div>
</dialog>
