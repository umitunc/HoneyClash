import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { RaiderState } from '../../shared/domain/types.js';
import type { IAssetProvider } from '../infrastructure/AssetRegistry.js';
import { cloneNamedAsset } from './fxKitHelpers.js';
import { BadgerKinematics } from './raider/BadgerKinematics.js';

interface RaiderInstance {
  root: THREE.Group;
  body: THREE.Group;
  kinematics: BadgerKinematics | null;
  reachArm: THREE.Mesh | null;
  hand: THREE.Group | null;
  leftLeg: THREE.Group | null;
  rightLeg: THREE.Group | null;
  reticle: THREE.Object3D;
  materials: THREE.MeshStandardMaterial[];
}

export class RaiderMeshFactory implements IDisposable {
  private readonly active = new Map<string, RaiderInstance>();
  private readonly disposables: Array<{ dispose(): void }> = [];
  private raiderTemplate: THREE.Group | null = null;
  private fxPack: THREE.Group | null = null;
  private initialized = false;
  private lastTime = -1;

  private readonly _shoulder = new THREE.Vector3();
  private readonly _hand = new THREE.Vector3();
  private readonly _mid = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);

  readonly group = new THREE.Group();

  async init(assets: IAssetProvider, fxPack: THREE.Group | null = null): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    this.fxPack = fxPack;
    this.raiderTemplate = await assets.tryLoadModel('raider');
  }

  sync(raiders: RaiderState[], time: number, camQuat?: THREE.Quaternion): void {
    const dt =
      this.lastTime < 0 ? 1 / 60 : Math.min(0.05, Math.max(0.001, time - this.lastTime));
    this.lastTime = time;

    const aliveIds = new Set<string>();

    for (const r of raiders) {
      aliveIds.add(r.id);
      let inst = this.active.get(r.id);
      if (!inst) {
        inst = this.createRaiderInstance();
        this.group.add(inst.root);
        this.active.set(r.id, inst);
      }

      const dir = r.targetSide === 'left' ? 1 : -1;

      if (inst.kinematics) {
        // Articulated Honey Badger GLB with full 4-limb gait, spine wave, jaw, tail & 2-bone IK!
        inst.kinematics.update(inst.body, r, time, dt);
        this._hand.set(r.handPos.x, r.handPos.y, r.handPos.z);
        if (r.phase === 'approaching' || r.phase === 'climbing') {
          inst.kinematics.getGrabHandWorldPos(dir, this._hand);
        }
      } else {
        // Fallback procedural character (only used if GLB fails to load)
        inst.body.position.set(r.pos.x, r.pos.y, r.pos.z);
        inst.body.rotation.y = -dir * (Math.PI / 2);
        inst.body.rotation.x = r.phase === 'stung' ? Math.sin(time * 24) * 0.65 : Math.sin(time * 7) * 0.08;
        const stride = r.phase === 'climbing' || r.phase === 'approaching' ? Math.sin(time * 11) * 0.55 : 0.12;
        if (inst.leftLeg && inst.rightLeg) {
          inst.leftLeg.rotation.x = stride;
          inst.rightLeg.rotation.x = -stride;
        }
        this._shoulder.set(r.pos.x + dir * 0.25, r.pos.y + 0.45, r.pos.z + 0.22);
        this._hand.set(r.handPos.x, r.handPos.y, r.handPos.z);
        if (inst.reachArm && inst.hand) {
          this._mid.addVectors(this._shoulder, this._hand).multiplyScalar(0.5);
          const armLen = Math.max(0.3, this._shoulder.distanceTo(this._hand));
          this._dir.subVectors(this._hand, this._shoulder).normalize();
          inst.reachArm.position.copy(this._mid);
          inst.reachArm.scale.set(1, armLen, 1);
          inst.reachArm.quaternion.setFromUnitVectors(this._up, this._dir);
          inst.hand.position.copy(this._hand);
          inst.hand.quaternion.setFromUnitVectors(this._up, this._dir);
        }
      }

      const isTargetable =
        r.phase === 'approaching' ||
        r.phase === 'reaching' ||
        r.phase === 'stealing' ||
        r.phase === 'climbing';
      inst.reticle.visible = isTargetable;
      if (isTargetable) {
        inst.reticle.position.copy(this._hand);
        inst.reticle.position.y += 0.72;
        if (camQuat) inst.reticle.quaternion.copy(camQuat);
        inst.reticle.scale.setScalar(0.88 + Math.sin(time * 10) * 0.16);
      }

      const stungTint = r.phase === 'stung' ? 0xff453a : 0x000000;
      for (const m of inst.materials) {
        m.emissive.setHex(stungTint);
        m.emissiveIntensity = r.phase === 'stung' ? 0.85 : 0;
      }
    }

    for (const [id, inst] of this.active.entries()) {
      if (!aliveIds.has(id)) {
        this.group.remove(inst.root);
        this.active.delete(id);
      }
    }
  }

  private createRaiderInstance(): RaiderInstance {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const materials: THREE.MeshStandardMaterial[] = [];

    if (this.raiderTemplate) {
      const model = this.raiderTemplate.clone(true);
      model.scale.setScalar(1.08);
      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.material instanceof THREE.MeshStandardMaterial) {
            const mat = child.material.clone();
            child.material = mat;
            materials.push(mat);
          }
        }
      });
      body.add(model);

      const kinematics = BadgerKinematics.tryCreate(model);

      // Sculpted 3D FX_DangerCrest floating above the raider's grabbing paw!
      let reticle: THREE.Object3D;
      const crest = cloneNamedAsset(this.fxPack, 'FX_DangerCrest', {
        castShadow: false,
        receiveShadow: false,
      });
      if (crest) {
        crest.renderOrder = 10;
        reticle = crest;
      } else {
        const reticleGeo = new THREE.RingGeometry(0.34, 0.44, 24);
        const reticleMat = new THREE.MeshBasicMaterial({
          color: 0xff3b30,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          depthTest: false,
        });
        const fallback = new THREE.Mesh(reticleGeo, reticleMat);
        fallback.renderOrder = 10;
        this.disposables.push(reticleGeo, reticleMat);
        reticle = fallback;
      }
      root.add(reticle);

      return {
        root,
        body,
        kinematics,
        reachArm: null,
        hand: null,
        leftLeg: null,
        rightLeg: null,
        reticle,
        materials,
      };
    }

    return this.createFallbackInstance(root, body, materials);
  }

  private createFallbackInstance(
    root: THREE.Group,
    body: THREE.Group,
    materials: THREE.MeshStandardMaterial[],
  ): RaiderInstance {
    const tunicMat = new THREE.MeshStandardMaterial({ color: 0x265c37, roughness: 0.78 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1b, roughness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0be86, roughness: 0.7 });
    const maskMat = new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.85 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xd98038, roughness: 0.65 });
    materials.push(tunicMat, leatherMat, skinMat, maskMat, gloveMat);
    this.disposables.push(tunicMat, leatherMat, skinMat, maskMat, gloveMat);

    const torsoGeo = new THREE.CylinderGeometry(0.42, 0.48, 1.08, 12);
    const torso = new THREE.Mesh(torsoGeo, tunicMat);
    torso.castShadow = true;
    body.add(torso);

    const headGeo = new THREE.SphereGeometry(0.36, 16, 14);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.set(0, 0.88, 0.06);
    head.castShadow = true;
    body.add(head);

    const leftLeg = new THREE.Group();
    const rightLeg = new THREE.Group();
    const legGeo = new THREE.CapsuleGeometry(0.15, 0.48, 5, 8);
    for (const [grp, sx] of [[leftLeg, -0.22], [rightLeg, 0.22]] as const) {
      grp.position.set(sx, -0.5, 0);
      const legM = new THREE.Mesh(legGeo, leatherMat);
      legM.position.y = -0.3;
      grp.add(legM);
      body.add(grp);
    }

    const reachArmGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.0, 8);
    const reachArm = new THREE.Mesh(reachArmGeo, tunicMat);
    reachArm.castShadow = true;
    root.add(reachArm);

    const hand = new THREE.Group();
    const palmGeo = new THREE.BoxGeometry(0.42, 0.32, 0.26);
    const palm = new THREE.Mesh(palmGeo, gloveMat);
    palm.castShadow = true;
    hand.add(palm);
    root.add(hand);

    const retGeo = new THREE.TorusGeometry(0.76, 0.065, 8, 24);
    const retMat = new THREE.MeshBasicMaterial({
      color: 0xff453a,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    const reticle = new THREE.Mesh(retGeo, retMat);
    reticle.renderOrder = 10;
    root.add(reticle);

    this.disposables.push(torsoGeo, headGeo, legGeo, reachArmGeo, palmGeo, retGeo, retMat);

    return {
      root,
      body,
      kinematics: null,
      reachArm,
      hand,
      leftLeg,
      rightLeg,
      reticle,
      materials,
    };
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.active.clear();
  }
}
