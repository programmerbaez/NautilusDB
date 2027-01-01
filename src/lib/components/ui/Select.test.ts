import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import Select from './Select.svelte';

const options = [
  { value: 'a', label: 'Alfa' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma' }
];

describe('Select', () => {
  it('abre la lista al pulsar y enfoca la opción seleccionada', async () => {
    const onchange = vi.fn();
    render(Select, { props: { label: 'Idioma', value: 'b', options, onchange } });

    const trigger = screen.getByRole('button', { name: /Idioma:\s*Beta/ });
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls');
    const listbox = screen.getByRole('listbox', { name: 'Idioma' });
    expect(listbox).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Alfa' })).toHaveAttribute('aria-selected', 'false');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Beta' })).toHaveFocus());
  });

  it('selecciona una opción con el clic, notifica el cambio y devuelve el foco', async () => {
    const onchange = vi.fn();
    render(Select, { props: { label: 'Idioma', value: 'b', options, onchange } });

    const trigger = screen.getByRole('button', { name: /Idioma:\s*Beta/ });
    await fireEvent.click(trigger);
    await fireEvent.click(screen.getByRole('option', { name: 'Gamma' }));

    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith('c');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('navega con el teclado, cierra con Escape y confirma con Enter', async () => {
    const onchange = vi.fn();
    render(Select, { props: { label: 'Idioma', value: 'b', options, onchange } });

    const trigger = screen.getByRole('button', { name: /Idioma:\s*Beta/ });
    await fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Beta' })).toHaveFocus());

    const listbox = screen.getByRole('listbox', { name: 'Idioma' });
    await fireEvent.keyDown(listbox, { key: 'End' });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Gamma' })).toHaveFocus());

    await fireEvent.keyDown(listbox, { key: 'Home' });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Alfa' })).toHaveFocus());

    await fireEvent.keyDown(listbox, { key: 'ArrowUp' });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Gamma' })).toHaveFocus());

    await fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Alfa' })).toHaveFocus());

    await fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Beta' })).toHaveFocus());

    await fireEvent.keyDown(listbox, { key: 'Enter' });
    expect(onchange).toHaveBeenCalledTimes(1);
    expect(onchange).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());

    await fireEvent.keyDown(trigger, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Beta' })).toHaveFocus());
    await fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onchange).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('se cierra al pulsar fuera del componente', async () => {
    const onchange = vi.fn();
    render(Select, { props: { label: 'Idioma', value: 'b', options, onchange } });

    const trigger = screen.getByRole('button', { name: /Idioma:\s*Beta/ });
    await fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(onchange).not.toHaveBeenCalled();
  });
});
