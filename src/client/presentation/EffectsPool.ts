import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { StingerState, Vec3 } from '../../shared/domain/types.js';
import { cloneNamedAsset } from './fxKitHelpers.js';

interface BurstSlot {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  maxAge: number;
  active: boolean;
}

/** Soft radial glow sprite texture so pollen motes and sparks look dreamy, never square. */
function createSoftGlowDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 246, 185, 0.92)');
  grad.addColorStop(0.62, 'rgba(255, 224, 110, 0.32)');
  grad.addColorStop(1.0, 'rgba(255, 210, 80, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class EffectsPool implements IDisposable {
  readonly group = new THREE.Group();
  private readonly stingerObjects: THREE.Object3D[] = [];
  private readonly bursts: BurstSlot[] = [];
  private readonly pollenMotes: THREE.Points;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly _dir = new THREE.Vector3();
  private readonly _upY = new THREE.Vector3(0, 1, 0);

  constructor() {
    const softDotTex = createSoftGlowDotTexture();
    this.disposables.push(softDotTex);

    // 1. Pre-allocated stinger dart pool (upgraded to sculpted FX_StingerBarb via setFxPack)
    this.populateStingers(null);

    // 2. Ambient floating golden pollen motes (soft radial glow orbs)
    const moteCount = 190;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 52;
      motePos[i * 3 + 1] = 0.8 + Math.random() * 14;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xfff2a6,
      map: softDotTex,
      size: 0.42,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.pollenMotes = new THREE.Points(moteGeo, moteMat);
    this.group.add(this.pollenMotes);
    this.disposables.push(moteGeo, moteMat);

    // 3. Pre-allocated spark burst pool (8 slots)
    for (let i = 0; i < 8; i++) {
      const count = 32;
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(count * 3);
      const velocities = new Float32Array(count * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xffb703,
        map: softDotTex,
        size: 0.52,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(geo, mat);
      pts.visible = false;
      this.group.add(pts);
      this.bursts.push({ points: pts, velocities, age: 0, maxAge: 0.65, active: false });
      this.disposables.push(geo, mat);
    }
  }

  setFxPack(fxPack: THREE.Group | null): void {
    this.populateStingers(fxPack);
  }

  private populateStingers(fxPack: THREE.Group | null): void {
    for (const o of this.stingerObjects) this.group.remove(o);
    this.stingerObjects.length = 0;

    let fallbackGeo: THREE.ConeGeometry | null = null;
    let fallbackMat: THREE.MeshStandardMaterial | null = null;

    for (let i = 0; i < 16; i++) {
      const sculpted = cloneNamedAsset(fxPack, 'FX_StingerBarb', {
        castShadow: true,
        receiveShadow: false,
      });
      let obj: THREE.Object3D;
      if (sculpted) {
        sculpted.scale.setScalar(1.25);
        obj = sculpted;
      } else {
        if (!fallbackGeo || !fallbackMat) {
          fallbackGeo = new THREE.ConeGeometry(0.095, 1.0, 12);
          fallbackMat = new THREE.MeshStandardMaterial({
            color: 0x1c0802,
            emissive: 0xff7b12,
            emissiveIntensity: 1.2,
          });
          this.disposables.push(fallbackGeo, fallbackMat);
        }
        obj = new THREE.Mesh(fallbackGeo, fallbackMat);
      }
      obj.visible = false;
      this.group.add(obj);
      this.stingerObjects.push(obj);
    }
  }

  spawnBurst(pos: Vec3, colorHex: number): void {
    const slot = this.bursts.find((b) => !b.active) ?? this.bursts[0];
    slot.active = true;
    slot.age = 0;
    slot.points.visible = true;
    const mat = slot.points.material as THREE.PointsMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 1;

    const pAttr = slot.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pAttr.count; i++) {
      pAttr.setXYZ(i, pos.x, pos.y, pos.z);
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI * 0.9;
      const spd = 2.5 + Math.random() * 5.5;
      slot.velocities[i * 3] = Math.cos(theta) * Math.cos(phi) * spd;
      slot.velocities[i * 3 + 1] = Math.sin(phi) * spd;
      slot.velocities[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * spd;
    }
    pAttr.needsUpdate = true;
  }

  sync(stingers: StingerState[], dt: number, time: number): void {
    for (let i = 0; i < this.stingerObjects.length; i++) {
      const m = this.stingerObjects[i];
      if (i < stingers.length) {
        const s = stingers[i];
        m.visible = true;
        m.position.set(s.pos.x, s.pos.y, s.pos.z);
        this._dir.set(s.vel.x, s.vel.y, s.vel.z).normalize();
        // FX_StingerBarb tip points along local +Y in glTF Y-Up
        m.quaternion.setFromUnitVectors(this._upY, this._dir);
      } else {
        m.visible = false;
      }
    }

    this.pollenMotes.position.y = Math.sin(time * 0.6) * 0.35;
    this.pollenMotes.rotation.y = time * 0.012;

    for (const b of this.bursts) {
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.maxAge) {
        b.active = false;
        b.points.visible = false;
        continue;
      }
      const fade = 1 - b.age / b.maxAge;
      (b.points.material as THREE.PointsMaterial).opacity = fade * fade;
      const pAttr = b.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pAttr.count; i++) {
        const vx = b.velocities[i * 3];
        const vy = b.velocities[i * 3 + 1] - 4.2 * b.age;
        const vz = b.velocities[i * 3 + 2];
        pAttr.setXYZ(
          i,
          pAttr.getX(i) + vx * dt,
          pAttr.getY(i) + vy * dt,
          pAttr.getZ(i) + vz * dt,
        );
      }
      pAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
