/** Registers the HoneyClash PWA service worker cleanly on HTTPS/localhost (skipped in file:// / Capacitor / Tauri). */
export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const proto = window.location.protocol;
  if (proto !== 'https:' && proto !== 'http:') return;
  const host = window.location.hostname;
  if (host === 'tauri.localhost') return;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => {
        // Ignore SW errors in restricted third-party iframe sandboxes
      });
  });
}
