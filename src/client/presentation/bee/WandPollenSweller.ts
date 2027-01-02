import * as THREE from 'three';
import type { IDisposable } from '../../../shared/domain/interfaces.js';
import type { TeamSide } from '../../../shared/domain/types.js';

interface DipperConfig {
  readonly center: THREE.Vector3;
  readonly boneName: string;
  readonly innerRadius: number;
  readonly outerRadius: number;
  readonly wandSide: 1 | -1;
}

const DIPPER_CONFIG: Record<TeamSide, DipperConfig> = {
  // warrior_bee.glb holds the honey dipper on its left (+X) side
  left: {
    center: new THREE.Vector3(1.065, 1.511, 0.571),
    boneName: 'Wing_L',
    innerRadius: 0.36,
    outerRadius: 0.56,
    wandSide: 1,
  },
  // brawler_bee.glb holds the honey dipper on its right (-X) side
  right: {
    center: new THREE.Vector3(-1.069, 1.598, 0.412),
    boneName: 'Wing_R',
    innerRadius: 0.36,
    outerRadius: 0.56,
    wandSide: -1,
  },
};

export interface WandPollenSweller extends IDisposable {
  update(pollenRatio: number, dt: number, time: number): void;
}

function createPollenGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    6,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(255, 244, 150, 0.95)');
  grad.addColorStop(0.45, 'rgba(255, 198, 36, 0.52)');
  grad.addColorStop(1, 'rgba(255, 180, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Smoothly swells the GLB honey dipper wand head vertices as pollen storage fills up,
 * and adds a subtle golden pollen glow halo locked to the dipper bone.
 */
export function createWandPollenSweller(
  clonedRoot: THREE.Group,
  side: TeamSide,
): WandPollenSweller {
  const cfg = DIPPER_CONFIG[side];
  const disposables: Array<{ dispose(): void }> = [];

  // Fast-path for the new cute low-poly GLBs with a dedicated DipperHoneyCap mesh node
  const capNode = clonedRoot.getObjectByName('DipperHoneyCap');
  if (capNode) {
    const baseCapScale = capNode.scale.clone();
    const glowTex = createPollenGlowTexture();
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glowSprite = new THREE.Sprite(glowMat);
    glowSprite.scale.setScalar(0.001);
    capNode.add(glowSprite);
    disposables.push(glowTex, glowMat);

    let dispRatio = 0;
    return {
      update(pollenRatio: number, dt: number, time: number): void {
        const clamped = THREE.MathUtils.clamp(pollenRatio, 0, 1);
        dispRatio += (clamped - dispRatio) * (1 - Math.exp(-8 * dt));
        const pulse =
          dispRatio > 0.85
            ? Math.sin(time * 9.5) * 0.08 * ((dispRatio - 0.85) / 0.15)
            : 0;
        const mul = 0.65 + dispRatio * 0.95 + pulse;
        capNode.scale.set(
          baseCapScale.x * mul,
          baseCapScale.y * mul,
          baseCapScale.z * mul,
        );
        if (dispRatio > 0.03) {
          glowSprite.visible = true;
          glowSprite.scale.setScalar(0.6 + dispRatio * 1.15 + pulse * 1.4);
          glowMat.opacity = 0.16 + dispRatio * 0.45 + pulse * 0.45;
        } else {
          glowSprite.visible = false;
        }
      },
      dispose(): void {
        for (const d of disposables) d.dispose();
      },
    };
  }

  let targetGeo: THREE.BufferGeometry | null = null;
  let posAttr: THREE.BufferAttribute | null = null;
  let targetBone: THREE.Object3D | null = null;

  const affectedIndices: number[] = [];
  const restOffsets: number[] = [];
  const falloffs: number[] = [];

  clonedRoot.traverse((obj) => {
    if (!targetBone && obj.name === cfg.boneName) {
      targetBone = obj;
    }
    if (!targetGeo && obj instanceof THREE.Mesh && obj.geometry.attributes.position) {
      // Clone geometry so swelling never mutates the shared template in AssetRegistry
      const geo = obj.geometry.clone();
      obj.geometry = geo;
      targetGeo = geo;
      disposables.push(geo);

      const pos = geo.attributes.position as THREE.BufferAttribute;
      posAttr = pos;

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);

        // Keep deformation strictly on the wand side and above the hand
        if (vx * cfg.wandSide < 0.72 || vy < 1.05 || vz < 0.08) continue;

        const dx = vx - cfg.center.x;
        const dy = vy - cfg.center.y;
        const dz = vz - cfg.center.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > cfg.outerRadius) continue;

        let weight = 1;
        if (dist > cfg.innerRadius) {
          const t = (cfg.outerRadius - dist) / (cfg.outerRadius - cfg.innerRadius);
          weight = t * t * (3 - 2 * t);
        }
        affectedIndices.push(i);
        restOffsets.push(dx, dy, dz);
        falloffs.push(weight);
      }
    }
  });

  // Soft glowing pollen aura locked to the bone at the dipper tip
  const glowTex = createPollenGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowSprite = new THREE.Sprite(glowMat);
  glowSprite.scale.setScalar(0.001);
  disposables.push(glowTex, glowMat);

  if (targetBone) {
    clonedRoot.updateMatrixWorld(true);
    const localCenter = cfg.center.clone();
    clonedRoot.localToWorld(localCenter);
    (targetBone as THREE.Object3D).worldToLocal(localCenter);
    glowSprite.position.copy(localCenter);
    (targetBone as THREE.Object3D).add(glowSprite);
  } else {
    glowSprite.position.copy(cfg.center);
    clonedRoot.add(glowSprite);
  }

  let dispRatio = 0;
  let lastAppliedSwell = -1;

  return {
    update(pollenRatio: number, dt: number, time: number): void {
      const clamped = THREE.MathUtils.clamp(pollenRatio, 0, 1);
      dispRatio += (clamped - dispRatio) * (1 - Math.exp(-8 * dt));

      const pulse =
        dispRatio > 0.85
          ? Math.sin(time * 9.5) * 0.06 * ((dispRatio - 0.85) / 0.15)
          : 0;
      const swell = Math.pow(dispRatio, 0.85) * 0.72 + pulse;

      if (posAttr && Math.abs(swell - lastAppliedSwell) > 0.004) {
        lastAppliedSwell = swell;
        for (let k = 0; k < affectedIndices.length; k++) {
          const idx = affectedIndices[k];
          const w = falloffs[k];
          const factor = 1 + swell * w;
          const ox = restOffsets[k * 3];
          const oy = restOffsets[k * 3 + 1];
          const oz = restOffsets[k * 3 + 2];
          posAttr.setXYZ(
            idx,
            cfg.center.x + ox * factor,
            cfg.center.y + oy * factor,
            cfg.center.z + oz * factor,
          );
        }
        posAttr.needsUpdate = true;
      }

      if (dispRatio > 0.03) {
        glowSprite.visible = true;
        const glowScale = 0.65 + dispRatio * 1.15 + pulse * 1.2;
        glowSprite.scale.setScalar(glowScale);
        glowMat.opacity = 0.14 + dispRatio * 0.42 + pulse * 0.5;
      } else {
        glowSprite.visible = false;
      }
    },
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
