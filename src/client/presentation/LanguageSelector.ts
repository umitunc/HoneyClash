import { i18n, isLocale, SUPPORTED_LOCALES } from '../infrastructure/i18n.js';

export class LanguageSelector {
  private readonly triggerBtn = document.getElementById('btn-lang-select');
  private readonly badgeCode = document.getElementById('lang-badge-code');
  private readonly modal = document.getElementById('lang-modal');
  private readonly list = document.getElementById('lang-option-list');

  constructor() {
    this.renderOptions();
    this.syncBadge();
    this.bind();
    i18n.onChange(() => {
      this.syncBadge();
      this.syncActiveOption();
    });
  }

  open(): void {
    if (!this.modal) return;
    this.syncActiveOption();
    this.modal.classList.remove('hidden');
    this.triggerBtn?.setAttribute('aria-expanded', 'true');
  }

  close(): void {
    if (!this.modal) return;
    this.modal.classList.add('hidden');
    this.triggerBtn?.setAttribute('aria-expanded', 'false');
  }

  private isOpen(): boolean {
    return this.modal !== null && !this.modal.classList.contains('hidden');
  }

  private renderOptions(): void {
    if (!this.list) return;
    this.list.innerHTML = '';

    for (const locale of SUPPORTED_LOCALES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lang-option-btn';
      btn.dataset.lang = locale.code;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(locale.code === i18n.getLocale()));
      btn.dir = locale.dir;

      const chip = document.createElement('span');
      chip.className = 'lang-option-code';
      chip.textContent = locale.shortLabel;

      const name = document.createElement('span');
      name.className = 'lang-option-name';
      name.textContent = locale.nativeName;

      const check = document.createElement('span');
      check.className = 'material-symbols-rounded lang-option-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = 'check_circle';

      btn.append(chip, name, check);
      btn.addEventListener('click', () => {
        if (isLocale(btn.dataset.lang)) {
          i18n.setLocale(btn.dataset.lang);
          this.close();
        }
      });

      this.list.appendChild(btn);
    }
  }

  private syncBadge(): void {
    if (this.badgeCode) {
      this.badgeCode.textContent = i18n.getLocaleMeta().shortLabel;
    }
  }

  private syncActiveOption(): void {
    if (!this.list) return;
    const current = i18n.getLocale();
    this.list.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
      const active = btn.dataset.lang === current;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  private bind(): void {
    this.triggerBtn?.addEventListener('click', () => {
      if (this.isOpen()) this.close();
      else this.open();
    });

    document.getElementById('btn-lang-close')?.addEventListener('click', () => this.close());

    this.modal?.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen()) {
        this.close();
      }
    });
  }
}
