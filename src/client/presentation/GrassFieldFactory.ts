import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { IAssetProvider } from '../infrastructure/AssetRegistry.js';

export interface GrassFieldHandle extends IDisposable {
  readonly group: THREE.Group;
  update(time: number): void;
}

export function terrainHeight(x: number, z: number): number {
  const edge = Math.max(0, Math.hypot(x * 0.62, z) - 21) * 0.085;
  return (
    Math.sin(x * 0.09) * Math.cos(z * 0.09) * 0.36 +
    Math.sin(x * 0.04 + z * 0.05) * 0.22 +
    edge * edge * 0.65
  );
}

/**
 * Rich sunlit storybook meadow texture: lush alternating spring-green lawn stripes,
 * sunny clover clearings, and a warm golden-pebble garden border path.
 */
function createStorybookMeadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;

  // Vibrant sunlit spring-green checkerboard / painterly patches
  ctx.fillStyle = '#62d442';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#56c739';
  const tile = size / 4;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      if ((gx + gy) % 2 === 0) ctx.fillRect(gx * tile, gy * tile, tile, tile);
    }
  }

  let seed = 420;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 65; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 18 + rnd() * 34;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(154, 240, 92, 0.22)' : 'rgba(62, 168, 42, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle cute clover flecks
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(182, 248, 120, 0.32)' : 'rgba(42, 134, 30, 0.20)';
    ctx.beginPath();
    ctx.ellipse(rnd() * size, rnd() * size, 3 + rnd() * 5, 2 + rnd() * 3, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Builds a cute 3-blade chunky low-poly grass tuft BufferGeometry. */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const blades: Array<[number, number, number, number]> = [
    [0.0, 0.0, 0.56, 0.0],
    [-0.14, 0.08, 0.42, 0.48],
    [0.14, -0.06, 0.44, -0.44],
  ];
  for (const [ox, oz, h, tilt] of blades) {
    const hw = 0.095;
    const tx = ox + Math.sin(tilt) * h * 0.42;
    const tz = oz + Math.cos(tilt) * h * 0.08;
    // Front triangle face
    positions.push(
      ox - hw, 0, oz,
      ox + hw, 0, oz,
      tx, h, tz,
    );
    // Crossed second angle for fullness from all camera angles
    positions.push(
      ox, 0, oz - hw,
      ox, 0, oz + hw,
      tx, h, tz,
    );
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export class GrassFieldFactory {
  async create(_assets: IAssetProvider, isMobile: boolean): Promise<GrassFieldHandle> {
    const group = new THREE.Group();
    const disposables: Array<{ dispose(): void }> = [];

    const groundMap = createStorybookMeadowTexture();
    const groundGeo = new THREE.PlaneGeometry(168, 132, 56, 46);
    groundGeo.rotateX(-Math.PI / 2);
    const posAttr = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setY(i, terrainHeight(posAttr.getX(i), posAttr.getZ(i)));
    }
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshStandardMaterial({
      map: groundMap,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    group.add(ground);
    disposables.push(groundMap, groundGeo, groundMat);

    // Subtle warm golden-sand oval meadow path framing the central arena
    const pathGeo = new THREE.RingGeometry(19.2, 21.4, 48);
    pathGeo.rotateX(-Math.PI / 2);
    pathGeo.scale(1.18, 1.0, 0.72);
    const pathMat = new THREE.MeshStandardMaterial({
      color: 0xf4dc9c,
      roughness: 0.95,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const pathMesh = new THREE.Mesh(pathGeo, pathMat);
    pathMesh.position.y = 0.06;
    pathMesh.receiveShadow = true;
    group.add(pathMesh);
    disposables.push(pathGeo, pathMat);

    // Wind-swayed 3D low-poly grass tufts (GPU vertex shader, zero CPU loop!)
    const uTime = { value: 0 };
    const tuftCount = isMobile ? 220 : 520;
    const tuftGeo = createGrassTuftGeometry();
    const tuftMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    tuftMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hFac = clamp(position.y / 0.56, 0.0, 1.0);
          #ifdef USE_INSTANCING
            vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            transformed.x += sin(uTime * 2.2 + ip.x * 0.35 + ip.z * 0.25) * 0.14 * hFac;
            transformed.z += cos(uTime * 1.7 + ip.z * 0.32) * 0.08 * hFac;
          #endif`,
        );
    };
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
    tufts.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const grassPalette = [0x4cc42f, 0x67d93e, 0x82e64d, 0x3ead26];
    let seed = 2027;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < tuftCount; i++) {
      const rx = (rnd() - 0.5) * 66;
      const rz = (rnd() - 0.5) * 42;
      dummy.position.set(rx, terrainHeight(rx, rz) - 0.02, rz);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      const sc = 0.72 + rnd() * 0.9;
      dummy.scale.set(sc, sc * (0.8 + rnd() * 0.5), sc);
      dummy.updateMatrix();
      tufts.setMatrixAt(i, dummy.matrix);
      col.setHex(grassPalette[i % grassPalette.length]);
      tufts.setColorAt(i, col);
    }
    tufts.instanceMatrix.needsUpdate = true;
    if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
    group.add(tufts);
    disposables.push(tuftGeo, tuftMat);

    // Cute scattered mini meadow wildflowers (non-interactive ambient joy!)
    const wildCount = isMobile ? 120 : 260;
    const petalGeo = new THREE.CylinderGeometry(0.18, 0.06, 0.06, 6);
    petalGeo.translate(0, 0.14, 0);
    const petalMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const wildBlossoms = new THREE.InstancedMesh(petalGeo, petalMat, wildCount);
    const centerGeo = new THREE.SphereGeometry(0.065, 6, 5);
    centerGeo.translate(0, 0.18, 0);
    const centerMat = new THREE.MeshLambertMaterial({ color: 0xffd124 });
    const wildCenters = new THREE.InstancedMesh(centerGeo, centerMat, wildCount);
    const fPalette = [0xfffdf5, 0xffd942, 0xff9ec2, 0xb896ff, 0x8be9ff];

    for (let i = 0; i < wildCount; i++) {
      const rx = (rnd() - 0.5) * 60;
      const rz = (rnd() - 0.5) * 38;
      dummy.position.set(rx, terrainHeight(rx, rz), rz);
      dummy.rotation.set((rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12);
      dummy.scale.setScalar(0.62 + rnd() * 0.65);
      dummy.updateMatrix();
      wildBlossoms.setMatrixAt(i, dummy.matrix);
      wildCenters.setMatrixAt(i, dummy.matrix);
      col.setHex(fPalette[i % fPalette.length]);
      wildBlossoms.setColorAt(i, col);
    }
    wildBlossoms.instanceMatrix.needsUpdate = true;
    wildCenters.instanceMatrix.needsUpdate = true;
    if (wildBlossoms.instanceColor) wildBlossoms.instanceColor.needsUpdate = true;
    group.add(wildBlossoms, wildCenters);
    disposables.push(petalGeo, petalMat, centerGeo, centerMat);

    return {
      group,
      update(time: number): void {
        uTime.value = time;
      },
      dispose(): void {
        for (const d of disposables) d.dispose();
      },
    };
  }
}
