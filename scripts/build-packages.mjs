import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const mode = (process.argv[2] || 'app').toLowerCase();
if (mode !== 'app' && mode !== 'portal') {
  console.error('Usage: node scripts/build-packages.mjs <app|portal>');
  process.exit(1);
}

const outDir = path.join(ROOT, mode === 'portal' ? 'dist-portal' : 'dist-app');
const env = { ...process.env, VITE_BASE: './' };

console.log(`\n[build:${mode}] Building standalone bundle with VITE_BASE=./ into ${path.basename(outDir)}...`);
const res = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['vite', 'build', '--outDir', outDir, '--emptyOutDir'],
  { stdio: 'inherit', env, shell: process.platform === 'win32' },
);
if (res.status !== 0) {
  throw new Error(`Vite build failed (${res.status})`);
}

// Promote play.html -> index.html so mobile/desktop/HTML5 portal opens straight into the game!
const playHtmlPath = path.join(outDir, 'play.html');
const indexHtmlPath = path.join(outDir, 'index.html');
let html = await fs.readFile(playHtmlPath, 'utf8');

// Rewrite root-absolute asset/icon/manifest paths to relative ./ for subpath CDNs & wrappers
html = html
  .replaceAll('src="/assets/', 'src="./assets/')
  .replaceAll('href="/assets/', 'href="./assets/')
  .replaceAll('href="/icons/', 'href="./icons/')
  .replaceAll('src="/icons/', 'src="./icons/')
  .replaceAll('href="/manifest.webmanifest"', 'href="./manifest.webmanifest"');

if (mode === 'portal') {
  html = html.replace('<html lang="en">', '<html lang="en" class="is-embed">');
  html = html.replace(/\s*<link rel="manifest" href="\.\/manifest\.webmanifest" \/>\s*/g, '\n');
}

await fs.writeFile(indexHtmlPath, html, 'utf8');
await fs.unlink(playHtmlPath).catch(() => {});

// Remove landing-only pages in portal ZIP to keep archive compact
if (mode === 'portal') {
  for (const extra of ['privacy.html', 'terms.html', 'sw.js', 'manifest.webmanifest']) {
    await fs.unlink(path.join(outDir, extra)).catch(() => {});
  }
  await fs.mkdir(path.join(ROOT, 'release'), { recursive: true });
  const zipPath = path.join(ROOT, 'release', 'honeyclash-html5-portal.zip');
  await fs.unlink(zipPath).catch(() => {});
  const pyZip = `
import os, zipfile
src = ${JSON.stringify(outDir)}
dst = ${JSON.stringify(zipPath)}
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for root, dirs, files in os.walk(src):
        for fn in files:
            full = os.path.join(root, fn)
            rel = os.path.relpath(full, src).replace('\\\\', '/')
            zf.write(full, rel)
print(f"ZIP_OK: {dst} ({round(os.path.getsize(dst)/(1024*1024), 2)} MB)")
`;
  const zRes = spawnSync('python', ['-c', pyZip], { stdio: 'inherit' });
  if (zRes.status !== 0) {
    throw new Error(`Portal ZIP packaging failed (${zRes.status})`);
  }
}

console.log(`[build:${mode}] Complete -> ${outDir}\n`);
