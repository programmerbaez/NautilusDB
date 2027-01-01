import { expect, test } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace } from './helpers';

async function replaceEditorText(page: import('@playwright/test').Page, text: string) {
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await page.keyboard.insertText(text);
}

test('restaura pestañas con su texto, página y selección tras recargar', async ({ page }) => {
  await openApp(page, { mock: { totalRows: 600 } });
  await openWorkspace(page);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Página 2')).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Pestañas' });
  await nav.getByRole('button', { name: 'Tienda', exact: true }).click();
  await replaceEditorText(page, 'select 123');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('nautilus.session');
        if (!raw) return false;
        const snapshot = JSON.parse(raw) as {
          tabs: { text: string; page: number; executed: string }[];
          currentIndex: number;
        };
        return (
          snapshot.currentIndex === 0 &&
          snapshot.tabs[0]?.text === 'select 123' &&
          snapshot.tabs[1]?.page === 1 &&
          snapshot.tabs[1]?.executed.length > 0
        );
      })
    )
    .toBe(true);

  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  const restoredNav = page.getByRole('navigation', { name: 'Pestañas' });
  await expect(restoredNav.locator('button[id^="tab-"]')).toHaveCount(2);
  await expect(restoredNav.getByRole('button', { name: 'Tienda', exact: true })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expect(page.locator('.cm-content')).toContainText('select 123');

  await restoredNav.getByRole('button', { name: 'public.orders', exact: true }).click();
  await expect(page.getByText('Página 2')).toBeVisible();
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await expect(page.getByRole('button', { name: 'Conectar a Tienda' })).toHaveAttribute(
    'aria-current',
    'true'
  );
  await page.getByRole('treeitem', { name: 'orders', exact: true }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(page.getByText('Página 2')).toBeVisible();
  const calls = await page.evaluate(() => (globalThis as any).__queryCalls as { page: number }[]);
  expect(calls.at(-1)?.page).toBe(1);
});

test('renombra una pestaña con el botón, F2 y doble clic', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  const nav = page.getByRole('navigation', { name: 'Pestañas' });
  const original = nav.getByRole('button', { name: 'public.orders', exact: true });

  await nav.getByRole('button', { name: 'Renombrar public.orders' }).click();
  const input = nav.getByRole('textbox', { name: 'Título de la pestaña' });
  await expect(input).toBeFocused();
  await input.fill('Pedidos');
  await input.press('Enter');
  const renamed = nav.getByRole('button', { name: 'Pedidos', exact: true });
  await expect(renamed).toBeVisible();
  await expect(renamed).toBeFocused();
  await expect(original).toHaveCount(0);

  await renamed.focus();
  await page.keyboard.press('F2');
  const f2Input = nav.getByRole('textbox', { name: 'Título de la pestaña' });
  await expect(f2Input).toBeFocused();
  await f2Input.fill('Temporal');
  await f2Input.press('Escape');
  await expect(renamed).toBeVisible();
  await expect(renamed).toBeFocused();

  await renamed.dblclick();
  const dblInput = nav.getByRole('textbox', { name: 'Título de la pestaña' });
  await expect(dblInput).toBeFocused();
  await dblInput.fill('Pedidos clave');
  await dblInput.press('Enter');
  const finalTab = nav.getByRole('button', { name: 'Pedidos clave', exact: true });
  await expect(finalTab).toBeVisible();

  await nav.getByRole('button', { name: 'Renombrar Pedidos clave' }).click();
  const blankInput = nav.getByRole('textbox', { name: 'Título de la pestaña' });
  await blankInput.fill('   ');
  await blankInput.press('Enter');
  await expect(finalTab).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('nautilus.session') ?? '{}').tabs?.[1]?.title as
            | string
            | undefined
      )
    )
    .toBe('Pedidos clave');
});

test('cerrar una pestaña con cambios pide confirmación y conserva el texto al cancelar', async ({
  page
}) => {
  await openApp(page);
  await openWorkspace(page);
  const nav = page.getByRole('navigation', { name: 'Pestañas' });
  await replaceEditorText(page, 'select 99');

  const close = nav.getByRole('button', { name: 'Cerrar public.orders' });
  await close.click();
  const dialog = page.getByRole('dialog', { name: 'Cerrar pestaña' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('«public.orders»');
  await expectAccessible(page, 'Diálogo de cierre de pestaña con cambios');

  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(nav.getByRole('button', { name: 'public.orders', exact: true })).toBeVisible();
  await expect(page.locator('.cm-content')).toContainText('select 99');

  await close.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(nav.getByRole('button', { name: 'public.orders', exact: true })).toBeVisible();

  await close.click();
  await dialog.getByRole('button', { name: 'Cerrar sin guardar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(nav.getByRole('button', { name: 'public.orders', exact: true })).toHaveCount(0);
  await expect(nav.locator('button[id^="tab-"]')).toHaveCount(1);
  await expect(nav.getByRole('button', { name: 'Tienda', exact: true })).toBeFocused();

  await nav.getByRole('button', { name: 'Cerrar Tienda' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(nav.locator('button[id^="tab-"]')).toHaveCount(0);
  await expect(page.locator('#main-content')).toBeFocused();
});
