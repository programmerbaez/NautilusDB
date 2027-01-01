import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { i18n } from '$lib/stores/locale.svelte';
import type { Cell, ColumnMeta } from '$lib/types/database';
import DataGrid from './DataGrid.svelte';

const columns: ColumnMeta[] = [
  { name: 'id', typeName: 'bigint', kind: 'number' },
  { name: 'cliente', typeName: 'text', kind: 'text' }
];

function makeRows(count: number): Cell[][] {
  return Array.from({ length: count }, (_, index) => [
    { kind: 'number', value: String(index + 1) },
    { kind: 'text', value: index === 0 ? 'Ana' : `Cliente ${index + 1}` }
  ]);
}

const rows = makeRows(200);

function grid(): HTMLElement {
  return screen.getByRole('grid', { name: 'Resultados de la consulta' });
}

function scrollerOf(gridElement: HTMLElement): HTMLDivElement {
  return gridElement.parentElement as HTMLDivElement;
}

function mountedRowIds(gridElement: HTMLElement): string[] {
  return [...gridElement.querySelectorAll<HTMLElement>('td[data-col="0"]')].map(
    (cell) => cell.dataset.row ?? ''
  );
}

beforeEach(() => {
  localStorage.clear();
  i18n.set('es');
});

describe('DataGrid virtualizado', () => {
  it('monta solo las filas visibles y expone el total en ARIA', () => {
    render(DataGrid, { props: { columns, rows } });

    const gridElement = grid();
    expect(gridElement).toHaveAttribute('aria-rowcount', '201');
    expect(gridElement).toHaveAttribute('aria-colcount', '2');

    expect(mountedRowIds(gridElement)).toEqual(
      Array.from({ length: 20 }, (_, index) => String(index))
    );
    expect(gridElement.querySelectorAll('td[role="gridcell"]')).toHaveLength(40);

    const spacers = gridElement.querySelectorAll<HTMLTableRowElement>(
      'tbody tr[aria-hidden="true"]'
    );
    expect(spacers).toHaveLength(1);
    expect(spacers[0].style.height).toBe('4680px');

    expect(screen.getByRole('status')).toHaveTextContent('200 de 200 filas');
  });

  it('recalcula las filas montadas y los espaciadores al desplazarse', async () => {
    render(DataGrid, { props: { columns, rows } });

    const gridElement = grid();
    const scroller = scrollerOf(gridElement);
    scroller.scrollTop = 2600;
    await fireEvent.scroll(scroller);

    await waitFor(() =>
      expect(mountedRowIds(gridElement)).toEqual(
        Array.from({ length: 20 }, (_, index) => String(index + 90))
      )
    );
    const spacers = gridElement.querySelectorAll<HTMLTableRowElement>(
      'tbody tr[aria-hidden="true"]'
    );
    expect(spacers).toHaveLength(2);
    expect(spacers[0].style.height).toBe('2340px');
    expect(spacers[1].style.height).toBe('2340px');
    expect(
      gridElement.querySelector<HTMLElement>('td[data-row="101"][data-col="0"]')
    ).toHaveAttribute('tabindex', '0');

    scroller.scrollTop = 5200;
    await fireEvent.scroll(scroller);

    await waitFor(() =>
      expect(mountedRowIds(gridElement)).toEqual(
        Array.from({ length: 10 }, (_, index) => String(index + 190))
      )
    );
    const endSpacers = gridElement.querySelectorAll<HTMLTableRowElement>(
      'tbody tr[aria-hidden="true"]'
    );
    expect(endSpacers).toHaveLength(1);
    expect(endSpacers[0].style.height).toBe('4940px');
    expect(
      gridElement.querySelector<HTMLElement>('td[data-row="199"][data-col="0"]')
    ).toHaveAttribute('tabindex', '0');
  });

  it('navega entre celdas con el teclado y mueve la celda activa', async () => {
    const { container } = render(DataGrid, { props: { columns, rows } });
    const gridElement = grid();

    const first = container.querySelector<HTMLElement>('td[data-row="0"][data-col="0"]');
    expect(first).toHaveAttribute('tabindex', '0');
    first?.focus();

    const activeAt = (row: number, col: number) =>
      container.querySelector<HTMLElement>(`td[data-row="${row}"][data-col="${col}"]`);

    await fireEvent.keyDown(first as HTMLElement, { key: 'ArrowRight' });
    await waitFor(() => expect(activeAt(0, 1)).toHaveFocus());
    expect(activeAt(0, 1)).toHaveAttribute('tabindex', '0');
    expect(activeAt(0, 0)).toHaveAttribute('tabindex', '-1');

    await fireEvent.keyDown(activeAt(0, 1) as HTMLElement, { key: 'ArrowDown' });
    await waitFor(() => expect(activeAt(1, 1)).toHaveFocus());

    await fireEvent.keyDown(activeAt(1, 1) as HTMLElement, { key: 'Home' });
    await waitFor(() => expect(activeAt(1, 0)).toHaveFocus());

    await fireEvent.keyDown(activeAt(1, 0) as HTMLElement, { key: 'End' });
    await waitFor(() => expect(activeAt(1, 1)).toHaveFocus());

    await fireEvent.keyDown(activeAt(1, 1) as HTMLElement, { key: 'ArrowUp' });
    await waitFor(() => expect(activeAt(0, 1)).toHaveFocus());

    await fireEvent.keyDown(activeAt(0, 1) as HTMLElement, { key: 'ArrowLeft' });
    await waitFor(() => expect(activeAt(0, 0)).toHaveFocus());

    await fireEvent.keyDown(activeAt(0, 0) as HTMLElement, { key: 'ArrowUp' });
    await fireEvent.keyDown(activeAt(0, 0) as HTMLElement, { key: 'ArrowLeft' });
    await waitFor(() => expect(activeAt(0, 0)).toHaveFocus());
    expect(gridElement).toBeInTheDocument();
  });

  it('filtra las filas mostradas y actualiza el contador y ARIA', async () => {
    const { container } = render(DataGrid, { props: { columns, rows } });
    const gridElement = grid();
    const search = screen.getByRole('searchbox', {
      name: 'Filtrar filas de la página actual'
    });

    await fireEvent.input(search, { target: { value: 'ana' } });

    expect(gridElement).toHaveAttribute('aria-rowcount', '2');
    expect(screen.getByRole('status')).toHaveTextContent('1 de 200 filas');
    expect(mountedRowIds(gridElement)).toEqual(['0']);
    expect(container.querySelectorAll('td[role="gridcell"]')).toHaveLength(2);

    await fireEvent.input(search, { target: { value: 'no existe' } });

    expect(gridElement).toHaveAttribute('aria-rowcount', '1');
    expect(screen.getByRole('status')).toHaveTextContent('0 de 200 filas');
    expect(container.querySelectorAll('td[role="gridcell"]')).toHaveLength(0);
    expect(screen.getByText('No hay filas que coincidan con el filtro.')).toBeInTheDocument();

    await fireEvent.input(search, { target: { value: '' } });
    expect(gridElement).toHaveAttribute('aria-rowcount', '201');
    expect(mountedRowIds(gridElement)).toHaveLength(20);
  });

  it('notifica el orden al pulsar la cabecera y refleja el estado de orden', async () => {
    const onsort = vi.fn();
    render(DataGrid, { props: { columns, rows, onsort } });

    const idHeader = screen.getByRole('button', { name: 'Ordenar por id bigint' });
    const clientHeader = screen.getByRole('button', { name: 'Ordenar por cliente text' });
    await fireEvent.click(idHeader);
    await fireEvent.click(clientHeader);

    expect(onsort).toHaveBeenNthCalledWith(1, 0);
    expect(onsort).toHaveBeenNthCalledWith(2, 1);
    expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('aria-sort', 'none');
  });

  it('muestra las filas ordenadas y marca la columna con aria-sort', () => {
    const { container } = render(DataGrid, {
      props: { columns, rows, sort: { column: 0, direction: 'desc' } }
    });

    const headers = screen.getAllByRole('columnheader');
    expect(headers[0]).toHaveAttribute('aria-sort', 'descending');
    expect(headers[1]).toHaveAttribute('aria-sort', 'none');
    const firstRowFirstCell = container.querySelector<HTMLElement>(
      'td[data-row="0"][data-col="0"]'
    );
    expect(firstRowFirstCell).toHaveTextContent('200');
    expect(screen.getByRole('status')).toHaveTextContent('200 de 200 filas');
  });
});
