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
 * Renders glossy smooth golden Super-Mario Breeze Boost Hoops, collectible
 * smooth Nectar Orbs, and translucent glowing player buff auras.
 */
export class BoostRingsAndDropsFx implements IDisposable {
  readonly group = new THREE.Group();
  private readonly ringVisuals = new Map<string, RingVisual>();
  private readonly orbs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];
  private readonly auras: [PlayerAura, PlayerAura];
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly studGeo = new THREE.SphereGeometry(0.15, 12, 10);
  private readonly studMat = new THREE.MeshStandardMaterial({
    color: 0xfff8d6,
    emissive: 0xffd24c,
    emissiveIntensity: 0.45,
    roughness: 0.16,
    metalness: 0.25,
    flatShading: false,
  });

  constructor() {
    this.disposables.push(this.studGeo, this.studMat);

    // Pool of smooth glossy collectible Nectar Orbs
    const orbGeo = new THREE.SphereGeometry(0.44, 24, 18);
    const orbGlowGeo = new THREE.TorusGeometry(0.62, 0.055, 12, 32);
    this.disposables.push(orbGeo, orbGlowGeo);

    for (let i = 0; i < MAX_ORBS; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffd60a,
        emissive: 0xff9f00,
        emissiveIntensity: 0.68,
        roughness: 0.16,
        metalness: 0.14,
        flatShading: false,
      });
      const mesh = new THREE.Mesh(orbGeo, mat);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xfff5b0,
        transparent: true,
        opacity: 0.72,
      });
      const halo = new THREE.Mesh(orbGlowGeo, haloMat);
      mesh.add(halo);
      mesh.visible = false;
      this.group.add(mesh);
      this.orbs.push({ mesh, mat });
      this.disposables.push(mat, haloMat);
    }

    // Two smooth player buff auras (zero allocations during render loop)
    const shieldGeo = new THREE.SphereGeometry(1.42, 28, 20);
    const magnetGeo = new THREE.TorusGeometry(1.75, 0.09, 14, 40);
    magnetGeo.rotateX(Math.PI / 2);
    const speedGeo = new THREE.TorusGeometry(1.22, 0.095, 14, 36);
    speedGeo.rotateX(Math.PI / 2);
    this.disposables.push(shieldGeo, magnetGeo, speedGeo);

    const makeAura = (): PlayerAura => {
      const sMat = new THREE.MeshStandardMaterial({
        color: 0xffa6d1,
        emissive: 0xff70b8,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.30,
        roughness: 0.12,
        depthWrite: false,
        flatShading: false,
      });
      const mMat = new THREE.MeshBasicMaterial({
        color: 0x22e0ff,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const spMat = new THREE.MeshBasicMaterial({
        color: 0xffe43b,
        transparent: true,
        opacity: 0.82,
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
    // 1. Glossy Golden Breeze Boost Hoops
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
      rv.ring.rotation.z = time * (ready ? 1.35 : 0.35);
      rv.inner.rotation.z = -time * (ready ? 2.2 : 0.5);
      rv.mat.color.setHex(ready ? 0xffd528 : 0xa5bfc9);
      rv.mat.emissive.setHex(ready ? 0xff9d00 : 0x455a64);
      rv.mat.emissiveIntensity = ready ? 0.52 + Math.sin(time * 5.5) * 0.14 : 0.1;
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
        slot.mesh.scale.setScalar(0.88 + Math.sin(time * 6 + i) * 0.12);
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
        a.shieldBubble.scale.setScalar(0.96 + Math.sin(time * 6) * 0.045);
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

    const outerGeo = new THREE.TorusGeometry(2.0, 0.23, 20, 48);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffd528,
      emissive: 0xff9d00,
      emissiveIntensity: 0.52,
      roughness: 0.18,
      metalness: 0.35,
      flatShading: false,
    });
    const ring = new THREE.Mesh(outerGeo, mat);

    // 8 smooth pearl studs decorating each golden hoop
    for (let s = 0; s < 8; s++) {
      const a = (s / 8) * Math.PI * 2;
      const stud = new THREE.Mesh(this.studGeo, this.studMat);
      stud.position.set(Math.cos(a) * 2.0, Math.sin(a) * 2.0, 0.19);
      ring.add(stud);
    }

    const innerGeo = new THREE.TorusGeometry(1.48, 0.085, 14, 40);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x8ef5ff,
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
