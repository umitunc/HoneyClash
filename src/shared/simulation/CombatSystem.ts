import { GAMEPLAY_CONSTANTS } from '../config/gameConfig.js';
import { aimDir, dist, normalize, pointToSegmentDist } from '../domain/math.js';
import type {
  GameEvent,
  HiveState,
  PlayerInput,
  PlayerState,
  RaiderState,
  StingerState,
} from '../domain/types.js';
import type { RaiderSystem } from './RaiderSystem.js';

export class CombatSystem {
  private nextStingerId = 1;

  tryFireStinger(
    player: PlayerState,
    input: PlayerInput,
    stingers: StingerState[],
    emit: (event: GameEvent) => void,
    raiders: RaiderState[] = [],
    opponent?: PlayerState,
    onDropPollen?: (pos: { x: number; y: number; z: number }, pollen: number, value: number, count: number) => void,
  ): void {
    if (
      !input.stingPressed ||
      player.stingCooldown > 0 ||
      player.stunTimer > 0 ||
      player.respawnTimer > 0
    ) {
      return;
    }

    player.isLanding = false;
    player.isLanded = false;
    player.isReturningHome = false;
    player.targetFlowerId = null;
    player.stingCooldown = GAMEPLAY_CONSTANTS.stingCooldownSec;
    player.stingAnimTimer = GAMEPLAY_CONSTANTS.stingAnimSec;

    // Priority 1: auto-aim toward an active raider attacking our hive
    const threat = raiders.find(
      (r) => r.targetSide === player.side && r.phase !== 'stung' && r.phase !== 'escaped',
    );
    let dir: { x: number; y: number; z: number };
    const opponentAlive = opponent !== undefined && opponent.respawnTimer <= 0;
    const distToOpponent = opponentAlive ? dist(player.pos, opponent.pos) : Infinity;

    if (threat) {
      dir = normalize({
        x: threat.handPos.x - player.pos.x,
        y: threat.handPos.y - (player.pos.y - 0.24),
        z: threat.handPos.z - player.pos.z,
      });
    } else if (opponentAlive && distToOpponent <= GAMEPLAY_CONSTANTS.beeCloseStingRadius) {
      dir = normalize({
        x: opponent.pos.x - player.pos.x,
        y: opponent.pos.y - player.pos.y,
        z: opponent.pos.z - player.pos.z,
      });
    } else if (opponentAlive && distToOpponent <= GAMEPLAY_CONSTANTS.beeHomingRadius * 1.4) {
      const hasMove = Math.abs(input.moveForward) > 0.01 || Math.abs(input.moveRight) > 0.01;
      const baseDir = hasMove
        ? aimDir(player.yaw, player.pitch)
        : aimDir(input.cameraYaw, input.aimPitch);
      const toOpp = normalize({
        x: opponent.pos.x - player.pos.x,
        y: opponent.pos.y - player.pos.y,
        z: opponent.pos.z - player.pos.z,
      });
      const dot = baseDir.x * toOpp.x + baseDir.y * toOpp.y + baseDir.z * toOpp.z;
      dir = dot > 0.35 ? toOpp : baseDir;
    } else {
      const hasMove = Math.abs(input.moveForward) > 0.01 || Math.abs(input.moveRight) > 0.01;
      dir = hasMove
        ? aimDir(player.yaw, player.pitch)
        : aimDir(input.cameraYaw, input.aimPitch);
    }

    // Whip-turn bee so its abdomen & stinger point directly toward the target (tail = -forward = +dir)!
    if (Math.hypot(dir.x, dir.z) > 0.01) {
      player.yaw = Math.atan2(dir.x, dir.z);
    }

    // Spawn stinger directly from the bee's abdomen stinger tip facing +dir (~1.08m from body center)
    const tailPos = {
      x: player.pos.x + dir.x * 1.08,
      y: player.pos.y - 0.24 + dir.y * 0.35,
      z: player.pos.z + dir.z * 1.08,
    };

    if (!threat && opponentAlive && distToOpponent <= GAMEPLAY_CONSTANTS.beeCloseStingRadius) {
      // Close-range guaranteed direct hit (no tail-offset miss or tunneling!)
      player.vel.x -= dir.x * 3.2;
      player.vel.y += 1.1;
      player.vel.z -= dir.z * 3.2;
      emit({
        type: 'sting_fired',
        ownerId: player.id,
        side: player.side,
        pos: { ...tailPos },
      });
      this.applyOpponentHit(player, opponent, dir, emit, onDropPollen);
      return;
    }

    stingers.push({
      id: `st-${this.nextStingerId++}`,
      ownerId: player.id,
      ownerSide: player.side,
      pos: tailPos,
      vel: {
        x: dir.x * GAMEPLAY_CONSTANTS.stingSpeed,
        y: dir.y * GAMEPLAY_CONSTANTS.stingSpeed,
        z: dir.z * GAMEPLAY_CONSTANTS.stingSpeed,
      },
      ttl: GAMEPLAY_CONSTANTS.stingTtl,
    });

    // Crisp recoil kick matching the whip-sting animation
    player.vel.x -= dir.x * 3.2;
    player.vel.y += 1.1;
    player.vel.z -= dir.z * 3.2;

    emit({
      type: 'sting_fired',
      ownerId: player.id,
      side: player.side,
      pos: { ...tailPos },
    });
  }

  updateStingers(
    stingers: StingerState[],
    players: [PlayerState, PlayerState],
    hives: [HiveState, HiveState],
    raiders: RaiderState[],
    raiderSystem: RaiderSystem,
    dt: number,
    emit: (event: GameEvent) => void,
    onDropPollen?: (pos: { x: number; y: number; z: number }, pollen: number, value: number, count: number) => void,
  ): void {
    for (let i = stingers.length - 1; i >= 0; i--) {
      const s = stingers[i];
      s.ttl -= dt;
      if (s.ttl <= 0) {
        stingers.splice(i, 1);
        continue;
      }

      const shooter = s.ownerSide === 'left' ? players[0] : players[1];
      const opponent = s.ownerSide === 'left' ? players[1] : players[0];

      // Gentle magnetic homing assist toward nearby active raider hands or opponent bee
      const targetRaider = this.findHomingRaider(s, raiders);
      if (targetRaider) {
        this.steerToward(s, targetRaider.handPos, dt, 11);
      } else if (
        opponent.respawnTimer <= 0 &&
        dist(s.pos, opponent.pos) <= GAMEPLAY_CONSTANTS.beeHomingRadius
      ) {
        this.steerToward(s, opponent.pos, dt, 9.5);
      } else {
        s.vel.y -= GAMEPLAY_CONSTANTS.stingGravity * dt;
      }

      const prevPos = { x: s.pos.x, y: s.pos.y, z: s.pos.z };
      s.pos.x += s.vel.x * dt;
      s.pos.y += s.vel.y * dt;
      s.pos.z += s.vel.z * dt;

      // 1) Check hit against raider hands (swept segment prevents tunneling)
      let consumed = false;
      for (const raider of raiders) {
        if (raider.phase === 'stung' || raider.phase === 'escaped') continue;
        if (
          pointToSegmentDist(raider.handPos, prevPos, s.pos) <=
          GAMEPLAY_CONSTANTS.raiderHandHitRadius
        ) {
          if (raiderSystem.markStung(raider)) {
            const ownerHive = s.ownerSide === 'left' ? hives[0] : hives[1];
            shooter.handsStung += 1;
            ownerHive.honeyStored += GAMEPLAY_CONSTANTS.raiderDefenseBonus;
            emit({
              type: 'raider_stung',
              side: shooter.side,
              bonus: GAMEPLAY_CONSTANTS.raiderDefenseBonus,
              pos: { ...raider.handPos },
            });
          }
          consumed = true;
          break;
        }
      }
      if (consumed) {
        stingers.splice(i, 1);
        continue;
      }

      // 2) Check hit against opponent bee (swept segment prevents tunneling)
      if (
        opponent.respawnTimer <= 0 &&
        pointToSegmentDist(opponent.pos, prevPos, s.pos) <= GAMEPLAY_CONSTANTS.beeHitRadius
      ) {
        this.applyOpponentHit(shooter, opponent, normalize(s.vel), emit, onDropPollen);
        stingers.splice(i, 1);
      }
    }
  }

  private applyOpponentHit(
    shooter: PlayerState,
    opponent: PlayerState,
    pushDir: { x: number; y: number; z: number },
    emit: (event: GameEvent) => void,
    onDropPollen?: (pos: { x: number; y: number; z: number }, pollen: number, value: number, count: number) => void,
  ): void {
    // Shooter loses HP on stinging an opponent unless Royal Shield absorbs self-cost!
    const hpCost = shooter.shieldTimer > 0 ? 0 : GAMEPLAY_CONSTANTS.stingOpponentSelfHpCost;
    if (shooter.shieldTimer > 0) shooter.shieldTimer = 0;

    if (opponent.shieldTimer > 0) {
      opponent.shieldTimer = 0;
      opponent.vel.x = pushDir.x * 3.5;
      opponent.vel.z = pushDir.z * 3.5;
      emit({
        type: 'shield_blocked',
        side: opponent.side,
        pos: { ...opponent.pos },
      });
      return;
    }

    const damage = GAMEPLAY_CONSTANTS.beeStingDamage;
    opponent.hp = Math.max(0, opponent.hp - damage);
    opponent.isLanding = false;
    opponent.isLanded = false;
    opponent.isReturningHome = false;
    opponent.targetFlowerId = null;

    shooter.hp = Math.max(0, shooter.hp - hpCost);
    if (shooter.hp <= 0 && shooter.respawnTimer <= 0) {
      shooter.respawnTimer = GAMEPLAY_CONSTANTS.beeRespawnSec;
      shooter.carriedPollen = 0;
      shooter.carriedValue = 0;
      shooter.isLanding = false;
      shooter.isLanded = false;
      shooter.isReturningHome = false;
    }

    if (opponent.hp <= 0) {
      const droppedPollen = Math.round(opponent.carriedPollen);
      if (opponent.carriedPollen >= 2 && onDropPollen) {
        onDropPollen(opponent.pos, opponent.carriedPollen * 0.8, opponent.carriedValue * 0.8, 3);
      }
      opponent.respawnTimer = GAMEPLAY_CONSTANTS.beeRespawnSec;
      opponent.carriedPollen = 0;
      opponent.carriedValue = 0;
      opponent.vel.x = pushDir.x * 8.5;
      opponent.vel.y = 3.2;
      opponent.vel.z = pushDir.z * 8.5;
      shooter.kills += 1;

      emit({
        type: 'bee_killed',
        killerSide: shooter.side,
        victimSide: opponent.side,
        killerHpLoss: hpCost,
        droppedPollen,
        pos: { ...opponent.pos },
      });
      return;
    }

    // Non-lethal sting drops a collectible nectar orb + knockback!
    const dropPollen = Math.min(opponent.carriedPollen, GAMEPLAY_CONSTANTS.beeStingDropPollen);
    if (dropPollen >= 2 && onDropPollen) {
      const dropVal =
        opponent.carriedPollen > 0 ? opponent.carriedValue * (dropPollen / opponent.carriedPollen) : 0;
      opponent.carriedPollen = Math.max(0, opponent.carriedPollen - dropPollen);
      opponent.carriedValue = Math.max(0, opponent.carriedValue - dropVal);
      onDropPollen(opponent.pos, dropPollen, dropVal, 1);
    }

    opponent.stunTimer = Math.max(opponent.stunTimer, GAMEPLAY_CONSTANTS.beeHitStunSec);
    opponent.vel.x = pushDir.x * 6.5;
    opponent.vel.y = 2.2;
    opponent.vel.z = pushDir.z * 6.5;

    emit({
      type: 'bee_stung',
      attackerSide: shooter.side,
      victimSide: opponent.side,
      damage,
      victimHp: Math.round(opponent.hp),
      attackerHpLoss: hpCost,
      pos: { ...opponent.pos },
    });
  }

  private steerToward(
    stinger: StingerState,
    target: { x: number; y: number; z: number },
    dt: number,
    strength: number,
  ): void {
    const toTarget = normalize({
      x: target.x - stinger.pos.x,
      y: target.y - stinger.pos.y,
      z: target.z - stinger.pos.z,
    });
    const steer = Math.min(1, dt * strength);
    const speed = GAMEPLAY_CONSTANTS.stingSpeed;
    stinger.vel.x += (toTarget.x * speed - stinger.vel.x) * steer;
    stinger.vel.y += (toTarget.y * speed - stinger.vel.y) * steer;
    stinger.vel.z += (toTarget.z * speed - stinger.vel.z) * steer;
  }

  private findHomingRaider(
    stinger: StingerState,
    raiders: RaiderState[],
  ): RaiderState | null {
    let best: RaiderState | null = null;
    let bestDist: number = GAMEPLAY_CONSTANTS.raiderHomingRadius;
    for (const r of raiders) {
      if (r.phase === 'stung' || r.phase === 'escaped') continue;
      const d = dist(stinger.pos, r.handPos);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }
}
