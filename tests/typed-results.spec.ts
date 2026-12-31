import { expect, test } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace, runQuery } from './helpers';

async function modKey(page: import('@playwright/test').Page) {
  return await page.evaluate(() => (/Mac/i.test(navigator.platform) ? 'Meta' : 'Control'));
}

test('renderiza tipos, conserva precisión y copia celdas exactas', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await openWorkspace(page);
  await runQuery(page, 'SELECT * FROM typed_sample');

  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(grid.getByRole('columnheader')).toHaveCount(8);
  await expect(grid.locator('th[data-type="bytea"]')).toContainText('payload');

  const cell = (row: number, col: number) => grid.locator(`td[data-row="${row}"][data-col="${col}"]`);
  await expect(cell(0, 2)).toHaveAttribute('data-kind', 'null');
  await expect(cell(0, 2)).toHaveText('NULL');
  await expect(cell(0, 3)).toHaveAttribute('data-kind', 'bool');
  await expect(cell(0, 3)).toHaveText('true');
  await expect(cell(1, 3)).toHaveText('false');
  await expect(cell(0, 4)).toHaveAttribute('data-kind', 'date');
  await expect(cell(0, 4)).toHaveText('2026-12-30 12:34:56+00:00');
  await expect(cell(0, 4)).toHaveAttribute('title', '2026-12-30T12:34:56+00:00');
  await expect(cell(0, 7)).toHaveAttribute('data-kind', 'number');
  await expect(cell(0, 7)).toHaveText('90071992547409931234567890.123456789');
  await expect(cell(1, 7)).toHaveText('9223372036854775807');

  const binary = cell(0, 6);
  await expect(binary).toHaveAttribute('data-kind', 'binary');
  await expect(binary).toHaveText('0xff00fe');
  await expect(binary).toHaveAttribute('title', /base64: \/wD\+/);
  await expect(binary).toHaveAttribute('title', /hex: ff00fe/);

  const mod = await modKey(page);
  await binary.focus();
  await page.keyboard.press(`${mod}+c`);
  await expect(page.getByRole('status').filter({ hasText: 'Celda copiada al portapapeles.' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ff00fe');

  await cell(0, 7).focus();
  await page.keyboard.press(`${mod}+c`);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    '90071992547409931234567890.123456789'
  );

  await cell(0, 5).focus();
  await page.keyboard.press('Enter');
  const panel = page.locator('#json-cell-panel');
  await expect(panel).toBeVisible();
  await expect(cell(0, 5)).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toHaveAttribute('aria-label', 'Contenido JSON de meta');
  await expect(panel.getByText(/9007199254740993/)).toBeVisible();
  expect(await panel.textContent()).not.toContain('9007199254740992');
  await expect(panel.getByText(/activo: true/)).toBeVisible();

  await expect(panel.locator('details').first()).toHaveAttribute('open', '');
  await expect(panel.getByText(/0xff00fe/)).toBeVisible();
  await expect(panel.getByText(/base64: \/wD\+/)).toBeVisible();

  const nested = panel.locator('details details');
  await expect(nested.locator('summary')).toHaveText(/extra/);
  await nested.locator('summary').click();
  await expect(nested.getByText(/a: 1/)).toBeVisible();
  await expect(nested.getByText(/b \[…\]/)).toBeVisible();

  await expectAccessible(page, 'resultados tipados con JSON desplegado');

  await panel.getByRole('button', { name: 'Cerrar JSON' }).click();
  await expect(panel).toHaveCount(0);
  await expect(cell(0, 5)).toHaveAttribute('aria-expanded', 'false');
});

test('exporta columnas y celdas tipadas con valores exactos', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  await runQuery(page, 'SELECT * FROM typed_sample');

  await page.getByRole('button', { name: 'Exportar JSON' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Resultados exportados en /tmp/nautilus-resultados.json' })).toBeVisible();

  const files = await page.evaluate(
    () => ((globalThis as any).__exportedFiles ?? []) as { path: string; contents: string }[]
  );
  expect(files).toHaveLength(1);
  expect(files[0].path).toBe('/tmp/nautilus-resultados.json');
  const exported = JSON.parse(files[0].contents);
  expect(exported.format).toBe('nautilusdb-result');
  expect(exported.version).toBe(1);
  expect(exported.type).toBe('table');
  expect(exported.columns).toHaveLength(8);
  expect(exported.columns[6]).toEqual({ name: 'payload', typeName: 'bytea', kind: 'binary' });
  expect(exported.rows).toHaveLength(2);
  expect(exported.rows[0][2]).toEqual({ kind: 'null' });
  expect(exported.rows[0][3]).toEqual({ kind: 'bool', value: true });
  expect(exported.rows[0][4]).toEqual({ kind: 'date', value: '2026-12-30T12:34:56+00:00' });
  expect(exported.rows[0][5]).toEqual({
    kind: 'json',
    value:
      '{"n":9007199254740993,"activo":true,"extra":{"a":1,"b":[2,3]},"bin":{"$binary":{"base64":"/wD+","length":3}}}'
  });
  expect(exported.rows[0][6]).toEqual({ kind: 'binary', base64: '/wD+', length: 3 });
  expect(exported.rows[0][7]).toEqual({
    kind: 'number',
    value: '90071992547409931234567890.123456789'
  });
  expect(exported.rows[1][7]).toEqual({ kind: 'number', value: '9223372036854775807' });
  expect(files[0].contents).toContain('90071992547409931234567890.123456789');
  expect(files[0].contents).toContain('"base64": "/wD+"');
});

test('exporta documentos JSON sin alterar su estructura', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  await runQuery(page, 'GET session:42');

  await page.getByRole('button', { name: 'Exportar JSON' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Resultados exportados en /tmp/nautilus-resultados.json' })).toBeVisible();

  const files = await page.evaluate(
    () => ((globalThis as any).__exportedFiles ?? []) as { path: string; contents: string }[]
  );
  const exported = JSON.parse(files[0].contents);
  expect(exported.format).toBe('nautilusdb-result');
  expect(exported.type).toBe('documents');
  expect(exported.hasMore).toBe(false);
  expect(exported.documents[0]).toEqual({
    key: 'session:42',
    value: 'abc',
    nested: { activo: true, intentos: 2, etiquetas: ['web', 'movil'] }
  });
});

test('resultados tipados accesibles en tema oscuro', async ({ page }) => {
  await openApp(page, { theme: 'dark' });
  await openWorkspace(page);
  await runQuery(page, 'SELECT * FROM typed_sample');
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await grid.locator('td[data-row="0"][data-col="5"]').click();
  await expect(page.locator('#json-cell-panel')).toBeVisible();
  await expectAccessible(page, 'resultados tipados en tema oscuro');
});
