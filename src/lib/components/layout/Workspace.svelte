<script lang="ts">
  import QueryEditor from '$lib/components/editor/QueryEditor.svelte';
  import DataGrid from '$lib/components/viewers/DataGrid.svelte';
  import JsonTree from '$lib/components/viewers/JsonTree.svelte';
  import type { Tab } from '$lib/stores/session.svelte';

  let { tab }: { tab: Tab } = $props();
  let editor: ReturnType<typeof QueryEditor>;
  const run = () => tab.run(editor.current());
</script>

<section class="grid min-h-0 min-w-0 grid-rows-[35%_auto_1fr]">
  <QueryEditor bind:this={editor} {tab} {run} />
  <div class="flex items-center gap-2 border-y border-line bg-panel px-3 py-1">
    <button class="btn bg-accent text-bg" disabled={tab.busy} onclick={run}>Ejecutar</button>
    <span class="truncate text-muted">{tab.profile.name}</span>
    <span class="ml-auto">Página {tab.page + 1}</span>
    <button class="btn" disabled={tab.busy || tab.page === 0} onclick={() => tab.turn(-1)}>Anterior</button>
    <button class="btn" disabled={tab.busy || !tab.result?.hasMore} onclick={() => tab.turn(1)}>Siguiente</button>
  </div>
  <div class="min-h-0 overflow-auto">
    {#if tab.error}<p role="alert" class="p-3 break-words text-accent select-text">{tab.error}</p>{/if}
    {#if tab.busy}
      <p class="p-3 text-muted">Ejecutando…</p>
    {:else if tab.result?.type === 'table'}
      {#if tab.result.columns.length}
        <DataGrid columns={tab.result.columns} rows={tab.result.rows} />
      {:else}
        <p class="p-3 text-muted">Sin filas. Filas afectadas: {tab.result.affected}.</p>
      {/if}
    {:else if tab.result}
      <div class="p-3">
        {#key tab.result}
          {#each tab.result.documents as document, i (i)}
            <JsonTree name={String(tab.page * 100 + i + 1)} value={document} open={tab.result.documents.length === 1} />
          {:else}
            <p class="text-muted">Sin resultados.</p>
          {/each}
        {/key}
      </div>
    {/if}
  </div>
</section>
