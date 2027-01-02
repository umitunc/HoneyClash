import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { assetUrl } from './infrastructure/assetUrl.js';

interface ManifestModel {
  url?: string | null;
}

interface ManifestData {
  models?: Record<string, ManifestModel>;
}

const LABELS: Record<string, string> = {
  leftBee: 'Savaşçı Arı (Warrior)',
  rightBee: 'Dövüşçü Arı (Brawler)',
  hive: 'Altın Kovan',
  tree: 'Masalsı Ağaç',
  boost_ring: 'Güçlendirme Halkası',
  raider: 'Bal Porsuğu (Raider)',
  env_scenery: 'Çevre Dekorları (11 Parça)',
  fx_props: 'Efekt Paketi (8 Parça)',
  flower_daisy: 'Çiçek: Papatya',
  flower_lavender: 'Çiçek: Lavanta',
  flower_poppy: 'Çiçek: Gelincik',
  flower_sunflower: 'Çiçek: Ayçiçeği',
  flower_rainbow: 'Çiçek: Gökkuşağı',
  flower_magnet: 'Çiçek: Mıknatıs',
  flower_shield: 'Çiçek: Kalkan',
  flower_carnivore: 'Çiçek: Etçil Bitki',
};

const BG_PRESETS = {
  meadow: { bg: 0x7bc8f6, floor: 0x56b93c, grid1: 0x3b8a26, grid2: 0x4ca634 },
  dark: { bg: 0x12161f, floor: 0x191f2c, grid1: 0x2c364d, grid2: 0x20283a },
  studio: { bg: 0xbec4ce, floor: 0xaeb5c0, grid1: 0x8992a0, grid2: 0x9aa3b1 },
} as const;

const viewport = document.getElementById('viewport') as HTMLDivElement;
const modelListEl = document.getElementById('model-list') as HTMLDivElement;
const subnodeWrap = document.getElementById('subnode-wrap') as HTMLDivElement;
const subnodeSelect = document.getElementById('subnode-select') as HTMLSelectElement;
const statsEl = document.getElementById('stats') as HTMLDivElement;
const loadingEl = document.getElementById('loading-badge') as HTMLDivElement;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG_PRESETS.meadow.bg);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.05, 300);
camera.position.set(2.8, 2.1, 4.6);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 1.0, 0);

const hemi = new THREE.HemisphereLight(0xfff9e8, 0x58c43e, 0.95);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff4d9, 1.48);
sun.position.set(5, 10, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
scene.add(sun);

const rim = new THREE.DirectionalLight(0xffd79a, 0.38);
rim.position.set(-6, 5, -7);
scene.add(rim);

const floorMat = new THREE.MeshStandardMaterial({ color: BG_PRESETS.meadow.floor, roughness: 0.92 });
const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 48), floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

let gridHelper = new THREE.GridHelper(16, 16, BG_PRESETS.meadow.grid1, BG_PRESETS.meadow.grid2);
gridHelper.position.y = 0.005;
scene.add(gridHelper);

const draco = new DRACOLoader();
draco.setDecoderPath(assetUrl('/draco/'));
const loader = new GLTFLoader();
loader.setDRACOLoader(draco);

const stage = new THREE.Group();
scene.add(stage);

let currentRoot: THREE.Group | null = null;
let currentMixer: THREE.AnimationMixer | null = null;
let skeletonHelper: THREE.SkeletonHelper | null = null;
let currentKey = 'leftBee';
let manifestModels: Record<string, ManifestModel> = {};
let autoSpin = true;
let playAnim = true;
let wireframe = false;
let showSkeleton = false;

// Interactive bee facial morph & tail-sting preview states
let morphMeshes: THREE.Mesh[] = [];
let sipStrawObj: THREE.Object3D | null = null;
let abdomenBone: THREE.Object3D | null = null;
let blinkTimer = 1.6;
let blinkProg = -1;
let sipMode = false;
let talkMode = false;
let stingTimer = 0;

interface DemoDart {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}
const demoDarts: DemoDart[] = [];
const dartGeo = new THREE.ConeGeometry(0.065, 0.42, 10);
dartGeo.rotateX(Math.PI / 2);
const dartMat = new THREE.MeshStandardMaterial({ color: 0x3b1204, emissive: 0xff9f0a, emissiveIntensity: 0.45, roughness: 0.35 });

function setMorph(name: string, val: number): void {
  for (const m of morphMeshes) {
    const idx = m.morphTargetDictionary?.[name];
    if (idx !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[idx] = val;
  }
}

function fireDemoSting(): void {
  stingTimer = 0.65;
  if (!currentRoot) return;
  // Spawn glowing stinger dart straight out of the bee's abdomen (+Z in Blender->glTF local space is rear!)
  const dart = new THREE.Mesh(dartGeo, dartMat);
  const backDir = new THREE.Vector3(0, 0, -1).applyQuaternion(stage.quaternion).normalize();
  const origin = new THREE.Vector3(0, 0.62, 0).addScaledVector(backDir, 0.72);
  dart.position.copy(origin);
  dart.lookAt(origin.clone().add(backDir));
  scene.add(dart);
  demoDarts.push({ mesh: dart, vel: backDir.multiplyScalar(7.5), life: 1.1 });
}

function frameObject(obj: THREE.Object3D): void {
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.5);
  const dist = (maxDim / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)))) * 1.65;
  controls.target.set(center.x, center.y, center.z);
  camera.position.set(center.x + dist * 0.55, center.y + dist * 0.32, center.z + dist * 0.95);
  controls.update();
}

function applyMaterialFlags(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && 'wireframe' in m) {
          (m as THREE.MeshStandardMaterial).wireframe = wireframe;
        }
        if (m instanceof THREE.MeshStandardMaterial && m.name === 'Mat_Wing') {
          m.side = THREE.DoubleSide;
          m.transparent = true;
          m.depthWrite = false;
        }
      }
    }
  });
}

function updateStats(root: THREE.Object3D, key: string, animCount: number): void {
  let tris = 0;
  let meshes = 0;
  const matNames = new Set<string>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.visible) {
      meshes++;
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m?.name) matNames.add(m.name);
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const sz = box.getSize(new THREE.Vector3());
  statsEl.innerHTML =
    `<strong>${LABELS[key] ?? key}</strong><br/>` +
    `Üçgen: <b>${Math.round(tris).toLocaleString('tr-TR')}</b> · Mesh: <b>${meshes}</b><br/>` +
    `Boyut: <b>${sz.x.toFixed(2)} × ${sz.y.toFixed(2)} × ${sz.z.toFixed(2)} m</b><br/>` +
    `Animasyon: <b>${animCount}</b> · Materyal: <b>${matNames.size}</b>`;
}

function clearStage(): void {
  if (currentMixer) {
    currentMixer.stopAllAction();
    currentMixer = null;
  }
  if (skeletonHelper) {
    scene.remove(skeletonHelper);
    skeletonHelper.dispose();
    skeletonHelper = null;
  }
  while (stage.children.length > 0) {
    stage.remove(stage.children[0]);
  }
  currentRoot = null;
}

async function loadModel(key: string, bustCache = false): Promise<void> {
  const entry = manifestModels[key];
  if (!entry?.url) return;
  currentKey = key;

  for (const btn of modelListEl.querySelectorAll('.model-btn')) {
    btn.classList.toggle('active', (btn as HTMLButtonElement).dataset.key === key);
  }

  loadingEl.style.display = 'block';
  clearStage();

  try {
    const base = assetUrl(entry.url);
    const url = bustCache ? `${base}${base.includes('?') ? '&' : '?'}t=${Date.now()}` : base;
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    currentRoot = root;

    // Ground the model cleanly at Y=0 and center X/Z
    const box = new THREE.Box3().setFromObject(root);
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -box.min.y, -center.z);
    stage.rotation.y = 0;
    stage.add(root);

    applyMaterialFlags(root);

    morphMeshes = [];
    root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.morphTargetDictionary && o.morphTargetInfluences) {
        morphMeshes.push(o);
      }
    });
    sipStrawObj = root.getObjectByName('SipStraw') ?? null;
    if (sipStrawObj) sipStrawObj.visible = sipMode;
    abdomenBone = root.getObjectByName('Abdomen') ?? null;

    if (gltf.animations.length > 0) {
      currentMixer = new THREE.AnimationMixer(root);
      for (const clip of gltf.animations) {
        currentMixer.clipAction(clip).play();
      }
    }

    skeletonHelper = new THREE.SkeletonHelper(root);
    skeletonHelper.visible = showSkeleton;
    scene.add(skeletonHelper);

    // Populate single-item filter for multi-asset packs (env_scenery, fx_props)
    const multiChildren = root.children.filter((c) => c.name && (key === 'env_scenery' || key === 'fx_props'));
    if (multiChildren.length > 1) {
      subnodeWrap.style.display = 'flex';
      subnodeSelect.innerHTML = `<option value="__all__">Tümü (${multiChildren.length} Parça)</option>`;
      for (const c of multiChildren) {
        const opt = document.createElement('option');
        opt.value = c.name;
        opt.textContent = c.name;
        subnodeSelect.appendChild(opt);
      }
    } else {
      subnodeWrap.style.display = 'none';
    }

    frameObject(stage);
    updateStats(root, key, gltf.animations.length);
  } finally {
    loadingEl.style.display = 'none';
  }
}

subnodeSelect.addEventListener('change', () => {
  if (!currentRoot) return;
  const pick = subnodeSelect.value;
  for (const child of currentRoot.children) {
    child.visible = pick === '__all__' || child.name === pick;
  }
  const target = pick === '__all__' ? currentRoot : currentRoot.getObjectByName(pick) ?? currentRoot;
  const box = new THREE.Box3().setFromObject(target);
  const c = box.getCenter(new THREE.Vector3());
  currentRoot.position.x -= c.x;
  currentRoot.position.y -= box.min.y;
  currentRoot.position.z -= c.z;
  frameObject(target);
  updateStats(currentRoot, currentKey, currentMixer ? 1 : 0);
});

document.getElementById('bg-presets')?.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-bg]');
  if (!btn) return;
  const preset = BG_PRESETS[btn.dataset.bg as keyof typeof BG_PRESETS];
  if (!preset) return;
  for (const b of document.querySelectorAll('#bg-presets .chip')) b.classList.remove('active');
  btn.classList.add('active');
  scene.background = new THREE.Color(preset.bg);
  floorMat.color.setHex(preset.floor);
  scene.remove(gridHelper);
  gridHelper.dispose();
  gridHelper = new THREE.GridHelper(16, 16, preset.grid1, preset.grid2);
  gridHelper.position.y = 0.005;
  scene.add(gridHelper);
});

const bindRange = (id: string, valId: string, fn: (v: number) => void) => {
  const inp = document.getElementById(id) as HTMLInputElement;
  const out = document.getElementById(valId) as HTMLSpanElement;
  inp.addEventListener('input', () => {
    const v = parseFloat(inp.value);
    out.textContent = v.toFixed(2);
    fn(v);
  });
};
bindRange('inp-exp', 'val-exp', (v) => (renderer.toneMappingExposure = v));
bindRange('inp-sun', 'val-sun', (v) => (sun.intensity = v));
bindRange('inp-hemi', 'val-hemi', (v) => (hemi.intensity = v));

(document.getElementById('chk-spin') as HTMLInputElement).addEventListener('change', (e) => {
  autoSpin = (e.target as HTMLInputElement).checked;
});
(document.getElementById('chk-anim') as HTMLInputElement).addEventListener('change', (e) => {
  playAnim = (e.target as HTMLInputElement).checked;
});
(document.getElementById('chk-wire') as HTMLInputElement).addEventListener('change', (e) => {
  wireframe = (e.target as HTMLInputElement).checked;
  if (currentRoot) applyMaterialFlags(currentRoot);
});
(document.getElementById('chk-skel') as HTMLInputElement).addEventListener('change', (e) => {
  showSkeleton = (e.target as HTMLInputElement).checked;
  if (skeletonHelper) skeletonHelper.visible = showSkeleton;
});
(document.getElementById('btn-reload') as HTMLButtonElement).addEventListener('click', () => {
  void loadModel(currentKey, true);
});
(document.getElementById('btn-blink') as HTMLButtonElement).addEventListener('click', () => {
  blinkProg = 0;
});
const btnSip = document.getElementById('btn-sip') as HTMLButtonElement;
const btnTalk = document.getElementById('btn-talk') as HTMLButtonElement;
btnSip.addEventListener('click', () => {
  sipMode = !sipMode;
  if (sipMode) { talkMode = false; btnTalk.classList.remove('active'); }
  btnSip.classList.toggle('active', sipMode);
  if (sipStrawObj) sipStrawObj.visible = sipMode;
});
btnTalk.addEventListener('click', () => {
  talkMode = !talkMode;
  if (talkMode) { sipMode = false; btnSip.classList.remove('active'); if (sipStrawObj) sipStrawObj.visible = false; }
  btnTalk.classList.toggle('active', talkMode);
});
(document.getElementById('btn-sting') as HTMLButtonElement).addEventListener('click', () => {
  fireDemoSting();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  if (autoSpin && stingTimer <= 0) stage.rotation.y += dt * 0.45;
  if (currentMixer && playAnim) currentMixer.update(dt);

  // Drive live Blink, Mouth_Sip, Mouth_Open, and Abdomen tail-sting!
  if (morphMeshes.length > 0) {
    blinkTimer -= dt;
    if (blinkTimer <= 0 && blinkProg < 0) { blinkProg = 0; blinkTimer = 2.6 + Math.random() * 1.6; }
    let blinkVal = 0;
    if (blinkProg >= 0) {
      blinkProg += dt / 0.16;
      if (blinkProg >= 1) blinkProg = -1;
      else blinkVal = Math.sin(blinkProg * Math.PI);
    }
    const whip = stingTimer > 0 ? Math.sin((stingTimer / 0.65) * Math.PI) : 0;
    setMorph('Blink', Math.min(1, Math.max(blinkVal, whip * 0.45)));
    if (sipMode) {
      const p = Math.sin(t * 12);
      setMorph('Mouth_Sip', 0.68 + p * 0.30);
      setMorph('Mouth_Open', 0);
      if (sipStrawObj) { sipStrawObj.visible = true; sipStrawObj.scale.set(1, 1, 1 + p * 0.15); }
    } else {
      setMorph('Mouth_Sip', 0);
      if (sipStrawObj) sipStrawObj.visible = false;
      setMorph('Mouth_Open', talkMode ? 0.5 + 0.5 * Math.sin(t * 9) : whip * 0.85);
    }
  }
  if (stingTimer > 0) {
    stingTimer = Math.max(0, stingTimer - dt);
    const whip = Math.sin((stingTimer / 0.65) * Math.PI);
    if (abdomenBone) {
      abdomenBone.rotation.x += -whip * 0.45;
      abdomenBone.scale.set(1 - whip * 0.15, 1 + whip * 0.25, 1 - whip * 0.15);
    }
  }
  for (let i = demoDarts.length - 1; i >= 0; i--) {
    const d = demoDarts[i];
    d.mesh.position.addScaledVector(d.vel, dt);
    d.life -= dt;
    if (d.life <= 0) { scene.remove(d.mesh); demoDarts.splice(i, 1); }
  }

  controls.update();
  renderer.render(scene, camera);
}
animate();

async function init(): Promise<void> {
  const res = await fetch(assetUrl('/assets/manifest.json'));
  const data = (await res.json()) as ManifestData;
  manifestModels = data.models ?? {};

  const order = Object.keys(LABELS).filter((k) => manifestModels[k]?.url);
  for (const k of Object.keys(manifestModels)) {
    if (!order.includes(k) && manifestModels[k]?.url) order.push(k);
  }

  for (const key of order) {
    const btn = document.createElement('button');
    btn.className = 'model-btn';
    btn.dataset.key = key;
    btn.innerHTML = `<span>${LABELS[key] ?? key}</span><small>${key}</small>`;
    btn.addEventListener('click', () => void loadModel(key));
    modelListEl.appendChild(btn);
  }

  const initial = new URLSearchParams(window.location.search).get('model');
  await loadModel(initial && manifestModels[initial] ? initial : order[0] ?? 'leftBee');
}

void init();
