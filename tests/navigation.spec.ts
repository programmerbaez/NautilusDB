import { expect, test } from '@playwright/test';
import { openApp } from './helpers';

const lastQuery = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (((globalThis as any).__queryCalls ?? []) as { query: string }[]).at(-1)?.query ?? '');

test('cambiar de base en PostgreSQL actualiza objetos, indicadores y consultas', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();

  const database = page.getByRole('button', { name: 'Base de datos: shop', exact: true });
  await expect(database).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Base: shop · Esquema: public' })).toBeVisible();
  await expect(page.locator('[data-tab-context]')).toHaveText(['shop · public']);

  const tree = page.getByRole('tree', { name: 'Objetos de Tienda' });
  await expect(tree.getByRole('treeitem', { name: 'public', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await tree.getByRole('treeitem', { name: 'orders', exact: true }).click();
  await expect(page.locator('.cm-content')).toContainText('SELECT * FROM "public"."orders"');
  await expect.poll(() => lastQuery(page)).toContain('"public"."orders"');
  await expect(page.getByRole('grid')).toBeVisible();

  await database.click();
  const listbox = page.getByRole('listbox', { name: 'Base de datos' });
  await expect(listbox).toBeVisible();
  await listbox.getByRole('option', { name: 'warehouse', exact: true }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Base de datos cambiada a warehouse.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Base de datos: warehouse', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'orders', exact: true })).toHaveCount(0);
  await expect(tree.getByRole('treeitem', { name: 'shipments', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'reporting', exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Base: warehouse · Esquema: public' })).toBeVisible();
  await expect(page.locator('[data-tab-context]')).toHaveText(['warehouse · public', 'warehouse · public']);
  await expect.poll(() =>
    page.evaluate(() => ((globalThis as any).__databaseSelectCalls ?? []) as { database: string }[])
  ).toContainEqual({ id: 'pg', database: 'warehouse' });

  const beforeRefresh = await page.evaluate(
    () => (((globalThis as any).__databaseSelectCalls ?? []) as unknown[]).length
  );
  await page.getByRole('button', { name: 'Actualizar objetos de Tienda' }).click();
  await expect.poll(() =>
    page.evaluate(() => (((globalThis as any).__databaseSelectCalls ?? []) as unknown[]).length)
  ).toBeGreaterThan(beforeRefresh);
  await expect(tree.getByRole('treeitem', { name: 'shipments', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Base de datos: warehouse', exact: true })).toBeVisible();

  await tree.getByRole('treeitem', { name: 'reporting', exact: true }).click();
  await tree.getByRole('treeitem', { name: 'monthly_sales', exact: true }).click();
  await expect(page.locator('.cm-content')).toContainText('SELECT * FROM "reporting"."monthly_sales"');
  await expect.poll(() => lastQuery(page)).toContain('"reporting"."monthly_sales"');
  await expect(page.getByRole('grid')).toContainText('2026-11');
  await expect(page.getByRole('status').filter({ hasText: 'Base: warehouse · Esquema: reporting' })).toBeVisible();
  await expect(page.locator('[data-tab-context]')).toHaveText(['warehouse · reporting', 'warehouse · reporting', 'warehouse · reporting']);
  await expect(page.getByRole('button', { name: 'reporting.monthly_sales', exact: true })).toBeVisible();
});

test('cambiar de base en MySQL califica base y esquema y actualiza los indicadores', async ({ page }) => {
  await openApp(page, { mock: { mysql: true } });
  await page.getByRole('button', { name: 'Conectar a Facturación' }).click();

  await expect(page.getByRole('button', { name: 'Base de datos: billing', exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Base: billing · Esquema: billing' })).toBeVisible();
  await expect(page.locator('[data-tab-context]')).toHaveText(['billing · billing']);

  const tree = page.getByRole('tree', { name: 'Objetos de Facturación' });
  await tree.getByRole('treeitem', { name: 'invoices', exact: true }).click();
  await expect(page.locator('.cm-content')).toContainText('SELECT * FROM `billing`.`invoices`');
  await expect.poll(() => lastQuery(page)).toContain('`billing`.`invoices`');
  await expect(page.getByRole('grid')).toContainText('120');

  await page.getByRole('button', { name: 'Base de datos: billing', exact: true }).click();
  await page.getByRole('listbox', { name: 'Base de datos' })
    .getByRole('option', { name: 'archive', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Base de datos: archive', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'old_invoices', exact: true })).toBeVisible();
  await tree.getByRole('treeitem', { name: 'old_invoices', exact: true }).click();
  await expect(page.locator('.cm-content')).toContainText('SELECT * FROM `archive`.`old_invoices`');
  await expect.poll(() => lastQuery(page)).toContain('`archive`.`old_invoices`');
  await expect(page.getByRole('grid')).toContainText('Marta');
  await expect(page.getByRole('status').filter({ hasText: 'Base: archive · Esquema: archive' })).toBeVisible();
  await expect(page.locator('[data-tab-context]')).toHaveText(['archive · archive', 'archive · archive', 'archive · archive']);
  await expect.poll(() =>
    page.evaluate(() => ((globalThis as any).__databaseSelectCalls ?? []) as { database: string }[])
  ).toContainEqual({ id: 'mysql', database: 'archive' });
});

test('árbol jerárquico PostgreSQL permite colapsar y expandir esquemas con teclado', async ({ page }) => {
  await openApp(page, {});
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();

  const tree = page.getByRole('tree', { name: 'Objetos de Tienda' });
  const items = tree.getByRole('treeitem');
  await expect(items).toHaveCount(7);

  const publicNode = tree.getByRole('treeitem', { name: 'public', exact: true });
  await publicNode.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(publicNode).toHaveAttribute('aria-expanded', 'false');
  await expect(items).toHaveCount(2);
  await expect(tree.getByRole('treeitem', { name: 'orders', exact: true })).toHaveCount(0);

  await page.keyboard.press('ArrowRight');
  await expect(publicNode).toHaveAttribute('aria-expanded', 'true');
  await expect(items).toHaveCount(7);

  const tablesNode = tree.getByRole('treeitem', { name: 'Tablas', exact: true }).first();
  await tablesNode.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(tablesNode).toHaveAttribute('aria-expanded', 'false');
  await expect(items).toHaveCount(5);
  await page.keyboard.press('ArrowRight');
  await expect(items).toHaveCount(7);

  const analyticsNode = tree.getByRole('treeitem', { name: 'analytics', exact: true });
  await analyticsNode.focus();
  await expect(analyticsNode).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await expect(analyticsNode).toHaveAttribute('aria-expanded', 'true');
  await expect(tree.getByRole('treeitem', { name: 'daily_revenue', exact: true })).toBeVisible();
  await expect(items).toHaveCount(9);
  await page.keyboard.press('ArrowRight');
  await expect(tree.getByRole('treeitem', { name: 'Tablas', exact: true }).last()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tree.getByRole('treeitem', { name: 'daily_revenue', exact: true })).toBeFocused();
});
