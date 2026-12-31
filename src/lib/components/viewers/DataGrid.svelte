<script lang="ts">
  import { tick } from 'svelte';
  import JsonTree from './JsonTree.svelte';
  import ConfirmDeleteDialog from '$lib/components/ui/ConfirmDeleteDialog.svelte';
  import { errorMessage, t } from '$lib/i18n';
  import { toasts } from '$lib/stores/toast.svelte';
  import { cellCopyText, cellPreview, cellTitle } from '$lib/results/cells';
  import { writeClipboard } from '$lib/utils/clipboard';
  import { parseJsonLossless } from '$lib/results/json';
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
    onupdate,
    oninsert,
    ondelete
  }: {
    columns: ColumnMeta[];
    rows: Cell[][];
    edit?: TableEdit | null;
    editable?: boolean;
    readOnlyReason?: string;
    onupdate?: (keys: EditValue[], changes: EditValue[]) => Promise<number>;
    oninsert?: (values: EditValue[]) => Promise<number>;
    ondelete?: (keys: EditValue[]) => Promise<number>;
  } = $props();

  const ROW = 26;
  const HEADER = 26;
  let top = $state(0);
  let height = $state(0);
  let activeRow = $state(0);
  let activeCol = $state(0);
  let expanded = $state<{ row: number; col: number } | null>(null);
  let scroller: HTMLDivElement;
  let mode = $state<'edit' | 'insert' | null>(null);
  let editingRow = $state(-1);
  let draft = $state.raw<DraftCell[]>([]);
  let busy = $state(false);
  let editError = $state('');
  let pendingDelete = $state(false);
  let deleteKeys = $state.raw<EditValue[] | null>(null);
  let deleteSummary = $state('');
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
  const tableColumns = $derived(
    edit ? (tableColumnsForResult(edit, columns).filter(Boolean) as TableColumn[]) : []
  );
  const targetLabel = $derived(
    edit ? `${edit.schema ? `${edit.schema}.` : ''}${edit.table}` : ''
  );
  const activeKeys = $derived(
    editable && edit && rows.length
      ? keysForRow(edit, columns, rows[Math.min(activeRow, rows.length - 1)] ?? [])
      : null
  );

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
    if (mode !== null) return;
    if (cell.kind !== 'json') return;
    if (window.getSelection()?.toString()) return;
    event.stopPropagation();
    toggleJson(row, col);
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
    if (!editable || !edit || busy || !rows.length) return;
    const [target] = clampCell(row, activeCol);
    mode = 'edit';
    editingRow = target;
    draft = rowDrafts(rows[target] ?? []);
    editError = '';
    expanded = null;
    activeRow = target;
    await focusFirstEditor();
  }

  async function startInsert() {
    if (!editable || !edit || busy) return;
    mode = 'insert';
    editingRow = rows.length;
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
    if (rows.length) {
      const [row, col] = clampCell(activeRow, activeCol);
      scroller?.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)?.focus();
    }
  }

  async function saveEdit() {
    if (busy || !edit) return;
    editError = '';
    if (mode === 'edit') {
      if (!onupdate || editingRow < 0 || !rows[editingRow]) return;
      const changes = changedValues(edit, columns, rows[editingRow], draft);
      if (!changes.ok) {
        editError = changes.message;
        return;
      }
      if (!changes.values.length) {
        await cancelEdit();
        return;
      }
      const keys = keysForRow(edit, columns, rows[editingRow]);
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
    if (!edit || !editable || busy || mode !== null || !rows.length) return;
    const row = rows[Math.min(activeRow, rows.length - 1)] ?? [];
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

  async function onCellDblClick(event: MouseEvent, row: number) {
    if (!editable || mode !== null) return;
    event.preventDefault();
    event.stopPropagation();
    await startEdit(row);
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
    if (event.key === 'F2' && editable && mode === null) {
      event.preventDefault();
      event.stopPropagation();
      void startEdit(row);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (rows[row]?.[col]?.kind === 'json') {
        event.preventDefault();
        event.stopPropagation();
        toggleJson(row, col);
      } else if (event.key === 'Enter' && editable && mode === null) {
        event.preventDefault();
        event.stopPropagation();
        void startEdit(row);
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
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;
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
    <span class="font-mono text-[var(--code-value)]">{cell.value ? 'true' : 'false'}</span>
  {:else if cell.kind === 'number'}
    <span class="font-mono tabular-nums text-[var(--code-value)]">{cell.value}</span>
  {:else if cell.kind === 'date'}
    <span class="font-mono text-[var(--code-value)]">{cellPreview(cell, 300)}</span>
  {:else if cell.kind === 'json'}
    <span class="flex items-center gap-1 font-mono text-[var(--code-value)]">
      <span aria-hidden="true">{isExpanded(row, col) ? '▾' : '▸'}</span>
      <span class="min-w-0 truncate">{cellPreview(cell, 300)}</span>
    </span>
  {:else if cell.kind === 'binary'}
    <span class="font-mono">{cellPreview(cell, 48)}</span>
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
        <button type="button" class="btn ml-auto" disabled={busy || !rows.length} onclick={() => void startEdit()}>
          {t('grid.editRow')}
        </button>
        <button type="button" class="btn" disabled={busy} onclick={startInsert}>
          {t('grid.insertRow')}
        </button>
        <button type="button" class="btn" disabled={busy || !rows.length || !activeKeys}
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
  <div bind:this={scroller} class="min-h-0 flex-1 overflow-auto" bind:clientHeight={height} onscroll={onscroll}>
    <table role="grid" aria-label={t('grid.aria')}
      aria-rowcount={rows.length + 1 + (mode === 'insert' ? 1 : 0)} aria-colcount={columns.length}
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
                tabindex={mode === null && first + r === activeRow && i === activeCol ? 0 : -1}
                aria-expanded={cell.kind === 'json' && !(mode === 'edit' && editingRow === first + r) ? isExpanded(first + r, i) : undefined}
                aria-controls={cell.kind === 'json' && isExpanded(first + r, i) ? 'json-cell-panel' : undefined}
                onclick={(event) => onCellClick(event, first + r, i, cell)}
                ondblclick={(event) => void onCellDblClick(event, first + r)}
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
        {/each}
        {#if last < rows.length}
          <tr aria-hidden="true" style="height: {(rows.length - last) * ROW}px"><td colspan={columns.length} class="border-0 p-0"></td></tr>
        {/if}
        {#if mode === 'insert'}
          <tr aria-rowindex={rows.length + 2} style="height: {ROW}px" class="bg-panel">
            {#each columns as column, i (i)}
              <td role="gridcell" aria-colindex={i + 1} data-row={rows.length} data-col={i}
                data-insert="true" tabindex="-1"
                class="grid-cell h-[26px] max-w-0 border-r border-b border-line p-0">
                {@render editorCell(rows.length, i)}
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
          <pre class="whitespace-pre-wrap break-all select-text">{expandedJson.raw}</pre>
        {/if}
      </div>
    </section>
  {/if}
</div>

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
