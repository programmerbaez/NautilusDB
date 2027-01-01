<script lang="ts">
  import { modal } from '$lib/attachments/modal';
  import { t } from '$lib/i18n';
  import { base64ToHex, cellCopyText } from '$lib/results/cells';
  import { parseJsonLossless, prettyJsonLossless } from '$lib/results/json';
  import { toasts } from '$lib/stores/toast.svelte';
  import { writeClipboard } from '$lib/utils/clipboard';
  import type { Cell, ColumnMeta } from '$lib/types/database';

  let {
    column,
    cell,
    rowNumber,
    onclose
  }: {
    column: ColumnMeta;
    cell: Cell;
    rowNumber: number;
    onclose: () => void;
  } = $props();

  const uid = $props.id();
  const titleId = `${uid}-title`;
  const copyValue = $derived(cellCopyText(cell));
  const rawValue = $derived(cell.kind === 'null' ? 'NULL' : cellCopyText(cell));
  const json = $derived.by(() => {
    if (cell.kind !== 'json') return null;
    try {
      return { ok: true as const, value: parseJsonLossless(cell.value) };
    } catch {
      return { ok: false as const };
    }
  });
  const rawJson = $derived(cell.kind === 'json' ? cell.value : '');
  const formattedJson = $derived(
    json?.ok ? prettyJsonLossless(json.value, 2) : rawJson
  );

  async function copy() {
    try {
      await writeClipboard(copyValue);
      toasts.success('grid.copied');
    } catch {
      toasts.error('grid.copyFailed');
    }
  }
</script>

<dialog aria-labelledby={titleId} {@attach modal} onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[720px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div class="min-w-0">
        <h2 id={titleId} data-dialog-title tabindex="-1" class="truncate text-base font-semibold">
          {t('grid.detailTitle', { column: column.name })}
        </h2>
        <p class="text-xs text-muted">
          {t('grid.detailMeta', { row: rowNumber, type: column.typeName || cell.kind })}
        </p>
      </div>
      <button type="button" class="btn" onclick={onclose}>{t('grid.close')}</button>
    </div>

    {#if cell.kind === 'binary'}
      <div class="grid gap-2 text-xs">
        <p class="text-muted">{t('grid.detailBinary', { length: cell.length })}</p>
        <details open>
          <summary class="cursor-pointer font-medium">{t('grid.detailHex')}</summary>
          <pre class="mt-2 max-h-64 overflow-auto rounded-lg border border-line bg-bg p-3 font-mono break-all whitespace-pre-wrap select-text">0x{base64ToHex(cell.base64)}</pre>
        </details>
        <details>
          <summary class="cursor-pointer font-medium">Base64</summary>
          <pre class="mt-2 max-h-48 overflow-auto rounded-lg border border-line bg-bg p-3 font-mono break-all whitespace-pre-wrap select-text">{cell.base64}</pre>
        </details>
      </div>
    {:else if json}
      {#if json.ok}
        <details open>
          <summary class="cursor-pointer text-sm font-medium">{t('grid.detailFormattedJson')}</summary>
          <pre class="mt-2 max-h-[50vh] overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs break-all whitespace-pre-wrap select-text">{formattedJson}</pre>
        </details>
        <details>
          <summary class="cursor-pointer text-sm font-medium">{t('grid.detailRawValue')}</summary>
          <pre class="mt-2 max-h-48 overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs break-all whitespace-pre-wrap select-text">{rawJson}</pre>
        </details>
      {:else}
        <pre class="max-h-[60vh] overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs break-all whitespace-pre-wrap select-text">{rawJson}</pre>
      {/if}
    {:else}
      <div class="grid gap-1">
        <span class="text-xs text-muted">{t('grid.detailValue')}</span>
        <pre class="max-h-[60vh] overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs break-all whitespace-pre-wrap select-text {cell.kind === 'null' ? 'italic text-muted' : ''}">{rawValue}</pre>
      </div>
    {/if}

    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn bg-accent text-bg" onclick={() => void copy()}>
        {t('grid.copyValue')}
      </button>
    </div>
  </div>
</dialog>
