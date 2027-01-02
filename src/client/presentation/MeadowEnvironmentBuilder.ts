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

function createHeartWingGeometry(): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.08, 0.14, 0.28, 0.22, 0.34, 0.1);
  s.bezierCurveTo(0.38, 0.02, 0.26, -0.04, 0.16, -0.02);
  s.bezierCurveTo(0.28, -0.06, 0.26, -0.22, 0.12, -0.2);
  s.bezierCurveTo(0.04, -0.18, 0.02, -0.08, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 12);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createBarrelGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const y = (t - 0.5) * 1.06;
    const bulge = 1 + Math.sin(t * Math.PI) * 0.14;
    pts.push(new THREE.Vector2(0.46 * bulge, y));
  }
  return new THREE.LatheGeometry(pts, 20);
}

export function buildMeadowEnvironment(isMobile: boolean): MeadowEnvironmentHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];
  let seed = 777;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1. Silky-Smooth Rolling Super-Mario Hills ringing the valley
  const hillGeo = new THREE.SphereGeometry(1, 36, 24);
  const hillColors = [0x58c93f, 0x6fde4d, 0x4db538, 0x8be65c];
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
      flatShading: false,
      roughness: 0.86,
      metalness: 0.0,
    });
    const m = new THREE.Mesh(hillGeo, mat);
    m.position.set(hx, -sy * 0.25, hz);
    m.scale.set(sx, sy, sz);
    m.receiveShadow = true;
    group.add(m);
    disposables.push(mat);
  });

  // Distant pastel Super-Mario sweeping storybook mountains with graceful snow-tipped ridges
  const mtnPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = t * 1.0;
    // Soft bell-curve slope: wide lush base sweeping cleanly to a smooth rounded summit
    const r = t < 0.85 ? Math.pow(1 - t * 0.94, 0.78) : Math.cos(((t - 0.85) / 0.15) * Math.PI * 0.5) * 0.285;
    mtnPts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  const mtnBodyGeo = new THREE.LatheGeometry(mtnPts, 36);
  const capPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = 0.72 + (i / 10) * 0.28;
    const y = t * 1.004;
    const r = (t < 0.85 ? Math.pow(1 - t * 0.94, 0.78) : Math.cos(((t - 0.85) / 0.15) * Math.PI * 0.5) * 0.285) + 0.012;
    capPts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  const mtnCapGeo = new THREE.LatheGeometry(capPts, 36);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xf7fbff,
    emissive: 0xdff0ff,
    emissiveIntensity: 0.18,
    flatShading: false,
    roughness: 0.82,
  });
  disposables.push(mtnBodyGeo, mtnCapGeo, capMat);
  const peakSpecs: Array<[number, number, number, number, number]> = [
    [-64, -56, 30, 24, 0x7cbde0], [-30, -68, 34, 29, 0x90b8ea],
    [6, -74, 38, 33, 0x9db4ec], [40, -66, 32, 27, 0x8cc2e6], [68, -52, 28, 22, 0x7ec9d2],
  ];
  for (const [px, pz, r, h, hex] of peakSpecs) {
    const pm = new THREE.MeshStandardMaterial({ color: hex, flatShading: false, roughness: 0.90 });
    const g = new THREE.Group();
    g.position.set(px, -2, pz);
    const body = new THREE.Mesh(mtnBodyGeo, pm);
    body.scale.set(r, h, r * 0.88);
    const cap = new THREE.Mesh(mtnCapGeo, capMat);
    cap.scale.set(r, h, r * 0.88);
    g.add(body, cap);
    group.add(g);
    disposables.push(pm);
  }

  // 2. Glossy Crystal Meadow Stream & Smooth Rounded Wooden Arch Bridge
  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-42, 0.14, -19.5),
    new THREE.Vector3(-22, 0.14, -22.2),
    new THREE.Vector3(-4, 0.14, -20.5),
    new THREE.Vector3(14, 0.14, -22.8),
    new THREE.Vector3(42, 0.14, -19.8),
  ]);
  const streamGeo = new THREE.TubeGeometry(streamCurve, 72, 2.4, 18, false);
  streamGeo.scale(1, 0.08, 1);
  const streamMat = new THREE.MeshStandardMaterial({
    color: 0x3ed0ff,
    emissive: 0x1094d6,
    emissiveIntensity: 0.28,
    roughness: 0.14,
    metalness: 0.15,
    flatShading: false,
  });
  const streamMesh = new THREE.Mesh(streamGeo, streamMat);
  streamMesh.position.y = 0.2;
  group.add(streamMesh);
  disposables.push(streamGeo, streamMat);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc27e42, flatShading: false, roughness: 0.56 });
  const woodDkMat = new THREE.MeshStandardMaterial({ color: 0x91582a, flatShading: false, roughness: 0.62 });
  const plankGeo = new THREE.CylinderGeometry(0.26, 0.26, 3.25, 16);
  plankGeo.rotateZ(Math.PI / 2);
  plankGeo.scale(1, 0.38, 1.05);
  const postGeo = new THREE.CylinderGeometry(0.115, 0.135, 1.32, 16);
  const capBallGeo = new THREE.SphereGeometry(0.165, 14, 12);
  disposables.push(woodMat, woodDkMat, plankGeo, postGeo, capBallGeo);

  const bridge = new THREE.Group();
  bridge.position.set(-1.0, 0.12, -20.8);
  const railPtsL: THREE.Vector3[] = [];
  const railPtsR: THREE.Vector3[] = [];
  for (let i = -4; i <= 4; i++) {
    const t = i / 4;
    const archY = Math.cos(t * Math.PI * 0.45) * 1.15;
    const pz = i * 0.68;
    const plank = new THREE.Mesh(plankGeo, i % 2 === 0 ? woodMat : woodDkMat);
    plank.position.set(0, archY, pz);
    plank.rotation.x = Math.sin(t * Math.PI * 0.45) * 0.24;
    plank.castShadow = true;
    plank.receiveShadow = true;
    bridge.add(plank);
    railPtsL.push(new THREE.Vector3(-1.42, archY + 1.18, pz));
    railPtsR.push(new THREE.Vector3(1.42, archY + 1.18, pz));
    if (i % 2 === 0) {
      for (const sx of [-1.42, 1.42]) {
        const post = new THREE.Mesh(postGeo, woodDkMat);
        post.position.set(sx, archY + 0.62, pz);
        const cap = new THREE.Mesh(capBallGeo, woodMat);
        cap.position.set(sx, archY + 1.32, pz);
        bridge.add(post, cap);
      }
    }
  }
  const railBridgeL = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPtsL), 24, 0.085, 12, false);
  const railBridgeR = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPtsR), 24, 0.085, 12, false);
  bridge.add(new THREE.Mesh(railBridgeL, woodMat), new THREE.Mesh(railBridgeR, woodMat));
  disposables.push(railBridgeL, railBridgeR);
  group.add(bridge);

  // 3. Smooth Cylindrical Wooden Fences with Spherical Finial Caps
  const railGeo = new THREE.CylinderGeometry(0.082, 0.082, 3.3, 14);
  railGeo.rotateZ(Math.PI / 2);
  const fPostGeo = new THREE.CylinderGeometry(0.125, 0.145, 1.24, 16);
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
    const p1 = new THREE.Mesh(fPostGeo, woodDkMat); p1.position.set(-1.5, 0.62, 0);
    const p2 = new THREE.Mesh(fPostGeo, woodDkMat); p2.position.set(1.5, 0.62, 0);
    const c1 = new THREE.Mesh(capBallGeo, woodMat); c1.position.set(-1.5, 1.26, 0);
    const c2 = new THREE.Mesh(capBallGeo, woodMat); c2.position.set(1.5, 1.26, 0);
    const r1 = new THREE.Mesh(railGeo, woodMat); r1.position.set(0, 0.44, 0);
    const r2 = new THREE.Mesh(railGeo, woodMat); r2.position.set(0, 0.88, 0);
    fg.add(p1, p2, c1, c2, r1, r2);
    group.add(fg);
  }

  // 4. Plump Super-Mario Spotted Toadstools, River Pebbles, Cloud Bushes & Honey Barrels
  const rockGeo = new THREE.SphereGeometry(0.75, 18, 14);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xb2bac2, flatShading: false, roughness: 0.78 });
  const stemGeo = new THREE.CylinderGeometry(0.145, 0.225, 0.52, 16);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xfff5e2, flatShading: false, roughness: 0.58 });
  const capMushGeo = new THREE.SphereGeometry(0.46, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const mushDotGeo = new THREE.SphereGeometry(0.105, 12, 10);
  const mushRedMat = new THREE.MeshStandardMaterial({ color: 0xff3b4f, flatShading: false, roughness: 0.34 });
  const mushGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffcb1c, emissive: 0xff9f00, emissiveIntensity: 0.24, flatShading: false, roughness: 0.3,
  });
  const dotMat = new THREE.MeshStandardMaterial({ color: 0xfffef8, flatShading: false, roughness: 0.42 });
  const bushGeo = new THREE.SphereGeometry(1.0, 20, 14);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x4cc430, flatShading: false, roughness: 0.76 });
  const bushBerryMat = new THREE.MeshStandardMaterial({ color: 0xff82b8, flatShading: false, roughness: 0.32 });
  const barrelGeo = createBarrelGeometry();
  const barrelHoopGeo = new THREE.TorusGeometry(0.51, 0.052, 12, 24);
  barrelHoopGeo.rotateX(Math.PI / 2);
  const hoopMat = new THREE.MeshStandardMaterial({ color: 0x626b75, metalness: 0.55, roughness: 0.36 });
  disposables.push(
    rockGeo, rockMat, stemGeo, stemMat, capMushGeo, mushDotGeo, mushRedMat, mushGoldMat,
    dotMat, bushGeo, bushMat, bushBerryMat, barrelGeo, barrelHoopGeo, hoopMat,
  );

  const spotDirs: Array<[number, number, number]> = [
    [0, 0.42, 0], [0.28, 0.29, 0.12], [-0.26, 0.3, 0.15],
    [0.06, 0.29, -0.3], [-0.14, 0.24, 0.31],
  ];

  for (const side of ['left', 'right'] as const) {
    const tp = TREE_POSITIONS[side];
    const inward = side === 'left' ? 1 : -1;
    for (const [ox, oz] of [[inward * 1.9, 2.3], [inward * 2.9, 1.6]]) {
      const bx = tp.x + ox;
      const bz = tp.z + oz;
      const bg = new THREE.Group();
      bg.position.set(bx, terrainHeight(bx, bz) + 0.52, bz);
      const body = new THREE.Mesh(barrelGeo, woodMat);
      body.castShadow = true;
      const h1 = new THREE.Mesh(barrelHoopGeo, hoopMat); h1.position.y = 0.27;
      const h2 = new THREE.Mesh(barrelHoopGeo, hoopMat); h2.position.y = -0.27;
      bg.add(body, h1, h2);
      group.add(bg);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 1.4 - 0.8;
      const mx = tp.x + Math.cos(a) * 3.4 * inward;
      const mz = tp.z + Math.sin(a) * 3.2;
      const mg = new THREE.Group();
      mg.position.set(mx, terrainHeight(mx, mz), mz);
      mg.scale.setScalar(0.84 + (i % 2) * 0.44);
      const st = new THREE.Mesh(stemGeo, stemMat); st.position.y = 0.26;
      const cp = new THREE.Mesh(capMushGeo, i % 2 === 0 ? mushRedMat : mushGoldMat); cp.position.y = 0.46;
      mg.add(st, cp);
      for (const [dx, dy, dz] of spotDirs) {
        const dot = new THREE.Mesh(mushDotGeo, dotMat);
        dot.position.set(dx, 0.46 + dy, dz);
        dot.scale.set(1, 0.58, 1);
        mg.add(dot);
      }
      group.add(mg);
    }
  }

  const bushCoords: Array<[number, number, number]> = [
    [-26, 9, 1.2], [-22, -13, 1.4], [-11, -15.8, 1.15], [10, -15.5, 1.25],
    [22, -13, 1.35], [26, 10, 1.2], [-18, 14.5, 1.1], [18, 14.5, 1.15],
  ];
  for (const [bx, bz, bs] of bushCoords) {
    const bg = new THREE.Group();
    bg.position.set(bx, terrainHeight(bx, bz) + 0.42 * bs, bz);
    bg.scale.setScalar(bs);
    const b1 = new THREE.Mesh(bushGeo, bushMat); b1.scale.set(1.22, 0.82, 1.0); b1.castShadow = true;
    const b2 = new THREE.Mesh(bushGeo, bushMat); b2.position.set(0.82, -0.08, 0.3); b2.scale.set(0.76, 0.64, 0.76);
    const d1 = new THREE.Mesh(rockGeo, bushBerryMat); d1.position.set(-0.3, 0.58, 0.58); d1.scale.setScalar(0.18);
    const d2 = new THREE.Mesh(rockGeo, bushBerryMat); d2.position.set(0.42, 0.44, 0.68); d2.scale.setScalar(0.15);
    bg.add(b1, b2, d1, d2);
    group.add(bg);
  }
  const rockCoords: Array<[number, number, number]> = [
    [-19, -15.2, 1.1], [18.5, -15.6, 1.2], [-28, -4, 1.5], [28, -5, 1.35],
    [-8, -17.5, 0.9], [7, -17.8, 1.0],
  ];
  for (const [rx, rz, rs] of rockCoords) {
    const rk = new THREE.Mesh(rockGeo, rockMat);
    rk.position.set(rx, terrainHeight(rx, rz) + 0.24 * rs, rz);
    rk.scale.set(rs * 1.22, rs * 0.68, rs);
    rk.rotation.set(rnd() * 0.25, rnd() * Math.PI * 2, rnd() * 0.25);
    rk.castShadow = true;
    rk.receiveShadow = true;
    group.add(rk);
  }

  // 5. Smooth Heart-Winged Pastel Butterflies (InstancedMesh, zero allocations in update!)
  const bfCount = isMobile ? 8 : 14;
  const wingGeo = createHeartWingGeometry();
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
      streamMat.emissiveIntensity = 0.24 + Math.sin(time * 2.2) * 0.08;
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
