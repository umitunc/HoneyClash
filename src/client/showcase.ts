import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { assetUrl } from './infrastructure/assetUrl.js';
import { ShowcaseAnimator } from './showcaseAnimations.js';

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
const actionControlsEl = document.getElementById('action-controls') as HTMLDivElement;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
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

const hemi = new THREE.HemisphereLight(0xfff9e8, 0x58c43e, 1.8);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff4d9, 0.52);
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

const animator = new ShowcaseAnimator(scene, stage);

function renderActionButtons(key: string, activeId: string): void {
  actionControlsEl.innerHTML = '';
  for (const act of animator.getActionsForModel(key)) {
    const btn = document.createElement('button');
    btn.className = 'chip' + (!act.oneShot && act.id === activeId ? ' active' : '');
    btn.style.flex = '1 1 46%';
    btn.textContent = act.label;
    btn.dataset.act = act.id;
    btn.addEventListener('click', () => {
      const nextActive = animator.triggerAction(act.id);
      if (!act.oneShot) {
        for (const b of actionControlsEl.querySelectorAll('.chip')) {
          b.classList.toggle('active', (b as HTMLButtonElement).dataset.act === nextActive);
        }
      }
    });
    actionControlsEl.appendChild(btn);
  }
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

const savedChildPos = new Map<THREE.Object3D, THREE.Vector3>();

function layoutMultiPack(root: THREE.Group, pick: string): THREE.Object3D {
  const children = root.children;
  for (const c of children) {
    if (!savedChildPos.has(c)) savedChildPos.set(c, c.position.clone());
    const orig = savedChildPos.get(c)!;
    c.position.copy(orig);
    c.visible = pick === '__all__' || c.name === pick;
  }
  if (pick === '__all__' && children.length > 1) {
    const cols = Math.ceil(Math.sqrt(children.length));
    // Compute max footprint so items never overlap
    let maxSpan = 1.6;
    for (const c of children) {
      const sz = new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3());
      maxSpan = Math.max(maxSpan, Math.max(sz.x, sz.z) + 0.9);
    }
    const spacing = Math.min(maxSpan, 4.4);
    children.forEach((c, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const b = new THREE.Box3().setFromObject(c);
      const ctr = b.getCenter(new THREE.Vector3());
      const gx = (col - (cols - 1) * 0.5) * spacing;
      const gz = (row - (Math.ceil(children.length / cols) - 1) * 0.5) * spacing;
      c.position.x += gx - ctr.x;
      c.position.y += -b.min.y;
      c.position.z += gz - ctr.z;
    });
    root.position.set(0, 0, 0);
    return root;
  }
  const target = pick === '__all__' ? root : root.getObjectByName(pick) ?? root;
  const box = new THREE.Box3().setFromObject(target);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  return target;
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
  savedChildPos.clear();

  try {
    const base = assetUrl(entry.url);
    const url = bustCache ? `${base}${base.includes('?') ? '&' : '?'}t=${Date.now()}` : base;
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    currentRoot = root;

    stage.rotation.y = 0;
    stage.add(root);

    applyMaterialFlags(root);
    const defaultAction = animator.attach(key, root);
    renderActionButtons(key, defaultAction);

    if (gltf.animations.length > 0) {
      currentMixer = new THREE.AnimationMixer(root);
      for (const clip of gltf.animations) {
        currentMixer.clipAction(clip).play();
      }
    }

    skeletonHelper = new THREE.SkeletonHelper(root);
    skeletonHelper.visible = showSkeleton;
    scene.add(skeletonHelper);

    // Populate single-item filter & neatly spread multi-asset packs into a grid!
    const multiChildren = root.children.filter((c) => c.name && (key === 'env_scenery' || key === 'fx_props'));
    if (multiChildren.length > 1) {
      subnodeWrap.style.display = 'flex';
      subnodeSelect.innerHTML = `<option value="__all__">Tümü — Izgara (${multiChildren.length} Parça)</option>`;
      for (const c of multiChildren) {
        const opt = document.createElement('option');
        opt.value = c.name;
        opt.textContent = c.name;
        subnodeSelect.appendChild(opt);
      }
      layoutMultiPack(root, '__all__');
    } else {
      subnodeWrap.style.display = 'none';
      const box = new THREE.Box3().setFromObject(root);
      const center = box.getCenter(new THREE.Vector3());
      root.position.set(-center.x, -box.min.y, -center.z);
    }

    frameObject(stage);
    updateStats(root, key, gltf.animations.length);
  } finally {
    loadingEl.style.display = 'none';
  }
}

subnodeSelect.addEventListener('change', () => {
  if (!currentRoot) return;
  const target = layoutMultiPack(currentRoot, subnodeSelect.value);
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
  if (autoSpin && !animator.isStinging()) stage.rotation.y += dt * 0.45;
  animator.update(dt, t, currentMixer, playAnim);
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
