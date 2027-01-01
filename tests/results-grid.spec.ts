import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace, runQuery } from './helpers';

const HEADERS = ['id', 'nombre', 'detalle', 'activo', 'creado', 'payload', 'meta'];
const LONG_DETAIL =
  'Línea 1 con "comillas", coma y salto\n' + 'x'.repeat(340) + ' FIN';
const ROW0_JSON =
  '{"n":9007199254740993,"activo":true,"texto":"a,b","nulos":{"x":null}}';

async function modKey(page: Page) {
  return await page.evaluate(() => (/Mac/i.test(navigator.platform) ? 'Meta' : 'Control'));
}

function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        value += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(value);
      value = '';
    } else if (ch === '\n') {
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else if (ch !== '\r') {
      value += ch;
    }
  }
  if (value !== '' || row.length) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}

async function exportedFiles(page: Page) {
  return await page.evaluate(
    () => ((globalThis as any).__exportedFiles ?? []) as { path: string; contents: string }[]
  );
}

async function openGridSample(page: Page, query = 'SELECT * FROM grid_sample') {
  await openApp(page);
  await openWorkspace(page);
  await runQuery(page, query);
  const grid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(grid).toBeVisible();
  return grid;
}

test('copia celda, fila y tabla en TSV/CSV con escape y valores completos', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const grid = await openGridSample(page);
  const tools = page.getByRole('toolbar', { name: 'Herramientas de resultados' });
  await expect(tools.getByRole('status')).toHaveText('4 de 4 filas');

  await tools.getByRole('button', { name: 'Copiar celda' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Celda copiada al portapapeles.' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('10');

  await grid.locator('td[data-row="0"][data-col="2"]').focus();
  await tools.getByRole('button', { name: 'Copiar celda' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LONG_DETAIL);

  await grid.locator('td[data-row="0"][data-col="0"]').focus();
  await tools.getByRole('button', { name: 'Copiar fila' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Fila copiada al portapapeles.' })).toBeVisible();
  let clip = await page.evaluate(() => navigator.clipboard.readText());
  const tsvRows = [
    ['10', 'Ana "la jefa"', LONG_DETAIL, 'true', '2026-12-30T12:34:56+00:00', '0xff00fe', ROW0_JSON],
    ['2', 'Luis', '', 'false', '2026-12-29T00:00:00+00:00', '0x', '{"vacio":true}'],
    ['100', 'Ángela', "O'Brien", '', '', '', ''],
    ['3', 'Zoe', '', 'true', '2026-12-31T23:59:59+00:00', '0x010203', '{roto']
  ];
  expect(parseDelimited(clip, '\t')).toEqual([HEADERS, tsvRows[0]]);
  expect(clip).toContain('"Ana ""la jefa"""');
  expect(clip).toContain(`"${LONG_DETAIL.replace(/"/g, '""')}"`);

  await tools.getByRole('button', { name: 'Copiar tabla' }).click();
  await expect(page.getByRole('status').filter({ hasText: '4 filas copiadas al portapapeles.' })).toBeVisible();
  clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(parseDelimited(clip, '\t')).toEqual([HEADERS, ...tsvRows]);

  await tools.getByRole('button', { name: /Formato de copia: TSV/ }).click();
  await page.getByRole('option', { name: 'CSV (coma)' }).click();
  await tools.getByRole('button', { name: 'Copiar tabla' }).click();
  clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('"Ana ""la jefa"""');
  expect(clip).toContain('"Línea 1 con ""comillas"", coma y salto\n');
  const parsed = parseDelimited(clip, ',');
  expect(parsed).toHaveLength(5);
  expect(parsed[0]).toEqual(HEADERS);
  expect(parsed[1]).toEqual(tsvRows[0]);
  expect(parsed[2]).toEqual(tsvRows[1]);
  expect(parsed[3]).toEqual(tsvRows[2]);
  expect(parsed[4]).toEqual(tsvRows[3]);
  await expectAccessible(page, 'resultados con herramientas de copia');
});

test('el detalle de celda muestra el valor íntegro, JSON plegable y botón de copiar', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const grid = await openGridSample(page);
  const tools = page.getByRole('toolbar', { name: 'Herramientas de resultados' });

  await grid.locator('td[data-row="0"][data-col="2"]').focus();
  await tools.getByRole('button', { name: 'Detalle de celda' }).click();
  let dialog = page.getByRole('dialog', { name: 'Detalle de celda · detalle' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Fila 1 · text')).toBeVisible();
  await expect(dialog.locator('pre')).toHaveText(LONG_DETAIL);
  expect(LONG_DETAIL.length).toBeGreaterThan(300);
  await expect(dialog.locator('pre')).toContainText('FIN');
  await dialog.getByRole('button', { name: 'Copiar valor' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Celda copiada al portapapeles.' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LONG_DETAIL);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await grid.locator('td[data-row="0"][data-col="6"]').focus();
  await tools.getByRole('button', { name: 'Detalle de celda' }).click();
  dialog = page.getByRole('dialog', { name: 'Detalle de celda · meta' });
  await expect(dialog).toBeVisible();
  const formatted = dialog.locator('details').first();
  await expect(formatted).toHaveAttribute('open', '');
  await expect(formatted.locator('summary')).toHaveText('JSON formateado');
  await expect(formatted.locator('pre')).toContainText('"n": 9007199254740993');
  await expect(formatted.locator('pre')).toContainText('"x": null');
  expect(await formatted.locator('pre').textContent()).not.toContain('9007199254740992');
  await formatted.locator('summary').click();
  await expect(formatted).not.toHaveAttribute('open', '');
  await expect(formatted.locator('pre')).toBeHidden();
  await formatted.locator('summary').click();
  await expect(formatted.locator('pre')).toBeVisible();

  const raw = dialog.locator('details').nth(1);
  await expect(raw.locator('summary')).toHaveText('Valor original');
  await raw.locator('summary').click();
  await expect(raw.locator('pre')).toHaveText(ROW0_JSON);
  await dialog.getByRole('button', { name: 'Copiar valor' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ROW0_JSON);
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  await expect(dialog).toHaveCount(0);

  await grid.locator('td[data-row="3"][data-col="6"]').focus();
  await tools.getByRole('button', { name: 'Detalle de celda' }).click();
  const invalid = page.getByRole('dialog', { name: 'Detalle de celda · meta' });
  await expect(invalid.getByText('JSON formateado')).toHaveCount(0);
  await expect(invalid.locator('pre')).toHaveText('{roto');
  await invalid.getByRole('button', { name: 'Cerrar' }).click();

  await grid.locator('td[data-row="0"][data-col="5"]').focus();
  await tools.getByRole('button', { name: 'Detalle de celda' }).click();
  const binary = page.getByRole('dialog', { name: 'Detalle de celda · payload' });
  await expect(binary.getByText('Valor binario · 3 bytes')).toBeVisible();
  await expect(binary.locator('details').first().locator('pre')).toHaveText('0xff00fe');
  await expect(binary.locator('details').nth(1).locator('summary')).toHaveText('Base64');
  await binary.getByRole('button', { name: 'Copiar valor' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ff00fe');
});

test('ordenar en SQL seguro reejecuta con ORDER BY sin ensuciar la pestaña', async ({ page }) => {
  const baseQuery = 'SELECT * FROM grid_sample';
  const grid = await openGridSample(page, baseQuery);
  const header = grid.getByRole('columnheader').nth(0);
  await expect(header).toHaveAttribute('aria-sort', 'none');
  const callsBefore = await page.evaluate(
    () => ((globalThis as any).__queryCalls ?? []).length as number
  );

  const sortId = grid.getByRole('button', { name: /^Ordenar por id\b/ });
  await sortId.click();
  await expect(header).toHaveAttribute('aria-sort', 'ascending');
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (((globalThis as any).__queryCalls ?? []) as { query: string }[]).at(-1)?.query ?? ''
      )
    )
    .toBe(`${baseQuery} ORDER BY "id" ASC`);
  expect(await grid.getByRole('gridcell').count()).toBeGreaterThan(0);
  await expect(grid.getByRole('columnheader').nth(0)).toHaveAttribute('aria-sort', 'ascending');

  await grid.getByRole('button', { name: /^Ordenar por id\b/ }).click();
  await expect(grid.getByRole('columnheader').nth(0)).toHaveAttribute('aria-sort', 'descending');
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (((globalThis as any).__queryCalls ?? []) as { query: string }[]).at(-1)?.query ?? ''
      )
    )
    .toBe(`${baseQuery} ORDER BY "id" DESC`);

  await grid.getByRole('button', { name: /^Ordenar por id\b/ }).click();
  await expect(grid.getByRole('columnheader').nth(0)).toHaveAttribute('aria-sort', 'none');
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (((globalThis as any).__queryCalls ?? []) as { query: string }[]).at(-1)?.query ?? ''
      )
    )
    .toBe(baseQuery);

  const callsAfter = await page.evaluate(
    () => ((globalThis as any).__queryCalls ?? []) as { query: string }[]
  );
  expect(callsAfter.length).toBe(callsBefore + 3);
  expect(callsAfter.filter((call) => call.query.includes('ORDER BY ORDER BY'))).toHaveLength(0);
  const snapshot = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('nautilus.session') ?? '{}')
  );
  const gridTab = snapshot.tabs.find((tab: { title: string }) => tab.title === 'public.orders');
  expect(gridTab.executed).toBe(baseQuery);
  expect(gridTab.text).toBe(baseQuery);
  const history = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as { query: string }[]
  );
  expect(history.filter((entry) => entry.query === baseQuery)).toHaveLength(1);
  expect(history.some((entry) => entry.query.includes('ORDER BY'))).toBe(false);
});

test('ordenar en cliente y filtrar la página mostrada conserva todos los datos', async ({ page }) => {
  const query = 'SELECT * FROM grid_sample ORDER BY nombre';
  const grid = await openGridSample(page, query);
  const callsBefore = await page.evaluate(
    () => ((globalThis as any).__queryCalls ?? []).length as number
  );
  const firstColumn = () => grid.locator('tbody td[data-col="0"]');
  await expect(firstColumn()).toHaveText(['10', '2', '100', '3']);

  const sortId = grid.getByRole('button', { name: /^Ordenar por id\b/ });
  await sortId.click();
  await expect(grid.getByRole('columnheader').nth(0)).toHaveAttribute('aria-sort', 'ascending');
  await expect(firstColumn()).toHaveText(['2', '3', '10', '100']);
  await sortId.click();
  await expect(grid.getByRole('columnheader').nth(0)).toHaveAttribute('aria-sort', 'descending');
  await expect(firstColumn()).toHaveText(['100', '10', '3', '2']);
  await sortId.click();
  await expect(grid.getByRole('columnheader').nth(0)).toHaveAttribute('aria-sort', 'none');
  await expect(firstColumn()).toHaveText(['10', '2', '100', '3']);
  expect(
    await page.evaluate(() => ((globalThis as any).__queryCalls ?? []).length as number)
  ).toBe(callsBefore);

  const tools = page.getByRole('toolbar', { name: 'Herramientas de resultados' });
  const filter = tools.getByRole('searchbox', { name: 'Filtrar filas de la página actual' });
  await filter.fill('angela');
  await expect(tools.getByRole('status')).toHaveText('1 de 4 filas');
  await expect(firstColumn()).toHaveText(['100']);
  await expect(grid.locator('tbody td[data-col="1"]')).toHaveText(['Ángela']);

  await filter.fill('ff00fe');
  await expect(tools.getByRole('status')).toHaveText('1 de 4 filas');
  await expect(firstColumn()).toHaveText(['10']);

  await filter.fill('zzz-no-existe');
  await expect(tools.getByRole('status')).toHaveText('0 de 4 filas');
  await expect(grid.getByText('No hay filas que coincidan con el filtro.')).toBeVisible();
  await tools.getByRole('button', { name: 'Copiar tabla' }).isDisabled();
  await expectAccessible(page, 'resultados filtrados sin coincidencias');

  await filter.fill('O\'Brien');
  await expect(tools.getByRole('status')).toHaveText('1 de 4 filas');
  await expect(firstColumn()).toHaveText(['100']);

  await filter.fill('');
  await expect(tools.getByRole('status')).toHaveText('4 de 4 filas');
  await expect(firstColumn()).toHaveText(['10', '2', '100', '3']);
  expect(
    await page.evaluate(() => ((globalThis as any).__queryCalls ?? []).length as number)
  ).toBe(callsBefore);
});

test('redimensionar columnas con teclado y ratón persiste el ancho por pestaña', async ({ page }) => {
  const grid = await openGridSample(page);
  const separator = grid.getByRole('separator', { name: 'Redimensionar columna id' });
  const initial = Number(await separator.getAttribute('aria-valuenow'));
  await expect(separator).toHaveAttribute('aria-valuemin', '48');
  await expect(separator).toHaveAttribute('aria-valuemax', '800');

  await separator.focus();
  await page.keyboard.press('ArrowRight');
  await expect(separator).toHaveAttribute('aria-valuenow', String(initial + 8));
  await page.keyboard.press('Shift+ArrowRight');
  await expect(separator).toHaveAttribute('aria-valuenow', String(initial + 40));
  await expect(grid.locator('col').nth(0)).toHaveAttribute('style', new RegExp(`width: ${initial + 40}px`));

  const box = await separator.boundingBox();
  expect(box).not.toBeNull();
  const startX = box!.x + box!.width / 2;
  const startY = box!.y + box!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 35, startY, { steps: 4 });
  await page.mouse.up();
  const afterMouse = Number(await separator.getAttribute('aria-valuenow'));
  expect(afterMouse).toBeGreaterThanOrEqual(initial + 70);
  expect(afterMouse).toBeLessThanOrEqual(initial + 80);
  const savedWidth = afterMouse;

  await expect
    .poll(() =>
      page.evaluate(() => {
        const snapshot = JSON.parse(localStorage.getItem('nautilus.session') ?? '{}');
        const tab = snapshot.tabs?.find(
          (item: { title: string }) => item.title === 'public.orders'
        );
        return tab?.columnWidths?.id as number | undefined;
      })
    )
    .toBe(savedWidth);

  const nav = page.getByRole('navigation', { name: 'Pestañas' });
  const tabCount = await nav.locator('button[id^="tab-"]').count();
  await page.getByRole('button', { name: 'Nueva pestaña' }).click();
  await expect(nav.locator('button[id^="tab-"]')).toHaveCount(tabCount + 1);
  await runQuery(page, 'SELECT * FROM grid_sample');
  const secondGrid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(secondGrid).toBeVisible();
  await expect(
    secondGrid.getByRole('separator', { name: 'Redimensionar columna id' })
  ).toHaveAttribute('aria-valuenow', String(initial));

  await nav.getByRole('button', { name: 'public.orders', exact: true }).click();
  const firstGrid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(firstGrid).toBeVisible();
  await expect(
    firstGrid.getByRole('separator', { name: 'Redimensionar columna id' })
  ).toHaveAttribute('aria-valuenow', String(savedWidth));

  await page.reload();
  await expect(page.locator('header')).toBeVisible();
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await page.getByRole('treeitem', { name: 'orders', exact: true }).click();
  const reloadedGrid = page.getByRole('grid', { name: 'Resultados de la consulta' });
  await expect(reloadedGrid).toBeVisible();
  await expect(
    reloadedGrid.getByRole('separator', { name: 'Redimensionar columna id' })
  ).toHaveAttribute('aria-valuenow', String(savedWidth));
  await reloadedGrid.getByRole('separator', { name: 'Redimensionar columna id' }).focus();
  await page.keyboard.press('Home');
  await expect(
    reloadedGrid.getByRole('separator', { name: 'Redimensionar columna id' })
  ).toHaveAttribute('aria-valuenow', String(initial));
});

test('exporta CSV, JSON y SQL con opciones, validación y escape correcto', async ({ page }) => {
  const grid = await openGridSample(page);
  await expect(grid).toBeVisible();
  const trigger = page.getByRole('button', { name: 'Exportar datos' });

  await trigger.click();
  await page.getByRole('menuitem', { name: 'CSV', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'Opciones de exportación' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Exportar datos en CSV')).toBeVisible();
  await expectAccessible(page, 'diálogo de opciones de exportación CSV');
  await dialog.getByRole('button', { name: /Delimitador: Coma/ }).click();
  await page.getByRole('option', { name: 'Punto y coma (;)' }).click();
  await dialog.getByRole('button', { name: /Representar NULL como/ }).click();
  await page.getByRole('option', { name: 'NULL', exact: true }).click();
  await dialog.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Datos exportados en /tmp/nautilus-orders.csv' })
  ).toBeVisible();
  let files = await exportedFiles(page);
  let csv = files.at(-1)!;
  expect(csv.path).toBe('/tmp/nautilus-orders.csv');
  expect(csv.contents.startsWith('id;nombre;detalle;activo;creado;payload;meta\n')).toBe(true);
  const csvRows = parseDelimited(csv.contents, ';');
  expect(csvRows).toHaveLength(5);
  expect(csvRows[1]).toEqual([
    '10',
    'Ana "la jefa"',
    LONG_DETAIL,
    'true',
    '2026-12-30T12:34:56+00:00',
    '0xff00fe',
    ROW0_JSON
  ]);
  expect(csvRows[2][2]).toBe('');
  expect(csvRows[2][5]).toBe('0x');
  expect(csvRows[3]).toEqual(['100', 'Ángela', "O'Brien", 'NULL', 'NULL', 'NULL', 'NULL']);
  expect(csvRows[4][2]).toBe('NULL');
  expect(csvRows[4][6]).toBe('{roto');

  await trigger.click();
  await page.getByRole('menuitem', { name: 'JSON', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Opciones de exportación' });
  await expect(dialog.getByText('Exportar datos en JSON')).toBeVisible();
  const pretty = dialog.getByRole('checkbox', { name: 'Formatear JSON con sangría' });
  await expect(pretty).toBeChecked();
  await pretty.uncheck();
  await dialog.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Datos exportados en /tmp/nautilus-orders.json' })
  ).toBeVisible();
  files = await exportedFiles(page);
  const json = files.at(-1)!;
  expect(json.path).toBe('/tmp/nautilus-orders.json');
  expect(JSON.parse(json.contents)).toHaveLength(4);
  expect(json.contents).toContain('    { "id": 10, ');
  expect(json.contents).toContain('"n":9007199254740993');
  expect(json.contents).not.toContain('9007199254740992');

  await trigger.click();
  await page.getByRole('menuitem', { name: 'SQL (INSERT)' }).click();
  dialog = page.getByRole('dialog', { name: 'Opciones de exportación' });
  await expect(dialog.getByText('Exportar datos en SQL (INSERT)')).toBeVisible();
  const tableInput = dialog.getByLabel('Tabla de destino');
  const schemaInput = dialog.getByLabel('Esquema (opcional)');
  await expect(tableInput).toHaveValue('orders');
  await expect(schemaInput).toHaveValue('public');
  const savedBefore = (await exportedFiles(page)).length;
  await tableInput.fill('');
  await dialog.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Indica el nombre de la tabla.');
  await expect(dialog).toBeVisible();
  expect((await exportedFiles(page)).length).toBe(savedBefore);
  await tableInput.fill('copia_export');
  await schemaInput.fill('analytics');
  await dialog.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({
      hasText: 'Datos exportados en /tmp/nautilus-copia_export.sql'
    })
  ).toBeVisible();
  files = await exportedFiles(page);
  const sql = files.at(-1)!;
  expect(sql.path).toBe('/tmp/nautilus-copia_export.sql');
  expect(sql.contents.match(/INSERT INTO /g)).toHaveLength(4);
  expect(sql.contents).toContain('INSERT INTO "analytics"."copia_export"');
  expect(sql.contents).toContain("'Ana \"la jefa\"'");
  expect(sql.contents).toContain(`'${LONG_DETAIL}'`);
  expect(sql.contents).toContain("'\\xff00fe'::bytea");
  expect(sql.contents).toContain("'O''Brien'");
  expect(sql.contents).toContain(", '', FALSE,");
  expect(sql.contents).toContain(", NULL, NULL, NULL, NULL);");
  expect(sql.contents).toContain("'\\x010203'::bytea");
  expect(sql.contents).toContain("'{roto'");
});
