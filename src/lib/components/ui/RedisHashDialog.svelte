<script lang="ts">
  import ConfirmDeleteDialog from '$lib/components/ui/ConfirmDeleteDialog.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';
  import { redisValueCell, type RedisField } from '$lib/edit/documents';
  import type { Cell } from '$lib/types/database';

  let {
    keyName,
    fields,
    onaction,
    ondelete,
    onclose
  }: {
    keyName: string;
    fields: RedisField[];
    onaction: (action: 'hset' | 'hdel', field: string, value?: Cell) => Promise<void>;
    ondelete: () => Promise<void>;
    onclose: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let rows = $state<RedisField[]>(fields.map((item) => ({ ...item })));
  let newField = $state('');
  let newValue = $state('');
  let busy = $state('');
  let error = $state('');
  let pending = $state<{ kind: 'field'; field: string } | { kind: 'key' } | null>(null);
  const uid = $props.id();
  const titleId = `${uid}-title`;

  async function action(
    label: string,
    run: () => Promise<void>,
    closeAfter = true
  ) {
    if (busy) return;
    busy = label;
    error = '';
    try {
      await run();
      if (closeAfter) onclose();
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = '';
    }
  }

  function saveField(field: string, value: string) {
    if (!field) {
      error = t('grid.redisFieldRequired');
      return;
    }
    void action(field, () => onaction('hset', field, redisValueCell(value)));
  }

  function addField() {
    const field = newField;
    const value = newValue;
    if (!field) {
      error = t('grid.redisFieldRequired');
      return;
    }
    void action(field, async () => {
      await onaction('hset', field, redisValueCell(value));
      rows = [...rows, { field, value }];
      newField = '';
      newValue = '';
    }, false);
  }
</script>

<dialog aria-labelledby={titleId} {@attach modal} onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[680px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">
      {t('grid.redisHashTitle', { key: keyName })}
    </h2>
    {#if error}<p role="alert" class="text-accent">{error}</p>{/if}
    <div class="grid gap-2">
      {#each rows as row, index (row.field)}
        <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto_auto] items-center gap-2">
          <span class="truncate font-mono" title={row.field}>{row.field}</span>
          <input class="field font-mono" aria-label={t('grid.redisFieldValue', { field: row.field })}
            bind:value={rows[index].value} spellcheck="false" />
          <button type="button" class="btn" disabled={!!busy}
            onclick={() => saveField(row.field, row.value)}>{t('grid.saveField')}</button>
          <button type="button" class="btn" disabled={!!busy}
            onclick={() => (pending = { kind: 'field', field: row.field })}>{t('grid.deleteField')}</button>
        </div>
      {:else}
        <p class="text-muted">{t('grid.redisEmptyHash')}</p>
      {/each}
    </div>
    <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-end gap-2 border-t border-line pt-3">
      <label class="grid gap-1">
        <span>{t('grid.redisNewField')}</span>
        <input class="field font-mono" bind:value={newField} spellcheck="false" />
      </label>
      <label class="grid gap-1">
        <span>{t('grid.redisNewValue')}</span>
        <input class="field font-mono" bind:value={newValue} spellcheck="false" />
      </label>
      <button type="button" class="btn" disabled={!!busy} onclick={addField}>
        {t('grid.addField')}
      </button>
    </div>
    <div class="flex flex-wrap justify-between gap-2">
      <button type="button" class="btn" disabled={!!busy} onclick={() => (pending = { kind: 'key' })}>
        {t('grid.deleteKey')}
      </button>
      <button type="button" class="btn" onclick={onclose}>{t('grid.close')}</button>
    </div>
  </div>
</dialog>

{#if pending?.kind === 'field'}
  <ConfirmDeleteDialog title={t('grid.deleteFieldTitle')}
    message={t('grid.deleteFieldConfirm', { field: pending.field })}
    confirmLabel={t('grid.deleteField')}
    onconfirm={async () => {
      await onaction('hdel', pending?.kind === 'field' ? pending.field : '');
      onclose();
    }}
    onclose={() => (pending = null)} />
{:else if pending?.kind === 'key'}
  <ConfirmDeleteDialog title={t('grid.deleteKeyTitle')}
    message={t('grid.deleteKeyConfirm', { key: keyName })}
    confirmLabel={t('grid.deleteKey')}
    onconfirm={async () => {
      await ondelete();
      onclose();
    }}
    onclose={() => (pending = null)} />
{/if}
