import { expect, test } from '@playwright/test';
import { openApp, runQuery } from './helpers';

async function openRedis(page: import('@playwright/test').Page) {
  await openApp(page);
  await page.getByRole('button', { name: 'Conectar a Caché' }).click();
  await expect(page.getByRole('button', { name: 'Conectar a Caché' })).toHaveAttribute(
    'aria-current',
    'true'
  );
  await expect(page.getByRole('treeitem', { name: 'cache:item:0', exact: true })).toBeVisible();
}

function scanCalls(page: import('@playwright/test').Page) {
  return page.evaluate(
    () => ((globalThis as any).__redisScanCalls ?? []) as Record<string, any>[]
  );
}

function queryCalls(page: import('@playwright/test').Page) {
  return page.evaluate(() => ((globalThis as any).__queryCalls ?? []) as { query: string }[]);
}

test('catálogo Redis pagina todas las claves y busca de forma incremental', async ({ page }) => {
  await openRedis(page);
  const sidebar = page.locator('aside');
  await expect(sidebar.getByText('200 claves cargadas')).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'Cargar más claves' })).toBeVisible();
  await expect(sidebar).not.toContainText('mostrando 500');
  await expect(sidebar).not.toContainText('corte');

  await sidebar.getByRole('button', { name: 'Cargar más claves' }).click();
  await expect(sidebar.getByText('400 claves cargadas')).toBeVisible();
  await sidebar.getByRole('button', { name: 'Cargar más claves' }).click();
  await expect(sidebar.getByText('527 claves cargadas')).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'Cargar más claves' })).toHaveCount(0);
  await expect(sidebar.getByRole('treeitem', { name: 'greeting', exact: true })).toBeVisible();

  const calls = await scanCalls(page);
  expect(calls.map((call) => call.cursor)).toEqual(['0', '200', '400']);
  expect(calls.every((call) => call.database === 0)).toBe(true);

  const filter = page.getByLabel('Filtrar objetos');
  await filter.fill('profile');
  await expect(sidebar.getByRole('treeitem', { name: 'profile:1', exact: true })).toBeVisible();
  await expect(sidebar.getByRole('treeitem', { name: 'greeting', exact: true })).toHaveCount(0);
  await expect(sidebar.getByText('1 claves cargadas')).toBeVisible();
  const searched = await scanCalls(page);
  expect(searched.at(-1)).toMatchObject({ search: 'profile', cursor: '0', database: 0 });

  await filter.fill('no-existe');
  await expect(sidebar.getByText('Nada coincide con el filtro.')).toBeVisible();
  await filter.fill('greeting');
  await expect(sidebar.getByRole('treeitem', { name: 'greeting', exact: true })).toBeVisible();
});

test('cada tipo de clave Redis se visualiza con su formato', async ({ page }) => {
  await openRedis(page);
  await page.getByRole('treeitem', { name: 'cache:item:0', exact: true }).click();
  await expect(page.getByText('"valor 0"', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar valor' })).toBeVisible();

  await page.getByLabel('Filtrar objetos').fill('profile:1');
  const profileKey = page.getByRole('treeitem', { name: 'profile:1', exact: true });
  await expect(profileKey).toBeVisible();
  await profileKey.click();
  const hashTable = page.getByRole('table', { name: 'Contenido de profile:1' });
  await expect(hashTable).toBeVisible();
  await expect(hashTable.getByRole('columnheader')).toHaveText(['Campo', 'Valor']);
  await expect(hashTable.getByRole('cell')).toHaveText(['nombre', 'Ana', 'ciudad', 'Lima']);

  await runQuery(page, 'LRANGE queue 0 -1');
  const listTable = page.getByRole('table', { name: 'Contenido de queue' });
  await expect(listTable.getByRole('columnheader')).toHaveText(['Índice', 'Valor']);
  await expect(listTable.getByRole('cell')).toHaveText(['0', 'uno', '1', 'dos']);
  await expect(
    page.getByRole('status').filter({ hasText: 'Solo lectura: el tipo de clave list no se puede editar.' })
  ).toBeVisible();

  await runQuery(page, 'SMEMBERS tags');
  const setTable = page.getByRole('table', { name: 'Contenido de tags' });
  await expect(setTable.getByRole('columnheader')).toHaveText(['Miembro']);
  await expect(setTable.getByRole('cell')).toHaveText(['web', 'movil', 'api']);

  await runQuery(page, 'ZRANGE ranking 0 -1 WITHSCORES');
  const zsetTable = page.getByRole('table', { name: 'Contenido de ranking' });
  await expect(zsetTable.getByRole('columnheader')).toHaveText(['Miembro', 'Puntuación']);
  await expect(zsetTable.getByRole('cell')).toHaveText(['ana', '10', 'marta', '15', 'luis', '20']);

  await runQuery(page, 'XRANGE events - + COUNT 100');
  const streamTable = page.getByRole('table', { name: 'Contenido de events' });
  await expect(streamTable.getByRole('columnheader')).toHaveText(['ID de entrada', 'Campos']);
  await expect(streamTable.getByRole('cell').filter({ hasText: '1-0' })).toHaveCount(1);
  await expect(streamTable.getByText('tipo = pedido', { exact: true })).toBeVisible();
  await expect(streamTable.getByText('total = 10', { exact: true })).toBeVisible();
  await expect(streamTable.getByText('tipo = pago', { exact: true })).toBeVisible();

  await runQuery(page, 'GET greeting');
  await expect(page.getByText('"hola mundo"', { exact: true })).toBeVisible();
});

test('cambiar de base Redis usa SELECT en el backend y recarga el catálogo', async ({ page }) => {
  await openRedis(page);
  await page.getByRole('treeitem', { name: 'cache:item:0', exact: true }).click();
  await expect(page.getByText('"valor 0"', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Base de datos: db 0' }).click();
  await page.getByRole('option', { name: 'db 1', exact: true }).click();

  await expect(
    page.getByRole('status').filter({ hasText: 'Base de datos cambiada a db 1.' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Base de datos: db 1' })).toBeVisible();
  const selections = await page.evaluate(
    () => ((globalThis as any).__redisSelectCalls ?? []) as Record<string, any>[]
  );
  expect(selections).toEqual([{ id: 'redis', db: 1 }]);
  await expect(page.getByRole('treeitem', { name: 'db1:clave', exact: true })).toBeVisible();
  await expect(page.getByRole('treeitem', { name: 'cache:item:0', exact: true })).toHaveCount(0);
  await expect(page.locator('aside').getByText('3 claves cargadas')).toBeVisible();
  expect((await scanCalls(page)).at(-1)).toMatchObject({ database: 1, cursor: '0' });

  await runQuery(page, 'GET "db1:clave"');
  await expect(page.getByText('"uno"', { exact: true })).toBeVisible();
  const calls = await queryCalls(page);
  expect(calls.some((call) => /^\s*SELECT\b/i.test(call.query))).toBe(false);
  expect(calls.some((call) => /GET "db1:clave"/.test(call.query))).toBe(true);
});

test('escritura Redis pide confirmación opcional y rechaza comandos bloqueantes', async ({ page }) => {
  await openRedis(page);
  await page.getByRole('treeitem', { name: 'cache:item:0', exact: true }).click();
  await expect(page.getByText('"valor 0"', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    (globalThis as any).__queryCalls = [];
  });

  await runQuery(page, 'SET greeting "adiós"');
  const dialog = page.getByRole('dialog', { name: 'Confirmar comando de escritura' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('El comando SET puede modificar o eliminar datos en Redis.');
  await expect(dialog).toContainText('SET greeting "adiós"');
  expect((await queryCalls(page)).filter((call) => call.query.startsWith('SET'))).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await queryCalls(page)).filter((call) => call.query.startsWith('SET'))).toHaveLength(0);

  await runQuery(page, 'SET greeting "adiós"');
  await page
    .getByRole('dialog', { name: 'Confirmar comando de escritura' })
    .getByRole('button', { name: 'Confirmar' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Confirmar comando de escritura' })).toHaveCount(0);
  await expect
    .poll(async () => (await queryCalls(page)).filter((call) => call.query === 'SET greeting "adiós"'))
    .toHaveLength(1);

  await runQuery(page, 'GET greeting');
  await expect(page.getByText('"adiós"', { exact: true })).toBeVisible();

  const beforeBlocked = (await queryCalls(page)).length;
  await runQuery(page, 'BLPOP queue 0');
  await expect(
    page.getByRole('alert').filter({ hasText: 'BLPOP no está permitido en el editor.' }).last()
  ).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Confirmar comando de escritura' })).toHaveCount(0);
  await runQuery(page, 'SELECT 1');
  await expect(
    page.getByRole('alert').filter({ hasText: 'SELECT no está permitido en el editor.' }).last()
  ).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Confirmar comando de escritura' })).toHaveCount(0);
  expect((await queryCalls(page)).length).toBe(beforeBlocked);

  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  await settings.getByRole('checkbox', { name: 'Confirmar sentencias destructivas' }).uncheck();
  await settings.getByRole('button', { name: 'Cerrar' }).click();
  await expect(settings).toHaveCount(0);

  await runQuery(page, 'SET greeting "directo"');
  await expect(page.getByRole('dialog', { name: 'Confirmar comando de escritura' })).toHaveCount(0);
  await expect
    .poll(async () => (await queryCalls(page)).filter((call) => call.query === 'SET greeting "directo"'))
    .toHaveLength(1);
  await runQuery(page, 'GET greeting');
  await expect(page.getByText('"directo"', { exact: true })).toBeVisible();
});

test('el editor Redis muestra ayuda y ejemplos que reemplazan la consulta', async ({ page }) => {
  await openRedis(page);
  await page.getByRole('treeitem', { name: 'cache:item:0', exact: true }).click();
  await expect(page.getByText('"valor 0"', { exact: true })).toBeVisible();

  await expect(page.getByText('Ayuda de comandos Redis', { exact: true })).toBeVisible();
  await page.getByText('Ayuda de comandos Redis', { exact: true }).click();
  await expect(page.getByText('Haz clic en un ejemplo para insertarlo en el editor.')).toBeVisible();
  for (const example of [
    'GET "clave"',
    'HGETALL "hash"',
    'LRANGE "lista" 0 -1',
    'ZRANGE "ranking" 0 -1 WITHSCORES',
    'XRANGE "eventos" - + COUNT 100'
  ]) {
    await expect(page.getByRole('button', { name: example, exact: true })).toBeVisible();
  }

  await page.getByRole('button', { name: 'HGETALL "hash"', exact: true }).click();
  const editor = page.locator('.cm-content');
  await expect(editor).toContainText('HGETALL "hash"');
  await expect(editor).toBeFocused();

  await page.getByRole('button', { name: 'ZRANGE "ranking" 0 -1 WITHSCORES', exact: true }).click();
  await expect(editor).toContainText('ZRANGE "ranking" 0 -1 WITHSCORES');
  await expect(editor).not.toContainText('HGETALL "hash"');
});
