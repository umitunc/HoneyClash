import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';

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
  update(time: number): void;
}

export function setupSkyAndLighting(
  scene: THREE.Scene,
  isMobile: boolean,
): SkyAndLightingHandle {
  const disposables: Array<{ dispose(): void }> = [];

  scene.background = new THREE.Color(0x88dcff);
  scene.fog = new THREE.FogExp2(0xc9f1ff, 0.0042);

  // Vibrant warm golden-morning hemisphere lighting
  const hemi = new THREE.HemisphereLight(0xfff9e8, 0x58c43e, 0.92);
  scene.add(hemi);

  // Crisp sunlit key light with soft PCF shadows
  const sun = new THREE.DirectionalLight(0xfff5dc, 1.72);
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

  // Warm peach backlight rim to pop cute low-poly silhouettes
  const rim = new THREE.DirectionalLight(0xffcf87, 0.56);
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
        vec3 horizon = vec3(1.00, 0.96, 0.80);
        vec3 mid = vec3(0.42, 0.82, 1.00);
        vec3 zenith = vec3(0.15, 0.57, 1.00);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, zenith, smoothstep(0.28, 0.92, h));
        // Soft sunlit glow halo around upper-left sun
        vec3 sunDir = normalize(vec3(-0.48, 0.62, 0.42));
        float sunDot = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.95, 0.72) * pow(sunDot, 10.0) * 0.34;
        col += vec3(1.0, 0.99, 0.90) * pow(sunDot, 120.0) * 0.85;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // Drifting Fluffy Smooth Super-Mario Clouds
  const cloudsGroup = new THREE.Group();
  const cloudGeo = new THREE.SphereGeometry(1.0, 24, 18);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xfffef9,
    emissive: 0xfff3db,
    emissiveIntensity: 0.26,
    flatShading: false,
    roughness: 0.88,
    metalness: 0.0,
    fog: false,
  });
  disposables.push(cloudGeo, cloudMat);

  const cloudEntries: CloudEntry[] = [];
  const cloudCount = isMobile ? 9 : 14;
  let seed = 9001;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < cloudCount; i++) {
    const cg = new THREE.Group();
    const scale = 1.65 + rnd() * 2.1;
    const puffs = 4 + Math.floor(rnd() * 3);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      const t = (p / (puffs - 1)) - 0.5;
      const arch = Math.cos(t * Math.PI) * 0.62;
      const px = t * (puffs - 1) * 1.15;
      const py = arch + (rnd() - 0.5) * 0.16;
      const pz = (rnd() - 0.5) * 0.55;
      const sr = 0.88 + arch * 0.72 + rnd() * 0.18;
      m.position.set(px, py, pz);
      m.scale.set(sr * 1.18, sr * 0.82, sr);
      cg.add(m);
    }
    const baseX = -85 + (i / cloudCount) * 170 + (rnd() - 0.5) * 18;
    const baseY = 26 + rnd() * 16;
    const baseZ = -48 - rnd() * 44;
    cg.position.set(baseX, baseY, baseZ);
    cg.scale.setScalar(scale);
    cloudsGroup.add(cg);
    cloudEntries.push({
      group: cg,
      baseX,
      baseY,
      baseZ,
      speed: 0.7 + rnd() * 1.25,
      bobPhase: rnd() * Math.PI * 2,
    });
  }
  scene.add(cloudsGroup);

  return {
    cloudsGroup,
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
