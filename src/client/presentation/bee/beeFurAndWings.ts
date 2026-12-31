import * as THREE from 'three';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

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

  // 3-segment hair ribbon strip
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

const WING_TEX_CACHE: Record<string, THREE.CanvasTexture> = {};
export function createDetailedWingTexture(hindW: boolean): THREE.CanvasTexture {
  const key = hindW ? 'hind' : 'fore';
  if (WING_TEX_CACHE[key]) return WING_TEX_CACHE[key];

  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000';
  x.fillRect(0, 0, w, h);

  const S = (p: [number, number]): [number, number] => [p[0] * w, p[1] * h];
  const curve = (ps: Array<[number, number]>) => {
    const q = ps.map(S);
    x.moveTo(q[0][0], q[0][1]);
    for (let i = 0; i < q.length - 1; i++) {
      const p0 = q[Math.max(0, i - 1)];
      const p1 = q[i];
      const p2 = q[i + 1];
      const p3 = q[Math.min(q.length - 1, i + 2)];
      x.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) / 6,
        p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6,
        p2[1] - (p3[1] - p1[1]) / 6,
        p2[0],
        p2[1],
      );
    }
  };

  const out: Array<[number, number]> = hindW
    ? [[0.01, 0.3], [0.15, 0.17], [0.4, 0.1], [0.7, 0.13], [0.92, 0.27], [0.985, 0.45], [0.93, 0.66], [0.76, 0.84], [0.52, 0.9], [0.36, 0.8], [0.22, 0.72], [0.08, 0.55], [0.01, 0.36], [0.01, 0.3]]
    : [[0.005, 0.33], [0.12, 0.24], [0.35, 0.15], [0.6, 0.085], [0.8, 0.09], [0.93, 0.17], [0.988, 0.32], [0.985, 0.5], [0.93, 0.68], [0.82, 0.83], [0.68, 0.905], [0.55, 0.86], [0.4, 0.72], [0.22, 0.56], [0.08, 0.45], [0.005, 0.38], [0.005, 0.33]];

  x.fillStyle = '#00f';
  x.beginPath();
  curve(out);
  x.fill();

  x.globalCompositeOperation = 'lighter';
  x.strokeStyle = '#f00';
  x.lineCap = 'round';
  x.lineJoin = 'round';
  const V = (lw: number, ...ls: Array<Array<[number, number]>>) => {
    x.lineWidth = lw;
    for (const l of ls) {
      x.beginPath();
      curve(l);
      x.stroke();
    }
  };

  if (!hindW) {
    V(5, [[0.005, 0.345], [0.12, 0.255], [0.35, 0.165], [0.6, 0.1], [0.7, 0.092]]);
    V(3, [[0.7, 0.092], [0.8, 0.098], [0.88, 0.135]], [[0.02, 0.37], [0.15, 0.3], [0.36, 0.205], [0.56, 0.135], [0.64, 0.105]]);
    V(2.2,
      [[0.6, 0.13], [0.64, 0.2], [0.74, 0.225], [0.86, 0.19], [0.9, 0.15]],
      [[0.3, 0.235], [0.345, 0.34], [0.44, 0.375]],
      [[0.44, 0.375], [0.47, 0.27], [0.5, 0.165]],
      [[0.44, 0.375], [0.565, 0.4], [0.66, 0.415], [0.755, 0.4]],
      [[0.03, 0.375], [0.17, 0.385], [0.32, 0.44], [0.42, 0.5]],
      [[0.42, 0.5], [0.5, 0.6], [0.585, 0.615]],
      [[0.03, 0.385], [0.16, 0.45], [0.3, 0.57], [0.42, 0.68]],
    );
  } else {
    V(4, [[0.01, 0.32], [0.15, 0.185], [0.4, 0.118], [0.55, 0.115]]);
    V(2.4,
      [[0.02, 0.34], [0.2, 0.26], [0.42, 0.22], [0.62, 0.27], [0.8, 0.36]],
      [[0.02, 0.36], [0.18, 0.42], [0.36, 0.47], [0.55, 0.55], [0.7, 0.68]],
      [[0.42, 0.22], [0.4, 0.34], [0.36, 0.47]],
    );
  }
  V(1.6, out);

  const id = x.getImageData(0, 0, w, h);
  const data = id.data;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4;
      if (data[o + 2] > 0) {
        data[o + 1] = clamp(0.5 + 0.5 * Math.sin(i * 0.06) * Math.cos(j * 0.08)) * 255;
      }
    }
  }
  x.putImageData(id, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  WING_TEX_CACHE[key] = tex;
  return tex;
}
const WING_VS = `
uniform float uPh;
uniform float uS;
uniform float uHi;
varying vec2 vU;
varying vec3 vN;
varying vec3 vP;
vec3 wpos(vec2 u) {
  float sp = u.x;
  float ch = u.y;
  float ph = uPh - sp * sp * 0.42 - ch * sp * 0.35;
  float L = mix(2.0, 1.42, uHi);
  float Cw = mix(0.74, 0.58, uHi);
  float x = (ch - mix(0.33, 0.32, uHi)) * Cw;
  float z = sp * L;
  float y = 0.05 * sin(3.14159 * ch) * sp;
  float pit = 0.18 + 0.62 * cos(ph) * (0.35 + 0.65 * sp);
  float c = cos(pit), s = sin(pit);
  vec3 p = vec3(x * c + y * s, -x * s + y * c, z);
  float sw = mix(0.40, 0.66, uHi) + 0.20 * cos(ph);
  c = cos(sw); s = sin(sw);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  float fl = 0.52 + 0.70 * sin(ph);
  c = cos(fl); s = sin(fl);
  p = vec3(p.x, p.y * c + p.z * s, -p.y * s + p.z * c);
  p.z *= uS;
  return p;
}
void main() {
  vU = uv;
  vec3 p = wpos(uv);
  float e = 0.01;
  vec3 a = wpos(uv + vec2(e, 0.0)) - p;
  vec3 b = wpos(uv + vec2(0.0, e)) - p;
  vN = normalize(mat3(modelMatrix) * cross(a, b));
  vec4 w = modelMatrix * vec4(p, 1.0);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const WING_FS = `
uniform sampler2D uM;
varying vec2 vU;
varying vec3 vN;
varying vec3 vP;
void main() {
  vec3 t = texture2D(uM, vec2(vU.x, vU.y)).rgb;
  float mem = smoothstep(0.4, 0.6, t.b);
  if (mem + t.r < 0.04) discard;
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vP);
  if (dot(N, V) < 0.0) N = -N;
  float nv = max(dot(N, V), 0.05);
  float F = 0.06 + 0.94 * pow(1.0 - nv, 4.0);
  float th = (0.55 + 0.9 * t.g + 0.35 * vU.y);
  vec3 ir = 0.55 + 0.45 * cos(6.2831 * (th * vec3(1.55, 1.85, 2.25) * 1.4 + vec3(0.5)));
  vec3 mc = vec3(0.62, 0.56, 0.42) + ir * (0.35 + F * 0.9);
  float am = (0.24 + 0.25 * F) * mem;
  float va = clamp(t.r * 1.5, 0.0, 1.0) * 0.92;
  vec3 vc = vec3(0.14, 0.07, 0.025);
  vec3 col = mix(mc, vc, va);
  float alpha = mix(am, 0.92, va);
  gl_FragColor = vec4(col, alpha);
}`;

let sharedWingGeo: THREE.PlaneGeometry | null = null;
export function createWingMesh(side: number, hind: boolean): {
  mesh: THREE.Mesh;
  uniforms: { uPh: { value: number }; uS: { value: number }; uHi: { value: number }; uM: { value: THREE.Texture } };
} {
  if (!sharedWingGeo) {
    sharedWingGeo = new THREE.PlaneGeometry(1, 1, 18, 10);
  }
  const uniforms = {
    uPh: { value: 0 },
    uS: { value: side },
    uHi: { value: hind ? 1 : 0 },
    uM: { value: createDetailedWingTexture(hind) },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: WING_VS,
    fragmentShader: WING_FS,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(sharedWingGeo, mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
