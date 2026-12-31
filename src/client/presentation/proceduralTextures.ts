import * as THREE from 'three';

let cachedWingTex: THREE.CanvasTexture | null = null;
let cachedEyeBump: THREE.CanvasTexture | null = null;
let cachedAbdTex: THREE.CanvasTexture | null = null;

export function getWingTexture(): THREE.CanvasTexture {
  if (cachedWingTex) return cachedWingTex;
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(10, 90);
  ctx.bezierCurveTo(100, 12, 340, 8, 495, 72);
  ctx.bezierCurveTo(512, 130, 445, 220, 320, 232);
  ctx.bezierCurveTo(210, 238, 95, 165, 10, 118);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 20, w, h);
  grad.addColorStop(0, 'rgba(255, 240, 200, 0.56)');
  grad.addColorStop(0.5, 'rgba(210, 242, 255, 0.44)');
  grad.addColorStop(1, 'rgba(255, 212, 148, 0.50)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.clip();

  ctx.strokeStyle = 'rgba(65, 36, 16, 0.78)';
  ctx.lineCap = 'round';
  const drawVein = (lw: number, pts: Array<[number, number]>) => {
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0] * w, pts[i][1] * h);
    }
    ctx.stroke();
  };
  drawVein(7, [[0.02, 0.36], [0.22, 0.22], [0.55, 0.12], [0.85, 0.16]]);
  drawVein(4.5, [[0.04, 0.42], [0.32, 0.34], [0.62, 0.26], [0.88, 0.32]]);
  drawVein(3.5, [[0.30, 0.24], [0.40, 0.42], [0.66, 0.45], [0.85, 0.40]]);
  drawVein(3.5, [[0.05, 0.46], [0.28, 0.56], [0.58, 0.65], [0.78, 0.76]]);
  drawVein(2.8, [[0.44, 0.38], [0.52, 0.21], [0.68, 0.23]]);
  drawVein(2.5, [[0.56, 0.43], [0.60, 0.62], [0.72, 0.72]]);
  ctx.restore();

  ctx.strokeStyle = 'rgba(55, 28, 12, 0.7)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(10, 90);
  ctx.bezierCurveTo(100, 12, 340, 8, 495, 72);
  ctx.bezierCurveTo(512, 130, 445, 220, 320, 232);
  ctx.bezierCurveTo(210, 238, 95, 165, 10, 118);
  ctx.closePath();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedWingTex = tex;
  return tex;
}

export function getAbdomenTexture(): THREE.CanvasTexture {
  if (cachedAbdTex) return cachedAbdTex;
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#1a0e07');
  grad.addColorStop(0.11, '#d98422');
  grad.addColorStop(0.24, '#e79e2c');
  grad.addColorStop(0.32, '#140a04');
  grad.addColorStop(0.46, '#d9801d');
  grad.addColorStop(0.56, '#140a04');
  grad.addColorStop(0.70, '#c86f18');
  grad.addColorStop(0.79, '#120804');
  grad.addColorStop(1.0, '#0f0703');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedAbdTex = tex;
  return tex;
}

export function getHexBumpTexture(): THREE.CanvasTexture {
  if (cachedEyeBump) return cachedEyeBump;
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#333';
  ctx.fillRect(0, 0, n, n);
  ctx.fillStyle = '#ddd';
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      ctx.beginPath();
      ctx.arc(x * 11 + (y % 2) * 5.5, y * 11, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 7);
  cachedEyeBump = tex;
  return tex;
}

export function createHoneycombBump(): THREE.CanvasTexture {
  const n = 256;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b5a14';
  ctx.fillRect(0, 0, n, n);
  ctx.strokeStyle = '#ffd978';
  ctx.lineWidth = 4;
  for (let y = 0; y < n; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(n, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function createBarkFallback(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4e3521';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3a2414' : '#65462c';
    ctx.fillRect(Math.random() * 256, 0, 4 + Math.random() * 10, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
