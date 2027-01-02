import * as THREE from 'three';
import { HIVE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { PlayerState, TeamSide, Vec3 } from '../../shared/domain/types.js';
import { cloneNamedAsset, collectStandardMaterials } from './fxKitHelpers.js';
import { HiveBankPopup } from './HiveBankPopup.js';

interface DepositDrop {
  obj: THREE.Object3D;
  mats: THREE.MeshStandardMaterial[];
  active: boolean;
  age: number;
  delay: number;
  duration: number;
  start: THREE.Vector3;
  ctrl: THREE.Vector3;
  target: THREE.Vector3;
  baseScale: number;
  swirlPhase: number;
}

interface BurstSparkle {
  obj: THREE.Object3D;
  active: boolean;
  age: number;
  duration: number;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
}

const DROP_POOL = 52;
const SPARKLE_POOL = 12;
const HONEY_COLORS = [0xffd60a, 0xffb703, 0xf59e0b, 0xfff3a1] as const;

/**
 * Celebratory sculpted hive unloading FX triggered on `honey_banked`:
 * - Stream of sculpted liquid honey droplets (`FX_HoneyDroplet`) arcing into the hive mouth
 * - Radial crown burst of 3D `FX_FlowerSparkle` star-blossoms (zero RingGeometry/Sphere flash!)
 * - Floating "+AMOUNT" spring pop-up sprite via HiveBankPopup
 */
export class HiveBankFx implements IDisposable {
  readonly group = new THREE.Group();

  private readonly drops: DepositDrop[] = [];
  private readonly bursts: BurstSparkle[] = [];
  private readonly popup = new HiveBankPopup();
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly _pos = new THREE.Vector3();
  private readonly _tangent = new THREE.Vector3();
  private readonly _upY = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.populatePools(null);
    this.group.add(this.popup.group);
  }

  setFxPack(fxPack: THREE.Group | null): void {
    this.populatePools(fxPack);
  }

  private populatePools(fxPack: THREE.Group | null): void {
    for (const d of this.drops) this.group.remove(d.obj);
    for (const b of this.bursts) this.group.remove(b.obj);
    this.drops.length = 0;
    this.bursts.length = 0;

    let fallbackGeo: THREE.SphereGeometry | null = null;
    for (let i = 0; i < DROP_POOL; i++) {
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
          fallbackGeo = new THREE.SphereGeometry(0.14, 8, 6);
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
        delay: 0,
        duration: 0.55,
        start: new THREE.Vector3(),
        ctrl: new THREE.Vector3(),
        target: new THREE.Vector3(),
        baseScale: 0.9,
        swirlPhase: 0,
      });
    }

    for (let i = 0; i < SPARKLE_POOL; i++) {
      const sp =
        cloneNamedAsset(fxPack, 'FX_FlowerSparkle', { castShadow: false, receiveShadow: false }) ??
        new THREE.Group();
      sp.visible = false;
      this.group.add(sp);
      this.bursts.push({
        obj: sp,
        active: false,
        age: 0,
        duration: 0.72,
        origin: new THREE.Vector3(),
        dir: new THREE.Vector3(),
      });
    }
  }

  trigger(side: TeamSide, amount: number, beePos?: Vec3): void {
    const hp = HIVE_POSITIONS[side];
    const inward = side === 'left' ? 1 : -1;
    const hiveMouth = new THREE.Vector3(hp.x + inward * 0.9, hp.y - 0.1, hp.z);
    const origin = beePos
      ? new THREE.Vector3(beePos.x, beePos.y - 0.15, beePos.z)
      : new THREE.Vector3(hp.x + inward * 2.8, hp.y + 0.6, hp.z);

    const dropCount = Math.max(14, Math.min(28, Math.round(amount * 0.45 + 9)));
    for (let i = 0; i < dropCount; i++) {
      const slot = this.drops.find((o) => !o.active);
      if (!slot) break;
      slot.active = true;
      slot.age = 0;
      slot.delay = i * 0.018 + Math.random() * 0.035;
      slot.duration = 0.44 + Math.random() * 0.22;
      slot.baseScale = 0.72 + Math.random() * 0.55;
      slot.swirlPhase = Math.random() * Math.PI * 2;
      slot.start.copy(origin).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7),
      );
      slot.target.copy(hiveMouth).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4),
      );
      slot.ctrl.set(
        (slot.start.x + slot.target.x) * 0.5 + (Math.random() - 0.5) * 1.4,
        Math.max(slot.start.y, slot.target.y) + 1.15 + Math.random() * 0.85,
        (slot.start.z + slot.target.z) * 0.5 + (Math.random() - 0.5) * 1.4,
      );
      const hex = HONEY_COLORS[i % HONEY_COLORS.length];
      for (const m of slot.mats) {
        m.color.setHex(hex);
        m.emissive.setHex(hex);
      }
      slot.obj.visible = false;
    }

    // Celebratory radial burst of 6 sculpted 3D star-blossoms around the hive!
    for (let k = 0; k < 6; k++) {
      const b = this.bursts.find((x) => !x.active);
      if (!b) break;
      const a = (k / 6) * Math.PI * 2;
      b.active = true;
      b.age = 0;
      b.origin.copy(hiveMouth);
      b.dir.set(Math.cos(a) * 1.6, Math.sin(a) * 1.4 + 0.5, Math.sin(a * 2) * 0.7);
      b.obj.position.copy(hiveMouth);
      b.obj.visible = true;
    }

    this.popup.spawn(hp, amount, side);
  }

  update(dt: number, time: number, _players?: [PlayerState, PlayerState]): void {
    for (const d of this.drops) {
      if (!d.active) continue;
      d.age += dt;
      if (d.age < d.delay) continue;
      const t = (d.age - d.delay) / d.duration;
      if (t >= 1) {
        d.active = false;
        d.obj.visible = false;
        continue;
      }
      d.obj.visible = true;
      const u = t * t * (3 - 2 * t);
      const inv = 1 - u;
      this._pos.set(
        inv * inv * d.start.x + 2 * inv * u * d.ctrl.x + u * u * d.target.x,
        inv * inv * d.start.y + 2 * inv * u * d.ctrl.y + u * u * d.target.y,
        inv * inv * d.start.z + 2 * inv * u * d.ctrl.z + u * u * d.target.z,
      );
      const swirl = Math.sin(t * Math.PI) * 0.2;
      this._pos.x += Math.cos(time * 14 + d.swirlPhase) * swirl;
      this._pos.z += Math.sin(time * 14 + d.swirlPhase) * swirl;
      this._tangent.set(
        2 * inv * (d.ctrl.x - d.start.x) + 2 * u * (d.target.x - d.ctrl.x),
        2 * inv * (d.ctrl.y - d.start.y) + 2 * u * (d.target.y - d.ctrl.y),
        2 * inv * (d.ctrl.z - d.start.z) + 2 * u * (d.target.z - d.ctrl.z),
      );
      if (this._tangent.lengthSq() > 1e-5) {
        this._tangent.normalize();
        d.obj.quaternion.setFromUnitVectors(this._upY, this._tangent);
      }
      d.obj.position.copy(this._pos);
      const scale = d.baseScale * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.9);
      d.obj.scale.setScalar(Math.max(0.18, scale));
    }

    for (const b of this.bursts) {
      if (!b.active) continue;
      b.age += dt;
      const t = b.age / b.duration;
      if (t >= 1) {
        b.active = false;
        b.obj.visible = false;
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      b.obj.position.copy(b.origin).addScaledVector(b.dir, ease * 1.45);
      b.obj.rotation.y = time * 6.0;
      b.obj.scale.setScalar(Math.sin(t * Math.PI) * 1.15);
    }

    this.popup.update(dt);
  }

  dispose(): void {
    this.popup.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
