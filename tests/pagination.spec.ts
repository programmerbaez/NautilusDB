import { expect, test } from '@playwright/test';
import { openApp, openWorkspace } from './helpers';

test('tamaño de página configurable persiste y paginación con aviso de límite', async ({ page }) => {
  await openApp(page, { mock: { totalRows: 260 } });

  await page.getByRole('button', { name: 'Ajustes' }).click();
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  const size = settings.getByRole('button', { name: 'Tamaño de página: 500' });
  await size.click();
  await expect(page.getByRole('option')).toHaveText(['100', '500', '1000', '5000']);
  await page.getByRole('option', { name: '100', exact: true }).click();
  await expect(settings.getByRole('button', { name: 'Tamaño de página: 100' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);

  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await openWorkspace(page);

  await page.getByRole('button', { name: 'Ajustes' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Ajustes' }).getByRole('button', { name: 'Tamaño de página: 100' })
  ).toBeVisible();
  await page.keyboard.press('Escape');

  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  const notice = page.getByRole('status').filter({ hasText: 'primeros 100 resultados' });
  const firstCell = grid.locator('td[data-row="0"][data-col="0"]');
  const next = page.getByRole('button', { name: 'Siguiente', exact: true });
  const previous = page.getByRole('button', { name: 'Anterior', exact: true });

  await expect(grid).toHaveAttribute('aria-rowcount', '101');
  await expect(notice).toBeVisible();
  await expect(firstCell).toHaveText('1');
  await expect(previous).toBeDisabled();
  await expect(next).toBeEnabled();

  await next.click();
  await expect(page.getByText('Página 2', { exact: true })).toBeVisible();
  await expect(grid).toHaveAttribute('aria-rowcount', '101');
  await expect(firstCell).toHaveText('101');
  await expect(notice).toBeVisible();

  await next.click();
  await expect(page.getByText('Página 3', { exact: true })).toBeVisible();
  await expect(grid).toHaveAttribute('aria-rowcount', '61');
  await expect(firstCell).toHaveText('201');
  await expect(notice).toHaveCount(0);
  await expect(next).toBeDisabled();

  await previous.click();
  await expect(page.getByText('Página 2', { exact: true })).toBeVisible();
  await expect(firstCell).toHaveText('101');
});
