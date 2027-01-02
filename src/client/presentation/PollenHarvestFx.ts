import * as THREE from 'three';
import { FLOWER_CATALOG } from '../../shared/config/flowerCatalog.js';
import { GAMEPLAY_CONSTANTS } from '../../shared/config/gameConfig.js';
import { dist } from '../../shared/domain/math.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { FlowerKind, FlowerState, PlayerState, Vec3 } from '../../shared/domain/types.js';
import { cloneNamedAsset, collectStandardMaterials } from './fxKitHelpers.js';

interface HoneyDropSlot {
  obj: THREE.Object3D;
  mats: THREE.MeshStandardMaterial[];
  active: boolean;
  age: number;
  duration: number;
  start: THREE.Vector3;
  ctrl: THREE.Vector3;
  targetPlayerIdx: number;
  baseScale: number;
  swirlPhase: number;
}

interface SparklePair {
  group: THREE.Group;
  a: THREE.Object3D;
  b: THREE.Object3D;
  active: boolean;
}

const FLOWER_ORB_COLOR: Record<FlowerKind, number> = {
  daisy: 0xffe066,
  lavender: 0xc4b5fd,
  poppy: 0xfb923c,
  sunflower: 0xffd60a,
  rainbow: 0xff8ce6,
  magnet: 0x22d3ee,
  shield: 0xff7ab8,
  carnivore: 0xa855f7,
};

const ORB_POOL_SIZE = 60;
const SPARKLE_POOL_SIZE = 8;

/**
 * Streams sculpted liquid honey droplets (`FX_HoneyDroplet`) aligned along
 * quadratic Bezier flight tangents from flowers into harvesting bees,
 * and orbits cute 3D `FX_FlowerSparkle` glints (zero flat RingGeometry!).
 */
export class PollenHarvestFx implements IDisposable {
  readonly group = new THREE.Group();
  readonly activeFlowerIds = new Set<string>();

  private readonly drops: HoneyDropSlot[] = [];
  private readonly sparkles: SparklePair[] = [];
  private readonly prevPollen = new Map<string, number>();
  private readonly spawnAccum = new Map<string, number>();
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly _target = new THREE.Vector3();
  private readonly _pos = new THREE.Vector3();
  private readonly _tangent = new THREE.Vector3();
  private readonly _upY = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.populatePools(null);
  }

  setFxPack(fxPack: THREE.Group | null): void {
    this.populatePools(fxPack);
  }

  private populatePools(fxPack: THREE.Group | null): void {
    for (const d of this.drops) this.group.remove(d.obj);
    for (const sp of this.sparkles) this.group.remove(sp.group);
    this.drops.length = 0;
    this.sparkles.length = 0;

    let fallbackGeo: THREE.SphereGeometry | null = null;

    for (let i = 0; i < ORB_POOL_SIZE; i++) {
      const sculpted = cloneNamedAsset(fxPack, 'FX_HoneyDroplet', {
        cloneMaterials: true,
        castShadow: false,
        receiveShadow: false,
        disposables: this.disposables,
      });
      let obj: THREE.Object3D;
      let mats: THREE.MeshStandardMaterial[] = [];
      if (sculpted) {
        obj = sculpted;
        mats = collectStandardMaterials(sculpted);
      } else {
        if (!fallbackGeo) {
          fallbackGeo = new THREE.SphereGeometry(0.11, 8, 6);
          this.disposables.push(fallbackGeo);
        }
        const m = new THREE.MeshStandardMaterial({ color: 0xffd60a, emissive: 0xffa600, emissiveIntensity: 0.7 });
        obj = new THREE.Mesh(fallbackGeo, m);
        mats = [m];
        this.disposables.push(m);
      }
      obj.visible = false;
      this.group.add(obj);
      this.drops.push({
        obj,
        mats,
        active: false,
        age: 0,
        duration: 0.45,
        start: new THREE.Vector3(),
        ctrl: new THREE.Vector3(),
        targetPlayerIdx: 0,
        baseScale: 0.75,
        swirlPhase: 0,
      });
    }

    for (let i = 0; i < SPARKLE_POOL_SIZE; i++) {
      const g = new THREE.Group();
      const a =
        cloneNamedAsset(fxPack, 'FX_FlowerSparkle', { castShadow: false, receiveShadow: false }) ??
        new THREE.Group();
      const b =
        cloneNamedAsset(fxPack, 'FX_FlowerSparkle', { castShadow: false, receiveShadow: false }) ??
        new THREE.Group();
      a.scale.setScalar(0.55);
      b.scale.setScalar(0.45);
      g.add(a, b);
      g.visible = false;
      this.group.add(g);
      this.sparkles.push({ group: g, a, b, active: false });
    }
  }

  sync(
    flowers: FlowerState[],
    players: [PlayerState, PlayerState],
    dt: number,
    time: number,
    onFlowerDepleted?: (pos: Vec3, colorHex: number) => void,
  ): void {
    this.activeFlowerIds.clear();
    for (const sp of this.sparkles) sp.active = false;
    let nextSp = 0;

    for (const f of flowers) {
      const prev = this.prevPollen.get(f.id);
      this.prevPollen.set(f.id, f.pollen);
      const collectorIdx = this.findCollector(f, players);
      const isDropping = prev !== undefined && f.pollen < prev - 0.005;

      if (prev !== undefined && prev > 0.05 && f.pollen <= 0.05) {
        onFlowerDepleted?.(f.pos, FLOWER_CATALOG[f.kind].petalHex);
      }

      if (f.pollen > 0.05 && (isDropping || collectorIdx !== -1)) {
        const targetIdx = collectorIdx !== -1 ? collectorIdx : 0;
        this.activeFlowerIds.add(f.id);
        const prevAcc = this.spawnAccum.get(f.id) ?? 0;
        const nextAcc = prevAcc + dt * (f.kind === 'sunflower' ? 18 : 13);
        const count = Math.floor(nextAcc);
        this.spawnAccum.set(f.id, nextAcc - count);

        const colorHex = FLOWER_ORB_COLOR[f.kind];
        for (let i = 0; i < Math.min(count, 2); i++) {
          this.spawnDrop(f, targetIdx, colorHex, players[targetIdx]);
        }

        if (nextSp < this.sparkles.length) {
          const sp = this.sparkles[nextSp++];
          sp.active = true;
          sp.group.visible = true;
          sp.group.position.set(f.pos.x, f.pos.y + 0.25, f.pos.z);
          const ang = time * 4.2 + f.pos.x;
          const rad = f.kind === 'sunflower' ? 0.95 : 0.65;
          sp.a.position.set(Math.cos(ang) * rad, Math.sin(time * 7) * 0.14, Math.sin(ang) * rad);
          sp.b.position.set(-Math.cos(ang) * rad * 0.9, -Math.sin(time * 6) * 0.14, -Math.sin(ang) * rad * 0.9);
          sp.a.rotation.y = time * 5.0;
          sp.b.rotation.y = -time * 5.5;
        }
      } else {
        this.spawnAccum.set(f.id, 0);
      }
    }

    for (const sp of this.sparkles) {
      if (!sp.active) sp.group.visible = false;
    }

    for (const d of this.drops) {
      if (!d.active) continue;
      d.age += dt;
      const t = d.age / d.duration;
      if (t >= 1) {
        d.active = false;
        d.obj.visible = false;
        continue;
      }

      const bee = players[d.targetPlayerIdx];
      this._target.set(bee.pos.x, bee.pos.y - 0.12, bee.pos.z);
      const u = t * t * (3 - 2 * t);
      const inv = 1 - u;

      this._pos.set(
        inv * inv * d.start.x + 2 * inv * u * d.ctrl.x + u * u * this._target.x,
        inv * inv * d.start.y + 2 * inv * u * d.ctrl.y + u * u * this._target.y,
        inv * inv * d.start.z + 2 * inv * u * d.ctrl.z + u * u * this._target.z,
      );
      const swirl = Math.sin(t * Math.PI) * 0.12;
      this._pos.x += Math.cos(time * 12 + d.swirlPhase) * swirl;
      this._pos.z += Math.sin(time * 12 + d.swirlPhase) * swirl;

      // Orient liquid honey teardrop tip smoothly along Bezier tangent!
      this._tangent.set(
        2 * inv * (d.ctrl.x - d.start.x) + 2 * u * (this._target.x - d.ctrl.x),
        2 * inv * (d.ctrl.y - d.start.y) + 2 * u * (this._target.y - d.ctrl.y),
        2 * inv * (d.ctrl.z - d.start.z) + 2 * u * (this._target.z - d.ctrl.z),
      );
      if (this._tangent.lengthSq() > 1e-5) {
        this._tangent.normalize();
        d.obj.quaternion.setFromUnitVectors(this._upY, this._tangent);
      }

      d.obj.position.copy(this._pos);
      const scaleCurve = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.85);
      d.obj.scale.setScalar(Math.max(0.18, d.baseScale * scaleCurve));
    }
  }

  private findCollector(f: FlowerState, players: [PlayerState, PlayerState]): number {
    if (f.pollen <= 0.05) return -1;
    const maxRadius = GAMEPLAY_CONSTANTS.harvestRadius * (0.85 + f.scale * 0.25) + 0.45;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < 2; i++) {
      const p = players[i];
      if (p.stunTimer > 0 || p.isReturningHome || p.respawnTimer > 0) continue;
      if (p.carriedPollen >= p.maxCarry - 0.1) continue;
      const d = dist(p.pos, f.pos);
      if (d <= maxRadius && d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private spawnDrop(f: FlowerState, playerIdx: number, colorHex: number, bee: PlayerState): void {
    const slot = this.drops.find((o) => !o.active);
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.36 + Math.random() * 0.22;
    slot.targetPlayerIdx = playerIdx;
    slot.baseScale = 0.58 + Math.random() * 0.42;
    slot.swirlPhase = Math.random() * Math.PI * 2;
    slot.start.set(
      f.pos.x + (Math.random() - 0.5) * 0.5,
      f.pos.y + 0.12 + Math.random() * 0.14,
      f.pos.z + (Math.random() - 0.5) * 0.5,
    );
    slot.ctrl.set(
      (slot.start.x + bee.pos.x) * 0.5 + (Math.random() - 0.5) * 0.9,
      Math.max(slot.start.y, bee.pos.y) + 0.85 + Math.random() * 0.55,
      (slot.start.z + bee.pos.z) * 0.5 + (Math.random() - 0.5) * 0.9,
    );
    for (const m of slot.mats) {
      m.color.setHex(colorHex);
      m.emissive.setHex(colorHex);
    }
    slot.obj.position.copy(slot.start);
    slot.obj.visible = true;
  }

  reset(): void {
    this.prevPollen.clear();
    this.spawnAccum.clear();
    this.activeFlowerIds.clear();
    for (const o of this.drops) {
      o.active = false;
      o.obj.visible = false;
    }
    for (const sp of this.sparkles) {
      sp.active = false;
      sp.group.visible = false;
    }
  }

  dispose(): void {
    this.reset();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
