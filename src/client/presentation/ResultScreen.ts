import type { MatchSummary, TeamSide } from '../../shared/domain/types.js';
import { assetUrl } from '../infrastructure/assetUrl.js';
import { i18n } from '../infrastructure/i18n.js';

const SFX_MUTE_KEY = 'honeyclash_sfx_muted';

export class ResultScreen {
  private rafId: number | null = null;
  private lockTimers: number[] = [];
  private tickCtx: AudioContext | null = null;
  private lastTickAt = 0;

  private readonly el = {
    overlay: document.getElementById('result-overlay')!,
    card: document.getElementById('result-card')!,
    kicker: document.getElementById('result-kicker')!,
    title: document.getElementById('result-title')!,
    winnerStage: document.getElementById('res-winner-stage')!,
    winnerSingle: document.getElementById('res-winner-single')!,
    winnerDraw: document.getElementById('res-winner-draw')!,
    winnerImg: document.getElementById('res-winner-img') as HTMLImageElement,
    winnerName: document.getElementById('res-winner-name')!,
    winnerTag: document.getElementById('res-winner-tag')!,
    leftPlate: document.getElementById('res-plate-left')!,
    rightPlate: document.getElementById('res-plate-right')!,
    leftName: document.getElementById('res-left-name')!,
    rightName: document.getElementById('res-right-name')!,
    leftScore: document.getElementById('res-left-score')!,
    rightScore: document.getElementById('res-right-score')!,
    flowers: document.getElementById('res-flowers')!,
    hands: document.getElementById('res-hands')!,
    duration: document.getElementById('res-duration')!,
    statRows: Array.from(document.querySelectorAll<HTMLElement>('#result-overlay .res-stat-row')),
  };

  show(summary: MatchSummary, localSide: TeamSide): void {
    this.cancel();
    this.el.overlay.classList.remove('hidden');

    const winner = summary.winner;
    const isDraw = winner === 'draw';
    const outcome = isDraw ? 'draw' : winner === localSide ? 'win' : 'loss';
    this.el.overlay.dataset.winner = winner;
    this.el.overlay.dataset.outcome = outcome;

    this.el.card.classList.remove('is-counting', 'is-locked');
    this.el.leftPlate.classList.remove('is-winner', 'is-loser', 'is-locked');
    this.el.rightPlate.classList.remove('is-winner', 'is-loser', 'is-locked');
    this.el.winnerStage.classList.remove('is-popped');
    this.el.statRows.forEach((row) => row.classList.remove('is-visible', 'is-locked'));

    // Title text
    if (isDraw) {
      this.el.title.textContent = i18n.t('result.draw');
    } else if (winner === localSide) {
      this.el.title.textContent =
        localSide === 'left' ? i18n.t('result.leftWinYou') : i18n.t('result.rightWinYou');
    } else {
      this.el.title.textContent =
        winner === 'left' ? i18n.t('result.leftWin') : i18n.t('result.rightWin');
    }

    const leftDisplayName = this.formatPlayerName(summary.left.name);
    const rightDisplayName = this.formatPlayerName(summary.right.name);

    // Centered Winner Visual
    if (isDraw) {
      this.el.winnerSingle.classList.add('hidden');
      this.el.winnerDraw.classList.remove('hidden');
      this.el.winnerTag.textContent = i18n.t('result.draw');
      this.el.winnerName.textContent = `${leftDisplayName} & ${rightDisplayName}`;
    } else {
      this.el.winnerDraw.classList.add('hidden');
      this.el.winnerSingle.classList.remove('hidden');
      const winnerName = winner === 'left' ? leftDisplayName : rightDisplayName;
      this.el.winnerImg.src = assetUrl(
        winner === 'left' ? '/assets/logo/left-bee.webp' : '/assets/logo/right-bee.webp',
      );
      this.el.winnerImg.alt = winnerName;
      this.el.winnerTag.textContent = i18n.t('result.winnerBadge');
      this.el.winnerName.textContent = winnerName;
    }

    // Names & initial zeroed counters
    this.el.leftName.textContent = leftDisplayName;
    this.el.rightName.textContent = rightDisplayName;
    this.el.leftScore.textContent = '0';
    this.el.rightScore.textContent = '0';
    this.el.flowers.textContent = '0 - 0';
    this.el.hands.textContent = '0 - 0';
    this.el.duration.textContent = '00:00';

    // Re-trigger entry animations cleanly
    void this.el.card.offsetWidth;
    this.el.card.classList.add('is-counting');

    this.runCounters(summary);
  }

  cancel(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lockTimers.forEach((id) => window.clearTimeout(id));
    this.lockTimers = [];
  }

  private runCounters(summary: MatchSummary): void {
    const start = performance.now();
    const scoreStart = 220;
    const scoreDur = 1150;
    const flowerStart = 920;
    const flowerDur = 460;
    const handStart = 1220;
    const handDur = 420;
    const timeStart = 1480;
    const timeDur = 360;
    const totalEnd = timeStart + timeDur + 60;

    let scoresLocked = false;
    let flowersLocked = false;
    let handsLocked = false;
    let timeLocked = false;

    const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);
    const fmtTime = (sec: number) => {
      const s = Math.max(0, Math.round(sec));
      const m = Math.floor(s / 60);
      const r = s % 60;
      return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    };

    const targetLeft = Math.max(0, Math.round(summary.left.honeyScore));
    const targetRight = Math.max(0, Math.round(summary.right.honeyScore));

    const tick = (now: number) => {
      const elapsed = now - start;

      // 1. Main Street Fighter rolling score counters
      if (elapsed >= scoreStart) {
        const p = Math.min(1, (elapsed - scoreStart) / scoreDur);
        const eased = easeOutQuart(p);
        const lVal = Math.round(targetLeft * eased);
        const rVal = Math.round(targetRight * eased);
        this.el.leftScore.textContent = String(lVal);
        this.el.rightScore.textContent = String(rVal);

        if (p < 1) {
          this.playTick(now, 0.9 + p * 0.65);
        } else if (!scoresLocked) {
          scoresLocked = true;
          this.el.leftScore.textContent = String(targetLeft);
          this.el.rightScore.textContent = String(targetRight);
          this.lockScorePlates(summary);
        }
      }

      // 2. Flowers tally
      if (elapsed >= flowerStart) {
        this.el.statRows[0]?.classList.add('is-visible');
        const p = Math.min(1, (elapsed - flowerStart) / flowerDur);
        const eased = easeOutQuart(p);
        this.el.flowers.textContent =
          `${Math.round(summary.left.flowersHarvested * eased)} - ${Math.round(summary.right.flowersHarvested * eased)}`;
        if (p < 1) {
          this.playTick(now, 1.35 + p * 0.25);
        } else if (!flowersLocked) {
          flowersLocked = true;
          this.el.statRows[0]?.classList.add('is-locked');
          this.playLockChime(1.0);
        }
      }

      // 3. Raider hands tally
      if (elapsed >= handStart) {
        this.el.statRows[1]?.classList.add('is-visible');
        const p = Math.min(1, (elapsed - handStart) / handDur);
        const eased = easeOutQuart(p);
        this.el.hands.textContent =
          `${Math.round(summary.left.handsStung * eased)} - ${Math.round(summary.right.handsStung * eased)}`;
        if (p < 1) {
          this.playTick(now, 1.48 + p * 0.25);
        } else if (!handsLocked) {
          handsLocked = true;
          this.el.statRows[1]?.classList.add('is-locked');
          this.playLockChime(1.12);
        }
      }

      // 4. Match duration tally
      if (elapsed >= timeStart) {
        this.el.statRows[2]?.classList.add('is-visible');
        const p = Math.min(1, (elapsed - timeStart) / timeDur);
        const eased = easeOutQuart(p);
        this.el.duration.textContent = fmtTime(summary.durationSec * eased);
        if (p >= 1 && !timeLocked) {
          timeLocked = true;
          this.el.statRows[2]?.classList.add('is-locked');
          this.el.card.classList.remove('is-counting');
          this.el.card.classList.add('is-locked');
          this.playLockChime(1.25);
        }
      }

      if (elapsed < totalEnd) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private lockScorePlates(summary: MatchSummary): void {
    this.el.leftPlate.classList.add('is-locked');
    this.el.rightPlate.classList.add('is-locked');
    this.el.winnerStage.classList.add('is-popped');

    if (summary.winner === 'left') {
      this.el.leftPlate.classList.add('is-winner');
      this.el.rightPlate.classList.add('is-loser');
    } else if (summary.winner === 'right') {
      this.el.rightPlate.classList.add('is-winner');
      this.el.leftPlate.classList.add('is-loser');
    }
    this.playLockChime(1.38);
  }

  private formatPlayerName(name: string): string {
    const map: Record<string, 'bot.easy' | 'bot.normal' | 'bot.hard'> = {
      'CPU (Easy)': 'bot.easy',
      'Easy Bot': 'bot.easy',
      'CPU (Normal)': 'bot.normal',
      'Normal Bot': 'bot.normal',
      Bot: 'bot.normal',
      'CPU (Hard)': 'bot.hard',
      'Pro Bot': 'bot.hard',
    };
    const key = map[name];
    return key ? i18n.t(key) : name;
  }

  private isSfxMuted(): boolean {
    try {
      return window.localStorage.getItem(SFX_MUTE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private ensureAudioCtx(): AudioContext | null {
    if (this.isSfxMuted() || typeof window === 'undefined') return null;
    if (!this.tickCtx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.tickCtx = new AC();
    }
    if (this.tickCtx.state === 'suspended') return null;
    return this.tickCtx;
  }

  private playTick(now: number, pitch: number): void {
    if (now - this.lastTickAt < 48) return;
    this.lastTickAt = now;
    const ctx = this.ensureAudioCtx();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420 * pitch, ctx.currentTime);
    gain.gain.setValueAtTime(0.032, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.032);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.035);
  }

  private playLockChime(pitch: number): void {
    const ctx = this.ensureAudioCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 * pitch, t);
    osc.frequency.exponentialRampToValueAtTime(780 * pitch, t + 0.08);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }
}
