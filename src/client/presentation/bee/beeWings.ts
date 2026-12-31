import * as THREE from 'three';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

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
