import { expect, test } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace, runQuery, type AppTheme } from './helpers';

const themes: AppTheme[] = ['light', 'dark'];

for (const theme of themes) {
  test.describe(`tema ${theme}`, () => {
    test('inicio vacío sin conexiones', async ({ page }) => {
      await openApp(page, { theme, mock: false });
      await expect(page.getByRole('heading', { name: 'NautilusDB' })).toBeVisible();
      await expect(page.getByText('Vista previa en navegador')).toBeVisible();
      await expectAccessible(page, `inicio vacío (${theme})`);
    });

    test('área de trabajo con árbol, pestañas y cuadrícula', async ({ page }) => {
      await openApp(page, { theme });
      await openWorkspace(page);
      await expect(page.getByRole('tree', { name: 'Objetos de Tienda' })).toBeVisible();
      await expect(page.getByRole('grid', { name: 'Resultados de la consulta' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'public.orders', exact: true })).toBeVisible();
      await expectAccessible(page, `área de trabajo con cuadrícula (${theme})`);
    });

    test('resultado de documentos JSON', async ({ page }) => {
      await openApp(page, { theme });
      await openWorkspace(page);
      await runQuery(page, 'GET session:42');
      await expect(page.getByText('"session:42"', { exact: true })).toBeVisible();
      await expect(page.locator('details[open]').first()).toBeVisible();
      await expectAccessible(page, `resultado de documentos (${theme})`);
    });

    test('estado de error de consulta', async ({ page }) => {
      await openApp(page, { theme });
      await openWorkspace(page);
      await runQuery(page, 'select fail');
      await expect(page.getByRole('alert')).toContainText('Autenticación fallida');
      await expectAccessible(page, `error de consulta (${theme})`);
    });

    test('diálogo de confirmación destructiva', async ({ page }) => {
      await openApp(page, { theme });
      await openWorkspace(page);
      await runQuery(page, 'DROP TABLE orders');
      const dialog = page.getByRole('dialog', { name: 'Confirmar sentencia destructiva' });
      await expect(dialog).toBeVisible();
      await expectAccessible(page, `confirmación destructiva (${theme})`);
    });

    test('diálogo de nueva conexión', async ({ page }) => {
      await openApp(page, { theme });
      await page.getByRole('button', { name: 'Nueva conexión' }).click();
      const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('heading', { name: 'Nueva conexión' })).toBeFocused();
      await expectAccessible(page, `diálogo de conexión (${theme})`);
    });

    test('diálogo de ajustes', async ({ page }) => {
      await openApp(page, { theme });
      await page.getByRole('button', { name: 'Ajustes' }).click();
      const dialog = page.getByRole('dialog', { name: 'Ajustes' });
      await expect(dialog).toBeVisible();
      await expectAccessible(page, `diálogo de ajustes (${theme})`);
    });

    test('diálogo de ayuda', async ({ page }) => {
      await openApp(page, { theme });
      await page.getByRole('button', { name: 'Ayuda' }).click();
      const dialog = page.getByRole('dialog', { name: 'Ayuda' });
      await expect(dialog).toBeVisible();
      await expectAccessible(page, `diálogo de ayuda (${theme})`);
    });

    test('diálogo acerca de', async ({ page }) => {
      await openApp(page, { theme });
      await page.getByRole('button', { name: 'Acerca de' }).click();
      const dialog = page.getByRole('dialog', { name: 'Acerca de NautilusDB' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText('v1.0.0', { exact: true })).toBeVisible();
      await expectAccessible(page, `diálogo acerca de (${theme})`);
    });
  });
}

test('estado de carga inicial con esqueletos', async ({ page }) => {
  await openApp(page, { mock: { delays: { list_profiles: 6000 } } });
  await expect(page.getByRole('status')).toContainText('Cargando conexiones…');
  await expect(page.locator('.skeleton').first()).toBeVisible();
  await expectAccessible(page, 'carga inicial');
  await expect(page.getByRole('button', { name: 'Conectar a Tienda' })).toBeVisible({ timeout: 12_000 });
});

test('notificación tras eliminar una conexión', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Eliminar Caché' }).click();
  await page.getByRole('button', { name: 'Confirmar eliminación de Caché' }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Conexión eliminada.' });
  await expect(toast).toBeVisible();
  await expectAccessible(page, 'notificación de conexión eliminada');
});

test('área de trabajo con aviso de límite de página', async ({ page }) => {
  await openApp(page, { mock: { totalRows: 1000 } });
  await openWorkspace(page);
  await expect(page.getByRole('status').filter({ hasText: 'primeros 500 resultados' })).toBeVisible();
  await expectAccessible(page, 'área de trabajo con aviso de límite');
});

test('selector desplegable abierto', async ({ page }) => {
  await openApp(page, {});
  const trigger = page.getByRole('button', { name: 'Tema: Sistema' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox', { name: 'Tema' })).toBeVisible();
  await expectAccessible(page, 'lista de temas desplegada');
});
