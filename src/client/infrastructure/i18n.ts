import { en, type TranslationKey } from './locales/en.js';
import { tr } from './locales/tr.js';

export type Locale = 'en' | 'tr';

const STORAGE_KEY = 'honeyclash_locale';
const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = { en, tr };

export class I18nService {
  private locale: Locale = 'en';
  private readonly listeners = new Set<(locale: Locale) => void>();

  constructor() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'tr') {
        this.locale = saved;
      }
    } catch {
      this.locale = 'en';
    }
  }

  getLocale(): Locale {
    return this.locale;
  }

  setLocale(next: Locale): void {
    if (this.locale === next) return;
    this.locale = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in private browsing
    }
    this.applyToDom();
    for (const cb of this.listeners) cb(next);
  }

  onChange(cb: (locale: Locale) => void): void {
    this.listeners.add(cb);
  }

  t(key: TranslationKey, params?: Record<string, string | number>): string {
    const raw = DICTIONARIES[this.locale][key] ?? DICTIONARIES.en[key] ?? key;
    if (!params) return raw;
    return raw.replace(/\{(\w+)\}/g, (_, k: string) =>
      k in params ? String(params[k]) : `{${k}}`,
    );
  }

  applyToDom(): void {
    document.documentElement.lang = this.locale;
    document.title = this.t('page.title');

    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n as TranslationKey | undefined;
      if (key) el.textContent = this.t(key);
    });

    document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach((el) => {
      const key = el.dataset.i18nPlaceholder as TranslationKey | undefined;
      if (key) el.placeholder = this.t(key);
    });

    document.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
      const key = el.dataset.i18nTitle as TranslationKey | undefined;
      if (key) el.title = this.t(key);
    });

    // Update active state on language buttons
    document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === this.locale);
    });
  }
}

export const i18n = new I18nService();
