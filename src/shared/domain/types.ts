export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type TeamSide = 'left' | 'right';
export type MatchPhase = 'waiting' | 'countdown' | 'playing' | 'finished';
export type FlowerKind =
  | 'daisy'
  | 'lavender'
  | 'poppy'
  | 'sunflower'
  | 'rainbow'
  | 'magnet'
  | 'shield'
  | 'carnivore';
export type CarnivorePhase = 'open' | 'warning' | 'snap';
export type RaiderPhase = 'approaching' | 'climbing' | 'reaching' | 'stealing' | 'stung' | 'escaped';
export type BuffKind = 'speed' | 'magnet' | 'shield';

export interface PlayerInput {
  moveForward: number; // -1..1
  moveRight: number;   // -1..1
  moveUp: number;      // -1..1
  turbo: boolean;
  landPressed: boolean;
  stingPressed: boolean;
  returnHomePressed: boolean;
  cameraYaw: number;
  aimPitch: number;
}

export interface PlayerState {
  id: string;
  name: string;
  side: TeamSide;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  carriedPollen: number;
  carriedValue: number;
  maxCarry: number;
  honeyScore: number;
  flowersHarvested: number;
  handsStung: number;
  kills: number;
  hp: number;
  maxHp: number;
  respawnTimer: number;
  isLanding: boolean;
  isLanded: boolean;
  isReturningHome: boolean;
  homeBoostCharge: number; // 0..100 (starts at 100 bonus!)
  targetFlowerId: string | null;
  stunTimer: number;
  stingCooldown: number;
  stingAnimTimer: number;
  isBot: boolean;
  // Addictive bonus mechanics
  comboCount: number;
  comboMultiplier: number;
  comboTimer: number;
  speedBuffTimer: number;
  magnetBuffTimer: number;
  shieldTimer: number;
  slowDebuffTimer: number;
  ringBoostTimer: number;
}

export interface HiveState {
  side: TeamSide;
  treePos: Vec3;
  hivePos: Vec3;
  honeyStored: number;
  underAttack: boolean;
}

export interface FlowerState {
  id: string;
  kind: FlowerKind;
  pos: Vec3;
  scale: number;
  pollen: number;
  maxPollen: number;
  pointsPerPollen: number;
  harvestRate: number;
  respawnTimer: number;
  trapPhase?: CarnivorePhase;
  trapTimer?: number;
}

export interface NectarDropState {
  id: string;
  pos: Vec3;
  pollen: number;
  value: number;
  ttl: number;
  colorHex: number;
}

export interface BoostRingState {
  id: string;
  pos: Vec3;
  yaw: number;
  cooldownLeft: number;
  cooldownRight: number;
}

export interface RaiderState {
  id: string;
  targetSide: TeamSide;
  phase: RaiderPhase;
  pos: Vec3;
  handPos: Vec3;
  climbProgress: number; // 0..1
  stolenHoney: number;
  phaseTimer: number;
}

export interface StingerState {
  id: string;
  ownerId: string;
  ownerSide: TeamSide;
  pos: Vec3;
  vel: Vec3;
  ttl: number;
}

export interface MatchConfig {
  durationSec: number;
  raiderIntervalSec: number;
  tickRate: number;
}

export interface MatchSummary {
  winner: TeamSide | 'draw';
  durationSec: number;
  left: {
    name: string;
    honeyScore: number;
    flowersHarvested: number;
    handsStung: number;
  };
  right: {
    name: string;
    honeyScore: number;
    flowersHarvested: number;
    handsStung: number;
  };
}

export interface MatchSnapshot {
  tick: number;
  phase: MatchPhase;
  countdownRemaining: number;
  timeRemaining: number;
  durationSec: number;
  players: [PlayerState, PlayerState];
  hives: [HiveState, HiveState];
  flowers: FlowerState[];
  raiders: RaiderState[];
  stingers: StingerState[];
  nectarDrops: NectarDropState[];
  boostRings: BoostRingState[];
  isFrenzy: boolean;
  summary: MatchSummary | null;
}

export type GameEvent =
  | { type: 'countdown_tick'; value: number }
  | { type: 'match_start' }
  | { type: 'honey_banked'; side: TeamSide; amount: number; pos: Vec3; comboMult?: number; frenzy?: boolean }
  | { type: 'sting_fired'; ownerId: string; side: TeamSide; pos: Vec3 }
  | { type: 'raider_spawn'; targetSide: TeamSide; raiderId: string }
  | { type: 'raider_stung'; side: TeamSide; bonus: number; pos: Vec3 }
  | {
      type: 'bee_stung';
      attackerSide: TeamSide;
      victimSide: TeamSide;
      damage: number;
      victimHp: number;
      attackerHpLoss: number;
      pos: Vec3;
    }
  | {
      type: 'bee_killed';
      killerSide: TeamSide;
      victimSide: TeamSide;
      killerHpLoss: number;
      droppedPollen: number;
      pos: Vec3;
    }
  | { type: 'home_boost_activated'; side: TeamSide; pos: Vec3 }
  | { type: 'buff_activated'; side: TeamSide; buff: BuffKind; durationSec: number; pos: Vec3 }
  | { type: 'carnivore_snapped'; side: TeamSide; blocked: boolean; droppedPollen: number; pos: Vec3 }
  | { type: 'shield_blocked'; side: TeamSide; pos: Vec3 }
  | { type: 'nectar_orb_picked'; side: TeamSide; pollen: number; pos: Vec3 }
  | { type: 'boost_ring_passed'; side: TeamSide; ringId: string; pos: Vec3 }
  | { type: 'frenzy_started' }
  | { type: 'match_end'; summary: MatchSummary };
