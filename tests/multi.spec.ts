import { expect, test } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace, runQuery } from './helpers';

test('varias sentencias muestran subpestañas de resultados con teclado y sin paginación', async ({
  page
}) => {
  await openApp(page);
  await openWorkspace(page);
  await runQuery(page, 'SELECT * FROM orders; SELECT * FROM customers;');

  const tablist = page.getByRole('tablist', { name: 'Resultados del script' });
  await expect(tablist).toBeVisible();
  const tabs = tablist.getByRole('tab');
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(0)).toHaveAccessibleName('Resultado 1');
  await expect(tabs.nth(1)).toHaveAccessibleName('Resultado 2');
  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'false');

  const panel = page.getByRole('tabpanel', { name: 'Resultado 1' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('grid')).toHaveAttribute('aria-colcount', '5');
  await expect(page.getByText('Página 1')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Siguiente' })).toBeDisabled();

  const calls = await page.evaluate(
    () => (globalThis as any).__queryCalls as { query: string }[]
  );
  expect(calls.at(-1)?.query).toBe('SELECT * FROM orders; SELECT * FROM customers;');
  expect(calls.filter((call) => call.query === 'SELECT * FROM orders')).toHaveLength(0);

  await tabs.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Resultado 2' })).toBeVisible();
  const customersPanel = page.getByRole('tabpanel', { name: 'Resultado 2' });
  await expect(customersPanel.getByRole('grid')).toHaveAttribute('aria-colcount', '4');
  await expect(customersPanel.getByText('ana@example.com')).toBeVisible();
  await expectAccessible(page, 'Resultados de un script con varias sentencias');

  await page.keyboard.press('Home');
  await expect(tabs.nth(0)).toBeFocused();
  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');

  await tabs.nth(0).click();
  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('grid')).toHaveAttribute('aria-colcount', '5');
});

test('script con SELECT punto y coma, INSERT y SELECT muestra un resultado por sentencia', async ({
  page
}) => {
  await openApp(page);
  await openWorkspace(page);
  await runQuery(
    page,
    "SELECT ';' AS sep; INSERT INTO orders (id, cliente) VALUES (99, 'Nueva'); SELECT * FROM customers;"
  );

  const tablist = page.getByRole('tablist', { name: 'Resultados del script' });
  const tabs = tablist.getByRole('tab');
  await expect(tabs).toHaveCount(3);

  const first = page.getByRole('tabpanel', { name: 'Resultado 1' });
  await expect(first.getByRole('grid')).toHaveAttribute('aria-colcount', '1');
  await expect(first.getByText(';', { exact: true }).first()).toBeVisible();

  await tabs.nth(1).click();
  const second = page.getByRole('tabpanel', { name: 'Resultado 2' });
  await expect(second.getByText('Filas afectadas: 3.')).toBeVisible();

  await tabs.nth(2).click();
  const third = page.getByRole('tabpanel', { name: 'Resultado 3' });
  await expect(third.getByRole('grid')).toHaveAttribute('aria-colcount', '4');
  await expect(third.getByText('ana@example.com')).toBeVisible();
});
