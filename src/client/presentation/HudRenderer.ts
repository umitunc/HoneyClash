import type { MatchSnapshot, MatchSummary, TeamSide } from '../../shared/domain/types.js';
import { i18n } from '../infrastructure/i18n.js';

export interface HudDomRefs {
  leftCard: HTMLElement;
  rightCard: HTMLElement;
  leftName: HTMLElement;
  rightName: HTMLElement;
  leftScore: HTMLElement;
  rightScore: HTMLElement;
  leftHoneyBar: HTMLElement;
  rightHoneyBar: HTMLElement;
  timer: HTMLElement;
  raiderAlert: HTMLElement;
  hpValue: HTMLElement;
  hpFill: HTMLElement;
  pollenValue: HTMLElement;
  pollenFill: HTMLElement;
  homeBtn: HTMLElement;
  homeFill: HTMLElement;
  homeStatus: HTMLElement;
  stingChip: HTMLElement;
  stingStatus: HTMLElement;
  resultTitle: HTMLElement;
  resLeftName: HTMLElement;
  resRightName: HTMLElement;
  resLeftScore: HTMLElement;
  resRightScore: HTMLElement;
  resFlowers: HTMLElement;
  resHands: HTMLElement;
  resDuration: HTMLElement;
}

export function formatMatchTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function renderMatchHud(
  el: HudDomRefs,
  snapshot: MatchSnapshot,
  localSide: TeamSide,
): void {
  const [left, right] = snapshot.players;
  const me = localSide === 'left' ? left : right;

  const leftHoney = Math.round(snapshot.hives[0].honeyStored);
  const rightHoney = Math.round(snapshot.hives[1].honeyStored);
  el.leftName.textContent = left.name;
  el.rightName.textContent = right.name;
  el.leftScore.textContent = String(leftHoney);
  el.rightScore.textContent = String(rightHoney);

  const barCap = Math.max(300, Math.max(leftHoney, rightHoney) * 1.15);
  el.leftHoneyBar.style.width = `${Math.min(100, Math.max(4, (leftHoney / barCap) * 100))}%`;
  el.rightHoneyBar.style.width = `${Math.min(100, Math.max(4, (rightHoney / barCap) * 100))}%`;
  el.timer.textContent = formatMatchTime(snapshot.timeRemaining);
  el.timer.classList.toggle('urgent', snapshot.timeRemaining <= 10 && snapshot.phase === 'playing');

  el.leftCard.classList.toggle('under-attack', snapshot.hives[0].underAttack);
  el.rightCard.classList.toggle('under-attack', snapshot.hives[1].underAttack);

  const anyAttackOnMine = snapshot.hives[localSide === 'left' ? 0 : 1].underAttack;
  el.raiderAlert.classList.toggle('hidden', !anyAttackOnMine);

  const hpPct = Math.max(0, Math.min(100, Math.round((me.hp / me.maxHp) * 100)));
  el.hpValue.textContent =
    me.respawnTimer > 0
      ? i18n.t('hud.respawning', { sec: me.respawnTimer.toFixed(1) })
      : `${Math.round(me.hp)} / ${me.maxHp}`;
  el.hpFill.style.width = `${hpPct}%`;

  const pct = Math.min(100, Math.round((me.carriedPollen / me.maxCarry) * 100));
  el.pollenValue.textContent = `${Math.round(me.carriedPollen)} / ${me.maxCarry}`;
  el.pollenFill.style.width = `${pct}%`;

  const boostPct = Math.min(100, Math.round(me.homeBoostCharge));
  const boostReady = boostPct >= 100;
  el.homeBtn.classList.toggle('ready', boostReady);
  el.homeBtn.classList.toggle('charging', !boostReady);
  el.homeFill.style.width = `${boostPct}%`;
  el.homeStatus.textContent = me.isReturningHome
    ? i18n.t('action.homeFlying')
    : boostReady
      ? i18n.t('action.homeReady')
      : i18n.t('action.homeCharging', { pct: boostPct });

  const ready = me.stingCooldown <= 0.02;
  el.stingChip.classList.toggle('ready', ready);
  el.stingChip.classList.toggle('cooling', !ready);
  el.stingStatus.textContent = ready
    ? i18n.t('action.stingReady')
    : `${me.stingCooldown.toFixed(1)}s`;
}

export function renderResultSummary(
  el: HudDomRefs,
  summary: MatchSummary,
  localSide: TeamSide,
): void {
  if (summary.winner === 'draw') {
    el.resultTitle.textContent = i18n.t('result.draw');
  } else if (summary.winner === localSide) {
    el.resultTitle.textContent =
      localSide === 'left' ? i18n.t('result.leftWinYou') : i18n.t('result.rightWinYou');
  } else {
    el.resultTitle.textContent =
      summary.winner === 'left' ? i18n.t('result.leftWin') : i18n.t('result.rightWin');
  }

  el.resLeftName.textContent = summary.left.name;
  el.resRightName.textContent = summary.right.name;
  el.resLeftScore.textContent = i18n.t('result.honeyUnit', { score: summary.left.honeyScore });
  el.resRightScore.textContent = i18n.t('result.honeyUnit', { score: summary.right.honeyScore });
  el.resFlowers.textContent = `${summary.left.flowersHarvested} - ${summary.right.flowersHarvested}`;
  el.resHands.textContent = `${summary.left.handsStung} - ${summary.right.handsStung}`;
  el.resDuration.textContent = formatMatchTime(summary.durationSec);
}
