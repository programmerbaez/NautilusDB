<script lang="ts">
  import { modal } from '$lib/attachments/modal';
  import { i18n, t } from '$lib/i18n';

  let { onclose }: { onclose: () => void } = $props();
  const help = $derived(i18n.catalog.help);
</script>

<dialog aria-labelledby="shortcuts-title" {@attach modal} {onclose}
  class="m-auto max-h-[calc(100dvh-1.5rem)] w-[620px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="shortcuts-title" data-dialog-title tabindex="-1" class="text-base font-semibold">{t('help.shortcutsTitle')}</h2>
      <button type="button" class="btn" onclick={onclose}>{t('help.close')}</button>
    </div>
    <dl class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-1.5">
      {#each help.shortcuts as shortcut (shortcut.keys)}
        <dt><kbd class="rounded border border-control bg-bg px-1.5 py-0.5 font-mono text-xs">{shortcut.keys}</kbd></dt>
        <dd class="text-muted">{shortcut.description}</dd>
      {/each}
    </dl>
  </div>
</dialog>
