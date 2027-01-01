import { expect, test } from '@playwright/test';
import { openApp, openWorkspace, runQuery } from './helpers';

async function modKey(page: import('@playwright/test').Page) {
  return await page.evaluate(() => (/Mac/i.test(navigator.platform) ? 'Meta' : 'Control'));
}

test('los ajustes persisten entre sesiones y se aplican de inmediato', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });

  await settings.getByRole('button', { name: 'Tamaño de fuente: 13 px' }).click();
  await page.getByRole('option', { name: '15 px', exact: true }).click();
  await expect(settings.getByRole('button', { name: 'Tamaño de fuente: 15 px' })).toBeVisible();

  await settings.getByRole('button', { name: 'Tamaño de tabulación: 2 espacios' }).click();
  await page.getByRole('option', { name: '4 espacios', exact: true }).click();

  await settings.getByRole('checkbox', { name: 'Ajustar líneas largas' }).check();
  await settings.getByRole('checkbox', { name: 'Mostrar números de línea' }).uncheck();

  const timeout = settings.getByLabel('Tiempo de espera de consultas (segundos)');
  await timeout.fill('1000');
  await timeout.press('Tab');
  await expect(timeout).toHaveValue('600');
  await timeout.fill('2');
  await timeout.press('Tab');
  await expect(timeout).toHaveValue('5');
  await timeout.fill('30');
  await timeout.press('Tab');
  await expect(timeout).toHaveValue('30');

  await settings.getByRole('checkbox', { name: 'Guardar historial de consultas' }).uncheck();
  await settings.getByRole('button', { name: 'Máximo de entradas del historial: 200' }).click();
  await page.getByRole('option', { name: '50', exact: true }).click();
  await settings.getByRole('button', { name: 'Caducidad del historial: 30 días' }).click();
  await page.getByRole('option', { name: '7 días', exact: true }).click();

  await settings.getByRole('button', { name: 'Cerrar' }).click();
  await expect(settings).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Aa 15' })).toBeVisible();

  const stored = await page.evaluate(() => ({
    font: localStorage.getItem('nautilus.font'),
    timeout: localStorage.getItem('nautilus.queryTimeout'),
    wordWrap: localStorage.getItem('nautilus.editorWordWrap'),
    lineNumbers: localStorage.getItem('nautilus.editorLineNumbers'),
    tabSize: localStorage.getItem('nautilus.editorTabSize'),
    historyEnabled: localStorage.getItem('nautilus.historyEnabled'),
    historyLimit: localStorage.getItem('nautilus.historyLimit'),
    historyRetentionDays: localStorage.getItem('nautilus.historyRetentionDays')
  }));
  expect(stored).toEqual({
    font: '15',
    timeout: '30',
    wordWrap: 'true',
    lineNumbers: 'false',
    tabSize: '4',
    historyEnabled: 'false',
    historyLimit: '50',
    historyRetentionDays: '7'
  });

  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aa 15' })).toBeVisible();

  await page.getByRole('button', { name: 'Ajustes' }).click();
  const reloaded = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(reloaded.getByRole('button', { name: 'Tamaño de fuente: 15 px' })).toBeVisible();
  await expect(reloaded.getByRole('button', { name: 'Tamaño de tabulación: 4 espacios' })).toBeVisible();
  await expect(reloaded.getByRole('checkbox', { name: 'Ajustar líneas largas' })).toBeChecked();
  await expect(reloaded.getByRole('checkbox', { name: 'Mostrar números de línea' })).not.toBeChecked();
  await expect(reloaded.getByLabel('Tiempo de espera de consultas (segundos)')).toHaveValue('30');
  await expect(reloaded.getByRole('checkbox', { name: 'Guardar historial de consultas' })).not.toBeChecked();
  await expect(reloaded.getByRole('button', { name: 'Máximo de entradas del historial: 50' })).toBeVisible();
  await expect(reloaded.getByRole('button', { name: 'Caducidad del historial: 7 días' })).toBeVisible();
  await expect(reloaded.getByText(/sin cifrar en el almacenamiento local/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reloaded).toHaveCount(0);

  await openWorkspace(page);
  const content = page.locator('.cm-content');
  await expect(content).toHaveCSS('font-size', '15px');
  await expect(content).toHaveClass(/cm-lineWrapping/);
  await expect(content).toHaveCSS('tab-size', '4');
  await expect(page.locator('.editor-no-gutters .cm-gutters')).toBeHidden();

  await runQuery(page, 'select 1');
  await expect(page.getByRole('grid')).toBeVisible();
  const calls = await page.evaluate(
    () => ((globalThis as any).__queryCalls ?? []) as { timeoutSecs: number }[]
  );
  expect(calls.at(-1)?.timeoutSecs).toBe(30);

  await runQuery(page, 'select timeout');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('La consulta superó los 30 segundos.');
  await expect(alert).toContainText('[timeout]');

  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  await expect(page.getByText('Aún no hay consultas en esta conexión.')).toBeVisible();
});

test('confirmación de sentencias destructivas activada, cancelada y desactivada', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  await page.evaluate(() => {
    (globalThis as any).__queryCalls = [];
  });
  const calls = () =>
    page.evaluate(() => (((globalThis as any).__queryCalls ?? []) as unknown[]).length);

  const destructive: [string, string][] = [
    ['DROP TABLE orders', 'DROP'],
    ['TRUNCATE TABLE orders', 'TRUNCATE'],
    ['DELETE FROM orders', 'DELETE'],
    ['UPDATE orders SET estado = 1', 'UPDATE']
  ];
  for (const [query, kind] of destructive) {
    await runQuery(page, query);
    const dialog = page.getByRole('dialog', { name: 'Confirmar sentencia destructiva' });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('heading', { name: 'Confirmar sentencia destructiva' })
    ).toBeFocused();
    await expect(dialog).toContainText(`Se detectó una sentencia ${kind}`);
    await expect(dialog.locator('pre')).toHaveText(query);
    expect(await calls()).toBe(0);
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toHaveCount(0);
  }
  await expect(page.getByRole('button', { name: 'Ejecutar' })).toBeFocused();
  expect(await calls()).toBe(0);

  await page.locator('.cm-content').click();
  await page.keyboard.insertText('DROP TABLE orders');
  await page.keyboard.press(`${await modKey(page)}+Enter`);
  const viaKeyboard = page.getByRole('dialog', { name: 'Confirmar sentencia destructiva' });
  await expect(viaKeyboard).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viaKeyboard).toHaveCount(0);
  await expect(page.locator('.cm-content')).toBeFocused();
  expect(await calls()).toBe(0);

  await runQuery(page, 'DROP TABLE orders');
  const confirmDialog = page.getByRole('dialog', { name: 'Confirmar sentencia destructiva' });
  await confirmDialog.getByRole('button', { name: 'Confirmar' }).click();
  await expect(confirmDialog).toHaveCount(0);
  await expect(page.getByText('Sin filas. Filas afectadas: 3.')).toBeVisible();
  expect(await calls()).toBe(1);

  await runQuery(page, 'DELETE FROM orders WHERE id = 1');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Sin filas. Filas afectadas: 3.')).toBeVisible();
  expect(await calls()).toBe(2);

  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  await settings.getByRole('checkbox', { name: 'Confirmar sentencias destructivas' }).uncheck();
  await settings.getByRole('button', { name: 'Cerrar' }).click();

  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const reloaded = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(reloaded.getByRole('checkbox', { name: 'Confirmar sentencias destructivas' })).not.toBeChecked();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await expect(page.getByRole('button', { name: 'Conectar a Tienda' })).toHaveAttribute('aria-current', 'true');
  await page.getByRole('treeitem', { name: 'orders', exact: true }).click();
  await expect(page.locator('.cm-content')).toContainText('DELETE FROM orders WHERE id = 1');
  expect(await calls()).toBe(0);
  await page.evaluate(() => {
    (globalThis as any).__queryCalls = [];
  });
  await runQuery(page, 'UPDATE orders SET estado = 1');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Sin filas. Filas afectadas: 3.')).toBeVisible();
  expect(await calls()).toBe(1);
});

test('los errores y avisos se muestran como toasts descartables con copia del mensaje', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await openWorkspace(page);

  await runQuery(page, 'select fail');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Autenticación fallida');
  await expect(alert).toContainText('[auth]');
  const message = await alert.locator('.select-text').innerText();

  await alert.getByRole('button', { name: 'Copiar mensaje' }).click();
  await expect(alert.getByRole('button', { name: 'Mensaje copiado' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(message);

  await alert.getByRole('button', { name: 'Cerrar notificación' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await runQuery(page, 'select fail');
  await expect(page.getByRole('alert')).toContainText('Autenticación fallida');
  await runQuery(page, 'select 1');
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('el aviso de importar sin conexión SQL usa un toast descartable', async ({ page }) => {
  await openApp(page, { mock: { openPath: '/tmp/datos.sql' } });
  await page.getByRole('button', { name: 'Importar archivo' }).click();
  const toast = page
    .getByRole('status')
    .filter({ hasText: 'Abre primero una conexión SQL para importar el archivo.' });
  await expect(toast).toBeVisible();
  await expect(toast.getByRole('button', { name: 'Copiar mensaje' })).toBeVisible();
  await toast.getByRole('button', { name: 'Cerrar notificación' }).click();
  await expect(toast).toHaveCount(0);
});

test('Acerca de muestra versión, licencia, repositorio y ruta de configuración copiable', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page);
  await page.getByRole('button', { name: 'Acerca de' }).click();
  const dialog = page.getByRole('dialog', { name: 'Acerca de NautilusDB' });
  await expect(dialog.getByText('v1.0.0', { exact: true })).toBeVisible();
  await expect(dialog).toContainText('MIT');
  const link = dialog.getByRole('link', {
    name: 'https://github.com/programmerbaez/NautilusDB'
  });
  await expect(link).toHaveAttribute('href', 'https://github.com/programmerbaez/NautilusDB');
  await expect(dialog.getByText('/tmp/nautilusdb-config', { exact: true })).toBeVisible();

  await dialog.getByRole('button', { name: 'Copiar ruta de configuración' }).click();
  await expect(dialog.getByRole('button', { name: 'Ruta copiada' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('/tmp/nautilusdb-config');

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('exportar ajustes y restablecer los valores predeterminados', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });

  await settings.getByRole('button', { name: 'Tamaño de fuente: 13 px' }).click();
  await page.getByRole('option', { name: '15 px', exact: true }).click();
  const timeout = settings.getByLabel('Tiempo de espera de consultas (segundos)');
  await timeout.fill('45');
  await timeout.press('Tab');
  await settings.getByRole('checkbox', { name: 'Confirmar sentencias destructivas' }).uncheck();
  await settings.getByRole('button', { name: 'Tamaño de página: 500' }).click();
  await page.getByRole('option', { name: '100', exact: true }).click();
  await settings.getByRole('button', { name: 'Máximo de entradas del historial: 200' }).click();
  await page.getByRole('option', { name: '50', exact: true }).click();

  await settings.getByRole('button', { name: 'Exportar ajustes' }).click();
  await expect(settings.getByRole('status')).toContainText(
    'Ajustes exportados en /tmp/nautilus-ajustes.json'
  );
  const files = await page.evaluate(
    () => ((globalThis as any).__exportedFiles ?? []) as { path: string; contents: string }[]
  );
  expect(files).toHaveLength(1);
  expect(files[0].path).toBe('/tmp/nautilus-ajustes.json');
  const exported = JSON.parse(files[0].contents);
  expect(exported.format).toBe('nautilusdb-settings');
  expect(exported.version).toBe(1);
  expect(Number.isNaN(Date.parse(exported.exportedAt))).toBe(false);
  expect(exported.settings).toEqual({
    theme: 'system',
    locale: 'system',
    updateChannel: 'stable',
    fontSize: 15,
    split: 35,
    pageSize: 100,
    queryTimeout: 45,
    confirmDestructive: false,
    historyEnabled: true,
    historyLimit: 50,
    historyRetentionDays: 30,
    editorLineNumbers: true,
    editorWordWrap: false,
    editorTabSize: 2
  });

  await settings.getByRole('button', { name: 'Restablecer ajustes' }).click();
  await expect(settings.getByRole('status')).toContainText(
    'Ajustes restablecidos a los valores predeterminados.'
  );
  await expect(settings.getByRole('button', { name: 'Tamaño de fuente: 13 px' })).toBeVisible();
  await expect(timeout).toHaveValue('60');
  await expect(settings.getByRole('checkbox', { name: 'Confirmar sentencias destructivas' })).toBeChecked();
  await expect(settings.getByRole('button', { name: 'Tamaño de página: 500' })).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Máximo de entradas del historial: 200' })).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Caducidad del historial: 30 días' })).toBeVisible();

  const stored = await page.evaluate(() => ({
    font: localStorage.getItem('nautilus.font'),
    timeout: localStorage.getItem('nautilus.queryTimeout'),
    confirm: localStorage.getItem('nautilus.confirmDestructive'),
    pageSize: localStorage.getItem('nautilus.pageSize'),
    historyLimit: localStorage.getItem('nautilus.historyLimit'),
    historyRetentionDays: localStorage.getItem('nautilus.historyRetentionDays')
  }));
  expect(stored).toEqual({
    font: '13',
    timeout: '60',
    confirm: 'true',
    pageSize: '500',
    historyLimit: '200',
    historyRetentionDays: '30'
  });

  await settings.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('button', { name: 'Aa 13' })).toBeVisible();
  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const reloaded = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(reloaded.getByRole('button', { name: 'Tamaño de fuente: 13 px' })).toBeVisible();
  await expect(reloaded.getByLabel('Tiempo de espera de consultas (segundos)')).toHaveValue('60');
  await expect(reloaded.getByRole('button', { name: 'Tamaño de página: 500' })).toBeVisible();
});
