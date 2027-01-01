import { expect, test, type Page } from '@playwright/test';
import { openApp, runQuery } from './helpers';

async function blockExternalNetwork(page: Page): Promise<string[]> {
  const external: string[] = [];
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    let hostname = '';
    try {
      hostname = new URL(url).hostname;
    } catch {
      hostname = '';
    }
    const local = hostname === '127.0.0.1' || hostname === 'localhost';
    if (local || url.startsWith('data:') || url.startsWith('blob:')) {
      await route.continue();
      return;
    }
    external.push(url);
    await route.abort();
  });
  return external;
}

test('flujo crítico: crear conexión, conectar, ejecutar, paginar y cerrar pestaña', async ({
  page
}) => {
  const external = await blockExternalNetwork(page);
  await openApp(page, { mock: { totalRows: 600 } });

  const newButton = page.getByRole('button', { name: 'Nueva conexión' });
  await newButton.click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Nombre').fill('Nueva BD');
  await dialog.getByRole('button', { name: 'Probar' }).click();
  await expect(dialog.getByRole('status')).toContainText('Conexión correcta.');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);

  const savedToast = page.getByRole('status').filter({ hasText: 'Conexión guardada.' });
  await expect(savedToast).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar notificación' }).click();
  await expect(savedToast).toHaveCount(0);

  const profileCalls = await page.evaluate(
    () =>
      (globalThis as any).__profileCalls as {
        command: string;
        id: string | null;
        profile?: { name: string };
      }[]
  );
  expect(profileCalls.find((call) => call.command === 'test_connection')?.profile?.name).toBe(
    'Nueva BD'
  );
  const saved = profileCalls.find((call) => call.command === 'save_profile');
  expect(saved?.id).toBe('new-3');
  expect(saved?.profile?.name).toBe('Nueva BD');

  const connectButton = page.getByRole('button', { name: 'Conectar a Nueva BD' });
  await connectButton.click();
  await expect(connectButton).toHaveAttribute('aria-current', 'true');
  const tree = page.getByRole('tree', { name: 'Objetos de Nueva BD' });
  await expect(tree).toBeVisible();
  const connectCalls = await page.evaluate(
    () => (globalThis as any).__connectCalls as { id: string }[]
  );
  expect(connectCalls.at(-1)?.id).toBe('new-3');

  await tree.getByRole('treeitem', { name: 'orders', exact: true }).click();
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(grid).toBeVisible();
  await expect(grid).toHaveAttribute('aria-rowcount', '501');
  await expect(page.getByText('Página 1', { exact: true })).toBeVisible();

  await runQuery(page, 'SELECT * FROM "public"."orders"');
  await expect
    .poll(() =>
      page.evaluate(() => ((globalThis as any).__queryCalls as unknown[] | undefined)?.length ?? 0)
    )
    .toBeGreaterThanOrEqual(2);

  const firstCell = grid.locator('td[data-row="0"][data-col="0"]');
  const previous = page.getByRole('button', { name: 'Anterior', exact: true });
  const next = page.getByRole('button', { name: 'Siguiente', exact: true });
  await expect(grid).toHaveAttribute('aria-rowcount', '501');
  await expect(firstCell).toHaveText('1');
  await expect(previous).toBeDisabled();
  await expect(next).toBeEnabled();

  await next.click();
  await expect(page.getByText('Página 2', { exact: true })).toBeVisible();
  await expect(grid).toHaveAttribute('aria-rowcount', '101');
  await expect(firstCell).toHaveText('501');
  await expect(next).toBeDisabled();

  await previous.click();
  await expect(page.getByText('Página 1', { exact: true })).toBeVisible();
  await expect(grid).toHaveAttribute('aria-rowcount', '501');
  await expect(firstCell).toHaveText('1');

  const queryCalls = await page.evaluate(
    () =>
      (globalThis as any).__queryCalls as {
        query: string;
        page: number;
        pageSize: number;
      }[]
  );
  expect(queryCalls.some((call) => call.query === 'SELECT * FROM "public"."orders"')).toBe(true);
  expect(queryCalls.map((call) => call.page)).toEqual([0, 0, 1, 0]);
  expect(queryCalls.every((call) => call.pageSize === 500)).toBe(true);

  const nav = page.getByRole('navigation', { name: 'Pestañas' });
  await nav.getByRole('button', { name: 'Cerrar public.orders' }).click();
  await expect(nav.getByRole('button', { name: 'Cerrar public.orders' })).toHaveCount(0);
  await expect(nav.getByRole('button', { name: 'Nueva BD', exact: true })).toBeFocused();
  await expect(grid).toHaveCount(0);
  await nav.getByRole('button', { name: 'Cerrar Nueva BD' }).click();
  await expect(nav.getByRole('button', { name: 'Cerrar Nueva BD' })).toHaveCount(0);
  await expect(page.locator('#main-content')).toBeFocused();

  expect(external).toEqual([]);
});

test('flujo crítico: importar SQL con confirmación sin red externa', async ({ page }) => {
  const external = await blockExternalNetwork(page);
  await openApp(page, {
    mock: {
      openPath: '/tmp/ventas.sql',
      importFiles: { '/tmp/ventas.sql': 'CREATE TABLE ventas (id INT);' }
    }
  });

  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await expect(page.getByRole('tree', { name: 'Objetos de Tienda' })).toBeVisible();
  const before = await page.evaluate(
    () => ((globalThis as any).__listObjectsCalls as unknown[] | undefined)?.length ?? 0
  );

  const importButton = page.getByRole('button', { name: 'Importar archivo' });
  await importButton.click();
  const group = page.getByRole('group', { name: 'Confirmar importación' });
  await expect(group).toBeVisible();
  await expect(group).toContainText('¿Ejecutar ventas.sql en Tienda?');
  const runButton = group.getByRole('button', { name: 'Ejecutar' });
  await expect(runButton).toBeFocused();
  await runButton.click();

  await expect(group).toHaveCount(0);
  const done = page
    .getByRole('status')
    .filter({ hasText: 'Importación terminada. Filas afectadas: 7.' });
  await expect(done).toBeVisible();
  await expect(importButton).toBeFocused();
  await expect
    .poll(() =>
      page.evaluate(
        () => ((globalThis as any).__listObjectsCalls as unknown[] | undefined)?.length ?? 0
      )
    )
    .toBeGreaterThan(before);

  expect(external).toEqual([]);
});
