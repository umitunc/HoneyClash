import type {
  MatchSnapshot,
  MatchSummary,
  TeamSide,
} from '../../shared/domain/types.js';
import type { BotDifficulty } from '../../shared/protocol/messages.js';
import { i18n } from '../infrastructure/i18n.js';
import {
  loadLobbyPreferences,
  saveLobbyPreferences,
  type GameMode,
  type MatchDurationSec,
} from '../infrastructure/lobbyPreferences.js';
import { renderMatchHud } from './HudRenderer.js';
import { LanguageSelector } from './LanguageSelector.js';
import { PlayerSelectModal, type BeeAvatarId } from './PlayerSelectModal.js';
import { ResultScreen } from './ResultScreen.js';

export interface UiActions {
  onQuickMatch: (name: string, durationSec: number, preferredSide: TeamSide) => void;
  onCreateRoom: (name: string, durationSec: number, preferredSide: TeamSide) => void;
  onJoinRoom: (name: string, code: string) => void;
  onBotMatch: (
    name: string,
    durationSec: number,
    difficulty: BotDifficulty,
    preferredSide: TeamSide,
  ) => void;
  onCancelWait: () => void;
  onRematch: () => void;
  onBackToLobby: () => void;
  onToggleMute: () => boolean;
  onToggleMusic: () => boolean;
  onUiClick: () => void;
  onHudReturnHome: () => void;
  onHudLand: () => void;
  onHudSting: () => void;
  onToggleCamera: () => void;
}

export class UiController {
  private selectedDuration: MatchDurationSec = 60;
  private selectedDifficulty: BotDifficulty = 'normal';
  private selectedMode: GameMode = 'solo';
  private lastConnected = false;
  private lastPingMs: number | null = null;
  private lastFps = 60;
  private readonly el = {
    netBadge: document.getElementById('net-badge')!,
    netText: document.getElementById('net-text')!,
    lobby: document.getElementById('lobby-overlay')!,
    waiting: document.getElementById('waiting-overlay')!,
    waitingTitle: document.getElementById('waiting-title')!,
    waitingSub: document.getElementById('waiting-sub')!,
    roomCodeBox: document.getElementById('room-code-box')!,
    roomCodeDisplay: document.getElementById('room-code-display')!,
    lobbyError: document.getElementById('lobby-error')!,
    nickname: document.getElementById('nickname-input') as HTMLInputElement,
    roomCodeInput: document.getElementById('room-code-input') as HTMLInputElement,
    countdown: document.getElementById('countdown-overlay')!,
    countdownNumber: document.getElementById('countdown-number')!,
    countdownNames: document.getElementById('countdown-names')!,
    vsLeftName: document.getElementById('vs-left-name')!,
    vsRightName: document.getElementById('vs-right-name')!,
    teamBadge: document.getElementById('team-assign-badge')!,
    hud: document.getElementById('hud-overlay')!,
    leftCard: document.getElementById('hive-card-left')!,
    rightCard: document.getElementById('hive-card-right')!,
    leftName: document.getElementById('left-name')!,
    rightName: document.getElementById('right-name')!,
    leftScore: document.getElementById('left-score')!,
    rightScore: document.getElementById('right-score')!,
    leftHoneyBar: document.getElementById('left-honey-bar')!,
    rightHoneyBar: document.getElementById('right-honey-bar')!,
    timer: document.getElementById('match-timer')!,
    raiderAlert: document.getElementById('raider-alert')!,
    toasts: document.getElementById('toast-container')!,
    hpValue: document.getElementById('hp-value')!,
    hpFill: document.getElementById('hp-fill')!,
    pollenValue: document.getElementById('pollen-value')!,
    pollenFill: document.getElementById('pollen-fill')!,
    homeBtn: document.getElementById('btn-hud-home')!,
    homeFill: document.getElementById('home-boost-fill')!,
    homeRing: document.getElementById('home-ring-fill') as unknown as SVGCircleElement | null,
    homeStatus: document.getElementById('home-boost-status')!,
    landBtn: document.getElementById('btn-hud-land')!,
    landRing: document.getElementById('land-ring-fill') as unknown as SVGCircleElement | null,
    landStatus: document.getElementById('land-status')!,
    stingChip: document.getElementById('sting-chip')!,
    stingRing: document.getElementById('sting-ring-fill') as unknown as SVGCircleElement | null,
    stingStatus: document.getElementById('sting-status')!,
    camToggleBtn: document.getElementById('btn-camera-toggle'),
    camToggleIcon: document.getElementById('cam-toggle-icon'),
    camToggleBadge: document.getElementById('cam-toggle-badge'),
    touchControls: document.getElementById('touch-controls')!,
    btnSfxToggle: document.getElementById('btn-sfx-toggle')!,
    btnMusicToggle: document.getElementById('btn-music-toggle')!,
    btnSettings: document.getElementById('btn-settings')!,
    settingsModal: document.getElementById('settings-modal')!,
    btnSettingsTouch: document.getElementById('btn-settings-touch')!,
    howToPlayModal: document.getElementById('how-to-play-modal')!,
    result: document.getElementById('result-overlay')!,
    resultTitle: document.getElementById('result-title')!,
    resLeftName: document.getElementById('res-left-name')!,
    resRightName: document.getElementById('res-right-name')!,
    resLeftScore: document.getElementById('res-left-score')!,
    resRightScore: document.getElementById('res-right-score')!,
    resFlowers: document.getElementById('res-flowers')!,
    resHands: document.getElementById('res-hands')!,
    resDuration: document.getElementById('res-duration')!,
  };

  private touchEnabled = (() => {
    try {
      const saved = window.localStorage.getItem('honeyclash_touch_controls');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // Ignore storage access errors.
    }
    return window.matchMedia('(pointer: coarse)').matches;
  })();
  private readonly resultScreen = new ResultScreen();
  private readonly playerSelectModal: PlayerSelectModal;
  private readonly languageSelector: LanguageSelector;
  private introPlayed = false;
  private introTimer: number | null = null;

  constructor(private readonly actions: UiActions) {
    this.playerSelectModal = new PlayerSelectModal();
    this.languageSelector = new LanguageSelector();
    this.restoreLobbyPreferences();
    this.bind();
    i18n.applyToDom();
    this.syncDefaultNickname();
    this.syncDurationPills();
    this.syncTouchToggleUi();
    i18n.onChange(() => {
      this.syncDefaultNickname();
      this.syncDurationPills();
      this.syncTouchToggleUi();
      this.renderNetBadge();
    });
  }

  private restoreLobbyPreferences(): void {
    const prefs = loadLobbyPreferences();
    this.selectedDuration = prefs.durationSec;
    this.selectedDifficulty = prefs.difficulty;
    this.selectedMode = prefs.mode;
    if (prefs.nickname) {
      this.el.nickname.value = prefs.nickname;
    }

    document.querySelectorAll<HTMLButtonElement>('#duration-pills .pill').forEach((pill) => {
      const sec = Number(pill.dataset.sec);
      pill.classList.toggle('active', sec === this.selectedDuration);
    });

    document.querySelectorAll<HTMLButtonElement>('#difficulty-pills .pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.diff === this.selectedDifficulty);
    });

    document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      const active = btn.dataset.mode === this.selectedMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  private setIcon(el: HTMLElement, iconName: string): void {
    const icon = el.querySelector('.material-symbols-rounded');
    if (icon) icon.textContent = iconName;
    else el.innerHTML = `<span class="material-symbols-rounded ui-icon">${iconName}</span>`;
  }

  getSelectedBee(): BeeAvatarId {
    return this.playerSelectModal.getSelected();
  }

  getPreferredSide(): TeamSide {
    return this.playerSelectModal.getSelected() === 'blue' ? 'right' : 'left';
  }

  setAudioStates(sfxMuted: boolean, musicMuted: boolean): void {
    const sfxIcon = sfxMuted ? 'volume_off' : 'volume_up';
    const musicIcon = musicMuted ? 'music_off' : 'music_note';
    this.setIcon(this.el.btnSfxToggle, sfxIcon);
    this.el.btnSfxToggle.classList.toggle('muted', sfxMuted);
    this.setIcon(this.el.btnMusicToggle, musicIcon);
    this.el.btnMusicToggle.classList.toggle('muted', musicMuted);
  }

  setConnectionStatus(connected: boolean, pingMs: number | null): void {
    this.lastConnected = connected;
    this.lastPingMs = pingMs;
    this.renderNetBadge();
  }

  setCameraMode(mode: 'wide' | 'wideFollow' | 'follow'): void {
    const isTr = i18n.getLocale() === 'tr';
    const meta = {
      wide: { icon: 'panorama_wide_angle', badge: '1', label: isTr ? 'Sabit Geniş (C)' : 'Wide View (C)' },
      wideFollow: { icon: 'center_focus_strong', badge: '2', label: isTr ? 'Geniş Takip (C)' : 'Follow View (C)' },
      follow: { icon: 'videocam', badge: '3', label: isTr ? 'Yakın Takip (C)' : 'Close Cam (C)' },
    }[mode];
    if (this.el.camToggleIcon) this.el.camToggleIcon.textContent = meta.icon;
    if (this.el.camToggleBadge) this.el.camToggleBadge.textContent = meta.badge;
    if (this.el.camToggleBtn) {
      this.el.camToggleBtn.title = meta.label;
      this.el.camToggleBtn.setAttribute('aria-label', meta.label);
    }
  }

  setFps(fps: number): void {
    this.lastFps = fps;
    this.renderNetBadge();
  }

  private renderNetBadge(): void {
    this.el.netBadge.classList.toggle('online', this.lastConnected);
    const bars = !this.lastConnected
      ? 0
      : this.lastPingMs === null || this.lastPingMs <= 80
        ? 3
        : this.lastPingMs <= 160
          ? 2
          : 1;
    this.el.netBadge.dataset.bars = String(bars);
    const status = this.lastConnected
      ? this.lastPingMs !== null
        ? `${i18n.t('net.connected')} · ${this.lastPingMs}ms`
        : i18n.t('net.connected')
      : i18n.t('net.reconnecting');
    const summary = `${status} · ${this.lastFps} FPS`;
    this.el.netText.textContent = summary;
    this.el.netBadge.title = summary;
  }

  private syncDefaultNickname(): void {
    const val = this.el.nickname.value.trim();
    if (val === '' || i18n.getDefaultNames().includes(val)) {
      this.el.nickname.value = i18n.t('lobby.defaultName');
    }
  }

  private syncDurationPills(): void {
    document.querySelectorAll<HTMLButtonElement>('#duration-pills .pill').forEach((pill) => {
      const sec = Number(pill.dataset.sec) || 60;
      pill.textContent = i18n.t('lobby.secShort', { sec });
    });
  }

  showLobby(errorMsg?: string): void {
    this.hideAll();
    this.el.lobby.classList.remove('hidden');

    if (!this.introPlayed && !errorMsg) {
      this.introPlayed = true;
      this.el.lobby.classList.add('intro-phase');
      this.el.lobby.classList.remove('menu-ready');
      const revealMenu = () => {
        if (this.introTimer !== null) {
          window.clearTimeout(this.introTimer);
          this.introTimer = null;
        }
        this.el.lobby.classList.remove('intro-phase');
        this.el.lobby.classList.add('menu-ready');
      };
      this.introTimer = window.setTimeout(revealMenu, 2100);
      this.el.lobby.addEventListener('pointerdown', revealMenu, { once: true });
    } else {
      this.el.lobby.classList.remove('intro-phase');
      this.el.lobby.classList.add('menu-ready');
    }

    if (errorMsg) {
      this.el.lobbyError.textContent = errorMsg;
      this.el.lobbyError.classList.remove('hidden');
    } else {
      this.el.lobbyError.classList.add('hidden');
    }
  }

  private applyWaitingSide(name: string): void {
    const side = this.getPreferredSide();
    this.el.vsLeftName.textContent = side === 'left' ? name : '???';
    this.el.vsRightName.textContent = side === 'right' ? name : '???';
    this.el.teamBadge.textContent = side === 'left' ? i18n.t('team.left') : i18n.t('team.right');
    this.el.teamBadge.classList.toggle('right', side === 'right');
  }

  showQueueWaiting(): void {
    this.hideAll();
    this.el.countdown.classList.remove('hidden', 'versus-enter');
    this.el.countdown.classList.add('vs-searching');
    this.applyWaitingSide(this.el.nickname.value.trim() || i18n.t('lobby.defaultName'));
    this.el.waiting.classList.remove('hidden');
    this.el.waiting.classList.add('waiting-docked');
    this.el.waitingTitle.textContent = i18n.t('wait.searchingTitle');
    this.el.waitingSub.textContent = i18n.t('wait.searchingSub');
    this.el.roomCodeBox.classList.add('hidden');
  }

  showRoomWaiting(code: string): void {
    this.hideAll();
    this.el.countdown.classList.remove('hidden', 'versus-enter');
    this.el.countdown.classList.add('vs-searching');
    this.applyWaitingSide(this.el.nickname.value.trim() || i18n.t('lobby.defaultName'));
    this.el.waiting.classList.remove('hidden');
    this.el.waiting.classList.add('waiting-docked');
    this.el.waitingTitle.textContent = i18n.t('wait.roomTitle');
    this.el.waitingSub.textContent = i18n.t('wait.roomSub');
    this.el.roomCodeDisplay.textContent = code;
    this.el.roomCodeBox.classList.remove('hidden');
  }

  showMatchFound(side: TeamSide, myName: string, opponentName: string): void {
    this.hideAll();
    this.el.waiting.classList.remove('waiting-docked');
    this.el.countdown.classList.remove('hidden', 'versus-enter', 'vs-searching');
    void this.el.countdown.offsetWidth;
    this.el.countdown.classList.add('versus-enter');
    this.el.hud.classList.remove('hidden');
    this.el.teamBadge.textContent = side === 'left' ? i18n.t('team.left') : i18n.t('team.right');
    this.el.teamBadge.classList.toggle('right', side === 'right');
    const leftName = side === 'left' ? myName : opponentName;
    const rightName = side === 'left' ? opponentName : myName;
    this.el.vsLeftName.textContent = leftName;
    this.el.vsRightName.textContent = rightName;
    this.el.countdownNumber.classList.remove('is-go');
    this.el.countdownNumber.textContent = '3';
    this.el.countdownNames.textContent = `${leftName}  vs  ${rightName}`;
    this.syncTouchVisibility(true);
  }

  setCountdown(text: string): void {
    this.el.countdown.classList.remove('hidden');
    const isGo = !/^\d+$/.test(text.trim());
    this.el.countdownNumber.classList.toggle('is-go', isGo);
    this.el.countdownNumber.textContent = text;
    this.el.countdownNumber.classList.remove('pop');
    void this.el.countdownNumber.offsetWidth;
    this.el.countdownNumber.classList.add('pop');
  }

  hideCountdown(): void {
    this.el.countdown.classList.add('hidden');
    this.el.countdown.classList.remove('versus-enter');
    this.el.countdownNumber.classList.remove('is-go');
  }

  updateHud(snapshot: MatchSnapshot, localSide: TeamSide): void {
    renderMatchHud(this.el, snapshot, localSide);
  }

  showResult(summary: MatchSummary, localSide: TeamSide): void {
    this.el.countdown.classList.add('hidden');
    this.syncTouchVisibility(false);
    this.resultScreen.show(summary, localSide);
  }

  pushToast(
    message: string,
    options?: { variant?: 'gold' | 'blue' | 'danger'; icon?: string },
  ): void {
    const node = document.createElement('div');
    const variant = options?.variant ?? 'gold';
    node.className = variant === 'gold' ? 'toast' : `toast is-${variant}`;
    if (options?.icon) {
      const iconEl = document.createElement('span');
      iconEl.className = 'material-symbols-rounded toast-icon';
      iconEl.setAttribute('aria-hidden', 'true');
      iconEl.textContent = options.icon;
      node.appendChild(iconEl);
    }
    const textEl = document.createElement('span');
    textEl.className = 'toast-text';
    textEl.textContent = message;
    node.appendChild(textEl);
    this.el.toasts.appendChild(node);
    window.setTimeout(() => node.classList.add('is-leaving'), 1880);
    window.setTimeout(() => node.remove(), 2200);
  }

  toggleControlsHelp(): void {
    const shouldShow = this.el.howToPlayModal.classList.contains('hidden');
    this.el.settingsModal.classList.add('hidden');
    this.languageSelector.close();
    this.el.howToPlayModal.classList.toggle('hidden', !shouldShow);
  }

  private toggleSettings(): void {
    const shouldShow = this.el.settingsModal.classList.contains('hidden');
    this.el.howToPlayModal.classList.add('hidden');
    this.languageSelector.close();
    this.el.settingsModal.classList.toggle('hidden', !shouldShow);
  }

  private syncTouchToggleUi(): void {
    this.el.btnSettingsTouch.classList.toggle('active', this.touchEnabled);
    this.el.btnSettingsTouch.setAttribute('aria-checked', String(this.touchEnabled));
    this.el.btnSettingsTouch.textContent = i18n.t(this.touchEnabled ? 'settings.on' : 'settings.off');
  }

  private hideAll(): void {
    this.resultScreen.cancel();
    this.el.lobby.classList.add('hidden');
    this.el.waiting.classList.add('hidden');
    this.el.countdown.classList.add('hidden');
    this.el.hud.classList.add('hidden');
    this.el.result.classList.add('hidden');
    this.el.raiderAlert.classList.add('hidden');
    this.syncTouchVisibility(false);
  }

  private syncTouchVisibility(inMatch: boolean): void {
    this.el.touchControls.classList.toggle('hidden', !(inMatch && this.touchEnabled));
  }

  private bind(): void {
    document.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, .btn, .pill, .lang-badge-btn, .lang-option-btn, .audio-pill, .btn-icon, .btn-chip, .action-btn, .touch-btn')) {
        this.actions.onUiClick();
      }
    }, true);

    const pills = document.querySelectorAll<HTMLButtonElement>('#duration-pills .pill');
    pills.forEach((pill) => pill.addEventListener('click', () => {
      pills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      const sec = Number(pill.dataset.sec);
      if (sec === 60 || sec === 90 || sec === 120) {
        this.selectedDuration = sec;
        saveLobbyPreferences({ durationSec: sec });
      }
    }));

    const diffPills = document.querySelectorAll<HTMLButtonElement>('#difficulty-pills .pill');
    diffPills.forEach((pill) => pill.addEventListener('click', () => {
      diffPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      const d = pill.dataset.diff;
      if (d === 'easy' || d === 'normal' || d === 'hard') {
        this.selectedDifficulty = d;
        saveLobbyPreferences({ difficulty: d });
      }
    }));

    const modeBtns = document.querySelectorAll<HTMLButtonElement>('[data-mode]');
    modeBtns.forEach((btn) => btn.addEventListener('click', () => {
      const m = btn.dataset.mode;
      if (m !== 'online' && m !== 'solo') return;
      this.selectedMode = m;
      saveLobbyPreferences({ mode: m });
      modeBtns.forEach((b) => {
        const active = b.dataset.mode === m;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    }));

    this.el.nickname.addEventListener('input', () => {
      saveLobbyPreferences({ nickname: this.el.nickname.value });
    });
    this.el.nickname.addEventListener('change', () => {
      saveLobbyPreferences({ nickname: this.el.nickname.value });
    });

    const getName = () => this.el.nickname.value.trim() || i18n.t('lobby.defaultName');
    const on = (id: string, fn: () => void) => document.getElementById(id)?.addEventListener('click', fn);
    on('btn-quick-match', () =>
      this.actions.onQuickMatch(getName(), this.selectedDuration, this.getPreferredSide()),
    );
    on('btn-create-room', () =>
      this.actions.onCreateRoom(getName(), this.selectedDuration, this.getPreferredSide()),
    );
    on('btn-join-room', () => {
      const code = this.el.roomCodeInput.value.trim().toUpperCase();
      if (!code) { this.showLobby(i18n.t('lobby.enterCodeError')); return; }
      this.actions.onJoinRoom(getName(), code);
    });
    on('btn-bot-match', () => {
      const side = this.getPreferredSide();
      if (this.selectedMode === 'online') {
        this.actions.onQuickMatch(getName(), this.selectedDuration, side);
      } else {
        this.actions.onBotMatch(getName(), this.selectedDuration, this.selectedDifficulty, side);
      }
    });
    on('btn-cancel-wait', () => this.actions.onCancelWait());
    on('btn-copy-code', () => {
      const code = this.el.roomCodeDisplay.textContent || '';
      navigator.clipboard?.writeText(code).catch(() => {});
      this.pushToast(i18n.t('wait.copied', { code }), {
        variant: 'blue',
        icon: 'content_copy',
      });
    });
    on('btn-rematch', () => this.actions.onRematch());
    on('btn-lobby', () => this.actions.onBackToLobby());
    this.el.btnSettings.addEventListener('click', () => this.toggleSettings());
    on('btn-settings-close', () => this.el.settingsModal.classList.add('hidden'));
    on('btn-settings-howto', () => {
      this.el.settingsModal.classList.add('hidden');
      this.el.howToPlayModal.classList.remove('hidden');
    });
    on('btn-howto-close', () => this.el.howToPlayModal.classList.add('hidden'));
    on('btn-howto-back', () => {
      this.el.howToPlayModal.classList.add('hidden');
      this.el.settingsModal.classList.remove('hidden');
    });
    this.el.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.el.settingsModal) this.el.settingsModal.classList.add('hidden');
    });
    this.el.howToPlayModal.addEventListener('click', (e) => {
      if (e.target === this.el.howToPlayModal) this.el.howToPlayModal.classList.add('hidden');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.el.settingsModal.classList.add('hidden');
        this.el.howToPlayModal.classList.add('hidden');
      }
    });
    this.el.btnSettingsTouch.addEventListener('click', () => {
      this.touchEnabled = !this.touchEnabled;
      try {
        window.localStorage.setItem('honeyclash_touch_controls', this.touchEnabled ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      this.syncTouchToggleUi();
      this.syncTouchVisibility(!this.el.hud.classList.contains('hidden'));
    });
    on('btn-hud-home', () => this.actions.onHudReturnHome());
    on('btn-hud-land', () => this.actions.onHudLand());
    this.el.stingChip.addEventListener('click', () => this.actions.onHudSting());
    this.el.camToggleBtn?.addEventListener('click', () => this.actions.onToggleCamera());

    const handleSfxToggle = () => {
      const muted = this.actions.onToggleMute();
      const icon = muted ? 'volume_off' : 'volume_up';
      this.setIcon(this.el.btnSfxToggle, icon);
      this.el.btnSfxToggle.classList.toggle('muted', muted);
    };
    this.el.btnSfxToggle.addEventListener('click', handleSfxToggle);
    this.el.btnMusicToggle.addEventListener('click', () => {
      const muted = this.actions.onToggleMusic();
      this.setIcon(this.el.btnMusicToggle, muted ? 'music_off' : 'music_note');
      this.el.btnMusicToggle.classList.toggle('muted', muted);
    });
  }
}
