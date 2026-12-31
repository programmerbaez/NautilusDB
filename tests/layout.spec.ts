import { expect, test } from '@playwright/test';
import { openApp, openWorkspace, type AppTheme } from './helpers';

const themes: AppTheme[] = ['light', 'dark'];

for (const theme of themes) {
  test(`contraste AA de tokens en tema ${theme}`, async ({ page }) => {
    await openApp(page, { theme, mock: false });
    if (theme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/);
    else await expect(page.locator('html')).not.toHaveClass(/dark/);

    const ratios = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const value = (name: string) => css.getPropertyValue(name).trim();
      const parse = (color: string) => {
        const c = color.trim();
        if (c.startsWith('rgb')) return (c.match(/\d+(?:\.\d+)?/g) ?? []).slice(0, 3).map(Number);
        let hex = c.replace('#', '');
        if (hex.length === 3) hex = [...hex].map((ch) => ch + ch).join('');
        const n = parseInt(hex, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      };
      const luminance = ([r, g, b]: number[]) => {
        const channel = (c: number) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      };
      const contrast = (a: string, b: string) => {
        const la = luminance(parse(a));
        const lb = luminance(parse(b));
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
      };
      const bg = value('--bg');
      const panel = value('--panel');
      const fg = value('--fg');
      const muted = value('--muted');
      const accent = value('--accent');
      const control = value('--control');
      const code = value('--code-value');
      return {
        fgBg: contrast(fg, bg),
        fgPanel: contrast(fg, panel),
        mutedBg: contrast(muted, bg),
        mutedPanel: contrast(muted, panel),
        accentBg: contrast(accent, bg),
        accentPanel: contrast(accent, panel),
        bgOnAccent: contrast(bg, accent),
        codeBg: contrast(code, bg),
        codePanel: contrast(code, panel),
        controlBg: contrast(control, bg),
        controlPanel: contrast(control, panel)
      };
    });

    for (const [name, ratio] of Object.entries(ratios)) {
      if (name.startsWith('control')) expect(ratio, `${name} (${theme})`).toBeGreaterThanOrEqual(3);
      else expect(ratio, `${name} (${theme})`).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test('objetivos táctiles de al menos 24px (32px en botones y campos)', async ({ page }) => {
  await openApp(page, {});
  await openWorkspace(page);

  const measure = () =>
    page.evaluate(() => {
      const nodes = new Set<HTMLElement>([
        ...document.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]):not([type="hidden"]):not([type="checkbox"]), [role="separator"], [role="option"]'
        )
      ]);
      return [...nodes]
        .filter((el) => {
          if (el.closest('[aria-hidden="true"]')) return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            tag: el.tagName,
            role: el.getAttribute('role'),
            name: el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent?.trim().slice(0, 40),
            width: rect.width,
            height: rect.height
          };
        });
    });

  const inspect = async (context: string) => {
    const controls = await measure();
    expect(controls.length, context).toBeGreaterThan(0);
    const tooSmall = controls.filter((c) => c.width < 24 || c.height < 24);
    expect(tooSmall, `${context}: ${JSON.stringify(tooSmall)}`).toEqual([]);
    const smallButtons = controls.filter((c) => c.tag === 'BUTTON' && c.height < 32);
    expect(smallButtons, `${context}: ${JSON.stringify(smallButtons)}`).toEqual([]);
  };

  await inspect('área de trabajo');

  const checkRows = page.locator('.check-row');
  await expect(checkRows).toHaveCount(0);

  await page.getByRole('button', { name: 'Nueva conexión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await expect(dialog).toBeVisible();
  await inspect('diálogo de conexión');

  const rows = dialog.locator('.check-row');
  await expect(rows).toHaveCount(2);
  const rowBox = await rows.first().boundingBox();
  expect(rowBox).not.toBeNull();
  expect(rowBox!.height).toBeGreaterThanOrEqual(32);
  expect(rowBox!.width).toBeGreaterThanOrEqual(24);
  const readOnlyBox = await rows.nth(1).boundingBox();
  expect(readOnlyBox).not.toBeNull();
  expect(readOnlyBox!.height).toBeGreaterThanOrEqual(32);
  expect(readOnlyBox!.width).toBeGreaterThanOrEqual(24);

  await dialog.getByRole('button', { name: /^Motor:/ }).click();
  await expect(page.getByRole('listbox', { name: 'Motor' })).toBeVisible();
  await inspect('lista de motores desplegada');
});

test('ventana mínima 800x520 sin desbordes y con acciones visibles', async ({ page }) => {
  await openApp(page, { viewport: { width: 800, height: 520 } });

  const noHorizontalOverflow = async () => {
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  };

  await noHorizontalOverflow();
  for (const name of ['Aa 13', 'Tema: Sistema', 'Ayuda', 'Ajustes', 'Acerca de']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box, name).not.toBeNull();
    expect(box!.x, name).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, name).toBeLessThanOrEqual(800);
    expect(box!.y + box!.height, name).toBeLessThanOrEqual(520);
  }

  await openWorkspace(page);
  await noHorizontalOverflow();

  const geometry = await page.evaluate(() => {
    const rect = (selector: string) => {
      const el = document.querySelector(selector);
      return el ? el.getBoundingClientRect().toJSON() : null;
    };
    return {
      header: rect('header'),
      aside: rect('aside'),
      workspace: rect('#workspace-panel'),
      editor: rect('.cm-editor'),
      separator: rect('[role="separator"]'),
      results: rect('[role="region"][aria-label="Resultados"]'),
      grid: rect('table[role="grid"]'),
      gridScroller: document.querySelector('table[role="grid"]')?.parentElement?.getBoundingClientRect().toJSON() ?? null
    };
  });
  expect(geometry.header).not.toBeNull();
  expect(geometry.workspace!.width).toBeGreaterThan(0);
  expect(geometry.editor!.height).toBeGreaterThan(0);
  expect(geometry.separator!.height).toBeGreaterThanOrEqual(24);
  expect(geometry.results!.height).toBeGreaterThan(0);
  expect(geometry.gridScroller!.height).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Ayuda' }).click();
  const help = page.getByRole('dialog', { name: 'Ayuda' });
  await expect(help).toBeVisible();
  const helpBox = await help.boundingBox();
  expect(helpBox).not.toBeNull();
  expect(helpBox!.x).toBeGreaterThanOrEqual(0);
  expect(helpBox!.y).toBeGreaterThanOrEqual(0);
  expect(helpBox!.x + helpBox!.width).toBeLessThanOrEqual(800);
  expect(helpBox!.y + helpBox!.height).toBeLessThanOrEqual(520);
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
});

test('zoom 200% (400x260): sin desbordes horizontales y área desplazable', async ({ page }) => {
  await openApp(page, { viewport: { width: 400, height: 260 } });
  const noHorizontalOverflow = async () => {
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  };
  await noHorizontalOverflow();

  await openWorkspace(page);
  await noHorizontalOverflow();

  const geometry = await page.evaluate(() => {
    const rect = (selector: string) => {
      const el = document.querySelector(selector);
      return el ? el.getBoundingClientRect().toJSON() : null;
    };
    const section = document.querySelector('#workspace-panel') as HTMLElement | null;
    return {
      workspace: rect('#workspace-panel'),
      run: [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Ejecutar')?.getBoundingClientRect().toJSON() ?? null,
      results: rect('[role="region"][aria-label="Resultados"]'),
      gridScroller: document.querySelector('table[role="grid"]')?.parentElement?.getBoundingClientRect().toJSON() ?? null,
      sectionScrollable: section ? section.scrollHeight >= section.clientHeight : false
    };
  });
  expect(geometry.workspace).not.toBeNull();
  expect(geometry.results).not.toBeNull();
  expect(geometry.gridScroller!.height).toBeGreaterThan(0);
  expect(geometry.run).not.toBeNull();
  expect(geometry.sectionScrollable).toBe(true);

  // Las acciones siguen siendo alcanzables mediante teclado/scroll.
  const run = page.getByRole('button', { name: 'Ejecutar' });
  await run.focus();
  await expect(run).toBeFocused();
  await expect(run).toBeInViewport();

  await page.getByRole('button', { name: 'Ajustes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(400);
  expect(box!.y + box!.height).toBeLessThanOrEqual(260);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
