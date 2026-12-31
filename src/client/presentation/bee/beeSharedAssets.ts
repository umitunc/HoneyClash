import * as THREE from 'three';
import type { TeamSide } from '../../../shared/domain/types.js';
import { getHexBumpTexture } from '../proceduralTextures.js';
import {
  buildAbdomenGeo,
  buildEyeGeo,
  buildHeadGeo,
  buildLimbGeo,
  buildThoraxGeo,
  colorizeGeo,
} from './beeGeometry.js';

export const BEE_GOLD = [
  new THREE.Color(0x9a6b36),
  new THREE.Color(0xb68a4d),
  new THREE.Color(0x785024),
  new THREE.Color(0xc9a566),
];
export const BEE_PALE = [
  new THREE.Color(0xcfb57e),
  new THREE.Color(0xba995b),
  new THREE.Color(0xdec996),
];
export const BEE_DARK = [new THREE.Color(0x1a100a), new THREE.Color(0x2c1a0c)];

export const pickColor = <T>(arr: T[], r: () => number): T => arr[Math.floor(r() * arr.length)];
export const smoothStep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface SharedBeeAssets {
  thoraxGeo: THREE.BufferGeometry;
  abdGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  eyeGeoL: THREE.BufferGeometry;
  eyeGeoR: THREE.BufferGeometry;
  waistGeo: THREE.BufferGeometry;
  stingerGeo: THREE.BufferGeometry;
  ocelliGeo: THREE.BufferGeometry;
  chitinMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  pollenMat: THREE.MeshStandardMaterial;
  stingerMat: THREE.MeshStandardMaterial;
}

let SHARED: SharedBeeAssets | null = null;

export function getSharedBeeAssets(): SharedBeeAssets {
  if (SHARED) return SHARED;
  const waistGeo = colorizeGeo(new THREE.SphereGeometry(0.17, 14, 10), (_v, c) => c.setHex(0x170d07));
  const ocelliGeo = colorizeGeo(new THREE.SphereGeometry(0.032, 8, 6), (_v, c) => c.setHex(0x2a1408));
  const stingerGeo = colorizeGeo(
    buildLimbGeo(
      [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.24, -0.06, 0), new THREE.Vector3(0.48, -0.16, 0)],
      (t) => 0.04 * (1 - t * t) + 0.003,
      10,
      7,
    ),
    (v, c) => c.setHex(0x180a04).lerp(new THREE.Color(0xff8c1a), smoothStep(0.24, 0.46, v.x)),
  );
  SHARED = {
    thoraxGeo: buildThoraxGeo(),
    abdGeo: buildAbdomenGeo(),
    headGeo: buildHeadGeo(),
    eyeGeoL: buildEyeGeo(1),
    eyeGeoR: buildEyeGeo(-1),
    waistGeo,
    stingerGeo,
    ocelliGeo,
    chitinMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.08 }),
    eyeMat: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.12,
      bumpMap: getHexBumpTexture(),
      bumpScale: 0.03,
    }),
    pollenMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
    stingerMat: new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0xff6b1a,
      emissiveIntensity: 0.55,
      roughness: 0.18,
    }),
  };
  return SHARED;
}

export function createBeeNameSprite(text: string, side: TeamSide): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(12, 20, 10, 0.72)';
  ctx.strokeStyle = side === 'left' ? '#f5b82e' : '#38c6f4';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 10, 232, 44, 22);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff8e2';
  ctx.font = 'bold 24px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 14), 128, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.1, 0.52, 1);
  sprite.position.set(0, 1.42, 0);
  return sprite;
}
