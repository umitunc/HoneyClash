import { FLOWER_CATALOG } from '../config/flowerCatalog.js';
import { GAMEPLAY_CONSTANTS } from '../config/gameConfig.js';
import { dist } from '../domain/math.js';
import type {
  FlowerKind,
  FlowerState,
  GameEvent,
  PlayerState,
  Vec3,
} from '../domain/types.js';
import { incrementCombo } from './ArenaBonusSystem.js';

interface FlowerSlot {
  x: number;
  z: number;
  kind: FlowerKind;
}

const CENTER_AND_HALF_SLOTS: FlowerSlot[] = [
  // Center contested golden sunflowers & rainbow lotuses (x = 0)
  { x: 0, z: 0, kind: 'sunflower' },
  { x: 0, z: -7.2, kind: 'sunflower' },
  { x: 0, z: 7.2, kind: 'sunflower' },
  { x: 0, z: -11.4, kind: 'rainbow' },
  { x: 0, z: 11.4, kind: 'rainbow' },

  // Left half (automatically mirrored to right half for fair 1v1!)
  { x: -3.6, z: 0, kind: 'carnivore' },
  { x: -9.2, z: -9.2, kind: 'magnet' },
  { x: -11.4, z: 7.6, kind: 'shield' },

  { x: -5.4, z: -3.4, kind: 'poppy' },
  { x: -5.4, z: 3.4, kind: 'poppy' },
  { x: -7.8, z: -11.0, kind: 'poppy' },

  { x: -8.6, z: 0.4, kind: 'lavender' },
  { x: -6.4, z: -6.2, kind: 'lavender' },
  { x: -9.8, z: 5.8, kind: 'lavender' },
  { x: -12.8, z: -4.6, kind: 'lavender' },

  { x: -13.5, z: 2.2, kind: 'daisy' },
  { x: -15.2, z: -7.8, kind: 'daisy' },
  { x: -15.4, z: 8.8, kind: 'daisy' },
  { x: -17.4, z: -3.6, kind: 'daisy' },
];

export interface FlowerUpdateHooks {
  isFrenzy: boolean;
  emit: (e: GameEvent) => void;
  onCarnivoreDrop: (pos: Vec3, pollen: number, value: number) => void;
}

export class FlowerSystem {
  createInitialFlowers(): FlowerState[] {
    const flowers: FlowerState[] = [];
    let idx = 1;

    for (const slot of CENTER_AND_HALF_SLOTS) {
      const spec = FLOWER_CATALOG[slot.kind];
      const stemHeight =
        slot.kind === 'sunflower'
          ? 2.85
          : slot.kind === 'rainbow'
            ? 2.45
            : slot.kind === 'carnivore'
              ? 2.2
              : slot.kind === 'magnet' || slot.kind === 'shield'
                ? 2.15
                : slot.kind === 'lavender'
                  ? 1.95
                  : slot.kind === 'poppy'
                    ? 1.75
                    : 1.45;

      const make = (x: number): FlowerState => ({
        id: `fl-${idx++}`,
        kind: slot.kind,
        pos: { x, y: stemHeight, z: slot.z },
        scale: spec.scale,
        pollen: spec.maxPollen,
        maxPollen: spec.maxPollen,
        pointsPerPollen: spec.pointsPerPollen,
        harvestRate: spec.harvestRate,
        respawnTimer: 0,
        ...(slot.kind === 'carnivore' ? { trapPhase: 'open' as const, trapTimer: 0 } : {}),
      });

      flowers.push(make(slot.x));
      if (slot.x !== 0) {
        flowers.push(make(-slot.x));
      }
    }

    return flowers;
  }

  update(
    flowers: FlowerState[],
    players: [PlayerState, PlayerState],
    dt: number,
    hooks?: FlowerUpdateHooks,
  ): void {
    const isFrenzy = hooks?.isFrenzy ?? false;
    const emit = hooks?.emit;

    for (const flower of flowers) {
      if (flower.kind === 'carnivore') {
        this.updateCarnivoreTrap(flower, players, dt, hooks);
      }

      if (flower.pollen <= 0) {
        flower.respawnTimer -= dt;
        if (flower.respawnTimer <= 0) {
          flower.pollen = flower.maxPollen;
          flower.respawnTimer = 0;
        }
        continue;
      }

      if (flower.kind === 'carnivore' && flower.trapPhase === 'snap') continue;

      for (const player of players) {
        if (player.stunTimer > 0 || player.isReturningHome || player.respawnTimer > 0) continue;
        if (player.carriedPollen >= player.maxCarry) continue;
        const magMul = player.magnetBuffTimer > 0 ? GAMEPLAY_CONSTANTS.magnetHarvestMul : 1.0;
        const d = dist(player.pos, flower.pos);
        if (d > GAMEPLAY_CONSTANTS.harvestRadius * (0.85 + flower.scale * 0.25) * magMul) {
          continue;
        }

        const speedMul =
          (player.speedBuffTimer > 0 ? 1.25 : 1.0) *
          (isFrenzy ? GAMEPLAY_CONSTANTS.frenzyHarvestMul : 1.0);
        const spaceLeft = player.maxCarry - player.carriedPollen;
        const taken = Math.min(flower.pollen, flower.harvestRate * speedMul * dt, spaceLeft);
        if (taken <= 0) continue;

        flower.pollen -= taken;
        player.carriedPollen += taken;
        player.carriedValue += taken * flower.pointsPerPollen;
        player.homeBoostCharge = Math.min(
          GAMEPLAY_CONSTANTS.homeBoostMax,
          player.homeBoostCharge + taken * GAMEPLAY_CONSTANTS.homeBoostChargePerPollen,
        );

        if (flower.pollen <= 0.05) {
          flower.pollen = 0;
          flower.respawnTimer = FLOWER_CATALOG[flower.kind].respawnSec;
          player.flowersHarvested += 1;
          incrementCombo(player);
          this.grantFlowerBuff(flower, player, emit);
          break;
        }
      }
    }
  }

  private grantFlowerBuff(
    flower: FlowerState,
    player: PlayerState,
    emit?: (e: GameEvent) => void,
  ): void {
    if (flower.kind === 'rainbow') {
      player.speedBuffTimer = GAMEPLAY_CONSTANTS.speedBuffDurationSec;
      emit?.({
        type: 'buff_activated',
        side: player.side,
        buff: 'speed',
        durationSec: GAMEPLAY_CONSTANTS.speedBuffDurationSec,
        pos: { ...flower.pos },
      });
    } else if (flower.kind === 'magnet') {
      player.magnetBuffTimer = GAMEPLAY_CONSTANTS.magnetBuffDurationSec;
      emit?.({
        type: 'buff_activated',
        side: player.side,
        buff: 'magnet',
        durationSec: GAMEPLAY_CONSTANTS.magnetBuffDurationSec,
        pos: { ...flower.pos },
      });
    } else if (flower.kind === 'shield') {
      player.shieldTimer = GAMEPLAY_CONSTANTS.shieldDurationSec;
      player.hp = Math.min(player.maxHp, player.hp + GAMEPLAY_CONSTANTS.shieldHealHp);
      emit?.({
        type: 'buff_activated',
        side: player.side,
        buff: 'shield',
        durationSec: GAMEPLAY_CONSTANTS.shieldDurationSec,
        pos: { ...flower.pos },
      });
    }
  }

  private updateCarnivoreTrap(
    flower: FlowerState,
    players: [PlayerState, PlayerState],
    dt: number,
    hooks?: FlowerUpdateHooks,
  ): void {
    flower.trapPhase = flower.trapPhase ?? 'open';
    flower.trapTimer = (flower.trapTimer ?? 0) + dt;

    if (flower.trapPhase === 'open' && flower.trapTimer >= GAMEPLAY_CONSTANTS.carnivoreOpenSec) {
      flower.trapPhase = 'warning';
      flower.trapTimer = 0;
    } else if (
      flower.trapPhase === 'warning' &&
      flower.trapTimer >= GAMEPLAY_CONSTANTS.carnivoreWarningSec
    ) {
      flower.trapPhase = 'snap';
      flower.trapTimer = 0;
      const snapRadius = GAMEPLAY_CONSTANTS.harvestRadius * (0.95 + flower.scale * 0.25);
      for (const p of players) {
        if (p.respawnTimer > 0) continue;
        if (dist(p.pos, flower.pos) > snapRadius) continue;
        if (p.shieldTimer > 0) {
          p.shieldTimer = 0;
          hooks?.emit({
            type: 'carnivore_snapped',
            side: p.side,
            blocked: true,
            droppedPollen: 0,
            pos: { ...flower.pos },
          });
          continue;
        }
        p.slowDebuffTimer = GAMEPLAY_CONSTANTS.carnivoreSlowSec;
        p.isLanding = false;
        p.isLanded = false;
        p.targetFlowerId = null;
        const dropPollen = Math.min(p.carriedPollen, GAMEPLAY_CONSTANTS.carnivoreDropPollen);
        const dropVal =
          p.carriedPollen > 0 ? p.carriedValue * (dropPollen / p.carriedPollen) : 0;
        if (dropPollen >= 1) {
          p.carriedPollen = Math.max(0, p.carriedPollen - dropPollen);
          p.carriedValue = Math.max(0, p.carriedValue - dropVal);
          hooks?.onCarnivoreDrop(flower.pos, dropPollen, dropVal);
        }
        hooks?.emit({
          type: 'carnivore_snapped',
          side: p.side,
          blocked: false,
          droppedPollen: Math.round(dropPollen),
          pos: { ...flower.pos },
        });
      }
    } else if (
      flower.trapPhase === 'snap' &&
      flower.trapTimer >= GAMEPLAY_CONSTANTS.carnivoreSnapSec
    ) {
      flower.trapPhase = 'open';
      flower.trapTimer = 0;
    }
  }
}
