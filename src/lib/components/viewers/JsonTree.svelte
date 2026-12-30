<script lang="ts">
  import Self from './JsonTree.svelte';

  let { name, value, open = false }: { name: string; value: unknown; open?: boolean } = $props();
  const nested = $derived(typeof value === 'object' && value !== null);
  // svelte-ignore state_referenced_locally
  let expanded = $state(open);
</script>

{#if nested}
  <details bind:open={expanded}>
    <summary class="cursor-pointer">{name} <span class="text-muted">{Array.isArray(value) ? '[…]' : '{…}'}</span></summary>
    {#if expanded}
      <div class="border-l border-line pl-4">
        {#each Object.entries(value as object) as [key, child] (key)}
          <Self name={key} value={child} />
        {/each}
      </div>
    {/if}
  </details>
{:else}
  <div class="pl-3.5 break-all select-text">{name}: <span style="color: var(--code-value)">{JSON.stringify(value)}</span></div>
{/if}
