/**
 * Smooth spring-damped multi-layer 3D parallax controller for the HoneyClash honeycomb & bees logo.
 * Works on both the / Landing Page hero and the /play Lobby intro stage.
 */
export function attachLogoParallax(stage: HTMLElement | null): () => void {
  if (!stage) return () => {};
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  const layers: Array<{ el: HTMLElement | null; depthX: number; depthY: number; rot: number }> = [
    { el: stage.querySelector('.logo-bg, .plx-bg'), depthX: 8, depthY: 6, rot: 1.5 },
    { el: stage.querySelector('.logo-bee-left, .plx-bee-l'), depthX: 24, depthY: 16, rot: 4.5 },
    { el: stage.querySelector('.logo-bee-right, .plx-bee-r'), depthX: 28, depthY: 18, rot: -4.5 },
    { el: stage.querySelector('.logo-title, .plx-title'), depthX: 16, depthY: 12, rot: 2.0 },
    { el: stage.querySelector('.logo-online, .plx-online'), depthX: 20, depthY: 14, rot: -2.0 },
  ];

  // Wrap parallax offset via CSS custom properties/translate so existing CSS keyframes still animate cleanly!
  let targetX = 0;
  let targetY = 0;
  let curX = 0;
  let curY = 0;
  let rafId = 0;
  let lastT = performance.now();
  let stopped = false;

  const onMove = (e: PointerEvent) => {
    const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    targetX = Math.max(-1, Math.min(1, nx));
    targetY = Math.max(-1, Math.min(1, ny));
  };

  const onLeave = () => {
    targetX = 0;
    targetY = 0;
  };

  const tick = (now: number) => {
    if (stopped) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    const t = now * 0.001;

    // Gentle living ambient float combined with pointer parallax
    const tx = targetX + Math.sin(t * 0.7) * 0.14;
    const ty = targetY + Math.cos(t * 0.55) * 0.12;
    const k = 1 - Math.exp(-7.5 * dt);
    curX += (tx - curX) * k;
    curY += (ty - curY) * k;

    for (const l of layers) {
      if (!l.el) continue;
      l.el.style.translate = `${(curX * l.depthX).toFixed(2)}px ${(curY * l.depthY).toFixed(2)}px`;
      l.el.style.rotate = `${(curX * l.rot).toFixed(2)}deg`;
    }
    rafId = requestAnimationFrame(tick);
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerleave', onLeave, { passive: true });
  rafId = requestAnimationFrame(tick);

  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerleave', onLeave);
  };
}
