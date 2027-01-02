import { assetUrl } from '../infrastructure/assetUrl.js';

export type BeeAvatarId = 'gold' | 'blue';

const STORAGE_KEY = 'honeyclash_selected_bee';

const BEE_AVATAR_SRC: Record<BeeAvatarId, string> = {
  gold: assetUrl('/assets/logo/left-bee.webp'),
  blue: assetUrl('/assets/logo/right-bee.webp'),
};

export function getBeeAvatarSrc(bee: BeeAvatarId): string {
  return BEE_AVATAR_SRC[bee];
}

export class PlayerSelectModal {
  private selected: BeeAvatarId = this.loadSaved();
  private readonly modal = document.getElementById('player-select-modal')!;
  private readonly card = document.getElementById('player-select-card')!;
  private readonly lobbyAvatarBtn = document.getElementById('btn-avatar-select')!;
  private readonly lobbyAvatarImg = document.getElementById('lobby-avatar-img') as HTMLImageElement;
  private readonly optionBtns: NodeListOf<HTMLButtonElement>;

  constructor(private readonly onChange?: (bee: BeeAvatarId) => void) {
    this.optionBtns = this.modal.querySelectorAll<HTMLButtonElement>('[data-bee]');
    this.applySelection(this.selected, false);
    this.bind();
  }

  getSelected(): BeeAvatarId {
    return this.selected;
  }

  open(): void {
    this.applySelection(this.selected, false);
    this.modal.classList.remove('hidden');
  }

  close(): void {
    this.modal.classList.add('hidden');
  }

  private loadSaved(): BeeAvatarId {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'blue' || saved === 'gold') return saved;
    } catch {
      // Ignore storage errors.
    }
    return 'gold';
  }

  private save(bee: BeeAvatarId): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, bee);
    } catch {
      // Ignore storage errors.
    }
  }

  private applySelection(bee: BeeAvatarId, animate: boolean): void {
    const changed = this.selected !== bee;
    this.selected = bee;
    this.card.dataset.theme = bee;
    this.lobbyAvatarBtn.dataset.bee = bee;
    this.lobbyAvatarImg.src = getBeeAvatarSrc(bee);

    this.optionBtns.forEach((btn) => {
      const isSelected = btn.dataset.bee === bee;
      btn.classList.toggle('is-selected', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    });

    if (animate && changed) {
      this.card.classList.remove('is-switching');
      void this.card.offsetWidth;
      this.card.classList.add('is-switching');
    }

    if (changed) {
      this.save(bee);
      this.onChange?.(bee);
    }
  }

  private bind(): void {
    this.lobbyAvatarBtn.addEventListener('click', () => this.open());
    document.getElementById('btn-player-select-close')?.addEventListener('click', () => this.close());
    document.getElementById('btn-player-select-confirm')?.addEventListener('click', () => this.close());

    this.optionBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const bee = btn.dataset.bee;
        if (bee === 'gold' || bee === 'blue') {
          this.applySelection(bee, true);
        }
      });
    });

    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.modal.classList.contains('hidden')) {
        this.close();
      }
    });
  }
}
