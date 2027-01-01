import * as THREE from 'three';
import type { IDisposable } from '../../../shared/domain/interfaces.js';
import type { PlayerState } from '../../../shared/domain/types.js';

interface OrbitingBird {
  pivot: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  phase: number;
  bobOffset: number;
}

interface OrbitingStar {
  mesh: THREE.Mesh;
  phase: number;
}

export interface BeeDizzyFx extends IDisposable {
  readonly group: THREE.Group;
  update(state: PlayerState, dt: number, time: number): void;
}

const BIRD_COLORS = [0xffe066, 0x7dd3fc, 0xfda4af] as const;

/**
 * Classic cartoon dizzy effect: tiny flapping birds and glowing stars
 * orbiting in a tilted halo right above the bee's head while stunned/KO'd.
 */
export function createBeeDizzyFx(yOffset: number): BeeDizzyFx {
  const group = new THREE.Group();
  group.position.set(0, yOffset, 0);
  group.visible = false;

  const orbitRing = new THREE.Group();
  orbitRing.rotation.x = 0.22;
  group.add(orbitRing);

  const disposables: Array<{ dispose(): void }> = [];

  // Translucent swirling dizzy halo ring
  const haloGeo = new THREE.TorusGeometry(0.92, 0.028, 8, 36);
  haloGeo.rotateX(Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xfff3a1,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  orbitRing.add(halo);
  disposables.push(haloGeo, haloMat);

  // Shared bird geometry
  const bodyGeo = new THREE.SphereGeometry(0.16, 10, 8);
  bodyGeo.scale(1.15, 0.92, 0.95);
  const wingGeo = new THREE.BoxGeometry(0.14, 0.032, 0.22);
  wingGeo.translate(0, 0, 0.09);
  const beakGeo = new THREE.ConeGeometry(0.055, 0.14, 5);
  beakGeo.rotateZ(-Math.PI / 2);
  const eyeGeo = new THREE.SphereGeometry(0.028, 6, 6);

  const beakMat = new THREE.MeshStandardMaterial({
    color: 0xff8c1a,
    roughness: 0.35,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a120b });
  disposables.push(bodyGeo, wingGeo, beakGeo, eyeGeo, beakMat, eyeMat);

  const birds: OrbitingBird[] = [];
  const birdCount = BIRD_COLORS.length;
  for (let i = 0; i < birdCount; i++) {
    const birdPivot = new THREE.Group();
    const birdMat = new THREE.MeshStandardMaterial({
      color: BIRD_COLORS[i],
      emissive: BIRD_COLORS[i],
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    disposables.push(birdMat);

    const body = new THREE.Mesh(bodyGeo, birdMat);
    birdPivot.add(body);

    const beak = new THREE.Mesh(beakGeo, beakMat);
    beak.position.set(0.2, -0.01, 0);
    birdPivot.add(beak);

    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(0.12, 0.05, 0.075);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.12, 0.05, -0.075);
    birdPivot.add(eyeL, eyeR);

    const leftWing = new THREE.Mesh(wingGeo, birdMat);
    leftWing.position.set(-0.02, 0.03, 0.12);
    const rightWing = new THREE.Mesh(wingGeo, birdMat);
    rightWing.position.set(-0.02, 0.03, -0.12);
    rightWing.scale.z = -1;
    birdPivot.add(leftWing, rightWing);

    orbitRing.add(birdPivot);
    birds.push({
      pivot: birdPivot,
      leftWing,
      rightWing,
      phase: (i / birdCount) * Math.PI * 2,
      bobOffset: i * 2.1,
    });
  }

  // Interleaved sparkling dizzy stars
  const starGeo = new THREE.OctahedronGeometry(0.11, 0);
  const starMat = new THREE.MeshBasicMaterial({
    color: 0xffea70,
    transparent: true,
    opacity: 0.95,
  });
  disposables.push(starGeo, starMat);

  const stars: OrbitingStar[] = [];
  for (let i = 0; i < 3; i++) {
    const star = new THREE.Mesh(starGeo, starMat);
    orbitRing.add(star);
    stars.push({
      mesh: star,
      phase: ((i + 0.5) / 3) * Math.PI * 2,
    });
  }

  let blend = 0;

  return {
    group,
    update(state: PlayerState, dt: number, time: number): void {
      const isDizzy = state.respawnTimer > 0 || state.stunTimer > 0.05;
      const targetBlend = isDizzy ? 1 : 0;
      const rate = isDizzy ? 12 : 8;
      blend += (targetBlend - blend) * Math.min(1, dt * rate);

      if (blend < 0.01) {
        group.visible = false;
        return;
      }

      group.visible = true;
      const scale = state.respawnTimer > 0 ? blend : blend * 0.85;
      group.scale.setScalar(scale);

      const radius = 0.92;
      const spin = time * 4.4;
      orbitRing.rotation.z = Math.sin(time * 3.1) * 0.14;
      haloMat.opacity = (0.34 + 0.16 * Math.sin(time * 6.5)) * blend;

      for (const b of birds) {
        const angle = spin + b.phase;
        b.pivot.position.set(
          Math.cos(angle) * radius,
          Math.sin(time * 7.5 + b.bobOffset) * 0.11,
          Math.sin(angle) * radius,
        );
        // Face tangent direction along the orbit path
        b.pivot.rotation.y = -angle - Math.PI / 2;
        b.pivot.rotation.x = Math.sin(time * 5 + b.bobOffset) * 0.16;

        const flap = Math.sin(time * 24 + b.bobOffset) * 0.85;
        b.leftWing.rotation.x = flap;
        b.rightWing.rotation.x = -flap;
      }

      for (const s of stars) {
        const angle = spin + s.phase;
        s.mesh.position.set(
          Math.cos(angle) * (radius * 0.86),
          0.16 + Math.cos(time * 8 + s.phase) * 0.09,
          Math.sin(angle) * (radius * 0.86),
        );
        s.mesh.rotation.y = time * 6.5 + s.phase;
        s.mesh.rotation.z = time * 4.2;
        const pulse = 0.82 + 0.3 * Math.sin(time * 11 + s.phase);
        s.mesh.scale.setScalar(pulse);
      }
    },
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
