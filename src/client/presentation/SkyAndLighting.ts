import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import { cloneNamedAsset } from './fxKitHelpers.js';

interface CloudEntry {
  group: THREE.Group;
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  bobPhase: number;
}

export interface SkyAndLightingHandle extends IDisposable {
  readonly cloudsGroup: THREE.Group;
  setEnvScenery(envPack: THREE.Group | null): void;
  update(time: number): void;
}

export function setupSkyAndLighting(
  scene: THREE.Scene,
  isMobile: boolean,
): SkyAndLightingHandle {
  const disposables: Array<{ dispose(): void }> = [];

  scene.background = new THREE.Color(0x88dcff);
  scene.fog = null;

  // Balanced warm golden-morning hemisphere lighting (rich colors without white wash)
  const hemi = new THREE.HemisphereLight(0xfff6e5, 0x4da836, 0.58);
  scene.add(hemi);

  // Crisp sunlit key light with soft PCF shadows
  const sun = new THREE.DirectionalLight(0xfff2d6, 1.05);
  sun.position.set(-22, 36, 20);
  sun.castShadow = true;
  const shadowSize = isMobile ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 96;
  sun.shadow.camera.left = -36;
  sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 28;
  sun.shadow.camera.bottom = -26;
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);

  // Subtle warm peach backlight rim
  const rim = new THREE.DirectionalLight(0xffcf87, 0.18);
  rim.position.set(24, 18, -24);
  scene.add(rim);

  // Joyful sunlit sky dome gradient (#fff5cc horizon -> #6ad2ff mid -> #2692ff zenith)
  const skyGeo = new THREE.SphereGeometry(190, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vWorldPos;
      void main() {
        vWorldPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec3 vWorldPos;
      void main() {
        vec3 d = normalize(vWorldPos);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 horizon = vec3(0.78, 0.90, 0.99);
        vec3 mid = vec3(0.34, 0.74, 0.98);
        vec3 zenith = vec3(0.15, 0.57, 1.00);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, zenith, smoothstep(0.28, 0.92, h));
        vec3 sunDir = normalize(vec3(-0.48, 0.62, 0.42));
        float sunDot = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.95, 0.72) * pow(sunDot, 10.0) * 0.06;
        col += vec3(1.0, 0.99, 0.90) * pow(sunDot, 120.0) * 0.14;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  const cloudsGroup = new THREE.Group();
  scene.add(cloudsGroup);
  const cloudEntries: CloudEntry[] = [];
  const cloudCount = isMobile ? 9 : 14;

  const populateClouds = (envPack: THREE.Group | null): void => {
    cloudsGroup.clear();
    cloudEntries.length = 0;

    let seed = 9001;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let fallbackGeo: THREE.SphereGeometry | null = null;
    let fallbackMat: THREE.MeshStandardMaterial | null = null;

    for (let i = 0; i < cloudCount; i++) {
      const sculpted = cloneNamedAsset(envPack, i % 2 === 0 ? 'Env_Cloud_A' : 'Env_Cloud_B', {
        disableFog: true,
        castShadow: false,
        receiveShadow: false,
      });

      const cg = new THREE.Group();
      if (sculpted) {
        cg.add(sculpted);
        cg.rotation.y = (rnd() - 0.5) * 0.55;
      } else {
        if (!fallbackGeo || !fallbackMat) {
          fallbackGeo = new THREE.SphereGeometry(1.0, 20, 14);
          fallbackMat = new THREE.MeshStandardMaterial({
            color: 0xfffef9,
            emissive: 0xfff3db,
            emissiveIntensity: 0.24,
            roughness: 0.88,
            fog: false,
          });
          disposables.push(fallbackGeo, fallbackMat);
        }
        for (let p = 0; p < 4; p++) {
          const m = new THREE.Mesh(fallbackGeo, fallbackMat);
          m.position.set((p - 1.5) * 1.1, Math.cos((p - 1.5) * 0.7) * 0.35, 0);
          m.scale.set(1.15, 0.78, 0.95);
          cg.add(m);
        }
      }

      const scale = sculpted ? 3.2 + rnd() * 3.0 : 1.7 + rnd() * 2.0;
      const baseX = -86 + (i / cloudCount) * 172 + (rnd() - 0.5) * 16;
      const baseY = 24 + rnd() * 16;
      const baseZ = -48 - rnd() * 44;
      cg.position.set(baseX, baseY, baseZ);
      cg.scale.setScalar(scale);
      cloudsGroup.add(cg);
      cloudEntries.push({
        group: cg,
        baseX,
        baseY,
        baseZ,
        speed: 0.65 + rnd() * 1.2,
        bobPhase: rnd() * Math.PI * 2,
      });
    }
  };

  populateClouds(null);

  return {
    cloudsGroup,
    setEnvScenery(envPack: THREE.Group | null): void {
      populateClouds(envPack);
    },
    update(time: number): void {
      for (let i = 0; i < cloudEntries.length; i++) {
        const c = cloudEntries[i];
        const x = ((((c.baseX + time * c.speed) + 98) % 196) + 196) % 196 - 98;
        c.group.position.x = x;
        c.group.position.y = c.baseY + Math.sin(time * 0.32 + c.bobPhase) * 0.65;
      }
    },
    dispose(): void {
      scene.remove(skyMesh);
      scene.remove(cloudsGroup);
      for (const d of disposables) d.dispose();
    },
  };
}
