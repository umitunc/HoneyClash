import * as THREE from 'three';
import { TREE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { RaiderState } from '../../shared/domain/types.js';
import type { IAssetProvider } from '../infrastructure/AssetRegistry.js';

interface RaiderInstance {
  root: THREE.Group;
  body: THREE.Group;
  reachArm: THREE.Mesh;
  hand: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  reticle: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
  crawlBlend: number;
}

export class RaiderMeshFactory implements IDisposable {
  private readonly active = new Map<string, RaiderInstance>();
  private readonly disposables: Array<{ dispose(): void }> = [];
  private raiderTemplate: THREE.Group | null = null;
  private initialized = false;
  private readonly _shoulder = new THREE.Vector3();
  private readonly _hand = new THREE.Vector3();
  private readonly _mid = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);

  readonly group = new THREE.Group();

  async init(assets: IAssetProvider): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    this.raiderTemplate = await assets.tryLoadModel('raider');
  }

  sync(raiders: RaiderState[], time: number): void {
    const aliveIds = new Set<string>();

    for (const r of raiders) {
      aliveIds.add(r.id);
      let inst = this.active.get(r.id);
      if (!inst) {
        inst = this.createRaiderInstance(r.targetSide === 'left' ? 1 : -1);
        this.group.add(inst.root);
        this.active.set(r.id, inst);
      }

      const dir = r.targetSide === 'left' ? 1 : -1;
      const isCrawling = r.phase === 'approaching';
      const targetCrawl = isCrawling ? 1 : 0;
      inst.crawlBlend += (targetCrawl - inst.crawlBlend) * 0.14;

      // Ground crawl posture: low horizontal belly-crawl facing the target tree with lively slither-waddle!
      const treePos = TREE_POSITIONS[r.targetSide];
      const crawlYaw = Math.atan2(
        treePos.x + dir * 1.15 - r.pos.x,
        0.2 - r.pos.z,
      );
      const climbYaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const yaw = isCrawling ? crawlYaw : climbYaw;

      const crawlPitch = Math.PI * 0.44 + Math.sin(time * 13) * 0.06;
      const crawlRoll = Math.sin(time * 12) * 0.16;
      const climbPitch = r.phase === 'stung' ? Math.sin(time * 24) * 0.65 : Math.sin(time * 7) * 0.08;

      inst.body.position.set(
        r.pos.x,
        r.pos.y + inst.crawlBlend * 0.48,
        r.pos.z,
      );
      inst.body.rotation.order = 'YXZ';
      inst.body.rotation.y = yaw;
      inst.body.rotation.x = climbPitch * (1 - inst.crawlBlend) + crawlPitch * inst.crawlBlend;
      inst.body.rotation.z = crawlRoll * inst.crawlBlend;

      // Animate crawling / climbing legs
      const stride =
        r.phase === 'climbing' || isCrawling
          ? Math.sin(time * (isCrawling ? 14 : 11)) * 0.55
          : 0.12;
      inst.leftLeg.rotation.x = stride;
      inst.rightLeg.rotation.x = -stride;

      // Extend reaching clawed paw only once at the tree (keep hidden while crawling low on the ground!)
      const showReachPaw = !isCrawling;
      inst.reachArm.visible = showReachPaw;
      inst.hand.visible = showReachPaw;

      this._shoulder.set(r.pos.x + dir * 0.25, r.pos.y + 0.45, r.pos.z + 0.22);
      this._hand.set(r.handPos.x, r.handPos.y, r.handPos.z);
      if (showReachPaw) {
        this._mid.addVectors(this._shoulder, this._hand).multiplyScalar(0.5);
        const armLen = Math.max(0.3, this._shoulder.distanceTo(this._hand));
        this._dir.subVectors(this._hand, this._shoulder).normalize();
        inst.reachArm.position.copy(this._mid);
        inst.reachArm.scale.set(1, armLen, 1);
        inst.reachArm.quaternion.setFromUnitVectors(this._up, this._dir);

        inst.hand.position.copy(this._hand);
        inst.hand.quaternion.setFromUnitVectors(this._up, this._dir);
      }

      const isTargetable =
        r.phase === 'approaching' ||
        r.phase === 'reaching' ||
        r.phase === 'stealing' ||
        r.phase === 'climbing';
      inst.reticle.visible = isTargetable;
      if (isTargetable) {
        inst.reticle.position.copy(this._hand);
        inst.reticle.rotation.z = time * 2.8;
        inst.reticle.scale.setScalar(1 + Math.sin(time * 10) * 0.22);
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

  private createRaiderInstance(_dirToHive: number): RaiderInstance {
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
            const mat = (child.material as THREE.MeshStandardMaterial).clone();
            child.material = mat;
            materials.push(mat);
          }
        }
      });
      body.add(model);

      // Dynamic black furry Honey Badger reaching arm + clawed paw grabbing the beehive!
      const furMat = new THREE.MeshStandardMaterial({ color: 0x1e1f26, roughness: 0.86, flatShading: true });
      const pawMat = new THREE.MeshStandardMaterial({ color: 0x2c2e38, roughness: 0.82, flatShading: true });
      const clawMat = new THREE.MeshStandardMaterial({ color: 0xe8dfc4, roughness: 0.38, flatShading: true });
      materials.push(furMat, pawMat);
      this.disposables.push(furMat, pawMat, clawMat);

      const armGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.0, 7);
      const reachArm = new THREE.Mesh(armGeo, furMat);
      reachArm.castShadow = true;

      const hand = new THREE.Group();
      const palmGeo = new THREE.IcosahedronGeometry(0.22, 1);
      palmGeo.scale(1.15, 0.9, 0.85);
      const palm = new THREE.Mesh(palmGeo, pawMat);
      palm.castShadow = true;
      hand.add(palm);

      const clawGeo = new THREE.ConeGeometry(0.042, 0.22, 5);
      for (let i = -1; i <= 1; i++) {
        const claw = new THREE.Mesh(clawGeo, clawMat);
        claw.position.set(i * 0.095, 0.22, 0.06);
        claw.rotation.x = 0.25;
        hand.add(claw);
      }
      this.disposables.push(armGeo, palmGeo, clawGeo);

      const dummyLegL = new THREE.Group();
      const dummyLegR = new THREE.Group();
      const reticleGeo = new THREE.RingGeometry(0.32, 0.42, 24);
      const reticleMat = new THREE.MeshBasicMaterial({
        color: 0xff3b30,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      });
      const reticle = new THREE.Mesh(reticleGeo, reticleMat);
      this.disposables.push(reticleGeo, reticleMat);

      root.add(reachArm, hand, reticle);
      return {
        root,
        body,
        reachArm,
        hand,
        leftLeg: dummyLegL,
        rightLeg: dummyLegR,
        reticle,
        materials,
        crawlBlend: 1,
      };
    }

    const tunicMat = new THREE.MeshStandardMaterial({ color: 0x265c37, roughness: 0.78 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1b, roughness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0be86, roughness: 0.7 });
    const maskMat = new THREE.MeshStandardMaterial({ color: 0x1c1816, roughness: 0.85 });
    const honeyJarMat = new THREE.MeshPhysicalMaterial({ color: 0xffb703, roughness: 0.15, clearcoat: 1 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xd98038, roughness: 0.65 });
    materials.push(tunicMat, leatherMat, skinMat, maskMat, gloveMat);
    this.disposables.push(tunicMat, leatherMat, skinMat, maskMat, honeyJarMat, gloveMat);

    const leftLeg = new THREE.Group();
    const rightLeg = new THREE.Group();

    // Sculpted tunic torso + belt + honey jar on hip
    const torsoGeo = new THREE.CylinderGeometry(0.42, 0.48, 1.08, 12);
      const torso = new THREE.Mesh(torsoGeo, tunicMat);
      torso.castShadow = true;
      body.add(torso);

      const beltGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.16, 12);
      const belt = new THREE.Mesh(beltGeo, leatherMat);
      belt.position.y = -0.26;
      body.add(belt);

      const jarGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.34, 10);
      const jar = new THREE.Mesh(jarGeo, honeyJarMat);
      jar.position.set(0.48, -0.34, 0.08);
      body.add(jar);

      // Expressive head + bandit mask + eyes + pointed forest hood
      const headGeo = new THREE.SphereGeometry(0.36, 16, 14);
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.set(0, 0.88, 0.06);
      head.castShadow = true;
      body.add(head);

      const maskGeo = new THREE.BoxGeometry(0.56, 0.16, 0.24);
      const mask = new THREE.Mesh(maskGeo, maskMat);
      mask.position.set(0, 0.91, 0.28);
      body.add(mask);

      const eyeGeo = new THREE.SphereGeometry(0.055, 8, 6);
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(s * 0.13, 0.92, 0.41);
        body.add(eye);
      }

      const hoodGeo = new THREE.ConeGeometry(0.48, 0.72, 12);
      const hood = new THREE.Mesh(hoodGeo, tunicMat);
      hood.position.set(0, 1.18, -0.14);
      hood.rotation.x = -0.58;
      body.add(hood);

      // Backpack + straps
      const packGeo = new THREE.BoxGeometry(0.64, 0.76, 0.42);
      const pack = new THREE.Mesh(packGeo, leatherMat);
      pack.position.set(0, 0.12, -0.46);
      pack.castShadow = true;
      body.add(pack);

      // Left gripping arm holding trunk
      const gripArmGeo = new THREE.CapsuleGeometry(0.11, 0.58, 5, 8);
      const gripArm = new THREE.Mesh(gripArmGeo, tunicMat);
      gripArm.position.set(-0.48, 0.35, 0.24);
      gripArm.rotation.set(0.95, 0, 0.35);
      body.add(gripArm);

      // Articulated legs + boots
      const legGeo = new THREE.CapsuleGeometry(0.15, 0.48, 5, 8);
      const bootGeo = new THREE.BoxGeometry(0.24, 0.22, 0.38);
      for (const [grp, sx] of [[leftLeg, -0.22], [rightLeg, 0.22]] as const) {
        grp.position.set(sx, -0.5, 0);
        const legM = new THREE.Mesh(legGeo, leatherMat);
        legM.position.y = -0.3;
        const bootM = new THREE.Mesh(bootGeo, maskMat);
        bootM.position.set(0, -0.62, 0.08);
        grp.add(legM, bootM);
        body.add(grp);
      }

      this.disposables.push(
        torsoGeo, beltGeo, jarGeo, headGeo, maskGeo, eyeGeo, eyeMat, hoodGeo, packGeo, gripArmGeo, legGeo, bootGeo,
      );

    // Dynamic reaching arm connecting shoulder to grabbing hand
    const reachArmGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.0, 8);
    const reachArm = new THREE.Mesh(reachArmGeo, tunicMat);
    reachArm.castShadow = true;
    root.add(reachArm);

    // Sculpted 5-fingered gloved grabbing hand
    const hand = new THREE.Group();
    const palmGeo = new THREE.BoxGeometry(0.42, 0.32, 0.26);
    const palm = new THREE.Mesh(palmGeo, gloveMat);
    palm.castShadow = true;
    hand.add(palm);

    const fingerGeo = new THREE.CapsuleGeometry(0.065, 0.24, 4, 6);
    for (let i = -1.5; i <= 1.5; i += 1) {
      const f = new THREE.Mesh(fingerGeo, gloveMat);
      f.position.set(i * 0.1, 0.26, 0.05);
      f.rotation.x = 0.28;
      hand.add(f);
    }
    const thumb = new THREE.Mesh(fingerGeo, gloveMat);
    thumb.position.set(-0.24, 0.08, 0.08);
    thumb.rotation.z = 0.85;
    hand.add(thumb);
    root.add(hand);

    // Pulsing red target crosshair reticle around hand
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

    this.disposables.push(reachArmGeo, palmGeo, fingerGeo, retGeo, retMat);

    return { root, body, reachArm, hand, leftLeg, rightLeg, reticle, materials, crawlBlend: 1 };
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.active.clear();
  }
}
