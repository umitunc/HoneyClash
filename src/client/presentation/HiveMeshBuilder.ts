import * as THREE from 'three';
import { HIVE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { TeamSide } from '../../shared/domain/types.js';

export interface HiveRig {
  pivot: THREE.Group;
  dangerRing: THREE.Mesh;
}

let cachedHiveTex: THREE.CanvasTexture | null = null;

function getHoneycombDiffuseTexture(): THREE.CanvasTexture {
  if (cachedHiveTex) return cachedHiveTex;
  const n = 256;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, n);
  grad.addColorStop(0, '#d88e18');
  grad.addColorStop(0.5, '#f4b52c');
  grad.addColorStop(1, '#c47510');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, n, n);

  for (let y = 0; y < n; y += 20) {
    ctx.fillStyle = 'rgba(110, 56, 8, 0.25)';
    ctx.fillRect(0, y, n, 4);
    ctx.fillStyle = 'rgba(255, 240, 165, 0.32)';
    ctx.fillRect(0, y + 4, n, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedHiveTex = tex;
  return tex;
}

export function buildHangingHive(
  side: TeamSide,
  parent: THREE.Group,
  hiveBump: THREE.Texture,
  hiveGlb: THREE.Group | null,
  disposables: Array<{ dispose(): void }>,
): HiveRig {
  const dir = side === 'left' ? 1 : -1;
  const hp = HIVE_POSITIONS[side];
  const teamHex = side === 'left' ? 0xf5b82e : 0x38c6f4;

  const pivot = new THREE.Group();
  pivot.position.set(hp.x, hp.y + 1.95, hp.z);
  parent.add(pivot);

  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8c5e30, roughness: 0.9 });
  const ropeGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.15, 8);
  const rope = new THREE.Mesh(ropeGeo, ropeMat);
  rope.position.y = -0.55;
  pivot.add(rope);
  const knotGeo = new THREE.TorusGeometry(0.36, 0.09, 7, 16);
  const knot = new THREE.Mesh(knotGeo, ropeMat);
  knot.rotation.y = Math.PI / 2;
  pivot.add(knot);
  disposables.push(ropeMat, ropeGeo, knotGeo);

  if (hiveGlb) {
    const cloned = hiveGlb.clone(true);
    cloned.position.y = -1.95;
    cloned.scale.setScalar(1.25);
    // GoldenHive entrance faces local +Z; rotate inward toward the bee delivery side (+X left, -X right).
    cloned.rotation.y = side === 'left' ? Math.PI / 2 : -Math.PI / 2;
    pivot.add(cloned);
  } else {
    const hiveMat = new THREE.MeshPhysicalMaterial({
      map: getHoneycombDiffuseTexture(),
      bumpMap: hiveBump,
      bumpScale: 0.08,
      roughness: 0.34,
      clearcoat: 0.5,
      clearcoatRoughness: 0.22,
    });
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      const rib = 1 + Math.sin(t * Math.PI * 14) * 0.09;
      const rad = Math.sin(t * Math.PI) * 1.24 * rib + (t < 0.14 ? 0.12 : 0.04);
      pts.push(new THREE.Vector2(Math.max(0.02, rad), (t - 0.5) * 2.25));
    }
    const skepGeo = new THREE.LatheGeometry(pts, 28);
    const skep = new THREE.Mesh(skepGeo, hiveMat);
    skep.position.y = -1.95;
    skep.castShadow = true;
    pivot.add(skep);

    const holeMat = new THREE.MeshBasicMaterial({ color: 0x160902 });
    const holeGeo = new THREE.CircleGeometry(0.34, 14);
    const hole = new THREE.Mesh(holeGeo, holeMat);
    hole.position.set(dir * 1.22, -2.02, 0);
    hole.rotation.y = dir * (Math.PI / 2);
    pivot.add(hole);

    const dripMat = new THREE.MeshPhysicalMaterial({
      color: 0xffbf1a,
      emissive: 0xa65c00,
      emissiveIntensity: 0.35,
      roughness: 0.12,
      clearcoat: 1,
    });
    const dripGeo = new THREE.ConeGeometry(0.11, 0.45, 8);
    dripGeo.rotateX(Math.PI);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const drip = new THREE.Mesh(dripGeo, dripMat);
      drip.position.set(Math.cos(a) * 0.48, -3.05 - (i % 2) * 0.14, Math.sin(a) * 0.48);
      pivot.add(drip);
    }
    disposables.push(hiveMat, skepGeo, holeMat, holeGeo, dripMat, dripGeo);
  }

  const sashGeo = new THREE.TorusGeometry(1.14, 0.11, 8, 24);
  sashGeo.rotateX(Math.PI / 2);
  const sashMat = new THREE.MeshStandardMaterial({
    color: teamHex,
    emissive: teamHex,
    emissiveIntensity: 0.35,
    roughness: 0.42,
  });
  const sash = new THREE.Mesh(sashGeo, sashMat);
  sash.position.y = -1.62;
  pivot.add(sash);
  disposables.push(sashGeo, sashMat);

  const dangerGeo = new THREE.TorusGeometry(1.85, 0.09, 8, 32);
  const dangerMat = new THREE.MeshBasicMaterial({
    color: 0xff453a,
    transparent: true,
    opacity: 0.9,
  });
  const dangerRing = new THREE.Mesh(dangerGeo, dangerMat);
  dangerRing.position.y = -1.95;
  dangerRing.rotation.x = Math.PI / 2;
  dangerRing.visible = false;
  pivot.add(dangerRing);
  disposables.push(dangerGeo, dangerMat);

  return { pivot, dangerRing };
}
