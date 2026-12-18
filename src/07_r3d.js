// ---------- 3D renderer core (three.js) ----------
const cv = $('#view');
let VWp = 0, VHp = 0, dpr = 1, frameT = 0;
let parts = [];
const R = { objs: new Map(), pools: {}, simT: 0, freshU: { value: 0 } };
const OX = WM / 2, OZ = HM / 2;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _o = new THREE.Object3D();
const LC = hex => new THREE.Color(hex).convertSRGBToLinear();
const W3 = (x, y, z, out = new THREE.Vector3()) => out.set(x - OX, z - H0, y - OZ);
const IS_MOBILE = Math.min(screen.width, screen.height) < 700 || /Mobi|Android/i.test(navigator.userAgent);

// ---------- geometry builder: merges primitives with vertex colours ----------
// wind-rippled snow: a small bump field, only near the camera, none on rock
const SNOW_BUMP = `{ float dd2 = length(vViewPosition);
  if (dd2 < 170.0) {
    vec2 wp = vWP.xz;
    float hh = texture2D(detail, vec2(wp.x * 0.028 + wp.y * 0.01, wp.y * 0.11 - wp.x * 0.02)).r * 0.7 + texture2D(detail, wp * 0.14).r * 0.3;
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
    float hx = dFdx(hh), hy = dFdy(hh);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
    vec3 grad = sign(det) * (hx * r1 + hy * r2);
    float st = 0.55 * smoothstep(150.0, 12.0, dd2) * (1.0 - sparkleRk) * (1.0 - smoothstep(0.03, 0.09, fwidth(hh)));
    normal = normalize(abs(det) * normal - grad * st);
  } }`;
// rock on steep ground: ribs and snow-filled couloirs run down the fall line, ledges hold snow
const ROCK_GLSL = (bias, ribExpr) => `
      float rn = texture2D(detail, vWP.xz * 0.011).r * 0.6 + texture2D(detail, vWP.xz * 0.043).r * 0.4;
      float rib = ${ribExpr};
      float thr = ${bias} + (rn - 0.5) * 12.0 + (rib - 0.5) * 22.0;
      float rk = smoothstep(thr - 3.0, thr + 3.0, vSlp + (texture2D(detail, vWP.xz * 0.034).r - 0.5) * 6.0);
      float strata = texture2D(detail, vec2(vWP.y * 0.021 + rn * 0.3, (vWP.x + vWP.z) * 0.0016)).r;
      vec3 rock = mix(vec3(0.06, 0.058, 0.058), vec3(0.17, 0.162, 0.155), smoothstep(0.15, 0.95, strata)) * (0.72 + rn * 0.5);
      rock *= 0.72 + smoothstep(0.3, 0.75, rib) * 0.4;
      rock = mix(rock, vec3(0.13, 0.115, 0.095), smoothstep(0.62, 0.8, rn) * 0.25);
      rk *= 1.0 - uFresh * smoothstep(58.0, 38.0, vSlp) * (0.55 + 0.35 * smoothstep(0.35, 0.7, rib));  // new snow plasters all but the steepest faces
      diffuseColor.rgb = mix(diffuseColor.rgb, rock, rk * 0.96);`;
// smooth (B-spline) sampling from four bilinear taps, so the coarse rib texture has no texel edges
const BICUBIC_GLSL = `vec4 cubicW(float v){ vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v; vec4 s = n * n * n; float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x; return vec4(x, y, z, 6.0 - x - y - z) / 6.0; }
float texBicubic(sampler2D t, vec2 uv, vec2 ts){ uv = uv * ts - 0.5; vec2 f = fract(uv); uv -= f; vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = uv.xxyy + vec2(-0.5, 1.5).xyxy, s = vec4(xc.xz + xc.yw, yc.xz + yc.yw), o = c + vec4(xc.yw, yc.yw) / s; o /= ts.xxyy;
  float a = texture2D(t, o.xz).r, b = texture2D(t, o.yz).r, cc = texture2D(t, o.xw).r, d = texture2D(t, o.yw).r; float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(d, cc, sx), mix(b, a, sx), sy); }
`;
// rough rock faces catch the light
const ROCK_BUMP = `if (sparkleRk > 0.02) {
    float dd3 = length(vViewPosition);
    float hh = texture2D(detail, vWP.xz * 0.016).r * 0.6 + texture2D(detail, vec2(vWP.y * 0.024, (vWP.x - vWP.z) * 0.018)).r * 0.4;
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
    float hx = dFdx(hh), hy = dFdy(hh);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
    vec3 grad = sign(det) * (hx * r1 + hy * r2);
    float st = 1.6 * sparkleRk * smoothstep(1400.0, 200.0, dd3) * (1.0 - smoothstep(0.04, 0.12, fwidth(hh)));
    normal = normalize(abs(det) * normal - grad * st);
  }`;
const UNIT = {};
function initUnits() {
  UNIT.box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  UNIT.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8).toNonIndexed();
  UNIT.cyl5 = new THREE.CylinderGeometry(0.5, 0.5, 1, 5).toNonIndexed();
  UNIT.sph = new THREE.SphereGeometry(0.5, 8, 6).toNonIndexed();
  UNIT.torus = new THREE.TorusGeometry(1, 0.08, 6, 20).toNonIndexed();
  UNIT.cone = new THREE.ConeGeometry(0.5, 1, 9).toNonIndexed();
  { const A = [-.5, 0, -.5], B = [.5, 0, -.5], C = [.5, 0, .5], D = [-.5, 0, .5], E = [-.5, 1, .5], F = [.5, 1, .5];
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute([A, B, C, A, C, D, D, C, F, D, F, E, A, E, F, A, F, B, A, D, E, B, F, C].flat(), 3)); w.computeVertexNormals(); UNIT.wedge = w; }
  const p = new THREE.BufferGeometry();
  // gable prism: base [-.5,.5]^2 at y=0, ridge along x at y=1
  const v = [-.5, 0, .5, .5, 0, .5, .5, 1, 0, -.5, 0, .5, .5, 1, 0, -.5, 1, 0, .5, 0, -.5, -.5, 0, -.5, -.5, 1, 0, .5, 0, -.5, -.5, 1, 0, .5, 1, 0, -.5, 0, -.5, -.5, 0, .5, -.5, 1, 0, .5, 0, .5, .5, 0, -.5, .5, 1, 0];
  p.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); p.computeVertexNormals();
  UNIT.prism = p;
}
class GB {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(g, m, col) {
    const P = g.attributes.position, N = g.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m);
    const c = typeof col === 'string' ? LC(col) : col;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(m); this.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.n.push(_v.x, _v.y, _v.z);
      this.c.push(c.r, c.g, c.b);
    }
    return this;
  }
  put(u, w, h, d, x, y, z, col, ry = 0, rx = 0, rz = 0) { _m.compose(_v2.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(w, h, d)); return this.add(UNIT[u], _m, col); }
  box(w, h, d, x, y, z, col, ry, rx, rz) { return this.put('box', w, h, d, x, y + h / 2, z, col, ry, rx, rz); }
  cyl(r, h, x, y, z, col, rx = 0, rz = 0, ry = 0) { return this.put('cyl', r * 2, h, r * 2, x, y, z, col, ry, rx, rz); }
  beam(a, b, t, col) { // box between two local points
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 0.01;
    _v3.set(dx / l, dy / l, dz / l); _q.setFromUnitVectors(_v2.set(0, 1, 0), _v3);
    _m.compose(_v2.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(t, l, t)); return this.add(UNIT.box, _m, col);
  }
  roof(w, h, d, x, y, z, col, ry = 0) { _m.compose(_v2.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(w, h, d)); return this.add(UNIT.prism, _m, col); }
  get empty() { return !this.p.length; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeBoundingSphere(); return g; }
  mesh(mat, shadow = true) { const m = new THREE.Mesh(this.geo(), mat || R.matV); m.castShadow = shadow; m.receiveShadow = true; return m; }
}

// ---------- ribbons: screen-space width lines ----------
const RIB_VS = `uniform vec2 res; uniform float px; uniform float lift;
attribute vec3 prv; attribute vec3 nxt; attribute float side; attribute vec3 color; attribute float dist;
varying vec3 vC; varying float vD;
vec4 clipOf(vec3 p){ vec4 mv = modelViewMatrix * vec4(p, 1.0); mv.xyz *= (1.0 - lift); return projectionMatrix * mv; }
void main(){
  vC = color; vD = dist;
  vec4 c = clipOf(position), a = clipOf(prv), b = clipOf(nxt);
  vec2 d = (b.xy / max(b.w, 1e-3) - a.xy / max(a.w, 1e-3)) * res; float l = length(d); d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
  c.xy += vec2(-d.y, d.x) * side * px / res * 2.0 * c.w;
  gl_Position = c;
}`;
const RIB_FS = `uniform float opacity; uniform float dash; varying vec3 vC; varying float vD;
void main(){ if (dash > 0.0 && fract(vD / dash) > 0.58) discard; gl_FragColor = vec4(vC, opacity); }`;
function ribbonGeo(pts, cols) { // pts: [[x,y,z] world]
  const n = pts.length, P = new Float32Array(n * 6), Pv = new Float32Array(n * 6), Nx = new Float32Array(n * 6), S = new Float32Array(n * 2), C = new Float32Array(n * 6), D = new Float32Array(n * 2);
  const w = pts.map(p => [p[0] - OX, p[2] - H0, p[1] - OZ]);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = w[Math.max(0, i - 1)], b = w[Math.min(n - 1, i + 1)], p = w[i];
    if (i) acc += Math.hypot(p[0] - w[i - 1][0], p[1] - w[i - 1][1], p[2] - w[i - 1][2]);
    const c = Array.isArray(cols) ? cols[i] : cols;
    for (let k = 0; k < 2; k++) {
      const o = (i * 2 + k) * 3;
      P.set(p, o); Pv.set(a, o); Nx.set(b, o); C[o] = c.r; C[o + 1] = c.g; C[o + 2] = c.b;
      S[i * 2 + k] = k ? 1 : -1; D[i * 2 + k] = acc;
    }
  }
  const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('prv', new THREE.BufferAttribute(Pv, 3)); g.setAttribute('nxt', new THREE.BufferAttribute(Nx, 3));
  g.setAttribute('side', new THREE.BufferAttribute(S, 1)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('dist', new THREE.BufferAttribute(D, 1));
  g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return g;
}
function ribbon(pts, col, o = {}) {
  if (pts.length < 2) return null;
  const cols = Array.isArray(col) ? col.map(c => new THREE.Color(c)) : new THREE.Color(col);
  const mat = new THREE.ShaderMaterial({
    uniforms: { res: R.resU, px: { value: o.px || 1.5 }, lift: { value: o.lift ?? 0.004 }, opacity: { value: o.opacity ?? 1 }, dash: { value: o.dash || 0 } },
    vertexShader: RIB_VS, fragmentShader: RIB_FS, transparent: true, depthWrite: false, depthTest: o.depthTest !== false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(ribbonGeo(pts, cols), mat); m.renderOrder = o.order ?? 2; m.frustumCulled = false;
  return m;
}
const groundPts = (pts, dz = 0.8) => pts.map(p => [p[0], p[1], hAt(p[0], p[1]) + dz]);
function circlePts(x, y, r, dz = 1, n = 48) { const a = []; for (let i = 0; i <= n; i++) { const t = i / n * PI * 2, px = x + Math.cos(t) * r, py = y + Math.sin(t) * r; a.push([px, py, hAt(px, py) + dz]); } return a; }
function rectPts(x0, y0, x1, y1, z) { const a = [], seg = (ax, ay, bx, by) => { const n = Math.max(2, Math.ceil(hyp(bx - ax, by - ay) / 6)); for (let i = 0; i < n; i++) { const t = i / n, x = lerp(ax, bx, t), y = lerp(ay, by, t); a.push([x, y, z === undefined ? hAt(x, y) + 0.6 : z]); } }; seg(x0, y0, x1, y0); seg(x1, y0, x1, y1); seg(x1, y1, x0, y1); seg(x0, y1, x0, y0); a.push(a[0]); return a; }

function disposeObj(o) {
  if (!o) return;
  o.traverse(c => { if (c.geometry && !c.geometry.userData.shared) c.geometry.dispose(); if (c.material && !c.material.userData.shared) { if (Array.isArray(c.material)) c.material.forEach(m => m.dispose()); else c.material.dispose(); } });
  if (o.parent) o.parent.remove(o);
}

// ---------- init ----------
function initRenderer() {
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: !IS_MOBILE || window.devicePixelRatio < 2, powerPreference: 'high-performance' });
  r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  R.r = r;
  R.scene = new THREE.Scene();
  R.cam = new THREE.PerspectiveCamera(40, 1, 2, 60000);
  R.fog = new THREE.Fog(0xcfe0ee, 3000, 14000); R.scene.fog = R.fog;
  R.resU = { value: new THREE.Vector2(1, 1) };
  R.sun = new THREE.DirectionalLight(0xffffff, 2.2);
  R.sun.castShadow = true; const sm = IS_MOBILE ? 1024 : 2048; R.sun.shadow.mapSize.set(sm, sm);
  R.sun.shadow.bias = -0.0004; R.sun.shadow.normalBias = 0.6;
  R.scene.add(R.sun, R.sun.target);
  R.hemi = new THREE.HemisphereLight(0xc6dcff, 0x8a8070, 0.65); R.scene.add(R.hemi);
  initUnits();
  const mk = (m) => { m.userData.shared = true; return m; };
  R.matV = mk(new THREE.MeshLambertMaterial({ vertexColors: true }));
  R.matSk = mk(new THREE.MeshLambertMaterial({ vertexColors: true }));
  R.winMat = mk(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color(1, 0.62, 0.3), emissiveIntensity: 0 }));
  R.ghostOk = mk(new THREE.MeshBasicMaterial({ color: 0x2a9d4b, transparent: true, opacity: 0.38, depthWrite: false }));
  R.ghostBad = mk(new THREE.MeshBasicMaterial({ color: 0xd7263d, transparent: true, opacity: 0.38, depthWrite: false }));
  R.beamMat = mk(new THREE.MeshBasicMaterial({ color: 0xfff6d0, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  // detail noise for terrain
  const dn = new Uint8Array(256 * 256 * 4), NR = makeNoise(mulberry32(5));
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const f = (x, y) => NR.fbm(x / 24, y / 24, 4);
    const u = i / 256, v = j / 256;
    const n = f(i, j) * (1 - u) * (1 - v) + f(i + 256, j) * u * (1 - v) + f(i, j + 256) * (1 - u) * v + f(i + 256, j + 256) * u * v;
    const b = clamp(128 + n * 260, 0, 255); dn.set([b, b, b, 255], (j * 256 + i) * 4);
  }
  R.detailTex = new THREE.DataTexture(dn, 256, 256, THREE.RGBAFormat); R.detailTex.wrapS = R.detailTex.wrapT = THREE.RepeatWrapping; R.detailTex.magFilter = THREE.LinearFilter; R.detailTex.minFilter = THREE.LinearMipmapLinearFilter; R.detailTex.generateMipmaps = true; R.detailTex.needsUpdate = true;
  R.forestTex = new THREE.DataTexture(new Uint8Array(GW * GH * 4), GW, GH, THREE.RGBAFormat); R.forestTex.magFilter = R.forestTex.minFilter = THREE.LinearFilter;
  R.ribTex = new THREE.DataTexture(new Uint8Array(RIBW * RIBH * 4), RIBW, RIBH, THREE.RGBAFormat); R.ribTex.magFilter = THREE.LinearFilter; R.ribTex.minFilter = THREE.LinearMipmapLinearFilter; R.ribTex.generateMipmaps = true;
  R.terrTex = new THREE.CanvasTexture(texC); R.terrTex.flipY = false; R.terrTex.encoding = THREE.sRGBEncoding; R.terrTex.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  R.terrMat = mk(new THREE.MeshStandardMaterial({ map: R.terrTex, roughness: 0.88, metalness: 0 }));
  R.terrMat.extensions = { derivatives: true };
  R.terrU = { uSlope: { value: 0 }, uBrush: { value: new THREE.Vector4(0, 0, 0, 0) }, uBrushCol: { value: new THREE.Color(1, 0.72, 0.15) } };
  R.terrMat.onBeforeCompile = sh => {
    sh.uniforms.detail = { value: R.detailTex }; sh.uniforms.forestTex = { value: R.forestTex }; sh.uniforms.ribTex = { value: R.ribTex };
    Object.assign(sh.uniforms, R.terrU); sh.uniforms.uFresh = R.freshU;
    sh.vertexShader = 'attribute float slp;\nvarying float vSlp;\nvarying vec3 vWP;\nvarying vec3 vNw;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vSlp = slp; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vNw = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', `{ float dd = distance(cameraPosition, vWP);
        if (dd < 380.0) {
          vec2 cell = floor(vWP.xz * 2.6);
          float hsh = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 V = normalize(cameraPosition - vWP);
          float tw = fract(hsh * 37.0 + dot(V, vec3(5.3, 3.1, 7.7)) * 2.0);
          float lum = dot(reflectedLight.directDiffuse, vec3(0.33));
          float sp = step(0.986, hsh) * smoothstep(0.7, 1.0, tw) * smoothstep(380.0, 50.0, dd) * (1.0 - sparkleRk) * smoothstep(0.12, 0.45, lum);
          reflectedLight.directSpecular += vec3(sp * 3.0);
        } }
      #include <aomap_fragment>`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + SNOW_BUMP + ROCK_BUMP);
    sh.fragmentShader = BICUBIC_GLSL + 'float sparkleRk = 0.0;\nuniform float uFresh;\nuniform sampler2D detail;\nuniform sampler2D forestTex;\nuniform sampler2D ribTex;\nuniform float uSlope;\nuniform vec4 uBrush;\nuniform vec3 uBrushCol;\nvarying float vSlp;\nvarying vec3 vWP;\nvarying vec3 vNw;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float dn = texture2D(detail, vWP.xz * 0.0045).r * 0.5 + texture2D(detail, vWP.xz * 0.031).r * 0.5;
      diffuseColor.rgb *= 0.9 + dn * 0.18;
      ${ROCK_GLSL('40.0', 'texBicubic(ribTex, vUv, vec2(' + RIBW + '.0, ' + RIBH + '.0))')}
      if (uSlope > 0.0) {
        float s = vSlp;
        vec3 c = s < 14.0 ? vec3(0.02, 0.36, 0.06) : s < 22.0 ? vec3(0.01, 0.12, 0.62) : s < 31.0 ? vec3(0.006, 0.006, 0.008) : s < 45.0 ? vec3(0.62, 0.02, 0.03) : vec3(0.22, 0.0, 0.12);
        float fs = fwidth(s) * 1.2 + 0.02;
        float e = min(min(abs(s - 14.0), abs(s - 22.0)), min(abs(s - 31.0), abs(s - 45.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, c, (s >= 22.0 && s < 31.0 ? 0.86 : 0.72) * uSlope);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), (1.0 - smoothstep(0.0, fs, e)) * 0.8 * uSlope);
        float hc = (vWP.y + 6000.0) / 25.0, fh = fwidth(hc) * 1.1 + 0.001;
        float cl = 1.0 - smoothstep(0.0, fh, abs(fract(hc + 0.5) - 0.5));
        diffuseColor.rgb *= 1.0 - cl * 0.35 * uSlope;
      }
      sparkleRk = rk;
      { // from a distance, dense forest reads as canopy rather than individual trees over snow
        float fdn = texture2D(forestTex, vUv).r, dc = distance(cameraPosition, vWP);
        vec3 canopy = vec3(0.05, 0.078, 0.066) * (0.8 + dn * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, canopy, smoothstep(0.3, 0.95, fdn) * smoothstep(140.0, 900.0, dc) * 0.88);
      }
      if (uBrush.w > 0.0) {
        float d = length(vWP.xz - uBrush.xy), fw = fwidth(d) * 1.6 + 0.25;
        float ring = 1.0 - smoothstep(0.0, fw, abs(d - uBrush.z));
        diffuseColor.rgb = mix(diffuseColor.rgb, uBrushCol, max(ring * 0.95, (1.0 - smoothstep(0.0, uBrush.z, d)) * 0.16 * uBrush.w));
      }`);
  };
  buildSky();
  initParticles();
  initWeather();
  initSkierMeshes(); initSeatMeshes();
  R.objRoot = new THREE.Group(); R.scene.add(R.objRoot);
  R.hlRoot = new THREE.Group(); R.scene.add(R.hlRoot);
  R.prevRoot = new THREE.Group(); R.scene.add(R.prevRoot);
  R.frustum = new THREE.Frustum(); R.projScreen = new THREE.Matrix4();
  R.ray = new THREE.Raycaster();
}
function resize() {
  dpr = Math.min(IS_MOBILE ? 1.5 : 2, window.devicePixelRatio || 1);
  VWp = cv.clientWidth; VHp = cv.clientHeight;
  if (!R.r) return;
  R.r.setPixelRatio(dpr); R.r.setSize(VWp, VHp, false);
  R.cam.aspect = VWp / Math.max(1, VHp); R.cam.updateProjectionMatrix();
  R.resU.value.set(VWp, VHp);
}

// ---------- world (terrain, trees, surroundings) ----------
// rock ribs and couloirs: noise smeared down the fall line (line-integral convolution)
const RIBW = 1024, RIBH = 768;
function makeRibTex() {
  const D = new Float32Array(VW * VH * 2);
  for (let j = 0; j < VH; j++) for (let i = 0; i < VW; i++) {
    const k = j * VW + i, a = HT[j * VW + Math.max(0, i - 1)], b = HT[j * VW + Math.min(VW - 1, i + 1)], c = HT[Math.max(0, j - 1) * VW + i], d = HT[Math.min(VH - 1, j + 1) * VW + i];
    let gx = a - b, gy = c - d; const m = Math.hypot(gx, gy) || 1; D[k * 2] = gx / m; D[k * 2 + 1] = gy / m;
  }
  const NW = 1024, nz = new Float32Array(NW * NW), rnd = mulberry32(77);
  for (let k = 0; k < nz.length; k++) nz[k] = rnd();
  const noise = (x, y) => { // value noise on a 3.2 m lattice
    x /= 3.2; y /= 3.2; const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const a = nz[(j & 1023) * NW + (i & 1023)], b = nz[(j & 1023) * NW + ((i + 1) & 1023)], c = nz[((j + 1) & 1023) * NW + (i & 1023)], d = nz[((j + 1) & 1023) * NW + ((i + 1) & 1023)];
    return (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv;
  };
  const out = R.ribTex.image.data, sx = WM / RIBW, sy = HM / RIBH, ST = 3.5, N = 9;
  for (let py = 0; py < RIBH; py++) for (let px = 0; px < RIBW; px++) {
    let acc = 0, w = 0;
    for (const dir of [1, -1]) {
      let x = (px + 0.5) * sx, y = (py + 0.5) * sy;
      for (let s = dir > 0 ? 0 : 1; s < N; s++) {
        const i = clamp(Math.round(x / HC), 0, VW - 1), j = clamp(Math.round(y / HC), 0, VH - 1), k = (j * VW + i) * 2;
        if (s > 0 || dir > 0) { const ww = 1 - s / N; acc += noise(x, y) * ww; w += ww; }
        x += D[k] * ST * dir; y += D[k + 1] * ST * dir;
      }
    }
    const v = clamp(0.5 + (acc / w - 0.5) * 3.2, 0, 1) * 255;
    const o = (py * RIBW + px) * 4; out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255;
  }
  R.ribTex.needsUpdate = true;
}
function buildWorld() {
  makeRibTex();
  if (R.world) { disposeObj(R.world); }
  for (const [, e] of R.objs) disposeObj(e.g);
  R.objs.clear();
  R.world = new THREE.Group(); R.scene.add(R.world);
  // main terrain
  const n = VW * VH, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), sl = new Float32Array(n);
  for (let j = 0; j < VH; j++) for (let i = 0; i < VW; i++) { const k = j * VW + i; pos[k * 3] = i * HC - OX; pos[k * 3 + 1] = HT[k] - H0; pos[k * 3 + 2] = j * HC - OZ; uv[k * 2] = i / HGW; uv[k * 2 + 1] = j / HGH; }
  const idx = new Uint32Array(HGW * HGH * 6); let q = 0;
  for (let j = 0; j < HGH; j++) for (let i = 0; i < HGW; i++) { const a = j * VW + i, b = a + 1, c = a + VW, d = c + 1; if ((i + j) & 1) { idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; } else { idx[q++] = a; idx[q++] = c; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('slp', new THREE.BufferAttribute(sl, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  R.tGeo = g; terrainNormals(0, VW - 1, 0, VH - 1); g.computeBoundingSphere();
  R.terrain = new THREE.Mesh(g, R.terrMat); R.terrain.receiveShadow = true; R.terrain.castShadow = true; R.world.add(R.terrain);
  terrainDirty = null;
  buildTrees();
  buildOuter();
  texDirty = true;
}
function terrainNormals(i0, i1, j0, j1) {
  const P = R.tGeo.attributes.position.array, N = R.tGeo.attributes.normal.array, S = R.tGeo.attributes.slp.array;
  for (let j = Math.max(0, j0); j <= Math.min(VH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(VW - 1, i1); i++) {
    const k = j * VW + i; P[k * 3 + 1] = HT[k] - H0; S[k] = SLP[k];
    const il = Math.max(0, i - 1), ir = Math.min(VW - 1, i + 1), ju = Math.max(0, j - 1), jd = Math.min(VH - 1, j + 1);
    const gx = (HT[j * VW + ir] - HT[j * VW + il]) / ((ir - il) * HC), gz = (HT[jd * VW + i] - HT[ju * VW + i]) / ((jd - ju) * HC);
    const l = Math.hypot(gx, 1, gz); N[k * 3] = -gx / l; N[k * 3 + 1] = 1 / l; N[k * 3 + 2] = -gz / l;
  }
  R.tGeo.attributes.position.needsUpdate = true; R.tGeo.attributes.normal.needsUpdate = true; R.tGeo.attributes.slp.needsUpdate = true;
}
// the world beyond the ski area: neighbouring peaks to the east and west, a higher range behind the summit,
// the valley floor running on past the base, and mountains rising again across the valley
function outerH(x, y) {
  const cx = clamp(x, 0, WM), cy = clamp(y, 0, HM), he = hAt(cx, cy), d = hyp(x - cx, y - cy);
  if (d <= 0) return he;
  if (SITE) { // the real country around the map, eased into the map's own edge
    const b = smoothstep(0, 500, d);
    return siteOuter(SITE, x, y) + (he - siteOuter(SITE, cx, cy)) * (1 - b) - smoothstep(0, 300, d) * 3;
  }
  const ex = x < 0 ? -x : x > WM ? x - WM : 0, north = smoothstep(-200, -4000, y);
  const valley = smoothstep(HM * 0.8, HM * 0.92, y) * (1 - smoothstep(HM + 900, HM + 2600, y));
  const far = Math.max(smoothstep(0, 1300, ex), smoothstep(0, 1100, -y), smoothstep(HM + 1300, HM + 3800, y));
  const r = NZ.ridged(x / 2200 + 41, y / 2200 + 17, 5), f = NZ.fbm(x / 1000 + 3, y / 1000 - 9, 4);
  const mt = Math.pow(r, 1.6) * (820 + 520 * north) + f * 220 + north * 260;
  const base = lerp(he, H0 + 40 + (1 - valley) * 260, smoothstep(0, 2200, d));
  return base + far * Math.max(0, mt) * (1 - valley * 0.9) - smoothstep(0, 300, d) * 3;
}
function axisSteps(lo, hi, len) { // fine steps over the map, growing outward
  const a = [];
  for (let v = 0; v <= len; v += 75) a.push(v);
  let st = 60, v = 0; while (v > lo) { st *= 1.025; v -= st; a.unshift(v); }
  st = 60; v = len; while (v < hi) { st *= 1.025; v += st; a.push(v); }
  return a;
}
// forest density on the outer slopes, on the same terms as the map's own forest
function outerForest(x, y, h, sl) { return forestRule(x, y, h, sl, 0); }
function outerSlope(x, y) { const e = 6; return Math.atan(hyp(outerH(x + e, y) - outerH(x - e, y), outerH(x, y + e) - outerH(x, y - e)) / (2 * e)) * DEG; }
function outerMaterial() {
  if (R.outerMat) return R.outerMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  m.onBeforeCompile = sh => {
    sh.uniforms.detail = { value: R.detailTex }; sh.uniforms.uFresh = R.freshU;
    sh.vertexShader = 'attribute float slp;\nattribute float fo;\nvarying float vSlp;\nvarying float vFo;\nvarying vec3 vWP;\nvarying vec3 vNw;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vSlp = slp; vFo = fo; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vNw = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = 'uniform float uFresh;\nuniform sampler2D detail;\nvarying float vSlp;\nvarying float vFo;\nvarying vec3 vWP;\nvarying vec3 vNw;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float dn = texture2D(detail, vWP.xz * 0.0045).r * 0.5 + texture2D(detail, vWP.xz * 0.031).r * 0.5;
      { // the same forest shading the map's own ground gets: shaded snow under the trees, canopy from afar
        float dc = distance(cameraPosition, vWP), fd = min(1.0, vFo * 1.77);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.117, 0.175, 0.202), min(0.85, fd * 0.85) * smoothstep(120.0, 700.0, dc));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.078, 0.066) * (0.8 + dn * 0.5), smoothstep(0.3, 0.95, fd) * smoothstep(140.0, 900.0, dc) * 0.88); }
      diffuseColor.rgb *= 0.9 + dn * 0.18;
      ${ROCK_GLSL('36.0', 'texture2D(detail, vWP.xz * 0.021).r')}`);
  };
  m.userData.shared = true;
  cloudify(m);
  return R.outerMat = m;
}
function buildOuter() {
  const xs = axisSteps(-17000, WM + 17000, WM), ys = axisSteps(-19000, HM + 15000, HM), nx = xs.length, ny = ys.length;
  const P = new Float32Array(nx * ny * 3), C = new Float32Array(nx * ny * 3), H = new Float32Array(nx * ny), S = new Float32Array(nx * ny), F = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = xs[i], y = ys[j]; let h = outerH(x, y); if (x > 2 && x < WM - 2 && y > 2 && y < HM - 2) h -= 40; H[j * nx + i] = h; }
  const snow = new THREE.Color(0.74, 0.8, 0.92), canopy = new THREE.Color(0.05, 0.078, 0.066);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], y = ys[j], k = j * nx + i, h = H[k];
    P[k * 3] = x - OX; P[k * 3 + 1] = h - H0; P[k * 3 + 2] = y - OZ;
    const il = Math.max(0, i - 1), ir = Math.min(nx - 1, i + 1), ju = Math.max(0, j - 1), jd = Math.min(ny - 1, j + 1);
    const sl = Math.atan(hyp((H[j * nx + ir] - H[j * nx + il]) / (xs[ir] - xs[il]), (H[jd * nx + i] - H[ju * nx + i]) / (ys[jd] - ys[ju]))) * DEG;
    S[k] = sl; F[k] = outerForest(x, y, h, sl);
    _c.copy(snow);
    C[k * 3] = _c.r; C[k * 3 + 1] = _c.g; C[k * 3 + 2] = _c.b;
  }
  // soften the canopy edge so single coarse vertices do not show as diamonds
  for (let pass = 0; pass < 2; pass++) { const t = new Float32Array(F); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; F[k] = t[k] * 0.4 + (t[k - 1] + t[k + 1] + t[k - nx] + t[k + nx]) * 0.15; } }
  const idx = new Uint32Array((nx - 1) * (ny - 1) * 6); let q = 0;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('slp', new THREE.BufferAttribute(S, 1)); g.setAttribute('fo', new THREE.BufferAttribute(F, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, outerMaterial()); m.receiveShadow = true; R.world.add(m);
  // forest on the near outer slopes so the map has no edge
  // height of the rendered outer mesh (same triangle split), so trees sit on it exactly
  const bs = (arr, v) => { let lo = 0, hi = arr.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return lo; };
  const meshH = (x, y) => {
    const i = bs(xs, x), j = bs(ys, y), u = (x - xs[i]) / (xs[i + 1] - xs[i]), v = (y - ys[j]) / (ys[j + 1] - ys[j]);
    const a = H[j * nx + i], b = H[j * nx + i + 1], c = H[(j + 1) * nx + i], d = H[(j + 1) * nx + i + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
  const spots = [], rng = mulberry32(worldSeed ^ 0x51f0);
  // a band of forest just beyond the edge, as dense as the map's own, so the map has no visible border
  const band = 240, cap = IS_MOBILE ? 16000 : 34000;
  for (let y = -band; y < HM + band && spots.length < cap; y += CELL) for (let x = -band; x < WM + band && spots.length < cap; x += CELL) {
    if (x > -CELL && x < WM && y > -CELL && y < HM) { x = WM - CELL; continue; }
    const cx = x + CELL / 2, cy = y + CELL / 2, ex = Math.max(-cx, cx - WM, -cy, cy - HM, 0);
    const d = forestRule(cx, cy, outerH(cx, cy), outerSlope(cx, cy), 0) * (1 - smoothstep(band * 0.5, band, ex) * 0.7);
    const c = Math.floor(d * 3.9 + rng());
    for (let k = 0; k < c; k++) { const tx = x + rng() * CELL, ty = y + rng() * CELL; spots.push([tx, ty, meshH(tx, ty), 0.72 + rng() * 0.65]); }
  }
  // the band near the map is drawn like the map's own forest: detailed trees up close, chunked and culled
  R.outerChunks = [];
  const groups = new Map();
  for (const sp of spots) { const key = Math.floor(sp[0] / TCH) + ',' + Math.floor(sp[1] / TCH); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(sp); }
  for (const [key, L] of groups) {
    const [ci, cj] = key.split(',').map(Number), n = L.length, cx = (ci + 0.5) * TCH, cy = (cj + 0.5) * TCH;
    const hi = new THREE.InstancedMesh(R.treeHi, R.treeMat, n), lo = new THREE.InstancedMesh(R.treeLo, R.treeMat, n);
    hi.castShadow = true; hi.receiveShadow = true; hi.frustumCulled = lo.frustumCulled = false;
    L.forEach((p, i) => { const v = rng(), s = p[3] * 1.3, [wd, hm] = treeForm(v);
      _m.compose(W3(p[0], p[1], p[2] - 0.6, _v2), _q.setFromAxisAngle(_v3.set(0, 1, 0), rng() * 6.283), _s.set(s * wd, s * hm * (0.88 + v * 0.35), s * wd));
      hi.setMatrixAt(i, _m); lo.setMatrixAt(i, _m); treeTint(v, p[2]); hi.setColorAt(i, _c); lo.setColorAt(i, _c); });
    hi.count = lo.count = 0;
    const center = W3(cx, cy, meshH(cx, cy));
    R.world.add(hi, lo); R.outerChunks.push({ n, hi, lo, center, sphere: new THREE.Sphere(center.clone(), TCH * 0.75 + 160) });
  }
  spots.length = 0;
  // sparser stands further out
  const want = spots.length + (IS_MOBILE ? 4000 : 9000);
  for (let k = 0; k < want * 5 && spots.length < want; k++) {
    const x = -2600 + rng() * (WM + 5200), y = -2600 + rng() * (HM + 4800);
    if (x > -band && x < WM + band && y > -band && y < HM + band) continue;
    const ex = Math.max(-x, x - WM, -y, y - HM, 0);
    if (rng() > 0.7 * (1 - smoothstep(800, 2600, ex) * 0.7)) continue;
    const h = outerH(x, y), fo = outerForest(x, y, h, outerSlope(x, y));
    if (rng() > fo) continue;
    spots.push([x, y, meshH(x, y), 1.1 + rng() * 0.7]);
  }
  const om = new THREE.InstancedMesh(R.treeLo || treeGeo(false), R.treeMat || new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, spots.length));
  spots.forEach((p, i) => { const s = p[3] * 1.3; _m.compose(W3(p[0], p[1], p[2] - 0.8, _v2), _q.setFromAxisAngle(_v3.set(0, 1, 0), rng() * 6), _s.set(s * (0.75 + rng() * 0.4), s, s * (0.75 + rng() * 0.4))); om.setMatrixAt(i, _m); });
  spots.forEach((p, i) => { treeTint(rng(), p[2]); om.setColorAt(i, _c); });
  om.count = spots.length; om.frustumCulled = false; R.world.add(om);
}

// ---------- trees ----------
// conifer: layered, drooping, spiky branch tiers with snow resting on their tops
function treeGeo(hi) {
  const b = new GB(), dark = LC('#11301f'), mid = LC('#1e4732'), tip = LC('#2f5d42'), RN = mulberry32(hi ? 11 : 12), sw = [];
  const tier = (r, h, y, n, snowAmt, under = true) => {
    // a spiky skirt: apex at the top, a ring of drooping branch tips at the bottom
    const ap = [0, y + h, 0], ring = [];
    for (let k = 0; k < n * 2; k++) {
      const a = k / (n * 2) * PI * 2 + RN() * 0.2, spike = k % 2 === 0;
      const rr = r * (spike ? 1 : 0.62), yy = y + (spike ? -h * 0.08 : h * 0.12);
      ring.push([Math.cos(a) * rr, yy, Math.sin(a) * rr, spike]);
    }
    for (let k = 0; k < ring.length; k++) {
      const A = ring[k], B = ring[(k + 1) % ring.length];
      for (const [p, isTop] of [[ap, true], [B, false], [A, false]]) {
        b.p.push(p[0], p[1], p[2]);
        const rx = isTop ? (A[0] + B[0]) / 2 : p[0], rz = isTop ? (A[2] + B[2]) / 2 : p[2], l = hyp(rx, rz) || 1;
        _v.set(rx / l * 0.75, 0.66, rz / l * 0.75).normalize(); b.n.push(_v.x, _v.y, _v.z);
        if (isTop) { _c.copy(dark); sw.push(0.2 + snowAmt * 0.55 + RN() * 0.2); }
        else { _c.copy(p[3] ? tip : mid); sw.push(p[3] ? 0.15 + RN() * 0.85 : RN() * 0.55); }
        b.c.push(_c.r, _c.g, _c.b);
      }
    }
    // underside, darker, so branch tiers read as separate layers
    if (under) for (let k = 0; k < ring.length; k++) {
      const A = ring[k], B = ring[(k + 1) % ring.length], cy = y + h * 0.18;
      for (const p of [[0, cy, 0], A, B]) { b.p.push(p[0], p[1], p[2]); b.n.push(0, -1, 0); _c.copy(dark).multiplyScalar(0.7); b.c.push(_c.r, _c.g, _c.b); sw.push(0); }
    }
  };
  if (hi) {
    b.put('cyl5', 0.42, 2.6, 0.42, 0, 1.3, 0, '#3f2c20'); for (let k = sw.length; k < b.p.length / 3; k++) sw.push(0);
    const T = [[3.0, 2.8, 1.2], [2.5, 2.7, 3.0], [1.95, 2.6, 4.7], [1.35, 2.4, 6.2], [0.8, 2.2, 7.5]];
    T.forEach(([r, h, y], i) => tier(r, h, y, i < 2 ? 6 : 5, 0.3 + i * 0.1, i < 3));
  } else {
    tier(2.6, 9.2, 0.9, 4, 0.5, false);
  }
  const g = b.geo(); g.setAttribute('snw', new THREE.Float32BufferAttribute(sw, 1)); g.userData.shared = true; return g;
}
function buildTrees() {
  if (!R.treeHi) {
    R.treeHi = treeGeo(true); R.treeLo = treeGeo(false); R.treeMat = new THREE.MeshLambertMaterial({ vertexColors: true }); R.treeMat.userData.shared = true;
    // instance colour carries (hue, brightness, snow load): each tree holds its own amount of snow
    R.swayU = { value: new THREE.Vector3() };
    R.treeMat.onBeforeCompile = sh => {
      sh.uniforms.uSway = R.swayU; sh.uniforms.uFresh = R.freshU;
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        { // bend with the wind: the crown moves most, every tree a little out of step
          mat3 im = mat3(instanceMatrix); vec3 W = vec3(uSway.x, 0.0, uSway.y);
          vec3 lw = vec3(dot(im[0], W), dot(im[1], W), dot(im[2], W)) / max(1e-3, dot(im[0], im[0]));
          float ph = instanceMatrix[3].x * 0.05 + instanceMatrix[3].z * 0.037, hh = max(0.0, position.y);
          transformed.xz += lw.xz * hh * hh * 0.0055 * (0.75 + 0.25 * sin(uSway.z * 1.7 + ph) + 0.12 * sin(uSway.z * 4.3 + ph * 2.0)); }
        #endif`);
      sh.vertexShader = 'attribute float snw;\nuniform vec3 uSway;\nuniform float uFresh;\n' + sh.vertexShader.replace('#include <color_vertex>', `vColor = color.xyz;
        #ifdef USE_INSTANCING_COLOR
        { vec3 tint = mix(vec3(0.84, 1.0, 1.0), vec3(1.1, 1.02, 0.78), instanceColor.r) * instanceColor.g;
          float ld = min(0.92, instanceColor.b + uFresh * 0.32);
          float sn = smoothstep(1.0 - ld - 0.07, 1.0 - ld + 0.07, snw);
          vec3 g = color.xyz * tint; g = mix(g, vec3(dot(g, vec3(0.3, 0.55, 0.15))), 0.18);
          vColor = mix(g, vec3(0.86, 0.9, 0.95), sn); }
        #endif`);
    };
    cloudify(R.treeMat, true);
  }
  R.chunks = [];
  const lists = Array.from({ length: TCW * TCHN }, () => []);
  for (const t of trees) lists[t.c].push(t);
  for (let c = 0; c < lists.length; c++) {
    const L = lists[c], n = Math.max(1, L.length);
    const hi = new THREE.InstancedMesh(R.treeHi, R.treeMat, n), lo = new THREE.InstancedMesh(R.treeLo, R.treeMat, n);
    hi.castShadow = true; hi.receiveShadow = true; lo.receiveShadow = false; lo.castShadow = false;
    hi.frustumCulled = lo.frustumCulled = false;
    for (const m of [hi, lo]) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    hi.count = lo.count = 0;
    const ci = c % TCW, cj = Math.floor(c / TCW), cx = (ci + 0.5) * TCH, cy = (cj + 0.5) * TCH;
    const ch = { list: L, cap: n, hi, lo, center: W3(cx, cy, hAt(clamp(cx, 0, WM - 1), clamp(cy, 0, HM - 1))), sphere: null };
    ch.sphere = new THREE.Sphere(ch.center.clone(), TCH * 0.75 + 120);
    R.world.add(hi, lo); R.chunks.push(ch);
  }
  for (let c = 0; c < R.chunks.length; c++) treeDirty.add(c);
  updateTreeChunks();
}
// encoded for the tree shader: r = hue (blue spruce .. yellow-green pine), g = brightness, b = snow load
function treeTint(v, h) {
  const load = clamp(0.04 + smoothstep(TL - 650, TL + 40, h) * 0.42 + ((v * 5.3) % 1) * 0.2, 0, 0.85);
  return _c.setRGB((v * 3.7) % 1, 0.78 + v * 0.36, load);
}
// subalpine fir: tall and narrow; spruce: broader
const treeForm = v => { const narrow = ((v * 13.7) % 1) < 0.35; return narrow ? [0.55 + ((v * 7.31) % 1) * 0.18, 1.12] : [0.78 + ((v * 7.31) % 1) * 0.42, 0.95]; };
function updateTreeChunks() {
  for (const c of treeDirty) {
    const ch = R.chunks[c]; if (!ch) continue;
    let k = 0;
    for (const t of ch.list) {
      if (!t.a) continue;
      const s = t.s * 1.3, [wd, hm] = treeForm(t.v), th = hAt(t.x, t.y);
      _m.compose(W3(t.x, t.y, th - 0.4, _v2), _q.setFromAxisAngle(_v3.set(0, 1, 0), t.r), _s.set(s * wd, s * hm * (0.88 + t.v * 0.35), s * wd));
      ch.hi.setMatrixAt(k, _m); ch.lo.setMatrixAt(k, _m);
      treeTint(t.v, th);
      ch.hi.setColorAt(k, _c); ch.lo.setColorAt(k, _c);
      k++;
    }
    ch.n = k;
    for (const m of [ch.hi, ch.lo]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  treeDirty.clear();
}
function cullTrees() {
  const cp = R.cam.position, hiD = IS_MOBILE ? 750 : 1050;
  for (const ch of R.chunks) {
    const vis = ch.n > 0 && R.frustum.intersectsSphere(ch.sphere);
    const d = cp.distanceTo(ch.center);
    const near = d < hiD;
    ch.hi.visible = vis && near; ch.lo.visible = vis && !near;
    ch.hi.count = ch.hi.visible ? ch.n : 0; ch.lo.count = ch.lo.visible ? ch.n : 0;
  }
  for (const ch of R.outerChunks || []) {
    const vis = R.frustum.intersectsSphere(ch.sphere), near = cp.distanceTo(ch.center) < hiD;
    ch.hi.visible = vis && near; ch.lo.visible = vis && !near;
    ch.hi.count = ch.hi.visible ? ch.n : 0; ch.lo.count = ch.lo.visible ? ch.n : 0;
  }
}

function toScreen(x, y, z) {
  W3(x, y, z, _v).project(R.cam);
  if (_v.z > 1 || _v.z < -1) return null;
  return [(_v.x + 1) / 2 * VWp, (1 - _v.y) / 2 * VHp, _v.z];
}
function screenRay(sx, sy) {
  R.ray.setFromCamera({ x: sx / VWp * 2 - 1, y: -(sy / VHp) * 2 + 1 }, R.cam);
  return R.ray.ray;
}
function screenToGround(sx, sy) {
  if (!R.cam) return null;
  const ray = screenRay(sx, sy), o = ray.origin, d = ray.direction;
  let t = 0, prev = null;
  const maxT = 30000;
  while (t < maxT) {
    const x = o.x + d.x * t + OX, y = o.z + d.z * t + OZ, h = o.y + d.y * t + H0;
    const inside = x >= 0 && x <= WM && y >= 0 && y <= HM;
    const gh = inside ? hAt(x, y) : outerH(x, y);
    if (h <= gh) {
      if (prev === null) return null;
      let a = prev, b = t;
      for (let k = 0; k < 18; k++) { const m = (a + b) / 2; const xm = o.x + d.x * m + OX, ym = o.z + d.z * m + OZ, hm = o.y + d.y * m + H0; if (hm <= hAt(clamp(xm, 0, WM), clamp(ym, 0, HM))) b = m; else a = m; }
      const xf = o.x + d.x * b + OX, yf = o.z + d.z * b + OZ;
      if (xf < 0 || xf > WM || yf < 0 || yf > HM) return null;
      return { x: xf, y: yf };
    }
    prev = t;
    t += Math.max(1.5, t * 0.006, (h - gh) * 0.35);
  }
  return null;
}

// ---------- particles ----------
const PMAX = 5000;
const PART_VS = `uniform float scale; attribute float size; attribute vec4 col; varying vec4 vC;
void main(){ vC = col; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.5, size * scale / -mv.z); }`;
const PART_FS = `uniform float soft; varying vec4 vC; void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p); if (d > 0.5) discard; float a = soft > 0.5 ? pow(1.0 - d * 2.0, 1.6) : smoothstep(0.5, 0.3, d); gl_FragColor = vec4(vC.rgb, vC.a * a); }`;
function pointsObj(n, additive) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('col', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.ShaderMaterial({ uniforms: { scale: { value: 500 }, soft: { value: additive ? 1 : 0 } }, vertexShader: PART_VS, fragmentShader: PART_FS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; g.setDrawRange(0, 0);
  return p;
}
function initParticles() { R.parts = pointsObj(PMAX, false); R.glow = pointsObj(1500, true); R.scene.add(R.parts, R.glow); }
function puff(x, y, n = 6, z = 0.5, col = 0) {
  if (parts.length > PMAX - 50) return;
  for (let i = 0; i < n; i++) parts.push({ x, y, z: hAt(x, y) + z, vx: rr(-1.5, 1.5), vy: rr(-1.5, 1.5), vz: rr(0.5, 2.5), life: 0, max: rr(1.5, 3), k: col });
}
function confetti(x, y, z, n = 160) {
  const cols = ['#d7263d', '#f2b632', '#2f7fd1', '#2a9d4b', '#ffffff', '#ff006e'];
  for (let i = 0; i < n && parts.length < PMAX; i++) { const a = rnd() * PI * 2, s = rr(4, 14); parts.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rr(8, 22), life: 0, max: rr(3, 5.5), k: 3, c: new THREE.Color(pick(cols)), ph: rnd() * 6 }); }
}
function updParticles(dt) {
  for (const p of parts) {
    p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.k === 0 || p.k === 4) p.vz -= 2 * dt;
    else if (p.k === 2) { p.vz -= 1.2 * dt; p.vx *= 0.995; }
    else if (p.k === 3) { p.vz = Math.max(-2.2, p.vz - 9 * dt); p.vx *= 0.97; p.vy *= 0.97; p.ph += dt * 8; }
    else if (p.k === 5) { const f = Math.exp(-dt * 1.1); p.vx *= f; p.vy *= f; p.vz = p.vz * f + 0.4 * dt; }
  }
  if (parts.length > PMAX) parts.splice(0, parts.length - PMAX);
  parts = parts.filter(p => p.life < p.max);
}
function drawParticles() {
  const g = R.parts.geometry, P = g.attributes.position.array, C = g.attributes.col.array, S = g.attributes.size.array;
  let n = 0;
  for (const p of parts) {
    if (n >= PMAX) break;
    const a = 1 - p.life / p.max;
    P[n * 3] = p.x - OX; P[n * 3 + 1] = p.z - H0; P[n * 3 + 2] = p.y - OZ;
    let r = 1, gg = 1, b = 1, al = a * 0.9, sz = 1 + p.life * 0.8;
    if (p.k === 1) { r = gg = 0.8; b = 0.83; al = a * 0.45; sz = 2.5 + p.life * 3.5; }
    else if (p.k === 2) { al = a * 0.75; sz = 1.6 + p.life * 1.6; }
    else if (p.k === 3) { r = p.c.r; gg = p.c.g; b = p.c.b; al = Math.min(1, a * 3); sz = 0.6 + Math.abs(Math.sin(p.ph)) * 0.5; }
    else if (p.k === 4) { r = 0.62; gg = 0.55; b = 0.46; al = a * 0.5; sz = 2 + p.life * 2.5; }
    else if (p.k === 5) { r = 0.8; gg = 0.84; b = 0.9; al = Math.min(1, a * 1.6) * 0.75; sz = 8 + p.life * 8; }
    C[n * 4] = r; C[n * 4 + 1] = gg; C[n * 4 + 2] = b; C[n * 4 + 3] = al; S[n] = sz;
    n++;
  }
  g.setDrawRange(0, n);
  g.attributes.position.needsUpdate = g.attributes.col.needsUpdate = g.attributes.size.needsUpdate = true;
  const sc = VHp / (2 * Math.tan(R.cam.fov * PI / 360));
  R.parts.material.uniforms.scale.value = sc; R.glow.material.uniforms.scale.value = sc;
}
const glowBuf = [];
function glowAt(x, y, z, size, r, g, b, a) { glowBuf.push(x, y, z, size, r, g, b, a); }
function drawGlows() {
  const geo = R.glow.geometry, P = geo.attributes.position.array, C = geo.attributes.col.array, S = geo.attributes.size.array;
  const n = Math.min(1500, glowBuf.length / 8);
  for (let i = 0; i < n; i++) { const o = i * 8; P[i * 3] = glowBuf[o] - OX; P[i * 3 + 1] = glowBuf[o + 2] - H0; P[i * 3 + 2] = glowBuf[o + 1] - OZ; S[i] = glowBuf[o + 3]; C[i * 4] = glowBuf[o + 4]; C[i * 4 + 1] = glowBuf[o + 5]; C[i * 4 + 2] = glowBuf[o + 6]; C[i * 4 + 3] = glowBuf[o + 7]; }
  geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = geo.attributes.col.needsUpdate = geo.attributes.size.needsUpdate = true;
  glowBuf.length = 0;
}

