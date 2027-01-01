import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, openApp, openWorkspace, runQuery } from './helpers';

async function editConnection(
  page: Page,
  name: string,
  values: { group?: string; order?: number; color?: string; readOnly?: boolean } = {}
) {
  await page.getByRole('button', { name: `Editar ${name}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar conexión' });
  await expect(dialog).toBeVisible();
  if (values.group !== undefined) {
    await dialog.getByLabel('Grupo o carpeta').fill(values.group);
  }
  if (values.order !== undefined) {
    await dialog.getByLabel('Orden').fill(String(values.order));
  }
  if (values.color) {
    await dialog.getByRole('button', { name: /^Color:/ }).click();
    await page.getByRole('option', { name: values.color, exact: true }).click();
  }
  if (values.readOnly) {
    await dialog
      .getByRole('checkbox', { name: 'Solo lectura (deshabilitar edición de datos)' })
      .check();
  }
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Conexión guardada.' }).last()
  ).toBeVisible();
}

async function profileRows(page: Page) {
  return await page
    .locator('[data-profile-row]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-profile-row')));
}

async function openProfileImport(page: Page) {
  await page.getByRole('button', { name: 'Importar perfiles' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importar perfiles' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function chooseImportStrategy(page: Page, dialog: ReturnType<Page['getByRole']>, label: string) {
  await dialog.getByRole('button', { name: /^Estrategia ante conflictos:/ }).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

test('duplica una conexión desde el menú contextual con id propio y sin conexión activa', async ({
  page
}) => {
  await openApp(page, {});
  await openWorkspace(page);

  const trigger = page.getByRole('button', { name: 'Acciones de Tienda' });
  await trigger.click();
  const menu = page.getByRole('menu', { name: 'Menú de acciones de Tienda' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Duplicar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.locator('[data-profile-row="pg"]').click({ button: 'right' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Duplicar' }).click();
  await expect(menu).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Conexión duplicada como «Tienda (copia)».' })
  ).toBeVisible();

  const copyButton = page.getByRole('button', { name: 'Conectar a Tienda (copia)' });
  await expect(copyButton).toBeVisible();
  await expect(copyButton).not.toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('button', { name: 'Conectar a Tienda', exact: true })).toHaveAttribute(
    'aria-current',
    'true'
  );

  const state = await page.evaluate(async () => {
    const invoke = (globalThis as any).__TAURI_INTERNALS__.invoke;
    const profiles = await invoke('list_profiles');
    return {
      profiles,
      duplicateCalls: structuredClone((globalThis as any).__duplicateCalls ?? []),
      connectCalls: structuredClone((globalThis as any).__connectCalls ?? [])
    };
  });
  const copy = state.profiles.find((profile: any) => profile.name === 'Tienda (copia)');
  expect(copy).toBeDefined();
  expect(copy.id).not.toBe('pg');
  expect(copy.id).toBe('copy-1');
  expect(state.duplicateCalls).toEqual([{ sourceId: 'pg', copyId: 'copy-1' }]);
  expect(state.connectCalls.map((call: any) => call.id)).toEqual(['pg']);
});

test('guarda grupo, color y orden y agrupa los perfiles en el Sidebar', async ({ page }) => {
  await openApp(page, {});
  await editConnection(page, 'Tienda', {
    group: 'Producción',
    order: 7,
    color: 'Rojo'
  });
  await editConnection(page, 'Caché', {
    group: 'Producción',
    order: 2,
    color: 'Verde'
  });

  await page.getByRole('button', { name: 'Nueva conexión' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva conexión' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Nombre').fill('Analítica');
  await dialog.getByLabel('Grupo o carpeta').fill('Desarrollo');
  await dialog.getByLabel('Orden').fill('1');
  await dialog.getByRole('button', { name: /^Color:/ }).click();
  await page.getByRole('option', { name: 'Azul', exact: true }).click();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('status').filter({ hasText: 'Conexión guardada.' }).last()
  ).toBeVisible();

  expect(await profileRows(page)).toEqual(['new-3', 'redis', 'pg']);
  const desarrollo = page.getByRole('region', { name: 'Grupo Desarrollo' });
  await expect(desarrollo.getByRole('heading', { name: 'Desarrollo' })).toBeVisible();
  await expect(desarrollo.getByRole('button', { name: 'Conectar a Analítica' })).toBeVisible();
  const produccion = page.getByRole('region', { name: 'Grupo Producción' });
  await expect(produccion.getByRole('heading', { name: 'Producción' })).toBeVisible();
  await expect(produccion.getByRole('button', { name: 'Conectar a Caché' })).toBeVisible();
  await expect(produccion.getByRole('button', { name: 'Conectar a Tienda' })).toBeVisible();

  await expect(page.locator('[data-profile-row="pg"] [data-color="red"]')).toBeVisible();
  await expect(page.locator('[data-profile-row="redis"] [data-color="green"]')).toBeVisible();
  await expect(page.locator('[data-profile-row="new-3"] [data-color="blue"]')).toBeVisible();

  const saved = await page.evaluate(() => {
    const calls = ((globalThis as any).__profileCalls ?? []) as {
      command: string;
      profile: Record<string, any>;
    }[];
    return calls.filter((call) => call.command === 'save_profile').map((call) => call.profile);
  });
  expect(saved).toHaveLength(3);
  expect(saved[0]).toMatchObject({ id: 'pg', group: 'Producción', color: 'red', order: 7 });
  expect(saved[1]).toMatchObject({ id: 'redis', group: 'Producción', color: 'green', order: 2 });
  expect(saved[2]).toMatchObject({ id: 'new-3', name: 'Analítica', group: 'Desarrollo', color: 'blue', order: 1 });
});

test('exporta perfiles sin secretos e importa con previsualización y estrategias de conflicto', async ({
  page
}) => {
  await openApp(page, { mock: { openPath: '/tmp/importar-perfiles.json' } });
  await editConnection(page, 'Tienda', {
    group: 'Original',
    order: 5,
    color: 'Rojo',
    readOnly: true
  });

  await page.getByRole('button', { name: 'Exportar perfiles' }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Perfiles exportados en /tmp/nautilus-perfiles.json.' })
  ).toBeVisible();
  const exportedFiles = await page.evaluate(
    () => ((globalThis as any).__exportedFiles ?? []) as { path: string; contents: string }[]
  );
  expect(exportedFiles.at(-1)?.path).toBe('/tmp/nautilus-perfiles.json');
  const exported = JSON.parse(exportedFiles.at(-1)!.contents);
  expect(exported.format).toBe('nautilusdb-profiles');
  expect(exported.version).toBe(1);
  expect(typeof exported.exportedAt).toBe('string');
  expect(exported.profiles).toHaveLength(2);
  expect(exported.profiles.find((profile: any) => profile.id === 'pg')).toMatchObject({
    name: 'Tienda',
    group: 'Original',
    color: 'red',
    order: 5,
    readOnly: true
  });
  for (const profile of exported.profiles) {
    for (const key of Object.keys(profile)) {
      expect(key).not.toMatch(/password|secret|passphrase/i);
    }
  }
  expect(JSON.stringify(exported)).not.toMatch(/password|sshSecret|tlsKeyPassphrase/i);

  const basePg = exported.profiles.find((profile: any) => profile.id === 'pg');
  const baseRedis = exported.profiles.find((profile: any) => profile.id === 'redis');
  const incoming = {
    format: 'nautilusdb-profiles',
    version: 1,
    exportedAt: '2026-12-30T12:00:00Z',
    profiles: [
      { ...basePg, group: 'Importada', color: 'green', order: 3, readOnly: true },
      { ...baseRedis },
      {
        ...basePg,
        id: 'nuevo',
        name: 'Nueva Conexión',
        group: 'Desarrollo',
        color: 'blue',
        order: 9,
        readOnly: false
      }
    ]
  };
  const importContents = JSON.stringify(incoming);
  await page.evaluate(
    ({ path, contents }) => {
      const globals = globalThis as any;
      globals.__importFiles = { ...(globals.__importFiles ?? {}), [path]: contents };
    },
    { path: '/tmp/importar-perfiles.json', contents: importContents }
  );

  let dialog = await openProfileImport(page);
  await expect(dialog).toContainText('Perfiles: 3 · Conflictos: 2.');
  await expect(dialog).toContainText('Formato: nautilusdb-profiles v1');
  await expect(dialog).toContainText('Exportado: 2026-12-30T12:00:00Z');
  const list = dialog.getByRole('list', { name: 'Perfiles a importar' });
  await expect(list.getByRole('listitem').filter({ hasText: 'Tienda' })).toContainText(
    'Conflicto de identificador con «Tienda»'
  );
  await expect(list.getByRole('listitem').filter({ hasText: 'Caché' })).toContainText(
    'Conflicto de identificador con «Caché»'
  );
  await expect(list.getByRole('listitem').filter({ hasText: 'Nueva Conexión' })).toContainText(
    'Sin conflicto'
  );
  await expectAccessible(page, 'diálogo de importación de perfiles');
  await chooseImportStrategy(page, dialog, 'Omitir los existentes');
  await dialog.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Perfiles importados: 1 nuevos, 0 reemplazados, 0 renombrados, 2 omitidos.' })
  ).toBeVisible();
  expect((await profileRows(page)).sort()).toEqual(['nuevo', 'pg', 'redis']);
  await expect(page.getByRole('button', { name: 'Conectar a Nueva Conexión' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Grupo Original' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Grupo Importada' })).toHaveCount(0);

  dialog = await openProfileImport(page);
  await expect(dialog).toContainText('Perfiles: 3 · Conflictos: 3.');
  await chooseImportStrategy(page, dialog, 'Reemplazar los existentes');
  await dialog.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Perfiles importados: 0 nuevos, 3 reemplazados, 0 renombrados, 0 omitidos.' })
  ).toBeVisible();
  expect((await profileRows(page)).sort()).toEqual(['nuevo', 'pg', 'redis']);
  await expect(page.getByRole('region', { name: 'Grupo Importada' })).toBeVisible();
  await expect(page.locator('[data-profile-row="pg"] [data-color="green"]')).toBeVisible();
  await expect(page.locator('[data-profile-row="pg"] [data-readonly="true"]')).toBeVisible();

  dialog = await openProfileImport(page);
  await chooseImportStrategy(page, dialog, 'Renombrar los nuevos');
  await dialog.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Perfiles importados: 0 nuevos, 0 reemplazados, 3 renombrados, 0 omitidos.' })
  ).toBeVisible();
  expect(await profileRows(page)).toHaveLength(6);
  await expect(page.getByRole('button', { name: 'Conectar a Tienda (importada)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Conectar a Caché (importada)' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Conectar a Nueva Conexión (importada)' })
  ).toBeVisible();

  const importedState = await page.evaluate(async () => {
    const invoke = (globalThis as any).__TAURI_INTERNALS__.invoke;
    return {
      profiles: await invoke('list_profiles'),
      connectCalls: structuredClone((globalThis as any).__connectCalls ?? [])
    };
  });
  expect(importedState.profiles).toHaveLength(6);
  expect(new Set(importedState.profiles.map((profile: any) => profile.id)).size).toBe(6);
  expect(importedState.connectCalls).toHaveLength(0);
});

test('el modo solo lectura se indica en la UI y el backend rechaza escrituras directas', async ({
  page
}) => {
  await openApp(page, { mock: { readOnly: true } });
  await openWorkspace(page);

  await expect(page.locator('[data-profile-row="pg"] [data-readonly="true"]')).toBeVisible();
  await expect(
    page.getByTitle('El perfil está en modo solo lectura: las escrituras se rechazan.')
  ).toBeVisible();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Solo lectura: el perfil está configurado como solo lectura.' })
  ).toBeVisible();

  const results = await page.evaluate(async () => {
    const invoke = (globalThis as any).__TAURI_INTERNALS__.invoke;
    const capture = async (action: () => Promise<unknown>) => {
      try {
        await action();
        return null;
      } catch (error: any) {
        return {
          code: error?.code ?? null,
          message: error?.message ?? String(error),
          action: error?.action ?? '',
          detail: error?.detail ?? ''
        };
      }
    };
    (globalThis as any).__importFiles = { '/tmp/escribir.sql': 'DELETE FROM orders' };
    return {
      insert: await capture(() =>
        invoke('execute_query', {
          id: 'pg',
          query: 'INSERT INTO orders (id) VALUES (1)',
          page: 0,
          pageSize: 500,
          timeoutSecs: 60
        })
      ),
      update: await capture(() =>
        invoke('execute_query', {
          id: 'pg',
          query: "UPDATE orders SET estado = 'x'",
          page: 0,
          pageSize: 500,
          timeoutSecs: 60
        })
      ),
      script: await capture(() =>
        invoke('import_sql', { id: 'pg', path: '/tmp/escribir.sql' })
      ),
      rows: await capture(() =>
        invoke('import_rows', {
          id: 'pg',
          schema: 'public',
          table: 'orders',
          columns: ['id'],
          rows: [[{ kind: 'number', value: '1' }]]
        })
      ),
      read: await capture(() =>
        invoke('execute_query', {
          id: 'pg',
          query: 'SELECT * FROM orders',
          page: 0,
          pageSize: 500,
          timeoutSecs: 60
        })
      )
    };
  });

  const queryMessage =
    'El perfil está en modo solo lectura; solo se permiten consultas de lectura.';
  expect(results.insert).toMatchObject({ code: 'readonly', message: `Solo lectura: ${queryMessage}` });
  expect(results.insert?.detail).toBe(queryMessage);
  expect(results.insert?.action).toContain('Desactiva el modo solo lectura');
  expect(results.update).toMatchObject({ code: 'readonly' });
  expect(results.script).toMatchObject({
    code: 'readonly',
    message:
      'Solo lectura: El perfil está en modo solo lectura; el script contiene sentencias de escritura.'
  });
  expect(results.rows).toMatchObject({
    code: 'readonly',
    message:
      'Solo lectura: El perfil está en modo solo lectura; no se pueden importar filas.'
  });
  expect(results.read).toBeNull();

  await runQuery(page, 'INSERT INTO orders (id) VALUES (99)');
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'El perfil está en modo solo lectura; solo se permiten consultas de lectura.' })
  ).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: '[readonly]' })).toBeVisible();
});

test('muestra el estado de conexión y reconecta automáticamente tras una caída de red', async ({
  page
}) => {
  await openApp(page, {});
  await openWorkspace(page);

  const status = page.locator('[data-profile-status="pg"]');
  await expect(status).toHaveAttribute('data-status', 'connected');
  await expect(status).toContainText('Conectado');
  const disconnected = page.locator('[data-profile-status="redis"]');
  await expect(disconnected).toHaveAttribute('data-status', 'disconnected');
  await expect(disconnected).toContainText('Sin conexión');

  await page.evaluate(() => {
    const globals = globalThis as any;
    globals.__mockQueryNetworkFailure = 1;
    globals.__mockConnectFailures = 2;
  });
  await runQuery(page, 'SELECT 1');

  await expect(status).toHaveAttribute('data-status', 'reconnecting');
  await expect(status).toContainText('Reconectando…');
  await expect(
    page.getByRole('status').filter({ hasText: 'Conexión perdida. Reconectando con «Tienda»…' })
  ).toBeVisible();
  await expect(status).toHaveAttribute('data-status', 'connected', { timeout: 10_000 });
  await expect(status).toContainText('Conectado');
  await expect(
    page.getByRole('status').filter({ hasText: 'Conexión restablecida con «Tienda».' })
  ).toBeVisible();

  const connectCalls = await page.evaluate(
    () => ((globalThis as any).__connectCalls ?? []) as { id: string; trustedFingerprint: string | null }[]
  );
  expect(connectCalls.map((call) => call.id)).toEqual(['pg', 'pg', 'pg', 'pg']);
  await expect(page.getByRole('treeitem', { name: 'orders', exact: true })).toBeVisible();
});
