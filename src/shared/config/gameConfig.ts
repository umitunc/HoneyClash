import type { MatchConfig, TeamSide, Vec3 } from '../domain/types.js';

export const ARENA_BOUNDS = {
  minX: -27.5,
  maxX: 27.5,
  minY: 0.7,
  maxY: 16.0,
  minZ: -17.5,
  maxZ: 17.5,
} as const;

export const TREE_POSITIONS: Record<TeamSide, Vec3> = {
  left: { x: -24, y: 0, z: 0 },
  right: { x: 24, y: 0, z: 0 },
};

export const HIVE_POSITIONS: Record<TeamSide, Vec3> = {
  left: { x: -20.2, y: 5.6, z: 0 },
  right: { x: 20.2, y: 5.6, z: 0 },
};

export const SPAWN_CONFIG: Record<TeamSide, { pos: Vec3; yaw: number }> = {
  left: { pos: { x: -13.5, y: 4.8, z: 3.6 }, yaw: -1.15 },
  right: { pos: { x: 13.5, y: 4.8, z: 3.6 }, yaw: 1.15 },
};

export const COMBO_MULTIPLIERS = [1.0, 1.2, 1.4, 1.65, 1.9, 2.2, 2.5] as const;

export const GAMEPLAY_CONSTANTS = {
  defaultDurationSec: 60,
  minDurationSec: 30,
  maxDurationSec: 180,
  tickRate: 30,
  snapshotRate: 20,
  countdownSec: 3.0,

  initialHiveHoney: 30,
  maxCarryPollen: 100,
  bankRadius: 3.6,
  harvestRadius: 2.35,

  baseSpeed: 8.2,
  turboSpeed: 14.5,
  homeBoostSpeed: 22.0,
  homeBoostMax: 100,
  homeBoostStartBonus: 100,
  homeBoostChargePerPollen: 1.65,
  baseVertSpeed: 5.6,
  turboVertSpeed: 8.8,
  accelNormal: 14.0,
  accelTurbo: 22.0,
  dragIdle: 6.5,

  stingSpeed: 42.0,
  stingGravity: 2.6,
  stingTtl: 1.65,
  stingCooldownSec: 0.55,
  stingAnimSec: 0.65,
  beeHitRadius: 2.1,
  beeCloseStingRadius: 4.5,
  beeHomingRadius: 8.5,
  beeMaxHp: 100,
  beeStingDamage: 35,
  beeHitStunSec: 0.45,
  stingOpponentSelfHpCost: 35,
  beeRespawnSec: 3.0,
  hiveBankHealHp: 20,
  hiveHealPerSec: 25,
  beeStunSec: 1.1,
  beeStingDropPollen: 10,

  raiderFirstDelaySec: 9.5,
  raiderIntervalSec: 13.5,
  raiderClimbSec: 3.2,
  raiderReachSec: 0.75,
  raiderStealSec: 4.5,
  raiderStealRate: 10.0,
  raiderStungSec: 1.35,
  raiderEscapeSec: 1.2,
  raiderHandHitRadius: 1.9,
  raiderHomingRadius: 3.6,
  raiderDefenseBonus: 15,

  // Bonus flowers, combo chain, drops, rings & Golden Frenzy
  comboTimeoutSec: 8.0,
  speedBuffDurationSec: 6.0,
  speedBuffMul: 1.35,
  magnetBuffDurationSec: 7.0,
  magnetHarvestMul: 2.1,
  magnetOrbMul: 2.6,
  shieldDurationSec: 8.0,
  shieldHealHp: 40,
  carnivoreOpenSec: 4.6,
  carnivoreWarningSec: 1.2,
  carnivoreSnapSec: 1.3,
  carnivoreSlowSec: 3.2,
  carnivoreSlowMul: 0.62,
  carnivoreDropPollen: 14,
  nectarDropTtlSec: 14.0,
  nectarPickupRadius: 2.4,
  nectarOverflowMul: 1.25,
  ringPassRadius: 2.2,
  ringCooldownSec: 5.5,
  ringBoostSec: 1.6,
  ringBoostMul: 1.4,
  ringHomeCharge: 18,
  frenzyThresholdSec: 15.0,
  frenzyHarvestMul: 1.45,
  frenzyBankMul: 1.35,

  leftoverPollenCarryBonus: 0.5,
} as const;

export function createMatchConfig(durationSec?: number): MatchConfig {
  const raw =
    typeof durationSec === 'number' && Number.isFinite(durationSec)
      ? Math.round(durationSec)
      : GAMEPLAY_CONSTANTS.defaultDurationSec;
  const clamped = Math.max(
    GAMEPLAY_CONSTANTS.minDurationSec,
    Math.min(GAMEPLAY_CONSTANTS.maxDurationSec, raw),
  );
  return {
    durationSec: clamped,
    raiderIntervalSec: GAMEPLAY_CONSTANTS.raiderIntervalSec,
    tickRate: GAMEPLAY_CONSTANTS.tickRate,
  };
}
