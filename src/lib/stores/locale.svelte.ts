import {
  catalogs,
  translateMessage,
  type Catalog,
  type Locale,
  type MessageKey
} from '$lib/i18n/catalog';
import { loadSettings, writeSetting } from './settings';

export type { Locale } from '$lib/i18n/catalog';
export type LocalePreference = 'system' | Locale;

function detectSystemLocale(): Locale {
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  return languages.some((language) => language.toLowerCase().startsWith('es')) ? 'es' : 'en';
}

class I18n {
  preference = $state<LocalePreference>(loadSettings().locale);
  private system = $state<Locale>(detectSystemLocale());
  locale = $derived<Locale>(this.preference === 'system' ? this.system : this.preference);
  catalog = $derived<Catalog>(catalogs[this.locale]);

  constructor() {
    document.documentElement.lang = this.locale;
    window.addEventListener('languagechange', () => {
      this.system = detectSystemLocale();
      document.documentElement.lang = this.locale;
    });
  }

  set(value: LocalePreference) {
    this.preference = value;
    writeSetting(localStorage, 'locale', value);
    document.documentElement.lang = this.locale;
  }

  translate(key: MessageKey, params?: Record<string, string | number>): string {
    return translateMessage(this.catalog, key, params);
  }
}

export const i18n = new I18n();

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return i18n.translate(key, params);
}
