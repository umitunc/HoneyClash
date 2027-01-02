import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type {
  BoostRingState,
  NectarDropState,
  PlayerState,
  TeamSide,
} from '../../shared/domain/types.js';
import { cloneNamedAsset, collectStandardMaterials } from './fxKitHelpers.js';

interface RingVisual {
  group: THREE.Group;
  streamers: THREE.Object3D | null;
  mats: THREE.MeshStandardMaterial[];
  baseEmissive: number[];
}

interface PlayerAura {
  shield: THREE.Group;
  shieldUniforms: { uTime: { value: number } };
  magnet: THREE.Group;
  speedWings: THREE.Group;
}

function createEnergyShieldBubble(
  disposables: Array<{ dispose(): void }>,
): { group: THREE.Group; uniforms: { uTime: { value: number } } } {
  const group = new THREE.Group();
  const uniforms = { uTime: { value: 0 } };

  const sphereGeo = new THREE.SphereGeometry(1.52, 36, 24);
  const sphereMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;

      float hexEdge(vec2 p) {
        p *= 4.2;
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        float d = max(abs(gv.x), dot(abs(gv), normalize(r)));
        return smoothstep(0.43, 0.495, d);
      }

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.4);

        // Subtle spherical hex-grid shimmer strongest near the rim
        vec2 uv = vec2(atan(vLocalPos.z, vLocalPos.x) * 0.9, vLocalPos.y * 0.95);
        float hex = hexEdge(uv + vec2(uTime * 0.08, -uTime * 0.05));
        float scan = 0.5 + 0.5 * sin(vLocalPos.y * 4.0 - uTime * 3.8);

        vec3 roseCol = vec3(1.0, 0.46, 0.78);
        vec3 goldCol = vec3(1.0, 0.86, 0.36);
        vec3 col = mix(roseCol, goldCol, fresnel * 0.55 + scan * 0.2);

        float alpha = fresnel * 0.62 + hex * (0.08 + fresnel * 0.34) + 0.03;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));
      }
    `,
  });
  const bubble = new THREE.Mesh(sphereGeo, sphereMat);
  bubble.renderOrder = 6;
  group.add(bubble);
  disposables.push(sphereGeo, sphereMat);

  return { group, uniforms };
}

const MAX_ORBS = 16;

/**
 * Renders sculpted Blender MCP Floral Honeycomb Boost Gates (`boost_ring.glb`),
 * plump honey-gem Nectar Drops (`FX_NectarGem`), and organic buff auras
 * (`FX_ShieldAegis`, `FX_MagnetCharm`, `FX_SpeedWings`) — zero cliché donuts/spheres!
 */
export class BoostRingsAndDropsFx implements IDisposable {
  readonly group = new THREE.Group();
  private boostRingProto: THREE.Group | null = null;
  private readonly ringVisuals = new Map<string, RingVisual>();
  private readonly orbs: Array<{ obj: THREE.Group; mats: THREE.MeshStandardMaterial[] }> = [];
  private readonly auras: [PlayerAura, PlayerAura];
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly fallbackOrbGeo = new THREE.SphereGeometry(0.36, 16, 12);

  constructor() {
    this.disposables.push(this.fallbackOrbGeo);
    this.auras = [this.buildAuraSet(null), this.buildAuraSet(null)];
    this.buildOrbPool(null);
  }

  setAssets(boostRingProto: THREE.Group | null, fxPack: THREE.Group | null): void {
    this.boostRingProto = boostRingProto;

    // Rebuild orb pool & player auras with sculpted Blender MCP meshes
    for (const o of this.orbs) this.group.remove(o.obj);
    this.orbs.length = 0;
    this.buildOrbPool(fxPack);

    for (const a of this.auras) {
      this.group.remove(a.shield, a.magnet, a.speedWings);
    }
    this.auras[0] = this.buildAuraSet(fxPack);
    this.auras[1] = this.buildAuraSet(fxPack);

    // Clear ring visuals so they recreate with sculpted boost_ring.glb
    for (const rv of this.ringVisuals.values()) this.group.remove(rv.group);
    this.ringVisuals.clear();
  }

  private buildOrbPool(fxPack: THREE.Group | null): void {
    for (let i = 0; i < MAX_ORBS; i++) {
      const sculpted = cloneNamedAsset(fxPack, 'FX_NectarGem', {
        cloneMaterials: true,
        castShadow: false,
        receiveShadow: false,
        disposables: this.disposables,
      });
      let obj: THREE.Group;
      let mats: THREE.MeshStandardMaterial[] = [];
      if (sculpted) {
        obj = sculpted;
        mats = collectStandardMaterials(sculpted);
      } else {
        obj = new THREE.Group();
        const m = new THREE.MeshStandardMaterial({
          color: 0xffd60a,
          emissive: 0xff9f00,
          emissiveIntensity: 0.65,
          roughness: 0.16,
        });
        obj.add(new THREE.Mesh(this.fallbackOrbGeo, m));
        mats = [m];
        this.disposables.push(m);
      }
      obj.visible = false;
      this.group.add(obj);
      this.orbs.push({ obj, mats });
    }
  }

  private buildAuraSet(fxPack: THREE.Group | null): PlayerAura {
    const { group: shield, uniforms: shieldUniforms } = createEnergyShieldBubble(this.disposables);
    const magnet =
      cloneNamedAsset(fxPack, 'FX_MagnetCharm', {
        cloneMaterials: true,
        castShadow: false,
        receiveShadow: false,
        disposables: this.disposables,
      }) ?? new THREE.Group();
    const speedWings =
      cloneNamedAsset(fxPack, 'FX_SpeedWings', {
        cloneMaterials: true,
        castShadow: false,
        receiveShadow: false,
        disposables: this.disposables,
      }) ?? new THREE.Group();

    shield.visible = false;
    magnet.visible = false;
    speedWings.visible = false;
    this.group.add(shield, magnet, speedWings);
    return { shield, shieldUniforms, magnet, speedWings };
  }

  sync(
    rings: BoostRingState[],
    drops: NectarDropState[],
    players: [PlayerState, PlayerState],
    localSide: TeamSide,
    time: number,
  ): void {
    // 1. Sculpted Floral Honeycomb Boost Gates
    for (const r of rings) {
      let rv = this.ringVisuals.get(r.id);
      if (!rv) {
        rv = this.createRingVisual(r);
        this.ringVisuals.set(r.id, rv);
        this.group.add(rv.group);
      }
      const myCd = localSide === 'left' ? r.cooldownLeft : r.cooldownRight;
      const ready = myCd <= 0.05;
      rv.group.position.set(r.pos.x, r.pos.y + Math.sin(time * 2.1 + r.pos.x) * 0.22, r.pos.z);
      rv.group.rotation.z = Math.sin(time * 1.15 + r.pos.z) * 0.04;
      if (rv.streamers) {
        rv.streamers.visible = ready;
        rv.streamers.rotation.z = -time * (ready ? 2.4 : 0.4);
      }
      const pulse = 0.85 + Math.sin(time * 5.2) * 0.25;
      for (let i = 0; i < rv.mats.length; i++) {
        if (rv.mats[i].name.includes('Wind')) {
          rv.mats[i].emissiveIntensity = ready ? rv.baseEmissive[i] * pulse + 0.08 : 0.02;
          rv.mats[i].opacity = ready ? 0.62 : 0.0;
        } else {
          rv.mats[i].emissiveIntensity = 0;
        }
      }
    }

    // 2. Sculpted Honey-Gem Nectar Orbs
    for (let i = 0; i < MAX_ORBS; i++) {
      const slot = this.orbs[i];
      if (i < drops.length) {
        const d = drops[i];
        slot.obj.visible = true;
        slot.obj.position.set(d.pos.x, d.pos.y + Math.sin(time * 4.4 + i) * 0.24, d.pos.z);
        slot.obj.rotation.y = time * 2.1 + i;
        slot.obj.scale.setScalar(1.05 + Math.sin(time * 5.5 + i) * 0.12);
        if (slot.mats.length > 0 && d.colorHex) {
          slot.mats[0].color.setHex(d.colorHex);
        }
      } else {
        slot.obj.visible = false;
      }
    }

    // 3. Sculpted Player Buff Auras
    for (let i = 0; i < 2; i++) {
      const p = players[i];
      const a = this.auras[i];
      a.shield.visible = p.shieldTimer > 0.05;
      if (a.shield.visible) {
        a.shieldUniforms.uTime.value = time;
        a.shield.position.set(p.pos.x, p.pos.y + 0.05, p.pos.z);
        a.shield.rotation.y = time * 0.65;
        a.shield.scale.setScalar(1.0 + Math.sin(time * 4.2) * 0.035);
      }
      a.magnet.visible = p.magnetBuffTimer > 0.05;
      if (a.magnet.visible) {
        a.magnet.position.set(p.pos.x, p.pos.y + Math.sin(time * 4.0) * 0.12, p.pos.z);
        a.magnet.rotation.y = time * 3.4;
        a.magnet.scale.setScalar(0.95 + Math.sin(time * 6.5) * 0.14);
      }
      a.speedWings.visible = p.speedBuffTimer > 0.05 || p.ringBoostTimer > 0.05;
      if (a.speedWings.visible) {
        a.speedWings.position.set(p.pos.x, p.pos.y + 0.1, p.pos.z);
        a.speedWings.rotation.y = p.yaw + Math.PI;
        const flap = 1.0 + Math.sin(time * 16) * 0.16;
        a.speedWings.scale.set(flap, 1.0, 1.0);
      }
    }
  }

  private createRingVisual(r: BoostRingState): RingVisual {
    const group = new THREE.Group();
    group.position.set(r.pos.x, r.pos.y, r.pos.z);
    group.rotation.y = r.yaw + Math.PI / 2;

    if (this.boostRingProto) {
      const clone = this.boostRingProto.clone(true);
      clone.scale.setScalar(1.26);
      const mats: THREE.MeshStandardMaterial[] = [];
      const baseEmissive: number[] = [];
      let streamers: THREE.Object3D | null = null;
      clone.traverse((child) => {
        if (child.name === 'Wind_Streamers') streamers = child;
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          const mArr = Array.isArray(child.material) ? child.material : [child.material];
          const next = mArr.map((m) => {
            if (!(m instanceof THREE.MeshStandardMaterial)) return m;
            const mc = m.clone();
            mc.flatShading = false;
            if (mc.name.includes('Wind')) {
              mc.transparent = true;
              mc.depthWrite = false;
              mc.side = THREE.DoubleSide;
            }
            this.disposables.push(mc);
            mats.push(mc);
            baseEmissive.push(mc.emissiveIntensity || 0.25);
            return mc;
          });
          child.material = Array.isArray(child.material) ? next : next[0];
        }
      });
      group.add(clone);
      return { group, streamers, mats, baseEmissive };
    }

    // Minimal fallback if boost_ring.glb hasn't loaded yet
    const geo = new THREE.TorusGeometry(1.9, 0.16, 12, 32);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd528, emissive: 0xff9d00, emissiveIntensity: 0.45 });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    this.disposables.push(geo, mat);
    return { group, streamers: null, mats: [mat], baseEmissive: [0.45] };
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.ringVisuals.clear();
  }
}
