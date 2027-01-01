import { expect, test } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace } from './helpers';

const DAY_MS = 86_400_000;

test('el historial busca, filtra por fecha, marca favoritos y reejecuta en la pestaña activa', async ({
  page
}) => {
  await openApp(page);
  await openWorkspace(page);
  await expect
    .poll(() =>
      page.evaluate(
        () => (JSON.parse(localStorage.getItem('nautilus.session') ?? '{}').tabs ?? []).length
      )
    )
    .toBe(2);
  const now = Date.now();
  await page.evaluate(
    ({ now, day }) => {
      localStorage.setItem(
        'nautilus.history',
        JSON.stringify([
          { profileId: 'pg', query: 'SELECT * FROM orders', at: now - 3_600_000, favorite: true },
          { profileId: 'pg', query: 'SELECT * FROM customers', at: now - 2 * day },
          { profileId: 'pg', query: 'DELETE FROM orders WHERE id = 9', at: now - 10 * day },
          { profileId: 'redis', query: 'GET cache', at: now - 1_000 }
        ])
      );
    },
    { now, day: DAY_MS }
  );
  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await openWorkspace(page);
  const nav = page.getByRole('navigation', { name: 'Pestañas' });
  const tabCount = await nav.locator('button[id^="tab-"]').count();

  const history = page.getByRole('button', { name: 'Historial', exact: true });
  await history.click();
  const panel = page.locator('#history-panel');
  await expect(panel.locator('li')).toHaveCount(3);
  await expectAccessible(page, 'Historial con búsqueda y filtros');

  const search = page.getByRole('searchbox', { name: 'Buscar consultas en el historial' });
  await search.fill('ORDERS');
  await expect(panel.locator('li')).toHaveCount(2);
  await expect(panel.getByRole('button', { name: 'SELECT * FROM orders', exact: true })).toBeVisible();
  await expect(
    panel.getByRole('button', { name: 'DELETE FROM orders WHERE id = 9', exact: true })
  ).toBeVisible();
  await search.fill('clientes');
  await expect(panel.getByText('No hay consultas que coincidan con los filtros.')).toBeVisible();
  await search.fill('customers');
  await expect(panel.locator('li')).toHaveCount(1);
  await search.fill('');
  await expect(panel.locator('li')).toHaveCount(3);

  const range = page.getByRole('button', { name: /^Rango de fechas:/ });
  await range.click();
  await page.getByRole('option', { name: 'Últimas 24 horas', exact: true }).click();
  await expect(panel.locator('li')).toHaveCount(1);
  await range.click();
  await page.getByRole('option', { name: 'Últimos 7 días', exact: true }).click();
  await expect(panel.locator('li')).toHaveCount(2);
  await range.click();
  await page.getByRole('option', { name: 'Últimos 30 días', exact: true }).click();
  await expect(panel.locator('li')).toHaveCount(3);

  const favoritesOnly = page.getByRole('checkbox', { name: 'Solo favoritos' });
  await favoritesOnly.check();
  await expect(panel.locator('li')).toHaveCount(1);
  await expect(panel.getByRole('button', { name: 'SELECT * FROM orders', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Quitar de favoritas: SELECT * FROM orders' }).click();
  await expect(panel.getByText('No hay consultas que coincidan con los filtros.')).toBeVisible();
  await favoritesOnly.uncheck();
  await range.click();
  await page.getByRole('option', { name: 'Todas', exact: true }).click();
  await expect(panel.locator('li')).toHaveCount(3);
  await expect(
    panel.getByRole('button', { name: 'Marcar como favorita: SELECT * FROM orders' })
  ).toBeVisible();

  await panel.getByRole('button', { name: 'Marcar como favorita: SELECT * FROM customers' }).click();
  await expect(
    panel.getByRole('button', { name: 'Quitar de favoritas: SELECT * FROM customers' })
  ).toBeVisible();
  const stored = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as {
        query: string;
        favorite?: boolean;
      }[]
  );
  expect(stored.find((entry) => entry.query === 'SELECT * FROM customers')?.favorite).toBe(true);
  expect(
    'favorite' in (stored.find((entry) => entry.query === 'SELECT * FROM orders') ?? {})
  ).toBe(false);

  await panel.getByRole('button', { name: 'Reejecutar SELECT * FROM customers' }).click();
  await expect(page.locator('#history-panel')).toHaveCount(0);
  await expect(page.locator('.cm-content')).toContainText('SELECT * FROM customers');
  await expect(page.getByRole('grid')).toBeVisible();
  await expect(nav.locator('button[id^="tab-"]')).toHaveCount(tabCount);
  const calls = await page.evaluate(() => (globalThis as any).__queryCalls as { query: string }[]);
  expect(calls.at(-1)?.query).toBe('SELECT * FROM customers');
  const afterRerun = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as {
        query: string;
        favorite?: boolean;
      }[]
  );
  expect(afterRerun).toHaveLength(4);
  expect(afterRerun[0]).toMatchObject({
    profileId: 'pg',
    query: 'SELECT * FROM customers',
    favorite: true
  });
});
