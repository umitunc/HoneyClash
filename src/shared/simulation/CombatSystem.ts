import { GAMEPLAY_CONSTANTS } from '../config/gameConfig.js';
import { aimDir, dist, forwardFromYaw, normalize } from '../domain/math.js';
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

    // Launch directly from the bee's abdomen tail tip ("poposundan")!
    const fwd = forwardFromYaw(player.yaw);
    const tailPos = {
      x: player.pos.x - fwd.x * 1.38,
      y: player.pos.y - 0.24,
      z: player.pos.z - fwd.z * 1.38,
    };

    // Default dramatic auto-aim toward an active raider attacking our hive
    const threat = raiders.find(
      (r) => r.targetSide === player.side && r.phase !== 'stung' && r.phase !== 'escaped',
    );
    let dir: { x: number; y: number; z: number };
    if (threat) {
      const dx = threat.handPos.x - tailPos.x;
      const dy = threat.handPos.y - tailPos.y;
      const dz = threat.handPos.z - tailPos.z;
      dir = normalize({ x: dx, y: dy, z: dz });
      player.yaw = Math.atan2(-dx, -dz);
    } else {
      const hasMove = Math.abs(input.moveForward) > 0.01 || Math.abs(input.moveRight) > 0.01;
      dir = hasMove
        ? aimDir(player.yaw, player.pitch)
        : aimDir(input.cameraYaw, input.aimPitch);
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
  ): void {
    for (let i = stingers.length - 1; i >= 0; i--) {
      const s = stingers[i];
      s.ttl -= dt;
      if (s.ttl <= 0) {
        stingers.splice(i, 1);
        continue;
      }

      // Gentle magnetic homing assist toward nearby active raider hands
      const targetRaider = this.findHomingRaider(s, raiders);
      if (targetRaider) {
        const toHand = normalize({
          x: targetRaider.handPos.x - s.pos.x,
          y: targetRaider.handPos.y - s.pos.y,
          z: targetRaider.handPos.z - s.pos.z,
        });
        const steer = Math.min(1, dt * 11);
        const speed = GAMEPLAY_CONSTANTS.stingSpeed;
        s.vel.x += (toHand.x * speed - s.vel.x) * steer;
        s.vel.y += (toHand.y * speed - s.vel.y) * steer;
        s.vel.z += (toHand.z * speed - s.vel.z) * steer;
      } else {
        s.vel.y -= GAMEPLAY_CONSTANTS.stingGravity * dt;
      }

      s.pos.x += s.vel.x * dt;
      s.pos.y += s.vel.y * dt;
      s.pos.z += s.vel.z * dt;

      // 1) Check hit against raider hands
      let consumed = false;
      for (const raider of raiders) {
        if (raider.phase === 'stung' || raider.phase === 'escaped') continue;
        if (dist(s.pos, raider.handPos) <= GAMEPLAY_CONSTANTS.raiderHandHitRadius) {
          if (raiderSystem.markStung(raider)) {
            const owner = s.ownerSide === 'left' ? players[0] : players[1];
            const ownerHive = s.ownerSide === 'left' ? hives[0] : hives[1];
            owner.handsStung += 1;
            ownerHive.honeyStored += GAMEPLAY_CONSTANTS.raiderDefenseBonus;
            emit({
              type: 'raider_stung',
              side: owner.side,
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

      // 2) Check hit against opponent bee -> kills opponent + costs shooter HP!
      const shooter = s.ownerSide === 'left' ? players[0] : players[1];
      const opponent = s.ownerSide === 'left' ? players[1] : players[0];
      if (
        opponent.respawnTimer <= 0 &&
        dist(s.pos, opponent.pos) <= GAMEPLAY_CONSTANTS.beeHitRadius
      ) {
        const droppedPollen = Math.round(opponent.carriedPollen);
        opponent.hp = 0;
        opponent.respawnTimer = GAMEPLAY_CONSTANTS.beeRespawnSec;
        opponent.carriedPollen = 0;
        opponent.carriedValue = 0;
        opponent.isLanding = false;
        opponent.isLanded = false;
        opponent.isReturningHome = false;

        const pushDir = normalize(s.vel);
        opponent.vel.x = pushDir.x * 8.5;
        opponent.vel.y = 3.2;
        opponent.vel.z = pushDir.z * 8.5;

        // Shooter loses HP on stinging an opponent (honeybee trade-off!)
        const hpCost = GAMEPLAY_CONSTANTS.stingOpponentSelfHpCost;
        shooter.kills += 1;
        shooter.hp = Math.max(0, shooter.hp - hpCost);
        if (shooter.hp <= 0 && shooter.respawnTimer <= 0) {
          shooter.respawnTimer = GAMEPLAY_CONSTANTS.beeRespawnSec;
          shooter.carriedPollen = 0;
          shooter.carriedValue = 0;
        }

        emit({
          type: 'bee_killed',
          killerSide: shooter.side,
          victimSide: opponent.side,
          killerHpLoss: hpCost,
          droppedPollen,
          pos: { ...opponent.pos },
        });
        stingers.splice(i, 1);
      }
    }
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
