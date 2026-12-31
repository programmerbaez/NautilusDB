<script lang="ts">
  import { t } from '$lib/i18n';
  let { columns, rows }: { columns: string[]; rows: (string | null)[][] } = $props();

  const ROW = 26;
  let top = $state(0);
  let height = $state(0);
  // Solo se montan las filas visibles, con un pequeño margen.
  const first = $derived(Math.max(0, Math.floor(top / ROW) - 10));
  const last = $derived(Math.min(rows.length, first + Math.ceil(height / ROW) + 20));
  // Anchos fijos calculados con una muestra, para que no salten al desplazarse.
  const widths = $derived(columns.map((name, i) => {
    const longest = rows.slice(0, 50).reduce((n, row) => Math.max(n, row[i]?.length ?? 4), name.length);
    return Math.min(320, Math.max(60, longest * 8 + 20));
  }));
</script>

<div class="h-full overflow-auto" bind:clientHeight={height} onscroll={(e) => (top = e.currentTarget.scrollTop)}>
  <table class="table-fixed border-separate border-spacing-0 text-left select-text" style="width: {widths.reduce((a, b) => a + b, 0)}px">
    <colgroup>{#each widths as width, i (i)}<col style="width: {width}px" />{/each}</colgroup>
    <thead class="sticky top-0 bg-panel">
      <tr>{#each columns as column, i (i)}<th class="truncate border-r border-b border-line px-2 py-1" title={column}>{column}</th>{/each}</tr>
    </thead>
    <tbody>
      {#if first > 0}<tr style="height: {first * ROW}px"></tr>{/if}
      {#each rows.slice(first, last) as row, r (first + r)}
        <tr style="height: {ROW}px" class="hover:bg-panel">
          {#each row as cell, i (i)}
            <td class="truncate border-r border-b border-line px-2" title={cell?.slice(0, 1000)}>
              {#if cell === null}<em class="text-muted">{t('grid.null')}</em>{:else}{cell.slice(0, 300)}{/if}
            </td>
          {/each}
        </tr>
      {/each}
      {#if last < rows.length}<tr style="height: {(rows.length - last) * ROW}px"></tr>{/if}
    </tbody>
  </table>
</div>
