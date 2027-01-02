/**
 * Resolves static asset URLs against Vite's BASE_URL so both root web deploys (`/`)
 * and subpath/relative packages (`./` for HTML5 game portals, Capacitor, Tauri) work cleanly.
 */
export function assetUrl(path: string): string {
  if (!path || /^(https?:|data:|blob:)/.test(path)) return path;
  const clean = path.replace(/^\.?\//, '');
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}${clean}`;
}
