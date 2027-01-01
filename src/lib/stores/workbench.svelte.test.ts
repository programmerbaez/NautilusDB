import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS } from '$lib/history/history';
import { REDACTED } from '$lib/security/secrets';

type WorkbenchModule = typeof import('./workbench.svelte');
type SettingsModule = typeof import('./settings');

let workbench: WorkbenchModule['workbench'];
let settings: SettingsModule;

async function loadWorkbench(): Promise<void> {
  ({ workbench } = await import('./workbench.svelte'));
}

function historyStorage(): unknown[] {
  return JSON.parse(localStorage.getItem('nautilus.history') ?? '[]') as unknown[];
}

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  settings = await import('./settings');
  await loadWorkbench();
});

describe('Workbench: historial', () => {
  it('registra consultas nuevas al inicio, deduplica y conserva favoritos', () => {
    workbench.record('pg', 'SELECT 1');
    workbench.record('pg', 'SELECT 2');
    expect(workbench.history.map((entry) => entry.query)).toEqual(['SELECT 2', 'SELECT 1']);

    workbench.toggleFavorite('pg', 'SELECT 1');
    expect(workbench.history.find((entry) => entry.query === 'SELECT 1')?.favorite).toBe(true);

    workbench.record('pg', 'SELECT 1');
    expect(workbench.history.map((entry) => entry.query)).toEqual(['SELECT 1', 'SELECT 2']);
    expect(workbench.history[0].favorite).toBe(true);
    expect(workbench.history).toHaveLength(2);

    workbench.record('redis', 'GET clave');
    expect(workbench.history).toHaveLength(3);
    expect(workbench.history[0]).toMatchObject({ profileId: 'redis', query: 'GET clave' });

    const stored = historyStorage() as { query: string }[];
    expect(stored.map((entry) => entry.query)).toEqual(['GET clave', 'SELECT 1', 'SELECT 2']);
  });

  it('aplica el límite de 200 entradas y recorta al bajar el límite configurado', () => {
    for (let index = 0; index < 205; index += 1) {
      workbench.record('pg', `SELECT ${index}`);
    }
    expect(workbench.history).toHaveLength(200);
    expect(workbench.history[0].query).toBe('SELECT 204');
    expect(workbench.history[199].query).toBe('SELECT 5');
    expect(historyStorage()).toHaveLength(200);

    workbench.setHistoryLimit(50);
    expect(workbench.history).toHaveLength(50);
    expect(workbench.history[0].query).toBe('SELECT 204');
    expect(historyStorage()).toHaveLength(50);
    expect(localStorage.getItem('nautilus.historyLimit')).toBe('50');

    workbench.setHistoryLimit(250 as never);
    expect(workbench.historyLimit).toBe(50);
  });

  it('descarta consultas con secretos y redacta los secretos al exportar', () => {
    workbench.record('pg', "ALTER USER app WITH PASSWORD 's3cr3t'");
    workbench.record('pg', 'AUTH token-secreto');
    expect(workbench.history).toHaveLength(0);

    workbench.history = [
      { profileId: 'pg', query: 'AUTH token-secreto', at: 1_700_000_000_000, favorite: true },
      { profileId: 'pg', query: 'SELECT 1', at: 1_700_000_000_000 }
    ];
    const exported = JSON.parse(
      workbench.exportHistory(new Date('2026-01-02T03:04:05.000Z'))
    ) as {
      format: string;
      version: number;
      exportedAt: string;
      entries: { profileId: string; query: string; at: string; favorite?: boolean }[];
    };
    expect(exported.format).toBe('nautilusdb-history');
    expect(exported.version).toBe(1);
    expect(exported.exportedAt).toBe('2026-01-02T03:04:05.000Z');
    expect(exported.entries[0]).toEqual({
      profileId: 'pg',
      query: `AUTH ${REDACTED}`,
      at: new Date(1_700_000_000_000).toISOString(),
      favorite: true
    });
    expect(exported.entries[1].query).toBe('SELECT 1');
    expect(JSON.stringify(exported)).not.toContain('token-secreto');
  });

  it('limpia el historial de un perfil o de todos', () => {
    workbench.record('pg', 'SELECT 1');
    workbench.record('redis', 'GET clave');

    workbench.clear('pg');
    expect(workbench.history.map((entry) => entry.profileId)).toEqual(['redis']);
    expect(historyStorage()).toHaveLength(1);

    workbench.clearAll();
    expect(workbench.history).toEqual([]);
    expect(historyStorage()).toEqual([]);
  });

  it('poda entradas caducadas al cambiar la retención', () => {
    const now = Date.now();
    workbench.history = [
      { profileId: 'pg', query: 'SELECT vieja', at: now - 2 * DAY_MS },
      { profileId: 'pg', query: 'SELECT nueva', at: now - 60_000 }
    ];
    workbench.setHistoryRetentionDays(1);
    expect(workbench.history.map((entry) => entry.query)).toEqual(['SELECT nueva']);
    expect(localStorage.getItem('nautilus.historyRetentionDays')).toBe('1');

    workbench.setHistoryRetentionDays(0);
    workbench.pruneExpired();
    expect(workbench.history.map((entry) => entry.query)).toEqual(['SELECT nueva']);
    expect(workbench.historyRetentionDays).toBe(0);

    workbench.setHistoryRetentionDays(7);
    workbench.setHistoryRetentionDays(45 as never);
    expect(workbench.historyRetentionDays).toBe(7);
  });

  it('desactiva el historial limpiándolo y lo reactiva podando caducados', () => {
    const old = Date.now() - 40 * DAY_MS;
    localStorage.setItem(
      'nautilus.history',
      JSON.stringify([{ profileId: 'pg', query: 'SELECT antigua', at: old }])
    );

    workbench.setHistoryEnabled(false);
    expect(workbench.historyEnabled).toBe(false);
    expect(localStorage.getItem('nautilus.historyEnabled')).toBe('false');
    expect(workbench.history).toEqual([]);
    expect(historyStorage()).toEqual([]);

    workbench.record('pg', 'SELECT 1');
    expect(workbench.history).toEqual([]);

    workbench.history = [{ profileId: 'pg', query: 'SELECT antigua', at: old }];
    workbench.setHistoryEnabled(true);
    expect(workbench.historyEnabled).toBe(true);
    expect(workbench.history).toEqual([]);

    workbench.record('pg', 'SELECT 2');
    expect(workbench.history.map((entry) => entry.query)).toEqual(['SELECT 2']);
  });
});

describe('Workbench: preferencias', () => {
  it('expone los valores predeterminados', () => {
    expect(workbench.fontSize).toBe(13);
    expect(workbench.split).toBe(35);
    expect(workbench.pageSize).toBe(500);
    expect(workbench.queryTimeout).toBe(60);
    expect(workbench.confirmDestructive).toBe(true);
    expect(workbench.historyEnabled).toBe(true);
    expect(workbench.historyLimit).toBe(200);
    expect(workbench.historyRetentionDays).toBe(30);
    expect(workbench.editorLineNumbers).toBe(true);
    expect(workbench.editorWordWrap).toBe(false);
    expect(workbench.editorTabSize).toBe(2);
    expect(workbench.history).toEqual([]);
  });

  it('carga la configuración persistida al iniciar', async () => {
    vi.resetModules();
    localStorage.setItem('nautilus.font', '15');
    localStorage.setItem('nautilus.split', '42.5');
    localStorage.setItem('nautilus.pageSize', '1000');
    localStorage.setItem('nautilus.queryTimeout', '90');
    localStorage.setItem('nautilus.confirmDestructive', 'false');
    localStorage.setItem('nautilus.historyEnabled', 'true');
    localStorage.setItem('nautilus.editorWordWrap', 'true');
    localStorage.setItem('nautilus.editorTabSize', '4');
    localStorage.setItem(
      'nautilus.history',
      JSON.stringify([{ profileId: 'pg', query: 'SELECT guardada', at: Date.now() }])
    );
    await loadWorkbench();

    expect(workbench.fontSize).toBe(15);
    expect(workbench.split).toBe(42.5);
    expect(workbench.pageSize).toBe(1000);
    expect(workbench.queryTimeout).toBe(90);
    expect(workbench.confirmDestructive).toBe(false);
    expect(workbench.editorWordWrap).toBe(true);
    expect(workbench.editorTabSize).toBe(4);
    expect(workbench.history.map((entry) => entry.query)).toEqual(['SELECT guardada']);
  });

  it('cambia el tamaño de fuente y rota entre tamaños admitidos', () => {
    workbench.cycleFont();
    expect(workbench.fontSize).toBe(15);
    workbench.cycleFont();
    expect(workbench.fontSize).toBe(12);
    workbench.cycleFont();
    expect(workbench.fontSize).toBe(13);

    workbench.setFontSize(15);
    expect(workbench.fontSize).toBe(15);
    expect(localStorage.getItem('nautilus.font')).toBe('15');

    workbench.setFontSize(14 as never);
    expect(workbench.fontSize).toBe(15);
  });

  it('limita el divisor entre 15 y 75 sin redondear y lo persiste', () => {
    workbench.resize(10);
    expect(workbench.split).toBe(15);
    expect(localStorage.getItem('nautilus.split')).toBe('15');

    workbench.resize(90);
    expect(workbench.split).toBe(75);
    expect(localStorage.getItem('nautilus.split')).toBe('75');

    workbench.resize(33.333);
    expect(workbench.split).toBe(33.333);
    expect(JSON.parse(localStorage.getItem('nautilus.split') ?? '')).toBe(33.333);
  });

  it('valida el tamaño de página entre las opciones admitidas', () => {
    workbench.setPageSize(100);
    expect(workbench.pageSize).toBe(100);
    expect(localStorage.getItem('nautilus.pageSize')).toBe('100');

    workbench.setPageSize(5000);
    expect(workbench.pageSize).toBe(5000);

    workbench.setPageSize(250 as never);
    expect(workbench.pageSize).toBe(5000);
  });

  it('ajusta el tiempo límite al rango 5..600 redondeando e ignorando valores no finitos', () => {
    workbench.setQueryTimeout(2);
    expect(workbench.queryTimeout).toBe(5);
    expect(localStorage.getItem('nautilus.queryTimeout')).toBe('5');

    workbench.setQueryTimeout(999);
    expect(workbench.queryTimeout).toBe(600);

    workbench.setQueryTimeout(42.6);
    expect(workbench.queryTimeout).toBe(43);
    expect(localStorage.getItem('nautilus.queryTimeout')).toBe('43');

    workbench.setQueryTimeout(Number.NaN);
    expect(workbench.queryTimeout).toBe(43);
    workbench.setQueryTimeout(Number.POSITIVE_INFINITY);
    expect(workbench.queryTimeout).toBe(43);
  });

  it('persiste confirmación destructiva y opciones del editor', () => {
    workbench.setConfirmDestructive(false);
    expect(workbench.confirmDestructive).toBe(false);
    expect(localStorage.getItem('nautilus.confirmDestructive')).toBe('false');

    workbench.setEditorLineNumbers(false);
    workbench.setEditorWordWrap(true);
    workbench.setEditorTabSize(4);
    expect(workbench.editorLineNumbers).toBe(false);
    expect(workbench.editorWordWrap).toBe(true);
    expect(workbench.editorTabSize).toBe(4);
    expect(localStorage.getItem('nautilus.editorLineNumbers')).toBe('false');
    expect(localStorage.getItem('nautilus.editorWordWrap')).toBe('true');
    expect(localStorage.getItem('nautilus.editorTabSize')).toBe('4');

    workbench.setEditorTabSize(8 as never);
    expect(workbench.editorTabSize).toBe(4);
  });

  it('restablece los valores predeterminados y los guarda', () => {
    workbench.setFontSize(15);
    workbench.resize(60);
    workbench.setPageSize(1000);
    workbench.setQueryTimeout(120);
    workbench.setConfirmDestructive(false);
    workbench.setHistoryLimit(50);
    workbench.setHistoryRetentionDays(7);
    workbench.setEditorLineNumbers(false);
    workbench.setEditorWordWrap(true);
    workbench.setEditorTabSize(4);
    workbench.record('pg', 'SELECT 1');

    workbench.reset();

    expect(workbench.fontSize).toBe(settings.DEFAULT_SETTINGS.fontSize);
    expect(workbench.split).toBe(settings.DEFAULT_SETTINGS.split);
    expect(workbench.pageSize).toBe(settings.DEFAULT_SETTINGS.pageSize);
    expect(workbench.queryTimeout).toBe(settings.DEFAULT_SETTINGS.queryTimeout);
    expect(workbench.confirmDestructive).toBe(settings.DEFAULT_SETTINGS.confirmDestructive);
    expect(workbench.historyEnabled).toBe(settings.DEFAULT_SETTINGS.historyEnabled);
    expect(workbench.historyLimit).toBe(settings.DEFAULT_SETTINGS.historyLimit);
    expect(workbench.historyRetentionDays).toBe(settings.DEFAULT_SETTINGS.historyRetentionDays);
    expect(workbench.editorLineNumbers).toBe(settings.DEFAULT_SETTINGS.editorLineNumbers);
    expect(workbench.editorWordWrap).toBe(settings.DEFAULT_SETTINGS.editorWordWrap);
    expect(workbench.editorTabSize).toBe(settings.DEFAULT_SETTINGS.editorTabSize);
    expect(workbench.history.map((entry) => entry.query)).toEqual(['SELECT 1']);

    expect(localStorage.getItem('nautilus.font')).toBe('13');
    expect(localStorage.getItem('nautilus.split')).toBe('35');
    expect(localStorage.getItem('nautilus.pageSize')).toBe('500');
    expect(localStorage.getItem('nautilus.queryTimeout')).toBe('60');
    expect(localStorage.getItem('nautilus.confirmDestructive')).toBe('true');
    expect(localStorage.getItem('nautilus.historyEnabled')).toBe('true');
    expect(localStorage.getItem('nautilus.historyLimit')).toBe('200');
    expect(localStorage.getItem('nautilus.historyRetentionDays')).toBe('30');
    expect(localStorage.getItem('nautilus.editorLineNumbers')).toBe('true');
    expect(localStorage.getItem('nautilus.editorWordWrap')).toBe('false');
    expect(localStorage.getItem('nautilus.editorTabSize')).toBe('2');
  });
});
