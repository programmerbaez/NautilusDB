import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ConnectionProfile,
  DbObject,
  QueryResult
} from '$lib/types/database';

const bridge = vi.hoisted(() => ({
  executeQuery: vi.fn(),
  defaultQuery: vi.fn(),
  cancelQuery: vi.fn()
}));

vi.mock('$lib/services/tauri-bridge', () => bridge);

type SessionModule = typeof import('./session.svelte');
type WorkbenchModule = typeof import('./workbench.svelte');
type ToastModule = typeof import('./toast.svelte');

let session: SessionModule['session'];
let workbench: WorkbenchModule['workbench'];
let toasts: ToastModule['toasts'];

const orders: DbObject = { schema: 'public', name: 'orders', kind: 'table' };

function profile(overrides: Partial<ConnectionProfile> = {}): ConnectionProfile {
  return {
    id: 'pg',
    name: 'Tienda',
    engine: 'postgresql',
    host: 'localhost',
    port: 5432,
    database: 'shop',
    user: 'postgres',
    sslMode: 'prefer',
    tlsCaPath: '',
    tlsClientCertPath: '',
    tlsClientKeyPath: '',
    tlsVerifyHostname: true,
    ssh: null,
    ...overrides
  };
}

function table(rows = 2): QueryResult {
  return {
    type: 'table',
    columns: [{ name: 'id', typeName: 'bigint', kind: 'number' }],
    rows: Array.from({ length: rows }, (_, index) => [
      { kind: 'number', value: String(index + 1) }
    ]),
    affected: 0,
    hasMore: false
  };
}

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  bridge.executeQuery.mockReset();
  bridge.defaultQuery.mockReset();
  bridge.cancelQuery.mockReset();
  const sessionModule = await import('./session.svelte');
  session = sessionModule.session;
  ({ workbench } = await import('./workbench.svelte'));
  ({ toasts } = await import('./toast.svelte'));
});

describe('Session: pestañas', () => {
  it('añade pestañas con título predeterminado o personalizado y selecciona el perfil', () => {
    const pg = profile();
    const first = session.add(pg);
    expect(session.tabs).toEqual([first]);
    expect(session.current).toBe(first);
    expect(first.title).toBe('Tienda');

    const second = session.add(pg, 'Personalizada');
    expect(session.tabs).toEqual([first, second]);
    expect(session.current).toBe(second);
    expect(second.title).toBe('Personalizada');

    session.select(profile({ name: 'Tienda actualizada' }));
    expect(session.tabs).toHaveLength(2);
    expect(session.current).toBe(first);
    expect(first.profile.name).toBe('Tienda actualizada');

    session.select(profile({ id: 'redis', name: 'Caché', engine: 'redis' }));
    expect(session.tabs).toHaveLength(3);
    expect(session.current?.title).toBe('Caché');
  });

  it('renombra recortando espacios y rechaza títulos vacíos', () => {
    const tab = session.add(profile());
    expect(session.rename(tab, '  Pedidos del mes  ')).toBe(true);
    expect(tab.title).toBe('Pedidos del mes');
    expect(session.rename(tab, '   ')).toBe(false);
    expect(tab.title).toBe('Pedidos del mes');
    expect(session.rename(tab, 'x'.repeat(140))).toBe(true);
    expect(tab.title).toHaveLength(120);
  });

  it('al cerrar una pestaña activa elige la anterior y conserva la actual si es otra', () => {
    const pg = profile();
    const first = session.add(pg, 'uno');
    const second = session.add(pg, 'dos');
    const third = session.add(pg, 'tres');

    session.current = second;
    session.close(second);
    expect(session.tabs).toEqual([first, third]);
    expect(session.current).toBe(first);

    session.current = third;
    session.close(first);
    expect(session.tabs).toEqual([third]);
    expect(session.current).toBe(third);

    session.close(third);
    expect(session.tabs).toEqual([]);
    expect(session.current).toBeNull();
  });

  it('pide confirmación para cerrar una pestaña con cambios y permite cancelar o confirmar', () => {
    const tab = session.add(profile(), 'Cambios');
    tab.text = 'SELECT 1';
    expect(tab.dirty).toBe(true);

    expect(session.requestClose(tab)).toBe(false);
    expect(session.pendingClose).toBe(tab);
    expect(session.tabs).toContain(tab);

    session.cancelClose();
    expect(session.pendingClose).toBeNull();
    expect(session.tabs).toContain(tab);

    expect(session.requestClose(tab)).toBe(false);
    session.confirmClose();
    expect(session.pendingClose).toBeNull();
    expect(session.tabs).toHaveLength(0);
    expect(session.current).toBeNull();
  });

  it('cierra sin confirmar si el texto coincide con la consulta ejecutada', async () => {
    bridge.executeQuery.mockResolvedValue(table());
    const tab = session.add(profile(), 'Limpia');
    tab.text = 'SELECT 1';
    await tab.run('SELECT 1');
    expect(tab.dirty).toBe(false);

    expect(session.requestClose(tab)).toBe(true);
    expect(session.pendingClose).toBeNull();
    expect(session.tabs).toHaveLength(0);
  });

  it('forget cierra todas las pestañas de un perfil y mantiene las demás', () => {
    const pg = profile();
    const other = profile({ id: 'redis', name: 'Caché', engine: 'redis' });
    const first = session.add(pg, 'a');
    const second = session.add(pg, 'b');
    const third = session.add(other, 'c');
    session.current = second;

    session.forget('pg');
    expect(session.tabs).toEqual([third]);
    expect(session.current).toBe(third);
    expect(session.tabs.some((tab) => tab === first || tab === second)).toBe(false);
  });
});

describe('Tab: ejecución y resultados', () => {
  it('abre el objeto con la consulta predeterminada y registra el historial', async () => {
    const pg = profile();
    const query = 'SELECT * FROM "public"."orders";';
    bridge.defaultQuery.mockResolvedValue(query);
    bridge.executeQuery.mockResolvedValue(table(3));

    await session.openObject(pg, orders);

    expect(bridge.defaultQuery).toHaveBeenCalledWith('pg', 'public', 'orders');
    expect(session.tabs).toHaveLength(1);
    const tab = session.tabs[0];
    expect(tab.title).toBe('public.orders');
    expect(tab.text).toBe(query);
    expect(tab.lastExecuted).toBe(query);
    expect(tab.result?.type).toBe('table');
    expect(tab.busy).toBe(false);
    expect(bridge.executeQuery).toHaveBeenCalledWith(
      'pg',
      query,
      0,
      workbench.pageSize,
      workbench.queryTimeout,
      expect.any(String)
    );
    expect(workbench.history[0]).toMatchObject({ profileId: 'pg', query });

    await session.openObject(pg, orders);
    expect(session.tabs).toHaveLength(1);
    expect(session.current).toBe(tab);
    expect(bridge.executeQuery).toHaveBeenCalledTimes(1);
  });

  it('openObject reutiliza una pestaña restaurada y reejecuta consultas de lectura', async () => {
    const pg = profile();
    const query = 'SELECT * FROM "public"."orders";';
    const tab = session.add(pg, 'public.orders');
    tab.hydrate({
      profileId: 'pg',
      title: 'public.orders',
      text: query,
      page: 1,
      executed: query,
      resultIndex: 0,
      columnWidths: { id: 120 }
    });
    expect(tab.restored).toBe(true);
    expect(tab.result).toBeNull();
    bridge.executeQuery.mockResolvedValue(table(2));

    await session.openObject(pg, orders);

    expect(session.tabs).toHaveLength(1);
    expect(bridge.executeQuery).toHaveBeenCalledTimes(1);
    expect(bridge.executeQuery).toHaveBeenCalledWith(
      'pg',
      query,
      1,
      workbench.pageSize,
      workbench.queryTimeout,
      expect.any(String)
    );
    expect(tab.result?.type).toBe('table');
    expect(tab.page).toBe(1);
    expect(tab.restored).toBe(false);
    expect(workbench.history).toHaveLength(0);
  });

  it('openObject no reejecuta una pestaña restaurada con una sentencia de escritura', async () => {
    const pg = profile();
    const tab = session.add(pg, 'public.orders');
    tab.hydrate({
      profileId: 'pg',
      title: 'public.orders',
      text: 'DELETE FROM orders',
      page: 0,
      executed: 'DELETE FROM orders',
      resultIndex: 0
    });

    await session.openObject(pg, orders);

    expect(session.current).toBe(tab);
    expect(bridge.executeQuery).not.toHaveBeenCalled();
  });

  it('openObject expone el error y avisa con un toast si falla la consulta predeterminada', async () => {
    const pg = profile();
    bridge.defaultQuery.mockRejectedValue({ code: 'invalid', message: 'No existe' });

    await session.openObject(pg, orders);

    const tab = session.tabs[0];
    expect(tab.error).toMatchObject({ code: 'invalid', message: 'No existe' });
    expect(bridge.executeQuery).not.toHaveBeenCalled();
    expect(toasts.items.some((item) => item.kind === 'error')).toBe(true);
    toasts.dismissKind('error');
  });

  it('pagina conservando el tamaño de página y sin volver a registrar historial', async () => {
    bridge.executeQuery.mockResolvedValue(table(3));
    const pg = profile({ timeoutSecs: 12 });
    const tab = session.add(pg);
    workbench.setPageSize(100);

    await tab.run('SELECT * FROM orders');
    expect(bridge.executeQuery).toHaveBeenCalledWith(
      'pg',
      'SELECT * FROM orders',
      0,
      100,
      12,
      expect.any(String)
    );
    expect(tab.page).toBe(0);
    expect(tab.pageSize).toBe(100);
    expect(workbench.history).toHaveLength(1);

    workbench.setPageSize(500);
    await tab.turn(1);
    expect(bridge.executeQuery).toHaveBeenLastCalledWith(
      'pg',
      'SELECT * FROM orders',
      1,
      100,
      12,
      expect.any(String)
    );
    expect(tab.page).toBe(1);
    expect(tab.pageSize).toBe(100);
    expect(workbench.history).toHaveLength(1);
  });

  it('ignora consultas vacías o mientras hay una consulta en curso', async () => {
    let resolveQuery: (value: QueryResult) => void = () => {};
    bridge.executeQuery.mockReturnValue(
      new Promise<QueryResult>((resolve) => {
        resolveQuery = resolve;
      })
    );
    const tab = session.add(profile());

    await tab.run('   ');
    expect(bridge.executeQuery).not.toHaveBeenCalled();

    const pending = tab.run('SELECT 1');
    expect(tab.busy).toBe(true);
    expect(tab.activeQueryId).not.toBeNull();
    await tab.run('SELECT 2');
    expect(bridge.executeQuery).toHaveBeenCalledTimes(1);
    expect(bridge.executeQuery).toHaveBeenCalledWith(
      'pg',
      'SELECT 1',
      0,
      workbench.pageSize,
      workbench.queryTimeout,
      expect.any(String)
    );

    resolveQuery(table());
    await pending;
    expect(tab.busy).toBe(false);
    expect(tab.activeQueryId).toBeNull();
  });

  it('guarda el error de ejecución sin marcar la consulta como ejecutada', async () => {
    bridge.executeQuery.mockRejectedValue({
      code: 'auth',
      message: 'Fallo de autenticación',
      action: 'Revisa el usuario y la contraseña del perfil.',
      detail: 'Contraseña incorrecta'
    });
    const tab = session.add(profile());
    tab.text = 'SELECT fail';

    await tab.run('SELECT fail');

    expect(tab.error).toMatchObject({ code: 'auth' });
    expect(tab.result).toBeNull();
    expect(tab.lastExecuted).toBe('');
    expect(tab.dirty).toBe(true);
    expect(toasts.items.some((item) => item.kind === 'error')).toBe(true);
    toasts.dismissKind('error');
  });

  it('selecciona resultados múltiples acotando el índice', async () => {
    bridge.executeQuery.mockResolvedValue({
      type: 'multi',
      results: [table(1), table(2)]
    });
    const tab = session.add(profile());

    await tab.run('SELECT 1; SELECT 2;');
    expect(tab.results).toHaveLength(2);
    expect(tab.activeResult).toBe(tab.results[0]);

    tab.selectResult(5);
    expect(tab.resultIndex).toBe(1);
    expect(tab.activeResult).toBe(tab.results[1]);
    tab.selectResult(-3);
    expect(tab.resultIndex).toBe(0);
  });
});
