import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, openApp, runQuery } from './helpers';

async function openCollection(page: Page) {
  await page.getByRole('button', { name: 'Conectar a Documentos' }).click();
  await expect(page.getByRole('button', { name: 'Conectar a Documentos' })).toHaveAttribute(
    'aria-current',
    'true'
  );
  await page.getByRole('treeitem', { name: 'shop.pedidos', exact: true }).click();
  await expect(page.getByRole('toolbar', { name: 'Edición de filas' })).toContainText(
    'Colección shop.pedidos'
  );
}

test('el editor MongoDB muestra ayuda y plantillas al abrir una colección', async ({ page }) => {
  await openApp(page, { mock: { mongo: true } });
  await openCollection(page);

  const help = page.locator('details').filter({ hasText: 'Ayuda de MongoDB' });
  await expect(help).toHaveAttribute('open', '');
  await expect(help).toContainText('Haz clic en una operación para insertar su plantilla JSON');
  const editor = page.locator('.cm-content');
  await expect(editor).toContainText('"operation": "find",');
  await expect(editor).toContainText('"collection": "pedidos",');

  for (const operation of [
    'find',
    'aggregate',
    'countDocuments',
    'distinct',
    'insertOne',
    'updateMany',
    'deleteMany'
  ]) {
    await expect(help.getByRole('button', { name: operation, exact: true })).toBeVisible();
  }

  await expectAccessible(page, 'ayuda MongoDB en el editor');

  await help.getByRole('button', { name: 'aggregate', exact: true }).click();
  await expect(editor).toContainText('"operation": "aggregate",');
  await expect(editor).toContainText('"pipeline"');
  await expect(editor).not.toContainText('"operation": "find",');
  await expect(editor).toBeFocused();

  await help.locator('summary').click();
  await expect(help).not.toHaveAttribute('open', '');
});

test('ejecuta agregaciones, conteo, distintas y escrituras MongoDB con resultados claros', async ({
  page
}) => {
  await openApp(page, { mock: { mongo: true } });
  await openCollection(page);
  const results = page.getByRole('region', { name: 'Resultados' });

  await runQuery(
    page,
    JSON.stringify({
      operation: 'aggregate',
      database: 'shop',
      collection: 'pedidos',
      pipeline: [
        { $match: { estado: 'pendiente' } },
        { $group: { _id: '$estado', total: { $sum: '$total' }, n: { $sum: 1 } } }
      ]
    })
  );
  await expect(results.getByText('"pendiente"', { exact: true })).toBeVisible();
  await expect(results.getByText('12.5', { exact: true })).toBeVisible();
  await expect(results.getByRole('toolbar', { name: 'Edición de filas' })).toHaveCount(0);
  await expectAccessible(page, 'resultado de agregación MongoDB');

  await runQuery(
    page,
    JSON.stringify({
      operation: 'countDocuments',
      database: 'shop',
      collection: 'pedidos',
      filter: { total: { $gte: 15 } }
    })
  );
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(grid.getByRole('columnheader', { name: 'count' })).toBeVisible();
  await expect(grid.getByRole('gridcell', { name: '1', exact: true })).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({
      operation: 'distinct',
      database: 'shop',
      collection: 'pedidos',
      field: 'estado'
    })
  );
  await expect(grid.getByRole('columnheader', { name: 'estado' })).toBeVisible();
  await expect(grid.getByRole('gridcell', { name: 'pendiente', exact: true })).toBeVisible();
  await expect(grid.getByRole('gridcell', { name: 'NULL', exact: true })).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({
      operation: 'insertOne',
      database: 'shop',
      collection: 'pedidos',
      document: { cliente: 'Marta', total: 30, estado: 'pagado' }
    })
  );
  await expect(results.getByText('Sin filas. Filas afectadas: 1.')).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({
      operation: 'find',
      database: 'shop',
      collection: 'pedidos',
      filter: { cliente: 'Marta' }
    })
  );
  await expect(results.getByText('"Marta"', { exact: true })).toBeVisible();
  await expect(results.getByRole('toolbar', { name: 'Edición de filas' })).toContainText(
    'Colección shop.pedidos'
  );
  await expect(results.getByRole('button', { name: 'Editar documento', exact: true })).toHaveCount(1);

  await runQuery(
    page,
    JSON.stringify({
      operation: 'updateMany',
      database: 'shop',
      collection: 'pedidos',
      filter: { cliente: 'Marta' },
      update: { $set: { estado: 'enviado' }, $inc: { total: 5 } }
    })
  );
  await expect(results.getByText('Sin filas. Filas afectadas: 1.')).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({
      operation: 'find',
      database: 'shop',
      collection: 'pedidos',
      filter: { cliente: 'Marta' }
    })
  );
  await expect(results.getByText('"enviado"', { exact: true })).toBeVisible();
  await expect(results.getByText('35', { exact: true })).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({
      operation: 'deleteMany',
      database: 'shop',
      collection: 'pedidos',
      filter: { cliente: 'Marta' }
    })
  );
  await expect(results.getByText('Sin filas. Filas afectadas: 1.')).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({ operation: 'countDocuments', database: 'shop', collection: 'pedidos' })
  );
  await expect(grid.getByRole('gridcell', { name: '2', exact: true })).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({
      operation: 'insertOne',
      database: 'otras',
      collection: 'pedidos',
      document: { cliente: 'Otra', total: 1 }
    })
  );
  await expect(results.getByText('Sin filas. Filas afectadas: 1.')).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({ operation: 'find', database: 'otras', collection: 'pedidos' })
  );
  await expect(results.getByText('"Otra"', { exact: true })).toBeVisible();
  await expect(results.getByRole('toolbar', { name: 'Edición de filas' })).toContainText(
    'Colección otras.pedidos'
  );

  await runQuery(
    page,
    JSON.stringify({ operation: 'countDocuments', database: 'shop', collection: 'pedidos' })
  );
  await expect(grid.getByRole('gridcell', { name: '2', exact: true })).toBeVisible();

  await runQuery(
    page,
    JSON.stringify({ operation: 'deleteMany', database: 'otras', collection: 'pedidos', filter: {} })
  );
  await expect(results.getByText('Sin filas. Filas afectadas: 1.')).toBeVisible();

  await runQuery(page, JSON.stringify({ operation: 'find', database: 'shop' }));
  await expect(page.getByRole('alert').last()).toContainText('Indica "collection" en la consulta.');

  await runQuery(
    page,
    JSON.stringify({
      operation: 'updateMany',
      database: 'shop',
      collection: 'pedidos',
      update: { estado: 'pagado' }
    })
  );
  await expect(page.getByRole('alert').last()).toContainText(
    'La actualización debe usar operadores como $set, $inc o $unset.'
  );
});
