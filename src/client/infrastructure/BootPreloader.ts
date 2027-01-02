import type { IAssetProvider } from './AssetRegistry.js';
import { assetUrl } from './assetUrl.js';
import type { SceneManager } from '../presentation/SceneManager.js';

/** Complete catalog of CSS background sprite URLs used across lobby, HUD, and modals. */
const CSS_SPRITE_PATHS: ReadonlyArray<string> = [
  '/assets/badges/badge-medium-blue.webp',
  '/assets/badges/badge-medium-gold.webp',
  '/assets/badges/badge-mini-gold.webp',
  '/assets/badges/badge-thick-blue.webp',
  '/assets/badges/badge-thick-gold.webp',
  '/assets/badges/badge-thin-gold.webp',
  '/assets/hud/buttons/circle-lg-home.webp',
  '/assets/hud/buttons/circle-lg-land.webp',
  '/assets/hud/buttons/circle-lg-sting.webp',
  '/assets/hud/controls/dpad-down.webp',
  '/assets/hud/controls/dpad-up.webp',
  '/assets/hud/controls/joystick-arrows.webp',
  '/assets/hud/controls/joystick-base.webp',
  '/assets/hud/controls/joystick-knob.webp',
  '/assets/menu/banner-swords.webp',
  '/assets/menu/banner-trophy.webp',
  '/assets/menu/btn-blue-drip.webp',
  '/assets/menu/btn-create.webp',
  '/assets/menu/btn-join.webp',
  '/assets/menu/diff-active.webp',
  '/assets/menu/diff-inactive.webp',
  '/assets/menu/duration-active.webp',
  '/assets/menu/duration-track.webp',
  '/assets/menu/frame-wood.webp',
  '/assets/menu/honeycomb.webp',
  '/assets/menu/input-code.webp',
  '/assets/menu/name-badge.webp',
  '/assets/ui/btn-music-off.webp',
  '/assets/ui/btn-music-on.webp',
  '/assets/ui/btn-settings.webp',
  '/assets/ui/btn-sfx-off.webp',
  '/assets/ui/btn-sfx-on.webp',
  '/assets/ui/lang/modal-frame.webp',
  '/assets/ui/lang/modal-frame-compact.webp',
  '/assets/ui/lang/row-selected.webp',
  '/assets/ui/lang/row-unselected.webp',
  '/assets/ui/lang-pill-full.webp',
  '/assets/ui/signal-bars-1.webp',
  '/assets/ui/signal-bars-2.webp',
  '/assets/ui/signal-bars-3.webp',
];

function waitWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    promise.then(finish, finish);
  });
}

function decodeImgElement(img: HTMLImageElement): Promise<void> {
  img.loading = 'eager';
  const loadPromise = new Promise<void>((resolve) => {
    if (img.complete) {
      resolve();
      return;
    }
    const done = () => {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      resolve();
    };
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  });
  const decodeAfter = loadPromise.then(() =>
    typeof img.decode === 'function' ? img.decode().catch(() => {}) : undefined,
  );
  return waitWithTimeout(decodeAfter, 4000);
}

function preloadSpriteUrl(rawPath: string): Promise<void> {
  const url = assetUrl(rawPath);
  const img = new Image();
  img.decoding = 'async';
  const p = new Promise<void>((resolve) => {
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = url;
  }).then(() =>
    typeof img.decode === 'function' ? img.decode().catch(() => {}) : undefined,
  );
  return waitWithTimeout(p, 4000);
}

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * Blocks game reveal behind the pure-vector `#boot-loader` curtain until every
 * DOM image, CSS sprite, web font, HDRI, 3D GLB model, and the first WebGL 3D
 * meadow frame are fully loaded, decoded, and compiled.
 */
export async function runBootPreloader(
  assets: IAssetProvider,
  sceneManager: SceneManager,
): Promise<void> {
  const fillEl = document.getElementById('boot-bar-fill');
  const pctEl = document.getElementById('boot-pct');

  const domImgs = Array.from(document.querySelectorAll<HTMLImageElement>('img[src]'));
  const seenUrls = new Set<string>();
  const spriteUrls: string[] = [];

  for (const img of domImgs) {
    const raw = img.getAttribute('src');
    if (raw) seenUrls.add(raw);
  }
  for (const p of CSS_SPRITE_PATHS) {
    if (!seenUrls.has(p)) {
      seenUrls.add(p);
      spriteUrls.push(p);
    }
  }

  // 9 3D milestones + DOM images + CSS sprites + 1 fonts step
  const worldSteps = 9;
  const totalSteps = Math.max(1, domImgs.length + spriteUrls.length + worldSteps + 1);
  let completed = 0;
  let lastPct = 0;

  const updateBar = (pct: number) => {
    const clamped = Math.max(lastPct, Math.min(100, Math.round(pct)));
    lastPct = clamped;
    if (fillEl) fillEl.style.width = `${clamped}%`;
    if (pctEl) pctEl.textContent = `${clamped}%`;
  };

  const tick = () => {
    completed += 1;
    updateBar((completed / totalSteps) * 96);
  };

  const imgTasks = domImgs.map((img) => decodeImgElement(img).finally(tick));
  const spriteTasks = spriteUrls.map((u) => preloadSpriteUrl(u).finally(tick));
  const fontTask = document.fonts
    ? waitWithTimeout(document.fonts.ready, 2500).finally(tick)
    : Promise.resolve().finally(tick);
  const worldTask = sceneManager.initWorld(assets, tick);

  await Promise.all([...imgTasks, ...spriteTasks, fontTask, worldTask]);

  // Compile WebGL shaders & paint the sunlit 3D meadow while still behind the curtain
  sceneManager.renderFrame(null, 'left', 0, 0.3, 10, 0.016, 0);
  await nextAnimationFrame();
  sceneManager.renderFrame(null, 'left', 0, 0.3, 10, 0.016, 0.016);
  await nextAnimationFrame();

  updateBar(100);
}

/** Smoothly reveals the ready game & removes the boot curtain from the DOM. */
export function dismissBootCurtain(): void {
  document.documentElement.classList.remove('is-booting');
  const loader = document.getElementById('boot-loader');
  if (!loader) return;
  loader.classList.add('is-done');
  window.setTimeout(() => loader.remove(), 380);
}
