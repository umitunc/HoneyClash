import type { MatchSnapshot, TeamSide } from '../../shared/domain/types.js';
import { i18n } from '../infrastructure/i18n.js';

/**
 * Lightweight HUD strip for active power-ups, combo multiplier, and Golden Frenzy.
 * Keeps existing 2D lobby & HUD sprites completely untouched.
 */
export function renderPowerupHudStrip(
  container: HTMLElement | null,
  snapshot: MatchSnapshot,
  localSide: TeamSide,
): void {
  if (!container) return;
  const me = snapshot.players[localSide === 'left' ? 0 : 1];
  const pills: string[] = [];

  if (snapshot.isFrenzy) {
    pills.push(`<span class="pw-pill is-frenzy">🔥 ${i18n.t('hud.frenzy')}</span>`);
  }
  if (me.comboCount >= 1 && me.comboTimer > 0) {
    pills.push(
      `<span class="pw-pill is-combo">⚡ x${me.comboMultiplier.toFixed(1)} · ${me.comboTimer.toFixed(0)}s</span>`,
    );
  }
  if (me.speedBuffTimer > 0.1 || me.ringBoostTimer > 0.1) {
    const t = Math.max(me.speedBuffTimer, me.ringBoostTimer);
    pills.push(`<span class="pw-pill is-speed">🌈 ${i18n.t('hud.buffSpeed')} ${t.toFixed(1)}s</span>`);
  }
  if (me.magnetBuffTimer > 0.1) {
    pills.push(`<span class="pw-pill is-magnet">🧲 ${i18n.t('hud.buffMagnet')} ${me.magnetBuffTimer.toFixed(1)}s</span>`);
  }
  if (me.shieldTimer > 0.1) {
    pills.push(`<span class="pw-pill is-shield">🛡️ ${i18n.t('hud.buffShield')} ${me.shieldTimer.toFixed(1)}s</span>`);
  }
  if (me.slowDebuffTimer > 0.1) {
    pills.push(`<span class="pw-pill is-slow">🕸️ ${i18n.t('hud.debuffSlow')} ${me.slowDebuffTimer.toFixed(1)}s</span>`);
  }

  const html = pills.join('');
  if (container.dataset.lastHtml !== html) {
    container.innerHTML = html;
    container.dataset.lastHtml = html;
  }
}
