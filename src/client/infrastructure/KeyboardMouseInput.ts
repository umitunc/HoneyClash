import type { IInputSource } from '../../shared/domain/interfaces.js';
import { clamp } from '../../shared/domain/math.js';
import type { PlayerInput } from '../../shared/domain/types.js';

const PREVENT_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'KeyE', 'KeyQ', 'KeyC', 'KeyF', 'KeyR', 'KeyX',
]);

export class KeyboardMouseInput implements IInputSource {
  private readonly keys = new Set<string>();
  private landQueued = false;
  private stingQueued = false;
  private returnHomeQueued = false;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  cameraYaw = 0;
  cameraPitch = 0.28;
  cameraDist = 11.5;

  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private readonly onKeyUp: (e: KeyboardEvent) => void;
  private readonly onBlur: () => void;
  private readonly onPointerDown: (e: PointerEvent) => void;
  private readonly onPointerMove: (e: PointerEvent) => void;
  private readonly onPointerUp: () => void;
  private readonly onContextMenu: (e: MouseEvent) => void;
  private readonly onWheel: (e: WheelEvent) => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onHelpToggle?: () => void,
  ) {
    this.onKeyDown = (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (PREVENT_KEYS.has(e.code)) e.preventDefault();
      const first = !this.keys.has(e.code);
      this.keys.add(e.code);
      if (first && e.code === 'KeyF') this.landQueued = true;
      if (first && e.code === 'KeyR') this.returnHomeQueued = true;
      if (first && e.code === 'KeyX') this.stingQueued = true;
      if (first && e.code === 'KeyI') this.onHelpToggle?.();
    };

    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();

    this.onPointerDown = (e) => {
      if (e.button === 2) {
        this.stingQueued = true;
        return;
      }
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    };

    this.onPointerMove = (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.cameraYaw -= dx * 0.0055;
      this.cameraPitch = clamp(this.cameraPitch + dy * 0.0045, -0.35, 1.05);
    };

    this.onPointerUp = () => {
      this.dragging = false;
    };

    this.onContextMenu = (e) => e.preventDefault();

    this.onWheel = (e) => {
      e.preventDefault();
      this.cameraDist = clamp(this.cameraDist * (1 + e.deltaY * 0.0009), 5.5, 22);
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  setInitialYaw(yaw: number): void {
    this.cameraYaw = yaw;
    this.cameraPitch = 0.28;
    this.cameraDist = 8.2;
  }

  /** Arrow keys and A/D smoothly rotate the camera angle so WASD steers both bee and camera. */
  updateCamera(dt: number): void {
    const yawRate = 2.1;
    const strafeYawRate = 1.45;
    const pitchRate = 1.4;
    if (this.keys.has('ArrowLeft')) this.cameraYaw += yawRate * dt;
    if (this.keys.has('ArrowRight')) this.cameraYaw -= yawRate * dt;
    if (this.keys.has('KeyA')) this.cameraYaw += strafeYawRate * dt;
    if (this.keys.has('KeyD')) this.cameraYaw -= strafeYawRate * dt;
    if (this.keys.has('ArrowUp')) {
      this.cameraPitch = clamp(this.cameraPitch - pitchRate * dt, -0.25, 0.95);
    }
    if (this.keys.has('ArrowDown')) {
      this.cameraPitch = clamp(this.cameraPitch + pitchRate * dt, -0.25, 0.95);
    }
  }

  triggerLand(): void {
    this.landQueued = true;
  }

  triggerSting(): void {
    this.stingQueued = true;
  }

  triggerReturnHome(): void {
    this.returnHomeQueued = true;
  }

  sample(): PlayerInput {
    const fwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const right = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const up =
      (this.keys.has('Space') || this.keys.has('KeyE') ? 1 : 0) -
      (this.keys.has('KeyC') || this.keys.has('KeyQ') || this.keys.has('ControlLeft') ? 1 : 0);

    return {
      moveForward: fwd,
      moveRight: right,
      moveUp: up,
      turbo: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      landPressed: this.landQueued,
      stingPressed: this.stingQueued || this.keys.has('KeyX'),
      returnHomePressed: this.returnHomeQueued,
      cameraYaw: this.cameraYaw,
      aimPitch: clamp(-this.cameraPitch * 0.65, -0.8, 0.8),
    };
  }

  consumeOneShots(): void {
    this.landQueued = false;
    this.stingQueued = false;
    this.returnHomeQueued = false;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }
}
