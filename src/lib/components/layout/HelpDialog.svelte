<script lang="ts">
  import { modal } from '$lib/attachments/modal';
  import { i18n, t } from '$lib/i18n';

  let { onclose, onshortcuts }: { onclose: () => void; onshortcuts?: () => void } = $props();
  const help = $derived(i18n.catalog.help);
</script>

<dialog aria-labelledby="help-title" {@attach modal} {onclose}
  class="m-auto max-h-[calc(100dvh-1.5rem)] w-[620px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 id="help-title" data-dialog-title tabindex="-1" class="text-base font-semibold">{t('help.title')}</h2>
      <div class="flex flex-wrap items-center gap-2">
        {#if onshortcuts}
          <button type="button" class="btn" onclick={onshortcuts}>{t('help.allShortcuts')}</button>
        {/if}
        <button type="button" class="btn" onclick={onclose}>{t('help.close')}</button>
      </div>
    </div>
    <section class="grid gap-2">
      <h3 class="text-sm font-semibold">{t('help.shortcutsTitle')}</h3>
      <dl class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-1.5">
        {#each help.shortcuts as shortcut (shortcut.keys)}
          <dt><kbd class="rounded border border-control bg-bg px-1.5 py-0.5 font-mono text-xs">{shortcut.keys}</kbd></dt>
          <dd class="text-muted">{shortcut.description}</dd>
        {/each}
      </dl>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('help.enginesTitle')}</h3>
      {#each help.engines as engine (engine.name)}
        <div class="grid gap-1 rounded-lg border border-line p-2.5">
          <h4 class="text-sm font-semibold">{engine.name}</h4>
          <p class="text-muted">{engine.summary}</p>
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <pre tabindex="0" class="overflow-auto rounded bg-bg/60 p-2 font-mono text-xs select-text">{engine.examples.join('\n')}</pre>
        </div>
      {/each}
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('help.troubleshootingTitle')}</h3>
      {#each help.troubleshooting as topic (topic.title)}
        <div class="grid gap-1 rounded-lg border border-line p-2.5">
          <h4 class="text-sm font-semibold">{topic.title}</h4>
          {#each topic.paragraphs as paragraph}
            <p class="text-muted select-text">{paragraph}</p>
          {/each}
        </div>
      {/each}
    </section>
  </div>
</dialog>
