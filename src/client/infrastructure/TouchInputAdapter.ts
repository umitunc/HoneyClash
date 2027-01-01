import type { IInputSource } from '../../shared/domain/interfaces.js';
import { clamp } from '../../shared/domain/math.js';
import type { PlayerInput } from '../../shared/domain/types.js';

export class TouchInputAdapter implements IInputSource {
  private moveX = 0;
  private moveY = 0;
  private moveUp = 0;
  private landQueued = false;
  private stingQueued = false;
  private returnHomeQueued = false;
  private activePointerId: number | null = null;
  private originX = 0;
  private originY = 0;

  private readonly zone: HTMLElement | null;
  private readonly knob: HTMLElement | null;
  private readonly btnUp: HTMLElement | null;
  private readonly btnDown: HTMLElement | null;
  private readonly btnHome: HTMLElement | null;
  private readonly btnLand: HTMLElement | null;
  private readonly btnSting: HTMLElement | null;

  constructor(private readonly getYaw: () => number) {
    this.zone = document.getElementById('touch-joystick-zone');
    this.knob = document.getElementById('touch-joystick-knob');
    this.btnUp = document.getElementById('touch-up');
    this.btnDown = document.getElementById('touch-down');
    this.btnHome = document.getElementById('touch-home');
    this.btnLand = document.getElementById('touch-land');
    this.btnSting = document.getElementById('touch-sting');
    this.bind();
  }

  sample(): PlayerInput {
    const mag = Math.hypot(this.moveX, this.moveY);
    return {
      moveForward: -this.moveY,
      moveRight: this.moveX,
      moveUp: this.moveUp,
      turbo: mag > 0.88,
      landPressed: this.landQueued,
      stingPressed: this.stingQueued,
      returnHomePressed: this.returnHomeQueued,
      cameraYaw: this.getYaw(),
      aimPitch: 0,
    };
  }

  consumeOneShots(): void {
    this.landQueued = false;
    this.stingQueued = false;
    this.returnHomeQueued = false;
  }

  dispose(): void {
    this.moveX = 0;
    this.moveY = 0;
    this.moveUp = 0;
  }

  private bind(): void {
    if (this.zone && this.knob) {
      this.zone.addEventListener('pointerdown', (e) => {
        this.activePointerId = e.pointerId;
        const rect = this.zone!.getBoundingClientRect();
        this.originX = rect.left + rect.width / 2;
        this.originY = rect.top + rect.height / 2;
        this.zone!.setPointerCapture(e.pointerId);
        this.zone!.classList.add('is-active');
        this.updateStick(e.clientX, e.clientY);
      });
      this.zone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.activePointerId) return;
        this.updateStick(e.clientX, e.clientY);
      });
      const reset = (e: PointerEvent) => {
        if (e.pointerId !== this.activePointerId) return;
        this.activePointerId = null;
        this.moveX = 0;
        this.moveY = 0;
        this.zone!.classList.remove('is-active');
        this.knob!.style.transform = 'translate(0px, 0px)';
      };
      this.zone.addEventListener('pointerup', reset);
      this.zone.addEventListener('pointercancel', reset);
    }

    this.btnUp?.addEventListener('pointerdown', () => {
      this.moveUp = 1;
    });
    this.btnUp?.addEventListener('pointerup', () => {
      this.moveUp = 0;
    });
    this.btnUp?.addEventListener('pointerleave', () => {
      this.moveUp = 0;
    });

    this.btnDown?.addEventListener('pointerdown', () => {
      this.moveUp = -1;
    });
    this.btnDown?.addEventListener('pointerup', () => {
      this.moveUp = 0;
    });
    this.btnDown?.addEventListener('pointerleave', () => {
      this.moveUp = 0;
    });

    this.btnHome?.addEventListener('pointerdown', () => {
      this.returnHomeQueued = true;
    });
    this.btnLand?.addEventListener('pointerdown', () => {
      this.landQueued = true;
    });
    this.btnSting?.addEventListener('pointerdown', () => {
      this.stingQueued = true;
    });
  }

  private updateStick(clientX: number, clientY: number): void {
    const maxR = 44;
    const dx = clientX - this.originX;
    const dy = clientY - this.originY;
    const d = Math.hypot(dx, dy);
    const scale = d > maxR ? maxR / d : 1;
    const clampedX = dx * scale;
    const clampedY = dy * scale;
    this.moveX = clamp(clampedX / maxR, -1, 1);
    this.moveY = clamp(clampedY / maxR, -1, 1);
    if (this.knob) {
      this.knob.style.transform = `translate(${clampedX}px, ${clampedY}px)`;
    }
  }
}
