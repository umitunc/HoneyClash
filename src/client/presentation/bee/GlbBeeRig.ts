import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { PlayerState, TeamSide } from '../../../shared/domain/types.js';
import type { LoadedAnimatedModel } from '../../infrastructure/AssetRegistry.js';
import type { BeeRig } from '../BeeMeshFactory.js';
import { createBeeDizzyFx } from './BeeDizzyFx.js';
import { createBeeOverheadHud } from './BeeOverheadHud.js';
import { createWandPollenSweller } from './WandPollenSweller.js';

const BASE_SCALE = 0.88;

const GLOSSY_HERO_MATS = new Set([
  'Mat_HoneyCap',
  'Mat_GoggleGlass',
  'Mat_EyeWhite',
  'Mat_EyeIris',
  'Mat_EyePupil',
  'Mat_GoldTrim',
  'Mat_HexBright',
  'Mat_HexDeep',
  'Mat_BoxingGlove',
]);

function applySubwayRimPop(mat: THREE.MeshStandardMaterial): void {
  mat.customProgramCacheKey = () => 'honeyclash-subway-rim-v1';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      `
      {
        vec3 rimViewDir = normalize(vViewPosition);
        float rimNdotV = clamp(abs(dot(normalize(normal), rimViewDir)), 0.0, 1.0);
        float rimAmt = pow(1.0 - rimNdotV, 2.8) * 0.09;
        gl_FragColor.rgb += vec3(1.0, 0.91, 0.68) * rimAmt;
      }
      #include <tonemapping_fragment>
      `,
    );
  };
}

/**
 * Wraps a rigged & animated GLB character (e.g. warrior_bee.glb) as a HoneyClash BeeRig.
 * Drives its AnimationMixer (wingbeats, antenna wiggle, limb kinetics) from flight state.
 */
export function createGlbBeeRig(
  name: string,
  side: TeamSide,
  template: LoadedAnimatedModel,
): BeeRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const modelRoot = new THREE.Group();
  modelRoot.scale.setScalar(BASE_SCALE);
  body.add(modelRoot);
  group.add(body);

  const cloned = SkeletonUtils.clone(template.scene) as THREE.Group;
  // Blender -Y forward exports as +Z in glTF Y-Up; rotate 180deg to match HoneyClash -Z forward
  cloned.rotation.y = Math.PI;
  cloned.position.y = -0.95;

  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.flatShading = false;
          if (m.name === 'Mat_Wing') {
            m.envMapIntensity = 0.45;
            m.side = THREE.DoubleSide;
            m.transparent = true;
            m.depthWrite = false;
          } else if (GLOSSY_HERO_MATS.has(m.name)) {
            m.envMapIntensity = 0.45;
          } else {
            m.envMapIntensity = 0.32;
            applySubwayRimPop(m);
          }
          m.needsUpdate = true;
        }
      }
    }
  });
  modelRoot.add(cloned);

  const mixer = new THREE.AnimationMixer(cloned);
  const actions: THREE.AnimationAction[] = [];
  for (const clip of template.animations) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    actions.push(action);
  }

  const dizzyFx = createBeeDizzyFx(1.26);
  group.add(dizzyFx.group);

  const overheadHud = createBeeOverheadHud(name, side, 1.72);
  group.add(overheadHud.sprite);

  const wandSweller = createWandPollenSweller(cloned, side);

  let landedBlend = 0;

  return {
    group,
    update(state: PlayerState, dt: number, time: number): void {
      const isDizzy = state.respawnTimer > 0;
      const speed = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
      landedBlend += ((state.isLanded ? 1 : 0) - landedBlend) * Math.min(1, dt * 8);

      const stNorm = Math.min(1, Math.max(0, state.stingAnimTimer / 0.65));
      const whipPeak = Math.sin(stNorm * Math.PI);
      const recoilKick = stNorm > 0.55 ? (stNorm - 0.55) / 0.45 : 0;

      const dizzyBob = isDizzy ? 0.1 * Math.sin(time * 3.8) : 0;
      const hoverBob = isDizzy
        ? dizzyBob
        : (1 - landedBlend) * 0.055 * Math.sin(time * 4.5) + whipPeak * 0.16;

      group.position.set(state.pos.x, state.pos.y + hoverBob, state.pos.z);
      group.rotation.y = state.yaw;
      group.visible = true;
      modelRoot.scale.setScalar(BASE_SCALE);

      const dizzyYaw = isDizzy ? Math.sin(time * 4.2) * 0.24 : 0;
      body.rotation.set(
        state.pitch - whipPeak * 0.34 + recoilKick * 0.22,
        dizzyYaw,
        state.roll,
      );

      // Drive wingbeat & kinetic animation speed dynamically from flight speed
      const animSpeed = isDizzy
        ? 0.24
        : state.isLanded
          ? 0.25
          : 1.15 + Math.min(1.35, speed * 0.09) + whipPeak * 1.1;
      mixer.timeScale = animSpeed;
      mixer.update(dt);

      const pollenRatio = state.carriedPollen / Math.max(1, state.maxCarry);
      wandSweller.update(pollenRatio, dt, time);
      dizzyFx.update(state, dt, time);
      overheadHud.update(state, dt, time);
    },
    dispose(): void {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      wandSweller.dispose();
      dizzyFx.dispose();
      overheadHud.dispose();
    },
  };
}
