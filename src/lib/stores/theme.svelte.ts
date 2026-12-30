export type ThemePreference = 'system' | 'light' | 'dark';

const KEY = 'nautilus.theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');

function load(): ThemePreference {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch { /* almacenamiento no disponible */ }
  return 'system';
}

class Theme {
  preference = $state<ThemePreference>(load());

  constructor() {
    this.apply();
    media.addEventListener('change', () => this.apply());
  }

  set(value: ThemePreference) {
    this.preference = value;
    try { localStorage.setItem(KEY, value); } catch { /* se mantiene en memoria */ }
    this.apply();
  }

  private apply() {
    const dark = this.preference === 'dark' || (this.preference === 'system' && media.matches);
    document.documentElement.classList.toggle('dark', dark);
  }
}

export const theme = new Theme();
