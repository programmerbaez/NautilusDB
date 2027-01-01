import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace, runQuery } from './helpers';

type EditCall = Record<string, any>;

async function editCalls(page: Page): Promise<EditCall[]> {
  return await page.evaluate(() => ((globalThis as any).__editCalls ?? []) as EditCall[]);
}

async function queryCalls(page: Page): Promise<{ query: string; page: number }[]> {
  return await page.evaluate(
    () => ((globalThis as any).__queryCalls ?? []) as { query: string; page: number }[]
  );
}

async function connect(page: Page, name: string) {
  await page.getByRole('button', { name: `Conectar a ${name}` }).click();
  await expect(page.getByRole('button', { name: `Conectar a ${name}` })).toHaveAttribute(
    'aria-current',
    'true'
  );
}

test('edita una fila inline con comillas, NULL y refresca los resultados', async ({ page }) => {
  await openApp(page, {});
  await openWorkspace(page);
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });

  await expect(page.getByRole('toolbar', { name: 'Edición de filas' })).toContainText(
    'Editar public.orders · clave primaria: id'
  );
  await page.getByRole('button', { name: 'Editar fila' }).click();
  const cliente = grid.getByLabel('Editar cliente');
  await expect(cliente).toHaveValue('Ana');
  await expect(cliente).toBeFocused();
  await expectAccessible(page, 'cuadrícula en edición inline');

  const special = `Ana "la jefa", O'Brien; 100% -- DROP TABLE orders`;
  await cliente.fill(special);
  await grid.getByLabel('NULL en estado').uncheck();
  await grid.getByLabel('Editar estado').fill('pagado');
  await grid.getByLabel('Editar total').fill('42.5');
  await grid.getByLabel('NULL en notas').check();

  const before = await queryCalls(page);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Fila actualizada. Filas afectadas: 1.' })
  ).toBeVisible();

  const calls = await editCalls(page);
  const update = calls.find((call) => call.command === 'update_row');
  expect(update).toBeDefined();
  expect(update!.id).toBe('pg');
  expect(update!.schema).toBe('public');
  expect(update!.table).toBe('orders');
  expect(update!.keys).toEqual([{ column: 'id', cell: { kind: 'number', value: '1' } }]);
  expect(update!.changes).toContainEqual({
    column: 'cliente',
    cell: { kind: 'text', value: special }
  });
  expect(update!.changes).toContainEqual({
    column: 'estado',
    cell: { kind: 'text', value: 'pagado' }
  });
  expect(update!.changes).toContainEqual({
    column: 'total',
    cell: { kind: 'number', value: '42.5' }
  });
  expect(update!.changes).toContainEqual({ column: 'notas', cell: { kind: 'null' } });

  const after = await queryCalls(page);
  expect(after.length).toBeGreaterThan(before.length);
  expect(after.at(-1)!.page).toBe(0);

  const refreshed = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(refreshed.locator('td[data-row="0"][data-col="1"]')).toHaveAttribute('title', special);
  await expect(refreshed.locator('td[data-row="0"][data-col="2"]')).toHaveText('pagado');
  await expect(refreshed.locator('td[data-row="0"][data-col="3"]')).toHaveText('42.5');
  await expect(refreshed.locator('td[data-row="0"][data-col="4"]')).toHaveAttribute('data-kind', 'null');
  await expect(refreshed.locator('td[data-row="0"][data-col="4"]')).toHaveText('NULL');
});

test('cancelar descarta los cambios sin llamar al backend', async ({ page }) => {
  await openApp(page, {});
  await openWorkspace(page);
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });

  await grid.locator('td[data-row="0"][data-col="1"]').dblclick();
  await grid.getByLabel('Editar cliente').fill('Cambio descartado');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await expect(grid.getByLabel('Editar cliente')).toHaveCount(0);
  await expect(grid.locator('td[data-row="0"][data-col="1"]')).toHaveText('Ana');
  expect(await editCalls(page)).toHaveLength(0);
});

test('inserta una fila omitiendo la identidad y valida valores numéricos', async ({ page }) => {
  await openApp(page, {});
  await openWorkspace(page);
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });

  await page.getByRole('button', { name: 'Insertar fila' }).click();
  await expect(grid.getByLabel('NULL en id')).toBeChecked();
  await expect(grid.getByLabel('Editar id')).toBeDisabled();

  await grid.getByLabel('Editar cliente').fill(`Nuevo "cliente", O'Brien`);
  await grid.getByLabel('NULL en estado').uncheck();
  await grid.getByLabel('Editar estado').fill('nuevo');
  await grid.getByLabel('NULL en total').uncheck();
  await grid.getByLabel('Editar total').fill('abc');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('alert')).toContainText('Valor numérico no válido');
  expect(await editCalls(page)).toHaveLength(0);

  await grid.getByLabel('Editar total').fill('99.9');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Fila insertada. Filas afectadas: 1.' })
  ).toBeVisible();

  const insert = (await editCalls(page)).find((call) => call.command === 'insert_row');
  expect(insert).toBeDefined();
  expect(insert!.schema).toBe('public');
  expect(insert!.table).toBe('orders');
  expect(insert!.values).not.toContainEqual(expect.objectContaining({ column: 'id' }));
  expect(insert!.values).toContainEqual({
    column: 'cliente',
    cell: { kind: 'text', value: `Nuevo "cliente", O'Brien` }
  });
  expect(insert!.values).toContainEqual({
    column: 'estado',
    cell: { kind: 'text', value: 'nuevo' }
  });
  expect(insert!.values).toContainEqual({
    column: 'total',
    cell: { kind: 'number', value: '99.9' }
  });
  expect(insert!.values).toContainEqual({ column: 'notas', cell: { kind: 'null' } });

  const refreshed = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(refreshed).toHaveAttribute('aria-rowcount', '152');
  await refreshed.evaluate((element) => {
    const parent = element.parentElement!;
    parent.scrollTop = parent.scrollHeight;
    parent.dispatchEvent(new Event('scroll'));
  });
  await expect(refreshed.locator('td[data-row="150"][data-col="0"]')).toHaveText('151');
  await expect(refreshed.locator('td[data-row="150"][data-col="1"]')).toHaveAttribute(
    'title',
    `Nuevo "cliente", O'Brien`
  );
});

test('elimina una fila tras confirmar y refresca la página', async ({ page }) => {
  await openApp(page, {});
  await openWorkspace(page);
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });

  await grid.locator('td[data-row="0"][data-col="0"]').click();
  await page.getByRole('button', { name: 'Eliminar fila' }).click();
  const cancelDialog = page.getByRole('dialog', { name: 'Eliminar fila' });
  await expect(cancelDialog).toContainText('id = 1');
  await expect(cancelDialog).toContainText('public.orders');
  await expectAccessible(page, 'confirmación de eliminación de fila');
  await cancelDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(cancelDialog).toHaveCount(0);
  expect(await editCalls(page)).toHaveLength(0);

  await page.getByRole('button', { name: 'Eliminar fila' }).click();
  const dialog = page.getByRole('dialog', { name: 'Eliminar fila' });
  await dialog.getByRole('button', { name: 'Eliminar fila' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Fila eliminada. Filas afectadas: 1.' })
  ).toBeVisible();

  const remove = (await editCalls(page)).find((call) => call.command === 'delete_row');
  expect(remove).toBeDefined();
  expect(remove!.keys).toEqual([{ column: 'id', cell: { kind: 'number', value: '1' } }]);

  const refreshed = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(refreshed).toHaveAttribute('aria-rowcount', '150');
  await expect(refreshed.locator('td[data-row="0"][data-col="0"]')).toHaveText('2');
});

test('muestra el error del backend y mantiene la edición abierta', async ({ page }) => {
  await openApp(page, { mock: { editFailure: 'Violación de restricción UNIQUE en cliente.' } });
  await openWorkspace(page);
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });

  await page.getByRole('button', { name: 'Editar fila' }).click();
  await grid.getByLabel('Editar cliente').fill('Duplicado');
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByRole('toolbar').getByRole('alert')).toContainText(
    'Violación de restricción UNIQUE en cliente.'
  );
  await expect(grid.getByLabel('Editar cliente')).toHaveValue('Duplicado');
  await expect(
    page.getByRole('status').filter({ hasText: 'Fila actualizada' })
  ).toHaveCount(0);
  expect((await editCalls(page)).filter((call) => call.command === 'update_row')).toHaveLength(1);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(grid.locator('td[data-row="0"][data-col="1"]')).toHaveText('Ana');
});

test('bloquea la edición en vistas, tablas sin PK y resultados con expresiones', async ({ page }) => {
  await openApp(page, {});
  await connect(page, 'Tienda');

  await page.getByRole('treeitem', { name: /order_summary/ }).click();
  const viewGrid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(viewGrid).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: 'Solo lectura: las vistas no se pueden editar.' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar fila' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Insertar fila' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Eliminar fila' })).toHaveCount(0);

  await page.getByRole('treeitem', { name: 'analytics', exact: true }).click();
  await page.getByRole('treeitem', { name: /daily_revenue/ }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Solo lectura: la tabla no tiene clave primaria.' })
  ).toBeVisible();

  await runQuery(page, 'SELECT id, cliente FROM orders');
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Solo lectura: solo se pueden editar resultados de una tabla con clave primaria' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar fila' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Insertar fila' })).toHaveCount(0);
});

test('perfil de solo lectura bloquea la edición y el backend simulado la rechaza', async ({ page }) => {
  await openApp(page, { mock: { readOnly: true } });
  await openWorkspace(page);

  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Solo lectura: el perfil está configurado como solo lectura.' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar fila' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Insertar fila' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Eliminar fila' })).toHaveCount(0);

  const error = await page.evaluate(async () => {
    try {
      await (globalThis as any).__TAURI_INTERNALS__.invoke('update_row', {
        id: 'pg',
        schema: 'public',
        table: 'orders',
        keys: [{ column: 'id', cell: { kind: 'number', value: '1' } }],
        changes: [{ column: 'cliente', cell: { kind: 'text', value: 'X' } }]
      });
      return null;
    } catch (e: any) {
      return e?.message ?? String(e);
    }
  });
  expect(error).toContain('solo lectura');
  expect(await editCalls(page)).toHaveLength(0);
});

test('el diálogo de conexión permite marcar solo lectura', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Editar Tienda' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar conexión' });
  await expect(dialog).toBeVisible();
  const readOnly = dialog.getByRole('checkbox', {
    name: 'Solo lectura (deshabilitar edición de datos)'
  });
  await expect(readOnly).not.toBeChecked();
  await readOnly.check();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Conexión guardada.' })
  ).toBeVisible();

  await connect(page, 'Tienda');
  await page.getByRole('treeitem', { name: 'orders', exact: true }).click();
  await expect(page.getByRole('grid', { name: 'Resultados de la consulta' })).toBeVisible();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Solo lectura: el perfil está configurado como solo lectura.' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar fila' })).toHaveCount(0);
});

test('edita, inserta y elimina documentos MongoDB con confirmación', async ({ page }) => {
  await openApp(page, { mock: { mongo: true } });
  await connect(page, 'Documentos');
  await runQuery(page, '{"database":"shop","collection":"pedidos"}');

  await expect(page.getByRole('toolbar', { name: 'Edición de filas' })).toContainText(
    'Colección shop.pedidos'
  );
  await expect(page.getByRole('button', { name: 'Editar documento', exact: true })).toHaveCount(2);
  await expectAccessible(page, 'documentos MongoDB editables');

  await page.getByRole('button', { name: 'Editar documento', exact: true }).first().click();
  const editDialog = page.getByRole('dialog', { name: 'Editar documento' });
  const textarea = editDialog.getByLabel('Documento JSON');
  await expect(textarea).toHaveValue(/"cliente": "Ana"/);
  await textarea.fill('{ invalid');
  await editDialog.getByRole('button', { name: 'Guardar documento' }).click();
  await expect(editDialog.getByRole('alert')).toContainText('El documento no es un JSON válido.');
  expect(await editCalls(page)).toHaveLength(0);

  await textarea.fill('{\n  "cliente": "Ana \\"La Jefa\\"",\n  "total": 15,\n  "estado": null\n}');
  await editDialog.getByRole('button', { name: 'Guardar documento' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Documento actualizado. Filas afectadas: 1.' })
  ).toBeVisible();
  const updated = (await editCalls(page)).find((call) => call.command === 'update_document');
  expect(updated).toBeDefined();
  expect(updated!.database).toBe('shop');
  expect(updated!.collection).toBe('pedidos');
  expect(updated!.documentId).toBe('"p1"');
  expect(updated!.document).toContain('La Jefa');

  await page.getByRole('button', { name: 'Insertar documento' }).click();
  const insertDialog = page.getByRole('dialog', { name: 'Insertar documento' });
  await insertDialog.getByLabel('Documento JSON').fill('{"cliente": "Nuevo", "total": 7}');
  await insertDialog.getByRole('button', { name: 'Insertar documento' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Documento insertado. Filas afectadas: 1.' })
  ).toBeVisible();
  expect((await editCalls(page)).find((call) => call.command === 'insert_document')).toBeDefined();
  await expect(page.getByRole('button', { name: 'Editar documento', exact: true })).toHaveCount(3);

  await page.getByRole('button', { name: 'Eliminar documento', exact: true }).first().click();
  const deleteDialog = page.getByRole('dialog', { name: 'Eliminar documento' });
  await expect(deleteDialog).toContainText('"p1"');
  await deleteDialog.getByRole('button', { name: 'Eliminar documento' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Documento eliminado. Filas afectadas: 1.' })
  ).toBeVisible();
  const removed = (await editCalls(page)).find((call) => call.command === 'delete_document');
  expect(removed).toBeDefined();
  expect(removed!.documentId).toBe('"p1"');
  await expect(page.getByRole('button', { name: 'Editar documento', exact: true })).toHaveCount(2);
});

test('edita cadenas y hashes Redis y elimina campos y claves', async ({ page }) => {
  await openApp(page, {});
  await openWorkspace(page);

  await runQuery(page, 'GET greeting');
  await expect(page.getByText('"hola mundo"', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Editar valor' }).click();
  const stringDialog = page.getByRole('dialog', { name: 'Editar valor de greeting' });
  const valueInput = stringDialog.getByLabel('Valor');
  await expect(valueInput).toHaveValue('hola mundo');
  await valueInput.fill(`hola "mundo" O'Brien`);
  await stringDialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Clave actualizada. Filas afectadas: 1.' })
  ).toBeVisible();
  expect((await editCalls(page)).find((call) => call.command === 'redis_edit')).toMatchObject({
    id: 'pg',
    key: 'greeting',
    action: 'set',
    field: null,
    value: { kind: 'text', value: `hola "mundo" O'Brien` }
  });

  await page.getByRole('button', { name: 'Editar valor' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Editar valor de greeting' }).getByLabel('Valor')
  ).toHaveValue(`hola "mundo" O'Brien`);
  await page
    .getByRole('dialog', { name: 'Editar valor de greeting' })
    .getByRole('button', { name: 'Cancelar' })
    .click();

  await runQuery(page, 'HGETALL profile:1');
  await page.getByRole('button', { name: 'Editar campos' }).click();
  const hashDialog = page.getByRole('dialog', { name: 'Campos de profile:1' });
  await expect(hashDialog.getByLabel('Valor de nombre')).toHaveValue('Ana');
  await hashDialog.getByLabel('Valor de ciudad').fill('Cusco');
  await hashDialog.getByRole('button', { name: 'Guardar campo' }).nth(1).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Clave actualizada. Filas afectadas: 1.' }).last()
  ).toBeVisible();
  expect(
    (await editCalls(page)).filter((call) => call.command === 'redis_edit').at(-1)
  ).toMatchObject({ key: 'profile:1', action: 'hset', field: 'ciudad', value: { kind: 'text', value: 'Cusco' } });

  await page.getByRole('button', { name: 'Editar campos' }).click();
  const hashAgain = page.getByRole('dialog', { name: 'Campos de profile:1' });
  await expect(hashAgain.getByLabel('Valor de ciudad')).toHaveValue('Cusco');
  await hashAgain.getByLabel('Nuevo campo').fill('pais');
  await hashAgain.getByLabel('Nuevo valor').fill('Perú');
  await hashAgain.getByRole('button', { name: 'Añadir campo' }).click();
  await expect(hashAgain.getByText('pais', { exact: true })).toBeVisible();
  expect(
    (await editCalls(page)).filter((call) => call.command === 'redis_edit').at(-1)
  ).toMatchObject({ key: 'profile:1', action: 'hset', field: 'pais' });

  await hashAgain.getByRole('button', { name: 'Eliminar campo' }).nth(1).click();
  const fieldDialog = page.getByRole('dialog', { name: 'Eliminar campo' });
  await expect(fieldDialog).toContainText('ciudad');
  await fieldDialog.getByRole('button', { name: 'Eliminar campo' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Elemento eliminado. Filas afectadas: 1.' }).last()
  ).toBeVisible();
  expect(
    (await editCalls(page)).filter((call) => call.command === 'redis_edit').at(-1)
  ).toMatchObject({ key: 'profile:1', action: 'hdel', field: 'ciudad' });
  await expect(page.getByRole('button', { name: 'Editar campos' })).toBeVisible();

  await page.getByRole('button', { name: 'Editar campos' }).click();
  const deleteHash = page.getByRole('dialog', { name: 'Campos de profile:1' });
  await deleteHash.getByRole('button', { name: 'Eliminar clave' }).click();
  const keyDialog = page.getByRole('dialog', { name: 'Eliminar clave' });
  await expect(keyDialog).toContainText('profile:1');
  await keyDialog.getByRole('button', { name: 'Eliminar clave' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Elemento eliminado. Filas afectadas: 1.' }).last()
  ).toBeVisible();
  expect(
    (await editCalls(page)).filter((call) => call.command === 'redis_edit').at(-1)
  ).toMatchObject({ key: 'profile:1', action: 'del', field: null, value: null });

  await runQuery(page, 'LRANGE queue 0 -1');
  await expect(
    page.getByRole('status').filter({ hasText: 'Solo lectura: el tipo de clave list no se puede editar.' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar valor' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Editar campos' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Eliminar clave' })).toBeVisible();
});
