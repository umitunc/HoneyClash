import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import { assetUrl } from './assetUrl.js';

export interface PbrTextureSet {
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
}

interface ManifestTextureEntry {
  map?: string;
  normalMap?: string;
  roughnessMap?: string;
}

interface AssetManifest {
  version: number;
  hdri?: { meadow?: string | null };
  textures?: Record<string, ManifestTextureEntry>;
  models?: Record<string, { url?: string | null }>;
}

export interface LoadedAnimatedModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface IAssetProvider extends IDisposable {
  init(): Promise<void>;
  getMeadowEnvMap(renderer: THREE.WebGLRenderer): Promise<THREE.Texture | null>;
  getTextureSet(id: string, repeatX: number, repeatY: number): Promise<PbrTextureSet>;
  tryLoadModel(key: string): Promise<THREE.Group | null>;
  tryLoadAnimatedModel(key: string): Promise<LoadedAnimatedModel | null>;
}

export class AssetRegistry implements IAssetProvider {
  private readonly texLoader = new THREE.TextureLoader();
  private readonly rgbeLoader = new RGBELoader();
  private readonly gltfLoader = new GLTFLoader();
  private readonly dracoLoader = new DRACOLoader();
  private readonly disposableTextures: THREE.Texture[] = [];
  private manifest: AssetManifest | null = null;
  private initialized = false;

  constructor() {
    this.dracoLoader.setDecoderPath(assetUrl('/draco/'));
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    try {
      const res = await fetch(assetUrl('/assets/manifest.json'));
      if (res.ok) {
        this.manifest = (await res.json()) as AssetManifest;
      }
    } catch {
      this.manifest = null;
    }
  }

  async getMeadowEnvMap(renderer: THREE.WebGLRenderer): Promise<THREE.Texture | null> {
    await this.init();
    const hdriUrl = this.manifest?.hdri?.meadow;
    if (!hdriUrl) return null;

    try {
      const raw = await this.rgbeLoader.loadAsync(assetUrl(hdriUrl));
      raw.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const envRT = pmrem.fromEquirectangular(raw);
      raw.dispose();
      pmrem.dispose();
      this.disposableTextures.push(envRT.texture);
      return envRT.texture;
    } catch {
      return null;
    }
  }

  async getTextureSet(id: string, repeatX: number, repeatY: number): Promise<PbrTextureSet> {
    await this.init();
    const entry = this.manifest?.textures?.[id];
    if (!entry) return { map: null, normalMap: null, roughnessMap: null };

    const loadOne = async (url: string | undefined, srgb: boolean): Promise<THREE.Texture | null> => {
      if (!url) return null;
      try {
        const tex = await this.texLoader.loadAsync(assetUrl(url));
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = 4;
        this.disposableTextures.push(tex);
        return tex;
      } catch {
        return null;
      }
    };

    const [map, normalMap, roughnessMap] = await Promise.all([
      loadOne(entry.map, true),
      loadOne(entry.normalMap, false),
      loadOne(entry.roughnessMap, false),
    ]);

    return { map, normalMap, roughnessMap };
  }

  async tryLoadModel(key: string): Promise<THREE.Group | null> {
    const loaded = await this.tryLoadAnimatedModel(key);
    return loaded ? loaded.scene : null;
  }

  async tryLoadAnimatedModel(key: string): Promise<LoadedAnimatedModel | null> {
    await this.init();
    const url = this.manifest?.models?.[key]?.url;
    if (!url) return null;

    try {
      const resolvedUrl = assetUrl(url);
      // Quick HEAD check avoids noisy 404 parse failures when optional GLB isn't installed
      const head = await fetch(resolvedUrl, { method: 'HEAD' });
      if (!head.ok) return null;
      const gltf = await this.gltfLoader.loadAsync(resolvedUrl);
      return { scene: gltf.scene, animations: gltf.animations ?? [] };
    } catch {
      return null;
    }
  }

  dispose(): void {
    for (const tex of this.disposableTextures) {
      tex.dispose();
    }
    this.disposableTextures.length = 0;
    this.dracoLoader.dispose();
  }
}
