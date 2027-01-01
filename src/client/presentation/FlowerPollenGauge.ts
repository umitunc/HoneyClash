import * as THREE from 'three';
import { FLOWER_CATALOG } from '../../shared/config/flowerCatalog.js';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { FlowerState } from '../../shared/domain/types.js';

interface GaugeNode {
  root: THREE.Group;
  fillMesh: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  frameMat: THREE.MeshBasicMaterial;
  glowRing: THREE.Mesh;
  glowMat: THREE.MeshBasicMaterial;
  baseY: number;
  baseScale: number;
  displayRatio: number;
  activePulse: number;
  visibilityAlpha: number;
}

const SHOW_DIST_FULL = 5.2;
const SHOW_DIST_HIDDEN = 7.8;

const BAR_WIDTH = 1.18;
const BAR_HEIGHT = 0.2;
const INNER_WIDTH = 1.04;
const INNER_HEIGHT = 0.11;

const COLOR_HIGH = new THREE.Color(0xffd60a); // Golden honey
const COLOR_MID = new THREE.Color(0xf59e0b); // Warm amber
const COLOR_LOW = new THREE.Color(0xef4444); // Coral red
const COLOR_RESPAWN = new THREE.Color(0x4ade80); // Fresh mint refill
const COLOR_ACTIVE = new THREE.Color(0xfff3a1); // Bright sunlit glow

function createPillFrameTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);
  const r = h / 2 - 2;
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, h - 4, r);
  ctx.fillStyle = 'rgba(26, 18, 8, 0.82)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 224, 122, 0.9)';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPillGlowTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Soft layered pill halo that fades to alpha 0 well before the canvas edges
  const padX = 28;
  const padY = 26;
  const pillW = w - padX * 2;
  const pillH = h - padY * 2;
  const r = pillH / 2;

  ctx.save();
  ctx.filter = 'blur(12px)';
  ctx.beginPath();
  ctx.roundRect(padX, padY, pillW, pillH, r);
  ctx.fillStyle = 'rgba(255, 224, 102, 0.9)';
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class FlowerPollenGauge implements IDisposable {
  readonly group = new THREE.Group();
  private readonly nodes = new Map<string, GaugeNode>();
  private readonly frameGeo: THREE.PlaneGeometry;
  private readonly fillGeo: THREE.PlaneGeometry;
  private readonly glowGeo: THREE.PlaneGeometry;
  private readonly frameTex: THREE.CanvasTexture;
  private readonly glowTex: THREE.CanvasTexture;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.frameGeo = new THREE.PlaneGeometry(BAR_WIDTH, BAR_HEIGHT);
    this.fillGeo = new THREE.PlaneGeometry(INNER_WIDTH, INNER_HEIGHT);
    // Anchor fill geometry on its left edge so scale.x shrinks cleanly to the left
    this.fillGeo.translate(INNER_WIDTH * 0.5, 0, 0);
    this.glowGeo = new THREE.PlaneGeometry(BAR_WIDTH * 1.28, BAR_HEIGHT * 2.1);
    this.frameTex = createPillFrameTexture();
    this.glowTex = createPillGlowTexture();
    this.disposables.push(
      this.frameGeo,
      this.fillGeo,
      this.glowGeo,
      this.frameTex,
      this.glowTex,
    );
  }

  sync(
    flowers: FlowerState[],
    activeFlowerIds: ReadonlySet<string>,
    cameraQuat: THREE.Quaternion,
    localPlayerPos: THREE.Vector3Like | null,
    dt: number,
    time: number,
  ): void {
    const smooth = 1 - Math.exp(-10 * dt);
    const fadeSmooth = 1 - Math.exp(-9 * dt);

    for (const f of flowers) {
      let node = this.nodes.get(f.id);
      if (!node) {
        node = this.createNode(f);
        this.nodes.set(f.id, node);
        this.group.add(node.root);
      }

      // Fade in only when the local player flies near this flower
      let targetVis = 0;
      if (localPlayerPos) {
        const dx = localPlayerPos.x - f.pos.x;
        const dz = localPlayerPos.z - f.pos.z;
        const dy = Math.max(0, localPlayerPos.y - f.pos.y - 2.0);
        const dist = Math.hypot(dx, dz, dy * 0.65);
        if (dist <= SHOW_DIST_FULL) {
          targetVis = 1;
        } else if (dist < SHOW_DIST_HIDDEN) {
          const t = (SHOW_DIST_HIDDEN - dist) / (SHOW_DIST_HIDDEN - SHOW_DIST_FULL);
          targetVis = t * t * (3 - 2 * t);
        }
      }
      node.visibilityAlpha += (targetVis - node.visibilityAlpha) * fadeSmooth;
      const isVisible = node.visibilityAlpha > 0.015;
      node.root.visible = isVisible;
      if (!isVisible) {
        continue;
      }

      const isRespawning = f.pollen <= 0.05;
      const spec = FLOWER_CATALOG[f.kind];
      const targetRatio = isRespawning
        ? THREE.MathUtils.clamp(1 - f.respawnTimer / Math.max(0.01, spec.respawnSec), 0, 1)
        : THREE.MathUtils.clamp(f.pollen / Math.max(0.01, f.maxPollen), 0, 1);

      node.displayRatio += (targetRatio - node.displayRatio) * smooth;

      const isActive = !isRespawning && activeFlowerIds.has(f.id);
      const targetPulse = isActive ? 1 : 0;
      node.activePulse += (targetPulse - node.activePulse) * (1 - Math.exp(-12 * dt));

      // Keep gauge gently floating and facing the camera
      node.root.quaternion.copy(cameraQuat);
      const bob = Math.sin(time * 2.1 + f.pos.x * 0.7 + f.pos.z * 0.4) * 0.045;
      node.root.position.y = node.baseY + bob + node.activePulse * 0.14;

      const pulseBoost = node.activePulse * (0.18 + Math.sin(time * 16) * 0.05);
      const sizeMul = (isRespawning ? 0.88 : 1 + pulseBoost) * (0.85 + 0.15 * node.visibilityAlpha);
      node.root.scale.setScalar(node.baseScale * sizeMul);

      // Update fill width
      const visibleRatio = Math.max(0.02, node.displayRatio);
      node.fillMesh.scale.x = visibleRatio;
      node.fillMesh.visible = node.displayRatio > 0.008;

      // Update fill color based on fullness / respawn state
      if (isRespawning) {
        node.fillMat.color.copy(COLOR_RESPAWN);
        node.fillMat.opacity = 0.78 * node.visibilityAlpha;
        node.frameMat.opacity = 0.65 * node.visibilityAlpha;
      } else {
        if (targetRatio >= 0.5) {
          node.fillMat.color.copy(COLOR_HIGH);
        } else if (targetRatio >= 0.2) {
          node.fillMat.color.copy(COLOR_MID);
        } else {
          node.fillMat.color.copy(COLOR_LOW);
        }
        if (node.activePulse > 0.05) {
          node.fillMat.color.lerp(COLOR_ACTIVE, node.activePulse * 0.45);
        }
        node.fillMat.opacity = 0.96 * node.visibilityAlpha;
        node.frameMat.opacity = 0.95 * node.visibilityAlpha;
      }

      // Soft pulsing backdrop glow while being harvested
      node.glowRing.visible = node.activePulse > 0.04;
      if (node.glowRing.visible) {
        node.glowMat.opacity =
          node.activePulse * (0.35 + Math.sin(time * 14) * 0.1) * node.visibilityAlpha;
      }
    }
  }

  private createNode(f: FlowerState): GaugeNode {
    const root = new THREE.Group();
    const isSunflower = f.kind === 'sunflower';
    const baseY = f.pos.y + (isSunflower ? 1.25 : f.kind === 'lavender' ? 1.0 : 0.85);
    const baseScale = isSunflower ? 1.25 : f.kind === 'poppy' ? 1.02 : 0.95;
    root.position.set(f.pos.x, baseY, f.pos.z);
    root.scale.setScalar(baseScale);
    root.visible = false;

    const glowMat = new THREE.MeshBasicMaterial({
      map: this.glowTex,
      color: 0xffe066,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glowRing = new THREE.Mesh(this.glowGeo, glowMat);
    glowRing.position.z = -0.02;
    glowRing.visible = false;
    root.add(glowRing);

    const frameMat = new THREE.MeshBasicMaterial({
      map: this.frameTex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const frameMesh = new THREE.Mesh(this.frameGeo, frameMat);
    root.add(frameMesh);

    const fillMat = new THREE.MeshBasicMaterial({
      color: COLOR_HIGH.getHex(),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    const fillMesh = new THREE.Mesh(this.fillGeo, fillMat);
    fillMesh.position.set(-INNER_WIDTH * 0.5, 0, 0.01);
    root.add(fillMesh);

    this.disposables.push(glowMat, frameMat, fillMat);

    return {
      root,
      fillMesh,
      fillMat,
      frameMat,
      glowRing,
      glowMat,
      baseY,
      baseScale,
      displayRatio: THREE.MathUtils.clamp(f.pollen / Math.max(0.01, f.maxPollen), 0, 1),
      activePulse: 0,
      visibilityAlpha: 0,
    };
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.nodes.clear();
  }
}
