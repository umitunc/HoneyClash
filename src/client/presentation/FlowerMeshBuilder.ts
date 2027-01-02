import * as THREE from 'three';
import { FLOWER_CATALOG } from '../../shared/config/flowerCatalog.js';
import type { FlowerKind, FlowerState } from '../../shared/domain/types.js';
import { cloneNamedAsset, collectStandardMaterials } from './fxKitHelpers.js';

export interface FlowerRig {
  group: THREE.Group;
  head: THREE.Group;
  core: THREE.Mesh;
  coreBaseScale: THREE.Vector3;
  sparkles?: Array<{ obj: THREE.Object3D; mats: THREE.MeshStandardMaterial[]; phase: number }>;
  beaconRadius?: number;
  beaconY?: number;
  jawL?: THREE.Object3D;
  jawR?: THREE.Object3D;
}

const BEACON_COLORS: Partial<Record<FlowerKind, number>> = {
  sunflower: 0xffd60a,
  rainbow: 0xff8ce6,
  magnet: 0x38e2ff,
  shield: 0xff9ec7,
  carnivore: 0xb44cff,
};

export function createFlowerRig(
  f: FlowerState,
  proto: THREE.Group | null,
  disposables: Array<{ dispose(): void }>,
  fxPack: THREE.Group | null = null,
): FlowerRig {
  const rig = proto
    ? buildGlbFlower(f, proto, disposables, fxPack)
    : buildProceduralFlower(f, disposables, fxPack);

  // Soft grounded contact shadow disc so every flower feels planted on the meadow
  const shadowGeo = new THREE.CircleGeometry(0.46 * Math.max(0.85, f.scale * 0.8), 24);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x205212,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.04;
  rig.group.add(shadow);
  disposables.push(shadowGeo, shadowMat);

  return rig;
}

function buildGlbFlower(
  f: FlowerState,
  proto: THREE.Group,
  disposables: Array<{ dispose(): void }>,
  fxPack: THREE.Group | null,
): FlowerRig {
  const group = new THREE.Group();
  group.position.set(f.pos.x, 0, f.pos.z);

  const head = new THREE.Group();
  const clone = proto.clone(true);
  let coreMesh: THREE.Mesh | null = null;
  let jawL: THREE.Object3D | undefined;
  let jawR: THREE.Object3D | undefined;

  clone.traverse((child) => {
    if (child.name === 'CarnivoreJaw_L') jawL = child;
    if (child.name === 'CarnivoreJaw_R') jawR = child;
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        m.side = THREE.DoubleSide;
        if ('flatShading' in m && (m as THREE.MeshStandardMaterial).flatShading) {
          (m as THREE.MeshStandardMaterial).flatShading = false;
          m.needsUpdate = true;
        }
      }
      if (mesh.name.includes('FlowerCore')) {
        coreMesh = mesh;
      }
    }
  });

  const s = Math.max(0.92, f.pos.y * 0.98);
  clone.scale.setScalar(s);
  clone.rotation.y = (f.pos.x * 1.7 + f.pos.z * 2.3) % (Math.PI * 2);
  head.add(clone);
  group.add(head);

  const sparkles = addOrbitSparkles(f, group, f.pos.y + 0.42, fxPack, disposables);
  const finalCore = coreMesh ?? new THREE.Mesh();
  return {
    group,
    head,
    core: finalCore,
    coreBaseScale: finalCore.scale.clone(),
    sparkles,
    beaconRadius: f.kind === 'sunflower' ? 0.96 : 0.72,
    beaconY: f.pos.y + 0.42,
    jawL,
    jawR,
  };
}

function buildProceduralFlower(
  f: FlowerState,
  disposables: Array<{ dispose(): void }>,
  fxPack: THREE.Group | null,
): FlowerRig {
  const spec = FLOWER_CATALOG[f.kind] ?? FLOWER_CATALOG.daisy;
  const group = new THREE.Group();
  group.position.set(f.pos.x, 0, f.pos.z);

  const stemGeo = new THREE.CylinderGeometry(0.06 * f.scale, 0.095 * f.scale, f.pos.y, 16);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f9e28, roughness: 0.62 });
  const stem = new THREE.Mesh(stemGeo, stemMat);
  stem.position.y = f.pos.y * 0.5;
  group.add(stem);
  disposables.push(stemGeo, stemMat);

  const head = new THREE.Group();
  head.position.y = f.pos.y;
  group.add(head);

  const coreGeo = new THREE.SphereGeometry(0.32 * f.scale, 20, 14);
  coreGeo.scale(1, 0.64, 1);
  const coreMat = new THREE.MeshStandardMaterial({ color: spec.centerHex, roughness: 0.5 });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 0.05;
  head.add(core);
  disposables.push(coreGeo, coreMat);

  const petalMat = new THREE.MeshStandardMaterial({ color: spec.petalHex, roughness: 0.45 });
  const pGeo = new THREE.SphereGeometry(0.24 * f.scale, 16, 12);
  pGeo.scale(1.8, 0.34, 0.85);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = new THREE.Mesh(pGeo, petalMat);
    p.position.set(Math.cos(a) * 0.52 * f.scale, 0.02, Math.sin(a) * 0.52 * f.scale);
    p.rotation.y = -a;
    head.add(p);
  }
  disposables.push(petalMat, pGeo);

  const sparkles = addOrbitSparkles(f, group, f.pos.y + 0.34, fxPack, disposables);
  return {
    group,
    head,
    core,
    coreBaseScale: core.scale.clone(),
    sparkles,
    beaconRadius: f.kind === 'sunflower' ? 0.96 : 0.72,
    beaconY: f.pos.y + 0.34,
  };
}

/** Replaces cliché flat RingGeometry discs with orbiting 3D sculpted star-blossom glints! */
function addOrbitSparkles(
  f: FlowerState,
  parent: THREE.Group,
  y: number,
  fxPack: THREE.Group | null,
  disposables: Array<{ dispose(): void }>,
): Array<{ obj: THREE.Object3D; mats: THREE.MeshStandardMaterial[]; phase: number }> | undefined {
  const hex = BEACON_COLORS[f.kind];
  if (hex === undefined) return undefined;
  const count = f.kind === 'rainbow' || f.kind === 'sunflower' ? 3 : 2;
  const out: Array<{ obj: THREE.Object3D; mats: THREE.MeshStandardMaterial[]; phase: number }> = [];

  for (let i = 0; i < count; i++) {
    const sp = cloneNamedAsset(fxPack, 'FX_FlowerSparkle', {
      cloneMaterials: true,
      castShadow: false,
      receiveShadow: false,
      disposables,
    });
    if (!sp) continue;
    const mats = collectStandardMaterials(sp);
    for (const m of mats) {
      m.color.setHex(hex);
      m.emissive.setHex(hex);
      m.emissiveIntensity = 0.75;
    }
    sp.position.y = y;
    sp.scale.setScalar(f.kind === 'sunflower' ? 0.52 : 0.44);
    parent.add(sp);
    out.push({ obj: sp, mats, phase: (i / count) * Math.PI * 2 });
  }
  return out.length > 0 ? out : undefined;
}

export function syncFlowerRig(rig: FlowerRig, f: FlowerState, time: number): void {
  const ratio = Math.max(0.08, f.pollen / Math.max(0.01, f.maxPollen));
  rig.core.scale.set(
    rig.coreBaseScale.x * (0.38 + ratio * 0.62),
    rig.coreBaseScale.y * (0.38 + ratio * 0.62),
    rig.coreBaseScale.z * (0.38 + ratio * 0.62),
  );
  rig.head.rotation.z = Math.sin(time * 1.65 + f.pos.x * 0.5) * 0.048;

  if (rig.sparkles) {
    const visible = f.pollen > 1;
    const rad = rig.beaconRadius ?? 0.76;
    const baseY = rig.beaconY ?? f.pos.y + 0.35;
    for (const sp of rig.sparkles) {
      sp.obj.visible = visible;
      if (!visible) continue;
      const ang = time * 1.9 + sp.phase + f.pos.x * 0.4;
      sp.obj.position.set(
        Math.cos(ang) * rad,
        baseY + Math.sin(time * 3.4 + sp.phase) * 0.14,
        Math.sin(ang) * rad,
      );
      sp.obj.rotation.y = time * 3.6 + sp.phase;
      const pulse = (f.kind === 'sunflower' ? 0.52 : 0.44) * (0.8 + Math.sin(time * 5.0 + sp.phase) * 0.25);
      sp.obj.scale.setScalar(pulse);
      if (f.kind === 'rainbow') {
        for (const m of sp.mats) {
          m.color.setHSL((time * 0.35 + sp.phase * 0.15) % 1, 0.95, 0.68);
          m.emissive.copy(m.color);
        }
      }
    }
  }

  // Animate Snaptrap Venus jaws: open -> rapid warning chatter -> clamped snap!
  if (rig.jawL && rig.jawR) {
    const trapPhase = (f as { trapPhase?: 'open' | 'warning' | 'snap' }).trapPhase ?? 'open';
    let angle = 0.42 + Math.sin(time * 2.2) * 0.06;
    if (trapPhase === 'warning') {
      angle = 0.36 + Math.sin(time * 28.0) * 0.24;
    } else if (trapPhase === 'snap') {
      angle = -0.34;
    }
    rig.jawL.rotation.z = angle;
    rig.jawR.rotation.z = -angle;
  }
}
