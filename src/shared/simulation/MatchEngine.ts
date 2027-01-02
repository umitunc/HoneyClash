import {
  GAMEPLAY_CONSTANTS,
  HIVE_POSITIONS,
  SPAWN_CONFIG,
  TREE_POSITIONS,
  createMatchConfig,
} from '../config/gameConfig.js';
import { dist } from '../domain/math.js';
import type {
  BoostRingState,
  FlowerState,
  GameEvent,
  HiveState,
  MatchConfig,
  MatchPhase,
  MatchSnapshot,
  MatchSummary,
  NectarDropState,
  PlayerInput,
  PlayerState,
  RaiderState,
  StingerState,
  TeamSide,
} from '../domain/types.js';
import { ArenaBonusSystem, incrementCombo } from './ArenaBonusSystem.js';
import { CombatSystem } from './CombatSystem.js';
import { FlightPhysics } from './FlightPhysics.js';
import { FlowerSystem } from './FlowerSystem.js';
import { RaiderSystem } from './RaiderSystem.js';

export interface PlayerSeed {
  id: string;
  name: string;
  side: TeamSide;
  isBot?: boolean;
}

export class MatchEngine {
  readonly config: MatchConfig;
  private readonly flight = new FlightPhysics();
  private readonly flowerSystem = new FlowerSystem();
  readonly raiderSystem = new RaiderSystem();
  private readonly combat = new CombatSystem();
  private readonly bonusSystem = new ArenaBonusSystem();

  private phase: MatchPhase = 'countdown';
  private tickCount = 0;
  private countdownRemaining: number = GAMEPLAY_CONSTANTS.countdownSec;
  private lastCountdownInt = 4;
  private timeRemaining: number;
  private isFrenzy = false;
  private players: [PlayerState, PlayerState];
  private hives: [HiveState, HiveState];
  private flowers: FlowerState[];
  private raiders: RaiderState[] = [];
  private stingers: StingerState[] = [];
  private nectarDrops: NectarDropState[] = [];
  private boostRings: BoostRingState[];
  private summary: MatchSummary | null = null;
  private eventQueue: GameEvent[] = [];

  constructor(left: PlayerSeed, right: PlayerSeed, durationSec?: number) {
    this.config = createMatchConfig(durationSec);
    this.timeRemaining = this.config.durationSec;
    this.players = [this.createPlayer(left), this.createPlayer(right)];
    this.hives = [this.createHive('left'), this.createHive('right')];
    this.flowers = this.flowerSystem.createInitialFlowers();
    this.boostRings = this.bonusSystem.createInitialRings();
  }

  getPhase(): MatchPhase {
    return this.phase;
  }

  step(inputs: [PlayerInput, PlayerInput], dt: number): GameEvent[] {
    this.eventQueue = [];
    this.tickCount += 1;

    if (this.phase === 'countdown') {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - dt);
      const secInt = Math.ceil(this.countdownRemaining);
      if (secInt >= 1 && secInt < this.lastCountdownInt) {
        this.lastCountdownInt = secInt;
        this.emit({ type: 'countdown_tick', value: secInt });
      }
      if (this.countdownRemaining <= 0) {
        this.phase = 'playing';
        this.emit({ type: 'match_start' });
      }
      return this.eventQueue;
    }

    if (this.phase !== 'playing') {
      return this.eventQueue;
    }

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);

    if (!this.isFrenzy && this.timeRemaining <= GAMEPLAY_CONSTANTS.frenzyThresholdSec) {
      this.isFrenzy = true;
      this.emit({ type: 'frenzy_started' });
    }

    const onDrop = (pos: { x: number; y: number; z: number }, pollen: number, value: number, count: number) =>
      this.bonusSystem.spawnNectarDrops(this.nectarDrops, pos, pollen, value, count);

    // 1. Timers, Flight & Sting launch
    for (let i = 0; i < 2; i++) {
      this.bonusSystem.updatePlayerTimers(this.players[i], dt);
      this.flight.updatePlayer(this.players[i], inputs[i], this.flowers, dt, (e) =>
        this.emit(e),
      );
      this.combat.tryFireStinger(
        this.players[i],
        inputs[i],
        this.stingers,
        (e) => this.emit(e),
        this.raiders,
        this.players[1 - i],
        onDrop,
      );
    }

    // 2. Flower pollen harvest, bonus buffs, Snaptrap Venus & regeneration
    this.flowerSystem.update(this.flowers, this.players, dt, {
      isFrenzy: this.isFrenzy,
      emit: (e) => this.emit(e),
      onCarnivoreDrop: (pos, pollen, value) => onDrop(pos, pollen, value, 1),
    });

    // 3. Collectible nectar orbs & Breeze Boost Rings
    this.bonusSystem.updateDrops(this.nectarDrops, this.players, dt, (e) => this.emit(e));
    this.bonusSystem.updateRings(this.boostRings, this.players, dt, (e) => this.emit(e));

    // 4. Hive banking & health regeneration at own hive
    for (let i = 0; i < 2; i++) {
      this.tryBankPollen(this.players[i], this.hives[i], dt);
    }

    // 5. Hive raiders climbing & stealing
    this.raiderSystem.update(
      this.raiders,
      this.hives,
      this.config.raiderIntervalSec,
      dt,
      (e) => {
        if (e.type === 'raider_stung') {
          incrementCombo(this.players[e.side === 'left' ? 0 : 1]);
        }
        this.emit(e);
      },
    );

    // 6. Stinger projectiles & collisions
    this.combat.updateStingers(
      this.stingers,
      this.players,
      this.hives,
      this.raiders,
      this.raiderSystem,
      dt,
      (e) => {
        if (e.type === 'raider_stung') {
          incrementCombo(this.players[e.side === 'left' ? 0 : 1]);
        } else if (e.type === 'bee_stung') {
          incrementCombo(this.players[e.attackerSide === 'left' ? 0 : 1]);
        } else if (e.type === 'bee_killed') {
          incrementCombo(this.players[e.killerSide === 'left' ? 0 : 1]);
        }
        this.emit(e);
      },
      onDrop,
    );

    // 7. Sync live hive scores
    this.players[0].honeyScore = Math.round(this.hives[0].honeyStored);
    this.players[1].honeyScore = Math.round(this.hives[1].honeyStored);

    if (this.timeRemaining <= 0) {
      this.finishMatch();
    }

    return this.eventQueue;
  }

  getSnapshot(): MatchSnapshot {
    return {
      tick: this.tickCount,
      phase: this.phase,
      countdownRemaining: this.countdownRemaining,
      timeRemaining: this.timeRemaining,
      durationSec: this.config.durationSec,
      players: [
        { ...this.players[0], pos: { ...this.players[0].pos }, vel: { ...this.players[0].vel } },
        { ...this.players[1], pos: { ...this.players[1].pos }, vel: { ...this.players[1].vel } },
      ],
      hives: [{ ...this.hives[0] }, { ...this.hives[1] }],
      flowers: this.flowers.map((f) => ({ ...f, pos: { ...f.pos } })),
      raiders: this.raiders.map((r) => ({ ...r, pos: { ...r.pos }, handPos: { ...r.handPos } })),
      stingers: this.stingers.map((s) => ({ ...s, pos: { ...s.pos }, vel: { ...s.vel } })),
      nectarDrops: this.nectarDrops.map((d) => ({ ...d, pos: { ...d.pos } })),
      boostRings: this.boostRings.map((r) => ({ ...r, pos: { ...r.pos } })),
      isFrenzy: this.isFrenzy,
      summary: this.summary,
    };
  }

  spawnRaiderNow(side: TeamSide): RaiderState {
    const r = this.raiderSystem.forceSpawn(this.raiders, side);
    this.emit({ type: 'raider_spawn', targetSide: side, raiderId: r.id });
    return r;
  }

  private tryBankPollen(player: PlayerState, hive: HiveState, dt: number): void {
    if (player.respawnTimer > 0) return;
    if (dist(player.pos, hive.hivePos) <= GAMEPLAY_CONSTANTS.bankRadius) {
      if (player.hp < player.maxHp) {
        player.hp = Math.min(player.maxHp, player.hp + GAMEPLAY_CONSTANTS.hiveHealPerSec * dt);
      }
      if (player.carriedPollen >= 1) {
        const comboMult = player.comboMultiplier;
        const frenzyMult = this.isFrenzy ? GAMEPLAY_CONSTANTS.frenzyBankMul : 1.0;
        const gained = Math.round(player.carriedValue * comboMult * frenzyMult);
        hive.honeyStored += gained;
        player.carriedPollen = 0;
        player.carriedValue = 0;
        player.hp = Math.min(player.maxHp, player.hp + GAMEPLAY_CONSTANTS.hiveBankHealHp);
        this.emit({
          type: 'honey_banked',
          side: player.side,
          amount: gained,
          pos: { ...hive.hivePos },
          comboMult,
          frenzy: this.isFrenzy,
        });
      }
    }
  }

  private finishMatch(): void {
    this.phase = 'finished';
    for (let i = 0; i < 2; i++) {
      const leftoverBonus = Math.round(
        this.players[i].carriedValue * GAMEPLAY_CONSTANTS.leftoverPollenCarryBonus,
      );
      this.hives[i].honeyStored += leftoverBonus;
      this.players[i].honeyScore = Math.round(this.hives[i].honeyStored);
    }
    const leftScore = this.players[0].honeyScore;
    const rightScore = this.players[1].honeyScore;
    const winner: TeamSide | 'draw' =
      leftScore > rightScore ? 'left' : rightScore > leftScore ? 'right' : 'draw';

    this.summary = {
      winner,
      durationSec: this.config.durationSec,
      left: {
        name: this.players[0].name,
        honeyScore: leftScore,
        flowersHarvested: this.players[0].flowersHarvested,
        handsStung: this.players[0].handsStung,
      },
      right: {
        name: this.players[1].name,
        honeyScore: rightScore,
        flowersHarvested: this.players[1].flowersHarvested,
        handsStung: this.players[1].handsStung,
      },
    };
    this.emit({ type: 'match_end', summary: this.summary });
  }

  private createPlayer(seed: PlayerSeed): PlayerState {
    const sp = SPAWN_CONFIG[seed.side];
    return {
      id: seed.id,
      name: seed.name,
      side: seed.side,
      pos: { ...sp.pos },
      vel: { x: 0, y: 0, z: 0 },
      yaw: sp.yaw,
      pitch: 0,
      roll: 0,
      carriedPollen: 0,
      carriedValue: 0,
      maxCarry: GAMEPLAY_CONSTANTS.maxCarryPollen,
      honeyScore: GAMEPLAY_CONSTANTS.initialHiveHoney,
      flowersHarvested: 0,
      handsStung: 0,
      kills: 0,
      hp: GAMEPLAY_CONSTANTS.beeMaxHp,
      maxHp: GAMEPLAY_CONSTANTS.beeMaxHp,
      respawnTimer: 0,
      isLanding: false,
      isLanded: false,
      isReturningHome: false,
      homeBoostCharge: GAMEPLAY_CONSTANTS.homeBoostStartBonus,
      targetFlowerId: null,
      stunTimer: 0,
      stingCooldown: 0,
      stingAnimTimer: 0,
      isBot: Boolean(seed.isBot),
      comboCount: 0,
      comboMultiplier: 1.0,
      comboTimer: 0,
      speedBuffTimer: 0,
      magnetBuffTimer: 0,
      shieldTimer: 0,
      slowDebuffTimer: 0,
      ringBoostTimer: 0,
    };
  }

  private createHive(side: TeamSide): HiveState {
    return {
      side,
      treePos: { ...TREE_POSITIONS[side] },
      hivePos: { ...HIVE_POSITIONS[side] },
      honeyStored: GAMEPLAY_CONSTANTS.initialHiveHoney,
      underAttack: false,
    };
  }

  private emit(event: GameEvent): void {
    this.eventQueue.push(event);
  }
}
