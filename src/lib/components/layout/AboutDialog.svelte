<script lang="ts">
  import { onDestroy } from 'svelte';
  import { isTauri } from '@tauri-apps/api/core';
  import { save } from '@tauri-apps/plugin-dialog';
  import Check from '@lucide/svelte/icons/check';
  import Copy from '@lucide/svelte/icons/copy';
  import { errorMessage, t } from '$lib/i18n';
  import { exportDiagnostics, getAppInfo } from '$lib/services/tauri-bridge';
  import Select from '$lib/components/ui/Select.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { updates, type UpdateChannel } from '$lib/stores/updates.svelte';
  import { writeClipboard } from '$lib/utils/clipboard';
  import type { AppInfo } from '$lib/types/database';

  const REPOSITORY = 'https://github.com/programmerbaez/NautilusDB';

  let { onclose }: { onclose: () => void } = $props();
  let info = $state<AppInfo | null>(null);
  let busy = $state(false);
  let statusKey = $state<'saved' | null>(null);
  let savedPath = $state('');
  let failure = $state<unknown>(null);
  let pathCopied = $state(false);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  const engineKeys = ['postgresql', 'mariadb', 'sqlite', 'mongodb', 'redis'] as const;
  const engines = $derived(engineKeys.map((engine) => t(`engine.${engine}`)));
  const channels = $derived<{ value: UpdateChannel; label: string }[]>([
    { value: 'stable', label: t('about.channelStable') },
    { value: 'beta', label: t('about.channelBeta') }
  ]);
  const desktop = isTauri();
  const repository = $derived(info?.repository || REPOSITORY);
  const license = $derived(info?.license || 'MIT');

  onDestroy(() => {
    if (copiedTimer) clearTimeout(copiedTimer);
  });

  async function copyConfigPath() {
    if (!info?.configPath) return;
    try {
      await writeClipboard(info.configPath);
      pathCopied = true;
      if (copiedTimer) clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => (pathCopied = false), 2000);
    } catch {
      /* la ruta sigue visible para copiarla manualmente */
    }
  }

  const statusText = $derived.by(() => {
    if (failure) return errorMessage(failure);
    if (statusKey === 'saved') return t('about.saved', { path: savedPath });
    return '';
  });

  const updateText = $derived.by(() => {
    if (updates.error) return errorMessage(updates.error);
    switch (updates.status) {
      case 'checking':
        return t('updates.status.checking');
      case 'available':
        return updates.update ? t('updates.status.available', { version: updates.update.version }) : '';
      case 'upToDate':
        return t('updates.status.upToDate');
      case 'downloading':
        return t('updates.status.downloading');
      case 'installed':
        return t('updates.status.installed');
      default:
        return desktop ? t('about.updateSignedNote') : t('about.desktopOnly');
    }
  });

  function changeChannel(channel: UpdateChannel) {
    updates.setChannel(channel);
    if (desktop) updates.check();
  }

  getAppInfo()
    .then((data) => (info = data))
    .catch(() => {});

  async function exportDiagnostic() {
    busy = true;
    statusKey = null;
    savedPath = '';
    failure = null;
    try {
      const path = await save({
        title: t('about.exportDialogTitle'),
        defaultPath: t('about.exportFileName'),
        filters: [{ name: t('about.exportFilter'), extensions: ['json'] }]
      });
      if (!path) return;
      savedPath = await exportDiagnostics(path);
      statusKey = 'saved';
    } catch (error) {
      failure = error;
    } finally {
      busy = false;
    }
  }
</script>

<dialog aria-labelledby="about-title" {@attach modal} {onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[440px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id="about-title" data-dialog-title tabindex="-1" class="text-base font-semibold">{t('about.title')}</h2>
    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
      <dt class="text-muted">{t('about.version')}</dt>
      <dd>{info ? `v${info.version}` : t('about.browserPreview')}</dd>
      <dt class="text-muted">{t('about.os')}</dt>
      <dd>{info?.os ?? '—'}</dd>
      <dt class="text-muted">{t('about.license')}</dt>
      <dd>{license}</dd>
      <dt class="text-muted">{t('about.repository')}</dt>
      <dd><a class="break-all text-accent underline" href={repository} target="_blank" rel="noopener noreferrer">{repository}</a></dd>
      <dt class="text-muted">{t('about.configPath')}</dt>
      <dd class="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <span class="min-w-0 break-all select-text">{info?.configPath ?? t('about.configPathUnavailable')}</span>
        {#if info?.configPath}
          <button type="button" class="btn min-h-8 px-2"
            aria-label={pathCopied ? t('about.configPathCopied') : t('about.copyConfigPath')}
            title={pathCopied ? t('about.configPathCopied') : t('about.copyConfigPath')}
            onclick={copyConfigPath}>
            {#if pathCopied}
              <Check size={14} aria-hidden="true" />
            {:else}
              <Copy size={14} aria-hidden="true" />
            {/if}
          </button>
        {/if}
      </dd>
      <dt class="text-muted">{t('about.engines')}</dt>
      <dd>{engines.join(', ')}</dd>
    </dl>
    <div class="grid gap-2 border-t border-line pt-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">{t('about.updates')}</h3>
        <Select label={t('about.updateChannel')} value={updates.channel} options={channels}
          onchange={changeChannel} />
      </div>
      {#if updates.update}
        <p class="text-sm">
          {t('about.newVersion', { version: updates.update.version, current: updates.update.currentVersion })}
        </p>
        {#if updates.update.body}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <pre tabindex="0" class="max-h-28 overflow-auto rounded-lg border border-line bg-bg/60 p-2 text-xs whitespace-pre-wrap text-muted select-text">{updates.update.body}</pre>
        {/if}
      {/if}
      <p role="status" class="min-h-5 break-words text-muted select-text {updates.error ? 'text-accent' : ''}">
        {#if updates.checking}<Spinner />{/if}
        {updateText}
      </p>
      <div class="flex flex-wrap justify-end gap-2">
        {#if updates.update}
          <button type="button" class="btn bg-accent text-bg" disabled={updates.installing || !desktop}
            onclick={() => updates.install()}>
            {updates.installing ? t('about.installing') : t('about.installRestart')}
          </button>
        {/if}
        <button type="button" class="btn" disabled={updates.checking || updates.installing || !desktop}
          onclick={() => updates.check()}>
          {updates.checking ? t('about.checking') : t('about.checkUpdates')}
        </button>
      </div>
    </div>
    <p class="text-muted">{t('about.diagnosticsNote')}</p>
    <p role={failure ? 'alert' : 'status'} class="min-h-5 break-words text-muted select-text {failure ? 'text-accent' : ''}">
      {#if busy}<Spinner />{/if}
      {busy ? t('about.exporting') : statusText}
    </p>
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" onclick={onclose}>{t('about.close')}</button>
      <button type="button" class="btn bg-accent text-bg" disabled={busy || !desktop}
        title={desktop ? t('about.exportDiagnosticsTitle') : t('about.desktopOnly')}
        onclick={exportDiagnostic}>{t('about.exportDiagnostics')}</button>
    </div>
  </div>
</dialog>
