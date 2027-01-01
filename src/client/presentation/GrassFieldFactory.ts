import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { IAssetProvider } from '../infrastructure/AssetRegistry.js';

export interface GrassFieldHandle extends IDisposable {
  readonly group: THREE.Group;
  update(time: number): void;
}

function terrainHeight(x: number, z: number): number {
  const edge = Math.max(0, Math.hypot(x * 0.65, z) - 18) * 0.08;
  return (
    Math.sin(x * 0.09) * Math.cos(z * 0.09) * 0.42 +
    Math.sin(x * 0.04 + z * 0.05) * 0.28 +
    edge * edge * 0.6
  );
}

/**
 * Clean, cheerful Mario-style stylized green meadow texture:
 * soft vibrant grass tiles with gentle alternating meadow-green patches and zero visual noise.
 */
function createMarioMeadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;

  // Soft alternating Nintendo / Mario meadow-green squares
  ctx.fillStyle = '#58c042';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#4eb43a';
  ctx.fillRect(0, 0, half, half);
  ctx.fillRect(half, half, half, half);

  // Subtle soft rounded highlight spots for storybook warmth
  ctx.fillStyle = 'rgba(134, 224, 92, 0.22)';
  for (const [cx, cy, r] of [
    [34, 40, 22],
    [186, 54, 26],
    [82, 190, 24],
    [206, 198, 20],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 11);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class GrassFieldFactory {
  async create(_assets: IAssetProvider, isMobile: boolean): Promise<GrassFieldHandle> {
    const group = new THREE.Group();
    const disposables: Array<{ dispose(): void }> = [];

    const groundMap = createMarioMeadowTexture();
    const groundGeo = new THREE.PlaneGeometry(140, 110, 48, 40);
    groundGeo.rotateX(-Math.PI / 2);
    const posAttr = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setY(i, terrainHeight(posAttr.getX(i), posAttr.getZ(i)));
    }
    groundGeo.computeVertexNormals();

    // Clean smooth Mario-style stylized green meadow ground
    const groundMat = new THREE.MeshLambertMaterial({
      map: groundMap,
      color: 0xffffff,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    group.add(ground);
    disposables.push(groundMap, groundGeo, groundMat);

    // Cute tiny scattered meadow wildflowers sitting cleanly on the smooth green ground
    const wildCount = isMobile ? 110 : 240;
    const petalGeo = new THREE.ConeGeometry(0.16, 0.06, 6);
    petalGeo.translate(0, 0.12, 0);
    const petalMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const wildBlossoms = new THREE.InstancedMesh(petalGeo, petalMat, wildCount);
    const centerGeo = new THREE.SphereGeometry(0.06, 6, 5);
    centerGeo.translate(0, 0.15, 0);
    const centerMat = new THREE.MeshLambertMaterial({ color: 0xffc312 });
    const wildCenters = new THREE.InstancedMesh(centerGeo, centerMat, wildCount);
    const palette = [0xfffdf5, 0xfffdf5, 0xb88cf6, 0xffd43b, 0xff9ebb];

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < wildCount; i++) {
      const rx = (Math.random() - 0.5) * 56;
      const rz = (Math.random() - 0.5) * 34;
      dummy.position.set(rx, terrainHeight(rx, rz), rz);
      dummy.rotation.set(
        (Math.random() - 0.5) * 0.15,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 0.15,
      );
      dummy.scale.setScalar(0.65 + Math.random() * 0.65);
      dummy.updateMatrix();
      wildBlossoms.setMatrixAt(i, dummy.matrix);
      wildCenters.setMatrixAt(i, dummy.matrix);
      col.setHex(palette[i % palette.length]);
      wildBlossoms.setColorAt(i, col);
    }
    wildBlossoms.instanceMatrix.needsUpdate = true;
    wildCenters.instanceMatrix.needsUpdate = true;
    if (wildBlossoms.instanceColor) wildBlossoms.instanceColor.needsUpdate = true;
    group.add(wildBlossoms, wildCenters);
    disposables.push(petalGeo, petalMat, centerGeo, centerMat);

    return {
      group,
      update(_time: number): void {
        // Clean static stylized meadow ground (no grass-blade wind shader overhead)
      },
      dispose(): void {
        for (const d of disposables) d.dispose();
      },
    };
  }
}
