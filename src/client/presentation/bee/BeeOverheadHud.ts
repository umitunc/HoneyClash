import * as THREE from 'three';
import type { IDisposable } from '../../../shared/domain/interfaces.js';
import type { PlayerState, TeamSide } from '../../../shared/domain/types.js';

const CANVAS_W = 320;
const CANVAS_H = 104;

export interface BeeOverheadHud extends IDisposable {
  readonly sprite: THREE.Sprite;
  update(state: PlayerState, dt: number, time: number): void;
}

/**
 * Renders the floating bee title pill with an integrated HP progress bar
 * and a sleek yellow horizontal pollen storage progress bar directly beneath it.
 */
export function createBeeOverheadHud(
  name: string,
  side: TeamSide,
  yOffset: number,
): BeeOverheadHud {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.35, 0.76, 1);
  sprite.position.set(0, yOffset, 0);

  const displayName = name.slice(0, 14);
  const borderColor = side === 'left' ? '#f5b82e' : '#38c6f4';

  let dispHp = 1;
  let dispPollen = 0;
  let lastDrawnHp = -1;
  let lastDrawnPollen = -1;
  let lastFullPulseBucket = -1;

  function draw(hpRatio: number, pollenRatio: number, fullPulse: number): void {
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // 1. Title pill containing the HP progress fill
    const pillX = 18;
    const pillY = 10;
    const pillW = CANVAS_W - 36;
    const pillH = 50;
    const pillR = 25;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillR);
    ctx.fillStyle = 'rgba(12, 18, 10, 0.84)';
    ctx.fill();

    // Clip HP fill cleanly inside the pill
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pillX + 3, pillY + 3, pillW - 6, pillH - 6, pillR - 3);
    ctx.clip();

    const fillW = Math.max(0, (pillW - 6) * hpRatio);
    if (fillW > 0.5) {
      const hpGrad = ctx.createLinearGradient(pillX, pillY, pillX, pillY + pillH);
      if (hpRatio >= 0.6) {
        hpGrad.addColorStop(0, '#4ade80');
        hpGrad.addColorStop(1, '#16a34a');
      } else if (hpRatio >= 0.3) {
        hpGrad.addColorStop(0, '#fbbf24');
        hpGrad.addColorStop(1, '#d97706');
      } else {
        hpGrad.addColorStop(0, '#f87171');
        hpGrad.addColorStop(1, '#b91c1c');
      }
      ctx.fillStyle = hpGrad;
      ctx.fillRect(pillX + 3, pillY + 3, fillW, pillH - 6);

      // Subtle top gloss highlight on the HP fill
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(pillX + 3, pillY + 3, fillW, (pillH - 6) * 0.42);
    }
    ctx.restore();

    // Outer team-colored pill stroke
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillR);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Player name centered over the HP bar with crisp shadow for readability
    ctx.font = 'bold 26px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(10, 14, 8, 0.82)';
    ctx.strokeText(displayName, CANVAS_W / 2, pillY + pillH / 2 + 1);
    ctx.fillStyle = '#fff9e6';
    ctx.fillText(displayName, CANVAS_W / 2, pillY + pillH / 2 + 1);
    ctx.restore();

    // 2. Yellow horizontal pollen progress bar directly under the title pill
    const barW = pillW - 36;
    const barH = 18;
    const barX = (CANVAS_W - barW) / 2;
    const barY = pillY + pillH + 10;
    const barR = barH / 2;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, barR);
    ctx.fillStyle = 'rgba(20, 16, 6, 0.86)';
    ctx.fill();

    // Clip yellow pollen fill
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(barX + 2.5, barY + 2.5, barW - 5, barH - 5, barR - 2.5);
    ctx.clip();

    const pFillW = Math.max(0, (barW - 5) * pollenRatio);
    if (pFillW > 0.5) {
      const pGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      pGrad.addColorStop(0, '#f59e0b');
      pGrad.addColorStop(0.6, '#fde047');
      pGrad.addColorStop(1, '#fef08a');
      ctx.fillStyle = pGrad;
      ctx.fillRect(barX + 2.5, barY + 2.5, pFillW, barH - 5);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
      ctx.fillRect(barX + 2.5, barY + 2.5, pFillW, (barH - 5) * 0.42);
    }
    ctx.restore();

    // Track outline (brighter gold pulse when pollen storage is full)
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, barR);
    ctx.strokeStyle =
      pollenRatio >= 0.99
        ? `rgba(255, 240, 140, ${0.75 + 0.25 * fullPulse})`
        : 'rgba(245, 198, 66, 0.88)';
    ctx.lineWidth = pollenRatio >= 0.99 ? 3 : 2.2;
    ctx.stroke();
    ctx.restore();

    texture.needsUpdate = true;
  }

  // Initial draw
  draw(1, 0, 0);

  return {
    sprite,
    update(state: PlayerState, dt: number, time: number): void {
      const targetHp = THREE.MathUtils.clamp(
        state.hp / Math.max(1, state.maxHp),
        0,
        1,
      );
      const targetPollen = THREE.MathUtils.clamp(
        state.carriedPollen / Math.max(1, state.maxCarry),
        0,
        1,
      );

      const smooth = 1 - Math.exp(-10 * dt);
      dispHp += (targetHp - dispHp) * smooth;
      dispPollen += (targetPollen - dispPollen) * smooth;

      const isFull = dispPollen >= 0.99;
      const fullPulse = isFull ? 0.5 + 0.5 * Math.sin(time * 9) : 0;
      const pulseBucket = isFull ? Math.round(fullPulse * 10) : 0;

      if (
        Math.abs(dispHp - lastDrawnHp) > 0.004 ||
        Math.abs(dispPollen - lastDrawnPollen) > 0.004 ||
        pulseBucket !== lastFullPulseBucket
      ) {
        lastDrawnHp = dispHp;
        lastDrawnPollen = dispPollen;
        lastFullPulseBucket = pulseBucket;
        draw(dispHp, dispPollen, fullPulse);
      }
    },
    dispose(): void {
      texture.dispose();
      material.dispose();
    },
  };
}
