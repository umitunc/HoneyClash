import * as THREE from 'three';

export { createDetailedWingTexture, createWingMesh } from './beeWings.js';

export interface HairSample {
  l: number;
  w: number;
  c: THREE.Color;
  comb?: THREE.Vector3;
  curl?: number;
  j?: number;
}

const HAIR_VS = `
attribute vec3 iP;
attribute vec3 iN;
attribute vec3 iD;
attribute vec3 iB;
attribute vec3 iC;
attribute vec4 iS;
varying vec3 vT;
varying vec3 vN;
varying vec3 vC;
varying vec3 vV;
varying float vH;
varying float vR;
void main() {
  float t = position.x;
  float L = iS.x;
  vec3 b = iB * iS.z;
  vec3 p = iP + iD * L * t + b * L * t * t;
  vec3 T = normalize(iD + 2.0 * b * t);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vT = normalize(mat3(modelViewMatrix) * T);
  vN = normalize(mat3(modelViewMatrix) * iN);
  vec3 V = normalize(-mv.xyz);
  vV = V;
  vec3 sd = normalize(cross(vT, V));
  mv.xyz += sd * position.y * iS.y * (1.0 - 0.85 * t * t);
  vH = t;
  vR = iS.w;
  vC = iC;
  gl_Position = projectionMatrix * mv;
}`;

const HAIR_FS = `
varying vec3 vT;
varying vec3 vN;
varying vec3 vC;
varying vec3 vV;
varying float vH;
varying float vR;
void main() {
  vec3 T = normalize(vT);
  vec3 N = normalize(vN);
  vec3 V = normalize(vV);
  float ao = mix(0.14, 1.0, smoothstep(0.0, 0.85, vH));
  vec3 L1 = normalize(vec3(-0.45, 0.78, 0.42));
  vec3 L2 = normalize(vec3(0.55, 0.52, -0.65));
  float tl1 = dot(T, L1);
  float d1 = sqrt(max(0.0, 1.0 - tl1 * tl1));
  float wr1 = clamp((dot(N, L1) + 0.5) / 1.5, 0.0, 1.0);
  float bk = pow(max(0.0, dot(-V, L2) * 0.5 + 0.5), 3.0) * smoothstep(0.25, 1.0, vH);
  vec3 col = vC * (0.36 + d1 * wr1 * 1.15) * ao + vC * vec3(1.0, 0.85, 0.55) * bk * 0.75;
  col *= 0.76 + 0.48 * vR;
  gl_FragColor = vec4(col, 1.0);
}`;

let sharedHairMat: THREE.ShaderMaterial | null = null;
function getHairMaterial(): THREE.ShaderMaterial {
  if (sharedHairMat) return sharedHairMat;
  sharedHairMat = new THREE.ShaderMaterial({
    vertexShader: HAIR_VS,
    fragmentShader: HAIR_FS,
    side: THREE.DoubleSide,
  });
  return sharedHairMat;
}

export function createHairInstancedMesh(
  geo: THREE.BufferGeometry,
  count: number,
  seedInit: number,
  fn: (pos: THREE.Vector3, normal: THREE.Vector3, rnd: () => number) => HairSample | null,
): THREE.Mesh {
  let seed = seedInit >>> 0;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const nrmAttr = geo.attributes.normal as THREE.BufferAttribute;
  const idx = geo.index;
  const triCount = idx ? idx.count / 3 : posAttr.count / 3;
  const cum = new Float32Array(triCount);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let totalArea = 0;

  for (let i = 0; i < triCount; i++) {
    const i0 = idx ? idx.getX(i * 3) : i * 3;
    const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
    a.fromBufferAttribute(posAttr, i0);
    b.fromBufferAttribute(posAttr, i1).sub(a);
    c.fromBufferAttribute(posAttr, i2).sub(a);
    totalArea += b.cross(c).length();
    cum[i] = totalArea;
  }

  const P: number[] = [];
  const N: number[] = [];
  const D: number[] = [];
  const B: number[] = [];
  const K: number[] = [];
  const S: number[] = [];
  const q = new THREE.Vector3();
  const nn = new THREE.Vector3();
  const d = new THREE.Vector3();
  const be = new THREE.Vector3();
  const tmp = new THREE.Vector3();

  for (let k = 0; k < count; k++) {
    const r = rnd() * totalArea;
    let lo = 0;
    let hi = triCount - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cum[m] < r) lo = m + 1;
      else hi = m;
    }
    let u = rnd();
    let v = rnd();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const w = 1 - u - v;
    const i0 = idx ? idx.getX(lo * 3) : lo * 3;
    const i1 = idx ? idx.getX(lo * 3 + 1) : lo * 3 + 1;
    const i2 = idx ? idx.getX(lo * 3 + 2) : lo * 3 + 2;

    q.set(0, 0, 0);
    nn.set(0, 0, 0);
    for (const [j, wt] of [[i0, w], [i1, u], [i2, v]] as const) {
      q.addScaledVector(tmp.fromBufferAttribute(posAttr, j), wt);
      nn.addScaledVector(tmp.fromBufferAttribute(nrmAttr, j), wt);
    }
    nn.normalize();
    const o = fn(q, nn, rnd);
    if (!o) continue;
    const j = o.j ?? 0.35;
    d.copy(nn);
    if (o.comb) d.add(o.comb);
    d.set(d.x + (rnd() - 0.5) * 2 * j, d.y + (rnd() - 0.5) * 2 * j, d.z + (rnd() - 0.5) * 2 * j).normalize();
    if (d.dot(nn) < 0.12) d.addScaledVector(nn, 0.3).normalize();
    be.set(rnd() - 0.5, rnd() - 0.62, rnd() - 0.5);
    if (o.comb) be.addScaledVector(o.comb, 0.6);
    P.push(q.x, q.y, q.z); N.push(nn.x, nn.y, nn.z); D.push(d.x, d.y, d.z); B.push(be.x, be.y, be.z);
    K.push(o.c.r, o.c.g, o.c.b); S.push(o.l * (0.65 + 0.55 * rnd()), o.w, o.curl ?? 0.6, rnd());
  }

  const SEG = 3;
  const stripPos: number[] = [];
  const stripIx: number[] = [];
  for (let i = 0; i <= SEG; i++) stripPos.push(i / SEG, -1, 0, i / SEG, 1, 0);
  for (let i = 0; i < SEG; i++) {
    const k = i * 2;
    stripIx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }

  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.setAttribute('position', new THREE.Float32BufferAttribute(stripPos, 3));
  instGeo.setIndex(stripIx);
  instGeo.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(P), 3));
  instGeo.setAttribute('iN', new THREE.InstancedBufferAttribute(new Float32Array(N), 3));
  instGeo.setAttribute('iD', new THREE.InstancedBufferAttribute(new Float32Array(D), 3));
  instGeo.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 3));
  instGeo.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(K), 3));
  instGeo.setAttribute('iS', new THREE.InstancedBufferAttribute(new Float32Array(S), 4));
  instGeo.instanceCount = S.length / 4;

  const mesh = new THREE.Mesh(instGeo, getHairMaterial());
  mesh.frustumCulled = false;
  return mesh;
}
