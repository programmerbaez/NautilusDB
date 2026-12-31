<script lang="ts">
  import { tick } from 'svelte';
  import { t } from '$lib/i18n';
  let { columns, rows }: { columns: string[]; rows: (string | null)[][] } = $props();

  const ROW = 26;
  const HEADER = 26;
  let top = $state(0);
  let height = $state(0);
  let activeRow = $state(0);
  let activeCol = $state(0);
  let scroller: HTMLDivElement;
  // Solo se montan las filas visibles, con un pequeño margen.
  const first = $derived(Math.max(0, Math.floor(top / ROW) - 10));
  const last = $derived(Math.min(rows.length, first + Math.ceil(height / ROW) + 20));
  // Anchos fijos calculados con una muestra, para que no salten al desplazarse.
  const widths = $derived(columns.map((name, i) => {
    const longest = rows.slice(0, 50).reduce((n, row) => Math.max(n, row[i]?.length ?? 4), name.length);
    return Math.min(320, Math.max(60, longest * 8 + 20));
  }));
  const tableWidth = $derived(widths.reduce((a, b) => a + b, 0));

  function clampCell(row: number, col: number) {
    return [
      Math.min(Math.max(0, row), Math.max(0, rows.length - 1)),
      Math.min(Math.max(0, col), Math.max(0, columns.length - 1))
    ] as const;
  }

  async function moveTo(row: number, col: number) {
    if (!rows.length || !columns.length) return;
    const [nextRow, nextCol] = clampCell(row, col);
    activeRow = nextRow;
    activeCol = nextCol;
    const rowTop = nextRow * ROW;
    const viewHeight = scroller.clientHeight || height || ROW * 10;
    const viewTop = scroller.scrollTop + HEADER;
    const viewBottom = scroller.scrollTop + viewHeight;
    if (rowTop < viewTop) scroller.scrollTop = Math.max(0, rowTop - HEADER);
    else if (rowTop + ROW > viewBottom) scroller.scrollTop = Math.max(0, rowTop + ROW - viewHeight);
    top = scroller.scrollTop;
    await tick();
    const cell = scroller.querySelector<HTMLElement>(`[data-row="${nextRow}"][data-col="${nextCol}"]`);
    if (cell) {
      cell.focus({ preventScroll: true });
      cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function onkeydown(event: KeyboardEvent) {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[role="gridcell"]');
    if (!cell) return;
    const row = Number(cell.dataset.row);
    const col = Number(cell.dataset.col);
    const page = Math.max(1, Math.floor((Math.max(scroller.clientHeight, ROW) - HEADER) / ROW) - 1);
    const mod = event.ctrlKey || event.metaKey;
    let nextRow = row;
    let nextCol = col;
    switch (event.key) {
      case 'ArrowDown':
        nextRow = Math.min(rows.length - 1, row + 1);
        break;
      case 'ArrowUp':
        nextRow = Math.max(0, row - 1);
        break;
      case 'ArrowRight':
        nextCol = Math.min(columns.length - 1, col + 1);
        break;
      case 'ArrowLeft':
        nextCol = Math.max(0, col - 1);
        break;
      case 'PageDown':
        nextRow = Math.min(rows.length - 1, row + page);
        break;
      case 'PageUp':
        nextRow = Math.max(0, row - page);
        break;
      case 'Home':
        if (mod) nextRow = 0;
        nextCol = 0;
        break;
      case 'End':
        if (mod) nextRow = rows.length - 1;
        nextCol = columns.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    void moveTo(nextRow, nextCol);
  }

  function onfocusin(event: FocusEvent) {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[role="gridcell"]');
    if (!cell) return;
    activeRow = Number(cell.dataset.row);
    activeCol = Number(cell.dataset.col);
  }

  async function onscroll(event: Event) {
    const el = event.currentTarget as HTMLDivElement;
    top = el.scrollTop;
    if (!rows.length) return;
    const newFirst = Math.max(0, Math.floor(top / ROW) - 10);
    const newLast = Math.min(rows.length, newFirst + Math.ceil(height / ROW) + 20);
    if (activeRow < newFirst || activeRow >= newLast) {
      const hadFocus = el.contains(document.activeElement);
      activeRow = Math.min(rows.length - 1, Math.max(newFirst, Math.floor((top + HEADER) / ROW)));
      activeCol = Math.min(activeCol, columns.length - 1);
      if (hadFocus) {
        await tick();
        el.querySelector<HTMLElement>(`[data-row="${activeRow}"][data-col="${activeCol}"]`)?.focus({ preventScroll: true });
      }
    }
  }
</script>

<div bind:this={scroller} class="h-full overflow-auto" bind:clientHeight={height} onscroll={onscroll}>
  <table role="grid" aria-label={t('grid.aria')} aria-rowcount={rows.length + 1} aria-colcount={columns.length}
    class="table-fixed border-separate border-spacing-0 text-left select-text" style="width: {tableWidth}px"
    onkeydown={onkeydown} onfocusin={onfocusin}>
    <colgroup>{#each widths as width, i (i)}<col style="width: {width}px" />{/each}</colgroup>
    <thead class="sticky top-0 z-10 bg-panel">
      <tr aria-rowindex={1}>
        {#each columns as column, i (i)}
          <th role="columnheader" aria-colindex={i + 1} scope="col"
            class="h-[26px] truncate border-r border-b border-line px-2 py-1" title={column}>{column}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#if first > 0}
        <tr aria-hidden="true" style="height: {first * ROW}px"><td colspan={columns.length} class="border-0 p-0"></td></tr>
      {/if}
      {#each rows.slice(first, last) as row, r (first + r)}
        <tr aria-rowindex={first + r + 2} style="height: {ROW}px" class="hover:bg-panel">
          {#each row as cell, i (i)}
            <td role="gridcell" aria-colindex={i + 1} data-row={first + r} data-col={i}
              tabindex={first + r === activeRow && i === activeCol ? 0 : -1}
              class="grid-cell h-[26px] max-w-0 truncate border-r border-b border-line px-2"
              title={cell?.slice(0, 1000)}>
              {#if cell === null}<em class="text-muted">{t('grid.null')}</em>{:else}{cell.slice(0, 300)}{/if}
            </td>
          {/each}
        </tr>
      {/each}
      {#if last < rows.length}
        <tr aria-hidden="true" style="height: {(rows.length - last) * ROW}px"><td colspan={columns.length} class="border-0 p-0"></td></tr>
      {/if}
    </tbody>
  </table>
</div>
