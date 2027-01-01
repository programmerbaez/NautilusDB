import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, openApp } from './helpers';

type ListObjectsCall = { id: string; schema: string | null };
type DescribeObjectCall = { id: string; schema: string; name: string };

function listObjectsCalls(page: Page) {
  return page.evaluate(
    () => ((globalThis as any).__listObjectsCalls ?? []) as ListObjectsCall[]
  );
}

function describeObjectCalls(page: Page) {
  return page.evaluate(
    () => ((globalThis as any).__describeObjectCalls ?? []) as DescribeObjectCall[]
  );
}

async function connect(page: Page, name: string) {
  await page.getByRole('button', { name: `Conectar a ${name}` }).click();
  await expect(page.getByRole('button', { name: `Conectar a ${name}` })).toHaveAttribute(
    'aria-current',
    'true'
  );
}

function nodeCount(node: ReturnType<Page['getByRole']>) {
  return node.locator('span[aria-hidden="true"]').last();
}

test('muestra el árbol PostgreSQL con carga diferida, columnas y detalle de índices y DDL', async ({
  page
}) => {
  await openApp(page, {});
  await connect(page, 'Tienda');

  const tree = page.getByRole('tree', { name: 'Objetos de Tienda' });
  const publicNode = tree.getByRole('treeitem', { name: 'public', exact: true });
  const analyticsNode = tree.getByRole('treeitem', { name: 'analytics', exact: true });
  await expect(publicNode).toHaveAttribute('aria-expanded', 'true');
  await expect(analyticsNode).toHaveAttribute('aria-expanded', 'false');
  await expect(nodeCount(publicNode)).toHaveText('3');
  await expect(nodeCount(analyticsNode)).toHaveText('1');
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true })).toBeVisible();
  await expect(nodeCount(tree.getByRole('treeitem', { name: 'Tablas', exact: true }))).toHaveText('2');
  await expect(tree.getByRole('treeitem', { name: 'Vistas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'order_summary (vista)', exact: true })).toBeVisible();

  let calls = await listObjectsCalls(page);
  expect(calls).toContainEqual({ id: 'pg', schema: 'public' });
  expect(calls.some((call) => call.id === 'pg' && call.schema === 'analytics')).toBe(false);
  await expect(tree.getByRole('treeitem', { name: 'daily_revenue', exact: true })).toHaveCount(0);

  await analyticsNode.click();
  await expect(analyticsNode).toHaveAttribute('aria-expanded', 'true');
  await expect(tree.getByRole('treeitem', { name: 'daily_revenue', exact: true })).toBeVisible();
  calls = await listObjectsCalls(page);
  expect(calls.filter((call) => call.id === 'pg' && call.schema === 'analytics')).toHaveLength(1);
  expect(calls.some((call) => call.id === 'pg' && call.schema === null)).toBe(false);

  const ordersNode = tree.getByRole('treeitem', { name: 'orders', exact: true });
  await ordersNode.click();
  await expect(ordersNode).toHaveAttribute('aria-expanded', 'true');
  await expect(
    tree.getByRole('treeitem', { name: 'id bigint · PK · NOT NULL', exact: true })
  ).toBeVisible();
  await expect(
    tree.getByRole('treeitem', { name: 'cliente text · FK · NOT NULL', exact: true })
  ).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'estado text', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'total numeric', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'notas text', exact: true })).toBeVisible();
  await expect
    .poll(async () => (await describeObjectCalls(page)).filter((call) => call.name === 'orders'))
    .toHaveLength(1);
  await expectAccessible(page, 'árbol del explorador con columnas');

  await ordersNode.click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Menú de acciones de orders' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Ver estructura' }).click();
  await expect(menu).toHaveCount(0);

  const dialog = page.getByRole('dialog', { name: 'Estructura de public.orders' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('tab', { name: 'Columnas' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  const idRow = dialog.locator('tbody tr').filter({ hasText: 'id' });
  await expect(idRow.getByRole('cell').nth(1)).toHaveText('bigint');
  await expect(idRow.getByRole('cell').nth(2)).toHaveText('No');
  await expect(idRow.getByRole('cell').nth(3)).toHaveText('PK, Identidad');
  const clienteRow = dialog.locator('tbody tr').filter({ hasText: 'cliente' });
  await expect(clienteRow.getByRole('cell').nth(1)).toHaveText('text');
  await expect(clienteRow.getByRole('cell').nth(2)).toHaveText('No');
  await expect(clienteRow.getByRole('cell').nth(3)).toHaveText('FK');
  await expect(clienteRow.getByRole('cell').nth(5)).toHaveText('public.customers.nombre');
  await expect(dialog.getByRole('heading', { name: 'Claves foráneas' })).toBeVisible();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'orders_cliente_fkey' })).toContainText(
    '(cliente) → public.customers(nombre)'
  );

  await dialog.getByRole('tab', { name: 'Índices' }).click();
  await expect(dialog.getByRole('tab', { name: 'Índices' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(dialog.locator('tbody tr').filter({ hasText: 'orders_pkey' })).toContainText(
    'id'
  );
  const indexRow = dialog.locator('tbody tr').filter({ hasText: 'idx_orders_estado' });
  await expect(indexRow.getByRole('cell').nth(1)).toHaveText('estado');
  await expect(indexRow.getByRole('cell').nth(2)).toHaveText('No');
  await expect(indexRow.getByRole('cell').nth(3)).toHaveText('No');
  await expect(indexRow.getByRole('cell').nth(4)).toContainText(
    'CREATE INDEX "idx_orders_estado" ON "public"."orders"'
  );

  await dialog.getByRole('tab', { name: 'DDL' }).click();
  const ddl = dialog.locator('pre');
  await expect(ddl).toContainText('CREATE TABLE "public"."orders"');
  await expect(ddl).toContainText('CONSTRAINT "orders_cliente_fkey" FOREIGN KEY');
  await expect(ddl).toContainText('CREATE INDEX "idx_orders_estado" ON "public"."orders"');

  await dialog.getByRole('tab', { name: 'DDL' }).focus();
  await page.keyboard.press('Home');
  await expect(dialog.getByRole('tab', { name: 'Columnas' })).toBeFocused();
  await expect(dialog.getByRole('tab', { name: 'Columnas' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expectAccessible(page, 'diálogo de estructura del objeto');

  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  await expect(dialog).toHaveCount(0);
});

test('agrupa por esquema o base en los cinco motores', async ({ page }) => {
  await openApp(page, { mock: { mongo: true, mysql: true, sqlite: true } });

  await connect(page, 'Tienda');
  let tree = page.getByRole('tree', { name: 'Objetos de Tienda' });
  await expect(tree.getByRole('treeitem', { name: 'public', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true'
  );
  await expect(tree.getByRole('treeitem', { name: 'analytics', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'orders', exact: true })).toBeVisible();

  await connect(page, 'Documentos');
  tree = page.getByRole('tree', { name: 'Objetos de Documentos' });
  const shopNode = tree.getByRole('treeitem', { name: 'shop', exact: true });
  await expect(shopNode).toHaveAttribute('aria-expanded', 'true');
  await expect(nodeCount(shopNode)).toHaveText('1');
  await expect(tree.getByRole('treeitem', { name: 'Colecciones', exact: true })).toBeVisible();
  await expect(nodeCount(tree.getByRole('treeitem', { name: 'Colecciones', exact: true }))).toHaveText(
    '1'
  );
  await expect(tree.getByRole('treeitem', { name: 'pedidos', exact: true })).toBeVisible();

  await connect(page, 'Facturación');
  tree = page.getByRole('tree', { name: 'Objetos de Facturación' });
  const billingNode = tree.getByRole('treeitem', { name: 'billing', exact: true });
  await expect(billingNode).toHaveAttribute('aria-expanded', 'true');
  await expect(nodeCount(billingNode)).toHaveText('2');
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Vistas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'invoices', exact: true })).toBeVisible();
  await expect(
    tree.getByRole('treeitem', { name: 'pending_balance (vista)', exact: true })
  ).toBeVisible();

  await connect(page, 'Notas');
  tree = page.getByRole('tree', { name: 'Objetos de Notas' });
  const mainNode = tree.getByRole('treeitem', { name: 'main', exact: true });
  await expect(mainNode).toHaveAttribute('aria-expanded', 'true');
  await expect(nodeCount(mainNode)).toHaveText('2');
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Vistas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'notes', exact: true })).toBeVisible();
  await expect(
    tree.getByRole('treeitem', { name: 'notes_summary (vista)', exact: true })
  ).toBeVisible();

  await connect(page, 'Caché');
  tree = page.getByRole('tree', { name: 'Objetos de Caché' });
  const db0Node = tree.getByRole('treeitem', { name: 'db0', exact: true });
  await expect(db0Node).toHaveAttribute('aria-expanded', 'true');
  await expect(nodeCount(db0Node)).toHaveText('200');
  await expect(tree.getByRole('treeitem', { name: 'Claves', exact: true })).toBeVisible();
  await expect(nodeCount(tree.getByRole('treeitem', { name: 'Claves', exact: true }))).toHaveText(
    '200'
  );
  await expect(tree.getByRole('treeitem', { name: 'cache:item:0', exact: true })).toBeVisible();
  await expect(page.locator('aside').getByText('200 claves cargadas')).toBeVisible();
});

test('el filtro busca en esquema, categoría, objeto, columnas e índices sin perder la jerarquía', async ({
  page
}) => {
  await openApp(page, {});
  await connect(page, 'Tienda');

  const tree = page.getByRole('tree', { name: 'Objetos de Tienda' });
  const ordersNode = tree.getByRole('treeitem', { name: 'orders', exact: true });
  await ordersNode.click();
  await expect(
    tree.getByRole('treeitem', { name: 'total numeric', exact: true })
  ).toBeVisible();

  const filter = page.getByLabel('Filtrar objetos');

  await filter.fill('analytics');
  await expect(tree.getByRole('treeitem', { name: 'analytics', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'analytics', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true'
  );
  await expect(tree.getByRole('treeitem', { name: 'daily_revenue', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'public', exact: true })).toHaveCount(0);
  await expect
    .poll(async () => (await listObjectsCalls(page)).filter((call) => call.id === 'pg' && call.schema === null))
    .toHaveLength(1);

  await filter.fill('tablas');
  await expect(tree.getByRole('treeitem', { name: 'public', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'analytics', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true })).toHaveCount(2);
  await expect(tree.getByRole('treeitem', { name: 'orders', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'customers', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'daily_revenue', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Vistas', exact: true })).toHaveCount(0);
  await expect(tree.getByRole('treeitem', { name: 'order_summary (vista)', exact: true })).toHaveCount(0);

  await filter.fill('customers');
  await expect(tree.getByRole('treeitem', { name: 'public', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'customers', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'orders', exact: true })).toHaveCount(0);
  await expect(tree.getByRole('treeitem', { name: 'analytics', exact: true })).toHaveCount(0);

  await filter.fill('numeric');
  await expect(tree.getByRole('treeitem', { name: 'public', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'orders', exact: true })).toBeVisible();
  await expect(
    tree.getByRole('treeitem', { name: 'total numeric', exact: true })
  ).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'customers', exact: true })).toHaveCount(0);

  await filter.fill('idx_orders_estado');
  await expect(tree.getByRole('treeitem', { name: 'public', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'orders', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'analytics', exact: true })).toHaveCount(0);

  await filter.fill('');
  await expect(tree.getByRole('treeitem', { name: 'public', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'orders', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'customers', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Vistas', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'order_summary (vista)', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'analytics', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false'
  );
});

test('acciones contextuales abren consulta, copian nombre calificado, refrescan y muestran estructura', async ({
  page
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page, {});
  await connect(page, 'Tienda');

  const tree = page.getByRole('tree', { name: 'Objetos de Tienda' });
  const ordersNode = tree.getByRole('treeitem', { name: 'orders', exact: true });
  const menu = page.getByRole('menu', { name: 'Menú de acciones de orders' });

  await ordersNode.focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Ver estructura' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Abrir consulta' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Copiar nombre calificado' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: 'Refrescar objeto' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(menu.getByRole('menuitem', { name: 'Ver estructura' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(ordersNode).toBeFocused();

  await ordersNode.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Ver estructura' })).toBeFocused();
  await menu.getByRole('menuitem', { name: 'Abrir consulta' }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator('.cm-content')).toContainText('SELECT * FROM "public"."orders"');
  await expect(page.getByRole('grid', { name: 'Resultados de la consulta' })).toBeVisible();
  await expect(ordersNode).toHaveAttribute('aria-selected', 'true');
  await expect
    .poll(() =>
      page.evaluate(
        () => (((globalThis as any).__queryCalls ?? []) as { query: string }[]).at(-1)?.query ?? ''
      )
    )
    .toContain('"public"."orders"');

  await ordersNode.focus();
  await page.keyboard.press('Shift+F10');
  await menu.getByRole('menuitem', { name: 'Copiar nombre calificado' }).click();
  await expect(menu).toHaveCount(0);
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Nombre calificado copiado: "public"."orders"' })
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('"public"."orders"');
  await expect(ordersNode).toBeFocused();

  const beforeRefresh = (await describeObjectCalls(page)).filter((call) => call.name === 'orders');
  await page.keyboard.press('Shift+F10');
  await menu.getByRole('menuitem', { name: 'Refrescar objeto' }).click();
  await expect(menu).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Objeto orders actualizado.' })
  ).toBeVisible();
  await expect
    .poll(async () => (await describeObjectCalls(page)).filter((call) => call.name === 'orders'))
    .toHaveLength(beforeRefresh.length + 1);
  const refreshCall = (await describeObjectCalls(page)).at(-1);
  expect(refreshCall).toEqual({ id: 'pg', schema: 'public', name: 'orders' });
  await expect(ordersNode).toHaveAttribute('aria-expanded', 'true');
  await expect(
    tree.getByRole('treeitem', { name: 'id bigint · PK · NOT NULL', exact: true })
  ).toBeVisible();
  await expect(ordersNode).toBeFocused();

  await ordersNode.click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'Ver estructura' }).click();
  await expect(page.getByRole('dialog', { name: 'Estructura de public.orders' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('expone metadatos de colecciones MongoDB y claves Redis en árbol y detalle', async ({ page }) => {
  await openApp(page, { mock: { mongo: true } });
  await connect(page, 'Documentos');

  const mongoTree = page.getByRole('tree', { name: 'Objetos de Documentos' });
  const pedidosNode = mongoTree.getByRole('treeitem', { name: 'pedidos', exact: true });
  await pedidosNode.click();
  await expect(
    mongoTree.getByRole('treeitem', { name: '_id objectId · PK · NOT NULL', exact: true })
  ).toBeVisible();
  await expect(mongoTree.getByRole('treeitem', { name: 'cliente string', exact: true })).toBeVisible();
  await expect(mongoTree.getByRole('treeitem', { name: 'total double', exact: true })).toBeVisible();

  await pedidosNode.click({ button: 'right' });
  await page
    .getByRole('menu', { name: 'Menú de acciones de pedidos' })
    .getByRole('menuitem', { name: 'Ver estructura' })
    .click();
  let dialog = page.getByRole('dialog', { name: 'Estructura de shop.pedidos' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: 'Índices' }).click();
  await expect(dialog.locator('tbody tr').filter({ hasText: '_id_' })).toContainText('_id');
  await expect(dialog.locator('tbody tr').filter({ hasText: 'idx_pedidos_cliente' })).toContainText(
    'cliente'
  );
  await dialog.getByRole('tab', { name: 'DDL' }).click();
  await expect(dialog.locator('pre')).toContainText('db.createCollection("pedidos");');
  await expect(dialog.locator('pre')).toContainText('"idx_pedidos_cliente"');
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  await expect(dialog).toHaveCount(0);

  await connect(page, 'Caché');
  await page.getByLabel('Filtrar objetos').fill('greeting');
  const redisTree = page.getByRole('tree', { name: 'Objetos de Caché' });
  const greetingNode = redisTree.getByRole('treeitem', { name: 'greeting', exact: true });
  await expect(greetingNode).toBeVisible();
  await expect(redisTree.getByRole('treeitem', { name: 'db0', exact: true })).toBeVisible();
  await expect(redisTree.getByRole('treeitem', { name: 'Claves', exact: true })).toBeVisible();
  await greetingNode.click();
  await expect(greetingNode).toHaveAttribute('aria-expanded', 'true');
  await expect(
    redisTree.getByRole('treeitem', { name: 'tipo string · NOT NULL', exact: true })
  ).toBeVisible();
  await expect(
    redisTree.getByRole('treeitem', { name: 'ttl sin expiración · NOT NULL', exact: true })
  ).toBeVisible();
  await expect(
    redisTree.getByRole('treeitem', { name: 'tamaño bytes · NOT NULL', exact: true })
  ).toBeVisible();

  await greetingNode.click({ button: 'right' });
  await page
    .getByRole('menu', { name: 'Menú de acciones de greeting' })
    .getByRole('menuitem', { name: 'Ver estructura' })
    .click();
  dialog = page.getByRole('dialog', { name: 'Estructura de db0.greeting' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Tipo: string');
  await expect(dialog.locator('tbody tr').filter({ hasText: 'tipo' })).toContainText('string');
  await dialog.getByRole('tab', { name: 'Índices' }).click();
  await expect(dialog).toContainText('Sin índices.');
  await dialog.getByRole('tab', { name: 'DDL' }).click();
  await expect(dialog.locator('pre')).toContainText('TYPE "greeting" -> string');
  await expect(dialog.locator('pre')).toContainText('BASE db0');
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  await expect(dialog).toHaveCount(0);
});
