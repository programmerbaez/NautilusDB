<script lang="ts">
  import QueryEditor from '$lib/components/editor/QueryEditor.svelte';
  import DataGrid from '$lib/components/viewers/DataGrid.svelte';
  import JsonTree from '$lib/components/viewers/JsonTree.svelte';
  import { errorMessage, t } from '$lib/i18n';
  import { workbench } from '$lib/stores/workbench.svelte';
  import type { Tab } from '$lib/stores/session.svelte';

  let { tab }: { tab: Tab } = $props();
  let editor: ReturnType<typeof QueryEditor>;
  const run = () => tab.run(editor.current());
  let section: HTMLElement;
  let showHistory = $state(false);
  const entries = $derived(workbench.history.filter((h) => h.profileId === tab.profile.id));

  function drag(event: PointerEvent) {
    if (!event.buttons) return;
    const box = section.getBoundingClientRect();
    workbench.resize(((event.clientY - box.top) / box.height) * 100);
  }
</script>

<section bind:this={section} class="relative grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[var(--split)_auto_auto_1fr]"
  style="--split: {workbench.split}%">
  <div class="min-h-0" style="font-size: {workbench.fontSize}px"><QueryEditor bind:this={editor} {tab} {run} /></div>
  <div role="separator" aria-orientation="horizontal" class="h-1 cursor-row-resize touch-none bg-line hover:bg-accent"
    onpointerdown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onpointermove={drag}></div>
  <div class="flex items-center gap-2 border-b border-line bg-panel px-3 py-1">
    <button class="btn bg-accent text-bg" disabled={tab.busy} onclick={run}>{t('workspace.run')}</button>
    <span class="truncate text-muted">{tab.profile.name}</span>
    <button class="btn" aria-expanded={showHistory} onclick={() => (showHistory = !showHistory)}>{t('workspace.history')}</button>
    <span class="ml-auto">{t('workspace.page', { page: tab.page + 1 })}</span>
    <button class="btn" disabled={tab.busy || tab.page === 0} onclick={() => tab.turn(-1)}>{t('workspace.previous')}</button>
    <button class="btn" disabled={tab.busy || !tab.result?.hasMore} onclick={() => tab.turn(1)}>{t('workspace.next')}</button>
  </div>
  <div class="min-h-0 overflow-auto">
    {#if showHistory}
      <ul class="p-2">
        {#each entries as h (h.at + h.query)}
          <li><button class="w-full truncate rounded px-2 py-1 text-left font-mono hover:bg-panel" title={new Date(h.at).toLocaleString()}
            onclick={() => { tab.text = h.query; showHistory = false; }}>{h.query}</button></li>
        {:else}
          <li class="p-2 text-muted">{t('workspace.noHistory')}</li>
        {/each}
      </ul>
      {#if entries.length}<button class="btn m-3" onclick={() => workbench.clear(tab.profile.id)}>{t('workspace.clearHistory')}</button>{/if}
    {:else}
    {#if tab.error}<p role="alert" class="p-3 break-words text-accent select-text">{errorMessage(tab.error)}</p>{/if}
    {#if tab.busy}
      <p class="p-3 text-muted">{t('workspace.running')}</p>
    {:else if tab.result?.type === 'table'}
      {#if tab.result.columns.length}
        {#key tab.result}<DataGrid columns={tab.result.columns} rows={tab.result.rows} />{/key}
      {:else}
        <p class="p-3 text-muted">{t('workspace.noRows', { affected: tab.result.affected })}</p>
      {/if}
    {:else if tab.result}
      <div class="p-3">
        {#key tab.result}
          {#each tab.result.documents as document, i (i)}
            <JsonTree name={String(tab.page * 500 + i + 1)} value={document} open={tab.result.documents.length === 1} />
          {:else}
            <p class="text-muted">{t('workspace.noResults')}</p>
          {/each}
        {/key}
      </div>
    {/if}
    {/if}
  </div>
</section>
