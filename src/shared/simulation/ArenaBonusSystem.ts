import { COMBO_MULTIPLIERS, GAMEPLAY_CONSTANTS } from '../config/gameConfig.js';
import { dist } from '../domain/math.js';
import type {
  BoostRingState,
  GameEvent,
  NectarDropState,
  PlayerState,
  Vec3,
} from '../domain/types.js';

export function incrementCombo(player: PlayerState): void {
  const maxStep = COMBO_MULTIPLIERS.length - 1;
  player.comboCount = Math.min(8, player.comboCount + 1);
  player.comboMultiplier = COMBO_MULTIPLIERS[Math.min(maxStep, player.comboCount)];
  player.comboTimer = GAMEPLAY_CONSTANTS.comboTimeoutSec;
}

export function refreshCombo(player: PlayerState): void {
  if (player.comboCount > 0) {
    player.comboTimer = GAMEPLAY_CONSTANTS.comboTimeoutSec;
  }
}

export function resetCombo(player: PlayerState): void {
  player.comboCount = 0;
  player.comboMultiplier = 1.0;
  player.comboTimer = 0;
}

export class ArenaBonusSystem {
  private nextDropId = 1;

  createInitialRings(): BoostRingState[] {
    return [
      { id: 'ring-l1', pos: { x: -11.0, y: 5.8, z: -4.8 }, yaw: 0.42, cooldownLeft: 0, cooldownRight: 0 },
      { id: 'ring-l2', pos: { x: -11.0, y: 5.8, z: 4.8 }, yaw: -0.42, cooldownLeft: 0, cooldownRight: 0 },
      { id: 'ring-r1', pos: { x: 11.0, y: 5.8, z: -4.8 }, yaw: -0.42, cooldownLeft: 0, cooldownRight: 0 },
      { id: 'ring-r2', pos: { x: 11.0, y: 5.8, z: 4.8 }, yaw: 0.42, cooldownLeft: 0, cooldownRight: 0 },
    ];
  }

  spawnNectarDrops(
    drops: NectarDropState[],
    pos: Vec3,
    totalPollen: number,
    totalValue: number,
    orbCount = 1,
    colorHex = 0xffd60a,
  ): void {
    const cleanPollen = Math.max(0, totalPollen);
    if (cleanPollen < 1) return;
    const count = Math.max(1, Math.min(3, orbCount));
    const perPollen = cleanPollen / count;
    const perValue = totalValue / count;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + 0.4;
      const spread = count === 1 ? 0.6 : 1.5;
      drops.push({
        id: `nd-${this.nextDropId++}`,
        pos: {
          x: Math.max(-24, Math.min(24, pos.x + Math.cos(ang) * spread)),
          y: Math.max(1.4, Math.min(11.5, pos.y + 0.8 + (i % 2) * 0.45)),
          z: Math.max(-14, Math.min(14, pos.z + Math.sin(ang) * spread)),
        },
        pollen: perPollen,
        value: perValue,
        ttl: GAMEPLAY_CONSTANTS.nectarDropTtlSec,
        colorHex,
      });
    }
  }

  updatePlayerTimers(player: PlayerState, dt: number): void {
    if (player.comboTimer > 0) {
      player.comboTimer = Math.max(0, player.comboTimer - dt);
      if (player.comboTimer <= 0) resetCombo(player);
    }
    if (player.speedBuffTimer > 0) {
      player.speedBuffTimer = Math.max(0, player.speedBuffTimer - dt);
    }
    if (player.magnetBuffTimer > 0) {
      player.magnetBuffTimer = Math.max(0, player.magnetBuffTimer - dt);
    }
    if (player.shieldTimer > 0) {
      player.shieldTimer = Math.max(0, player.shieldTimer - dt);
    }
    if (player.slowDebuffTimer > 0) {
      player.slowDebuffTimer = Math.max(0, player.slowDebuffTimer - dt);
    }
    if (player.ringBoostTimer > 0) {
      player.ringBoostTimer = Math.max(0, player.ringBoostTimer - dt);
    }
    if (player.respawnTimer > 0 && player.comboCount > 0) {
      resetCombo(player);
    }
  }

  updateDrops(
    drops: NectarDropState[],
    players: [PlayerState, PlayerState],
    dt: number,
    emit: (e: GameEvent) => void,
  ): void {
    for (let i = drops.length - 1; i >= 0; i--) {
      const orb = drops[i];
      orb.ttl -= dt;
      if (orb.ttl <= 0) {
        drops.splice(i, 1);
        continue;
      }

      let picked = false;
      for (const p of players) {
        if (p.respawnTimer > 0) continue;
        const maxCarry = p.maxCarry * GAMEPLAY_CONSTANTS.nectarOverflowMul;
        if (p.carriedPollen >= maxCarry) continue;
        const radius =
          GAMEPLAY_CONSTANTS.nectarPickupRadius *
          (p.magnetBuffTimer > 0 ? GAMEPLAY_CONSTANTS.magnetOrbMul : 1.0);
        if (dist(p.pos, orb.pos) > radius) continue;

        const room = Math.max(0, maxCarry - p.carriedPollen);
        const takeRatio = Math.min(1, room / Math.max(0.01, orb.pollen));
        const takenPollen = orb.pollen * takeRatio;
        p.carriedPollen += takenPollen;
        p.carriedValue += orb.value * takeRatio;
        p.homeBoostCharge = Math.min(
          GAMEPLAY_CONSTANTS.homeBoostMax,
          p.homeBoostCharge + takenPollen * 0.9,
        );
        refreshCombo(p);
        emit({
          type: 'nectar_orb_picked',
          side: p.side,
          pollen: Math.round(takenPollen),
          pos: { ...orb.pos },
        });
        picked = true;
        break;
      }
      if (picked) {
        drops.splice(i, 1);
      }
    }
  }

  updateRings(
    rings: BoostRingState[],
    players: [PlayerState, PlayerState],
    dt: number,
    emit: (e: GameEvent) => void,
  ): void {
    for (const r of rings) {
      if (r.cooldownLeft > 0) r.cooldownLeft = Math.max(0, r.cooldownLeft - dt);
      if (r.cooldownRight > 0) r.cooldownRight = Math.max(0, r.cooldownRight - dt);

      for (const p of players) {
        if (p.respawnTimer > 0 || p.stunTimer > 0) continue;
        const cd = p.side === 'left' ? r.cooldownLeft : r.cooldownRight;
        if (cd > 0) continue;
        if (dist(p.pos, r.pos) > GAMEPLAY_CONSTANTS.ringPassRadius) continue;

        if (p.side === 'left') r.cooldownLeft = GAMEPLAY_CONSTANTS.ringCooldownSec;
        else r.cooldownRight = GAMEPLAY_CONSTANTS.ringCooldownSec;

        p.ringBoostTimer = GAMEPLAY_CONSTANTS.ringBoostSec;
        p.homeBoostCharge = Math.min(
          GAMEPLAY_CONSTANTS.homeBoostMax,
          p.homeBoostCharge + GAMEPLAY_CONSTANTS.ringHomeCharge,
        );
        incrementCombo(p);
        emit({
          type: 'boost_ring_passed',
          side: p.side,
          ringId: r.id,
          pos: { ...r.pos },
        });
      }
    }
  }
}
