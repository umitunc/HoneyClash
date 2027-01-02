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
  rainbow: {
    kind: 'rainbow',
    labelTr: 'Gökkuşağı Lotusu',
    petalHex: 0xff8ce6,
    centerHex: 0xffe033,
    maxPollen: 45,
    pointsPerPollen: 3.5,
    harvestRate: 34,
    respawnSec: 24,
    scale: 1.42,
    totalCount: 2,
  },
  magnet: {
    kind: 'magnet',
    labelTr: 'Mıknatıs Çanı',
    petalHex: 0x22d3ee,
    centerHex: 0x88f5ff,
    maxPollen: 40,
    pointsPerPollen: 2.2,
    harvestRate: 30,
    respawnSec: 20,
    scale: 1.28,
    totalCount: 2,
  },
  shield: {
    kind: 'shield',
    labelTr: 'Arı Sütü Gülü',
    petalHex: 0xff7ab8,
    centerHex: 0xffd13b,
    maxPollen: 38,
    pointsPerPollen: 2.0,
    harvestRate: 28,
    respawnSec: 22,
    scale: 1.28,
    totalCount: 2,
  },
  carnivore: {
    kind: 'carnivore',
    labelTr: 'Kapankapan Çiçeği',
    petalHex: 0x8b3dff,
    centerHex: 0xffb703,
    maxPollen: 85,
    pointsPerPollen: 3.4,
    harvestRate: 36,
    respawnSec: 18,
    scale: 1.48,
    totalCount: 2,
  },
};
