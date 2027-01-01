import * as THREE from 'three';
import { FLOWER_CATALOG } from '../../shared/config/flowerCatalog.js';
import { HIVE_POSITIONS, TREE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { FlowerKind, FlowerState, HiveState, TeamSide } from '../../shared/domain/types.js';
import type { IAssetProvider } from '../infrastructure/AssetRegistry.js';
import {
  createHoneycombBump,
} from './proceduralTextures.js';
import {
  buildHeroTreeAndHive,
  createStorybookCanopy,
  getStylizedBarkTexture,
  type HiveRig,
} from './TreeAndHiveBuilder.js';

export interface ArenaHandle extends IDisposable {
  readonly group: THREE.Group;
  sync(flowers: FlowerState[], hives: [HiveState, HiveState], time: number): void;
}

interface FlowerRig {
  group: THREE.Group;
  head: THREE.Group;
  core: THREE.Mesh;
  coreBaseScale: THREE.Vector3;
  beacon?: THREE.Mesh;
}

export class ArenaMeshFactory {
  async create(assets: IAssetProvider, initialFlowers: FlowerState[]): Promise<ArenaHandle> {
    const group = new THREE.Group();
    const disposables: Array<{ dispose(): void }> = [];

    const barkMat = new THREE.MeshStandardMaterial({
      map: getStylizedBarkTexture(),
      roughness: 0.88,
      metalness: 0.0,
    });
    const hiveBump = createHoneycombBump();
    disposables.push(barkMat, hiveBump);

    const [hiveGlb, treeGlb, daisyGlb, lavenderGlb, poppyGlb, sunflowerGlb] = await Promise.all([
      assets.tryLoadModel('hive'),
      assets.tryLoadModel('tree'),
      assets.tryLoadModel('flower_daisy'),
      assets.tryLoadModel('flower_lavender'),
      assets.tryLoadModel('flower_poppy'),
      assets.tryLoadModel('flower_sunflower'),
    ]);
    const flowerModels: Partial<Record<FlowerKind, THREE.Group | null>> = {
      daisy: daisyGlb,
      lavender: lavenderGlb,
      poppy: poppyGlb,
      sunflower: sunflowerGlb,
    };

    const placeNormalizedTree = (
      proto: THREE.Group,
      targetHeight: number,
      castShadow: boolean,
      showHive: boolean,
    ): THREE.Group => {
      const clone = proto.clone(true);
      clone.traverse((child) => {
        if (child.name.startsWith('Hive_')) {
          child.visible = showHive;
        }
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = castShadow;
          child.receiveShadow = true;
        }
      });
      const box = new THREE.Box3().setFromObject(clone);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = targetHeight / Math.max(0.001, size.y);
      clone.scale.setScalar(scale);
      clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      const wrapper = new THREE.Group();
      wrapper.add(clone);
      return wrapper;
    };

    const buildGlbHeroHiveRig = (side: TeamSide, proto: THREE.Group): HiveRig => {
      const treePos = TREE_POSITIONS[side];
      const hivePos = HIVE_POSITIONS[side];
      const treeObj = placeNormalizedTree(proto, 18, true, true);
      treeObj.position.set(treePos.x, 0, treePos.z);
      // Hive hangs on local +X in stylized low-poly storybook_tree.glb: rotate right tree 180deg so both hives face inward!
      if (side === 'right') treeObj.rotation.y = Math.PI;
      group.add(treeObj);

      const pivot = new THREE.Group();
      pivot.position.set(hivePos.x, hivePos.y, hivePos.z);
      group.add(pivot);

      const ringGeo = new THREE.RingGeometry(2.3, 3.0, 32);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff4e3a,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      const dangerRing = new THREE.Mesh(ringGeo, ringMat);
      dangerRing.position.set(hivePos.x, 0.08, hivePos.z);
      dangerRing.visible = false;
      group.add(dangerRing);
      disposables.push(ringGeo, ringMat);

      return { pivot, dangerRing };
    };

    const hiveRigs: Record<TeamSide, HiveRig> = {
      left: treeGlb
        ? buildGlbHeroHiveRig('left', treeGlb)
        : buildHeroTreeAndHive('left', group, barkMat, hiveBump, hiveGlb, disposables),
      right: treeGlb
        ? buildGlbHeroHiveRig('right', treeGlb)
        : buildHeroTreeAndHive('right', group, barkMat, hiveBump, hiveGlb, disposables),
    };

    // Matching backdrop trees around the valley rim
    const bgTreeCoords: Array<[number, number, number]> = [
      [-34, -18, 1.0], [-20, -25, 0.9], [-2, -27, 1.12], [16, -25, 0.95], [34, -18, 1.05],
      [-36, 16, 0.88], [36, 16, 0.92],
    ];
    if (treeGlb) {
      for (const [bx, bz, bs] of bgTreeCoords) {
        const bg = placeNormalizedTree(treeGlb, 14 * bs, false, false);
        bg.position.set(bx, 0, bz);
        bg.rotation.y = (bx * 0.7 + bz * 0.3);
        group.add(bg);
      }
    } else {
      const bgTrunkGeo = new THREE.CylinderGeometry(0.55, 1.05, 8.0, 9);
      disposables.push(bgTrunkGeo);
      for (const [bx, bz, bs] of bgTreeCoords) {
        const bg = new THREE.Group();
        bg.position.set(bx, 0, bz);
        bg.scale.setScalar(bs);
        const tMesh = new THREE.Mesh(bgTrunkGeo, barkMat);
        tMesh.position.y = 4.0;
        bg.add(tMesh);
        const canopy = createStorybookCanopy(
          [
            [0, 10.6, 0, 2.7],
            [2.0, 9.4, 0.8, 2.1],
            [-2.0, 9.3, 0.6, 2.15],
            [0.4, 9.0, -1.8, 2.0],
            [-0.4, 9.1, 1.9, 2.0],
          ],
          4,
          disposables,
        );
        bg.add(canopy);
        group.add(bg);
      }
    }

    // Dynamic flowers (Blender GLB Daisy, Lavender, Poppy, Golden Sunflower with procedural fallback)
    const flowerRigs = new Map<string, FlowerRig>();
    for (const f of initialFlowers) {
      const proto = flowerModels[f.kind] ?? null;
      const rig = proto
        ? this.buildGlbFlower(f, proto, disposables)
        : this.buildFlower(f, disposables);
      group.add(rig.group);
      flowerRigs.set(f.id, rig);
    }

    return {
      group,
      sync(flowers: FlowerState[], hives: [HiveState, HiveState], time: number): void {
        for (const h of hives) {
          const rig = hiveRigs[h.side];
          const wobble = h.underAttack ? Math.sin(time * 16) * 0.12 : Math.sin(time * 1.4) * 0.025;
          rig.pivot.rotation.z = wobble;
          rig.dangerRing.visible = h.underAttack;
          if (h.underAttack) {
            rig.dangerRing.scale.setScalar(1.05 + Math.sin(time * 12) * 0.18);
          }
        }

        for (const f of flowers) {
          const rig = flowerRigs.get(f.id);
          if (!rig) continue;
          const ratio = Math.max(0.08, f.pollen / f.maxPollen);
          rig.core.scale.copy(rig.coreBaseScale).multiplyScalar(0.35 + ratio * 0.65);
          rig.head.rotation.z = Math.sin(time * 1.6 + f.pos.x * 0.5) * 0.045;
          if (rig.beacon) {
            rig.beacon.visible = f.pollen > 1;
            rig.beacon.scale.setScalar(0.95 + Math.sin(time * 3.5 + f.pos.z) * 0.12);
          }
        }
      },
      dispose(): void {
        for (const d of disposables) d.dispose();
      },
    };
  }

  private buildGlbFlower(
    f: FlowerState,
    proto: THREE.Group,
    disposables: Array<{ dispose(): void }>,
  ): FlowerRig {
    const group = new THREE.Group();
    group.position.set(f.pos.x, 0, f.pos.z);

    const head = new THREE.Group();
    const clone = proto.clone(true);
    let coreMesh: THREE.Mesh | null = null;
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m) m.side = THREE.DoubleSide;
        }
        if (mesh.name.includes('FlowerCore')) {
          coreMesh = mesh;
        }
      }
    });
    // Flower GLBs are normalized to ~1.0 unit stem height; scale smoothly to match game flower height
    const s = Math.max(0.85, f.pos.y * 0.96);
    clone.scale.setScalar(s);
    clone.rotation.y = (f.pos.x * 1.7 + f.pos.z * 2.3) % (Math.PI * 2);
    head.add(clone);
    group.add(head);

    let beacon: THREE.Mesh | undefined;
    if (f.kind === 'sunflower') {
      const bGeo = new THREE.RingGeometry(0.65, 0.92, 24);
      bGeo.rotateX(-Math.PI / 2);
      const bMat = new THREE.MeshBasicMaterial({
        color: 0xffd60a,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });
      beacon = new THREE.Mesh(bGeo, bMat);
      beacon.position.y = f.pos.y + 0.35;
      group.add(beacon);
      disposables.push(bGeo, bMat);
    }

    const finalCore = coreMesh ?? new THREE.Mesh();
    return {
      group,
      head,
      core: finalCore,
      coreBaseScale: finalCore.scale.clone(),
      beacon,
    };
  }

  private buildFlower(
    f: FlowerState,
    disposables: Array<{ dispose(): void }>,
  ): FlowerRig {
    const spec = FLOWER_CATALOG[f.kind];
    const group = new THREE.Group();
    group.position.set(f.pos.x, 0, f.pos.z);

    const stemGeo = new THREE.CylinderGeometry(0.055 * f.scale, 0.09 * f.scale, f.pos.y, 7);
    const stemMat = new THREE.MeshLambertMaterial({ color: 0x2d5e1e });
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.position.y = f.pos.y * 0.5;
    group.add(stem);
    disposables.push(stemGeo, stemMat);

    const head = new THREE.Group();
    head.position.y = f.pos.y;
    group.add(head);

    const petalMat = new THREE.MeshLambertMaterial({
      color: spec.petalHex,
      emissive: f.kind === 'sunflower' ? 0x5c3e00 : 0x000000,
    });
    const coreMat = new THREE.MeshLambertMaterial({
      color: spec.centerHex,
      emissive: f.kind === 'sunflower' ? 0x9c6500 : 0x241600,
    });
    disposables.push(petalMat, coreMat);

    let core: THREE.Mesh;
    if (f.kind === 'lavender') {
      const budGeo = new THREE.SphereGeometry(0.14 * f.scale, 7, 5);
      budGeo.scale(1.1, 0.85, 1.1);
      core = new THREE.Mesh(budGeo, petalMat);
      core.position.y = 0.08;
      head.add(core);
      for (let tier = 0; tier < 4; tier++) {
        const count = tier === 3 ? 2 : 4;
        const r = (0.14 - tier * 0.025) * f.scale;
        for (let j = 0; j < count; j++) {
          const a = (j / count) * Math.PI * 2 + tier * 0.65;
          const bud = new THREE.Mesh(budGeo, tier % 2 === 0 ? petalMat : coreMat);
          bud.position.set(Math.cos(a) * r, tier * 0.18 * f.scale, Math.sin(a) * r);
          bud.scale.setScalar(1 - tier * 0.14);
          head.add(bud);
        }
      }
      disposables.push(budGeo);
    } else {
      const coreGeo = new THREE.SphereGeometry(0.32 * f.scale, 12, 8);
      coreGeo.scale(1, 0.52, 1);
      core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 0.05;
      head.add(core);
      disposables.push(coreGeo);

      const petalCount = f.kind === 'sunflower' ? 12 : f.kind === 'poppy' ? 6 : 9;
      const pGeo = new THREE.SphereGeometry(0.24 * f.scale, 7, 5);
      pGeo.scale(1.85, 0.22, 0.75);
      for (let i = 0; i < petalCount; i++) {
        const a = (i / petalCount) * Math.PI * 2;
        const p = new THREE.Mesh(pGeo, petalMat);
        p.position.set(Math.cos(a) * 0.54 * f.scale, 0.02, Math.sin(a) * 0.54 * f.scale);
        p.rotation.y = -a;
        p.rotation.z = f.kind === 'poppy' ? 0.32 : 0.08;
        head.add(p);
      }
      disposables.push(pGeo);
    }

    let beacon: THREE.Mesh | undefined;
    if (f.kind === 'sunflower') {
      const bGeo = new THREE.TorusGeometry(1.15, 0.045, 6, 24);
      bGeo.rotateX(Math.PI / 2);
      const bMat = new THREE.MeshBasicMaterial({
        color: 0xffd60a,
        transparent: true,
        opacity: 0.55,
      });
      beacon = new THREE.Mesh(bGeo, bMat);
      beacon.position.y = 0.25;
      head.add(beacon);
      disposables.push(bGeo, bMat);
    }

    return { group, head, core, coreBaseScale: core.scale.clone(), beacon };
  }
}
