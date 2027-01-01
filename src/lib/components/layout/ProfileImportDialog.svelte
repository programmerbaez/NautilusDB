<script lang="ts">
  import AlertMessage from '$lib/components/ui/AlertMessage.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';
  import { importProfiles } from '$lib/services/tauri-bridge';
  import type {
    ImportStrategy,
    ProfileImportPreview,
    ProfileImportResult
  } from '$lib/types/database';

  let {
    contents,
    preview,
    onimported,
    onclose
  }: {
    contents: string;
    preview: ProfileImportPreview;
    onimported: (result: ProfileImportResult) => void | Promise<void>;
    onclose: () => void;
  } = $props();

  let strategy = $state<ImportStrategy>('skip');
  let busy = $state(false);
  let error = $state('');
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const strategyOptions = $derived<{ value: ImportStrategy; label: string }[]>([
    { value: 'skip', label: t('profileImport.strategy.skip') },
    { value: 'replace', label: t('profileImport.strategy.replace') },
    { value: 'rename', label: t('profileImport.strategy.rename') }
  ]);

  async function confirm() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      const result = await importProfiles(contents, strategy);
      await onimported(result);
      onclose();
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }
</script>

<dialog aria-labelledby={titleId} {@attach modal} {onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[500px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">
      {t('profileImport.title')}
    </h2>
    {#if !preview.profiles.length}
      <p class="text-muted">{t('profileImport.empty')}</p>
    {:else}
      <div class="grid gap-1 text-sm">
        <p class="text-muted">
          {t('profileImport.summary', {
            count: preview.profiles.length,
            conflicts: preview.conflicts
          })}
        </p>
        <p class="text-muted">{t('profileImport.format', { format: preview.format, version: preview.version })}</p>
        <p class="text-muted">
          {preview.exportedAt
            ? t('profileImport.exportedAt', { date: preview.exportedAt })
            : t('profileImport.noDate')}
        </p>
      </div>
      <ul aria-label={t('profileImport.listAria')}
        class="grid max-h-64 gap-1 overflow-auto rounded-xl border border-control p-1.5">
        {#each preview.profiles as entry, index (`${entry.profile.id}-${index}`)}
          <li class="flex flex-wrap items-center justify-between gap-2 rounded-lg px-1.5 py-1">
            <div class="min-w-0 flex-1">
              <p class="truncate font-medium">{entry.profile.name}</p>
              <p class="truncate text-xs text-muted">
                {t(`engine.${entry.profile.engine}`)}{#if entry.profile.group} · {entry.profile.group}{/if}{#if entry.profile.readOnly} · {t('profileImport.readOnly')}{/if}
              </p>
            </div>
            <span class="shrink-0 rounded-full border border-control px-2 py-0.5 text-xs text-muted">
              {#if entry.conflict}
                {entry.conflict.kind === 'id'
                  ? t('profileImport.conflictId', { name: entry.conflict.existingName })
                  : t('profileImport.conflictName', { name: entry.conflict.existingName })}
              {:else}
                {t('profileImport.noConflict')}
              {/if}
            </span>
          </li>
        {/each}
      </ul>
      <div class="w-full">
        <Select label={t('profileImport.strategy')} value={strategy} options={strategyOptions}
          onchange={(value) => (strategy = value)} />
      </div>
      <p class="text-muted">{t('profileImport.hint')}</p>
    {/if}
    {#if error}<AlertMessage message={error} />{/if}
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" disabled={busy} onclick={onclose}>
        {t('profileImport.cancel')}
      </button>
      <button type="button" class="btn bg-accent text-bg" disabled={busy || !preview.profiles.length}
        onclick={confirm}>
        {#if busy}<Spinner />{/if}
        {busy ? t('profileImport.busy') : t('profileImport.confirm')}
      </button>
    </div>
  </div>
</dialog>
