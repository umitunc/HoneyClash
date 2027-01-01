import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { PlayerState, TeamSide } from '../../shared/domain/types.js';
import type { LoadedAnimatedModel } from '../infrastructure/AssetRegistry.js';
import { createGlbBeeRig } from './bee/GlbBeeRig.js';
import { createBeeDizzyFx } from './bee/BeeDizzyFx.js';
import { createBeeOverheadHud } from './bee/BeeOverheadHud.js';
import { createHairInstancedMesh, createWingMesh } from './bee/beeFurAndWings.js';
import {
  ABD_LEN,
  buildLimbGeo,
  buildPollenBasketGeo,
  bulgeProfile,
  colorizeGeo,
  fbm,
  segOf,
} from './bee/beeGeometry.js';
import {
  BEE_DARK,
  BEE_GOLD,
  BEE_PALE,
  getSharedBeeAssets,
  pickColor,
  smoothStep,
} from './bee/beeSharedAssets.js';

export interface BeeRig extends IDisposable {
  readonly group: THREE.Group;
  update(state: PlayerState, dt: number, time: number): void;
}

export class BeeMeshFactory {
  private leftBeeModel: LoadedAnimatedModel | null = null;
  private rightBeeModel: LoadedAnimatedModel | null = null;

  setLeftBeeModel(model: LoadedAnimatedModel | null): void {
    this.leftBeeModel = model;
  }

  setRightBeeModel(model: LoadedAnimatedModel | null): void {
    this.rightBeeModel = model;
  }

  create(name: string, side: TeamSide): BeeRig {
    if (side === 'left' && this.leftBeeModel) {
      return createGlbBeeRig(name, side, this.leftBeeModel);
    }
    if (side === 'right' && this.rightBeeModel) {
      return createGlbBeeRig(name, side, this.rightBeeModel);
    }

    const S = getSharedBeeAssets();
    const disposables: Array<{ dispose(): void }> = [];

    const group = new THREE.Group();
    const body = new THREE.Group();
    const modelRoot = new THREE.Group();
    modelRoot.rotation.y = -Math.PI / 2;
    modelRoot.scale.setScalar(0.76);
    body.add(modelRoot);
    group.add(body);

    const thoraxG = new THREE.Group();
    const headG = new THREE.Group();
    const abdG = new THREE.Group();
    headG.position.set(-0.8, -0.07, 0);
    abdG.position.set(0.56, -0.1, 0);
    modelRoot.add(thoraxG, headG, abdG);

    const thoraxMesh = new THREE.Mesh(S.thoraxGeo, S.chitinMat);
    thoraxMesh.castShadow = true;
    thoraxG.add(thoraxMesh);

    const thFur = createHairInstancedMesh(S.thoraxGeo, 2600, 17, (p, _n, r) => {
      const bald = smoothStep(0.36, 0.14, Math.hypot(p.x - 0.04, p.z)) * smoothStep(0.35, 0.5, p.y);
      if (r() < bald * 0.78) return null;
      const under = smoothStep(0, -0.45, p.y);
      const l = (0.19 * (1 - bald) + 0.07 * bald) * (0.85 + 0.35 * fbm(p.x * 6, p.y * 6, p.z * 6 + 3));
      return {
        l,
        w: 0.011,
        c: r() < 0.08 ? pickColor(BEE_DARK, r) : under * 0.7 > r() ? pickColor(BEE_PALE, r) : pickColor(BEE_GOLD, r),
        comb: new THREE.Vector3(0.42, -0.05, 0),
        curl: 0.72,
        j: 0.36,
      };
    });
    thoraxG.add(thFur);
    disposables.push(thFur.geometry);

    const waist = new THREE.Mesh(S.waistGeo, S.chitinMat);
    waist.position.set(0.56, -0.1, 0);
    modelRoot.add(waist);

    const abdMesh = new THREE.Mesh(S.abdGeo, S.chitinMat);
    abdMesh.castShadow = true;
    abdG.add(abdMesh);

    const abdFur = createHairInstancedMesh(S.abdGeo, 2100, 91, (p, n, r) => {
      const u = Math.min(1, Math.max(0, p.x / ABD_LEN));
      const [s, f] = segOf(u);
      const vent = n.y < -0.35;
      if (s === 0 || u < 0.1) return r() < 0.65 ? { l: 0.15, w: 0.010, c: pickColor(BEE_GOLD, r), comb: new THREE.Vector3(0.7, 0, 0), j: 0.4 } : null;
      const base = smoothStep(0.34, 0.06, f);
      if (r() < base * 0.6) return { l: s > 1 ? 0.07 : 0.1, w: 0.009, c: pickColor(r() < 0.35 ? BEE_GOLD : BEE_PALE, r), comb: new THREE.Vector3(1.4, -0.2, 0), j: 0.25, curl: 0.4 };
      if (vent && r() < 0.2) return { l: 0.1, w: 0.010, c: pickColor(BEE_PALE, r), comb: new THREE.Vector3(0.9, 0, 0), j: 0.3 };
      return null;
    });
    abdG.add(abdFur);
    disposables.push(abdFur.geometry);

    const igneG = new THREE.Group();
    igneG.position.set(1.52, -0.36, 0);
    const igneMesh = new THREE.Mesh(S.stingerGeo, S.stingerMat);
    igneMesh.scale.setScalar(0.001);
    igneG.add(igneMesh);
    abdG.add(igneG);

    headG.add(new THREE.Mesh(S.headGeo, S.chitinMat));
    headG.add(new THREE.Mesh(S.eyeGeoL, S.eyeMat), new THREE.Mesh(S.eyeGeoR, S.eyeMat));
    for (const a of [[-0.1, 0.415, 0], [-0.055, 0.425, 0.065], [-0.055, 0.425, -0.065]] as const) {
      const o = new THREE.Mesh(S.ocelliGeo, S.chitinMat);
      o.position.set(a[0], a[1], a[2]);
      headG.add(o);
    }
    const headFur = createHairInstancedMesh(S.headGeo, 750, 43, (p, _n, r) => {
      if (Math.hypot((p.y - 0.055) / 0.33, (Math.abs(p.z) - 0.33) / 0.13) < 1 && Math.abs(p.z) > 0.22) return null;
      return { l: p.y > 0.2 ? 0.12 : 0.075, w: 0.009, c: pickColor(p.x < -0.12 && p.y < -0.02 ? BEE_PALE : BEE_GOLD, r), comb: new THREE.Vector3(-0.1, 0.25, 0), j: 0.35 };
    });
    headG.add(headFur);
    disposables.push(headFur.geometry);

    const ants: Array<{ A: THREE.Group; F: THREE.Group }> = [];
    for (const s of [1, -1]) {
      const A = new THREE.Group();
      A.position.set(-0.255, 0.06, s * 0.075);
      headG.add(A);
      const scapeGeo = colorizeGeo(
        buildLimbGeo([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.09, 0.13, s * 0.05), new THREE.Vector3(-0.17, 0.3, s * 0.1)], bulgeProfile(0.022, 0.026, 0.024), 10, 6),
        (_v, c) => c.setHex(0x1c0f08),
      );
      A.add(new THREE.Mesh(scapeGeo, S.chitinMat));
      const F = new THREE.Group();
      F.position.set(-0.17, 0.3, s * 0.1);
      A.add(F);
      const flagGeo = colorizeGeo(
        buildLimbGeo([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.17, 0.035, s * 0.05), new THREE.Vector3(-0.36, -0.03, s * 0.1), new THREE.Vector3(-0.52, -0.17, s * 0.13)], () => 0.024, 14, 6),
        (_v, c) => c.setHex(0x26150b),
      );
      F.add(new THREE.Mesh(flagGeo, S.chitinMat));
      disposables.push(scapeGeo, flagGeo);
      ants.push({ A, F });
    }

    const legs: THREE.Group[] = [];
    const baskets: THREE.Group[] = [];
    const addLeg = (s: number, x: number, P: Array<[number, number, number]>, rs: number, hind: boolean) => {
      const G = new THREE.Group();
      G.position.set(x, -0.36, s * 0.24);
      thoraxG.add(G);
      const pts = P.map((a) => new THREE.Vector3(a[0], a[1], a[2] * s));
      const legGeo = colorizeGeo(
        buildLimbGeo(pts, (t) => (hind ? 0.055 : 0.036) * rs * (1 - t * 0.58) + 0.008, 18, 7, hind ? 0.65 : 0.85),
        (_v, c) => c.setHex(0x261209),
      );
      G.add(new THREE.Mesh(legGeo, S.chitinMat));
      disposables.push(legGeo);

      if (hind) {
        const cPos = pts[2].clone().lerp(pts[3], 0.6);
        const ax = pts[3].clone().sub(pts[2]).normalize();
        const bGeo = buildPollenBasketGeo(s, ax);
        const sepet = new THREE.Group();
        sepet.position.set(cPos.x, cPos.y, cPos.z + s * 0.055);
        sepet.scale.setScalar(0.55);
        sepet.add(new THREE.Mesh(bGeo, S.pollenMat));
        G.add(sepet);
        baskets.push(sepet);
        disposables.push(bGeo);
      }
      legs.push(G);
    };
    for (const s of [1, -1]) {
      addLeg(s, -0.3, [[0, 0, 0], [-0.1, -0.2, 0.1], [-0.3, -0.36, 0.18], [-0.16, -0.62, 0.16], [0.05, -0.88, 0.12]], 0.85, false);
      addLeg(s, -0.02, [[0, 0, 0], [0.02, -0.22, 0.14], [-0.08, -0.5, 0.3], [0.16, -0.8, 0.3], [0.46, -1.08, 0.25]], 0.9, false);
      addLeg(s, 0.24, [[0, 0, 0], [0.12, -0.2, 0.14], [0.36, -0.36, 0.32], [0.72, -0.72, 0.38], [1.18, -1.16, 0.34]], 1.08, true);
    }

    const wings: Array<{ uniforms: { uPh: { value: number } }; hind: boolean }> = [];
    for (const s of [-1, 1]) {
      for (const hind of [true, false]) {
        const w = createWingMesh(s, hind);
        w.mesh.position.set(hind ? 0.13 : -0.1, hind ? 0.24 : 0.33, s * 0.38);
        modelRoot.add(w.mesh);
        wings.push({ uniforms: w.uniforms, hind });
        disposables.push(w.mesh.material as THREE.Material);
      }
    }

    const dizzyFx = createBeeDizzyFx(1.02);
    group.add(dizzyFx.group);
    disposables.push(dizzyFx);

    const overheadHud = createBeeOverheadHud(name, side, 1.48);
    group.add(overheadHud.sprite);
    disposables.push(overheadHud);

    let wingPhase = Math.random() * Math.PI * 2;
    let basketScale = 0.55;
    let konmaOran = 0;

    return {
      group,
      update(state: PlayerState, dt: number, time: number): void {
        const isDizzy = state.respawnTimer > 0;
        const speed = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
        konmaOran += ((state.isLanded ? 1 : 0) - konmaOran) * Math.min(1, dt * 8);

        const stNorm = Math.min(1, Math.max(0, state.stingAnimTimer / 0.65));
        const whipPeak = Math.sin(stNorm * Math.PI);
        const recoilKick = stNorm > 0.55 ? (stNorm - 0.55) / 0.45 : 0;

        const dizzyBob = isDizzy ? 0.1 * Math.sin(time * 3.8) : 0;
        const hoverBob = isDizzy ? dizzyBob : (1 - konmaOran) * 0.055 * Math.sin(time * 4.5) + whipPeak * 0.16;
        group.position.set(state.pos.x, state.pos.y + hoverBob, state.pos.z);
        group.rotation.y = state.yaw;
        group.visible = true;
        modelRoot.scale.setScalar(0.76);
        const dizzyYaw = isDizzy ? Math.sin(time * 4.2) * 0.24 : 0;
        body.rotation.set(state.pitch - whipPeak * 0.34 + recoilKick * 0.22, dizzyYaw, state.roll);

        abdG.rotation.z = -0.05 + Math.min(1, speed / 10) * 0.1 - whipPeak * 0.78 - recoilKick * 0.28 + Math.sin(time * 5) * 0.025;
        igneG.position.set(1.52 + whipPeak * 0.46, -0.36 - whipPeak * 0.12, 0);
        igneMesh.scale.setScalar(whipPeak > 0.04 ? 0.5 + whipPeak * 1.1 : 0.001);

        headG.rotation.z = 0.22 - Math.min(1, speed / 10) * 0.08 + konmaOran * 0.2 + whipPeak * 0.26 + (isDizzy ? Math.sin(time * 6.5) * 0.18 : 0);
        for (let i = 0; i < ants.length; i++) {
          ants[i].A.rotation.x = 0.06 * Math.sin(time * 5 + i) + whipPeak * 0.18;
          ants[i].F.rotation.z = 0.08 * Math.sin(time * 7 + i * 2);
        }
        for (let i = 0; i < legs.length; i++) {
          legs[i].rotation.z = 0.04 * Math.sin(time * 4 + i) * (1 - konmaOran) + Math.min(1, speed / 10) * 0.2 + whipPeak * 0.35;
        }

        const targetBasket = 0.55 + (state.carriedPollen / state.maxCarry) * 0.95;
        basketScale += (targetBasket - basketScale) * Math.min(1, dt * 5);
        for (const b of baskets) b.scale.setScalar(basketScale);

        if (state.isLanded) {
          const rest = Math.round((wingPhase + 0.78) / (Math.PI * 2)) * (Math.PI * 2) - 0.78;
          wingPhase += (rest - wingPhase) * Math.min(1, dt * 6);
        } else if (isDizzy) {
          wingPhase += dt * 11;
        } else {
          wingPhase += dt * (34 + Math.min(18, speed * 1.4) + whipPeak * 28);
        }
        for (const w of wings) w.uniforms.uPh.value = wingPhase - (w.hind ? 0.18 : 0);
        dizzyFx.update(state, dt, time);
        overheadHud.update(state, dt, time);
      },
      dispose(): void {
        for (const d of disposables) d.dispose();
      },
    };
  }
}
