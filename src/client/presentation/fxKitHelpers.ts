import * as THREE from 'three';

/**
 * Extracts a clean cloned subtree from a multi-asset Blender MCP GLB pack
 * (such as `fx_props.glb` or `env_scenery.glb`), centered at local origin.
 */
export function cloneNamedAsset(
  pack: THREE.Group | null | undefined,
  name: string,
  options?: {
    cloneMaterials?: boolean;
    castShadow?: boolean;
    receiveShadow?: boolean;
    disableFog?: boolean;
    disposables?: Array<{ dispose(): void }>;
  },
): THREE.Group | null {
  if (!pack) return null;
  const found = pack.getObjectByName(name);
  if (!found) return null;

  const clone = found.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);

  clone.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (options?.castShadow !== undefined) child.castShadow = options.castShadow;
      if (options?.receiveShadow !== undefined) child.receiveShadow = options.receiveShadow;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const nextMats = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        const target = options?.cloneMaterials ? m.clone() : m;
        target.flatShading = false;
        if (options?.disableFog) target.fog = false;
        if (target.transparent || target.alphaTest > 0) {
          target.side = THREE.DoubleSide;
          target.depthWrite = false;
        }
        if (options?.cloneMaterials && options.disposables) {
          options.disposables.push(target);
        }
        target.needsUpdate = true;
        return target;
      });
      child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
    }
  });

  const wrapper = new THREE.Group();
  wrapper.add(clone);
  return wrapper;
}

/** Collects all unique MeshStandardMaterials inside a cloned GLB subtree. */
export function collectStandardMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const out: THREE.MeshStandardMaterial[] = [];
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial && !out.includes(m)) {
          out.push(m);
        }
      }
    }
  });
  return out;
}
