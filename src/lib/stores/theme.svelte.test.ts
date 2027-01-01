import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeMedia {
  matches: boolean;
  setDark(matches: boolean): void;
  emitChange(): void;
}

type ThemeModule = typeof import('./theme.svelte');

const originalMatchMedia = window.matchMedia;

let theme: ThemeModule['theme'];

function installMatchMedia(initialDark: boolean): FakeMedia {
  const listeners = new Set<() => void>();
  const fake: FakeMedia = {
    matches: initialDark,
    setDark(matches: boolean) {
      fake.matches = matches;
    },
    emitChange() {
      for (const listener of listeners) listener();
    }
  };
  const mock: typeof window.matchMedia = (query: string) => ({
    get matches() {
      return fake.matches;
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject | null) => {
      if (typeof listener === 'function') listeners.add(listener as () => void);
    },
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false
  });
  window.matchMedia = mock;
  return fake;
}

async function loadTheme(): Promise<void> {
  ({ theme } = await import('./theme.svelte'));
}

function isDark(): boolean {
  return document.documentElement.classList.contains('dark');
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  document.documentElement.classList.remove('dark');
  document.documentElement.removeAttribute('lang');
});

describe('Theme', () => {
  it('con preferencia system sigue el esquema oscuro del sistema', async () => {
    const media = installMatchMedia(true);
    await loadTheme();

    expect(theme.preference).toBe('system');
    expect(isDark()).toBe(true);

    media.setDark(false);
    media.emitChange();
    expect(isDark()).toBe(false);

    media.setDark(true);
    media.emitChange();
    expect(isDark()).toBe(true);
  });

  it('carga la preferencia guardada y aplica el tema al iniciar', async () => {
    installMatchMedia(false);
    localStorage.setItem('nautilus.theme', 'dark');

    await loadTheme();

    expect(theme.preference).toBe('dark');
    expect(isDark()).toBe(true);
  });

  it('ignora un valor inválido guardado y usa system', async () => {
    installMatchMedia(true);
    localStorage.setItem('nautilus.theme', 'neon');

    await loadTheme();

    expect(theme.preference).toBe('system');
    expect(isDark()).toBe(true);
  });

  it('permite fijar light, dark y system persistiendo la elección', async () => {
    const media = installMatchMedia(false);
    await loadTheme();
    expect(isDark()).toBe(false);

    theme.set('dark');
    expect(theme.preference).toBe('dark');
    expect(isDark()).toBe(true);
    expect(localStorage.getItem('nautilus.theme')).toBe('dark');

    theme.set('light');
    expect(theme.preference).toBe('light');
    expect(isDark()).toBe(false);
    expect(localStorage.getItem('nautilus.theme')).toBe('light');

    media.setDark(true);
    media.emitChange();
    expect(isDark()).toBe(false);

    theme.set('system');
    expect(theme.preference).toBe('system');
    expect(localStorage.getItem('nautilus.theme')).toBe('system');
    expect(isDark()).toBe(true);
  });
});
