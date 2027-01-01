import { expect, test } from '@playwright/test';
import {
  MAX_RESTORED_TABS,
  SESSION_FORMAT,
  SESSION_KEY,
  SESSION_VERSION,
  emptySessionSnapshot,
  isTabDirty,
  loadSessionSnapshot,
  sanitizeSessionSnapshot,
  saveSessionSnapshot,
  tabSelectionAfterClose,
  type SessionSnapshot,
  type TabSnapshot
} from '../src/lib/session/persist';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    data
  };
}

function snapshotTab(overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    profileId: 'pg',
    title: 'tienda.orders',
    text: 'SELECT * FROM public.orders',
    page: 0,
    executed: 'SELECT * FROM public.orders',
    resultIndex: 0,
    ...overrides
  };
}

test('sanitizeSessionSnapshot rechaza formatos y versiones desconocidas', () => {
  expect(sanitizeSessionSnapshot(null)).toEqual(emptySessionSnapshot());
  expect(sanitizeSessionSnapshot('roto')).toEqual(emptySessionSnapshot());
  expect(sanitizeSessionSnapshot({ format: 'otro', version: 1, tabs: [] })).toEqual(
    emptySessionSnapshot()
  );
  expect(sanitizeSessionSnapshot({ format: SESSION_FORMAT, version: 2, tabs: [] })).toEqual(
    emptySessionSnapshot()
  );
  expect(sanitizeSessionSnapshot({ format: SESSION_FORMAT, version: SESSION_VERSION })).toEqual(
    emptySessionSnapshot()
  );
});

test('sanitizeSessionSnapshot normaliza pestañas, perfiles y selección', () => {
  const raw: SessionSnapshot = {
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    tabs: [
      snapshotTab({ title: '  Consulta  ', page: 2, resultIndex: 1 }),
      { profileId: '   ', title: '', text: '', page: 0, executed: '', resultIndex: 0 },
      snapshotTab({ profileId: 'redis', title: 'x'.repeat(130), page: -3, resultIndex: -1 }),
      snapshotTab({ profileId: 'pg', title: 'otra', page: 1.5, text: 42, executed: 7 })
    ],
    currentIndex: 2
  };
  const clean = sanitizeSessionSnapshot(raw, new Set(['pg', 'redis']));
  expect(clean).toEqual({
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    tabs: [
      snapshotTab({ title: 'Consulta', page: 2, resultIndex: 1 }),
      snapshotTab({ profileId: 'redis', title: 'x'.repeat(120), page: 0, resultIndex: 0 }),
      snapshotTab({ title: 'otra', page: 0, text: '', executed: '', resultIndex: 0 })
    ],
    currentIndex: 1
  });

  const filtered = sanitizeSessionSnapshot(raw, new Set(['redis']));
  expect(filtered.tabs).toHaveLength(1);
  expect(filtered.tabs[0].profileId).toBe('redis');
  expect(filtered.currentIndex).toBe(0);

  const noCurrent = sanitizeSessionSnapshot(
    { ...raw, currentIndex: 99, tabs: [snapshotTab(), snapshotTab({ title: 'segunda' })] },
    new Set(['pg'])
  );
  expect(noCurrent.currentIndex).toBe(1);
});

test('sanitizeSessionSnapshot limita el número de pestañas restauradas', () => {
  const raw = {
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    tabs: Array.from({ length: MAX_RESTORED_TABS + 5 }, (_, index) =>
      snapshotTab({ title: `tab-${index}` })
    ),
    currentIndex: MAX_RESTORED_TABS + 2
  };
  const clean = sanitizeSessionSnapshot(raw);
  expect(clean.tabs).toHaveLength(MAX_RESTORED_TABS);
  expect(clean.tabs[0].title).toBe('tab-0');
  expect(clean.tabs.at(-1)?.title).toBe(`tab-${MAX_RESTORED_TABS - 1}`);
  expect(clean.currentIndex).toBe(MAX_RESTORED_TABS - 1);
});

test('loadSessionSnapshot y saveSessionSnapshot conservan la sesión', () => {
  const storage = memoryStorage();
  expect(loadSessionSnapshot(storage)).toEqual(emptySessionSnapshot());

  const saved = saveSessionSnapshot(storage, {
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    tabs: [snapshotTab({ profileId: 'redis', title: 'clave' })],
    currentIndex: 0
  });
  expect(saved.tabs).toHaveLength(1);
  const raw = JSON.parse(storage.data.get(SESSION_KEY) ?? '{}');
  expect(raw).toEqual(saved);
  expect(loadSessionSnapshot(storage)).toEqual(saved);
  expect(storage.getItem(SESSION_KEY)).toBe(storage.data.get(SESSION_KEY));
});

test('loadSessionSnapshot tolera JSON corrupto o almacenamiento con errores', () => {
  expect(loadSessionSnapshot(memoryStorage({ [SESSION_KEY]: '{roto' }))).toEqual(
    emptySessionSnapshot()
  );
  expect(loadSessionSnapshot(memoryStorage({ [SESSION_KEY]: '{"format":1}' }))).toEqual(
    emptySessionSnapshot()
  );
  const failing = {
    getItem: () => {
      throw new Error('sin acceso');
    },
    setItem: () => {
      throw new Error('sin acceso');
    }
  };
  expect(loadSessionSnapshot(failing)).toEqual(emptySessionSnapshot());
  expect(
    saveSessionSnapshot(failing, {
      format: SESSION_FORMAT,
      version: SESSION_VERSION,
      tabs: [snapshotTab()],
      currentIndex: 0
    }).tabs
  ).toHaveLength(1);
});

test('isTabDirty detecta texto nuevo o modificado sin confundir consultas ejecutadas', () => {
  expect(isTabDirty('', '')).toBe(false);
  expect(isTabDirty('   ', '')).toBe(false);
  expect(isTabDirty('SELECT 1', '')).toBe(true);
  expect(isTabDirty('SELECT 1', 'SELECT 1')).toBe(false);
  expect(isTabDirty('SELECT 2', 'SELECT 1')).toBe(true);
  expect(isTabDirty('SELECT 1 ', 'SELECT 1')).toBe(true);
  expect(isTabDirty('select 1', 'SELECT 1')).toBe(true);
});

test('tabSelectionAfterClose elige una pestaña vecina o conserva la activa', () => {
  expect(tabSelectionAfterClose([], null, 'a')).toBeNull();
  expect(tabSelectionAfterClose(['a'], 'a', 'a')).toBeNull();
  expect(tabSelectionAfterClose(['a', 'b', 'c'], 'b', 'b')).toBe('a');
  expect(tabSelectionAfterClose(['a', 'b', 'c'], 'a', 'a')).toBe('b');
  expect(tabSelectionAfterClose(['a', 'b', 'c'], 'c', 'c')).toBe('b');
  expect(tabSelectionAfterClose(['a', 'b', 'c'], 'b', 'c')).toBe('b');
  expect(tabSelectionAfterClose(['a', 'b'], 'c', 'a')).toBe('b');
  expect(tabSelectionAfterClose(['a', 'b'], null, 'a')).toBe('b');
});
