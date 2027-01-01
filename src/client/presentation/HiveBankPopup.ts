import * as THREE from 'three';
import type { IDisposable } from '../../shared/domain/interfaces.js';
import type { TeamSide, Vec3 } from '../../shared/domain/types.js';

interface HoneyPopupSlot {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mat: THREE.SpriteMaterial;
  active: boolean;
  age: number;
  duration: number;
  startY: number;
}

const POPUP_POOL = 4;

/** Floating "+AMOUNT" spring pop-up sprites displayed above the hive when honey is banked. */
export class HiveBankPopup implements IDisposable {
  readonly group = new THREE.Group();
  private readonly slots: HoneyPopupSlot[] = [];

  constructor() {
    for (let i = 0; i < POPUP_POOL; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 112;
      const ctx = canvas.getContext('2d')!;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(3.4, 1.48, 1);
      sprite.visible = false;
      this.group.add(sprite);
      this.slots.push({
        sprite,
        canvas,
        ctx,
        tex,
        mat,
        active: false,
        age: 0,
        duration: 1.45,
        startY: 0,
      });
    }
  }

  spawn(pos: Vec3, amount: number, side: TeamSide): void {
    const p = this.slots.find((x) => !x.active) ?? this.slots[0];
    p.active = true;
    p.age = 0;
    p.startY = pos.y + 1.95;
    p.sprite.position.set(pos.x, p.startY, pos.z);
    p.sprite.visible = true;

    const { ctx, canvas, tex } = p;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.font = '900 58px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(44, 22, 2, 0.92)';
    const label = `+${Math.round(amount)}`;
    ctx.strokeText(label, canvas.width / 2, canvas.height / 2 + 2);

    const grad = ctx.createLinearGradient(0, 22, 0, 88);
    grad.addColorStop(0, '#fff9c4');
    grad.addColorStop(0.55, '#ffd60a');
    grad.addColorStop(1, side === 'left' ? '#f59e0b' : '#38bdf8');
    ctx.fillStyle = grad;
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2);
    ctx.restore();

    tex.needsUpdate = true;
  }

  update(dt: number): void {
    for (const p of this.slots) {
      if (!p.active) continue;
      p.age += dt;
      const t = p.age / p.duration;
      if (t >= 1) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const rise = 1 - Math.pow(1 - t, 2.2);
      p.sprite.position.y = p.startY + rise * 2.55;
      const pop =
        t < 0.16
          ? 0.45 + (t / 0.16) * 0.78
          : t < 0.28
            ? 1.23 - ((t - 0.16) / 0.12) * 0.23
            : 1;
      p.sprite.scale.set(3.4 * pop, 1.48 * pop, 1);
      p.mat.opacity = t < 0.65 ? 1 : (1 - t) / 0.35;
    }
  }

  dispose(): void {
    for (const p of this.slots) {
      p.tex.dispose();
      p.mat.dispose();
    }
  }
}
