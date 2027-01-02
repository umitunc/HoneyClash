import * as THREE from 'three';
import { TREE_POSITIONS } from '../../shared/config/gameConfig.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type {
  GameEvent,
  MatchSnapshot,
  TeamSide,
} from '../../shared/domain/types.js';
import { FlowerSystem } from '../../shared/simulation/FlowerSystem.js';
import type { IAssetProvider } from '../infrastructure/AssetRegistry.js';
import { ArenaMeshFactory, type ArenaHandle } from './ArenaMeshFactory.js';
import { BeeMeshFactory, type BeeRig } from './BeeMeshFactory.js';
import { BoostRingsAndDropsFx } from './BoostRingsAndDropsFx.js';
import { EffectsPool } from './EffectsPool.js';
import { FlowerPollenGauge } from './FlowerPollenGauge.js';
import { GrassFieldFactory, type GrassFieldHandle } from './GrassFieldFactory.js';
import { HiveBankFx } from './HiveBankFx.js';
import {
  buildMeadowEnvironment,
  type MeadowEnvironmentHandle,
} from './MeadowEnvironmentBuilder.js';
import { PollenHarvestFx } from './PollenHarvestFx.js';
import { RaiderMeshFactory } from './RaiderMeshFactory.js';
import { setupSkyAndLighting, type SkyAndLightingHandle } from './SkyAndLighting.js';

export type CameraMode = 'wide' | 'wideFollow' | 'follow';

export class SceneManager implements IDisposable {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private readonly beeFactory = new BeeMeshFactory();
  private readonly grassFactory = new GrassFieldFactory();
  private readonly arenaFactory = new ArenaMeshFactory();
  private readonly raiderFactory = new RaiderMeshFactory();
  private readonly effects = new EffectsPool();
  private readonly hiveBankFx = new HiveBankFx();
  private readonly flowerGauge = new FlowerPollenGauge();
  private readonly pollenHarvestFx = new PollenHarvestFx();
  private readonly bonusFx = new BoostRingsAndDropsFx();
  private lastSnapshot: MatchSnapshot | null = null;

  private grassHandle: GrassFieldHandle | null = null;
  private arenaHandle: ArenaHandle | null = null;
  private skyHandle: SkyAndLightingHandle | null = null;
  private meadowEnv: MeadowEnvironmentHandle | null = null;
  private bees: [BeeRig, BeeRig] | null = null;
  private beeNames: [string, string] = ['', ''];

  private camTarget = new THREE.Vector3(0, 4.5, 0);
  private shakeStrength = 0;
  private readonly _desiredCam = new THREE.Vector3();
  private readonly _desiredTarget = new THREE.Vector3();
  private readonly onResize: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.6;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(
      this.computeTargetFov(window.innerWidth / Math.max(1, window.innerHeight)),
      window.innerWidth / Math.max(1, window.innerHeight),
      0.2,
      260,
    );
    this.camera.position.set(0, 11.5, 30);
    this.camera.lookAt(0, 6.2, 0);

    this.scene.background = new THREE.Color(0x52b2ff);
    this.scene.fog = null;

    const isMobile =
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
    this.skyHandle = setupSkyAndLighting(this.scene, isMobile);
    this.scene.add(this.raiderFactory.group);
    this.scene.add(this.effects.group);
    this.scene.add(this.hiveBankFx.group);
    this.scene.add(this.flowerGauge.group);
    this.scene.add(this.pollenHarvestFx.group);
    this.scene.add(this.bonusFx.group);

    this.onResize = () => {
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.camera.aspect = aspect;
      this.camera.fov = this.computeTargetFov(aspect);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', this.onResize);
  }

  async initWorld(assets: IAssetProvider, onProgress?: () => void): Promise<void> {
    const isMobile =
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
    const step = <T,>(p: Promise<T>): Promise<T> =>
      p.finally(() => {
        onProgress?.();
      });

    const envMap = await step(assets.getMeadowEnvMap(this.renderer));
    if (envMap) {
      this.scene.environment = envMap;
      this.scene.environmentIntensity = 0.26;
    }

    const previewFlowers = new FlowerSystem().createInitialFlowers();
    // Load sculpted Blender MCP FX & Scenery packs first so every factory gets them
    const [boostRingProto, fxPack, envPack] = await Promise.all([
      step(assets.tryLoadModel('boost_ring')),
      step(assets.tryLoadModel('fx_props')),
      step(assets.tryLoadModel('env_scenery')),
    ]);

    this.skyHandle?.setEnvScenery(envPack);
    this.bonusFx.setAssets(boostRingProto, fxPack);
    this.effects.setFxPack(fxPack);
    this.pollenHarvestFx.setFxPack(fxPack);
    this.hiveBankFx.setFxPack(fxPack);

    const [grass, arena, leftBeeModel, rightBeeModel] = await Promise.all([
      step(this.grassFactory.create(assets, isMobile)),
      step(this.arenaFactory.create(assets, previewFlowers, fxPack)),
      step(assets.tryLoadAnimatedModel('leftBee')),
      step(assets.tryLoadAnimatedModel('rightBee')),
      step(this.raiderFactory.init(assets, fxPack)),
    ]);

    this.beeFactory.setLeftBeeModel(leftBeeModel);
    this.beeFactory.setRightBeeModel(rightBeeModel);
    this.grassHandle = grass;
    this.arenaHandle = arena;
    this.meadowEnv = buildMeadowEnvironment(isMobile, envPack);
    this.scene.add(grass.group);
    this.scene.add(this.meadowEnv.group);
    this.scene.add(arena.group);
  }

  handleEvent(event: GameEvent): void {
    if (event.type === 'raider_stung') {
      this.effects.spawnBurst(event.pos, 0xff7718);
      this.shakeStrength = 0.55;
    } else if (event.type === 'bee_stung') {
      this.effects.spawnBurst(event.pos, 0xff9f0a);
      this.shakeStrength = Math.max(this.shakeStrength, 0.4);
    } else if (event.type === 'bee_killed') {
      this.effects.spawnBurst(event.pos, 0xff3b30);
      this.shakeStrength = 0.65;
    } else if (event.type === 'honey_banked') {
      const beeIdx = event.side === 'left' ? 0 : 1;
      const beePos = this.lastSnapshot?.players[beeIdx].pos;
      this.hiveBankFx.trigger(event.side, event.amount, beePos);
      this.effects.spawnBurst(event.pos, 0xffd60a);
    } else if (event.type === 'home_boost_activated') {
      this.effects.spawnBurst(event.pos, 0x34d399);
    } else if (event.type === 'buff_activated') {
      const col = event.buff === 'speed' ? 0xff8ce6 : event.buff === 'magnet' ? 0x22d3ee : 0xff7ab8;
      this.effects.spawnBurst(event.pos, col);
    } else if (event.type === 'nectar_orb_picked') {
      this.effects.spawnBurst(event.pos, 0xffd60a);
    } else if (event.type === 'boost_ring_passed') {
      this.effects.spawnBurst(event.pos, 0x7ef3ff);
    } else if (event.type === 'shield_blocked') {
      this.effects.spawnBurst(event.pos, 0xff9ec7);
    } else if (event.type === 'carnivore_snapped') {
      this.effects.spawnBurst(event.pos, event.blocked ? 0xff9ec7 : 0xa855f7);
      this.shakeStrength = Math.max(this.shakeStrength, 0.35);
    } else if (event.type === 'sting_fired') {
      this.effects.spawnBurst(event.pos, 0xffa824);
      this.shakeStrength = Math.max(this.shakeStrength, 0.22);
    }
  }

  private cameraMode: CameraMode =
    window.innerWidth < window.innerHeight ? 'wideFollow' : 'wide';
  private onCameraModeChange: ((mode: CameraMode) => void) | null = null;
  private aimTimer = 0;
  private aimYaw = 0;
  private readonly seenStingerIds = new Set<string>();
  private keyBound = false;

  private getAspectFactor(): number {
    return Math.min(1, Math.max(0, (1.25 - this.camera.aspect) / 0.75));
  }

  private computeTargetFov(aspect: number): number {
    const af = Math.min(1, Math.max(0, (1.25 - aspect) / 0.75));
    return 52 + af * 14;
  }

  setCameraModeListener(listener: (mode: CameraMode) => void): void {
    this.onCameraModeChange = listener;
    listener(this.cameraMode);
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  toggleCameraMode(): CameraMode {
    this.cameraMode =
      this.cameraMode === 'wide'
        ? 'wideFollow'
        : this.cameraMode === 'wideFollow'
          ? 'follow'
          : 'wide';
    this.onCameraModeChange?.(this.cameraMode);
    return this.cameraMode;
  }

  private bindCameraHotkey(): void {
    if (this.keyBound) return;
    this.keyBound = true;
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyC') this.toggleCameraMode();
    });
  }

  renderFrame(
    snapshot: MatchSnapshot | null,
    localSide: TeamSide,
    camYaw: number,
    camPitch: number,
    camDist: number,
    dt: number,
    time: number,
  ): void {
    this.bindCameraHotkey();
    this.skyHandle?.update(time);
    this.grassHandle?.update(time);
    this.meadowEnv?.update(time);

    if (snapshot) {
      this.lastSnapshot = snapshot;
      this.ensureBees(snapshot.players[0].name, snapshot.players[1].name);
      this.bees![0].update(snapshot.players[0], dt, time);
      this.bees![1].update(snapshot.players[1], dt, time);

      this.hiveBankFx.syncHoneyLevels(snapshot.hives[0].honeyStored, snapshot.hives[1].honeyStored);
      this.arenaHandle?.sync(
        snapshot.flowers,
        snapshot.hives,
        time,
        this.camera.quaternion,
        this.hiveBankFx.getFillPulses(),
      );
      this.raiderFactory.sync(snapshot.raiders, time, this.camera.quaternion);
      this.effects.sync(snapshot.stingers, dt, time);
      this.bonusFx.group.visible = true;
      this.bonusFx.sync(
        snapshot.boostRings,
        snapshot.nectarDrops,
        snapshot.players,
        localSide,
        time,
      );
      this.hiveBankFx.update(dt, time, snapshot.players);
      this.flowerGauge.group.visible = true;
      this.pollenHarvestFx.group.visible = true;
      this.pollenHarvestFx.sync(
        snapshot.flowers,
        snapshot.players,
        dt,
        time,
        (pos, colorHex) => this.effects.spawnBurst(pos, colorHex),
      );
      const localPlayer = snapshot.players[localSide === 'left' ? 0 : 1];
      this.flowerGauge.sync(
        snapshot.flowers,
        this.pollenHarvestFx.activeFlowerIds,
        this.camera.quaternion,
        localPlayer.pos,
        dt,
        time,
      );

      const af = this.getAspectFactor();
      if (snapshot.phase === 'countdown' || this.cameraMode === 'wide') {
        const orbit = snapshot.phase === 'countdown' ? Math.sin(time * 0.16) * 4 : 0;
        this._desiredCam.set(orbit, 9.8 + af * 4.2, 30 + af * 18);
        this.camera.position.lerp(this._desiredCam, 1 - Math.exp(-8 * dt));
        this._desiredTarget.set(0, 5.2, 0);
        this.camTarget.lerp(this._desiredTarget, 1 - Math.exp(-8 * dt));
        this.camera.lookAt(this.camTarget);
      } else if (this.cameraMode === 'wideFollow') {
        const distFromCenter = Math.hypot(localPlayer.pos.x, localPlayer.pos.z);
        const zoomIn = Math.min(
          4.8,
          distFromCenter * 0.2 + Math.max(0, -localPlayer.pos.z) * 0.18,
        );
        const camFollowX = 0.26 + af * 0.56;
        const targetFollowX = 0.35 + af * 0.53;
        const targetFollowZ = 0.32 + af * 0.22;
        this._desiredCam.set(
          localPlayer.pos.x * camFollowX,
          9.8 + af * 2.2 + (localPlayer.pos.y - 5.2) * 0.16,
          30 + af * 4 - zoomIn,
        );
        this.camera.position.lerp(this._desiredCam, 1 - Math.exp(-5.5 * dt));
        this._desiredTarget.set(
          localPlayer.pos.x * targetFollowX,
          5.2 + (localPlayer.pos.y - 5.2) * 0.24,
          localPlayer.pos.z * targetFollowZ,
        );
        this.camTarget.lerp(this._desiredTarget, 1 - Math.exp(-6.5 * dt));
        this.camera.lookAt(this.camTarget);
      } else {
        const me = snapshot.players[localSide === 'left' ? 0 : 1];

        for (const s of snapshot.stingers) {
          if (s.ownerSide === localSide && !this.seenStingerIds.has(s.id)) {
            this.seenStingerIds.add(s.id);
            this.aimTimer = 0.65;
            this.aimYaw = Math.atan2(-s.vel.x, -s.vel.z);
          }
        }
        if (this.seenStingerIds.size > 64) {
          this.seenStingerIds.clear();
          for (const s of snapshot.stingers) this.seenStingerIds.add(s.id);
        }

        if (this.aimTimer > 0) {
          this.aimTimer = Math.max(0, this.aimTimer - dt);
        }
        const aimBlend = this.aimTimer > 0 ? Math.min(1, this.aimTimer * 3.5) : 0;

        // Shortest-angle blend between current camYaw and aimYaw
        let yawDiff = this.aimYaw - camYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        const effectiveYaw = camYaw + yawDiff * aimBlend * 0.85;

        const aimFwdX = -Math.sin(this.aimYaw);
        const aimFwdZ = -Math.cos(this.aimYaw);
        this._desiredTarget.set(
          me.pos.x + aimFwdX * 2.0 * aimBlend,
          me.pos.y + 0.35,
          me.pos.z + aimFwdZ * 2.0 * aimBlend,
        );
        this.camTarget.lerp(this._desiredTarget, 1 - Math.exp(-9 * dt));

        const cp = Math.cos(camPitch);
        const sp = Math.sin(camPitch);
        const dirX = Math.sin(effectiveYaw) * cp;
        const dirY = sp;
        const dirZ = Math.cos(effectiveYaw) * cp;
        const safeDist = this.computeSafeCameraDist(
          this.camTarget.x,
          this.camTarget.y,
          this.camTarget.z,
          dirX,
          dirY,
          dirZ,
          camDist * (1 + af * 0.25) * (1 - 0.28 * aimBlend),
        );

        this._desiredCam.set(
          this.camTarget.x + dirX * safeDist,
          Math.max(1.8, this.camTarget.y + dirY * safeDist),
          this.camTarget.z + dirZ * safeDist,
        );
        this.pushCameraOutOfTrees(this._desiredCam);
        this.camera.position.lerp(this._desiredCam, 1 - Math.exp(-12 * dt));

        if (this.shakeStrength > 0.005) {
          const s = this.shakeStrength * this.shakeStrength * 0.45;
          this.camera.position.x += Math.sin(time * 75) * s;
          this.camera.position.y += Math.cos(time * 88) * s;
          this.shakeStrength = Math.max(0, this.shakeStrength - dt * 2.1);
        }

        this.camera.lookAt(this.camTarget);
      }
    } else {
      // Wide lobby showcase framing both players' trees (left & right)
      this.effects.sync([], dt, time);
      this.hiveBankFx.update(dt, time);
      this.flowerGauge.group.visible = false;
      this.pollenHarvestFx.group.visible = false;
      this.bonusFx.group.visible = false;
      this.pollenHarvestFx.reset();
      const af = this.getAspectFactor();
      const orbit = Math.sin(time * 0.16) * 5;
      this.camera.position.set(
        orbit,
        11.2 + af * 3.8 + Math.sin(time * 0.25) * 0.9,
        30 + af * 18,
      );
      this.camera.lookAt(0, 6.2, 0);
    }

    this.renderer.render(this.scene, this.camera);
  }

  /** Shortens camera arm when a tree trunk lies directly between the bee and camera. */
  private computeSafeCameraDist(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): number {
    let best = maxDist;
    const trunkR = 2.85;
    for (const side of ['left', 'right'] as const) {
      const tp = TREE_POSITIONS[side];
      // 2D ray-circle intersection in XZ plane
      const fx = ox - tp.x;
      const fz = oz - tp.z;
      const a = dx * dx + dz * dz;
      if (a < 1e-5) continue;
      const b = 2 * (fx * dx + fz * dz);
      const c = fx * fx + fz * fz - trunkR * trunkR;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      const hitY = oy + dy * t;
      if (t > 0.5 && t < best && hitY < 13.5) {
        best = Math.max(2.6, t - 0.6);
      }
    }
    return best;
  }

  /** Guarantees camera never sits inside either oak trunk or low canopy. */
  private pushCameraOutOfTrees(cam: THREE.Vector3): void {
    const padR = 3.1;
    for (const side of ['left', 'right'] as const) {
      const tp = TREE_POSITIONS[side];
      if (cam.y > 14.5) continue;
      const dx = cam.x - tp.x;
      const dz = cam.z - tp.z;
      const d = Math.hypot(dx, dz);
      if (d < padR) {
        const nx = d > 0.001 ? dx / d : side === 'left' ? 1 : -1;
        const nz = d > 0.001 ? dz / d : 0;
        cam.x = tp.x + nx * padR;
        cam.z = tp.z + nz * padR;
      }
    }
  }

  private ensureBees(leftName: string, rightName: string): void {
    if (this.bees && this.beeNames[0] === leftName && this.beeNames[1] === rightName) {
      return;
    }
    if (this.bees) {
      this.scene.remove(this.bees[0].group);
      this.scene.remove(this.bees[1].group);
      this.bees[0].dispose();
      this.bees[1].dispose();
    }
    const leftBee = this.beeFactory.create(leftName, 'left');
    const rightBee = this.beeFactory.create(rightName, 'right');
    this.scene.add(leftBee.group);
    this.scene.add(rightBee.group);
    this.bees = [leftBee, rightBee];
    this.beeNames = [leftName, rightName];
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.skyHandle?.dispose();
    this.grassHandle?.dispose();
    this.meadowEnv?.dispose();
    this.arenaHandle?.dispose();
    this.raiderFactory.dispose();
    this.effects.dispose();
    this.hiveBankFx.dispose();
    this.flowerGauge.dispose();
    this.pollenHarvestFx.dispose();
    this.bonusFx.dispose();
    if (this.bees) {
      this.bees[0].dispose();
      this.bees[1].dispose();
    }
    this.renderer.dispose();
  }
}
