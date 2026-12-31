<script lang="ts">
  import Self from './JsonTree.svelte';
  import { base64ToHex } from '$lib/results/cells';
  import { JsonNumber } from '$lib/results/json';

  let { name, value, open = false }: { name: string; value: unknown; open?: boolean } = $props();
  const special = $derived.by(() => {
    if (value instanceof JsonNumber || typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length !== 1) return null;
    if (keys[0] === '$binary' && typeof record.$binary === 'object' && record.$binary !== null) {
      const binary = record.$binary as Record<string, unknown>;
      if (typeof binary.base64 === 'string') {
        return { kind: 'binary' as const, base64: binary.base64 };
      }
    }
    if (keys[0] === '$date') {
      if (typeof record.$date === 'string') {
        return { kind: 'date' as const, value: record.$date };
      }
      if (typeof record.$date === 'object' && record.$date !== null) {
        const raw = (record.$date as Record<string, unknown>).$numberLong;
        if (typeof raw === 'string' && /^-?\d+$/.test(raw)) {
          const date = new Date(Number(raw));
          if (!Number.isNaN(date.getTime())) return { kind: 'date' as const, value: date.toISOString() };
        }
      }
    }
    return null;
  });
  const nested = $derived(!(value instanceof JsonNumber) && !special && typeof value === 'object' && value !== null);
  // svelte-ignore state_referenced_locally
  let expanded = $state(open);
</script>

{#if nested}
  <details bind:open={expanded}>
    <summary class="cursor-pointer select-text">{name} <span class="text-muted">{Array.isArray(value) ? '[…]' : '{…}'}</span></summary>
    {#if expanded}
      <div class="border-l border-line pl-4">
        {#each Object.entries(value as object) as [key, child] (key)}
          <Self name={key} value={child} />
        {/each}
      </div>
    {/if}
  </details>
{:else if value instanceof JsonNumber}
  <div class="pl-3.5 break-all select-text">{name}: <span class="font-mono text-[var(--code-value)]">{value.text}</span></div>
{:else if special?.kind === 'binary'}
  <div class="pl-3.5 break-all select-text">{name}: <span class="font-mono" title={`base64: ${special.base64}`}>0x{base64ToHex(special.base64)}</span> <span class="text-muted">(base64: {special.base64})</span></div>
{:else if special?.kind === 'date'}
  <div class="pl-3.5 break-all select-text">{name}: <span class="font-mono text-[var(--code-value)]" title={special.value}>{special.value.replace('T', ' ')}</span></div>
{:else if value === null}
  <div class="pl-3.5 break-all select-text">{name}: <span class="text-muted">null</span></div>
{:else if typeof value === 'boolean'}
  <div class="pl-3.5 break-all select-text">{name}: <span class="font-mono text-[var(--code-value)]">{String(value)}</span></div>
{:else if typeof value === 'number'}
  <div class="pl-3.5 break-all select-text">{name}: <span class="font-mono text-[var(--code-value)]">{JSON.stringify(value)}</span></div>
{:else}
  <div class="pl-3.5 break-all select-text">{name}: <span style="color: var(--code-value)">{JSON.stringify(value)}</span></div>
{/if}
