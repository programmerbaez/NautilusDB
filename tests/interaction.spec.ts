import { expect, test } from '@playwright/test';
import { openApp, openWorkspace, runQuery } from './helpers';

async function modKey(page: import('@playwright/test').Page) {
  return (await page.evaluate(() => (/Mac/i.test(navigator.platform) ? 'Meta' : 'Control')));
}

test('enlace de salto, etiqueta del editor y atajo para ejecutar', async ({ page }) => {
  await openApp(page, {});

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Saltar al contenido principal' });
  await expect(skip).toBeFocused();
  await expect.poll(async () => (await skip.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0);

  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();

  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  const editor = page.locator('.cm-content');
  await expect(editor).toHaveAttribute('aria-label', 'Editor de consultas de Tienda');
  await expect(page.getByRole('textbox', { name: 'Editor de consultas de Tienda' })).toBeVisible();

  await editor.click();
  await page.keyboard.insertText('select 1');
  await page.keyboard.press(`${await modKey(page)}+Enter`);
  await expect(page.getByRole('grid', { name: 'Resultados de la consulta' })).toBeVisible();
});

test('árbol del explorador con flechas, Inicio/Fin y confirmación de borrado', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();

  const tree = page.getByRole('tree', { name: 'Objetos de Tienda' });
  await expect(tree).toBeVisible();
  const items = tree.getByRole('treeitem');
  await expect(items).toHaveCount(7);
  await expect(items.nth(0)).toContainText('public');
  await expect(items.nth(1)).toContainText('Tablas');
  await expect(items.nth(2)).toContainText('orders');
  await expect(items.nth(6)).toContainText('analytics');

  await items.nth(2).focus();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(3)).toBeFocused();
  await page.keyboard.press('End');
  await expect(items.nth(6)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(items.nth(0)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(items.nth(0)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await items.nth(2).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('grid')).toBeVisible();

  const trash = page.getByRole('button', { name: 'Eliminar Caché' });
  await trash.focus();
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('button', { name: 'Confirmar eliminación de Caché' });
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(trash).toBeFocused();
});

test('eliminar conexión anuncia toast, restaura foco al filtro y se puede cerrar', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Eliminar Caché' }).click();
  await page.getByRole('button', { name: 'Confirmar eliminación de Caché' }).click();

  const toast = page.getByRole('status').filter({ hasText: 'Conexión eliminada.' });
  await expect(toast).toBeVisible();
  await expect(page.getByLabel('Filtrar objetos')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Conectar a Caché' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Cerrar notificación' }).click();
  await expect(toast).toHaveCount(0);
});

test('pestañas con flechas, Inicio/Fin, Supr y foco predecible', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await page.getByRole('button', { name: 'Nueva pestaña' }).click();

  const nav = page.getByRole('navigation', { name: 'Pestañas' });
  const tabs = nav.locator('button[id^="tab-"]');
  await expect(tabs).toHaveCount(2);

  await tabs.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(0)).toBeFocused();
  await page.keyboard.press('End');
  await expect(tabs.nth(1)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(tabs.nth(0)).toBeFocused();

  await page.keyboard.press('Delete');
  await expect(tabs).toHaveCount(1);
  await expect(tabs.nth(0)).toBeFocused();
  await expect(tabs.nth(0)).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#workspace-panel')).toHaveAttribute('aria-labelledby', await tabs.nth(0).getAttribute('id') ?? '');

  await page.keyboard.press('Delete');
  await expect(tabs).toHaveCount(0);
  await expect(page.locator('#main-content')).toBeFocused();
});

test('diálogo modal: foco inicial, trampa, Escape y Select con teclado', async ({ page }) => {
  await openApp(page, {});
  const settingsButton = page.getByRole('button', { name: 'Ajustes' });
  await settingsButton.focus();
  expect(await settingsButton.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(dialog).toBeVisible();
  const heading = dialog.getByRole('heading', { name: 'Ajustes' });
  await expect(heading).toBeFocused();

  await page.keyboard.press('Tab');
  const theme = dialog.getByRole('button', { name: /^Tema:/ });
  await expect(theme).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const close = dialog.getByRole('button', { name: 'Cerrar' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(theme).toBeFocused();

  await page.keyboard.press('Enter');
  const listbox = page.getByRole('listbox', { name: 'Tema' });
  await expect(listbox).toBeVisible();
  await expect(page.getByRole('option', { name: 'Sistema', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: 'Claro', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('option', { name: 'Oscuro', exact: true })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.getByRole('option', { name: 'Sistema', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(listbox).toHaveCount(0);
  await expect(theme).toBeFocused();
  await expect(theme).toHaveAccessibleName('Tema: Claro');
  await expect(page.locator('html')).not.toHaveClass(/dark/);

  await page.keyboard.press('Enter');
  await expect(listbox).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(theme).toHaveAccessibleName('Tema: Oscuro');
  await expect(page.locator('html')).toHaveClass(/dark/);

  await page.keyboard.press('Enter');
  await expect(listbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(listbox).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(theme).toBeFocused();

  await page.keyboard.press('Tab');
  const language = dialog.getByRole('button', { name: 'Idioma: Sistema' });
  await expect(language).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox', { name: 'Idioma' })).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Language: English' })).toBeFocused();
  await page.getByRole('button', { name: 'Language: English' }).press('Enter');
  await page.getByRole('option', { name: 'Español', exact: true }).press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Ajustes' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(settingsButton).toBeFocused();
});

test('guardar conexión muestra toast, restaura foco y actualiza la lista', async ({ page }) => {
  await openApp(page, {});
  const newButton = page.getByRole('button', { name: 'Nueva conexión' });
  await newButton.focus();
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Nombre').fill('Nueva BD');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conexión correcta.');
  await dialog.getByRole('button', { name: 'Guardar' }).click();

  await expect(dialog).toHaveCount(0);
  const toast = page.getByRole('status').filter({ hasText: 'Conexión guardada.' });
  await expect(toast).toBeVisible();
  await expect(newButton).toBeFocused();
  await expect(page.getByRole('button', { name: 'Conectar a Nueva BD' })).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar notificación' }).click();
  await expect(toast).toHaveCount(0);
});

test('error al probar conexión usa mensaje accionable localizado', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Nueva conexión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await dialog.getByLabel('Nombre').fill('Falla');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Error de red');
  await expect(dialog.getByRole('alert')).toContainText('Conexión rechazada');
  await expect(dialog.getByRole('alert')).toContainText('[network]');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('cuadrícula ARIA con flechas, paginación, Inicio/Fin y virtualización', async ({ page }) => {
  await openApp(page, {});
  await openWorkspace(page);

  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(grid).toHaveAttribute('aria-rowcount', '151');
  await expect(grid).toHaveAttribute('aria-colcount', '5');
  await expect(grid.getByRole('columnheader')).toHaveCount(5);
  // Solo se montan las filas visibles, no las 150.
  const mounted = await grid.getByRole('gridcell').count();
  expect(mounted).toBeLessThan(150 * 5);

  const active = () => grid.locator('[role="gridcell"][tabindex="0"]');
  await expect(active()).toHaveAttribute('data-row', '0');
  await expect(active()).toHaveAttribute('data-col', '0');
  await active().focus();

  await page.keyboard.press('ArrowRight');
  await expect(active()).toBeFocused();
  await expect(active()).toHaveAttribute('data-col', '1');
  await page.keyboard.press('ArrowDown');
  await expect(active()).toHaveAttribute('data-row', '1');
  await expect(active()).toHaveAttribute('data-col', '1');
  await page.keyboard.press('End');
  await expect(active()).toHaveAttribute('data-row', '1');
  await expect(active()).toHaveAttribute('data-col', '4');
  await page.keyboard.press('Home');
  await expect(active()).toHaveAttribute('data-row', '1');
  await expect(active()).toHaveAttribute('data-col', '0');

  await page.keyboard.press('PageDown');
  const pageRow = Number(await active().getAttribute('data-row'));
  expect(pageRow).toBeGreaterThan(1);
  await expect(active()).toBeFocused();

  await page.keyboard.press('Control+End');
  await expect(active()).toHaveAttribute('data-row', '149');
  await expect(active()).toHaveAttribute('data-col', '4');
  await expect(active()).toBeFocused();
  const scroller = page.locator('div:has(> table[role="grid"])');
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const cellBox = await active().boundingBox();
  const scrollerBox = await scroller.boundingBox();
  expect(cellBox).not.toBeNull();
  expect(scrollerBox).not.toBeNull();
  expect(cellBox!.y + cellBox!.height).toBeLessThanOrEqual(scrollerBox!.y + scrollerBox!.height + 1);

  await page.keyboard.press('Control+Home');
  await expect(active()).toHaveAttribute('data-row', '0');
  await expect(active()).toHaveAttribute('data-col', '0');
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(0);

  await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect.poll(async () => Number(await active().getAttribute('data-row'))).toBeGreaterThan(100);
  await expect(active()).toHaveCount(1);
  await expect(active()).toBeFocused();
});

test('separador redimensionable con teclado', async ({ page }) => {
  await openApp(page, {});
  await openWorkspace(page);
  const separator = page.getByRole('separator', { name: 'Redimensionar editor y resultados' });
  await expect(separator).toHaveAttribute('aria-valuenow', '35');
  await separator.focus();
  await page.keyboard.press('ArrowDown');
  await expect(separator).toHaveAttribute('aria-valuenow', '37');
  await page.keyboard.press('ArrowUp');
  await expect(separator).toHaveAttribute('aria-valuenow', '35');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(separator).toHaveAttribute('aria-valuenow', '45');
  await page.keyboard.press('Home');
  await expect(separator).toHaveAttribute('aria-valuenow', '15');
  await expect(page.locator('#workspace-panel')).toHaveAttribute('style', /--split: 15%/);
  await page.keyboard.press('End');
  await expect(separator).toHaveAttribute('aria-valuenow', '75');
  await expect(page.locator('#workspace-panel')).toHaveAttribute('style', /--split: 75%/);
});

test('estados de carga, vacío, error e historial', async ({ page }) => {
  await openApp(page, { mock: { delays: { execute_query: 500 } } });
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();

  await runQuery(page, 'select 1');
  const results = page.getByRole('region', { name: 'Resultados' });
  await expect(results).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Ejecutando…' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ejecutar' })).toBeDisabled();
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(results).toHaveAttribute('aria-busy', 'false');

  await runQuery(page, 'insert into x values (1)');
  await expect(page.getByText('Sin filas. Filas afectadas: 3.')).toBeVisible();

  await runQuery(page, 'select fail');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Autenticación fallida');
  await expect(alert).toContainText('[auth]');

  await runQuery(page, 'select 1');
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  const history = page.getByRole('button', { name: 'Historial', exact: true });
  await expect(history).toHaveAttribute('aria-expanded', 'false');
  await history.click();
  await expect(history).toHaveAttribute('aria-expanded', 'true');
  const entry = page.getByRole('button', { name: 'select 1', exact: true }).first();
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page.locator('#history-panel')).toHaveCount(0);
  await expect(page.locator('.cm-content')).toBeFocused();

  await history.click();
  await page.getByRole('button', { name: 'Borrar historial' }).click();
  await expect(page.getByText('Aún no hay consultas en esta conexión.')).toBeVisible();
});

test('confirmación de importación enfoca la acción y Escape devuelve foco', async ({ page }) => {
  await openApp(page, { mock: { openPath: '/tmp/datos.sql' } });
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await expect(page.getByRole('tree', { name: 'Objetos de Tienda' })).toBeVisible();

  const importButton = page.getByRole('button', { name: 'Importar archivo' });
  await importButton.click();
  const group = page.getByRole('group', { name: 'Confirmar importación' });
  await expect(group).toBeVisible();
  const runButton = group.getByRole('button', { name: 'Ejecutar' });
  await expect(runButton).toBeFocused();

  await group.getByRole('button', { name: 'Cancelar' }).click();
  await expect(group).toHaveCount(0);
  await expect(importButton).toBeFocused();
});
