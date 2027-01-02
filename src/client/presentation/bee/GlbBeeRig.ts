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
  const abdomenBone = cloned.getObjectByName('Abdomen');
  const sipStraw = cloned.getObjectByName('SipStraw');
  if (sipStraw) sipStraw.visible = false;

  const morphMeshes: THREE.Mesh[] = [];
  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
      morphMeshes.push(obj);
    }
  });
  const setMorph = (key: string, val: number): void => {
    for (const m of morphMeshes) {
      const idx = m.morphTargetDictionary?.[key];
      if (idx !== undefined && m.morphTargetInfluences) {
        m.morphTargetInfluences[idx] = val;
      }
    }
  };

  let landedBlend = 0;
  let blinkTimer = 1.8 + Math.random() * 1.8;
  let blinkProg = -1;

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
      const sipBob = state.isLanded ? Math.sin(time * 11.5) * 0.032 : 0;
      const homeWiggle = state.isReturningHome ? Math.sin(time * 9.0) * 0.08 : 0;
      const hoverBob = isDizzy
        ? dizzyBob
        : (1 - landedBlend) * 0.055 * Math.sin(time * 4.5) + whipPeak * 0.16 + sipBob;

      group.position.set(state.pos.x, state.pos.y + hoverBob, state.pos.z);
      group.rotation.y = state.yaw + homeWiggle;
      group.visible = true;

      const sipSquash = state.isLanded && !isDizzy ? 1.0 + Math.sin(time * 11.5) * 0.04 : 1.0;
      modelRoot.scale.set(
        BASE_SCALE * sipSquash,
        BASE_SCALE * (2.0 - sipSquash),
        BASE_SCALE * sipSquash,
      );

      const dizzyYaw = isDizzy ? Math.sin(time * 4.2) * 0.24 : 0;
      const landingTilt = state.isLanding ? -0.14 : 0;
      const sipTilt = state.isLanded ? 0.14 + Math.sin(time * 11.5) * 0.05 : 0;
      const homeTilt = state.isReturningHome ? 0.11 : 0;
      // Real bee sting thrust: pitch thorax forward slightly so the aimed abdomen & stinger drive straight toward target
      const stingBodyArch = -whipPeak * 0.28 + recoilKick * 0.16;
      body.rotation.set(
        state.pitch + stingBodyArch + landingTilt + sipTilt + homeTilt,
        dizzyYaw,
        state.roll + (state.isReturningHome ? Math.sin(time * 9.0) * 0.07 : 0),
      );

      // Drive wingbeat & kinetic animation speed dynamically from flight speed
      const animSpeed = isDizzy
        ? 0.24
        : state.isLanded
          ? 0.32
          : (state.isReturningHome ? 1.45 : 1.15) + Math.min(1.35, speed * 0.09) + whipPeak * 1.1;
      mixer.timeScale = animSpeed;
      mixer.update(dt);

      if (abdomenBone) {
        // Drive & squeeze abdomen straight toward the target like a real bee firing its stinger
        abdomenBone.rotation.x += -whipPeak * 0.36 + recoilKick * 0.18;
        const squeeze = 1.0 - whipPeak * 0.15;
        const stretch = 1.0 + whipPeak * 0.24;
        abdomenBone.scale.set(squeeze, stretch, squeeze);
      }

      // Natural periodic blinking via real 3D Blink Shape Key (morphTarget)
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkProg < 0) {
        blinkProg = 0;
        blinkTimer = 2.4 + Math.random() * 1.8;
      }
      let blinkVal = 0;
      if (blinkProg >= 0) {
        blinkProg += dt / 0.16;
        if (blinkProg >= 1) blinkProg = -1;
        else blinkVal = Math.sin(blinkProg * Math.PI);
      }

      const isSipping = state.isLanded && !isDizzy && state.stingAnimTimer <= 0.05;
      const stingSquint = state.stingAnimTimer > 0.05 ? whipPeak * 0.42 : 0;
      setMorph('Blink', Math.min(1, Math.max(blinkVal, stingSquint)));

      if (isSipping) {
        const sipPulse = Math.sin(time * 13.0);
        setMorph('Mouth_Sip', 0.65 + sipPulse * 0.32);
        setMorph('Mouth_Open', 0);
        if (sipStraw) {
          sipStraw.visible = true;
          sipStraw.scale.set(1, 1, 1.0 + sipPulse * 0.14);
        }
      } else {
        setMorph('Mouth_Sip', 0);
        if (sipStraw) sipStraw.visible = false;
        const talkOpen =
          state.stingAnimTimer > 0.05
            ? whipPeak * 0.88
            : state.isReturningHome
              ? 0.24 * (0.5 + 0.5 * Math.sin(time * 8.0))
              : 0;
        setMorph('Mouth_Open', talkOpen);
      }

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
