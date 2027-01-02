import * as THREE from 'three';
import type { IDisposable } from '../../../shared/domain/interfaces.js';
import type { PlayerState } from '../../../shared/domain/types.js';

export interface BeeFaceExpressions extends IDisposable {
  update(state: PlayerState, dt: number, time: number): void;
}

/**
 * Adds lively cartoon facial expressions anchored to the GLB Head bone:
 * - Periodic natural eye blinking (~every 2.6–4.0s)
 * - Cute pursed "O" sipping mouth + golden honey straw when landed & harvesting pollen
 * - Narrowed determined eyes when stinging
 */
export function createBeeFaceExpressions(clonedRoot: THREE.Group): BeeFaceExpressions {
  const headBone = clonedRoot.getObjectByName('Head') ?? clonedRoot;
  const faceRoot = new THREE.Group();
  // Head bone is at ~(0, 1.05, 0) in Blender Z-up -> glTF Y-up; offset forward (-Z in Blender -> +Z in glTF)
  const isRootFallback = headBone === clonedRoot;
  faceRoot.position.set(0, isRootFallback ? 1.48 : 0.42, 0.46);
  headBone.add(faceRoot);

  const disposables: Array<{ dispose(): void }> = [];

  // 1. Eyelid blink caps (positioned over left/right cartoon eyes)
  const lidGeo = new THREE.SphereGeometry(0.115, 14, 10);
  lidGeo.scale(1.1, 0.95, 0.45);
  const lidMat = new THREE.MeshStandardMaterial({
    color: 0xe69c18,
    roughness: 0.72,
    metalness: 0.0,
  });
  const lidL = new THREE.Mesh(lidGeo, lidMat);
  const lidR = new THREE.Mesh(lidGeo, lidMat);
  lidL.position.set(-0.19, 0.06, 0.04);
  lidR.position.set(0.19, 0.06, 0.04);
  lidL.scale.y = 0.001;
  lidR.scale.y = 0.001;
  lidL.visible = false;
  lidR.visible = false;
  faceRoot.add(lidL, lidR);
  disposables.push(lidGeo, lidMat);

  // 2. Cute pursed "O" sipping mouth + translucent honey straw (visible while landed/sipping)
  const sipGroup = new THREE.Group();
  sipGroup.position.set(0, -0.17, 0.06);
  sipGroup.visible = false;

  const lipGeo = new THREE.TorusGeometry(0.052, 0.02, 10, 18);
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0xd97420,
    roughness: 0.55,
    metalness: 0.0,
  });
  const lipMesh = new THREE.Mesh(lipGeo, lipMat);

  const mouthInGeo = new THREE.SphereGeometry(0.042, 12, 10);
  mouthInGeo.scale(1, 1, 0.4);
  const mouthInMat = new THREE.MeshBasicMaterial({ color: 0x3b1208 });
  const mouthIn = new THREE.Mesh(mouthInGeo, mouthInMat);
  mouthIn.position.z = -0.01;

  const strawGeo = new THREE.CylinderGeometry(0.013, 0.016, 0.34, 10);
  strawGeo.rotateX(Math.PI * 0.58);
  const strawMat = new THREE.MeshStandardMaterial({
    color: 0xffd23f,
    emissive: 0xffa800,
    emissiveIntensity: 0.25,
    roughness: 0.38,
    transparent: true,
    opacity: 0.9,
  });
  const straw = new THREE.Mesh(strawGeo, strawMat);
  straw.position.set(0, -0.04, 0.16);

  sipGroup.add(lipMesh, mouthIn, straw);
  faceRoot.add(sipGroup);
  disposables.push(lipGeo, lipMat, mouthInGeo, mouthInMat, strawGeo, strawMat);

  let blinkTimer = 1.6 + Math.random() * 1.8;
  let blinkProgress = -1;

  return {
    update(state: PlayerState, dt: number, time: number): void {
      // Natural periodic blinking
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkProgress < 0) {
        blinkProgress = 0;
        blinkTimer = 2.4 + Math.random() * 1.8;
      }

      let blinkAmount = 0;
      if (blinkProgress >= 0) {
        blinkProgress += dt / 0.16;
        if (blinkProgress >= 1) {
          blinkProgress = -1;
        } else {
          blinkAmount = Math.sin(blinkProgress * Math.PI);
        }
      }

      // Narrow eyes slightly while stinging or dizzy
      const stingSquint = state.stingAnimTimer > 0.05 ? 0.32 : 0;
      const lidScaleY = Math.max(blinkAmount, stingSquint);
      const showLids = lidScaleY > 0.02;
      lidL.visible = showLids;
      lidR.visible = showLids;
      if (showLids) {
        lidL.scale.y = lidScaleY;
        lidR.scale.y = lidScaleY;
      }

      // Cute straw-sipping mouth when landed on a flower
      const isSipping = state.isLanded && state.respawnTimer <= 0 && state.stingAnimTimer <= 0.05;
      sipGroup.visible = isSipping;
      if (isSipping) {
        const sipPulse = Math.sin(time * 14.0);
        const s = 1.0 + sipPulse * 0.24;
        lipMesh.scale.set(s, s, 1.0);
        mouthIn.scale.set(s * 0.9, s * 0.9, 0.4);
        straw.position.z = 0.15 + sipPulse * 0.022;
      }
    },
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
