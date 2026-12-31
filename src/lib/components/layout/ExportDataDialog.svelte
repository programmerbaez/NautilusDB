<script lang="ts">
  import AlertMessage from '$lib/components/ui/AlertMessage.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';
  import * as bridge from '$lib/services/tauri-bridge';
  import { toasts } from '$lib/stores/toast.svelte';
  import { safeFileName, saveTransferFile, transferFilterName } from '$lib/transfer/save';
  import type { ConnectionProfile, DbObject } from '$lib/types/database';

  let {
    profile,
    object,
    onclose
  }: {
    profile: ConnectionProfile;
    object: DbObject;
    onclose: () => void;
  } = $props();

  type ExportDialogFormat = 'csv' | 'json' | 'sql' | 'sql-dump';
  let format = $state<ExportDialogFormat>('csv');
  let busy = $state(false);
  let error = $state('');
  const uid = $props.id();
  const titleId = `${uid}-title`;

  const options = $derived(
    [
      { value: 'csv' as const, label: t('transfer.formatCsv') },
      { value: 'json' as const, label: t('transfer.formatJson') },
      ...(object.kind === 'table'
        ? [
            { value: 'sql' as const, label: t('transfer.formatSql') },
            { value: 'sql-dump' as const, label: t('transfer.formatSqlDump') }
          ]
        : [])
    ]
  );

  async function runExport() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const payload = await bridge.exportTable(profile.id, object.schema, object.name, format);
      const extension = format === 'csv' ? 'csv' : format === 'json' ? 'json' : 'sql';
      const path = await saveTransferFile({
        title: t('transfer.exportDialogTitle'),
        filterName: transferFilterName(format),
        defaultName: `nautilus-${safeFileName(object.name)}.${extension}`,
        contents: payload.contents,
        format
      });
      if (!path) return;
      toasts.success('transfer.tableExported', { path, count: payload.rowCount });
      onclose();
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }
</script>

<dialog aria-labelledby={titleId} {@attach modal} onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[480px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">
      {t('transfer.exportDialogTitle')}
    </h2>
    <p class="text-muted">{t('transfer.exportTarget', { name: object.name })}</p>
    <div class="grid gap-1">
      <span>{t('transfer.formatLabel')}</span>
      <Select label={t('transfer.formatLabel')} value={format} options={options}
        onchange={(value) => (format = value as ExportDialogFormat)} />
    </div>
    {#if error}<AlertMessage message={error} />{/if}
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" onclick={onclose}>{t('transfer.cancel')}</button>
      <button type="button" class="btn bg-accent text-bg" disabled={busy} onclick={runExport}>
        {#if busy}<Spinner />{/if}
        {busy ? t('transfer.exporting') : t('transfer.exportButton')}
      </button>
    </div>
  </div>
</dialog>
