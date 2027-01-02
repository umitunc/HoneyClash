import * as THREE from 'three';
import { HIVE_POSITIONS, TREE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { TeamSide } from '../../shared/domain/types.js';
import { buildLimbGeo } from './bee/beeGeometry.js';
import { buildHangingHive, type HiveRig } from './HiveMeshBuilder.js';

export type { HiveRig };

let cachedStylizedBark: THREE.CanvasTexture | null = null;

/** Warm creamy-tan stylized bark matching docs/logo/tree.png. */
export function getStylizedBarkTexture(): THREE.CanvasTexture {
  if (cachedStylizedBark) return cachedStylizedBark;
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const base = ctx.createLinearGradient(0, 0, w, 0);
  base.addColorStop(0, '#c7a26d');
  base.addColorStop(0.35, '#dbb984');
  base.addColorStop(0.7, '#c9a36f');
  base.addColorStop(1, '#b8905c');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 42; i++) {
    const x = (i / 42) * w + Math.sin(i * 1.7) * 5;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(130, 88, 45, 0.36)' : 'rgba(248, 224, 178, 0.34)';
    ctx.lineWidth = i % 3 === 0 ? 4.5 : 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 8, h * 0.33, x - 8, h * 0.66, x, h);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedStylizedBark = tex;
  return tex;
}

/** Creates a single cute faceted storybook puff with sunlit lime top -> deep forest underside. */
function buildFacetedPuffGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 20, 14);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const cTop = new THREE.Color(0xb8d94e);
  const cMid = new THREE.Color(0x6da833);
  const cBot = new THREE.Color(0x2f6127);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const bump =
      1 +
      0.09 * Math.sin(v.x * 2.4 + seed) * Math.cos(v.y * 2.1 - seed) +
      0.06 * Math.sin(v.z * 3.1 + seed * 1.7);
    v.multiplyScalar(bump);
    v.y *= v.y < 0 ? 0.84 : 0.96;
    pos.setXYZ(i, v.x, v.y, v.z);

    const hNorm = Math.min(1, Math.max(0, (v.y / radius + 0.85) / 1.7));
    if (hNorm > 0.52) {
      c.copy(cMid).lerp(cTop, (hNorm - 0.52) / 0.48);
    } else {
      c.copy(cBot).lerp(cMid, hNorm / 0.52);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Builds a cute tree.png storybook canopy: overlapping faceted gradient puffs + protruding leaf sprigs. */
export function createStorybookCanopy(
  puffs: Array<[number, number, number, number]>,
  sprigsPerPuff: number,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const canopy = new THREE.Group();
  const puffMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: false,
    roughness: 0.76,
    metalness: 0.0,
  });
  disposables.push(puffMat);

  const leafGeo = new THREE.SphereGeometry(0.24, 10, 8);
  leafGeo.scale(1.0, 1.8, 0.42);
  leafGeo.translate(0, 0.32, 0);
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    flatShading: false,
    roughness: 0.72,
  });
  const totalSprigs = puffs.length * sprigsPerPuff;
  const sprigs = new THREE.InstancedMesh(leafGeo, leafMat, totalSprigs);
  disposables.push(leafGeo, leafMat);

  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const col = new THREE.Color();
  let sIdx = 0;
  let seed = 42;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  puffs.forEach(([px, py, pz, r], idx) => {
    const pGeo = buildFacetedPuffGeometry(r, idx * 3.1 + 1.2);
    const mesh = new THREE.Mesh(pGeo, puffMat);
    mesh.position.set(px, py, pz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    canopy.add(mesh);
    disposables.push(pGeo);

    for (let k = 0; k < sprigsPerPuff; k++) {
      const theta = rnd() * Math.PI * 2;
      const phi = 0.25 + rnd() * 1.45;
      dir.set(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta),
      ).normalize();
      dummy.position.set(px + dir.x * r * 0.92, py + dir.y * r * 0.88, pz + dir.z * r * 0.92);
      dummy.quaternion.setFromUnitVectors(up, dir);
      dummy.scale.setScalar(0.85 + rnd() * 0.65);
      dummy.updateMatrix();
      sprigs.setMatrixAt(sIdx, dummy.matrix);

      col.setHex(dir.y > 0.35 ? 0xbce055 : dir.y > -0.1 ? 0x7cb838 : 0x3f7c2b);
      sprigs.setColorAt(sIdx, col);
      sIdx++;
    }
  });

  sprigs.instanceMatrix.needsUpdate = true;
  if (sprigs.instanceColor) sprigs.instanceColor.needsUpdate = true;
  canopy.add(sprigs);
  return canopy;
}

export function buildHeroTreeAndHive(
  side: TeamSide,
  parent: THREE.Group,
  barkMat: THREE.Material,
  hiveBump: THREE.Texture,
  hiveGlb: THREE.Group | null,
  disposables: Array<{ dispose(): void }>,
): HiveRig {
  const dir = side === 'left' ? 1 : -1;
  const tp = TREE_POSITIONS[side];
  const hp = HIVE_POSITIONS[side];

  const tree = new THREE.Group();
  tree.position.set(tp.x, 0, tp.z);
  parent.add(tree);

  const trunkGeo = buildLimbGeo(
    [
      new THREE.Vector3(0, -0.25, 0),
      new THREE.Vector3(dir * -0.25, 2.8, 0.12),
      new THREE.Vector3(dir * 0.28, 6.2, -0.06),
      new THREE.Vector3(dir * -0.05, 9.8, 0.04),
      new THREE.Vector3(0, 12.2, 0),
    ],
    (t) => 1.55 * Math.pow(1 - t * 0.56, 1.1) + (t < 0.16 ? (0.16 - t) * 4.5 : 0),
    18,
    12,
  );
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);
  disposables.push(trunkGeo);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const rootGeo = buildLimbGeo(
      [
        new THREE.Vector3(Math.cos(a) * 0.85, 1.5, Math.sin(a) * 0.85),
        new THREE.Vector3(Math.cos(a) * 1.95, 0.48, Math.sin(a) * 1.95),
        new THREE.Vector3(Math.cos(a) * 3.1, -0.22, Math.sin(a) * 3.1),
      ],
      (t) => 0.56 * (1 - t * 0.72),
      8,
      7,
    );
    const root = new THREE.Mesh(rootGeo, barkMat);
    root.castShadow = true;
    tree.add(root);
    disposables.push(rootGeo);
  }

  const hiveBranchGeo = buildLimbGeo(
    [
      new THREE.Vector3(dir * 0.25, hp.y + 1.55, 0),
      new THREE.Vector3(dir * 2.1, hp.y + 2.15, 0.05),
      new THREE.Vector3(dir * 3.9, hp.y + 1.95, 0),
      new THREE.Vector3(dir * 5.2, hp.y + 2.85, -0.1),
    ],
    (t) => 0.52 * (1 - t * 0.68),
    12,
    8,
  );
  const hiveBranch = new THREE.Mesh(hiveBranchGeo, barkMat);
  hiveBranch.castShadow = true;
  tree.add(hiveBranch);
  disposables.push(hiveBranchGeo);

  const counterBranches: Array<[number, number, number, number]> = [
    [dir * -3.6, 8.2, 0.8, 10.6],
    [dir * -2.2, 9.0, -2.4, 11.4],
    [dir * 2.8, 9.4, 2.2, 11.8],
    [dir * 2.4, 9.2, -2.2, 11.6],
  ];
  for (const [bx, startY, bz, endY] of counterBranches) {
    const bGeo = buildLimbGeo(
      [
        new THREE.Vector3(0, startY, 0),
        new THREE.Vector3(bx * 0.55, (startY + endY) * 0.5, bz * 0.55),
        new THREE.Vector3(bx, endY, bz),
      ],
      (t) => 0.48 * (1 - t * 0.68),
      8,
      7,
    );
    const bMesh = new THREE.Mesh(bGeo, barkMat);
    bMesh.castShadow = true;
    tree.add(bMesh);
    disposables.push(bGeo);
  }

  tree.add(
    createStorybookCanopy(
      [
        [0, 15.6, 0, 3.1], [dir * 2.7, 14.3, 1.1, 2.6], [dir * -2.6, 14.2, 1.0, 2.55],
        [dir * 2.4, 13.8, -1.8, 2.45], [dir * -2.5, 13.7, -1.7, 2.5], [dir * 4.2, 12.1, 0.4, 2.5],
        [dir * -4.0, 11.8, 0.6, 2.45], [dir * 3.2, 11.5, 2.5, 2.2], [dir * -3.0, 11.4, -2.2, 2.25],
        [0.2, 13.2, 2.6, 2.45], [-0.2, 13.1, -2.6, 2.4],
      ],
      6,
      disposables,
    ),
  );

  const basePetalGeo = new THREE.SphereGeometry(0.18, 6, 5);
  basePetalGeo.scale(1.6, 0.25, 0.7);
  const baseCenterGeo = new THREE.SphereGeometry(0.14, 7, 5);
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xfdfaf0 });
  const lavMat = new THREE.MeshLambertMaterial({ color: 0xb794f4 });
  const yelMat = new THREE.MeshLambertMaterial({ color: 0xf6b926 });
  disposables.push(basePetalGeo, baseCenterGeo, whiteMat, lavMat, yelMat);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const rad = 2.6 + (i % 2) * 0.7;
    const fl = new THREE.Group();
    fl.position.set(Math.cos(a) * rad, 0.35, Math.sin(a) * rad);
    fl.add(new THREE.Mesh(baseCenterGeo, yelMat));
    const pMat = i % 3 === 0 ? lavMat : whiteMat;
    for (let j = 0; j < 5; j++) {
      const pa = (j / 5) * Math.PI * 2;
      const pm = new THREE.Mesh(basePetalGeo, pMat);
      pm.position.set(Math.cos(pa) * 0.22, 0, Math.sin(pa) * 0.22);
      pm.rotation.y = -pa;
      fl.add(pm);
    }
    tree.add(fl);
  }

  return buildHangingHive(side, parent, hiveBump, hiveGlb, disposables);
}
