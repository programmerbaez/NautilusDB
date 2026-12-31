<script lang="ts">
  import { tick } from 'svelte';
  import JsonTree from './JsonTree.svelte';
  import { t } from '$lib/i18n';
  import { toasts } from '$lib/stores/toast.svelte';
  import { cellCopyText, cellPreview, cellTitle } from '$lib/results/cells';
  import { parseJsonLossless } from '$lib/results/json';
  import type { Cell, ColumnMeta } from '$lib/types/database';

  let { columns, rows }: { columns: ColumnMeta[]; rows: Cell[][] } = $props();

  const ROW = 26;
  const HEADER = 26;
  let top = $state(0);
  let height = $state(0);
  let activeRow = $state(0);
  let activeCol = $state(0);
  let expanded = $state<{ row: number; col: number } | null>(null);
  let scroller: HTMLDivElement;
  // Solo se montan las filas visibles, con un pequeño margen.
  const first = $derived(Math.max(0, Math.floor(top / ROW) - 10));
  const last = $derived(Math.min(rows.length, first + Math.ceil(height / ROW) + 20));
  // Anchos fijos calculados con una muestra, para que no salten al desplazarse.
  const widths = $derived(columns.map((column, i) => {
    const header = column.name.length + (column.typeName ? column.typeName.length + 1 : 0);
    const longest = rows.slice(0, 50).reduce((n, row) => {
      const cell = row[i];
      return Math.max(n, cell ? cellPreview(cell, 120).length : 4);
    }, header);
    return Math.min(360, Math.max(64, longest * 8 + 20));
  }));
  const tableWidth = $derived(widths.reduce((a, b) => a + b, 0));
  const expandedCell = $derived(expanded ? rows[expanded.row]?.[expanded.col] ?? null : null);
  const expandedColumn = $derived(expanded ? columns[expanded.col] ?? null : null);
  const expandedJson = $derived.by(() => {
    const cell = expandedCell;
    if (!cell || cell.kind !== 'json') return null;
    try {
      return { ok: true as const, value: parseJsonLossless(cell.value) };
    } catch {
      return { ok: false as const, raw: cell.value };
    }
  });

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

  function toggleJson(row: number, col: number) {
    expanded = expanded?.row === row && expanded?.col === col ? null : { row, col };
  }

  function isExpanded(row: number, col: number) {
    return expanded?.row === row && expanded?.col === col;
  }

  function onCellClick(event: MouseEvent, row: number, col: number, cell: Cell) {
    if (cell.kind !== 'json') return;
    if (window.getSelection()?.toString()) return;
    event.stopPropagation();
    toggleJson(row, col);
  }

  async function writeClipboard(text: string) {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch {
        // Se intenta el método clásico cuando el portapapeles no está disponible.
      }
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('No se pudo copiar');
  }

  async function copyCell(row: number, col: number) {
    const cell = rows[row]?.[col];
    if (!cell) return;
    try {
      await writeClipboard(cellCopyText(cell));
      toasts.success('grid.copied');
    } catch {
      toasts.error('grid.copyFailed');
    }
  }

  function onkeydown(event: KeyboardEvent) {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[role="gridcell"]');
    if (!cell) return;
    const row = Number(cell.dataset.row);
    const col = Number(cell.dataset.col);
    const page = Math.max(1, Math.floor((Math.max(scroller.clientHeight, ROW) - HEADER) / ROW) - 1);
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'c') {
      if (window.getSelection()?.toString()) return;
      event.preventDefault();
      event.stopPropagation();
      void copyCell(row, col);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (rows[row]?.[col]?.kind === 'json') {
        event.preventDefault();
        event.stopPropagation();
        toggleJson(row, col);
      }
      return;
    }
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

<div class="flex h-full min-h-0 flex-col">
  <div bind:this={scroller} class="min-h-0 flex-1 overflow-auto" bind:clientHeight={height} onscroll={onscroll}>
    <table role="grid" aria-label={t('grid.aria')} aria-rowcount={rows.length + 1} aria-colcount={columns.length}
      class="table-fixed border-separate border-spacing-0 text-left select-text" style="width: {tableWidth}px"
      onkeydown={onkeydown} onfocusin={onfocusin}>
      <colgroup>{#each widths as width, i (i)}<col style="width: {width}px" />{/each}</colgroup>
      <thead class="sticky top-0 z-10 bg-panel">
        <tr aria-rowindex={1}>
          {#each columns as column, i (i)}
            <th role="columnheader" aria-colindex={i + 1} scope="col"
              data-type={column.typeName}
              class="h-[26px] truncate border-r border-b border-line px-2 py-1 {column.kind === 'number' ? 'text-right' : ''}"
              title={`${column.name} · ${column.typeName}`}>
              {column.name}<span class="ml-1 text-[10px] font-normal text-muted">{column.typeName}</span>
            </th>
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
                data-kind={cell.kind}
                tabindex={first + r === activeRow && i === activeCol ? 0 : -1}
                aria-expanded={cell.kind === 'json' ? isExpanded(first + r, i) : undefined}
                aria-controls={cell.kind === 'json' && isExpanded(first + r, i) ? 'json-cell-panel' : undefined}
                onclick={(event) => onCellClick(event, first + r, i, cell)}
                class="grid-cell h-[26px] max-w-0 truncate border-r border-b border-line px-2 {cell.kind === 'number' ? 'text-right' : ''}"
                title={cellTitle(cell).slice(0, 1000)}>
                {#if cell.kind === 'null'}
                  <em class="text-muted">{t('grid.null')}</em>
                {:else if cell.kind === 'bool'}
                  <span class="font-mono text-[var(--code-value)]">{cell.value ? 'true' : 'false'}</span>
                {:else if cell.kind === 'number'}
                  <span class="font-mono tabular-nums text-[var(--code-value)]">{cell.value}</span>
                {:else if cell.kind === 'date'}
                  <span class="font-mono text-[var(--code-value)]">{cellPreview(cell, 300)}</span>
                {:else if cell.kind === 'json'}
                  <span class="flex items-center gap-1 font-mono text-[var(--code-value)]">
                    <span aria-hidden="true">{isExpanded(first + r, i) ? '▾' : '▸'}</span>
                    <span class="min-w-0 truncate">{cellPreview(cell, 300)}</span>
                  </span>
                {:else if cell.kind === 'binary'}
                  <span class="font-mono">{cellPreview(cell, 48)}</span>
                {:else}
                  {cellPreview(cell, 300)}
                {/if}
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
  {#if expandedCell?.kind === 'json' && expandedColumn && expandedJson}
    <section id="json-cell-panel" aria-label={t('grid.jsonPanel', { column: expandedColumn.name })}
      class="flex max-h-64 min-h-0 shrink-0 flex-col border-t border-line bg-panel">
      <div class="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <h3 class="min-w-0 truncate text-sm font-semibold">{t('grid.jsonPanelTitle', { column: expandedColumn.name })}</h3>
        <button type="button" class="btn" onclick={() => (expanded = null)}>{t('grid.closeJson')}</button>
      </div>
      <div class="min-h-0 flex-1 overflow-auto p-3 font-mono text-xs">
        {#if expandedJson.ok}
          <JsonTree name={expandedColumn.name} value={expandedJson.value} open={true} />
        {:else}
          <pre class="whitespace-pre-wrap break-all select-text">{expandedJson.raw}</pre>
        {/if}
      </div>
    </section>
  {/if}
</div>
