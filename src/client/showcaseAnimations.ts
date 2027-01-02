import * as THREE from 'three';
import type { RaiderState } from '../shared/domain/types.js';
import { BadgerKinematics } from './presentation/raider/BadgerKinematics.js';

export interface ShowcaseAction {
  id: string;
  label: string;
  oneShot?: boolean;
}

interface DemoDart {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export class ShowcaseAnimator {
  private modelKey = '';
  private root: THREE.Group | null = null;
  private activeAction = 'idle';
  private morphMeshes: THREE.Mesh[] = [];
  private sipStraw: THREE.Object3D | null = null;
  private abdomenBone: THREE.Object3D | null = null;
  private dipperCap: THREE.Object3D | null = null;
  private dipperBaseScale = new THREE.Vector3(1, 1, 1);
  private badgerKin: BadgerKinematics | null = null;
  private badgerDummyGroup = new THREE.Group();
  private flowerCore: THREE.Object3D | null = null;
  private flowerCoreBase = new THREE.Vector3(1, 1, 1);
  private jawL: THREE.Object3D | null = null;
  private jawR: THREE.Object3D | null = null;
  private windStreamers: THREE.Object3D | null = null;

  private blinkTimer = 1.6;
  private blinkProg = -1;
  private stingTimer = 0;
  private talkMode = false;

  private readonly darts: DemoDart[] = [];
  private readonly dartGeo = new THREE.ConeGeometry(0.065, 0.42, 10).rotateX(Math.PI / 2);
  private readonly dartMat = new THREE.MeshStandardMaterial({
    color: 0x3b1204,
    emissive: 0xff9f0a,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });

  constructor(private readonly scene: THREE.Scene, private readonly stage: THREE.Group) {}

  getActionsForModel(key: string): ShowcaseAction[] {
    if (key === 'leftBee' || key === 'rightBee') {
      return [
        { id: 'idle', label: '🐝 Uçuş (Hover)' },
        { id: 'sip', label: '🍯 Bal Topla / Em' },
        { id: 'home', label: '🏠 Kovana Dön' },
        { id: 'land', label: '⬇️ İniş (Land)' },
        { id: 'dizzy', label: '💫 Baygın' },
        { id: 'talk', label: '🗣️ Ağız Hareketi' },
        { id: 'blink', label: '👁 Göz Kırp', oneShot: true },
        { id: 'sting', label: '🎯 Popodan Sok!', oneShot: true },
      ];
    }
    if (key === 'raider') {
      return [
        { id: 'approaching', label: '🐾 Yürüme' },
        { id: 'climbing', label: '🧗 Sürünme / Tırmanma' },
        { id: 'reaching', label: '🖐️ Kovana Uzanma' },
        { id: 'stealing', label: '🍯 Bal Çalma' },
        { id: 'stung', label: '💥 Sokuldu!' },
        { id: 'escaped', label: '💨 Kaçış Koşusu' },
      ];
    }
    if (key === 'hive') {
      return [
        { id: 'idle', label: '🌿 Sakin Sallanma' },
        { id: 'attack', label: '🚨 Saldırı Altında!' },
      ];
    }
    if (key === 'boost_ring') {
      return [
        { id: 'ready', label: '💨 Aktif / Rüzgarlı' },
        { id: 'cooldown', label: '⏸️ Bekleme' },
      ];
    }
    if (key === 'flower_carnivore') {
      return [
        { id: 'open', label: '🌸 Açık (Open)' },
        { id: 'warning', label: '⚠️ Uyarı Titremesi' },
        { id: 'snap', label: '🦷 Isır! (Snap)' },
      ];
    }
    if (key.startsWith('flower_')) {
      return [
        { id: 'sway', label: '🌿 Rüzgar & Polen' },
        { id: 'harvest', label: '🍯 Polen Toplanıyor' },
      ];
    }
    return [{ id: 'idle', label: '✨ Sakin Sergileme' }];
  }

  attach(key: string, root: THREE.Group): string {
    this.modelKey = key;
    this.root = root;
    this.stingTimer = 0;
    this.talkMode = false;
    this.morphMeshes = [];
    root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.morphTargetDictionary && o.morphTargetInfluences) {
        this.morphMeshes.push(o);
      }
    });
    this.sipStraw = root.getObjectByName('SipStraw') ?? null;
    if (this.sipStraw) this.sipStraw.visible = false;
    this.abdomenBone = root.getObjectByName('Abdomen') ?? null;
    this.dipperCap = root.getObjectByName('DipperHoneyCap') ?? null;
    if (this.dipperCap) this.dipperBaseScale.copy(this.dipperCap.scale);
    this.badgerKin = key === 'raider' ? BadgerKinematics.tryCreate(root) : null;
    this.flowerCore = root.getObjectByName('FlowerCore') ?? null;
    if (this.flowerCore) this.flowerCoreBase.copy(this.flowerCore.scale);
    this.jawL = root.getObjectByName('CarnivoreJaw_L') ?? null;
    this.jawR = root.getObjectByName('CarnivoreJaw_R') ?? null;
    this.windStreamers = root.getObjectByName('Wind_Streamers') ?? null;

    const actions = this.getActionsForModel(key);
    this.activeAction = actions[0]?.id ?? 'idle';
    return this.activeAction;
  }

  triggerAction(id: string): string {
    if (id === 'blink') {
      this.blinkProg = 0;
      return this.activeAction;
    }
    if (id === 'sting') {
      this.fireDemoSting();
      return this.activeAction;
    }
    if (id === 'talk') {
      this.talkMode = !this.talkMode;
      this.activeAction = this.talkMode ? 'talk' : 'idle';
      return this.activeAction;
    }
    this.talkMode = false;
    this.activeAction = id;
    return this.activeAction;
  }

  isStinging(): boolean {
    return this.stingTimer > 0;
  }

  private setMorph(name: string, val: number): void {
    for (const m of this.morphMeshes) {
      const idx = m.morphTargetDictionary?.[name];
      if (idx !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[idx] = val;
    }
  }

  private fireDemoSting(): void {
    this.stingTimer = 0.65;
    if (!this.root) return;
    const dart = new THREE.Mesh(this.dartGeo, this.dartMat);
    const backDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.stage.quaternion).normalize();
    const origin = new THREE.Vector3(0, 0.62, 0).addScaledVector(backDir, 0.72);
    dart.position.copy(origin);
    dart.lookAt(origin.clone().add(backDir));
    this.scene.add(dart);
    this.darts.push({ mesh: dart, vel: backDir.multiplyScalar(7.5), life: 1.1 });
  }

  update(dt: number, t: number, mixer: THREE.AnimationMixer | null, playAnim: boolean): void {
    this.updateDarts(dt);
    if (!this.root) return;

    if (this.modelKey === 'leftBee' || this.modelKey === 'rightBee') {
      this.updateBee(dt, t, mixer, playAnim);
    } else if (this.modelKey === 'raider' && this.badgerKin) {
      this.updateBadger(dt, t, playAnim);
    } else if (this.modelKey === 'hive') {
      const spd = this.activeAction === 'attack' ? 16 : 1.6;
      const amp = this.activeAction === 'attack' ? 0.14 : 0.03;
      this.root.rotation.z = playAnim ? Math.sin(t * spd) * amp : 0;
    } else if (this.modelKey === 'boost_ring') {
      const ready = this.activeAction === 'ready';
      if (this.windStreamers) {
        this.windStreamers.visible = ready;
        if (playAnim && ready) this.windStreamers.rotation.z = -t * 2.4;
      }
      this.root.position.y = playAnim ? Math.sin(t * 2.1) * 0.12 : 0;
    } else if (this.modelKey.startsWith('flower_')) {
      this.updateFlower(t, playAnim);
    }
  }

  private updateBee(dt: number, t: number, mixer: THREE.AnimationMixer | null, playAnim: boolean): void {
    const act = this.activeAction;
    if (mixer && playAnim) {
      mixer.timeScale =
        act === 'dizzy' ? 0.25 : act === 'sip' ? 0.35 : act === 'home' ? 1.65 : this.stingTimer > 0 ? 1.85 : 1.15;
      mixer.update(dt);
    }
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkProg < 0) {
      this.blinkProg = 0;
      this.blinkTimer = 2.5 + Math.random() * 1.6;
    }
    let blinkVal = 0;
    if (this.blinkProg >= 0) {
      this.blinkProg += dt / 0.16;
      if (this.blinkProg >= 1) this.blinkProg = -1;
      else blinkVal = Math.sin(this.blinkProg * Math.PI);
    }
    const whip = this.stingTimer > 0 ? Math.sin((this.stingTimer / 0.65) * Math.PI) : 0;
    if (this.stingTimer > 0) this.stingTimer = Math.max(0, this.stingTimer - dt);

    const isSip = act === 'sip' && this.stingTimer <= 0;
    this.setMorph('Blink', Math.min(1, Math.max(blinkVal, whip * 0.45)));
    if (isSip) {
      const p = Math.sin(t * 13);
      this.setMorph('Mouth_Sip', 0.68 + p * 0.3);
      this.setMorph('Mouth_Open', 0);
      if (this.sipStraw) {
        this.sipStraw.visible = true;
        this.sipStraw.scale.set(1, 1, 1 + p * 0.15);
      }
    } else {
      this.setMorph('Mouth_Sip', 0);
      if (this.sipStraw) this.sipStraw.visible = false;
      this.setMorph('Mouth_Open', this.talkMode ? 0.5 + 0.5 * Math.sin(t * 9) : whip * 0.88);
    }

    // Body attitude per mode
    const sipTilt = isSip ? 0.16 + Math.sin(t * 11) * 0.05 : 0;
    const homeTilt = act === 'home' ? 0.14 : 0;
    const landTilt = act === 'land' ? -0.18 : 0;
    const dizzyRoll = act === 'dizzy' ? Math.sin(t * 6) * 0.28 : 0;
    this.root!.rotation.x = sipTilt + homeTilt + landTilt - whip * 0.28;
    this.root!.rotation.z = dizzyRoll + (act === 'home' ? Math.sin(t * 9) * 0.08 : 0);
    if (this.abdomenBone && whip > 0.01) {
      this.abdomenBone.rotation.x += -whip * 0.45;
      this.abdomenBone.scale.set(1 - whip * 0.15, 1 + whip * 0.25, 1 - whip * 0.15);
    }
    if (this.dipperCap) {
      const mul = act === 'home' ? 1.45 + Math.sin(t * 9) * 0.08 : isSip ? 0.9 + (0.5 + 0.5 * Math.sin(t * 4)) * 0.5 : 1.0;
      this.dipperCap.scale.copy(this.dipperBaseScale).multiplyScalar(mul);
    }
  }

  private updateBadger(dt: number, t: number, playAnim: boolean): void {
    if (!playAnim || !this.badgerKin) return;
    const phase = this.activeAction as RaiderState['phase'];
    const mock: RaiderState = {
      id: 'demo-badger',
      targetSide: 'left',
      phase,
      pos: { x: Math.sin(t * 2.4) * 1.4, y: phase === 'climbing' ? 3.5 + Math.sin(t * 2.2) * 1.2 : 0.8, z: 0 },
      handPos: { x: 1.6, y: 2.2 + Math.sin(t * 5) * 0.25, z: 0.4 },
      climbProgress: 0.5 + 0.5 * Math.sin(t * 2.5),
      stolenHoney: phase === 'stealing' ? 10 : 0,
      phaseTimer: 0.5,
    };
    this.badgerKin.update(this.badgerDummyGroup, mock, t, dt);
    // Keep badger centered on showcase pedestal while preserving all 21 animated joints!
    this.root!.rotation.x = this.badgerDummyGroup.rotation.x;
    this.root!.rotation.z = this.badgerDummyGroup.rotation.z;
  }

  private updateFlower(t: number, playAnim: boolean): void {
    if (!playAnim) return;
    this.root!.rotation.z = Math.sin(t * 1.8) * 0.05;
    if (this.flowerCore) {
      const ratio = this.activeAction === 'harvest' ? 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(t * 3.5)) : 1.0;
      this.flowerCore.scale.copy(this.flowerCoreBase).multiplyScalar(ratio);
    }
    if (this.jawL && this.jawR) {
      let ang = 0.42 + Math.sin(t * 2.2) * 0.06;
      if (this.activeAction === 'warning') ang = 0.36 + Math.sin(t * 28) * 0.24;
      else if (this.activeAction === 'snap') ang = -0.34;
      this.jawL.rotation.z = ang;
      this.jawR.rotation.z = -ang;
    }
  }

  private updateDarts(dt: number): void {
    for (let i = this.darts.length - 1; i >= 0; i--) {
      const d = this.darts[i];
      d.mesh.position.addScaledVector(d.vel, dt);
      d.life -= dt;
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.darts.splice(i, 1);
      }
    }
  }
}
