import * as THREE from 'three';
import { HIVE_POSITIONS, TREE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { TeamSide } from '../../shared/domain/types.js';
import { buildLimbGeo } from './bee/beeGeometry.js';

export interface HiveRig {
  pivot: THREE.Group;
  dangerRing: THREE.Mesh;
}

let cachedStylizedBark: THREE.CanvasTexture | null = null;
let cachedHiveTex: THREE.CanvasTexture | null = null;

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

  // Soft hand-painted vertical wood grooves & warm highlights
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

/** Creates a single cute faceted storybook puff with sunlit lime top -> deep forest underside. */
function buildFacetedPuffGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const cTop = new THREE.Color(0xb8d94e); // sunlit yellow-lime tip (tree.png!)
  const cMid = new THREE.Color(0x6da833); // vibrant meadow green
  const cBot = new THREE.Color(0x2f6127); // cozy shaded forest underside
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const bump =
      1 +
      0.09 * Math.sin(v.x * 2.4 + seed) * Math.cos(v.y * 2.1 - seed) +
      0.06 * Math.sin(v.z * 3.1 + seed * 1.7);
    v.multiplyScalar(bump);
    // Slightly flatten bottom & plump top for cute rounded cloud silhouette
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
    flatShading: true,
    roughness: 0.86,
    metalness: 0.0,
  });
  disposables.push(puffMat);

  // Cute pointed leaf sprig geometry sticking out around puff silhouettes
  const leafGeo = new THREE.ConeGeometry(0.24, 0.78, 4);
  leafGeo.scale(1.0, 1.0, 0.35);
  leafGeo.translate(0, 0.32, 0);
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    flatShading: true,
    roughness: 0.8,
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
      const phi = 0.25 + rnd() * 1.45; // upper & outer rim like tree.png
      dir.set(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta),
      ).normalize();
      dummy.position.set(
        px + dir.x * r * 0.92,
        py + dir.y * r * 0.88,
        pz + dir.z * r * 0.92,
      );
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
  const teamHex = side === 'left' ? 0xf5b82e : 0x38c6f4;

  const tree = new THREE.Group();
  tree.position.set(tp.x, 0, tp.z);
  parent.add(tree);

  // 1. Charming curved S-bend trunk matching tree.png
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

  // 2. Smooth flaring storybook roots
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

  // 3. Graceful hive branch + upward forked twin branches (tree.png silhouette!)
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

  // 4. Cute multi-puff faceted tree.png canopy (11 rounded overlapping puffs + leaf sprigs!)
  const canopy = createStorybookCanopy(
    [
      [0, 15.6, 0, 3.1],
      [dir * 2.7, 14.3, 1.1, 2.6],
      [dir * -2.6, 14.2, 1.0, 2.55],
      [dir * 2.4, 13.8, -1.8, 2.45],
      [dir * -2.5, 13.7, -1.7, 2.5],
      [dir * 4.2, 12.1, 0.4, 2.5],
      [dir * -4.0, 11.8, 0.6, 2.45],
      [dir * 3.2, 11.5, 2.5, 2.2],
      [dir * -3.0, 11.4, -2.2, 2.25],
      [0.2, 13.2, 2.6, 2.45],
      [-0.2, 13.1, -2.6, 2.4],
    ],
    6,
    disposables,
  );
  tree.add(canopy);

  // 5. Cute little daisy & lavender ring right around the tree roots (like tree.png!)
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

  // 6. Sculpted Hanging Golden Beehive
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

  // Team sash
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

  // Danger ring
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
