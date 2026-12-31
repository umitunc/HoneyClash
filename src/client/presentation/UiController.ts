import type {
  MatchSnapshot,
  MatchSummary,
  TeamSide,
} from '../../shared/domain/types.js';
import type { BotDifficulty } from '../../shared/protocol/messages.js';
import { i18n, type Locale } from '../infrastructure/i18n.js';
import { renderMatchHud, renderResultSummary } from './HudRenderer.js';

export interface UiActions {
  onQuickMatch: (name: string, durationSec: number) => void;
  onCreateRoom: (name: string, durationSec: number) => void;
  onJoinRoom: (name: string, code: string) => void;
  onBotMatch: (name: string, durationSec: number, difficulty: BotDifficulty) => void;
  onCancelWait: () => void;
  onRematch: () => void;
  onBackToLobby: () => void;
  onToggleMute: () => boolean;
  onToggleMusic: () => boolean;
  onUiClick: () => void;
  onHudReturnHome: () => void;
  onHudLand: () => void;
  onHudSting: () => void;
}

export class UiController {
  private selectedDuration = 60;
  private selectedDifficulty: BotDifficulty = 'normal';
  private selectedMode: 'online' | 'solo' = 'solo';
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
    controlsPanel: document.getElementById('controls-panel')!,
    homeBtn: document.getElementById('btn-hud-home')!,
    homeFill: document.getElementById('home-boost-fill')!,
    homeStatus: document.getElementById('home-boost-status')!,
    stingChip: document.getElementById('sting-chip')!,
    stingStatus: document.getElementById('sting-status')!,
    touchControls: document.getElementById('touch-controls')!,
    btnMute: document.getElementById('btn-mute')!,
    btnSfxToggle: document.getElementById('btn-sfx-toggle')!,
    btnMusicToggle: document.getElementById('btn-music-toggle')!,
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

  private touchEnabled = window.matchMedia('(pointer: coarse)').matches;
  private introPlayed = false;
  private introTimer: number | null = null;

  constructor(private readonly actions: UiActions) {
    this.bind();
    i18n.applyToDom();
    this.syncDefaultNickname();
    this.syncDurationPills();
    i18n.onChange(() => {
      this.syncDefaultNickname();
      this.syncDurationPills();
      this.renderNetBadge();
    });
  }

  private setIcon(el: HTMLElement, iconName: string): void {
    const icon = el.querySelector('.material-symbols-rounded');
    if (icon) icon.textContent = iconName;
    else el.innerHTML = `<span class="material-symbols-rounded ui-icon">${iconName}</span>`;
  }

  setAudioStates(sfxMuted: boolean, musicMuted: boolean): void {
    const sfxIcon = sfxMuted ? 'volume_off' : 'volume_up';
    const musicIcon = musicMuted ? 'music_off' : 'music_note';
    this.setIcon(this.el.btnMute, sfxIcon);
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
    if (val === '' || val === 'HoneyBee' || val === 'BalArısı') {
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

  showQueueWaiting(): void {
    this.hideAll();
    this.el.waiting.classList.remove('hidden');
    this.el.waitingTitle.textContent = i18n.t('wait.searchingTitle');
    this.el.waitingSub.textContent = i18n.t('wait.searchingSub');
    this.el.roomCodeBox.classList.add('hidden');
  }

  showRoomWaiting(code: string): void {
    this.hideAll();
    this.el.waiting.classList.remove('hidden');
    this.el.waitingTitle.textContent = i18n.t('wait.roomTitle');
    this.el.waitingSub.textContent = i18n.t('wait.roomSub');
    this.el.roomCodeDisplay.textContent = code;
    this.el.roomCodeBox.classList.remove('hidden');
  }

  showMatchFound(side: TeamSide, myName: string, opponentName: string): void {
    this.hideAll();
    this.el.countdown.classList.remove('hidden');
    this.el.hud.classList.remove('hidden');
    this.el.teamBadge.textContent = side === 'left' ? i18n.t('team.left') : i18n.t('team.right');
    this.el.teamBadge.classList.toggle('right', side === 'right');
    this.el.countdownNumber.textContent = '3';
    this.el.countdownNames.textContent =
      side === 'left' ? `${myName}  vs  ${opponentName}` : `${opponentName}  vs  ${myName}`;
    this.syncTouchVisibility(true);
  }

  setCountdown(text: string): void {
    this.el.countdown.classList.remove('hidden');
    this.el.countdownNumber.textContent = text;
  }

  hideCountdown(): void {
    this.el.countdown.classList.add('hidden');
  }

  updateHud(snapshot: MatchSnapshot, localSide: TeamSide): void {
    renderMatchHud(this.el, snapshot, localSide);
  }

  showResult(summary: MatchSummary, localSide: TeamSide): void {
    this.el.countdown.classList.add('hidden');
    this.syncTouchVisibility(false);
    this.el.result.classList.remove('hidden');
    renderResultSummary(this.el, summary, localSide);
  }

  pushToast(message: string): void {
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = message;
    this.el.toasts.appendChild(node);
    window.setTimeout(() => node.remove(), 2200);
  }

  toggleControlsHelp(): void {
    this.el.controlsPanel.classList.toggle('hidden');
  }

  private hideAll(): void {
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
      if (target?.closest('button, .btn, .pill, .lang-btn, .audio-pill, .btn-icon, .btn-chip, .action-btn, .touch-btn')) {
        this.actions.onUiClick();
      }
    }, true);

    const pills = document.querySelectorAll<HTMLButtonElement>('#duration-pills .pill');
    pills.forEach((pill) => pill.addEventListener('click', () => {
      pills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      this.selectedDuration = Number(pill.dataset.sec) || 60;
    }));

    const diffPills = document.querySelectorAll<HTMLButtonElement>('#difficulty-pills .pill');
    diffPills.forEach((pill) => pill.addEventListener('click', () => {
      diffPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      const d = pill.dataset.diff;
      if (d === 'easy' || d === 'normal' || d === 'hard') this.selectedDifficulty = d;
    }));

    document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const lang = btn.dataset.lang as Locale | undefined;
        if (lang === 'en' || lang === 'tr') i18n.setLocale(lang);
      }),
    );

    const modeBtns = document.querySelectorAll<HTMLButtonElement>('[data-mode]');
    modeBtns.forEach((btn) => btn.addEventListener('click', () => {
      const m = btn.dataset.mode;
      if (m !== 'online' && m !== 'solo') return;
      this.selectedMode = m;
      modeBtns.forEach((b) => {
        const active = b.dataset.mode === m;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    }));

    const getName = () => this.el.nickname.value.trim() || i18n.t('lobby.defaultName');
    const on = (id: string, fn: () => void) => document.getElementById(id)?.addEventListener('click', fn);
    on('btn-quick-match', () => this.actions.onQuickMatch(getName(), this.selectedDuration));
    on('btn-create-room', () => this.actions.onCreateRoom(getName(), this.selectedDuration));
    on('btn-join-room', () => {
      const code = this.el.roomCodeInput.value.trim().toUpperCase();
      if (!code) { this.showLobby(i18n.t('lobby.enterCodeError')); return; }
      this.actions.onJoinRoom(getName(), code);
    });
    on('btn-bot-match', () => {
      if (this.selectedMode === 'online') {
        this.actions.onQuickMatch(getName(), this.selectedDuration);
      } else {
        this.actions.onBotMatch(getName(), this.selectedDuration, this.selectedDifficulty);
      }
    });
    on('btn-cancel-wait', () => this.actions.onCancelWait());
    on('btn-copy-code', () => {
      const code = this.el.roomCodeDisplay.textContent || '';
      navigator.clipboard?.writeText(code).catch(() => {});
      this.pushToast(i18n.t('wait.copied', { code }));
    });
    on('btn-rematch', () => this.actions.onRematch());
    on('btn-lobby', () => this.actions.onBackToLobby());
    on('btn-help', () => this.toggleControlsHelp());
    on('btn-touch-toggle', () => {
      this.touchEnabled = !this.touchEnabled;
      this.syncTouchVisibility(!this.el.hud.classList.contains('hidden'));
    });
    on('btn-hud-home', () => this.actions.onHudReturnHome());
    on('btn-hud-land', () => this.actions.onHudLand());
    this.el.stingChip.addEventListener('click', () => this.actions.onHudSting());

    const handleSfxToggle = () => {
      const muted = this.actions.onToggleMute();
      const icon = muted ? 'volume_off' : 'volume_up';
      this.setIcon(this.el.btnMute, icon);
      this.setIcon(this.el.btnSfxToggle, icon);
      this.el.btnSfxToggle.classList.toggle('muted', muted);
    };
    this.el.btnMute.addEventListener('click', handleSfxToggle);
    this.el.btnSfxToggle.addEventListener('click', handleSfxToggle);
    this.el.btnMusicToggle.addEventListener('click', () => {
      const muted = this.actions.onToggleMusic();
      this.setIcon(this.el.btnMusicToggle, muted ? 'music_off' : 'music_note');
      this.el.btnMusicToggle.classList.toggle('muted', muted);
    });
  }
}
