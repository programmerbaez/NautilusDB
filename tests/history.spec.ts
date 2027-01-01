import { expect, test } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace, runQuery } from './helpers';

const DAY_MS = 86_400_000;

test('desactivar el historial borra lo guardado y no persiste consultas nuevas', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  await runQuery(page, 'select 1');
  await expect
    .poll(async () =>
      page.evaluate(() => (localStorage.getItem('nautilus.history') ?? '').includes('select 1'))
    )
    .toBe(true);

  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  await settings.getByRole('checkbox', { name: 'Guardar historial de consultas' }).uncheck();
  await settings.getByRole('button', { name: 'Cerrar' }).click();
  expect(await page.evaluate(() => localStorage.getItem('nautilus.history'))).toBe('[]');

  const history = page.getByRole('button', { name: 'Historial', exact: true });
  await history.click();
  await expect(page.getByText('Aún no hay consultas en esta conexión.')).toBeVisible();
  await history.click();

  await runQuery(page, 'select 42');
  await expect
    .poll(() =>
      page.evaluate(() => ((globalThis as any).__queryCalls ?? []).length as number)
    )
    .toBeGreaterThanOrEqual(3);
  expect(await page.evaluate(() => localStorage.getItem('nautilus.history'))).toBe('[]');

  await history.click();
  await expect(page.getByText('Aún no hay consultas en esta conexión.')).toBeVisible();

  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await openWorkspace(page);
  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  await expect(page.getByText('Aún no hay consultas en esta conexión.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('nautilus.history'))).toBe('[]');
});

test('las consultas con secretos no se guardan y se purgan del historial existente', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  const history = page.getByRole('button', { name: 'Historial', exact: true });
  await history.click();
  await page.getByRole('button', { name: 'Borrar historial' }).click();
  await history.click();

  await runQuery(page, 'select 1');
  const secrets = [
    "CREATE USER app WITH PASSWORD 's3cr3t-1'",
    "ALTER USER app WITH PASSWORD 's3cr3t-2'",
    "CREATE ROLE lector IDENTIFIED BY 's3cr3t-3'",
    "SET PASSWORD FOR app = 's3cr3t-4'",
    'postgresql://app:s3cr3t-5@db.local:5432/shop',
    'Authorization: Bearer s3cr3t-6',
    'SELECT ghp_1234567890abcdefghijklmnopqrstuvwxyz1234',
    'AUTH s3cr3t-7'
  ];
  for (const query of secrets) {
    await runQuery(page, query);
    await expect(page.getByRole('button', { name: 'Ejecutar' })).toBeEnabled();
  }

  const stored = await page.evaluate(
    () => JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as { query: string }[]
  );
  expect(stored.map((entry) => entry.query)).toEqual(['select 1']);
  const raw = await page.evaluate(() => localStorage.getItem('nautilus.history') ?? '');
  for (let i = 1; i <= 7; i++) expect(raw).not.toContain(`s3cr3t-${i}`);
  expect(raw).not.toContain('ghp_1234567890');

  await history.click();
  const panel = page.locator('#history-panel');
  await expect(panel.getByRole('button', { name: 'select 1', exact: true })).toBeVisible();
  await expect(panel.locator('li')).toHaveCount(1);

  await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as unknown[];
    list.push({
      profileId: 'pg',
      query: "ALTER USER app WITH PASSWORD 'legacy-secret'",
      at: Date.now()
    });
    localStorage.setItem('nautilus.history', JSON.stringify(list));
  });
  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Historial', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  const after = await page.evaluate(
    () => JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as { query: string }[]
  );
  expect(after.some((entry) => entry.query.includes('legacy-secret'))).toBe(false);
  expect(after.some((entry) => entry.query === 'select 1')).toBe(true);
  await expect(page.locator('#history-panel').getByText('legacy-secret')).toHaveCount(0);
});

test('la caducidad del historial purga entradas antiguas y persiste entre sesiones', async ({ page }) => {
  await openApp(page);
  const now = Date.now();
  await page.evaluate(
    ({ now, day }) => {
      localStorage.setItem(
        'nautilus.history',
        JSON.stringify([
          { profileId: 'pg', query: 'select reciente', at: now - 2 * day },
          { profileId: 'pg', query: 'select diez-dias', at: now - 10 * day },
          { profileId: 'pg', query: 'select cuarenta-dias', at: now - 40 * day }
        ])
      );
    },
    { now, day: DAY_MS }
  );
  await page.reload();
  await expect(page.locator('header')).toBeVisible();

  const afterLoad = await page.evaluate(
    () => JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as { query: string }[]
  );
  expect(afterLoad.map((entry) => entry.query)).toEqual(['select reciente', 'select diez-dias']);

  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(settings.getByRole('button', { name: 'Caducidad del historial: 30 días' })).toBeVisible();
  await settings.getByRole('button', { name: 'Caducidad del historial: 30 días' }).click();
  await page.getByRole('option', { name: '7 días', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('nautilus.historyRetentionDays'))).toBe('7');

  const afterRetention = await page.evaluate(
    () => JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as { query: string }[]
  );
  expect(afterRetention.map((entry) => entry.query)).toEqual(['select reciente']);
  await settings.getByRole('button', { name: 'Cerrar' }).click();

  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const reloaded = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(reloaded.getByRole('button', { name: 'Caducidad del historial: 7 días' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  await expect(page.getByRole('button', { name: 'select reciente', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'select diez-dias', exact: true })).toHaveCount(0);
});

test('exportar historial a archivo y borrar todo el historial', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  await runQuery(page, 'select 2');
  await expect
    .poll(() => page.evaluate(() => ((globalThis as any).__queryCalls ?? []).length as number))
    .toBe(2);

  const history = page.getByRole('button', { name: 'Historial', exact: true });
  await history.click();
  await expect(page.getByRole('button', { name: 'Exportar historial' })).toBeVisible();
  await expect(page.getByText(/El historial se guarda sin cifrar en este dispositivo/)).toBeVisible();
  await expectAccessible(page, 'panel de historial');

  await page.getByRole('button', { name: 'Exportar historial' }).click();
  const toast = page
    .getByRole('status')
    .filter({ hasText: 'Historial exportado en /tmp/nautilus-historial.json' });
  await expect(toast).toBeVisible();

  const files = await page.evaluate(
    () => ((globalThis as any).__exportedFiles ?? []) as { path: string; contents: string }[]
  );
  const file = files.find((item) => item.path === '/tmp/nautilus-historial.json');
  expect(file).toBeTruthy();
  const exported = JSON.parse(file!.contents);
  expect(exported.format).toBe('nautilusdb-history');
  expect(exported.version).toBe(1);
  expect(Number.isNaN(Date.parse(exported.exportedAt))).toBe(false);
  expect(exported.entries.map((entry: { query: string }) => entry.query).sort()).toEqual([
    'SELECT * FROM "public"."orders";',
    'select 2'
  ]);
  for (const entry of exported.entries) {
    expect(entry.profileId).toBe('pg');
    expect(Number.isNaN(Date.parse(entry.at))).toBe(false);
  }

  await page.getByRole('button', { name: 'Borrar todo el historial' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Historial borrado.' })
  ).toBeVisible();
  await expect(page.getByText('Aún no hay consultas en esta conexión.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Borrar todo el historial' })).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('nautilus.history'))).toBe('[]');

  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await page.getByRole('button', { name: 'Historial', exact: true }).click();
  await expect(page.getByText('Aún no hay consultas en esta conexión.')).toBeVisible();
});
