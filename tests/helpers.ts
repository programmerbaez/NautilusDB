import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { mockTauri, type MockOptions } from './mock-tauri';

export type AppTheme = 'light' | 'dark';

export async function openApp(
  page: Page,
  options: { theme?: AppTheme; mock?: MockOptions | false; viewport?: { width: number; height: number } } = {}
) {
  const theme = options.theme ?? 'light';
  if (options.viewport) await page.setViewportSize(options.viewport);
  await page.emulateMedia({ colorScheme: theme });
  if (options.mock !== false) await page.addInitScript(mockTauri, options.mock ?? {});
  await page.goto('/');
  await expect(page.locator('header')).toBeVisible();
  if (theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
}

export async function openWorkspace(page: Page, object = 'orders') {
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await expect(page.getByRole('button', { name: 'Conectar a Tienda' })).toHaveAttribute('aria-current', 'true');
  await page.getByRole('treeitem', { name: object, exact: true }).click();
  await expect(page.getByRole('grid')).toBeVisible();
}

export async function runQuery(page: Page, query: string) {
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await page.keyboard.insertText(query);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await page.getByRole('button', { name: 'Ejecutar' }).click();
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
}

export function formatViolations(violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations']) {
  return violations
    .map(
      (v) =>
        `- ${v.id} [${v.impact}] ${v.help}\n  ${v.nodes
          .map((n) => `${n.target.join(' ')} :: ${n.failureSummary?.split('\n').join(' | ')}`)
          .join('\n  ')}`
    )
    .join('\n');
}

export async function expectAccessible(page: Page, context: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, `${context}\n${formatViolations(results.violations)}`).toEqual([]);
}
