<script lang="ts">
  let { columns, rows }: { columns: string[]; rows: (string | null)[][] } = $props();
</script>

<table class="min-w-full border-collapse text-left select-text">
  <thead class="sticky top-0 bg-panel">
    <tr>
      {#each columns as column, i (i)}<th class="border border-line px-2 py-1">{column}</th>{/each}
    </tr>
  </thead>
  <tbody>
    {#each rows as row, r (r)}
      <tr>
        {#each row as cell, i (i)}
          <td class="max-w-80 truncate border border-line px-2 py-0.5" title={cell?.slice(0, 1000)}>
            {#if cell === null}<em class="text-muted">NULL</em>{:else}{cell.slice(0, 300)}{/if}
          </td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>
