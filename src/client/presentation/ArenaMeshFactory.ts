import * as THREE from 'three';
import { HIVE_POSITIONS, TREE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { FlowerKind, FlowerState, HiveState, TeamSide } from '../../shared/domain/types.js';
import type { IAssetProvider } from '../infrastructure/AssetRegistry.js';
import { createFlowerRig, syncFlowerRig, type FlowerRig } from './FlowerMeshBuilder.js';
import { cloneNamedAsset } from './fxKitHelpers.js';
import { createHoneycombBump } from './proceduralTextures.js';
import {
  buildHeroTreeAndHive,
  createStorybookCanopy,
  getStylizedBarkTexture,
  type HiveRig,
} from './TreeAndHiveBuilder.js';

export interface ArenaHandle extends IDisposable {
  readonly group: THREE.Group;
  sync(
    flowers: FlowerState[],
    hives: [HiveState, HiveState],
    time: number,
    camQuat?: THREE.Quaternion,
    hivePulses?: [number, number],
  ): void;
}

export class ArenaMeshFactory {
  async create(
    assets: IAssetProvider,
    initialFlowers: FlowerState[],
    fxPack: THREE.Group | null = null,
  ): Promise<ArenaHandle> {
    const group = new THREE.Group();
    const disposables: Array<{ dispose(): void }> = [];

    const barkMat = new THREE.MeshStandardMaterial({
      map: getStylizedBarkTexture(),
      roughness: 0.88,
      metalness: 0.0,
    });
    const hiveBump = createHoneycombBump();
    disposables.push(barkMat, hiveBump);

    const [
      hiveGlb,
      treeGlb,
      daisyGlb,
      lavenderGlb,
      poppyGlb,
      sunflowerGlb,
      rainbowGlb,
      magnetGlb,
      shieldGlb,
      carnivoreGlb,
    ] = await Promise.all([
      assets.tryLoadModel('hive'),
      assets.tryLoadModel('tree'),
      assets.tryLoadModel('flower_daisy'),
      assets.tryLoadModel('flower_lavender'),
      assets.tryLoadModel('flower_poppy'),
      assets.tryLoadModel('flower_sunflower'),
      assets.tryLoadModel('flower_rainbow'),
      assets.tryLoadModel('flower_magnet'),
      assets.tryLoadModel('flower_shield'),
      assets.tryLoadModel('flower_carnivore'),
    ]);

    const flowerModels: Partial<Record<FlowerKind, THREE.Group | null>> = {
      daisy: daisyGlb,
      lavender: lavenderGlb,
      poppy: poppyGlb,
      sunflower: sunflowerGlb,
      rainbow: rainbowGlb,
      magnet: magnetGlb,
      shield: shieldGlb,
      carnivore: carnivoreGlb,
    };

    const placeNormalizedTree = (
      proto: THREE.Group,
      targetHeight: number,
      castShadow: boolean,
      showHive: boolean,
      showHiveBranch: boolean,
    ): THREE.Group => {
      const clone = proto.clone(true);
      clone.traverse((child) => {
        if (child.name === 'Hive_Branch' || child.name === 'Hive_Leaf') {
          child.visible = showHiveBranch;
        } else if (child.name.startsWith('Hive_')) {
          child.visible = showHive;
        }
        if (child instanceof THREE.Mesh) {
          child.castShadow = castShadow;
          child.receiveShadow = true;
          if (child.material instanceof THREE.MeshStandardMaterial) {
            const mat = child.material.clone();
            const isHoney = mat.name.includes('Hive') || mat.name.includes('Drip');
            if (!mat.roughnessMap) {
              mat.roughness = isHoney ? 0.24 : 0.62;
            }
            mat.metalness = 0.0;
            mat.envMapIntensity = 0.32;
            mat.flatShading = false;
            mat.needsUpdate = true;
            child.material = mat;
            disposables.push(mat);
          }
        }
      });

      const box = new THREE.Box3().setFromObject(clone);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = targetHeight / Math.max(0.001, size.y);
      clone.scale.setScalar(scale);
      // Keep exported trunk origin (0,0) when nearly centered so asymmetric Hive_Branch never shifts the trunk off TREE_POSITIONS
      const offX = Math.abs(center.x) < 1.5 ? 0 : -center.x * scale;
      const offZ = Math.abs(center.z) < 1.5 ? 0 : -center.z * scale;
      clone.position.set(offX, -box.min.y * scale, offZ);

      const wrapper = new THREE.Group();
      wrapper.add(clone);
      return wrapper;
    };

    const buildGlbHeroHiveRig = (side: TeamSide, proto: THREE.Group): HiveRig => {
      const treePos = TREE_POSITIONS[side];
      const hivePos = HIVE_POSITIONS[side];
      const hasStandaloneHive = hiveGlb !== null;
      const treeObj = placeNormalizedTree(proto, 18, true, !hasStandaloneHive, true);
      treeObj.position.set(treePos.x, 0, treePos.z);
      // Hive_Branch extends along local +X in storybook_tree.glb: rotate right tree 180deg so both face inward
      if (side === 'right') treeObj.rotation.y = Math.PI;
      group.add(treeObj);

      const pivot = new THREE.Group();
      pivot.position.set(hivePos.x, hivePos.y + 1.45, hivePos.z);
      if (hiveGlb) {
        const clonedHive = hiveGlb.clone(true);
        clonedHive.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            if (child.material instanceof THREE.MeshStandardMaterial) {
              child.material.envMapIntensity = 0.32;
              child.material.flatShading = false;
              child.material.needsUpdate = true;
            }
          }
        });
        // GoldenHive entrance faces local +Z; rotate inward toward the bee delivery side (+X left, -X right).
        clonedHive.rotation.y = side === 'left' ? Math.PI / 2 : -Math.PI / 2;
        pivot.add(clonedHive);
      }
      group.add(pivot);

      // Sculpted 3D FX_DangerCrest floating beside hive entrance (replaces flat RingGeometry!)
      const dangerCrest = cloneNamedAsset(fxPack, 'FX_DangerCrest', {
        castShadow: false,
        receiveShadow: false,
      });
      let dangerObj: THREE.Object3D;
      if (dangerCrest) {
        dangerCrest.position.set(hivePos.x, hivePos.y + 2.35, hivePos.z + 0.6);
        dangerCrest.scale.setScalar(1.35);
        dangerObj = dangerCrest;
      } else {
        const ringGeo = new THREE.RingGeometry(2.3, 3.0, 32);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xff4e3a,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
        });
        const fallback = new THREE.Mesh(ringGeo, ringMat);
        fallback.position.set(hivePos.x, 0.08, hivePos.z);
        disposables.push(ringGeo, ringMat);
        dangerObj = fallback;
      }
      dangerObj.visible = false;
      group.add(dangerObj);

      return { pivot, dangerRing: dangerObj as THREE.Mesh };
    };

    const hiveRigs: Record<TeamSide, HiveRig> = {
      left: treeGlb
        ? buildGlbHeroHiveRig('left', treeGlb)
        : buildHeroTreeAndHive('left', group, barkMat, hiveBump, hiveGlb, disposables),
      right: treeGlb
        ? buildGlbHeroHiveRig('right', treeGlb)
        : buildHeroTreeAndHive('right', group, barkMat, hiveBump, hiveGlb, disposables),
    };

    // Matching blossom-covered backdrop trees around the valley rim
    const bgTreeCoords: Array<[number, number, number]> = [
      [-34, -18, 1.0], [-20, -25, 0.92], [-8, -28, 1.1], [12, -26, 0.96],
      [26, -24, 1.02], [35, -18, 1.06], [-37, 16, 0.90], [37, 16, 0.92],
    ];
    if (treeGlb) {
      for (const [bx, bz, bs] of bgTreeCoords) {
        const bg = placeNormalizedTree(treeGlb, 14 * bs, false, false, false);
        bg.position.set(bx, 0, bz);
        bg.rotation.y = bx * 0.7 + bz * 0.3;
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
        bg.add(
          createStorybookCanopy(
            [[0, 10.6, 0, 2.7], [2.0, 9.4, 0.8, 2.1], [-2.0, 9.3, 0.6, 2.15]],
            4,
            disposables,
          ),
        );
        group.add(bg);
      }
    }

    // Dynamic flowers (all 8 low-poly Blender GLBs with procedural fallback)
    const flowerRigs = new Map<string, FlowerRig>();
    const syncFlowerSet = (flowers: FlowerState[]): void => {
      for (const f of flowers) {
        if (flowerRigs.has(f.id)) continue;
        const proto = flowerModels[f.kind] ?? null;
        const rig = createFlowerRig(f, proto, disposables, fxPack);
        group.add(rig.group);
        flowerRigs.set(f.id, rig);
      }
    };
    syncFlowerSet(initialFlowers);

    return {
      group,
      sync(
        flowers: FlowerState[],
        hives: [HiveState, HiveState],
        time: number,
        camQuat?: THREE.Quaternion,
        hivePulses?: [number, number],
      ): void {
        for (let i = 0; i < hives.length; i++) {
          const h = hives[i];
          const rig = hiveRigs[h.side];
          const wobble = h.underAttack ? Math.sin(time * 16) * 0.12 : Math.sin(time * 1.4) * 0.025;
          rig.pivot.rotation.z = wobble;
          // Squash-and-stretch "gulp" bounce when honey pours into the hive like filling a jug
          const pulse = hivePulses ? hivePulses[i] : 0;
          if (pulse > 0.001) {
            const wave = Math.sin(pulse * Math.PI * 3.0) * pulse;
            rig.pivot.scale.set(1 + wave * 0.14, 1 - wave * 0.10, 1 + wave * 0.14);
          } else {
            rig.pivot.scale.set(1, 1, 1);
          }
          rig.dangerRing.visible = h.underAttack;
          if (h.underAttack) {
            if (camQuat) rig.dangerRing.quaternion.copy(camQuat);
            rig.dangerRing.scale.setScalar(1.22 + Math.sin(time * 11) * 0.22);
          }
        }
        syncFlowerSet(flowers);
        for (const f of flowers) {
          const rig = flowerRigs.get(f.id);
          if (rig) syncFlowerRig(rig, f, time);
        }
      },
      dispose(): void {
        for (const d of disposables) d.dispose();
      },
    };
  }
}
