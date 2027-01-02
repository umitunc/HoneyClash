import { GAMEPLAY_CONSTANTS } from '../../shared/config/gameConfig.js';
import type { MatchSnapshot, TeamSide } from '../../shared/domain/types.js';
import { i18n } from '../infrastructure/i18n.js';
import { renderPowerupHudStrip } from './PowerupHudStrip.js';

const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function setRingProgress(el: SVGCircleElement | null, pct: number): void {
  if (!el) return;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = RING_CIRCUMFERENCE * (1 - clamped / 100);
  el.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
  el.style.strokeDashoffset = `${offset}`;
}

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
  homeRing: SVGCircleElement | null;
  homeStatus: HTMLElement;
  landBtn: HTMLElement;
  landRing: SVGCircleElement | null;
  landStatus: HTMLElement;
  stingChip: HTMLElement;
  stingRing: SVGCircleElement | null;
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
  renderPowerupHudStrip(document.getElementById('powerup-strip'), snapshot, localSide);

  const hpPct = Math.max(0, Math.min(100, Math.round((me.hp / me.maxHp) * 100)));
  el.hpValue.textContent =
    me.respawnTimer > 0
      ? i18n.t('hud.respawning', { sec: me.respawnTimer.toFixed(1) })
      : `${Math.round(me.hp)}`;
  el.hpFill.style.height = `${hpPct}%`;

  const pct = Math.min(100, Math.round((me.carriedPollen / me.maxCarry) * 100));
  el.pollenValue.textContent = `${Math.round(me.carriedPollen)}`;
  el.pollenFill.style.height = `${pct}%`;

  const boostPct = Math.max(0, Math.min(100, Math.round(me.homeBoostCharge)));
  const boostReady = boostPct >= 100;
  el.homeBtn.classList.toggle('ready', boostReady);
  el.homeBtn.classList.toggle('charging', !boostReady && !me.isReturningHome);
  el.homeBtn.classList.toggle('flying', me.isReturningHome);
  setRingProgress(el.homeRing, me.isReturningHome ? 100 : boostPct);
  el.homeStatus.textContent = me.isReturningHome
    ? i18n.t('touch.home')
    : `${boostPct}%`;

  // Land button ring: shows remaining pollen % of the flower being harvested
  const activeFlower =
    (me.isLanded || me.isLanding) && me.targetFlowerId
      ? snapshot.flowers.find((f) => f.id === me.targetFlowerId)
      : undefined;
  if (activeFlower && activeFlower.maxPollen > 0) {
    const flowerPct = Math.max(0, Math.min(100, Math.round((activeFlower.pollen / activeFlower.maxPollen) * 100)));
    el.landBtn.classList.add('harvesting');
    el.landBtn.classList.toggle('low-pollen', flowerPct < 25);
    el.landStatus.classList.remove('is-idle');
    el.landStatus.textContent = `${flowerPct}%`;
    setRingProgress(el.landRing, flowerPct);
  } else {
    el.landBtn.classList.remove('harvesting', 'low-pollen');
    el.landStatus.classList.add('is-idle');
    el.landStatus.textContent = i18n.t('touch.land');
    setRingProgress(el.landRing, 0);
  }

  // Sting button ring: cooldown fill + remaining sting shots (based on HP vs self-cost)
  const ready = me.stingCooldown <= 0.02;
  const cdPct = ready
    ? 100
    : Math.max(0, Math.min(100, (1 - me.stingCooldown / GAMEPLAY_CONSTANTS.stingCooldownSec) * 100));
  const shotsLeft =
    me.respawnTimer > 0
      ? 0
      : Math.ceil(me.hp / GAMEPLAY_CONSTANTS.stingOpponentSelfHpCost);
  el.stingChip.classList.toggle('ready', ready && shotsLeft > 0);
  el.stingChip.classList.toggle('cooling', !ready);
  el.stingChip.classList.toggle('low-ammo', shotsLeft <= 1);
  setRingProgress(el.stingRing, cdPct);
  el.stingStatus.textContent = ready ? String(shotsLeft) : `${me.stingCooldown.toFixed(1)}s`;
}
