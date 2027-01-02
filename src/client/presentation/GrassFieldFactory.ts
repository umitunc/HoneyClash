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

  // Lush organic sunlit spring-green meadow (smooth painterly patches, zero grid lines)
  const baseGrad = ctx.createRadialGradient(size * 0.5, size * 0.5, 40, size * 0.5, size * 0.5, size * 0.72);
  baseGrad.addColorStop(0, '#72df48');
  baseGrad.addColorStop(1, '#58c93a');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  let seed = 420;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Soft seamless wrapped painterly grass patches
  for (let i = 0; i < 46; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 34 + rnd() * 58;
    const isLight = i % 3 !== 0;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, r);
        g.addColorStop(0, isLight ? 'rgba(154, 242, 92, 0.22)' : 'rgba(64, 174, 42, 0.16)');
        g.addColorStop(1, 'rgba(98, 212, 66, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Soft clover & sunlit blade flecks
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(182, 248, 118, 0.28)' : 'rgba(54, 162, 34, 0.18)';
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

/**
 * Builds a plush 3-blade curved Super-Mario grass tuft with 4-segment arching ribbons
 * and rich base-to-tip vertex color gradient (#3da828 -> #8cf052).
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const baseCol = new THREE.Color(0x4fc934);
  const midCol = new THREE.Color(0x74e244);
  const tipCol = new THREE.Color(0xa6f966);
  const tmp = new THREE.Color();

  const blades: Array<[number, number, number, number, number]> = [
    [0.0, 0.0, 0.56, 0.0, 0.16],
    [-0.13, 0.07, 0.44, 0.58, 0.22],
    [0.13, -0.05, 0.46, -0.54, 0.22],
  ];
  const segs = 4;

  const sampleCol = (t: number, out: THREE.Color) => {
    if (t < 0.55) out.copy(baseCol).lerp(midCol, t / 0.55);
    else out.copy(midCol).lerp(tipCol, (t - 0.55) / 0.45);
  };

  for (const [ox, oz, h, yaw, bend] of blades) {
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    const sideX = dirZ;
    const sideZ = -dirX;

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const y0 = Math.sin(t0 * Math.PI * 0.48) * h;
      const y1 = Math.sin(t1 * Math.PI * 0.48) * h;
      const arch0 = t0 * t0 * h * bend;
      const arch1 = t1 * t1 * h * bend;
      const cx0 = ox + dirX * arch0;
      const cz0 = oz + dirZ * arch0;
      const cx1 = ox + dirX * arch1;
      const cz1 = oz + dirZ * arch1;
      // Softly rounded blade silhouette tapering gently into a cute tip
      const hw0 = 0.088 * Math.pow(1 - t0 * 0.88, 0.65);
      const hw1 = s === segs - 1 ? 0.0 : 0.088 * Math.pow(1 - t1 * 0.88, 0.65);

      sampleCol(t0, tmp);
      const r0 = tmp.r, g0 = tmp.g, b0 = tmp.b;
      sampleCol(t1, tmp);
      const r1 = tmp.r, g1 = tmp.g, b1 = tmp.b;

      const l0x = cx0 - sideX * hw0, l0z = cz0 - sideZ * hw0;
      const r0x = cx0 + sideX * hw0, r0z = cz0 + sideZ * hw0;
      const l1x = cx1 - sideX * hw1, l1z = cz1 - sideZ * hw1;
      const r1x = cx1 + sideX * hw1, r1z = cz1 + sideZ * hw1;

      positions.push(l0x, y0, l0z, r0x, y0, r0z, r1x, y1, r1z);
      colors.push(r0, g0, b0, r0, g0, b0, r1, g1, b1);
      if (s < segs - 1) {
        positions.push(l0x, y0, l0z, r1x, y1, r1z, l1x, y1, l1z);
        colors.push(r0, g0, b0, r1, g1, b1, r1, g1, b1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Builds a smooth 5-petal rounded daisy blossom geometry for ambient wildflowers. */
function createMiniBlossomGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const petals = 5;
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const lobe = Math.pow(0.5 + 0.5 * Math.cos(a * petals), 0.72);
    const r = 0.075 + lobe * 0.135;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.14, 0);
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
    const pathGeo = new THREE.RingGeometry(19.2, 21.4, 96);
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
      vertexColors: true,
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
    // Neutral sunlit tints because vertex colors already carry the lush spring-green gradient
    const grassPalette = [0xffffff, 0xf2ffe0, 0xe8ffd8, 0xfffce2];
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

    // Cute scattered smooth 5-petal meadow wildflowers (non-interactive ambient joy!)
    const wildCount = isMobile ? 120 : 260;
    const petalGeo = createMiniBlossomGeometry();
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48 });
    const wildBlossoms = new THREE.InstancedMesh(petalGeo, petalMat, wildCount);
    const centerGeo = new THREE.SphereGeometry(0.074, 12, 10);
    centerGeo.scale(1, 0.72, 1);
    centerGeo.translate(0, 0.19, 0);
    const centerMat = new THREE.MeshStandardMaterial({ color: 0xffd124, roughness: 0.42 });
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
