import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import { JsonNumber } from '$lib/results/json';
import JsonTree from './JsonTree.svelte';

describe('JsonTree', () => {
  it('muestra objetos colapsados sin renderizar sus hijos', () => {
    const { container } = render(JsonTree, {
      props: { name: 'persona', value: { nombre: 'Ana', edad: 30 } }
    });

    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(container.querySelectorAll('summary')).toHaveLength(1);
    expect(container.querySelector('summary')?.textContent).toContain('persona');
    expect(container.querySelector('summary')?.textContent).toContain('{…}');
    expect(container.textContent).not.toContain('nombre:');
    expect(container.textContent).not.toContain('edad:');
  });

  it('renderiza objetos abiertos con primitivos formateados', () => {
    const { container } = render(JsonTree, {
      props: {
        name: 'fila',
        open: true,
        value: { n: null, ok: true, total: 42, nombre: 'Ana' }
      }
    });

    const text = container.textContent ?? '';
    expect(container.querySelector('summary')?.textContent).toContain('fila');
    expect(text).toContain('n: null');
    expect(text).toContain('ok: true');
    expect(text).toContain('total: 42');
    expect(text).toContain('nombre: "Ana"');
  });

  it('renderiza arreglos abiertos con sus índices', () => {
    const { container } = render(JsonTree, {
      props: { name: 'lista', open: true, value: [1, 'dos'] }
    });

    const summary = container.querySelector('summary');
    expect(summary?.textContent).toContain('lista');
    expect(summary?.textContent).toContain('[…]');
    expect(container.textContent).toContain('0: 1');
    expect(container.textContent).toContain('1: "dos"');
  });

  it('conserva el texto exacto de números grandes sin redondear', () => {
    const raw = '123456789012345678901234567890.00000000000000000001';
    const { container } = render(JsonTree, {
      props: { name: 'importe', open: true, value: { monto: new JsonNumber(raw) } }
    });

    expect(container.textContent).toContain(`monto: ${raw}`);
    expect(container.textContent).not.toContain('1.2345678901234568e+29');
  });

  it('formatea fechas extendidas y binarios base64', () => {
    const { container } = render(JsonTree, {
      props: {
        name: 'doc',
        open: true,
        value: {
          creado: { $date: '2026-01-02T03:04:05.000Z' },
          epoca: { $date: { $numberLong: '1700000000000' } },
          bin: { $binary: { base64: 'AQID' } }
        }
      }
    });

    const text = container.textContent ?? '';
    expect(text).toContain('creado: 2026-01-02 03:04:05.000Z');
    expect(text).toContain('epoca: 2023-11-14 22:13:20.000Z');
    expect(text).toContain('bin: 0x010203');
    expect(text).toContain('(base64: AQID)');

    const created = container.querySelector('[title="2026-01-02T03:04:05.000Z"]');
    expect(created?.textContent).toBe('2026-01-02 03:04:05.000Z');
    const binary = container.querySelector('[title="base64: AQID"]');
    expect(binary?.textContent).toBe('0x010203');
  });

  it('deja los objetos anidados colapsados por defecto', () => {
    const { container } = render(JsonTree, {
      props: {
        name: 'doc',
        open: true,
        value: { interno: { clave: 'valor' }, vacio: null }
      }
    });

    expect(container.querySelectorAll('summary')).toHaveLength(2);
    const nestedSummary = [...container.querySelectorAll('summary')].find((node) =>
      node.textContent?.includes('interno')
    );
    expect(nestedSummary?.textContent).toContain('{…}');
    expect(container.textContent).not.toContain('clave:');
    expect(container.textContent).toContain('vacio: null');
  });
});
