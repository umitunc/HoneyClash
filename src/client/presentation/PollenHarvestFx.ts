import * as THREE from 'three';
import { FLOWER_CATALOG } from '../../shared/config/flowerCatalog.js';
import { GAMEPLAY_CONSTANTS } from '../../shared/config/gameConfig.js';
import { dist } from '../../shared/domain/math.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { FlowerKind, FlowerState, PlayerState, Vec3 } from '../../shared/domain/types.js';

interface PollenOrb {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  start: THREE.Vector3;
  ctrl: THREE.Vector3;
  targetPlayerIdx: number;
  baseScale: number;
  swirlPhase: number;
}

interface HarvestRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  flowerId: string;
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

const ORB_POOL_SIZE = 72;
const RING_POOL_SIZE = 8;

export class PollenHarvestFx implements IDisposable {
  readonly group = new THREE.Group();
  readonly activeFlowerIds = new Set<string>();

  private readonly orbs: PollenOrb[] = [];
  private readonly rings: HarvestRing[] = [];
  private readonly prevPollen = new Map<string, number>();
  private readonly spawnAccum = new Map<string, number>();
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly _target = new THREE.Vector3();
  private readonly _pos = new THREE.Vector3();

  constructor() {
    const orbGeo = new THREE.SphereGeometry(0.11, 8, 6);
    this.disposables.push(orbGeo);

    for (let i = 0; i < ORB_POOL_SIZE; i++) {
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
        duration: 0.45,
        start: new THREE.Vector3(),
        ctrl: new THREE.Vector3(),
        targetPlayerIdx: 0,
        baseScale: 1,
        swirlPhase: 0,
      });
    }

    const ringGeo = new THREE.RingGeometry(0.42, 0.62, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.disposables.push(ringGeo);

    for (let i = 0; i < RING_POOL_SIZE; i++) {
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
      this.rings.push({ mesh, mat, active: false, flowerId: '' });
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

    // Reset ring pool assignments each frame
    for (const r of this.rings) {
      r.active = false;
      r.flowerId = '';
    }
    let nextRingIdx = 0;

    for (const f of flowers) {
      const prev = this.prevPollen.get(f.id);
      this.prevPollen.set(f.id, f.pollen);

      const collectorIdx = this.findCollector(f, players);
      const isDropping = prev !== undefined && f.pollen < prev - 0.005;

      // Trigger celebratory burst when flower is completely harvested
      if (prev !== undefined && prev > 0.05 && f.pollen <= 0.05) {
        onFlowerDepleted?.(f.pos, FLOWER_CATALOG[f.kind].petalHex);
      }

      if (f.pollen > 0.05 && (isDropping || collectorIdx !== -1)) {
        const targetIdx = collectorIdx !== -1 ? collectorIdx : 0;
        if (collectorIdx !== -1 || isDropping) {
          this.activeFlowerIds.add(f.id);

          // Spawn smooth stream of pollen orbs from flower into bee
          const prevAcc = this.spawnAccum.get(f.id) ?? 0;
          const nextAcc = prevAcc + dt * (f.kind === 'sunflower' ? 22 : 16);
          const count = Math.floor(nextAcc);
          this.spawnAccum.set(f.id, nextAcc - count);

          const colorHex = FLOWER_ORB_COLOR[f.kind];
          for (let i = 0; i < Math.min(count, 3); i++) {
            this.spawnOrb(f, targetIdx, colorHex, players[targetIdx]);
          }

          // Place subtle pulsing harvest halo on the flower head
          if (nextRingIdx < this.rings.length) {
            const ring = this.rings[nextRingIdx++];
            ring.active = true;
            ring.flowerId = f.id;
            ring.mesh.visible = true;
            ring.mesh.position.set(f.pos.x, f.pos.y + 0.14, f.pos.z);
            const pulse = 1 + Math.sin(time * 14 + f.pos.x) * 0.18;
            const ringScale = (f.kind === 'sunflower' ? 1.5 : 1.0) * pulse;
            ring.mesh.scale.setScalar(ringScale);
            ring.mat.color.setHex(colorHex);
            ring.mat.opacity = 0.5 + Math.sin(time * 12) * 0.15;
          }
        }
      } else {
        this.spawnAccum.set(f.id, 0);
      }
    }

    for (const r of this.rings) {
      if (!r.active) r.mesh.visible = false;
    }

    // Advance flying pollen orbs along quadratic Bezier arcs into their target bee
    for (const orb of this.orbs) {
      if (!orb.active) continue;
      orb.age += dt;
      const t = orb.age / orb.duration;
      if (t >= 1) {
        orb.active = false;
        orb.mesh.visible = false;
        continue;
      }

      const bee = players[orb.targetPlayerIdx];
      this._target.set(bee.pos.x, bee.pos.y - 0.12, bee.pos.z);

      // Ease-in-out curve so orbs lift gently then zip into the bee
      const u = t * t * (3 - 2 * t);
      const inv = 1 - u;

      this._pos.set(
        inv * inv * orb.start.x + 2 * inv * u * orb.ctrl.x + u * u * this._target.x,
        inv * inv * orb.start.y + 2 * inv * u * orb.ctrl.y + u * u * this._target.y,
        inv * inv * orb.start.z + 2 * inv * u * orb.ctrl.z + u * u * this._target.z,
      );

      // Subtle playful swirl perpendicular to flight
      const swirl = Math.sin(t * Math.PI) * 0.14;
      this._pos.x += Math.cos(time * 12 + orb.swirlPhase) * swirl;
      this._pos.z += Math.sin(time * 12 + orb.swirlPhase) * swirl;

      orb.mesh.position.copy(this._pos);

      // Grow on launch, shrink smoothly as bee absorbs the pollen
      const scaleCurve = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.85);
      orb.mesh.scale.setScalar(Math.max(0.25, orb.baseScale * scaleCurve));
      orb.mat.opacity = t < 0.8 ? 0.95 : (1 - t) * 4.75;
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

  private spawnOrb(
    f: FlowerState,
    playerIdx: number,
    colorHex: number,
    bee: PlayerState,
  ): void {
    const slot = this.orbs.find((o) => !o.active);
    if (!slot) return;

    slot.active = true;
    slot.age = 0;
    slot.duration = 0.36 + Math.random() * 0.22;
    slot.targetPlayerIdx = playerIdx;
    slot.baseScale = 0.78 + Math.random() * 0.55;
    slot.swirlPhase = Math.random() * Math.PI * 2;

    const jitterX = (Math.random() - 0.5) * 0.55;
    const jitterZ = (Math.random() - 0.5) * 0.55;
    slot.start.set(f.pos.x + jitterX, f.pos.y + 0.12 + Math.random() * 0.15, f.pos.z + jitterZ);

    // High arcing midpoint for lively suction motion
    slot.ctrl.set(
      (slot.start.x + bee.pos.x) * 0.5 + (Math.random() - 0.5) * 0.9,
      Math.max(slot.start.y, bee.pos.y) + 0.85 + Math.random() * 0.55,
      (slot.start.z + bee.pos.z) * 0.5 + (Math.random() - 0.5) * 0.9,
    );

    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.95;
    slot.mesh.position.copy(slot.start);
    slot.mesh.visible = true;
  }

  reset(): void {
    this.prevPollen.clear();
    this.spawnAccum.clear();
    this.activeFlowerIds.clear();
    for (const o of this.orbs) {
      o.active = false;
      o.mesh.visible = false;
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
  }

  dispose(): void {
    this.reset();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
