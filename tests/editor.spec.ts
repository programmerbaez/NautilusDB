import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace } from './helpers';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

function editorContent(page: Page) {
  return page.locator('.cm-content');
}

function editorStatus(page: Page) {
  return page.locator('.cm-editor').locator('xpath=../..').getByRole('status');
}

async function editorText(page: Page): Promise<string> {
  return (await page.locator('.cm-line').allTextContents()).join('\n');
}

async function replaceText(page: Page, text: string) {
  const content = editorContent(page);
  await content.click();
  await page.keyboard.press(`${mod}+A`);
  await page.keyboard.insertText(text);
  await page.keyboard.press('Escape');
}

async function queryCalls(page: Page): Promise<{ query: string }[]> {
  return await page.evaluate(() => ((globalThis as any).__queryCalls ?? []) as { query: string }[]);
}

test('autocompleta tablas, esquemas y columnas reales de la conexión activa', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);

  await replaceText(page, 'SELECT * FROM ord');
  await page.keyboard.press('Control+Space');
  const popup = page.locator('.cm-tooltip-autocomplete');
  await expect(popup).toBeVisible();
  await expect(popup.locator('.cm-completionLabel').filter({ hasText: /^orders$/ })).toBeVisible();
  await page.keyboard.press('Escape');

  await replaceText(page, 'SELECT * FROM public.');
  await page.keyboard.press('Control+Space');
  await expect(popup).toBeVisible();
  await expect(popup.locator('.cm-completionLabel').filter({ hasText: /^customers$/ })).toBeVisible();
  await expect(popup.locator('.cm-completionLabel').filter({ hasText: /^orders$/ })).toBeVisible();
  await page.keyboard.press('Escape');

  await replaceText(page, 'SELECT * FROM customers WHERE em');
  await page.keyboard.press('Control+Space');
  await expect(popup).toBeVisible();
  await expect(popup.locator('.cm-completionLabel').filter({ hasText: /^email$/ })).toBeVisible();
  await expect(popup.locator('.cm-completionLabel').filter({ hasText: /^cliente$/ })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect.poll(() => editorText(page)).toBe('SELECT * FROM customers WHERE email');

  await replaceText(page, 'SELECT o.cl FROM public.orders o');
  await editorContent(page).press('Home');
  for (let i = 0; i < 11; i += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Control+Space');
  await expect(popup).toBeVisible();
  await expect(popup.locator('.cm-completionLabel').filter({ hasText: /^cliente$/ })).toBeVisible();
  await expect(popup.locator('.cm-completionLabel').filter({ hasText: /^nombre$/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('Mod-Enter ejecuta la sentencia bajo el cursor y el botón respeta la selección', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  const status = editorStatus(page);

  await replaceText(page, 'SELECT first; SELECT second;');
  await expect(status).toContainText('Sentencia 2 de 2');
  await expect(status).toContainText('SELECT second');
  await expect(page.locator('.cm-active-statement')).toHaveText(/SELECT second/);

  await editorContent(page).press('Home');
  await expect(status).toContainText('Sentencia 1 de 2');
  await expect(status).toContainText('SELECT first');
  await expect(page.locator('.cm-active-statement')).toHaveText(/SELECT first/);

  await editorContent(page).press(`${mod}+Enter`);
  await expect
    .poll(async () => (await queryCalls(page)).at(-1)?.query)
    .toBe('SELECT first');

  await editorContent(page).press('End');
  await expect(status).toContainText('Sentencia 2 de 2');
  const before = (await queryCalls(page)).length;
  await page.getByRole('button', { name: 'Ejecutar', exact: true }).click();
  await expect.poll(async () => (await queryCalls(page)).length).toBeGreaterThan(before);
  expect((await queryCalls(page)).at(-1)?.query).toBe('SELECT second');

  await replaceText(page, 'SELECT one;\nSELECT two;');
  await page.keyboard.press('Shift+Home');
  await expect(status).toContainText('Selección');
  await expect(status).not.toContainText('Sentencia');
  const selectedBefore = (await queryCalls(page)).length;
  await page.getByRole('button', { name: 'Ejecutar', exact: true }).click();
  await expect.poll(async () => (await queryCalls(page)).length).toBeGreaterThan(selectedBefore);
  expect((await queryCalls(page)).at(-1)?.query).toBe('SELECT two;');
});

test('formatea con botón y atajo, y comenta o descomenta líneas', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);

  await replaceText(page, 'select id, cliente from orders where total > 10 order by total desc;');
  await page.getByRole('button', { name: 'Formatear', exact: true }).click();
  await expect
    .poll(() => editorText(page))
    .toBe('SELECT\n  id,\n  cliente\nFROM\n  orders\nWHERE\n  total > 10\nORDER BY\n  total DESC;');

  await replaceText(page, 'select a from t;\nselect c, d from u;');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press(`${mod}+Shift+F`);
  await expect
    .poll(() => editorText(page))
    .toBe('select a from t;\nSELECT\n  c,\n  d\nFROM\n  u;');

  await replaceText(page, 'SELECT 1;');
  await page.getByRole('button', { name: 'Comentar', exact: true }).click();
  await expect.poll(() => editorText(page)).toBe('-- SELECT 1;');
  await editorContent(page).press(`${mod}+/`);
  await expect.poll(() => editorText(page)).toBe('SELECT 1;');
  await editorContent(page).press(`${mod}+/`);
  await expect.poll(() => editorText(page)).toBe('-- SELECT 1;');
});

test('resalta errores léxicos y de sintaxis con posición y los limpia al corregir', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  const status = editorStatus(page);

  await replaceText(page, "SELECT 'sin cerrar");
  await expect(status).toContainText('Línea 1, columna 8: Cadena sin cerrar.');
  await expect(page.locator('.cm-lintRange-error').first()).toBeVisible();

  await replaceText(page, 'SELECT (1 + 2');
  await expect(status).toContainText('Línea 1, columna 8: Paréntesis sin cerrar.');

  await replaceText(page, 'SELECT 1 + 2)');
  await expect(status).toContainText('Línea 1, columna 13: Paréntesis de cierre sin apertura.');

  await replaceText(page, 'SELECT 1;');
  await expect(status).toContainText('Sentencia 1 de 1');
  await expect(page.locator('.cm-lintRange-error')).toHaveCount(0);
});

test('el diálogo de atajos es accesible desde el encabezado y desde la ayuda', async ({ page }) => {
  await openApp(page);
  const trigger = page.getByRole('button', { name: 'Atajos de teclado', exact: true });
  await trigger.click();
  let dialog = page.getByRole('dialog', { name: 'Atajos de teclado' });
  await expect(dialog).toBeVisible();
  for (const keys of ['Ctrl/Cmd + Enter', 'Ctrl + Espacio', 'Ctrl/Cmd + /', 'Ctrl/Cmd + Mayús + F']) {
    await expect(dialog.getByText(keys, { exact: true })).toBeVisible();
  }
  await expect(dialog).toContainText('Ejecuta la sentencia bajo el cursor o la selección.');
  await expect(dialog).toContainText('Muestra sugerencias de esquemas, tablas, columnas, funciones y palabras clave.');
  await expectAccessible(page, 'diálogo de atajos de teclado');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.getByRole('button', { name: 'Ayuda', exact: true }).click();
  const help = page.getByRole('dialog', { name: 'Ayuda' });
  await expect(help).toBeVisible();
  await help.getByRole('button', { name: 'Ver todos los atajos de teclado' }).click();
  await expect(help).toHaveCount(0);
  dialog = page.getByRole('dialog', { name: 'Atajos de teclado' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Ctrl/Cmd + Mayús + F', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ayuda', exact: true })).toBeFocused();
});
