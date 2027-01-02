import { GAMEPLAY_CONSTANTS } from '../../shared/config/gameConfig.js';
import type { IPlayerController } from '../../shared/domain/interfaces.js';
import { clamp, dist } from '../../shared/domain/math.js';
import type {
  FlowerState,
  MatchSnapshot,
  PlayerInput,
  TeamSide,
  Vec3,
} from '../../shared/domain/types.js';

import type { BotDifficulty } from '../../shared/protocol/messages.js';

const BOT_PROFILES: Record<
  BotDifficulty,
  { speedScale: number; bankAt: number; turboDist: number; defend: boolean; stingRange: number; healAtHp: number }
> = {
  easy: { speedScale: 0.48, bankAt: 42, turboDist: 99, defend: false, stingRange: 4.0, healAtHp: 35 },
  normal: { speedScale: 0.72, bankAt: 58, turboDist: 12, defend: true, stingRange: 5.5, healAtHp: 40 },
  hard: { speedScale: 0.94, bankAt: 72, turboDist: 5, defend: true, stingRange: 7.5, healAtHp: 45 },
};

export class BotPlayerController implements IPlayerController {
  readonly isBot = true;
  private targetFlowerId: string | null = null;
  private readonly profile: {
    speedScale: number;
    bankAt: number;
    turboDist: number;
    defend: boolean;
    stingRange: number;
    healAtHp: number;
  };

  constructor(
    readonly id: string,
    readonly name: string,
    public side: TeamSide,
    difficulty: BotDifficulty = 'normal',
  ) {
    this.profile = BOT_PROFILES[difficulty];
  }

  getInput(snapshot: MatchSnapshot, _dt: number): PlayerInput {
    const me = snapshot.players[this.side === 'left' ? 0 : 1];
    const opponent = snapshot.players[this.side === 'left' ? 1 : 0];
    const hive = snapshot.hives[this.side === 'left' ? 0 : 1];

    // Priority 0: Retaliate if the opponent bee comes within stinging range
    if (
      me.respawnTimer <= 0 &&
      me.stunTimer <= 0 &&
      opponent.respawnTimer <= 0 &&
      me.stingCooldown <= 0 &&
      me.hp > GAMEPLAY_CONSTANTS.stingOpponentSelfHpCost &&
      dist(me.pos, opponent.pos) <= this.profile.stingRange
    ) {
      const aimYaw = Math.atan2(
        -(opponent.pos.x - me.pos.x),
        -(opponent.pos.z - me.pos.z),
      );
      const horizD = Math.hypot(opponent.pos.x - me.pos.x, opponent.pos.z - me.pos.z);
      const aimPitch = clamp(
        Math.atan2(opponent.pos.y - me.pos.y, Math.max(0.5, horizD)),
        -0.7,
        0.7,
      );
      return {
        moveForward: 0,
        moveRight: 0,
        moveUp: 0,
        turbo: false,
        landPressed: false,
        stingPressed: true,
        returnHomePressed: false,
        cameraYaw: aimYaw,
        aimPitch,
      };
    }

    // Priority 1: Defend own hive if a raider is climbing or stealing!
    const threat = this.profile.defend
      ? snapshot.raiders.find(
          (r) => r.targetSide === this.side && r.phase !== 'stung' && r.phase !== 'escaped',
        )
      : undefined;
    if (threat) {
      const targetPos: Vec3 = {
        x: threat.handPos.x + (this.side === 'left' ? 3.8 : -3.8),
        y: threat.handPos.y + 0.3,
        z: threat.handPos.z,
      };
      const aimYaw = Math.atan2(
        -(threat.handPos.x - me.pos.x),
        -(threat.handPos.z - me.pos.z),
      );
      const horizD = Math.hypot(
        threat.handPos.x - me.pos.x,
        threat.handPos.z - me.pos.z,
      );
      const aimPitch = clamp(
        Math.atan2(threat.handPos.y - me.pos.y, Math.max(0.5, horizD)),
        -0.7,
        0.7,
      );
      const closeEnoughToSting = dist(me.pos, threat.handPos) < 11;
      const move = this.steerToward(me.pos, targetPos);
      return {
        moveForward: move.fwd,
        moveRight: 0,
        moveUp: move.up,
        turbo: true,
        landPressed: false,
        stingPressed: closeEnoughToSting && me.stingCooldown <= 0,
        returnHomePressed: false,
        cameraYaw: closeEnoughToSting ? aimYaw : move.yaw,
        aimPitch: closeEnoughToSting ? aimPitch : 0,
      };
    }

    // Priority 2: Bank pollen or retreat to own hive to heal when low on HP
    const shouldHeal = me.hp <= this.profile.healAtHp && me.hp < me.maxHp;
    const shouldBank =
      shouldHeal ||
      me.carriedPollen >= this.profile.bankAt ||
      (snapshot.timeRemaining < 10 && me.carriedPollen >= 18);
    if (shouldBank) {
      const move = this.steerToward(me.pos, hive.hivePos);
      return {
        moveForward: move.fwd * this.profile.speedScale,
        moveRight: 0,
        moveUp: move.up * this.profile.speedScale,
        turbo: this.profile.turboDist < 20,
        landPressed: false,
        stingPressed: false,
        returnHomePressed: me.homeBoostCharge >= GAMEPLAY_CONSTANTS.homeBoostMax && !me.isReturningHome,
        cameraYaw: move.yaw,
        aimPitch: 0,
      };
    }

    // Priority 2.5: Scoop nearby collectible nectar drops!
    const nearDrop = snapshot.nectarDrops.find((d) => dist(me.pos, d.pos) < 8.5);
    if (nearDrop && me.carriedPollen < me.maxCarry) {
      const move = this.steerToward(me.pos, nearDrop.pos);
      return {
        moveForward: move.fwd * this.profile.speedScale,
        moveRight: 0,
        moveUp: move.up * this.profile.speedScale,
        turbo: true,
        landPressed: false,
        stingPressed: false,
        returnHomePressed: false,
        cameraYaw: move.yaw,
        aimPitch: 0,
      };
    }

    // Priority 3: Harvest best-value available flower
    const flower = this.pickFlower(me.pos, snapshot.flowers);
    if (flower) {
      const d = dist(me.pos, flower.pos);
      const hoverPos: Vec3 = {
        x: flower.pos.x,
        y: flower.pos.y + 0.6 * flower.scale,
        z: flower.pos.z,
      };
      const move = this.steerToward(me.pos, hoverPos);
      const shouldHover = d <= GAMEPLAY_CONSTANTS.harvestRadius * 0.9;
      return {
        moveForward: shouldHover ? 0 : move.fwd * this.profile.speedScale,
        moveRight: 0,
        moveUp: shouldHover ? 0 : move.up * this.profile.speedScale,
        turbo: d > this.profile.turboDist,
        landPressed: false,
        stingPressed: false,
        returnHomePressed: false,
        cameraYaw: move.yaw,
        aimPitch: 0,
      };
    }

    return {
      moveForward: 0,
      moveRight: 0,
      moveUp: 0,
      turbo: false,
      landPressed: false,
      stingPressed: false,
      returnHomePressed: false,
      cameraYaw: me.yaw,
      aimPitch: 0,
    };
  }

  private pickFlower(pos: Vec3, flowers: FlowerState[]): FlowerState | null {
    if (this.targetFlowerId) {
      const existing = flowers.find(
        (f) => f.id === this.targetFlowerId && f.pollen > 2,
      );
      if (existing) return existing;
    }

    let best: FlowerState | null = null;
    let bestScore = -Infinity;
    for (const f of flowers) {
      if (f.pollen < 5) continue;
      // Avoid snapping Snaptrap Venus on Normal/Hard
      if (f.kind === 'carnivore' && this.profile.defend && f.trapPhase && f.trapPhase !== 'open') {
        continue;
      }
      const d = dist(pos, f.pos);
      const bonusBoost =
        f.kind === 'rainbow' ? 22 : f.kind === 'magnet' || f.kind === 'shield' ? 14 : 0;
      const score = f.pointsPerPollen * 18 + bonusBoost - d * 0.9;
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }
    this.targetFlowerId = best?.id ?? null;
    return best;
  }

  private steerToward(from: Vec3, to: Vec3): { yaw: number; fwd: number; up: number } {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const horiz = Math.hypot(dx, dz);
    const yaw = horiz > 0.05 ? Math.atan2(-dx, -dz) : 0;
    const fwd = horiz > 0.5 ? 1 : 0;
    const up = clamp(dy * 0.65, -1, 1);
    return { yaw, fwd, up };
  }
}
