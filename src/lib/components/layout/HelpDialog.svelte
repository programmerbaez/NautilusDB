<script lang="ts">
  import { i18n, t } from '$lib/i18n';

  let { onclose }: { onclose: () => void } = $props();
  const help = $derived(i18n.catalog.help);
  const modal = (node: HTMLDialogElement) => node.showModal();
</script>

<dialog use:modal {onclose} aria-label={t('help.title')}
  class="m-auto max-h-[88vh] w-[620px] max-w-[94vw] overflow-auto rounded-2xl border border-line bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-4">
    <div class="flex items-center justify-between">
      <h2 class="text-base font-semibold">{t('help.title')}</h2>
      <button type="button" class="btn" onclick={onclose}>{t('help.close')}</button>
    </div>
    <section class="grid gap-2">
      <h3 class="text-sm font-semibold">{t('help.shortcutsTitle')}</h3>
      <dl class="grid grid-cols-[auto_1fr] items-start gap-x-4 gap-y-1 text-sm">
        {#each help.shortcuts as shortcut (shortcut.keys)}
          <dt><kbd class="rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-xs">{shortcut.keys}</kbd></dt>
          <dd class="text-muted">{shortcut.description}</dd>
        {/each}
      </dl>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('help.enginesTitle')}</h3>
      {#each help.engines as engine (engine.name)}
        <div class="grid gap-1 rounded-lg border border-line p-2.5">
          <h4 class="text-sm font-semibold">{engine.name}</h4>
          <p class="text-xs text-muted">{engine.summary}</p>
          <pre class="overflow-auto rounded bg-bg/60 p-2 font-mono text-xs select-text">{engine.examples.join('\n')}</pre>
        </div>
      {/each}
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('help.troubleshootingTitle')}</h3>
      {#each help.troubleshooting as topic (topic.title)}
        <div class="grid gap-1 rounded-lg border border-line p-2.5">
          <h4 class="text-sm font-semibold">{topic.title}</h4>
          {#each topic.paragraphs as paragraph}
            <p class="text-xs text-muted select-text">{paragraph}</p>
          {/each}
        </div>
      {/each}
    </section>
  </div>
</dialog>
