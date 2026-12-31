import { FLOWER_CATALOG } from '../config/flowerCatalog.js';
import { GAMEPLAY_CONSTANTS } from '../config/gameConfig.js';
import { dist } from '../domain/math.js';
import type { FlowerKind, FlowerState, PlayerState } from '../domain/types.js';

interface FlowerSlot {
  x: number;
  z: number;
  kind: FlowerKind;
}

const CENTER_AND_HALF_SLOTS: FlowerSlot[] = [
  // Center contested golden sunflowers (x = 0)
  { x: 0, z: 0, kind: 'sunflower' },
  { x: 0, z: -7.5, kind: 'sunflower' },
  { x: 0, z: 7.5, kind: 'sunflower' },

  // Left half (automatically mirrored to right half for fair 1v1!)
  { x: -4.8, z: -3.2, kind: 'poppy' },
  { x: -4.8, z: 3.2, kind: 'poppy' },
  { x: -7.8, z: -9.5, kind: 'poppy' },

  { x: -8.6, z: 0, kind: 'lavender' },
  { x: -6.4, z: -6.2, kind: 'lavender' },
  { x: -9.8, z: 6.4, kind: 'lavender' },
  { x: -12.8, z: -4.6, kind: 'lavender' },

  { x: -13.5, z: 2.2, kind: 'daisy' },
  { x: -15.2, z: -7.8, kind: 'daisy' },
  { x: -14.6, z: 8.4, kind: 'daisy' },
  { x: -11.2, z: -10.8, kind: 'daisy' },
  { x: -6.2, z: 10.6, kind: 'daisy' },
  { x: -17.4, z: -3.6, kind: 'daisy' },
];

export class FlowerSystem {
  createInitialFlowers(): FlowerState[] {
    const flowers: FlowerState[] = [];
    let idx = 1;

    for (const slot of CENTER_AND_HALF_SLOTS) {
      const spec = FLOWER_CATALOG[slot.kind];
      const stemHeight =
        slot.kind === 'sunflower'
          ? 2.85
          : slot.kind === 'lavender'
            ? 1.95
            : slot.kind === 'poppy'
              ? 1.75
              : 1.45;

      flowers.push({
        id: `fl-${idx++}`,
        kind: slot.kind,
        pos: { x: slot.x, y: stemHeight, z: slot.z },
        scale: spec.scale,
        pollen: spec.maxPollen,
        maxPollen: spec.maxPollen,
        pointsPerPollen: spec.pointsPerPollen,
        harvestRate: spec.harvestRate,
        respawnTimer: 0,
      });

      if (slot.x !== 0) {
        flowers.push({
          id: `fl-${idx++}`,
          kind: slot.kind,
          pos: { x: -slot.x, y: stemHeight, z: slot.z },
          scale: spec.scale,
          pollen: spec.maxPollen,
          maxPollen: spec.maxPollen,
          pointsPerPollen: spec.pointsPerPollen,
          harvestRate: spec.harvestRate,
          respawnTimer: 0,
        });
      }
    }

    return flowers;
  }

  update(flowers: FlowerState[], players: [PlayerState, PlayerState], dt: number): void {
    for (const flower of flowers) {
      if (flower.pollen <= 0) {
        flower.respawnTimer -= dt;
        if (flower.respawnTimer <= 0) {
          flower.pollen = flower.maxPollen;
          flower.respawnTimer = 0;
        }
        continue;
      }

      for (const player of players) {
        if (player.stunTimer > 0 || player.isReturningHome || player.respawnTimer > 0) continue;
        if (player.carriedPollen >= player.maxCarry) continue;
        const d = dist(player.pos, flower.pos);
        if (d > GAMEPLAY_CONSTANTS.harvestRadius * (0.85 + flower.scale * 0.25)) {
          continue;
        }

        const spaceLeft = player.maxCarry - player.carriedPollen;
        const taken = Math.min(flower.pollen, flower.harvestRate * dt, spaceLeft);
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
          break;
        }
      }
    }
  }
}
