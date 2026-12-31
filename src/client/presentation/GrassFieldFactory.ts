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

function createProceduralGrassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3f6a28';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.strokeStyle = i % 2 === 0 ? '#558732' : '#2f521c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 4, y - (4 + Math.random() * 8));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBladeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    -0.085, 0.0, 0.0,
     0.085, 0.0, 0.0,
    -0.055, 0.4, 0.04,
     0.055, 0.4, 0.04,
     0.0, 0.88, 0.14,
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 0, 0.5, 1, 0.5, 0.5, 1]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  return geo;
}

const GRASS_VS = `
uniform float uWindTime;
varying float vH;
varying vec3 vTint;
void main() {
  vH = uv.y;
  #ifdef USE_INSTANCING_COLOR
    vTint = instanceColor;
  #else
    vTint = vec3(0.32, 0.55, 0.18);
  #endif
  vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float tip = uv.y * uv.y;
  float gust = sin(uWindTime * 2.1 + instWorld.x * 0.25 + instWorld.z * 0.20) * 0.18;
  vec3 pos = position;
  pos.x += gust * tip;
  pos.z += gust * 0.45 * tip;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
}`;

const GRASS_FS = `
varying float vH;
varying vec3 vTint;
void main() {
  vec3 rootCol = vTint * 0.48;
  vec3 tipCol = vTint * vec3(1.22, 1.28, 0.85) + vec3(0.08, 0.07, 0.01);
  vec3 col = mix(rootCol, tipCol, smoothstep(0.0, 1.0, vH));
  gl_FragColor = vec4(col, 1.0);
}`;

export class GrassFieldFactory {
  async create(assets: IAssetProvider, isMobile: boolean): Promise<GrassFieldHandle> {
    const group = new THREE.Group();
    const disposables: Array<{ dispose(): void }> = [];

    const pbr = await assets.getTextureSet('leafy_grass', 18, 13);
    const groundMap = pbr.map ?? createProceduralGrassTexture();
    if (!pbr.map) disposables.push(groundMap);

    const groundGeo = new THREE.PlaneGeometry(140, 110, 48, 40);
    groundGeo.rotateX(-Math.PI / 2);
    const posAttr = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setY(i, terrainHeight(posAttr.getX(i), posAttr.getZ(i)));
    }
    groundGeo.computeVertexNormals();

    // Fast Lambert ground (saves huge per-pixel IBL cost while keeping shadows + Poly Haven albedo)
    const groundMat = new THREE.MeshLambertMaterial({
      map: groundMap,
      color: pbr.map ? 0x8ab862 : 0x86ad5c,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    group.add(ground);
    disposables.push(groundGeo, groundMat);

    // Ultra-fast custom ShaderMaterial GPU-instanced grass (1 draw call, zero shadow/IBL overhead!)
    const bladeCount = isMobile ? 1600 : 4200;
    const bladeGeo = createBladeGeometry();
    const windUniform = { value: 0 };
    const bladeMat = new THREE.ShaderMaterial({
      vertexShader: GRASS_VS,
      fragmentShader: GRASS_FS,
      uniforms: { uWindTime: windUniform },
      side: THREE.DoubleSide,
    });

    const instancedGrass = new THREE.InstancedMesh(bladeGeo, bladeMat, bladeCount);
    instancedGrass.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < bladeCount; i++) {
      const rx = (Math.random() - 0.5) * 62;
      const rz = (Math.random() - 0.5) * 40;
      dummy.position.set(rx, terrainHeight(rx, rz) - 0.03, rz);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.16);
      const sy = 0.72 + Math.random() * 1.1;
      const sxz = 0.9 + Math.random() * 0.7;
      dummy.scale.set(sxz, sy, sxz);
      dummy.updateMatrix();
      instancedGrass.setMatrixAt(i, dummy.matrix);

      col.setHSL(0.24 + (Math.random() - 0.5) * 0.05, 0.54, 0.25 + Math.random() * 0.14);
      instancedGrass.setColorAt(i, col);
    }
    instancedGrass.instanceMatrix.needsUpdate = true;
    if (instancedGrass.instanceColor) instancedGrass.instanceColor.needsUpdate = true;
    group.add(instancedGrass);
    disposables.push(bladeGeo, bladeMat);

    return {
      group,
      update(time: number): void {
        windUniform.value = time;
      },
      dispose(): void {
        for (const d of disposables) d.dispose();
      },
    };
  }
}
