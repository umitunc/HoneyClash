import type { FlowerKind } from '../domain/types.js';

export interface FlowerSpec {
  readonly kind: FlowerKind;
  readonly labelTr: string;
  readonly petalHex: number;
  readonly centerHex: number;
  readonly maxPollen: number;
  readonly pointsPerPollen: number;
  readonly harvestRate: number;
  readonly respawnSec: number;
  readonly scale: number;
  readonly totalCount: number;
}

export const FLOWER_CATALOG: Readonly<Record<FlowerKind, FlowerSpec>> = {
  daisy: {
    kind: 'daisy',
    labelTr: 'Papatya',
    petalHex: 0xf8f4e3,
    centerHex: 0xe8a81a,
    maxPollen: 30,
    pointsPerPollen: 1.0,
    harvestRate: 22,
    respawnSec: 10,
    scale: 1.05,
    totalCount: 12,
  },
  lavender: {
    kind: 'lavender',
    labelTr: 'Lavanta',
    petalHex: 0xb794f4,
    centerHex: 0x6b46c1,
    maxPollen: 50,
    pointsPerPollen: 1.5,
    harvestRate: 24,
    respawnSec: 14,
    scale: 1.2,
    totalCount: 8,
  },
  poppy: {
    kind: 'poppy',
    labelTr: 'Gelincik',
    petalHex: 0xf43f5e,
    centerHex: 0xfbbf24,
    maxPollen: 65,
    pointsPerPollen: 2.0,
    harvestRate: 26,
    respawnSec: 16,
    scale: 1.22,
    totalCount: 6,
  },
  sunflower: {
    kind: 'sunflower',
    labelTr: 'Altın Ayçiçeği',
    petalHex: 0xffd60a,
    centerHex: 0x92400e,
    maxPollen: 100,
    pointsPerPollen: 3.0,
    harvestRate: 30,
    respawnSec: 20,
    scale: 1.65,
    totalCount: 3,
  },
};
