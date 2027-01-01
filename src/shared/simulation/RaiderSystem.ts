import { GAMEPLAY_CONSTANTS, HIVE_POSITIONS, TREE_POSITIONS } from '../config/gameConfig.js';
import { lerp } from '../domain/math.js';
import type { GameEvent, HiveState, RaiderState, TeamSide } from '../domain/types.js';

export class RaiderSystem {
  private nextSpawnTimer: number = GAMEPLAY_CONSTANTS.raiderFirstDelaySec;
  private nextSide: TeamSide = 'left';
  private nextId = 1;
  private readonly stungStartY = new Map<string, number>();

  reset(): void {
    this.nextSpawnTimer = GAMEPLAY_CONSTANTS.raiderFirstDelaySec;
    this.nextSide = 'left';
    this.nextId = 1;
    this.stungStartY.clear();
  }

  forceSpawn(raiders: RaiderState[], targetSide: TeamSide): RaiderState {
    const r = this.createRaider(targetSide);
    raiders.push(r);
    return r;
  }

  update(
    raiders: RaiderState[],
    hives: [HiveState, HiveState],
    raiderIntervalSec: number,
    dt: number,
    emit: (event: GameEvent) => void,
  ): void {
    this.nextSpawnTimer -= dt;
    if (this.nextSpawnTimer <= 0) {
      const targetSide = this.nextSide;
      const alreadyOnSide = raiders.some(
        (r) => r.targetSide === targetSide && r.phase !== 'stung' && r.phase !== 'escaped',
      );
      if (!alreadyOnSide) {
        const raider = this.createRaider(targetSide);
        raiders.push(raider);
        emit({ type: 'raider_spawn', targetSide, raiderId: raider.id });
      }
      this.nextSide = targetSide === 'left' ? 'right' : 'left';
      this.nextSpawnTimer = raiderIntervalSec;
    }

    hives[0].underAttack = false;
    hives[1].underAttack = false;

    for (let i = raiders.length - 1; i >= 0; i--) {
      const r = raiders[i];
      const hive = r.targetSide === 'left' ? hives[0] : hives[1];
      const treePos = TREE_POSITIONS[r.targetSide];
      const hivePos = HIVE_POSITIONS[r.targetSide];
      const dirToHive = r.targetSide === 'left' ? 1 : -1;

      r.phaseTimer += dt;

      switch (r.phase) {
        case 'approaching': {
          const approachSec = 4.5;
          const t = Math.min(1, r.phaseTimer / approachSec);
          const targetX = treePos.x + dirToHive * 1.15;
          const targetZ = 0.2;
          r.pos.x = lerp(0, targetX, t);
          r.pos.y = 0;
          r.pos.z = lerp(10, targetZ, t);
          r.handPos.x = r.pos.x + dirToHive * 0.65;
          r.handPos.y = r.pos.y + 0.9;
          r.handPos.z = r.pos.z;
          if (t >= 1) {
            r.phase = 'climbing';
            r.phaseTimer = 0;
          }
          break;
        }
        case 'climbing': {
          hive.underAttack = true;
          r.climbProgress = Math.min(1, r.phaseTimer / GAMEPLAY_CONSTANTS.raiderClimbSec);
          r.pos.x = treePos.x + dirToHive * 1.15;
          r.pos.y = lerp(0.0, hivePos.y - 1.0, r.climbProgress);
          r.pos.z = 0.2;
          r.handPos.x = r.pos.x + dirToHive * 0.65;
          r.handPos.y = r.pos.y + 0.9;
          r.handPos.z = r.pos.z;
          if (r.climbProgress >= 1) {
            r.phase = 'reaching';
            r.phaseTimer = 0;
          }
          break;
        }
        case 'reaching': {
          hive.underAttack = true;
          const t = Math.min(1, r.phaseTimer / GAMEPLAY_CONSTANTS.raiderReachSec);
          r.handPos.x = lerp(r.pos.x + dirToHive * 0.65, hivePos.x - dirToHive * 0.55, t);
          r.handPos.y = lerp(r.pos.y + 0.9, hivePos.y, t);
          r.handPos.z = lerp(r.pos.z, hivePos.z, t);
          if (t >= 1) {
            r.phase = 'stealing';
            r.phaseTimer = 0;
          }
          break;
        }
        case 'stealing': {
          hive.underAttack = true;
          const sway = Math.sin(r.phaseTimer * 9) * 0.14;
          r.handPos.x = hivePos.x - dirToHive * 0.55;
          r.handPos.y = hivePos.y + sway;
          r.handPos.z = hivePos.z;

          const drained = Math.min(hive.honeyStored, GAMEPLAY_CONSTANTS.raiderStealRate * dt);
          if (drained > 0) {
            hive.honeyStored = Math.max(0, hive.honeyStored - drained);
            r.stolenHoney += drained;
          }

          if (r.phaseTimer >= GAMEPLAY_CONSTANTS.raiderStealSec) {
            r.phase = 'escaped';
            r.phaseTimer = 0;
          }
          break;
        }
        case 'stung': {
          const t = Math.min(1, r.phaseTimer / GAMEPLAY_CONSTANTS.raiderStungSec);
          const startY = this.stungStartY.get(r.id) ?? r.pos.y;
          r.pos.y = lerp(startY, Math.min(startY, 0.2), t * t);
          r.handPos.x = r.pos.x + dirToHive * 0.5;
          r.handPos.y = r.pos.y + 1.1;
          if (t >= 1) {
            this.stungStartY.delete(r.id);
            raiders.splice(i, 1);
          }
          break;
        }
        case 'escaped': {
          const t = Math.min(1, r.phaseTimer / GAMEPLAY_CONSTANTS.raiderEscapeSec);
          r.pos.y = lerp(hivePos.y - 1.0, 0.2, t);
          r.handPos.x = r.pos.x + dirToHive * 0.5;
          r.handPos.y = r.pos.y + 0.8;
          if (t >= 1) raiders.splice(i, 1);
          break;
        }
      }
    }
  }

  markStung(raider: RaiderState): boolean {
    if (raider.phase === 'stung' || raider.phase === 'escaped') return false;
    this.stungStartY.set(raider.id, raider.pos.y);
    raider.phase = 'stung';
    raider.phaseTimer = 0;
    return true;
  }

  private createRaider(targetSide: TeamSide): RaiderState {
    const dir = targetSide === 'left' ? 1 : -1;
    return {
      id: `rd-${this.nextId++}`,
      targetSide,
      phase: 'approaching',
      pos: { x: 0, y: 0, z: 10 },
      handPos: { x: dir * 0.65, y: 0.9, z: 10 },
      climbProgress: 0,
      stolenHoney: 0,
      phaseTimer: 0,
    };
  }
}
