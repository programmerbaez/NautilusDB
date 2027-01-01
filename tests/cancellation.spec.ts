import { expect, test, type Page } from '@playwright/test';
import { openApp, openWorkspace, runQuery } from './helpers';

interface QueryCall {
  query: string;
  timeoutSecs: number;
  queryId: string;
}

function queryCalls(page: Page) {
  return page.evaluate(
    () => ((globalThis as any).__queryCalls ?? []) as QueryCall[]
  );
}

function queryCallCount(page: Page, expected: number) {
  return expect
    .poll(() => page.evaluate(() => ((globalThis as any).__queryCalls ?? []).length))
    .toBe(expected);
}

test('Detener cancela una consulta larga y deja la pestaña disponible', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  await page.evaluate(() => {
    (globalThis as any).__queryCalls = [];
    (globalThis as any).__cancelCalls = [];
  });

  const runButton = page.getByRole('button', { name: 'Ejecutar' });
  const stopButton = page.getByRole('button', { name: 'Detener' });
  const results = page.getByRole('region', { name: 'Resultados' });
  await expect(stopButton).toBeDisabled();

  await runQuery(page, 'select 1');
  await queryCallCount(page, 1);
  await expect(page.getByRole('grid')).toBeVisible();

  await runQuery(page, 'SELECT pg_sleep(10)');
  await queryCallCount(page, 2);
  await expect(stopButton).toBeEnabled();
  await expect(runButton).toBeDisabled();
  await expect(results).toHaveAttribute('aria-busy', 'true');

  const before = await queryCalls(page);
  const longCall = before.at(-1)!;
  expect(longCall).toMatchObject({ query: 'SELECT pg_sleep(10)', timeoutSecs: 60 });
  expect(longCall.queryId).toBeTruthy();

  await stopButton.click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Consulta cancelada');
  await expect(alert).toContainText('La consulta fue cancelada por el usuario.');
  await expect(alert).toContainText('[cancelled]');

  await expect(stopButton).toBeDisabled();
  await expect(runButton).toBeEnabled();
  await expect(results).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByRole('grid')).toBeVisible();

  const cancelCalls = await page.evaluate(
    () => ((globalThis as any).__cancelCalls ?? []) as { queryId: string; found: boolean }[]
  );
  expect(cancelCalls).toEqual([{ queryId: longCall.queryId, found: true }]);

  await runQuery(page, 'select 2');
  await queryCallCount(page, 3);
  await expect(page.getByRole('grid')).toBeVisible();
  const after = await queryCalls(page);
  expect(after.at(-1)?.query).toBe('select 2');
  expect(after.at(-1)?.queryId).not.toBe(longCall.queryId);
});

test('el timeout del perfil se guarda y se aplica a las consultas nuevas', async ({ page }) => {
  await openApp(page);

  await page.getByRole('button', { name: 'Editar Tienda' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar conexión' });
  await expect(dialog).toBeVisible();
  const timeout = dialog.getByLabel('Tiempo de espera (segundos)');
  await expect(timeout).toHaveValue('60');
  await timeout.fill('1');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Conexión guardada.' }).last()
  ).toBeVisible();

  const saved = await page.evaluate(() => {
    const calls = ((globalThis as any).__profileCalls ?? []) as {
      command: string;
      profile: Record<string, any>;
    }[];
    return calls
      .filter((call) => call.command === 'save_profile')
      .map((call) => call.profile);
  });
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ id: 'pg', timeoutSecs: 1 });

  await openWorkspace(page);
  await page.evaluate(() => {
    (globalThis as any).__queryCalls = [];
  });
  await runQuery(page, 'select 1');
  await queryCallCount(page, 1);
  await expect(page.getByRole('grid')).toBeVisible();
  let calls = await queryCalls(page);
  expect(calls.at(-1)).toMatchObject({ query: 'select 1', timeoutSecs: 1 });

  await runQuery(page, 'select pg_sleep(5)');
  await queryCallCount(page, 2);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Tiempo de espera agotado');
  await expect(alert).toContainText('La consulta superó los 1 segundos.');
  await expect(alert).toContainText('[timeout]');

  await expect(page.getByRole('button', { name: 'Detener' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Ejecutar' })).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Resultados' })).toHaveAttribute(
    'aria-busy',
    'false'
  );
  await expect(page.getByRole('grid')).toBeVisible();

  await runQuery(page, 'select 3');
  await queryCallCount(page, 3);
  await expect(page.getByRole('grid')).toBeVisible();
  calls = await queryCalls(page);
  expect(calls.at(-1)).toMatchObject({ query: 'select 3', timeoutSecs: 1 });
});

test('Detener cancela aunque la invocación de la consulta llegue con retraso', async ({ page }) => {
  await openApp(page, { mock: { delays: { execute_query: 300 } } });
  await openWorkspace(page);
  await page.evaluate(() => {
    (globalThis as any).__queryCalls = [];
    (globalThis as any).__cancelCalls = [];
  });

  const stopButton = page.getByRole('button', { name: 'Detener' });
  await runQuery(page, 'SELECT pg_sleep(10)');
  await expect(stopButton).toBeEnabled();
  await stopButton.click();

  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Consulta cancelada');
  await expect(alert).toContainText('[cancelled]');
  await expect(stopButton).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Ejecutar' })).toBeEnabled();

  const cancelCalls = await page.evaluate(
    () => ((globalThis as any).__cancelCalls ?? []) as { queryId: string; found: boolean }[]
  );
  expect(cancelCalls.length).toBeGreaterThan(0);
  expect(cancelCalls.at(-1)?.found).toBe(true);
});
