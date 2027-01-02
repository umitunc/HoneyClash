import * as THREE from 'three';
import { TREE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import { cloneNamedAsset } from './fxKitHelpers.js';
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

/**
 * Builds the living storybook valley strictly from sculpted Blender MCP assets
 * (`env_scenery.glb`: asymmetric alpine mountains, rolling hills, arch bridge,
 * rustic fences, toadstool trios, staved honey barrels, Metaball flowering bushes,
 * mossy boulders) plus crystal stream and fluttering heart-winged butterflies.
 */
export function buildMeadowEnvironment(
  isMobile: boolean,
  envPack: THREE.Group | null = null,
): MeadowEnvironmentHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];
  let seed = 777;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1. Sculpted Rolling Meadow Hill Ridges ringing the valley
  const hillSpecs: Array<[number, number, number, number, number, number]> = [
    [-46, -26, 9.5, 8.2, 8.0, 0.2], [-20, -38, 12.0, 10.2, 9.5, -0.15],
    [6, -40, 13.5, 11.4, 10.0, 0.1], [30, -36, 11.0, 9.8, 9.0, 0.35],
    [49, -22, 9.5, 7.8, 8.0, -0.4], [-54, 8, 9.0, 7.4, 11.0, 1.4],
    [54, 8, 9.0, 7.6, 11.0, -1.4], [-45, 29, 8.5, 6.2, 7.5, 0.3],
    [45, 29, 8.5, 6.4, 7.5, -0.3],
  ];
  const fallbackHillGeo = new THREE.SphereGeometry(1, 28, 18);
  const fallbackHillMat = new THREE.MeshStandardMaterial({ color: 0x62d442, roughness: 0.86 });
  disposables.push(fallbackHillGeo, fallbackHillMat);

  hillSpecs.forEach(([hx, hz, sx, sy, sz, ry]) => {
    const sculpted = cloneNamedAsset(envPack, 'Env_Hill_Ridge', {
      castShadow: false,
      receiveShadow: true,
    });
    if (sculpted) {
      sculpted.position.set(hx, -0.8, hz);
      sculpted.scale.set(sx, sy, sz);
      sculpted.rotation.y = ry;
      group.add(sculpted);
    } else {
      const m = new THREE.Mesh(fallbackHillGeo, fallbackHillMat);
      m.position.set(hx, -sy * 0.25, hz);
      m.scale.set(sx * 1.6, sy, sz * 1.4);
      m.receiveShadow = true;
      group.add(m);
    }
  });

  // 2. Asymmetric Sculpted Storybook Alpine Mountains with scalloped snow mantles
  const peakSpecs: Array<[number, number, number, number, number, boolean]> = [
    [-64, -56, 30, 26, 0.28, false], [-28, -68, 35, 32, -0.22, true],
    [8, -74, 38, 34, 0.14, false], [42, -66, 32, 29, -0.38, true],
    [70, -52, 28, 24, 0.52, false],
  ];
  for (const [px, pz, sx, sy, ry, alt] of peakSpecs) {
    const mtn = cloneNamedAsset(envPack, alt ? 'Env_Mountain_B' : 'Env_Mountain_A', {
      castShadow: false,
      receiveShadow: false,
    });
    if (mtn) {
      mtn.position.set(px, -1.6, pz);
      mtn.scale.set(sx, sy, sx * 0.92);
      mtn.rotation.y = ry;
      group.add(mtn);
    }
  }

  // 3. Sparkling Crystal Meadow Stream & Sculpted Storybook Arch Bridge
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
    roughness: 0.12,
    metalness: 0.18,
    flatShading: false,
  });
  const streamMesh = new THREE.Mesh(streamGeo, streamMat);
  streamMesh.position.y = 0.2;
  group.add(streamMesh);
  disposables.push(streamGeo, streamMat);

  const bridge = cloneNamedAsset(envPack, 'Env_ArchBridge', {
    castShadow: true,
    receiveShadow: true,
  });
  if (bridge) {
    bridge.position.set(-1.0, 0.05, -20.8);
    bridge.scale.setScalar(1.08);
    group.add(bridge);
  }

  // 4. Sculpted Rustic Split-Rail Wooden Fences
  const fenceRuns: Array<[number, number, number]> = [
    [-21, 15.8, 0.12], [-17.5, 16.2, 0.04], [-14, 16.3, 0],
    [14, 16.3, 0], [17.5, 16.2, -0.04], [21, 15.8, -0.12],
    [-27, -14, Math.PI * 0.46], [27, -14, -Math.PI * 0.46],
  ];
  for (const [fx, fz, ry] of fenceRuns) {
    const fn = cloneNamedAsset(envPack, 'Env_RusticFence', {
      castShadow: true,
      receiveShadow: true,
    });
    if (fn) {
      fn.position.set(fx, terrainHeight(fx, fz) - 0.02, fz);
      fn.rotation.y = ry;
      group.add(fn);
    }
  }

  // 5. Staved Oak Honey Barrels & Fairy-Tale Toadstool Clusters around both Hero Trees
  for (const side of ['left', 'right'] as const) {
    const tp = TREE_POSITIONS[side];
    const inward = side === 'left' ? 1 : -1;
    for (const [ox, oz, sc] of [[inward * 1.9, 2.3, 1.0], [inward * 2.95, 1.55, 0.88]] as const) {
      const brl = cloneNamedAsset(envPack, 'Env_HoneyBarrel', {
        castShadow: true,
        receiveShadow: true,
      });
      if (brl) {
        const bx = tp.x + ox;
        const bz = tp.z + oz;
        brl.position.set(bx, terrainHeight(bx, bz) - 0.02, bz);
        brl.scale.setScalar(sc);
        brl.rotation.y = rnd() * Math.PI * 2;
        group.add(brl);
      }
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 1.3 - 0.65;
      const mx = tp.x + Math.cos(a) * 3.55 * inward;
      const mz = tp.z + Math.sin(a) * 3.15;
      const td = cloneNamedAsset(envPack, 'Env_ToadstoolCluster', {
        castShadow: true,
        receiveShadow: true,
      });
      if (td) {
        td.position.set(mx, terrainHeight(mx, mz) - 0.02, mz);
        td.scale.setScalar(0.95 + (i % 2) * 0.35);
        td.rotation.y = rnd() * Math.PI * 2;
        group.add(td);
      }
    }
  }

  // 6. Metaball-Fused Flowering Shrubs & Mossy Meadow Boulders
  const bushCoords: Array<[number, number, number]> = [
    [-26, 9, 1.35], [-22, -13, 1.5], [-11, -15.8, 1.25], [10, -15.5, 1.35],
    [22, -13, 1.45], [26, 10, 1.3], [-18, 14.5, 1.15], [18, 14.5, 1.2],
  ];
  for (const [bx, bz, bs] of bushCoords) {
    const bsh = cloneNamedAsset(envPack, 'Env_FloweringBush', {
      castShadow: true,
      receiveShadow: true,
    });
    if (bsh) {
      bsh.position.set(bx, terrainHeight(bx, bz) - 0.04, bz);
      bsh.scale.setScalar(bs);
      bsh.rotation.y = rnd() * Math.PI * 2;
      group.add(bsh);
    }
  }

  const rockCoords: Array<[number, number, number]> = [
    [-19, -15.2, 1.25], [18.5, -15.6, 1.35], [-28, -4, 1.6], [28, -5, 1.45],
    [-8, -17.5, 1.05], [7, -17.8, 1.15],
  ];
  for (const [rx, rz, rs] of rockCoords) {
    const rk = cloneNamedAsset(envPack, 'Env_MossyBoulder', {
      castShadow: true,
      receiveShadow: true,
    });
    if (rk) {
      rk.position.set(rx, terrainHeight(rx, rz) - 0.04, rz);
      rk.scale.setScalar(rs);
      rk.rotation.y = rnd() * Math.PI * 2;
      group.add(rk);
    }
  }

  // 7. Smooth Heart-Winged Pastel Butterflies (InstancedMesh, zero allocations in update!)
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
