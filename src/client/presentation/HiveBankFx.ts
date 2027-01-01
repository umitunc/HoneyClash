import * as THREE from 'three';
import { HIVE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { PlayerState, TeamSide, Vec3 } from '../../shared/domain/types.js';
import { HiveBankPopup } from './HiveBankPopup.js';

interface DepositOrb {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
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

interface DepositRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  delay: number;
  duration: number;
}

interface HiveFlash {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
}

const ORB_POOL = 64;
const RING_POOL = 6;
const HONEY_COLORS = [0xffd60a, 0xffb703, 0xf59e0b, 0xfff3a1] as const;

/**
 * Celebratory hive unloading FX triggered on `honey_banked`:
 * - Stream of glowing golden orbs arcing from the bee into the hive entrance
 * - Expanding shockwave halo rings around the hive
 * - Warm golden glow flash at the hive mouth
 * - Floating "+AMOUNT" spring pop-up sprite via HiveBankPopup
 */
export class HiveBankFx implements IDisposable {
  readonly group = new THREE.Group();

  private readonly orbs: DepositOrb[] = [];
  private readonly rings: DepositRing[] = [];
  private readonly popup = new HiveBankPopup();
  private readonly flashes: Record<TeamSide, HiveFlash>;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly _pos = new THREE.Vector3();

  constructor() {
    const orbGeo = new THREE.SphereGeometry(0.16, 10, 8);
    this.disposables.push(orbGeo);
    for (let i = 0; i < ORB_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd60a,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(orbGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.disposables.push(mat);
      this.orbs.push({
        mesh,
        mat,
        active: false,
        age: 0,
        delay: 0,
        duration: 0.55,
        start: new THREE.Vector3(),
        ctrl: new THREE.Vector3(),
        target: new THREE.Vector3(),
        baseScale: 1,
        swirlPhase: 0,
      });
    }

    const ringGeo = new THREE.RingGeometry(0.85, 1.18, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.disposables.push(ringGeo);
    for (let i = 0; i < RING_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffdf4d,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.disposables.push(mat);
      this.rings.push({
        mesh,
        mat,
        active: false,
        age: 0,
        delay: 0,
        duration: 0.72,
      });
    }

    const flashGeo = new THREE.SphereGeometry(1.45, 16, 12);
    this.disposables.push(flashGeo);
    this.flashes = {
      left: this.createFlash('left', flashGeo),
      right: this.createFlash('right', flashGeo),
    };
    this.group.add(this.popup.group);
  }

  private createFlash(side: TeamSide, geo: THREE.BufferGeometry): HiveFlash {
    const hp = HIVE_POSITIONS[side];
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd84d,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(hp.x, hp.y, hp.z);
    mesh.visible = false;
    this.group.add(mesh);
    this.disposables.push(mat);
    return { mesh, mat, active: false, age: 0, duration: 0.65 };
  }

  trigger(side: TeamSide, amount: number, beePos?: Vec3): void {
    const hp = HIVE_POSITIONS[side];
    const inward = side === 'left' ? 1 : -1;
    const hiveMouth = new THREE.Vector3(hp.x + inward * 0.9, hp.y - 0.1, hp.z);
    const origin = beePos
      ? new THREE.Vector3(beePos.x, beePos.y - 0.15, beePos.z)
      : new THREE.Vector3(hp.x + inward * 2.8, hp.y + 0.6, hp.z);

    const orbCount = Math.max(16, Math.min(34, Math.round(amount * 0.55 + 10)));
    for (let i = 0; i < orbCount; i++) {
      const slot = this.orbs.find((o) => !o.active);
      if (!slot) break;
      slot.active = true;
      slot.age = 0;
      slot.delay = i * 0.016 + Math.random() * 0.04;
      slot.duration = 0.44 + Math.random() * 0.24;
      slot.baseScale = 0.75 + Math.random() * 0.65;
      slot.swirlPhase = Math.random() * Math.PI * 2;
      slot.start.copy(origin).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.75,
          (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.75,
        ),
      );
      slot.target.copy(hiveMouth).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.35,
          (Math.random() - 0.5) * 0.45,
          (Math.random() - 0.5) * 0.45,
        ),
      );
      slot.ctrl.set(
        (slot.start.x + slot.target.x) * 0.5 + (Math.random() - 0.5) * 1.4,
        Math.max(slot.start.y, slot.target.y) + 1.15 + Math.random() * 0.9,
        (slot.start.z + slot.target.z) * 0.5 + (Math.random() - 0.5) * 1.4,
      );
      slot.mat.color.setHex(HONEY_COLORS[i % HONEY_COLORS.length]);
      slot.mat.opacity = 0;
      slot.mesh.visible = false;
    }

    const teamHex = side === 'left' ? 0xf5b82e : 0x38c6f4;
    const ringColors = [0xffe066, teamHex];
    for (let i = 0; i < 2; i++) {
      const r = this.rings.find((x) => !x.active);
      if (!r) break;
      r.active = true;
      r.age = 0;
      r.delay = i * 0.14;
      r.duration = 0.7;
      r.mesh.position.set(hp.x, hp.y - 0.15, hp.z);
      r.mat.color.setHex(ringColors[i]);
      r.mat.opacity = 0;
      r.mesh.visible = false;
    }

    const flash = this.flashes[side];
    flash.active = true;
    flash.age = 0;
    flash.mesh.visible = true;

    this.popup.spawn(hp, amount, side);
  }

  update(dt: number, time: number, _players?: [PlayerState, PlayerState]): void {
    for (const o of this.orbs) {
      if (!o.active) continue;
      o.age += dt;
      if (o.age < o.delay) continue;
      const t = (o.age - o.delay) / o.duration;
      if (t >= 1) {
        o.active = false;
        o.mesh.visible = false;
        continue;
      }
      o.mesh.visible = true;
      const u = t * t * (3 - 2 * t);
      const inv = 1 - u;
      this._pos.set(
        inv * inv * o.start.x + 2 * inv * u * o.ctrl.x + u * u * o.target.x,
        inv * inv * o.start.y + 2 * inv * u * o.ctrl.y + u * u * o.target.y,
        inv * inv * o.start.z + 2 * inv * u * o.ctrl.z + u * u * o.target.z,
      );
      const swirl = Math.sin(t * Math.PI) * 0.22;
      this._pos.x += Math.cos(time * 14 + o.swirlPhase) * swirl;
      this._pos.z += Math.sin(time * 14 + o.swirlPhase) * swirl;
      o.mesh.position.copy(this._pos);

      const scale = o.baseScale * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.9);
      o.mesh.scale.setScalar(Math.max(0.2, scale));
      o.mat.opacity = t < 0.78 ? 0.95 : (1 - t) * 4.3;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age < r.delay) continue;
      const t = (r.age - r.delay) / r.duration;
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.visible = true;
      const ease = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.8 + ease * 3.1);
      r.mat.opacity = (1 - t) * 0.78;
    }

    for (const side of ['left', 'right'] as const) {
      const f = this.flashes[side];
      if (!f.active) continue;
      f.age += dt;
      const t = f.age / f.duration;
      if (t >= 1) {
        f.active = false;
        f.mesh.visible = false;
        continue;
      }
      const pulse = Math.sin(t * Math.PI);
      f.mesh.scale.setScalar(0.95 + pulse * 0.85);
      f.mat.opacity = pulse * 0.55;
    }

    this.popup.update(dt);
  }

  dispose(): void {
    this.popup.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
