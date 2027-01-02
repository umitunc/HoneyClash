import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type {
  BoostRingState,
  NectarDropState,
  PlayerState,
  TeamSide,
} from '../../shared/domain/types.js';

interface RingVisual {
  group: THREE.Group;
  ring: THREE.Mesh;
  inner: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
}

interface PlayerAura {
  shieldBubble: THREE.Mesh;
  magnetRing: THREE.Mesh;
  speedHalo: THREE.Mesh;
}

const MAX_ORBS = 16;

/**
 * Renders floating golden Breeze Boost Rings, collectible mid-air Nectar Orbs,
 * and glowing player buff auras (Royal Shield bubble, Magnet ring, Speed halo).
 */
export class BoostRingsAndDropsFx implements IDisposable {
  readonly group = new THREE.Group();
  private readonly ringVisuals = new Map<string, RingVisual>();
  private readonly orbs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];
  private readonly auras: [PlayerAura, PlayerAura];
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    // Pool of glowing collectible Nectar Orbs
    const orbGeo = new THREE.IcosahedronGeometry(0.46, 1);
    const orbGlowGeo = new THREE.TorusGeometry(0.62, 0.05, 6, 18);
    this.disposables.push(orbGeo, orbGlowGeo);

    for (let i = 0; i < MAX_ORBS; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffd60a,
        emissive: 0xff9f00,
        emissiveIntensity: 0.72,
        roughness: 0.2,
        metalness: 0.1,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(orbGeo, mat);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xfff3a1,
        transparent: true,
        opacity: 0.65,
      });
      const halo = new THREE.Mesh(orbGlowGeo, haloMat);
      mesh.add(halo);
      mesh.visible = false;
      this.group.add(mesh);
      this.orbs.push({ mesh, mat });
      this.disposables.push(mat, haloMat);
    }

    // Two player buff auras (zero allocations during render loop)
    const shieldGeo = new THREE.IcosahedronGeometry(1.48, 1);
    const magnetGeo = new THREE.TorusGeometry(1.75, 0.08, 6, 24);
    magnetGeo.rotateX(Math.PI / 2);
    const speedGeo = new THREE.TorusGeometry(1.22, 0.09, 6, 20);
    speedGeo.rotateX(Math.PI / 2);
    this.disposables.push(shieldGeo, magnetGeo, speedGeo);

    const makeAura = (): PlayerAura => {
      const sMat = new THREE.MeshBasicMaterial({
        color: 0xff9ec7,
        wireframe: true,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      });
      const mMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      });
      const spMat = new THREE.MeshBasicMaterial({
        color: 0xffe033,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      });
      const shieldBubble = new THREE.Mesh(shieldGeo, sMat);
      const magnetRing = new THREE.Mesh(magnetGeo, mMat);
      const speedHalo = new THREE.Mesh(speedGeo, spMat);
      shieldBubble.visible = false;
      magnetRing.visible = false;
      speedHalo.visible = false;
      this.group.add(shieldBubble, magnetRing, speedHalo);
      this.disposables.push(sMat, mMat, spMat);
      return { shieldBubble, magnetRing, speedHalo };
    };
    this.auras = [makeAura(), makeAura()];
  }

  sync(
    rings: BoostRingState[],
    drops: NectarDropState[],
    players: [PlayerState, PlayerState],
    localSide: TeamSide,
    time: number,
  ): void {
    // 1. Breeze Boost Rings
    for (const r of rings) {
      let rv = this.ringVisuals.get(r.id);
      if (!rv) {
        rv = this.createRingVisual(r);
        this.ringVisuals.set(r.id, rv);
        this.group.add(rv.group);
      }
      const myCd = localSide === 'left' ? r.cooldownLeft : r.cooldownRight;
      const ready = myCd <= 0.05;
      rv.group.position.set(r.pos.x, r.pos.y + Math.sin(time * 2.2 + r.pos.x) * 0.22, r.pos.z);
      rv.ring.rotation.z = time * (ready ? 1.45 : 0.35);
      rv.inner.rotation.z = -time * (ready ? 2.4 : 0.5);
      rv.mat.color.setHex(ready ? 0xffd21e : 0x9fb8c4);
      rv.mat.emissive.setHex(ready ? 0xff9d00 : 0x455a64);
      rv.mat.emissiveIntensity = ready ? 0.55 + Math.sin(time * 6) * 0.16 : 0.1;
      rv.inner.visible = ready;
    }

    // 2. Collectible Nectar Orbs
    for (let i = 0; i < MAX_ORBS; i++) {
      const slot = this.orbs[i];
      if (i < drops.length) {
        const d = drops[i];
        slot.mesh.visible = true;
        slot.mesh.position.set(d.pos.x, d.pos.y + Math.sin(time * 4.5 + i) * 0.26, d.pos.z);
        slot.mesh.rotation.y = time * 2.6 + i;
        slot.mesh.scale.setScalar(0.85 + Math.sin(time * 6 + i) * 0.14);
        slot.mat.color.setHex(d.colorHex);
      } else {
        slot.mesh.visible = false;
      }
    }

    // 3. Player buff auras
    for (let i = 0; i < 2; i++) {
      const p = players[i];
      const a = this.auras[i];
      a.shieldBubble.visible = p.shieldTimer > 0.05;
      if (a.shieldBubble.visible) {
        a.shieldBubble.position.set(p.pos.x, p.pos.y, p.pos.z);
        a.shieldBubble.rotation.y = time * 1.4;
        a.shieldBubble.scale.setScalar(0.96 + Math.sin(time * 6) * 0.05);
      }
      a.magnetRing.visible = p.magnetBuffTimer > 0.05;
      if (a.magnetRing.visible) {
        a.magnetRing.position.set(p.pos.x, p.pos.y, p.pos.z);
        const s = 0.85 + (Math.sin(time * 7) * 0.5 + 0.5) * 0.45;
        a.magnetRing.scale.setScalar(s);
      }
      a.speedHalo.visible = p.speedBuffTimer > 0.05 || p.ringBoostTimer > 0.05;
      if (a.speedHalo.visible) {
        a.speedHalo.position.set(p.pos.x, p.pos.y - 0.35, p.pos.z);
        (a.speedHalo.material as THREE.MeshBasicMaterial).color.setHSL(
          (time * 1.2) % 1,
          0.95,
          0.62,
        );
      }
    }
  }

  private createRingVisual(r: BoostRingState): RingVisual {
    const group = new THREE.Group();
    group.position.set(r.pos.x, r.pos.y, r.pos.z);
    group.rotation.y = r.yaw + Math.PI / 2;

    const outerGeo = new THREE.TorusGeometry(2.05, 0.22, 6, 6);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffd21e,
      emissive: 0xff9d00,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.25,
      flatShading: true,
    });
    const ring = new THREE.Mesh(outerGeo, mat);

    const innerGeo = new THREE.TorusGeometry(1.48, 0.08, 6, 18);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x7ef3ff,
      transparent: true,
      opacity: 0.72,
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);

    group.add(ring, inner);
    this.disposables.push(outerGeo, mat, innerGeo, innerMat);
    return { group, ring, inner, mat };
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.ringVisuals.clear();
  }
}
