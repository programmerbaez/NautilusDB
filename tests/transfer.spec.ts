import { expect, test } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace, runQuery } from './helpers';

type ExportedFile = { path: string; contents: string };
type ExportCall = { id: string; schema: string; table: string; format: string };
type ImportCall = { id: string; schema: string; table: string; columns: string[]; rows: unknown[][] };

async function exportedFiles(page: import('@playwright/test').Page): Promise<ExportedFile[]> {
  return await page.evaluate(
    () => ((globalThis as any).__exportedFiles ?? []) as ExportedFile[]
  );
}

async function exportCalls(page: import('@playwright/test').Page): Promise<ExportCall[]> {
  return await page.evaluate(() => ((globalThis as any).__exportCalls ?? []) as ExportCall[]);
}

async function importCalls(page: import('@playwright/test').Page): Promise<ImportCall[]> {
  return await page.evaluate(() => ((globalThis as any).__importCalls ?? []) as ImportCall[]);
}

async function openCustomers(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await expect(page.getByRole('button', { name: 'Conectar a Tienda' })).toHaveAttribute(
    'aria-current',
    'true'
  );
  await page.getByRole('treeitem', { name: 'customers', exact: true }).click();
  await expect(page.getByRole('grid')).toBeVisible();
}

test('exporta resultados a CSV, JSON y SQL desde el menú de resultados', async ({ page }) => {
  await openApp(page);
  await openWorkspace(page);
  await runQuery(page, 'SELECT * FROM typed_sample');

  const trigger = page.getByRole('button', { name: 'Exportar datos' });
  await trigger.click();
  const menu = page.getByRole('menu', { name: 'Exportar datos' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'CSV', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: 'SQL (INSERT)' })).toBeFocused();
  await expectAccessible(page, 'menú de exportación de resultados');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();

  async function exportWithDefaults(format: 'CSV' | 'JSON' | 'SQL (INSERT)') {
    await trigger.click();
    await page.getByRole('menuitem', { name: format, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Opciones de exportación' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(`Exportar datos en ${format}`)).toBeVisible();
    await dialog.getByRole('button', { name: 'Exportar', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }

  await exportWithDefaults('CSV');
  await expect(
    page.getByRole('status').filter({ hasText: 'Datos exportados en /tmp/nautilus-orders.csv' })
  ).toBeVisible();

  await exportWithDefaults('JSON');
  await expect(
    page.getByRole('status').filter({ hasText: 'Datos exportados en /tmp/nautilus-orders.json' })
  ).toBeVisible();

  await exportWithDefaults('SQL (INSERT)');
  await expect(
    page.getByRole('status').filter({ hasText: 'Datos exportados en /tmp/nautilus-orders.sql' })
  ).toBeVisible();

  const files = await exportedFiles(page);
  expect(files.map((file) => file.path)).toEqual([
    '/tmp/nautilus-orders.csv',
    '/tmp/nautilus-orders.json',
    '/tmp/nautilus-orders.sql'
  ]);

  const csv = files[0].contents;
  expect(csv.startsWith('id,cliente,nota,activo,creado,meta,payload,grande\n')).toBe(true);
  expect(csv).toContain('1,Ana,,true,2026-12-30T12:34:56+00:00,');
  expect(csv).toContain(',0xff00fe,90071992547409931234567890.123456789\n');
  expect(csv).toContain('2,Luis,Nota con texto,false,');
  expect(csv).toContain(',0x,9223372036854775807\n');

  const json = files[1].contents;
  expect(json).toContain('"id": 1');
  expect(json).toContain('"payload": {"$binary":{"base64":"/wD+","length":3}}');
  expect(json).toContain('"grande": 90071992547409931234567890.123456789');
  expect(JSON.parse(json)).toHaveLength(2);
  expect(json).not.toContain('9007199254740992');

  const sql = files[2].contents;
  expect(sql).toContain('INSERT INTO "public"."orders"');
  expect(sql).toContain("'\\xff00fe'::bytea");
  expect(sql).toContain('90071992547409931234567890.123456789);');
  expect(sql.split('\n').filter((line) => line.startsWith('INSERT INTO')).length).toBe(2);
});

test('exporta una tabla y su volcado SQL desde el explorador', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await expect(page.getByRole('button', { name: 'Conectar a Tienda' })).toHaveAttribute(
    'aria-current',
    'true'
  );
  await page.getByRole('treeitem', { name: 'orders', exact: true }).click();
  await expect(page.getByRole('grid')).toBeVisible();

  const actions = page.getByRole('group', { name: 'Acciones de datos para orders' });
  await expect(actions.getByRole('button', { name: 'Importar datos a orders' })).toBeVisible();
  await actions.getByRole('button', { name: 'Exportar orders' }).click();

  const dialog = page.getByRole('dialog', { name: 'Exportar tabla' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Exportar orders')).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Formato: CSV/ })).toBeVisible();
  await expectAccessible(page, 'diálogo de exportación de tabla');
  await dialog.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Tabla exportada en /tmp/nautilus-orders.csv · 2 filas' })
  ).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await actions.getByRole('button', { name: 'Exportar orders' }).click();
  const again = page.getByRole('dialog', { name: 'Exportar tabla' });
  await again.getByRole('button', { name: /Formato: CSV/ }).click();
  await page.getByRole('option', { name: 'Volcado SQL (estructura + datos)' }).click();
  await expect(
    again.getByRole('button', { name: /Formato: Volcado SQL \(estructura \+ datos\)/ })
  ).toBeVisible();
  await expectAccessible(page, 'diálogo de exportación con volcado SQL');
  await again.getByRole('button', { name: 'Exportar', exact: true }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Tabla exportada en /tmp/nautilus-orders.sql · 2 filas' })
  ).toBeVisible();
  await expect(again).toHaveCount(0);

  const calls = await exportCalls(page);
  expect(calls).toEqual([
    { id: 'pg', schema: 'public', table: 'orders', format: 'csv' },
    { id: 'pg', schema: 'public', table: 'orders', format: 'sql-dump' }
  ]);
  const files = await exportedFiles(page);
  expect(files[0].path).toBe('/tmp/nautilus-orders.csv');
  expect(files[0].contents).toBe('id,cliente,estado,total\n1,Ana,paid,12.5\n2,Luis,,25\n');
  expect(files[1].path).toBe('/tmp/nautilus-orders.sql');
  expect(files[1].contents).toContain('-- NautilusDB: volcado de orders\nBEGIN;\n');
  expect(files[1].contents).toContain('CREATE TABLE "orders"');
  expect(files[1].contents.endsWith('COMMIT;\n')).toBe(true);
});

test('importa CSV con detección de cabecera, mapeo, vista previa y filas insertadas', async ({ page }) => {
  const csv = [
    'id;nombre;correo_electronico;activo;extra',
    '1;Ana;ana@example.com;si;x',
    '2;Luis;;no;y',
    '3;Marta;marta@example.com;1;z'
  ].join('\n');
  await openApp(page, {
    mock: {
      openPath: '/tmp/clientes.csv',
      importFiles: { '/tmp/clientes.csv': csv }
    }
  });
  await openCustomers(page);

  await page.getByRole('button', { name: 'Importar datos a customers' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importar CSV o JSON' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Importar en public.customers')).toBeVisible();
  await dialog.getByRole('button', { name: 'Elegir archivo CSV o JSON…' }).click();

  await expect(
    dialog.getByText('Delimitador detectado: punto y coma · 3 filas, 5 columnas')
  ).toBeVisible();
  const headerCheckbox = dialog.getByRole('checkbox', {
    name: 'La primera fila contiene encabezados'
  });
  await expect(headerCheckbox).toBeChecked();
  await expect(
    dialog.getByRole('heading', { name: 'Vista previa de las primeras 3 filas' })
  ).toBeVisible();
  await expect(dialog.getByRole('table').getByText('Ana', { exact: true })).toBeVisible();
  await expect(dialog.getByText('3 filas detectadas')).toBeVisible();

  const emailSelect = dialog.getByRole('button', { name: /Columna de origen para email/ });
  await expect(emailSelect).toContainText('Sin asignar');
  await expect(dialog.getByRole('button', { name: 'Importar', exact: true })).toBeEnabled();

  await headerCheckbox.click();
  await expect(dialog.getByText('4 filas, 5 columnas')).toBeVisible();
  await expect(dialog.getByText('2 errores de validación')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Errores de importación (2)' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Importar', exact: true })).toBeDisabled();

  await headerCheckbox.click();
  await expect(dialog.getByText('3 filas, 5 columnas')).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Importar', exact: true })
  ).toBeEnabled();

  await dialog.getByRole('button', { name: /Columna de origen para email/ }).click();
  await dialog.getByRole('option', { name: 'correo_electronico' }).click();
  await expect(
    dialog.getByRole('button', { name: /Columna de origen para email/ })
  ).toContainText('correo_electronico');
  const preview = dialog.getByRole('table');
  await expect(preview.getByRole('columnheader', { name: 'email' })).toBeVisible();
  await expect(preview.getByText('ana@example.com')).toBeVisible();
  await expect(preview.getByText('NULL')).toBeVisible();
  await expectAccessible(page, 'diálogo de importación CSV con vista previa y mapeo');

  await dialog.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Importación terminada. Filas insertadas: 3.' })
  ).toBeVisible();
  await expect(dialog).toHaveCount(0);

  const calls = await importCalls(page);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    id: 'pg',
    schema: 'public',
    table: 'customers',
    columns: ['id', 'nombre', 'email', 'activo']
  });
  expect(calls[0].rows).toEqual([
    [
      { kind: 'number', value: '1' },
      { kind: 'text', value: 'Ana' },
      { kind: 'text', value: 'ana@example.com' },
      { kind: 'bool', value: true }
    ],
    [
      { kind: 'number', value: '2' },
      { kind: 'text', value: 'Luis' },
      { kind: 'null' },
      { kind: 'bool', value: false }
    ],
    [
      { kind: 'number', value: '3' },
      { kind: 'text', value: 'Marta' },
      { kind: 'text', value: 'marta@example.com' },
      { kind: 'bool', value: true }
    ]
  ]);
});

test('importa JSON eligiendo tabla destino y ajustando el mapeo', async ({ page }) => {
  const json = JSON.stringify([
    { id: 1, nombre: 'Ana', correo: 'ana@example.com', activo: true },
    { id: 2, nombre: 'Luis', correo: 'luis@example.com', activo: false }
  ]);
  await openApp(page, {
    mock: {
      openPath: '/tmp/clientes.json',
      importFiles: { '/tmp/clientes.json': json }
    }
  });
  await page.getByRole('button', { name: 'Conectar a Tienda' }).click();
  await expect(page.getByRole('button', { name: 'Conectar a Tienda' })).toHaveAttribute(
    'aria-current',
    'true'
  );

  await page.getByRole('button', { name: 'Importar archivo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importar CSV o JSON' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/2 filas, 4 columnas/)).toBeVisible();

  const targetSelect = dialog.getByRole('button', { name: /Tabla de destino/ });
  await expect(targetSelect).toContainText('public.orders');
  await targetSelect.click();
  await dialog.getByRole('option', { name: 'public.customers' }).click();
  await expect(targetSelect).toContainText('public.customers');
  await expect(
    dialog.getByRole('button', { name: /Columna de origen para nombre/ })
  ).toContainText('nombre');

  const emailSelect = dialog.getByRole('button', { name: /Columna de origen para email/ });
  await expect(emailSelect).toContainText('Sin asignar');
  await emailSelect.click();
  await dialog.getByRole('option', { name: 'correo' }).click();
  await expect(emailSelect).toContainText('correo');
  await expect(dialog.getByRole('table').getByText('luis@example.com')).toBeVisible();

  await dialog.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Importación terminada. Filas insertadas: 2.' })
  ).toBeVisible();

  const calls = await importCalls(page);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    id: 'pg',
    schema: 'public',
    table: 'customers',
    columns: ['id', 'nombre', 'email', 'activo']
  });
  expect(calls[0].rows).toEqual([
    [
      { kind: 'number', value: '1' },
      { kind: 'text', value: 'Ana' },
      { kind: 'text', value: 'ana@example.com' },
      { kind: 'bool', value: true }
    ],
    [
      { kind: 'number', value: '2' },
      { kind: 'text', value: 'Luis' },
      { kind: 'text', value: 'luis@example.com' },
      { kind: 'bool', value: false }
    ]
  ]);
});

test('bloquea la importación con errores de validación y descarga el resumen por fila', async ({ page }) => {
  const csv = [
    'id,nombre,email,activo,creado',
    '1,Ana,ana@example.com,si,2026-12-30',
    'x,Luis,luis@example.com,quizá,30/12/2026',
    '3,,marta@example.com,sí,2026-12-30'
  ].join('\n');
  await openApp(page, {
    mock: {
      openPath: '/tmp/clientes-malos.csv',
      importFiles: { '/tmp/clientes-malos.csv': csv }
    }
  });
  await openCustomers(page);

  await page.getByRole('button', { name: 'Importar datos a customers' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importar CSV o JSON' });
  await dialog.getByRole('button', { name: 'Elegir archivo CSV o JSON…' }).click();
  await expect(dialog.getByText(/3 filas, 5 columnas/)).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Errores de importación (3)' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Importar', exact: true })).toBeDisabled();
  await expect(dialog.getByText(/Valor numérico no válido/).first()).toBeVisible();
  await expect(dialog.getByText(/Valor booleano no válido/).first()).toBeVisible();
  await expect(dialog.getByText(/La columna no admite valores nulos/).first()).toBeVisible();
  expect(await importCalls(page)).toHaveLength(0);

  await dialog.getByRole('button', { name: 'Descargar resumen de errores' }).click();
  await expect(
    page.getByRole('status').filter({
      hasText: 'Resumen de errores guardado en /tmp/nautilus-errores-importacion.csv'
    })
  ).toBeVisible();
  expect(dialog).toBeVisible();
  const files = await exportedFiles(page);
  expect(files).toHaveLength(1);
  expect(files[0].path).toBe('/tmp/nautilus-errores-importacion.csv');
  expect(files[0].contents).toBe(
    'fila,columna,valor,error\n' +
      '2,id,x,"Valor numérico no válido: ""x""."\n' +
      '2,activo,quizá,"Valor booleano no válido: ""quizá""."\n' +
      '3,nombre,,La columna no admite valores nulos.\n'
  );
  await expectAccessible(page, 'diálogo de importación con errores de validación');
});

test('muestra el error del backend sin cerrar el diálogo y permite descargar el resumen', async ({ page }) => {
  const csv = [
    'id,nombre,email,activo',
    '1,Ana,ana@example.com,true',
    '2,Luis,luis@example.com,false'
  ].join('\n');
  await openApp(page, {
    mock: {
      openPath: '/tmp/clientes-validos.csv',
      importFiles: { '/tmp/clientes-validos.csv': csv },
      importOutcome: {
        inserted: 0,
        errors: [
          {
            row: 2,
            column: null,
            value: null,
            message: 'No se pudo insertar la fila: viola la restricción UNIQUE.'
          }
        ]
      }
    }
  });
  await openCustomers(page);

  await page.getByRole('button', { name: 'Importar datos a customers' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importar CSV o JSON' });
  await dialog.getByRole('button', { name: 'Elegir archivo CSV o JSON…' }).click();
  await expect(dialog.getByText('2 filas detectadas')).toBeVisible();
  await dialog.getByRole('button', { name: 'Importar', exact: true }).click();

  await expect(dialog.getByRole('heading', { name: 'Errores de importación (1)' })).toBeVisible();
  await expect(
    dialog.getByText('Fila 2 — No se pudo insertar la fila: viola la restricción UNIQUE.')
  ).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Importación terminada' })).toHaveCount(0);
  expect(await importCalls(page)).toHaveLength(1);

  await dialog.getByRole('button', { name: 'Descargar resumen de errores' }).click();
  await expect(
    page.getByRole('status').filter({
      hasText: 'Resumen de errores guardado en /tmp/nautilus-errores-importacion.csv'
    })
  ).toBeVisible();
  const files = await exportedFiles(page);
  expect(files[0].contents).toBe(
    'fila,columna,valor,error\n2,,,No se pudo insertar la fila: viola la restricción UNIQUE.\n'
  );

  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
});
