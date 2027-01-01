<script lang="ts">
  import { tick } from 'svelte';
  import JsonTree from './JsonTree.svelte';
  import CellDetailDialog from './CellDetailDialog.svelte';
  import ConfirmDeleteDialog from '$lib/components/ui/ConfirmDeleteDialog.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import { errorMessage, t } from '$lib/i18n';
  import type { MessageKey } from '$lib/i18n/catalog';
  import { toasts } from '$lib/stores/toast.svelte';
  import { cellCopyText, cellPreview, cellTitle } from '$lib/results/cells';
  import { filterRows, sortRows, type SortDirection } from '$lib/results/grid';
  import { writeClipboard } from '$lib/utils/clipboard';
  import { parseJsonLossless } from '$lib/results/json';
  import { tableToCsv } from '$lib/transfer/formats';
  import {
    changedValues,
    insertDrafts,
    insertValues,
    keySummary,
    keysForRow,
    rowDrafts,
    tableColumnsForResult,
    type DraftCell
  } from '$lib/edit/row';
  import type {
    Cell,
    ColumnMeta,
    EditValue,
    TableColumn,
    TableEdit
  } from '$lib/types/database';

  let {
    columns,
    rows,
    edit = null,
    editable = false,
    readOnlyReason = '',
    sort = $bindable<{ column: number; direction: SortDirection } | null>(null),
    filter = $bindable(''),
    columnWidths = {},
    onsort,
    onwidthschange,
    onupdate,
    oninsert,
    ondelete
  }: {
    columns: ColumnMeta[];
    rows: Cell[][];
    edit?: TableEdit | null;
    editable?: boolean;
    readOnlyReason?: string;
    sort?: { column: number; direction: SortDirection } | null;
    filter?: string;
    columnWidths?: Record<string, number>;
    onsort?: (column: number) => void;
    onwidthschange?: (widths: Record<string, number>) => void;
    onupdate?: (keys: EditValue[], changes: EditValue[]) => Promise<number>;
    oninsert?: (values: EditValue[]) => Promise<number>;
    ondelete?: (keys: EditValue[]) => Promise<number>;
  } = $props();

  const ROW = 26;
  const HEADER = 32;
  let top = $state(0);
  let height = $state(0);
  let activeRow = $state(0);
  let activeCol = $state(0);
  let expanded = $state<{ row: number; col: number } | null>(null);
  let detail = $state<{ column: ColumnMeta; cell: Cell; rowNumber: number } | null>(null);
  let scroller: HTMLDivElement;
  let mode = $state<'edit' | 'insert' | null>(null);
  let editingRow = $state(-1);
  let draft = $state.raw<DraftCell[]>([]);
  let busy = $state(false);
  let editError = $state('');
  let pendingDelete = $state(false);
  let deleteKeys = $state.raw<EditValue[] | null>(null);
  let deleteSummary = $state('');
  let copyFormat = $state<'tsv' | 'csv'>('tsv');
  // svelte-ignore state_referenced_locally
  let widthOverrides = $state<Record<string, number>>({ ...columnWidths });
  let resizing = $state<{ col: number; startX: number; startWidth: number } | null>(null);

  const filteredRows = $derived(filterRows(rows, columns, filter));
  const viewRows = $derived(
    sort ? sortRows(filteredRows, sort.column, sort.direction) : filteredRows
  );
  const copyOptions = $derived([
    { value: 'tsv' as const, label: t('grid.copyTsv') },
    { value: 'csv' as const, label: t('grid.copyCsv') }
  ]);
  const copyDelimiter = $derived(copyFormat === 'tsv' ? '\t' : ',');
  // Solo se montan las filas visibles, con un pequeño margen.
  const first = $derived(Math.max(0, Math.floor(top / ROW) - 10));
  const last = $derived(Math.min(viewRows.length, first + Math.ceil(height / ROW) + 20));
  // Anchos fijos calculados con una muestra, para que no salten al desplazarse.
  const autoWidths = $derived(columns.map((column, i) => {
    const header = column.name.length + (column.typeName ? column.typeName.length + 1 : 0);
    const longest = rows.slice(0, 50).reduce((n, row) => {
      const cell = row[i];
      return Math.max(n, cell ? cellPreview(cell, 120).length : 4);
    }, header);
    return Math.min(360, Math.max(64, longest * 8 + 20));
  }));
  const widths = $derived(
    columns.map((column, i) => widthOverrides[column.name] ?? autoWidths[i] ?? 64)
  );
  const tableWidth = $derived(widths.reduce((a, b) => a + b, 0));
  const expandedCell = $derived(expanded ? viewRows[expanded.row]?.row[expanded.col] ?? null : null);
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
  const tableColumns = $derived(
    edit ? (tableColumnsForResult(edit, columns).filter(Boolean) as TableColumn[]) : []
  );
  const targetLabel = $derived(
    edit ? `${edit.schema ? `${edit.schema}.` : ''}${edit.table}` : ''
  );
  const activeKeys = $derived(
    editable && edit && viewRows.length
      ? keysForRow(edit, columns, viewRows[Math.min(activeRow, viewRows.length - 1)]?.row ?? [])
      : null
  );

  $effect(() => {
    const count = viewRows.length;
    if (!count) {
      activeRow = 0;
      activeCol = Math.min(activeCol, Math.max(0, columns.length - 1));
      return;
    }
    if (activeRow >= count) activeRow = count - 1;
    if (activeCol >= columns.length) activeCol = Math.max(0, columns.length - 1);
  });

  $effect(() => {
    void filter;
    void sort?.column;
    void sort?.direction;
    expanded = null;
    detail = null;
  });

  function clampCell(row: number, col: number) {
    return [
      Math.min(Math.max(0, row), Math.max(0, viewRows.length - 1)),
      Math.min(Math.max(0, col), Math.max(0, columns.length - 1))
    ] as const;
  }

  async function moveTo(row: number, col: number) {
    if (!viewRows.length || !columns.length) return;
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

  function openDetail(row = activeRow, col = activeCol) {
    const entry = viewRows[row];
    const column = columns[col];
    const cell = entry?.row[col];
    if (!entry || !column || !cell) return;
    detail = { column, cell, rowNumber: entry.index + 1 };
  }

  function onCellClick(event: MouseEvent, row: number, col: number, cell: Cell) {
    if (mode !== null) return;
    if (cell.kind !== 'json') return;
    if (window.getSelection()?.toString()) return;
    event.stopPropagation();
    toggleJson(row, col);
  }

  async function copyText(
    text: string,
    successKey: MessageKey,
    params?: Record<string, string | number>
  ) {
    try {
      await writeClipboard(text);
      toasts.success(successKey, params);
    } catch {
      toasts.error('grid.copyFailed');
    }
  }

  async function copyCell(row = activeRow, col = activeCol) {
    const cell = viewRows[row]?.row[col];
    if (!cell) return;
    await copyText(cellCopyText(cell), 'grid.copied');
  }

  async function copyActiveRow() {
    const entry = viewRows[Math.min(activeRow, viewRows.length - 1)];
    if (!entry) return;
    const text = tableToCsv(columns, [entry.row], copyDelimiter, { headers: true });
    await copyText(text, 'grid.rowCopied');
  }

  async function copyTable() {
    if (!viewRows.length) return;
    const text = tableToCsv(columns, viewRows.map((entry) => entry.row), copyDelimiter, {
      headers: true
    });
    await copyText(text, 'grid.tableCopied', { count: viewRows.length });
  }

  function beginResize(event: PointerEvent, col: number) {
    if (mode !== null) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    resizing = { col, startX: event.clientX, startWidth: widths[col] ?? 64 };
  }

  function moveResize(event: PointerEvent) {
    if (!resizing) return;
    event.preventDefault();
    const name = columns[resizing.col]?.name;
    if (!name) return;
    const next = Math.round(
      Math.min(800, Math.max(48, resizing.startWidth + event.clientX - resizing.startX))
    );
    if (widthOverrides[name] === next) return;
    widthOverrides = { ...widthOverrides, [name]: next };
  }

  function endResize(event: PointerEvent) {
    if (!resizing) return;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
    resizing = null;
    onwidthschange?.({ ...widthOverrides });
  }

  function resetWidth(col: number) {
    const name = columns[col]?.name;
    if (!name) return;
    const next = { ...widthOverrides };
    delete next[name];
    widthOverrides = next;
    onwidthschange?.({ ...next });
  }

  function resizeKey(event: KeyboardEvent, col: number) {
    if (mode !== null) return;
    const name = columns[col]?.name;
    if (!name) return;
    if (event.key === 'Home' || event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      event.stopPropagation();
      resetWidth(col);
      return;
    }
    const step = event.shiftKey ? 32 : 8;
    let next: number | null = null;
    if (event.key === 'ArrowLeft') next = Math.max(48, widths[col] - step);
    else if (event.key === 'ArrowRight') next = Math.min(800, widths[col] + step);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    widthOverrides = { ...widthOverrides, [name]: next };
    onwidthschange?.({ ...widthOverrides });
  }

  function requestSort(col: number) {
    if (mode !== null) return;
    onsort?.(col);
  }

  function updateDraft(index: number, patch: Partial<DraftCell>) {
    draft = draft.map((cell, i) => (i === index ? { ...cell, ...patch } : cell));
  }

  async function focusFirstEditor() {
    await tick();
    const inputs = [...(scroller?.querySelectorAll<HTMLInputElement>('[data-edit-col]') ?? [])];
    const enabled = inputs.filter((input) => !input.disabled);
    const preferred =
      enabled.find((input) => {
        const name = columns[Number(input.dataset.editCol)]?.name ?? '';
        return edit ? !edit.primaryKey.includes(name) : true;
      }) ?? enabled[0];
    preferred?.focus();
  }

  async function startEdit(row = activeRow) {
    if (!editable || !edit || busy || !viewRows.length) return;
    const [target] = clampCell(row, activeCol);
    mode = 'edit';
    editingRow = target;
    draft = rowDrafts(viewRows[target]?.row ?? []);
    editError = '';
    expanded = null;
    activeRow = target;
    await focusFirstEditor();
  }

  async function startInsert() {
    if (!editable || !edit || busy) return;
    mode = 'insert';
    editingRow = viewRows.length;
    draft = insertDrafts(tableColumns);
    editError = '';
    expanded = null;
    await tick();
    if (scroller) {
      scroller.scrollTop = scroller.scrollHeight;
      top = scroller.scrollTop;
    }
    await focusFirstEditor();
  }

  async function cancelEdit() {
    if (busy) return;
    mode = null;
    editingRow = -1;
    draft = [];
    editError = '';
    await tick();
    if (viewRows.length) {
      const [row, col] = clampCell(activeRow, activeCol);
      scroller?.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)?.focus();
    }
  }

  async function saveEdit() {
    if (busy || !edit) return;
    editError = '';
    if (mode === 'edit') {
      const row = viewRows[editingRow]?.row;
      if (!onupdate || editingRow < 0 || !row) return;
      const changes = changedValues(edit, columns, row, draft);
      if (!changes.ok) {
        editError = changes.message;
        return;
      }
      if (!changes.values.length) {
        await cancelEdit();
        return;
      }
      const keys = keysForRow(edit, columns, row);
      if (!keys) {
        editError = t('grid.keyMissing');
        return;
      }
      busy = true;
      try {
        await onupdate(keys, changes.values);
        busy = false;
        await cancelEdit();
      } catch (error) {
        editError = errorMessage(error);
        busy = false;
      }
      return;
    }
    if (mode === 'insert') {
      if (!oninsert) return;
      const built = insertValues(tableColumns, draft);
      if (!built.ok) {
        editError = built.message;
        return;
      }
      busy = true;
      try {
        await oninsert(built.values);
        busy = false;
        await cancelEdit();
      } catch (error) {
        editError = errorMessage(error);
        busy = false;
      }
    }
  }

  function openDelete() {
    if (!edit || !editable || busy || mode !== null || !viewRows.length) return;
    const row = viewRows[Math.min(activeRow, viewRows.length - 1)]?.row ?? [];
    const keys = keysForRow(edit, columns, row);
    const summary = keySummary(edit, columns, row);
    if (!keys || !summary) {
      editError = t('grid.keyMissing');
      return;
    }
    editError = '';
    deleteKeys = keys;
    deleteSummary = summary;
    pendingDelete = true;
  }

  function onEditorKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      void cancelEdit();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      void saveEdit();
    }
  }

  async function onCellDblClick(event: MouseEvent, row: number, col: number) {
    if (mode !== null) return;
    event.preventDefault();
    event.stopPropagation();
    if (editable) await startEdit(row);
    else openDetail(row, col);
  }

  function onkeydown(event: KeyboardEvent) {
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;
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
    if (event.key === 'Enter' && event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      openDetail(row, col);
      return;
    }
    if (event.key === 'F2' && editable && mode === null) {
      event.preventDefault();
      event.stopPropagation();
      void startEdit(row);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (viewRows[row]?.row[col]?.kind === 'json') {
        event.preventDefault();
        event.stopPropagation();
        toggleJson(row, col);
      } else if (event.key === 'Enter' && editable && mode === null) {
        event.preventDefault();
        event.stopPropagation();
        void startEdit(row);
      } else if (event.key === 'Enter' && !editable && mode === null) {
        event.preventDefault();
        event.stopPropagation();
        openDetail(row, col);
      }
      return;
    }
    let nextRow = row;
    let nextCol = col;
    switch (event.key) {
      case 'ArrowDown':
        nextRow = Math.min(viewRows.length - 1, row + 1);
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
        nextRow = Math.min(viewRows.length - 1, row + page);
        break;
      case 'PageUp':
        nextRow = Math.max(0, row - page);
        break;
      case 'Home':
        if (mod) nextRow = 0;
        nextCol = 0;
        break;
      case 'End':
        if (mod) nextRow = viewRows.length - 1;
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
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[role="gridcell"]');
    if (!cell) return;
    activeRow = Number(cell.dataset.row);
    activeCol = Number(cell.dataset.col);
  }

  async function onscroll(event: Event) {
    const el = event.currentTarget as HTMLDivElement;
    top = el.scrollTop;
    if (!viewRows.length) return;
    const newFirst = Math.max(0, Math.floor(top / ROW) - 10);
    const newLast = Math.min(viewRows.length, newFirst + Math.ceil(height / ROW) + 20);
    if (activeRow < newFirst || activeRow >= newLast) {
      const hadFocus = el.contains(document.activeElement);
      activeRow = Math.min(viewRows.length - 1, Math.max(newFirst, Math.floor((top + HEADER) / ROW)));
      activeCol = Math.min(activeCol, columns.length - 1);
      if (hadFocus) {
        await tick();
        el.querySelector<HTMLElement>(`[data-row="${activeRow}"][data-col="${activeCol}"]`)?.focus({ preventScroll: true });
      }
    }
  }
</script>

{#snippet editorCell(row: number, col: number)}
  <div class="flex h-[26px] items-center gap-1 px-1">
    <input class="h-6 min-w-0 flex-1 rounded border border-control bg-bg px-1 font-mono text-xs text-fg disabled:opacity-50"
      data-edit-col={col}
      aria-label={t('grid.editCell', { column: columns[col]?.name ?? '' })}
      value={draft[col]?.raw ?? ''}
      disabled={busy || (draft[col]?.isNull ?? false)}
      spellcheck="false"
      oninput={(event) => updateDraft(col, { raw: event.currentTarget.value })}
      onkeydown={onEditorKeydown} />
    <input type="checkbox" checked={draft[col]?.isNull ?? false}
      aria-label={t('grid.nullToggle', { column: columns[col]?.name ?? '' })}
      title={t('grid.nullToggle', { column: columns[col]?.name ?? '' })}
      disabled={busy}
      onchange={(event) => updateDraft(col, { isNull: event.currentTarget.checked })} />
  </div>
{/snippet}

{#snippet cellContent(cell: Cell, row: number, col: number)}
  {#if cell.kind === 'null'}
    <em class="text-muted">{t('grid.null')}</em>
  {:else if cell.kind === 'bool'}
    <span class="font-mono font-semibold text-[var(--code-value)]">{cell.value ? 'true' : 'false'}</span>
  {:else if cell.kind === 'number'}
    <span class="font-mono tabular-nums text-[var(--code-value)]">{cell.value}</span>
  {:else if cell.kind === 'date'}
    <span class="font-mono text-[var(--code-value)]" title={cell.value}>{cellPreview(cell, 300)}</span>
  {:else if cell.kind === 'json'}
    <span class="flex items-center gap-1 font-mono text-[var(--code-value)]">
      <span aria-hidden="true">{isExpanded(row, col) ? '▾' : '▸'}</span>
      <span class="min-w-0 truncate">{cellPreview(cell, 300)}</span>
    </span>
  {:else if cell.kind === 'binary'}
    <span class="font-mono text-muted">{cellPreview(cell, 48)}</span>
  {:else}
    {cellPreview(cell, 300)}
  {/if}
{/snippet}

<div class="flex h-full min-h-0 flex-col">
  {#if editable && edit}
    <div role="toolbar" aria-label={t('grid.editToolbar')}
      class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1.5">
      <span class="min-w-0 truncate text-xs text-muted"
        title={t('grid.editingTarget', { table: targetLabel, pk: edit.primaryKey.join(', ') })}>
        {t('grid.editingTarget', { table: targetLabel, pk: edit.primaryKey.join(', ') })}
      </span>
      {#if editError}
        <span role="alert" class="min-w-0 max-w-full truncate text-accent" title={editError}>{editError}</span>
      {/if}
      {#if mode !== null}
        <button type="button" class="btn ml-auto" disabled={busy} onclick={cancelEdit}>
          {t('grid.cancelEdit')}
        </button>
        <button type="button" class="btn bg-accent text-bg" disabled={busy} onclick={saveEdit}>
          {busy ? t('grid.saving') : t('grid.saveRow')}
        </button>
      {:else}
        <button type="button" class="btn ml-auto" disabled={busy || !viewRows.length} onclick={() => void startEdit()}>
          {t('grid.editRow')}
        </button>
        <button type="button" class="btn" disabled={busy} onclick={startInsert}>
          {t('grid.insertRow')}
        </button>
        <button type="button" class="btn" disabled={busy || !viewRows.length || !activeKeys}
          onclick={openDelete}>
          {t('grid.deleteRow')}
        </button>
      {/if}
    </div>
  {:else if readOnlyReason}
    <p role="status" class="shrink-0 border-b border-line bg-panel px-3 py-1.5 text-xs text-muted">
      {readOnlyReason}
    </p>
  {/if}

  <div role="toolbar" aria-label={t('grid.tools')}
    class="flex shrink-0 flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-line bg-panel px-3 py-1.5">
    <input type="search" class="field min-h-8 min-w-32 flex-1" placeholder={t('grid.filterPlaceholder')}
      aria-label={t('grid.filterAria')} autocomplete="off" spellcheck="false"
      disabled={mode !== null} bind:value={filter} />
    <span role="status" class="shrink-0 whitespace-nowrap text-xs text-muted">
      {t('grid.filterCount', { shown: viewRows.length, total: rows.length })}
    </span>
    <div class="w-28 shrink-0">
      <Select label={t('grid.copyFormat')} value={copyFormat} options={copyOptions}
        onchange={(value) => (copyFormat = value)} />
    </div>
    <button type="button" class="btn shrink-0" disabled={mode !== null || !viewRows.length}
      title={t('grid.detailTitleHint')} onclick={() => openDetail()}>
      {t('grid.detail')}
    </button>
    <button type="button" class="btn shrink-0" disabled={mode !== null || !viewRows.length}
      title={t('grid.copyCellTitle')} onclick={() => void copyCell()}>
      {t('grid.copyCell')}
    </button>
    <button type="button" class="btn shrink-0" disabled={mode !== null || !viewRows.length}
      title={t('grid.copyRowTitle')} onclick={() => void copyActiveRow()}>
      {t('grid.copyRow')}
    </button>
    <button type="button" class="btn shrink-0" disabled={mode !== null || !viewRows.length}
      title={t('grid.copyTableTitle')} onclick={() => void copyTable()}>
      {t('grid.copyTable')}
    </button>
  </div>

  <div bind:this={scroller} class="min-h-0 flex-1 overflow-auto" bind:clientHeight={height} onscroll={onscroll}>
    <table role="grid" aria-label={t('grid.aria')}
      aria-rowcount={viewRows.length + 1 + (mode === 'insert' ? 1 : 0)} aria-colcount={columns.length}
      class="table-fixed border-separate border-spacing-0 text-left select-text" style="width: {tableWidth}px"
      onkeydown={onkeydown} onfocusin={onfocusin}>
      <colgroup>{#each widths as width, i (i)}<col style="width: {width}px" />{/each}</colgroup>
      <thead class="sticky top-0 z-10 bg-panel">
        <tr aria-rowindex={1}>
          {#each columns as column, i (i)}
            <th role="columnheader" aria-colindex={i + 1} scope="col"
              data-type={column.typeName}
              aria-sort={sort?.column === i ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
              class="relative h-8 border-r border-b border-line p-0 {column.kind === 'number' ? 'text-right' : ''}"
              title={`${column.name} · ${column.typeName}`}>
              <button type="button" disabled={mode !== null}
                class="flex h-8 w-full min-w-0 items-center gap-1 px-2 py-1 text-left {column.kind === 'number' ? 'justify-end' : ''}"
                aria-label={`${t('grid.sortBy', { column: column.name })}${column.typeName ? ` ${column.typeName}` : ''}`}
                title={t('grid.sortHint', { column: column.name })}
                onclick={() => requestSort(i)}>
                <span class="min-w-0 truncate">{column.name}</span>
                <span class="text-[10px] font-normal text-muted">{column.typeName}</span>
                {#if sort?.column === i}
                  <span class="ml-auto shrink-0 text-[10px]" aria-hidden="true">{sort.direction === 'asc' ? '▲' : '▼'}</span>
                {/if}
              </button>
              <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
              <div role="separator" aria-orientation="vertical"
                aria-label={t('grid.resizeColumn', { column: column.name })}
                aria-valuemin={48} aria-valuemax={800} aria-valuenow={Math.round(widths[i])}
                tabindex={mode === null ? 0 : -1}
                class="absolute -right-3 top-0 z-20 h-full w-6 cursor-col-resize touch-none"
                title={t('grid.resizeColumnHint')}
                onpointerdown={(event) => beginResize(event, i)}
                onpointermove={moveResize}
                onpointerup={endResize}
                onpointercancel={endResize}
                ondblclick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  resetWidth(i);
                }}
                onkeydown={(event) => resizeKey(event, i)}></div>
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#if first > 0}
          <tr aria-hidden="true" style="height: {first * ROW}px"><td colspan={columns.length} class="border-0 p-0"></td></tr>
        {/if}
        {#each viewRows.slice(first, last) as entry, r (entry.index)}
          <tr aria-rowindex={first + r + 2} style="height: {ROW}px" class="hover:bg-panel">
            {#each entry.row as cell, i (i)}
              <td role="gridcell" aria-colindex={i + 1} data-row={first + r} data-col={i}
                data-kind={cell.kind}
                tabindex={mode === null && first + r === activeRow && i === activeCol ? 0 : -1}
                aria-expanded={cell.kind === 'json' && !(mode === 'edit' && editingRow === first + r) ? isExpanded(first + r, i) : undefined}
                aria-controls={cell.kind === 'json' && isExpanded(first + r, i) ? 'json-cell-panel' : undefined}
                onclick={(event) => onCellClick(event, first + r, i, cell)}
                ondblclick={(event) => void onCellDblClick(event, first + r, i)}
                class="grid-cell h-[26px] max-w-0 truncate border-r border-b border-line px-2 {cell.kind === 'number' ? 'text-right' : ''}"
                title={mode === 'edit' && editingRow === first + r ? undefined : cellTitle(cell).slice(0, 1000)}>
                {#if mode === 'edit' && editingRow === first + r}
                  {@render editorCell(first + r, i)}
                {:else}
                  {@render cellContent(cell, first + r, i)}
                {/if}
              </td>
            {/each}
          </tr>
        {:else}
          <tr>
            <td colspan={columns.length} class="border-b border-line px-3 py-2 text-xs text-muted">
              {t('grid.noMatches')}
            </td>
          </tr>
        {/each}
        {#if last < viewRows.length}
          <tr aria-hidden="true" style="height: {(viewRows.length - last) * ROW}px"><td colspan={columns.length} class="border-0 p-0"></td></tr>
        {/if}
        {#if mode === 'insert'}
          <tr aria-rowindex={viewRows.length + 2} style="height: {ROW}px" class="bg-panel">
            {#each columns as column, i (i)}
              <td role="gridcell" aria-colindex={i + 1} data-row={viewRows.length} data-col={i}
                data-insert="true" tabindex="-1"
                class="grid-cell h-[26px] max-w-0 border-r border-b border-line p-0">
                {@render editorCell(viewRows.length, i)}
              </td>
            {/each}
          </tr>
        {/if}
      </tbody>
    </table>
  </div>
  {#if expandedCell?.kind === 'json' && expandedColumn && expandedJson && mode === null}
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
          <pre class="whitespace-pre-wrap select-text">{expandedJson.raw}</pre>
        {/if}
      </div>
    </section>
  {/if}
</div>

{#if detail}
  <CellDetailDialog column={detail.column} cell={detail.cell} rowNumber={detail.rowNumber}
    onclose={() => (detail = null)} />
{/if}

{#if pendingDelete && edit}
  <ConfirmDeleteDialog title={t('grid.deleteTitle')}
    message={t('grid.deleteConfirm', { table: targetLabel, keys: deleteSummary })}
    confirmLabel={t('grid.deleteRow')}
    onconfirm={async () => {
      if (!deleteKeys || !ondelete) throw new Error(t('grid.keyMissing'));
      await ondelete(deleteKeys);
    }}
    onclose={() => {
      pendingDelete = false;
      deleteKeys = null;
    }} />
{/if}
