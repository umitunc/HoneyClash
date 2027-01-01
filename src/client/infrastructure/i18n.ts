import { en, type TranslationKey } from './locales/en.js';
import { tr } from './locales/tr.js';
import { de } from './locales/de.js';
import { ru } from './locales/ru.js';
import { ar } from './locales/ar.js';

export type Locale = 'en' | 'tr' | 'de' | 'ru' | 'ar';

export interface LocaleOption {
  code: Locale;
  shortLabel: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LOCALES: readonly LocaleOption[] = [
  { code: 'en', shortLabel: 'EN', nativeName: 'English', dir: 'ltr' },
  { code: 'tr', shortLabel: 'TR', nativeName: 'Türkçe', dir: 'ltr' },
  { code: 'de', shortLabel: 'DE', nativeName: 'Deutsch', dir: 'ltr' },
  { code: 'ru', shortLabel: 'RU', nativeName: 'Русский', dir: 'ltr' },
  { code: 'ar', shortLabel: 'AR', nativeName: 'العربية', dir: 'rtl' },
];

const STORAGE_KEY = 'honeyclash_locale';
const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = { en, tr, de, ru, ar };

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'tr' || value === 'de' || value === 'ru' || value === 'ar';
}

export class I18nService {
  private locale: Locale = 'en';
  private readonly listeners = new Set<(locale: Locale) => void>();

  constructor() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (isLocale(saved)) {
        this.locale = saved;
      }
    } catch {
      this.locale = 'en';
    }
  }

  getLocale(): Locale {
    return this.locale;
  }

  getLocaleMeta(code: Locale = this.locale): LocaleOption {
    return SUPPORTED_LOCALES.find((item) => item.code === code) ?? SUPPORTED_LOCALES[0];
  }

  getDefaultNames(): readonly string[] {
    return SUPPORTED_LOCALES.map((item) => DICTIONARIES[item.code]['lobby.defaultName']);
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
    const meta = this.getLocaleMeta();
    document.documentElement.lang = this.locale;
    document.documentElement.dir = meta.dir;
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

    document.querySelectorAll<HTMLElement>('[data-lang]').forEach((btn) => {
      const isActive = btn.dataset.lang === this.locale;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    const badgeCode = document.getElementById('lang-badge-code');
    if (badgeCode) badgeCode.textContent = meta.shortLabel;
  }
}

export const i18n = new I18nService();
