import { loadSettings, writeSetting, type ThemePreference } from './settings';

export type { ThemePreference } from './settings';

const media = window.matchMedia('(prefers-color-scheme: dark)');

class Theme {
  preference = $state<ThemePreference>(loadSettings().theme);

  constructor() {
    this.apply();
    media.addEventListener('change', () => this.apply());
  }

  set(value: ThemePreference) {
    this.preference = value;
    writeSetting(localStorage, 'theme', value);
    this.apply();
  }

  private apply() {
    const dark = this.preference === 'dark' || (this.preference === 'system' && media.matches);
    document.documentElement.classList.toggle('dark', dark);
  }
}

export const theme = new Theme();
