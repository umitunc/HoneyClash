import * as THREE from 'three';

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sst = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const h3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise = (x: number, y: number, z: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  let f = x - i;
  let g = y - j;
  let h = z - k;
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  h = h * h * (3 - 2 * h);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  return L(
    L(L(h3(i, j, k), h3(i + 1, j, k), f), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), f), g),
    L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), f), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), f), g),
    h,
  );
};
export const fbm = (x: number, y: number, z: number) =>
  0.5 * noise(x, y, z) +
  0.25 * noise(x * 2.1, y * 2.1, z * 2.1) +
  0.125 * noise(x * 4.3, y * 4.3, z * 4.3);

export const ABD_LEN = 1.95;
const SEG_E = [0, 0.14, 0.32, 0.5, 0.67, 0.83, 1.001];

export function segOf(u: number): [number, number] {
  let i = 0;
  while (i < 5 && u >= SEG_E[i + 1]) i++;
  return [i, (u - SEG_E[i]) / (SEG_E[i + 1] - SEG_E[i])];
}

export function displaceGeo(
  geo: THREE.BufferGeometry,
  fn: (v: THREE.Vector3) => void,
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    fn(v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function colorizeGeo(
  geo: THREE.BufferGeometry,
  fn: (v: THREE.Vector3, c: THREE.Color) => void,
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    fn(v, c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function buildLimbGeo(
  pts: THREE.Vector3[],
  rad: (t: number) => number,
  seg = 16,
  rs = 8,
  flat = 1,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const frames = curve.computeFrenetFrames(seg, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const v = new THREE.Vector3();

  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const c = curve.getPointAt(t);
    const r = rad(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= rs; j++) {
      const a = (j / rs) * TAU;
      v.copy(c)
        .addScaledVector(N, Math.cos(a) * r)
        .addScaledVector(B, Math.sin(a) * r * flat);
      positions.push(v.x, v.y, v.z);
      uvs.push(t * 0.6, (j / rs) * 0.3);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < rs; j++) {
      const a = i * (rs + 1) + j;
      const b = a + rs + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export const bulgeProfile = (a: number, m: number, b: number) => (t: number) => {
  const e = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 7)));
  return e * (t < 0.5 ? lerp(a, m, sst(0, 0.5, t)) : lerp(m, b, sst(0.5, 1, t))) + 0.001;
};

export function buildThoraxGeo(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 36, 26);
  displaceGeo(g, (v) => {
    const x = v.x;
    const y = v.y;
    v.set(x * 0.6, y * 0.52 + 0.02, v.z * 0.52);
    v.y += 0.05 * sst(0.6, -0.4, Math.abs(x)) * sst(0, 1, y);
    const n = fbm(v.x * 9 + 5, v.y * 9, v.z * 9);
    v.multiplyScalar(1 + 0.02 * (n - 0.5));
  });
  return colorizeGeo(g, (_v, c) => c.setHex(0x160d08));
}

export function buildAbdomenGeo(): THREE.BufferGeometry {
  const NU = 88;
  const NV = 36;
  const P: number[] = [];
  const U: number[] = [];
  const I: number[] = [];
  const K: number[] = [];
  const am = new THREE.Color(0xb85f12);
  const am2 = new THREE.Color(0xd98426);
  const dk = new THREE.Color(0x140a05);
  const ventC = new THREE.Color(0x9a6a34);
  const edgeC = new THREE.Color(0x7a4a20);
  const c = new THREE.Color();

  const R = (u: number) =>
    0.53 * 2.05 * Math.pow(Math.max(u, 1e-4), 0.42) * Math.pow(Math.max(1 - u, 0), 0.56);
  const ctr = (u: number) => new THREE.Vector3(u * ABD_LEN, -0.06 * Math.sin(u * 2.4) - 0.4 * u * u, 0);

  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const [s, f] = segOf(u);
    const c0 = ctr(u);
    const c1 = ctr(Math.min(1, u + 0.01));
    const c2 = ctr(Math.max(0, u - 0.01));
    const t = c1.sub(c2).normalize();
    const up = new THREE.Vector3(-t.y, t.x, 0);

    for (let j = 0; j <= NV; j++) {
      const a = (j / NV) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const vent = sst(-0.35, -0.8, ca);
      let r =
        R(u) *
        (1 +
          (0.055 * Math.pow(f, 1.6) - 0.03) * (1 - 0.4 * vent) * sst(0, 0.1, u) -
          0.02 * sst(0.97, 1, f));
      r *= 1 + 0.012 * (fbm(u * 26, ca * 4 + 9, sa * 4) - 0.5);

      const p = c0.clone().addScaledVector(up, ca * r * (ca < 0 ? 0.9 : 0.94));
      p.z += sa * r;
      P.push(p.x, p.y, p.z);
      U.push(u * 1.2, j / NV);

      const nz = fbm(u * 14, ca * 3, sa * 3 + 20);
      const thr = [0.8, 0.6, 0.5, 0.28, 0.1, -0.2][s] + 0.1 * (nz - 0.5) * 2 - 0.08 * sst(0.9, 1, Math.abs(ca));
      const band = sst(thr - 0.09, thr + 0.09, f);
      c.copy(am).lerp(am2, clamp(nz * 1.5 - 0.2));
      c.lerp(dk, band * (1 - 0.55 * vent));
      if (s > 3) c.lerp(dk, 0.55);
      if (vent > 0) c.lerp(ventC, vent * 0.45);
      c.lerp(edgeC, sst(0.95, 1, f) * 0.5);
      c.multiplyScalar(lerp(0.45, 1, sst(0, 0.1, f)));
      K.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + NV + 1;
      I.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
  geo.setIndex(I);
  geo.computeVertexNormals();
  return geo;
}

export function buildHeadGeo(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 32, 24);
  displaceGeo(g, (v) => {
    const y = v.y;
    const wz = lerp(0.52, 1, sst(-1, 0.25, y));
    v.x *= 0.27 * lerp(0.8, 1, sst(-1, 0.2, y));
    v.z *= 0.41 * wz;
    v.y = y * 0.47 - 0.03;
    if (v.x < 0) {
      v.x -= 0.05 * sst(0.3, 0, Math.hypot(v.z * 1.3, v.y + 0.16));
      v.x += 0.035 * sst(0.12, 0, Math.hypot(Math.abs(v.z) - 0.09, v.y - 0.1));
    }
  });
  const mouthC = new THREE.Color(0x4a2510);
  return colorizeGeo(g, (v, c) => {
    c.setHex(0x130c08);
    c.lerp(mouthC, sst(-0.33, -0.45, v.y) * 0.8);
  });
}

export function buildEyeGeo(side: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 24, 18);
  g.scale(0.195, 0.365, 0.145);
  g.rotateX(side * 0.2);
  g.rotateY(side * 0.3);
  g.translate(-0.035, 0.055, side * 0.315);
  const tint = new THREE.Color(0x2a150a);
  return colorizeGeo(g, (v, c) => {
    c.setHex(0x100704).lerp(tint, clamp(fbm(v.x * 9, v.y * 7, v.z * 9) * 1.4 - 0.2));
  });
}

export function buildPollenBasketGeo(side: number, axis: THREE.Vector3): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 18, 14);
  displaceGeo(g, (v) => {
    const n = fbm(v.x * 4 + side, v.y * 4, v.z * 4);
    v.multiplyScalar(1 + 0.25 * (n - 0.45));
    v.set(v.x * 0.185, v.y * 0.115, v.z * 0.1);
  });
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis);
  g.applyQuaternion(q);
  g.computeVertexNormals();
  const hi = new THREE.Color(0xdf941a);
  return colorizeGeo(g, (v, c) => {
    c.setHex(0xb35d08).lerp(hi, clamp(fbm(v.x * 20, v.y * 20, v.z * 20) * 1.5 - 0.25));
  });
}
