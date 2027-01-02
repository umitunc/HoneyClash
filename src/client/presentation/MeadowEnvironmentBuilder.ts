import * as THREE from 'three';
import { TREE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import { terrainHeight } from './GrassFieldFactory.js';

interface ButterflyData {
  cx: number;
  cz: number;
  cy: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

export interface MeadowEnvironmentHandle extends IDisposable {
  readonly group: THREE.Group;
  update(time: number): void;
}

export function buildMeadowEnvironment(isMobile: boolean): MeadowEnvironmentHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];
  let seed = 777;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1. Rolling Low-Poly Hills & Pastel Distant Mountains ringing the valley
  const hillGeo = new THREE.IcosahedronGeometry(1, 1);
  const hillColors = [0x58c43e, 0x70d94b, 0x4db038, 0x8be25c];
  disposables.push(hillGeo);
  const hillSpecs: Array<[number, number, number, number, number]> = [
    [-46, -26, 16, 7.5, 12], [-22, -38, 22, 9.2, 14], [4, -40, 24, 10.5, 14],
    [28, -36, 20, 8.8, 13], [48, -22, 16, 7.2, 12],
    [-52, 8, 14, 6.2, 16], [52, 8, 14, 6.5, 16],
    [-44, 28, 15, 5.2, 11], [44, 28, 15, 5.5, 11],
  ];
  hillSpecs.forEach(([hx, hz, sx, sy, sz], idx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: hillColors[idx % hillColors.length],
      flatShading: true,
      roughness: 0.94,
    });
    const m = new THREE.Mesh(hillGeo, mat);
    m.position.set(hx, -sy * 0.25, hz);
    m.scale.set(sx, sy, sz);
    m.receiveShadow = true;
    group.add(m);
    disposables.push(mat);
  });

  // Distant pastel storybook mountain peaks with snowy caps
  const peakGeo = new THREE.ConeGeometry(1, 1, 6);
  const capGeo = new THREE.ConeGeometry(0.36, 0.34, 6);
  capGeo.translate(0, 0.34, 0);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, flatShading: true, roughness: 0.92 });
  disposables.push(peakGeo, capGeo, capMat);
  const peakSpecs: Array<[number, number, number, number, number]> = [
    [-64, -56, 22, 26, 0x7cb8d8], [-32, -68, 26, 32, 0x90b2e6],
    [6, -72, 28, 36, 0x9faae8], [40, -66, 24, 30, 0x8bbde0], [68, -52, 22, 24, 0x7ec5cb],
  ];
  for (const [px, pz, r, h, hex] of peakSpecs) {
    const pm = new THREE.MeshStandardMaterial({ color: hex, flatShading: true, roughness: 0.95 });
    const g = new THREE.Group();
    g.position.set(px, h * 0.42 - 1, pz);
    const body = new THREE.Mesh(peakGeo, pm);
    body.scale.set(r, h, r);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.scale.set(r, h, r);
    g.add(body, cap);
    group.add(g);
    disposables.push(pm);
  }

  // 2. Sparkling Crystal Meadow Stream & Cute Wooden Arch Bridge (north backdrop)
  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-42, 0.14, -19.5),
    new THREE.Vector3(-22, 0.14, -22.2),
    new THREE.Vector3(-4, 0.14, -20.5),
    new THREE.Vector3(14, 0.14, -22.8),
    new THREE.Vector3(42, 0.14, -19.8),
  ]);
  const streamGeo = new THREE.TubeGeometry(streamCurve, 40, 2.35, 6, false);
  streamGeo.scale(1, 0.08, 1);
  const streamMat = new THREE.MeshStandardMaterial({
    color: 0x3ec8ff,
    emissive: 0x1088cc,
    emissiveIntensity: 0.24,
    roughness: 0.18,
    metalness: 0.12,
    flatShading: true,
  });
  const streamMesh = new THREE.Mesh(streamGeo, streamMat);
  streamMesh.position.y = 0.2;
  group.add(streamMesh);
  disposables.push(streamGeo, streamMat);

  // Cute Low-Poly Wooden Arch Bridge spanning the stream at x = 0
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb8763e, flatShading: true, roughness: 0.86 });
  const woodDkMat = new THREE.MeshStandardMaterial({ color: 0x8a5226, flatShading: true, roughness: 0.90 });
  const plankGeo = new THREE.BoxGeometry(3.2, 0.2, 0.56);
  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.35, 6);
  disposables.push(woodMat, woodDkMat, plankGeo, postGeo);

  const bridge = new THREE.Group();
  bridge.position.set(-1.0, 0.12, -20.8);
  for (let i = -4; i <= 4; i++) {
    const t = i / 4;
    const archY = Math.cos(t * Math.PI * 0.45) * 1.15;
    const plank = new THREE.Mesh(plankGeo, i % 2 === 0 ? woodMat : woodDkMat);
    plank.position.set(0, archY, i * 0.68);
    plank.rotation.x = Math.sin(t * Math.PI * 0.45) * 0.28;
    plank.castShadow = true;
    plank.receiveShadow = true;
    bridge.add(plank);
    if (i % 2 === 0) {
      for (const sx of [-1.42, 1.42]) {
        const post = new THREE.Mesh(postGeo, woodDkMat);
        post.position.set(sx, archY + 0.62, i * 0.68);
        bridge.add(post);
      }
    }
  }
  group.add(bridge);

  // 3. Rustic Low-Poly Wooden Fences along the south & side edges (keeping center open)
  const railGeo = new THREE.BoxGeometry(3.4, 0.16, 0.14);
  const fPostGeo = new THREE.BoxGeometry(0.24, 1.25, 0.24);
  disposables.push(railGeo, fPostGeo);
  const fenceRuns: Array<[number, number, number]> = [
    [-21, 15.8, 0.12], [-17.5, 16.2, 0.04], [-14, 16.3, 0],
    [14, 16.3, 0], [17.5, 16.2, -0.04], [21, 15.8, -0.12],
    [-27, -14, Math.PI * 0.46], [27, -14, -Math.PI * 0.46],
  ];
  for (const [fx, fz, ry] of fenceRuns) {
    const fg = new THREE.Group();
    fg.position.set(fx, terrainHeight(fx, fz), fz);
    fg.rotation.y = ry;
    const p1 = new THREE.Mesh(fPostGeo, woodDkMat); p1.position.set(-1.5, 0.58, 0);
    const p2 = new THREE.Mesh(fPostGeo, woodDkMat); p2.position.set(1.5, 0.58, 0);
    const r1 = new THREE.Mesh(railGeo, woodMat); r1.position.set(0, 0.44, 0);
    const r2 = new THREE.Mesh(railGeo, woodMat); r2.position.set(0, 0.88, 0);
    fg.add(p1, p2, r1, r2);
    group.add(fg);
  }

  // 4. Cute Fairy-Tale Red/White Mushrooms, Mossy Rocks, Bushes & Honey Barrels
  const rockGeo = new THREE.DodecahedronGeometry(0.75, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xaab2ba, flatShading: true, roughness: 0.92 });
  const stemGeo = new THREE.CylinderGeometry(0.14, 0.20, 0.5, 7);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xfff3de, flatShading: true, roughness: 0.84 });
  const capMushGeo = new THREE.ConeGeometry(0.46, 0.36, 7);
  const mushRedMat = new THREE.MeshStandardMaterial({ color: 0xff4659, flatShading: true, roughness: 0.72 });
  const mushGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffcc22, emissive: 0xff9f00, emissiveIntensity: 0.22, flatShading: true, roughness: 0.65,
  });
  const bushGeo = new THREE.IcosahedronGeometry(1.0, 1);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x4bbf2f, flatShading: true, roughness: 0.90 });
  const bushBerryMat = new THREE.MeshStandardMaterial({ color: 0xff82b2, flatShading: true, roughness: 0.6 });
  const barrelGeo = new THREE.CylinderGeometry(0.54, 0.50, 1.05, 8);
  const barrelHoopGeo = new THREE.TorusGeometry(0.53, 0.055, 6, 12);
  barrelHoopGeo.rotateX(Math.PI / 2);
  const hoopMat = new THREE.MeshStandardMaterial({ color: 0x5c646d, metalness: 0.45, roughness: 0.5 });
  disposables.push(
    rockGeo, rockMat, stemGeo, stemMat, capMushGeo, mushRedMat, mushGoldMat,
    bushGeo, bushMat, bushBerryMat, barrelGeo, barrelHoopGeo, hoopMat,
  );

  // Place props around both Hero Trees + outer meadow rim
  for (const side of ['left', 'right'] as const) {
    const tp = TREE_POSITIONS[side];
    const inward = side === 'left' ? 1 : -1;
    // Cute wooden honey barrels by tree base
    for (const [ox, oz] of [[inward * 1.9, 2.3], [inward * 2.9, 1.6]]) {
      const bx = tp.x + ox;
      const bz = tp.z + oz;
      const bg = new THREE.Group();
      bg.position.set(bx, terrainHeight(bx, bz) + 0.5, bz);
      const body = new THREE.Mesh(barrelGeo, woodMat);
      body.castShadow = true;
      const h1 = new THREE.Mesh(barrelHoopGeo, hoopMat); h1.position.y = 0.28;
      const h2 = new THREE.Mesh(barrelHoopGeo, hoopMat); h2.position.y = -0.28;
      bg.add(body, h1, h2);
      group.add(bg);
    }
    // Red & golden fairy-tale mushrooms near tree roots
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 1.4 - 0.8;
      const mx = tp.x + Math.cos(a) * 3.4 * inward;
      const mz = tp.z + Math.sin(a) * 3.2;
      const mg = new THREE.Group();
      mg.position.set(mx, terrainHeight(mx, mz), mz);
      mg.scale.setScalar(0.8 + (i % 2) * 0.45);
      const st = new THREE.Mesh(stemGeo, stemMat); st.position.y = 0.25;
      const cp = new THREE.Mesh(capMushGeo, i % 2 === 0 ? mushRedMat : mushGoldMat); cp.position.y = 0.55;
      mg.add(st, cp);
      group.add(mg);
    }
  }

  // Scattered outer rocks & flowering bushes
  const bushCoords: Array<[number, number, number]> = [
    [-26, 9, 1.2], [-22, -13, 1.4], [-11, -15.8, 1.15], [10, -15.5, 1.25],
    [22, -13, 1.35], [26, 10, 1.2], [-18, 14.5, 1.1], [18, 14.5, 1.15],
  ];
  for (const [bx, bz, bs] of bushCoords) {
    const bg = new THREE.Group();
    bg.position.set(bx, terrainHeight(bx, bz) + 0.4 * bs, bz);
    bg.scale.setScalar(bs);
    const b1 = new THREE.Mesh(bushGeo, bushMat); b1.scale.set(1.2, 0.78, 1.0); b1.castShadow = true;
    const b2 = new THREE.Mesh(bushGeo, bushMat); b2.position.set(0.8, -0.1, 0.3); b2.scale.set(0.75, 0.62, 0.75);
    const d1 = new THREE.Mesh(rockGeo, bushBerryMat); d1.position.set(-0.3, 0.55, 0.55); d1.scale.setScalar(0.22);
    const d2 = new THREE.Mesh(rockGeo, bushBerryMat); d2.position.set(0.4, 0.42, 0.65); d2.scale.setScalar(0.18);
    bg.add(b1, b2, d1, d2);
    group.add(bg);
  }
  const rockCoords: Array<[number, number, number]> = [
    [-19, -15.2, 1.1], [18.5, -15.6, 1.2], [-28, -4, 1.5], [28, -5, 1.35],
    [-8, -17.5, 0.9], [7, -17.8, 1.0],
  ];
  for (const [rx, rz, rs] of rockCoords) {
    const rk = new THREE.Mesh(rockGeo, rockMat);
    rk.position.set(rx, terrainHeight(rx, rz) + 0.25 * rs, rz);
    rk.scale.set(rs * 1.2, rs * 0.72, rs);
    rk.rotation.set(rnd(), rnd(), rnd());
    rk.castShadow = true;
    rk.receiveShadow = true;
    group.add(rk);
  }

  // 5. Fluttering 3D Pastel Butterflies (InstancedMesh wings, zero allocations in update!)
  const bfCount = isMobile ? 8 : 14;
  const wingGeo = new THREE.PlaneGeometry(0.32, 0.22);
  wingGeo.translate(0.16, 0, 0);
  const wingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const wingsL = new THREE.InstancedMesh(wingGeo, wingMat, bfCount);
  const wingsR = new THREE.InstancedMesh(wingGeo, wingMat, bfCount);
  const bfColors = [0xff8cc6, 0xffe44d, 0x72dcff, 0xc3a0ff, 0xffad66];
  const bfData: ButterflyData[] = [];
  const col = new THREE.Color();
  for (let i = 0; i < bfCount; i++) {
    bfData.push({
      cx: (rnd() - 0.5) * 34,
      cz: (rnd() - 0.5) * 20,
      cy: 2.2 + rnd() * 5.2,
      rx: 2.4 + rnd() * 3.8,
      rz: 1.8 + rnd() * 3.0,
      speed: 0.45 + rnd() * 0.45,
      phase: rnd() * Math.PI * 2,
      flapSpeed: 11 + rnd() * 5,
    });
    col.setHex(bfColors[i % bfColors.length]);
    wingsL.setColorAt(i, col);
    wingsR.setColorAt(i, col);
  }
  if (wingsL.instanceColor) wingsL.instanceColor.needsUpdate = true;
  if (wingsR.instanceColor) wingsR.instanceColor.needsUpdate = true;
  group.add(wingsL, wingsR);
  disposables.push(wingGeo, wingMat);

  const dummy = new THREE.Object3D();

  return {
    group,
    update(time: number): void {
      // Gentle water shimmer
      streamMat.emissiveIntensity = 0.20 + Math.sin(time * 2.2) * 0.08;

      for (let i = 0; i < bfCount; i++) {
        const b = bfData[i];
        const t = time * b.speed + b.phase;
        const x = b.cx + Math.cos(t) * b.rx;
        const z = b.cz + Math.sin(t * 2) * b.rz * 0.5;
        const y = b.cy + Math.sin(t * 3.1) * 0.55;
        const yaw = Math.atan2(-Math.sin(t) * b.rx, Math.cos(t * 2) * b.rz);
        const flap = Math.sin(time * b.flapSpeed + b.phase) * 0.95;

        dummy.position.set(x, y, z);
        dummy.rotation.set(0, yaw, flap);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        wingsL.setMatrixAt(i, dummy.matrix);

        dummy.rotation.set(0, yaw, Math.PI - flap);
        dummy.updateMatrix();
        wingsR.setMatrixAt(i, dummy.matrix);
      }
      wingsL.instanceMatrix.needsUpdate = true;
      wingsR.instanceMatrix.needsUpdate = true;
    },
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
