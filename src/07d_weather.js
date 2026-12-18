// ---------- sky, light and weather ----------
// Always daytime and always good snow, but the sky keeps changing: a drifting cloud layer that throws moving shadows
// over the slopes, snow showers that fall where the clouds are thick, a sea of cloud that can settle in the valley,
// and wind that bends the flakes.
const WX_PRESETS = {
  bluebird: { cover: 0.03, snow: 0, fog: 0, wind: 2.5, cirrus: 0.3, label: 'Bluebird', sub: 'Clear sky, cold light' },
  fair: { cover: 0.34, snow: 0.08, fog: 0, wind: 4.5, band: 0.14, bandH: 0.88, cirrus: 0.45, label: 'Fair-weather clouds', sub: 'Cloud shadows drift across' },
  showers: { cover: 0.6, snow: 0.75, fog: 0.1, wind: 7, band: 0.35, bandH: 0.72, cirrus: 0.15, label: 'Snow showers', sub: 'Squalls pass, sun between' },
  snowfall: { cover: 0.9, snow: 1, fog: 0.5, wind: 3.5, band: 0.7, bandH: 0.55, cirrus: 0, label: 'Steady snowfall', sub: 'Soft light, big flakes' },
  inversion: { cover: 0.04, snow: 0, fog: 0, sea: 1, wind: 1.5, cirrus: 0.25, label: 'Cloud sea', sub: 'Sun above a valley of cloud' },
  wind: { cover: 0.2, snow: 0.1, fog: 0.05, wind: 15, cirrus: 0.7, label: 'High winds', sub: 'Snow plumes off the ridges; exposed lifts stop' },
  blizzard: { cover: 1, snow: 1, fog: 0.85, wind: 13, band: 0.85, bandH: 0.42, cirrus: 0, label: 'Blizzard', sub: 'Driving snow, near whiteout, wind holds' },
};
const WX_CYCLE = ['bluebird', 'fair', 'showers', 'snowfall', 'blizzard', 'showers', 'wind', 'fair', 'bluebird', 'inversion', 'bluebird', 'fair'];
const WX = { lock: 'auto', i: 0, t: 0, dur: 150, cur: { cover: 0.03, snow: 0, fog: 0, sea: 0, wind: 2.5, cirrus: 0.3, band: 0, bandH: 0.6 }, dir: 0.6, off: new THREE.Vector2(), snowHere: 0, label: 'Bluebird' };
const SUN = new THREE.Vector3(-0.56, 0.5, 0.46).normalize(); // a low winter sun from the south-west, for long shadows

// ---- shared cloud noise: one tileable texture sampled by the sky, the cloud layer, the ground shadows and the CPU ----
function makeCloudTex() {
  const S = 256, NR = makeNoise(mulberry32(91)), f = new Float32Array(S * S);
  let mn = 1e9, mx = -1e9;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const g = (x, y) => NR.fbm(x / 40, y / 40, 5);
    const u = i / S, v = j / S;
    const n = g(i, j) * (1 - u) * (1 - v) + g(i + S, j) * u * (1 - v) + g(i, j + S) * (1 - u) * v + g(i + S, j + S) * u * v;
    f[j * S + i] = n; mn = Math.min(mn, n); mx = Math.max(mx, n);
  }
  const d = new Uint8Array(S * S * 4);
  for (let k = 0; k < S * S; k++) { const v = (f[k] - mn) / (mx - mn); f[k] = v; const b = Math.round(v * 255); d.set([b, b, b, 255], k * 4); }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  R.cloudData = f; R.cloudTex = t;
}
const CLOUD_SC = [1 / 3400, 1 / 1150, 1 / 420];
function cloudSampCPU(x, z) { // x,z in three.js space
  const f = R.cloudData, S = 256;
  const s = (u, v) => { u = (u % 1 + 1) % 1 * S; v = (v % 1 + 1) % 1 * S; const i = u | 0, j = v | 0, a = u - i, b = v - j, i1 = (i + 1) % S, j1 = (j + 1) % S; return (f[j * S + i] * (1 - a) + f[j * S + i1] * a) * (1 - b) + (f[j1 * S + i] * (1 - a) + f[j1 * S + i1] * a) * b; };
  const o = WX.off;
  return s((x + o.x) * CLOUD_SC[0], (z + o.y) * CLOUD_SC[0]) * 0.6 + s((x + o.x * 1.3) * CLOUD_SC[1] + 0.37, (z + o.y * 1.3) * CLOUD_SC[1] + 0.21) * 0.3 + s((x + o.x * 1.7) * CLOUD_SC[2] + 0.71, (z + o.y * 1.7) * CLOUD_SC[2] + 0.53) * 0.1;
}
const cloudCovCPU = (x, z, cover) => smoothstep(1 - cover - 0.04, 1 - cover + 0.2, cloudSampCPU(x, z));
const CLOUD_GLSL = `uniform sampler2D uCloudTex; uniform vec2 uCloudOff; uniform float uCover; uniform float uCloudH; uniform vec3 uSun;
float cloudDens(vec2 p){ return texture2D(uCloudTex, (p + uCloudOff) * ${CLOUD_SC[0].toFixed(8)}).r * 0.6 + texture2D(uCloudTex, (p + uCloudOff * 1.3) * ${CLOUD_SC[1].toFixed(8)} + vec2(0.37, 0.21)).r * 0.3 + texture2D(uCloudTex, (p + uCloudOff * 1.7) * ${CLOUD_SC[2].toFixed(8)} + vec2(0.71, 0.53)).r * 0.1; }
float cloudCov(vec2 p){ return smoothstep(1.0 - uCover - 0.04, 1.0 - uCover + 0.2, cloudDens(p)); }
float cloudShade(vec3 wp){ if (uCover < 0.02) return 1.0; vec2 q = wp.xz + uSun.xz / max(0.2, uSun.y) * max(0.0, uCloudH - wp.y); return 1.0 - cloudCov(q) * 0.7; }
`;
// add moving cloud shadows to any lit material
function cloudify(mat, instanced) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = sh => {
    if (prev) prev(sh);
    Object.assign(sh.uniforms, R.cloudU);
    if (!sh.vertexShader.includes('varying vec3 vWP;')) {
      sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wq = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        wq = instanceMatrix * wq;
        #endif
        vWP = (modelMatrix * wq).xyz; }`);
      sh.fragmentShader = 'varying vec3 vWP;\n' + sh.fragmentShader;
    }
    sh.fragmentShader = CLOUD_GLSL + sh.fragmentShader.replace('#include <aomap_fragment>', `{ float cs = cloudShade(vWP); reflectedLight.directDiffuse *= cs; reflectedLight.directSpecular *= cs; }
      #include <aomap_fragment>`);
  };
  mat.needsUpdate = true;
}

// ---- sky dome: gradient, sun, high cirrus ----
const SKY_VS = `varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }`;
const SKY_FS = `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunA; uniform float cirrus; uniform float grey; uniform sampler2D uCloudTex; uniform vec2 uCloudOff; varying vec3 vDir;
void main(){ vec3 d = normalize(vDir); float h = d.y;
  vec3 c = mix(hor, top, pow(clamp(h, 0.0, 1.0), 0.5));
  if (h < 0.0) c = hor;
  float s = max(0.0, dot(d, sunDir));
  c += sunCol * (pow(s, 1400.0) * 4.0 + pow(s, 14.0) * 0.25 + pow(s, 3.0) * 0.08) * sunA;
  if (h > 0.0 && cirrus > 0.0) {
    vec2 uv = d.xz / (h + 0.08);
    float n = texture2D(uCloudTex, vec2(uv.x * 0.05 + uCloudOff.x * 0.00001, uv.y * 0.18 + uCloudOff.y * 0.00002)).r;
    float m = texture2D(uCloudTex, uv * 0.11 + 0.5).r;
    float w = smoothstep(0.55, 0.85, n) * smoothstep(0.35, 0.65, m) * smoothstep(0.0, 0.25, h);
    c = mix(c, vec3(1.0, 0.99, 0.97), w * cirrus * 0.75);
  }
  c = mix(c, hor * 0.98, grey * smoothstep(-0.05, 0.6, h) * 0.6);
  gl_FragColor = vec4(c, 1.0); }`;
function buildSky() {
  makeCloudTex();
  R.cloudU = { uCloudTex: { value: R.cloudTex }, uCloudOff: { value: new THREE.Vector2() }, uCover: { value: 0 }, uCloudH: { value: 1000 }, uSun: { value: SUN.clone() } };
  R.skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: SUN.clone() }, sunCol: { value: new THREE.Color(1, 0.92, 0.78) }, sunA: { value: 1 }, cirrus: { value: 0.3 }, grey: { value: 0 }, uCloudTex: R.cloudU.uCloudTex, uCloudOff: R.cloudU.uCloudOff };
  R.sky = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 16), new THREE.ShaderMaterial({ uniforms: R.skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false }));
  R.sky.renderOrder = -10; R.sky.frustumCulled = false; R.scene.add(R.sky);
  R.T = { h: 11.75, dark: 0, warm: 0 };
}

// ---- the cloud layer: a vast sheet above the peaks, lit from above, grey underneath ----
const CL_VS = `varying vec3 vWP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CL_FS = CLOUD_GLSL + `uniform vec3 camP; uniform float above; uniform float far; uniform vec3 hazeC; uniform float layer; varying vec3 vWP;
void main(){
  float c = cloudCov(vWP.xz);
  float th = cloudCov(vWP.xz * 0.97 + 140.0);
  if (c < 0.01) discard;
  float lit = clamp(1.0 - (cloudCov(vWP.xz + uSun.xz * 160.0) - c) * 1.6, 0.0, 1.0);
  vec3 topC = mix(vec3(0.78, 0.82, 0.88), vec3(1.0, 0.99, 0.97), lit);
  vec3 botC = mix(vec3(0.78, 0.8, 0.85), vec3(0.5, 0.54, 0.6), smoothstep(0.3, 1.0, c * (0.6 + th * 0.4)));
  vec3 col = mix(botC, topC, above);
  float d = distance(camP, vWP);
  float a = c * (0.55 + 0.4 * th) * (1.0 - smoothstep(far * 0.35, far, d));
  a *= mix(1.0, 0.5, above);
  col = mix(col, hazeC, smoothstep(far * 0.15, far, d) * 0.6);
  gl_FragColor = vec4(col, a * layer);
}`;
// ---- the cloud sea: soft layered sheets filling the valley ----
const SEA_FS = `uniform sampler2D uCloudTex; uniform vec2 uCloudOff; uniform float amt; uniform vec3 camP; uniform float far; uniform vec3 litC; varying vec3 vWP;
void main(){
  vec2 sh = vec2(vWP.y * 0.0021, vWP.y * 0.0013);
  float n = texture2D(uCloudTex, (vWP.xz + uCloudOff * 0.3) * 0.0011 + sh).r * 0.65 + texture2D(uCloudTex, (vWP.xz - uCloudOff * 0.2) * 0.004 + 0.3 - sh * 2.0).r * 0.35;
  float a = amt * smoothstep(0.25, 0.6, n);
  float d = distance(camP, vWP); a *= (1.0 - smoothstep(far * 0.5, far, d)) * smoothstep(40.0, 260.0, d);
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(0.86, 0.89, 0.93), litC, n), a);
}`;
// ---- snow showers: curtains of falling snow hanging under the thickest clouds ----
const CUR_VS = `attribute float a; varying vec2 vUv; varying float vA; void main(){ vUv = uv; vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const CUR_FS = `uniform sampler2D tex; uniform float t; varying vec2 vUv; varying float vA;
void main(){ float s = texture2D(tex, vec2(vUv.x * 2.0, vUv.y * 0.7 + t)).r; float e = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
  gl_FragColor = vec4(vec3(0.9, 0.92, 0.96), (0.25 + s * 0.35) * e * vA); }`;
// ---- flakes around the camera ----
const FL_VS = `uniform vec3 cam; uniform vec3 off; uniform float box; uniform float scale; uniform float sz; uniform float t; uniform vec2 wind; attribute vec3 seed; varying float vA;
void main(){ vec3 p = cam + (fract(seed - (cam + off) / box) - 0.5) * box;
  p.x += sin(t * 1.3 + seed.y * 40.0) * 0.5 + wind.x * seed.z * 0.4; p.z += cos(t * 1.1 + seed.x * 37.0) * 0.5 + wind.y * seed.z * 0.4;
  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
  float d = -mv.z; vA = smoothstep(box * 0.5, box * 0.12, d) * smoothstep(0.4, 2.5, d);
  gl_PointSize = max(1.0, sz * (0.45 + seed.z * seed.z * 1.6) * scale / d); }`;
const FL_FS = `uniform float alpha; varying float vA; void main(){ vec2 p = gl_PointCoord - 0.5; float r = length(p); if (r > 0.5) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, alpha * vA * smoothstep(0.5, 0.15, r)); }`;

function initWeather() {
  const n = 9000, sd = new Float32Array(n * 3); for (let i = 0; i < sd.length; i++) sd[i] = rnd();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(sd, 3));
  R.wxU = { cam: { value: new THREE.Vector3() }, off: { value: new THREE.Vector3() }, box: { value: 120 }, scale: { value: 500 }, sz: { value: 0.12 }, alpha: { value: 0.9 }, t: { value: 0 }, wind: { value: new THREE.Vector2() } };
  R.wx = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: R.wxU, vertexShader: FL_VS, fragmentShader: FL_FS, transparent: true, depthWrite: false }));
  R.wx.frustumCulled = false; R.wx.renderOrder = 6; R.scene.add(R.wx);
  R.wxOff = new THREE.Vector3();
  // cloud layer
  R.clU = Object.assign({ camP: { value: new THREE.Vector3() }, above: { value: 0 }, far: { value: 30000 }, hazeC: { value: new THREE.Color() }, layer: { value: 1 } }, R.cloudU);
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
  R.clouds = new THREE.Mesh(plane, new THREE.ShaderMaterial({ uniforms: R.clU, vertexShader: CL_VS, fragmentShader: CL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  R.clouds.scale.set(64000, 1, 64000); R.clouds.frustumCulled = false; R.clouds.renderOrder = 8; R.scene.add(R.clouds);
  // cloud sea
  R.seaU = { uCloudTex: R.cloudU.uCloudTex, uCloudOff: R.cloudU.uCloudOff, amt: { value: 0 }, camP: R.clU.camP, far: R.clU.far, litC: { value: new THREE.Color(1, 0.99, 0.96) } };
  R.sea = new THREE.Group();
  for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(plane, new THREE.ShaderMaterial({ uniforms: R.seaU, vertexShader: CL_VS, fragmentShader: SEA_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.scale.set(30000, 1, 30000); m.position.y = k * 9; m.renderOrder = 7; m.frustumCulled = false; R.sea.add(m); }
  R.sea.visible = false; R.scene.add(R.sea);
  // storm cloud bands: stacked sheets at mid-mountain, so the slopes run up into the cloud and the peaks poke out
  R.bandU = { uCloudTex: R.cloudU.uCloudTex, uCloudOff: R.cloudU.uCloudOff, amt: { value: 0 }, camP: R.clU.camP, far: R.clU.far, litC: { value: new THREE.Color(0.93, 0.94, 0.96) } };
  R.band = new THREE.Group();
  for (let k = 0; k < 12; k++) { const m = new THREE.Mesh(plane, new THREE.ShaderMaterial({ uniforms: R.bandU, vertexShader: CL_VS, fragmentShader: SEA_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.scale.set(26000, 1, 26000); m.position.y = k * 6.5 - 36; m.renderOrder = 7; m.frustumCulled = false; R.band.add(m); }
  R.band.visible = false; R.scene.add(R.band);
  // shower curtains
  const sc = document.createElement('canvas'); sc.width = 64; sc.height = 256; const sg = sc.getContext('2d');
  sg.fillStyle = '#000'; sg.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 260; i++) { const x = Math.random() * 64, y = Math.random() * 256, l = 30 + Math.random() * 90, a = 0.15 + Math.random() * 0.4; sg.strokeStyle = `rgba(255,255,255,${a})`; sg.lineWidth = 1 + Math.random() * 2; sg.beginPath(); sg.moveTo(x, y); sg.lineTo(x + 6, y + l); sg.stroke(); sg.beginPath(); sg.moveTo(x, y - 256); sg.lineTo(x + 6, y - 256 + l); sg.stroke(); }
  const ct = new THREE.CanvasTexture(sc); ct.wrapS = ct.wrapT = THREE.RepeatWrapping;
  R.curU = { tex: { value: ct }, t: { value: 0 } };
  const NC = 14, pos = new Float32Array(NC * 12), uv = new Float32Array(NC * 8), al = new Float32Array(NC * 4), idx = [];
  for (let k = 0; k < NC; k++) { uv.set([0, 0, 1, 0, 1, 1, 0, 1], k * 8); idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); cg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); cg.setAttribute('a', new THREE.BufferAttribute(al, 1)); cg.setIndex(idx);
  R.curtains = new THREE.Mesh(cg, new THREE.ShaderMaterial({ uniforms: R.curU, vertexShader: CUR_VS, fragmentShader: CUR_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  R.curtains.frustumCulled = false; R.curtains.renderOrder = 7; R.scene.add(R.curtains);
  R.curSpots = [];
  cloudify(R.terrMat); if (R.treeMat) cloudify(R.treeMat, true); cloudify(R.matV);
}

// ---- wind: which way it blows, where it comes from ----
// clouds, flakes and plumes all travel toward (cos dir, sin dir) in map/three.js x,z
function windFrom() {
  const toMap = Math.atan2(Math.cos(WX.dir), -Math.sin(WX.dir)) * DEG + (SITE ? SITE.bear : 0); // bearing it blows toward
  const from = ((toMap + 180) % 360 + 360) % 360;
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(from / 45) % 8];
}
function wxForecast() {
  if (WX.lock !== 'auto') return [];
  const out = []; let t = Math.max(0, WX.dur - WX.t);
  for (let k = 1; k <= 3; k++) { out.push({ k: WX_CYCLE[(WX.i + k) % WX_CYCLE.length], inS: t }); t += 165; }
  return out;
}
// ---- the weather director ----
function wxTarget() { return WX_PRESETS[WX.lock !== 'auto' ? WX.lock : WX_CYCLE[WX.i % WX_CYCLE.length]]; }
function setWeather(k) { WX.lock = k; if (k === 'auto') { WX.t = 0; } try { localStorage.setItem('powderline-wx', k); } catch (e) { } updateTop(); }
function wxStep(dt) {
  if (WX.lock === 'auto') { WX.t += dt; if (WX.t > WX.dur) { WX.t = 0; WX.i++; WX.dur = 110 + Math.random() * 120; } }
  const T = wxTarget(), c = WX.cur, k = Math.min(1, dt / 28);
  for (const key of ['cover', 'snow', 'fog', 'wind', 'cirrus', 'band']) c[key] += ((T[key] || 0) - c[key]) * k;
  if (T.band) c.bandH += (T.bandH - c.bandH) * k;
  c.sea += ((T.sea || 0) - c.sea) * Math.min(1, dt / 40);
  WX.dir += (Math.sin(frameT * 0.01) * 0.002) * dt;
  // clouds drift with the wind (in metres; scaled up so you can see them move)
  WX.off.x -= Math.cos(WX.dir) * c.wind * 9 * dt; WX.off.y -= Math.sin(WX.dir) * c.wind * 9 * dt;
  WX.label = T.label;
  G.wx.flurry = WX.snowHere > 0.15;
}

function updateLighting() {
  const c = WX.cur, cover = c.cover, oc = smoothstep(0.35, 0.95, cover);
  R.oc = oc;
  // sky colours
  let top = [62, 128, 210], hor = [190, 216, 240];
  top = top.map((v, i) => lerp(v, [150, 160, 174][i], oc * 0.9)); hor = hor.map((v, i) => lerp(v, [206, 212, 220][i], oc * 0.85));
  R.skyU.top.value.setRGB(top[0] / 255, top[1] / 255, top[2] / 255); R.skyU.hor.value.setRGB(hor[0] / 255, hor[1] / 255, hor[2] / 255);
  R.skyU.sunA.value = 1 - oc * 0.92; R.skyU.cirrus.value = c.cirrus; R.skyU.grey.value = oc;
  R.fog.color.setRGB(hor[0] / 255, hor[1] / 255, hor[2] / 255).convertSRGBToLinear();
  const d = UI.cam.dist, camY = R.cam.position.y;
  let fn = 2600 + d * 0.7, ff = 26000 + d * 1.5;
  const sn = WX.snowHere;
  fn = lerp(fn, 250 + d * 0.3, Math.max(sn * 0.8, c.fog * 0.6)); ff = lerp(ff, 3200 + d * 1.1, Math.max(sn * 0.85, c.fog * 0.75));
  // under the cloud sea it is grey and close
  const seaY = R.sea.position.y, under = c.sea > 0.05 && camY < seaY + 20 ? smoothstep(seaY + 20, seaY - 30, camY) * c.sea : 0;
  if (under) { fn = lerp(fn, 15, under); ff = lerp(ff, 520, under); R.fog.color.lerp(_c.setRGB(0.72, 0.75, 0.79), under); }
  const inBand = R.band ? c.band * (1 - smoothstep(20, 90, Math.abs(camY - R.band.position.y - 40))) : 0; // flying through the storm band
  if (inBand > 0.01) { fn = lerp(fn, 20, inBand * 0.9); ff = lerp(ff, 700, inBand * 0.85); R.fog.color.lerp(_c.setRGB(0.8, 0.82, 0.86), inBand * 0.8); }
  R.fog.near = fn; R.fog.far = ff;
  // sun light follows the camera for crisp shadows
  const cam = UI.cam, S = clamp(cam.dist * 0.8, 160, 2400);
  const tgt = W3(cam.x, cam.y, cam.h ?? 0, _v3);
  R.sun.target.position.copy(tgt);
  R.sun.position.copy(SUN).multiplyScalar(S * 2 + 1600).add(tgt);
  const scm = R.sun.shadow.camera; scm.left = -S; scm.right = S; scm.top = S; scm.bottom = -S; scm.near = 10; scm.far = S * 4 + 3400; scm.updateProjectionMatrix();
  R.sun.shadow.normalBias = 0.3 + S * 0.0012;
  R.sun.intensity = 2.05 * (1 - oc * 0.55) * (1 - under * 0.8); R.sun.color.setRGB(1, 0.96, 0.9);
  R.hemi.intensity = lerp(0.5, 0.85, oc);
  R.hemi.color.setRGB(...[0.74, 0.84, 1].map((v, i) => lerp(v, [0.92, 0.93, 0.96][i], oc)));
  R.hemi.groundColor.setRGB(0.6, 0.58, 0.56);
  R.sky.position.copy(R.cam.position);
  R.winMat.emissiveIntensity = 0.05 + oc * 0.4;
  R.r.toneMappingExposure = 1.0 + oc * 0.08;
  // cloud uniforms
  const Hc = H1 + 420 - H0;
  R.cloudU.uCloudOff.value.copy(WX.off); R.cloudU.uCover.value = cover; R.cloudU.uCloudH.value = Hc; R.cloudU.uSun.value.copy(SUN);
}

function updateWeather(rdt) {
  const dt = G.paused ? 0 : rdt * Math.min(2, G.speed || 1);
  if (!UI.preview) wxStep(dt); else wxStep(rdt);
  const c = WX.cur, cp = R.cam.position;
  // cloud layer
  const Hc = H1 + 420 - H0;
  R.clouds.position.set(Math.round(cp.x / 500) * 500, Hc, Math.round(cp.z / 500) * 500);
  R.clouds.visible = c.cover > 0.02;
  R.clU.camP.value.copy(cp); R.clU.far.value = Math.max(9000, R.fog.far * 1.1); R.clU.above.value = smoothstep(Hc - 40, Hc + 120, cp.y); R.clU.hazeC.value.copy(R.fog.color);
  // cloud sea
  const seaY = (H0 + (H1 - H0) * 0.3) - H0;
  R.sea.visible = c.sea > 0.02; R.sea.position.set(Math.round(cp.x / 500) * 500, seaY, Math.round(cp.z / 500) * 500); R.seaU.amt.value = c.sea * 0.55;
  // storm cloud band
  const bandY = (H1 - H0) * c.bandH;
  R.band.visible = c.band > 0.02 && !UI.ride; R.band.position.set(Math.round(cp.x / 500) * 500, bandY, Math.round(cp.z / 500) * 500);
  R.bandU.amt.value = c.band * 0.17; R.bandU.litC.value.setRGB(0.93, 0.94, 0.96).lerp(_c.setRGB(0.7, 0.73, 0.78), smoothstep(0.6, 1, c.cover));
  // how much snow is falling where the camera is: everywhere in steady snowfall, under the clouds in showers
  const wx3 = UI.ski ? W3(UI.ski.x, UI.ski.y, 0, _v2) : cp;
  const local = cloudCovCPU(wx3.x, wx3.z, c.cover);
  WX.snowHere = c.snow * (c.cover > 0.8 ? 1 : smoothstep(0.25, 0.7, local));
  const blow = smoothstep(8, 14, c.wind) * 0.45; // snow lifted off the ground by the wind
  // flakes
  const n = Math.round(clamp(Math.max(WX.snowHere, blow), 0, 1) * 8500 + (c.snow > 0.02 ? 300 : 0));
  R.wx.visible = n > 0;
  if (n > 0) {
    R.wx.geometry.setDrawRange(0, n);
    const box = clamp(UI.cam.dist * 0.18, 40, 160); R.wxU.box.value = box;
    const fall = 1.2 + c.snow * 0.5;
    const drive = c.wind * (0.35 + c.wind * 0.03);
    R.wxOff.y += -fall * (1 - blow * 0.6) * dt; R.wxOff.x += -Math.cos(WX.dir) * drive * dt; R.wxOff.z += -Math.sin(WX.dir) * drive * dt;
    R.wxU.off.value.set(-R.wxOff.x, R.wxOff.y, -R.wxOff.z).multiplyScalar(-1);
    R.wxU.cam.value.copy(cp); R.wxU.t.value = frameT; R.wxU.wind.value.set(-Math.cos(WX.dir) * c.wind, -Math.sin(WX.dir) * c.wind);
    R.wxU.scale.value = VHp / (2 * Math.tan(R.cam.fov * PI / 360));
    R.wxU.sz.value = 0.1 + c.snow * 0.04; R.wxU.alpha.value = 0.95;
  }
  // shower curtains: find the thickest clouds around the camera every couple of seconds, then let them drift
  R.curU.t.value = (R.curU.t.value + dt * 0.25) % 1;
  WX.curT = (WX.curT || 0) - rdt;
  const showerAmt = c.snow * (1 - smoothstep(0.75, 0.95, c.cover));
  if (WX.curT <= 0) {
    WX.curT = 2;
    const spots = [];
    if (showerAmt > 0.05) {
      const R0 = 7000, st = 650;
      for (let z = -R0; z <= R0; z += st) for (let x = -R0; x <= R0; x += st) { const px = cp.x + x, pz = cp.z + z, v = cloudCovCPU(px, pz, c.cover); if (v > 0.8) spots.push([px, pz, v]); }
      spots.sort((a, b) => b[2] - a[2]);
    }
    R.curSpots = spots.slice(0, 14).map(s => ({ x: s[0], z: s[1], v: s[2], ox: WX.off.x, oz: WX.off.y }));
  }
  const P = R.curtains.geometry.attributes.position, A = R.curtains.geometry.attributes.a;
  const cx = R.cam.position, right = _v.set(cx.z, 0, -cx.x);
  for (let k = 0; k < 14; k++) {
    const s = R.curSpots[k];
    if (!s || showerAmt < 0.05) { A.setX(k * 4, 0); A.setX(k * 4 + 1, 0); A.setX(k * 4 + 2, 0); A.setX(k * 4 + 3, 0); continue; }
    const x = s.x - (WX.off.x - s.ox), z = s.z - (WX.off.y - s.oz);
    const dx = x - cx.x, dz = z - cx.z, l = Math.hypot(dx, dz) || 1, rx = -dz / l * 300, rz = dx / l * 300;
    const gy = outerH(x + OX, z + OZ) - H0 - 30;
    P.setXYZ(k * 4, x - rx, gy, z - rz); P.setXYZ(k * 4 + 1, x + rx, gy, z + rz); P.setXYZ(k * 4 + 2, x + rx, Hc, z + rz); P.setXYZ(k * 4 + 3, x - rx, Hc, z - rz);
    const a = showerAmt * smoothstep(0.8, 0.95, s.v) * smoothstep(400, 1500, l);
    for (let q = 0; q < 4; q++) A.setX(k * 4 + q, a);
  }
  P.needsUpdate = true; A.needsUpdate = true;
  R.curtains.visible = showerAmt > 0.05;
  // trees bend with the wind; plumes stream off the ridges
  if (R.swayU) R.swayU.value.set(Math.cos(WX.dir) * c.wind * 0.055, Math.sin(WX.dir) * c.wind * 0.055, frameT);
  updatePlumes(dt, rdt);
  if (!UI.preview) snowUpdate(dt);
  R.freshU.value += (smoothstep(2, 32, SNOW.fresh) - R.freshU.value) * Math.min(1, rdt * 0.5);
}

// ---- spindrift: snow plumes torn off ridge crests and summits in high wind ----
const PL_VS = `uniform float scale; attribute float sz; attribute float al; varying float vA; varying float vS;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vA = al; vS = sz; gl_PointSize = clamp(sz * scale / max(1.0, -mv.z), 1.0, 380.0); }`;
const PL_FS = `uniform vec3 col; varying float vA; varying float vS;
void main(){ vec2 p = gl_PointCoord - 0.5; float r = length(p); if (r > 0.5) discard;
  vec2 q = p + vec2(sin(vS * 1.7), cos(vS * 2.3)) * 0.09; float n = sin(q.x * 5.0 + vS) * sin(q.y * 4.0 - vS * 0.7) * 0.05;
  float a = exp(-dot(q, q) * 16.0) * smoothstep(0.5, 0.36, r) * (1.0 + n * 4.0);
  gl_FragColor = vec4(col, vA * clamp(a, 0.0, 1.0)); }`;
const PLN = 1400;
function plumeSources() {
  const src = [], st = 4, span = H1 - H0;
  for (let j = st * 2; j < VH - st * 2; j += st) for (let i = st * 2; i < VW - st * 2; i += st) {
    const k = j * VW + i, h = HT[k]; if (h < H0 + span * 0.55) continue;
    const m = (HT[k - st * 2] + HT[k + st * 2] + HT[k - st * 2 * VW] + HT[k + st * 2 * VW]) / 4;
    if (h - m > 5) src.push([i * HC, j * HC, h, (h - H0) / span]);
  }
  src.sort((a, b) => b[2] - a[2]);
  const out = src.slice(0, 140);
  // the bigger summits around the map too
  for (let y = -5000; y <= HM + 5000; y += 400) for (let x = -5000; x <= WM + 5000; x += 400) {
    if (x > -200 && x < WM + 200 && y > -200 && y < HM + 200) continue;
    const h = outerH(x, y); if (h < H1 - 250) continue;
    if (h >= outerH(x + 400, y) && h >= outerH(x - 400, y) && h >= outerH(x, y + 400) && h >= outerH(x, y - 400)) out.push([x, y, h, 1.2]);
  }
  return out;
}
function initPlumes() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PLN * 3), 3));
  g.setAttribute('sz', new THREE.BufferAttribute(new Float32Array(PLN), 1));
  g.setAttribute('al', new THREE.BufferAttribute(new Float32Array(PLN), 1));
  R.plU = { scale: { value: 500 }, col: { value: new THREE.Color(0.95, 0.97, 1) } };
  R.plumes = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: R.plU, vertexShader: PL_VS, fragmentShader: PL_FS, transparent: true, depthWrite: false }));
  R.plumes.frustumCulled = false; R.plumes.renderOrder = 6; R.plumes.visible = false; R.scene.add(R.plumes);
  R.pl = []; R.plSeed = null;
}
function updatePlumes(dt, rdt) {
  if (!R.plumes) initPlumes();
  if (R.plSeed !== worldSeed) { R.plSeed = worldSeed; R.plSrc = plumeSources(); R.pl.length = 0; }
  const c = WX.cur, amt = smoothstep(7.5, 14, c.wind) * (1 - c.fog * 0.6), src = R.plSrc;
  const wx = Math.cos(WX.dir), wz = Math.sin(WX.dir), sp = c.wind * 1.5;
  const step = Math.min(dt, 0.25);
  if (amt > 0.02 && src.length) {
    let want = amt * 260 * step;
    while (want > 0 && R.pl.length < PLN) {
      if (want < 1 && Math.random() > want) break; want--;
      const s = src[Math.floor(Math.random() * src.length)];
      R.pl.push({ x: s[0] + (Math.random() - 0.5) * 40, y: s[1] + (Math.random() - 0.5) * 40, z: s[2] + 2 + Math.random() * 6, a: 0, life: 7 + Math.random() * 9, sz: 14 + Math.random() * 14, w: s[3], ph: Math.random() * 6 });
    }
  }
  const P = R.plumes.geometry.attributes.position, S = R.plumes.geometry.attributes.sz, A = R.plumes.geometry.attributes.al;
  let n = 0;
  for (let i = R.pl.length - 1; i >= 0; i--) {
    const p = R.pl[i]; p.a += step;
    if (p.a > p.life) { R.pl[i] = R.pl[R.pl.length - 1]; R.pl.pop(); continue; }
    const gust = 1 + 0.35 * Math.sin(frameT * 0.9 + p.ph);
    p.x += (wx * sp * gust - wz * Math.sin(p.a * 0.8 + p.ph) * 2.5) * step; p.y += (wz * sp * gust + wx * Math.sin(p.a * 0.8 + p.ph) * 2.5) * step;
    p.z += (1.6 - p.a * 0.12) * step;
  }
  for (const p of R.pl) {
    const u = p.a / p.life;
    W3(p.x, p.y, p.z, _v); P.setXYZ(n, _v.x, _v.y, _v.z);
    S.setX(n, p.sz * (1 + u * 4.5)); A.setX(n, 0.22 * Math.min(1, amt * 1.4) * smoothstep(0, 0.12, u) * (1 - smoothstep(0.45, 1, u)) * (0.6 + p.w * 0.4)); n++;
  }
  R.plumes.geometry.setDrawRange(0, n);
  P.needsUpdate = S.needsUpdate = A.needsUpdate = true;
  R.plumes.visible = n > 0;
  R.plU.scale.value = VHp / (2 * Math.tan(R.cam.fov * PI / 360));
  R.plU.col.value.setRGB(0.95, 0.97, 1).multiplyScalar(1 - R.oc * 0.25);
}

// ---- top-bar weather picker ----
function showWeather() {
  const box = $('#wxPop');
  if (box.classList.contains('show')) { box.classList.remove('show'); return; }
  const cur = WX.lock;
  const fc = wxForecast(), w = WX.cur.wind;
  box.innerHTML = `<div class="wxh"><b>Weather</b><small>Wind ${windFrom()} ${kmh(w)} km/h${w > 10 ? ', gusting ' + kmh(w * 1.3) : ''}. Snow stays perfect whatever the sky does.</small>${fc.length ? `<div class="wxfc">${fc.map(f => `<span><b>${WX_PRESETS[f.k].label}</b><small>${f.inS < 45 ? 'soon' : 'in ~' + Math.max(1, Math.round(f.inS / 60)) + ' min'}</small></span>`).join('')}</div>` : ''}</div>` +
    [['auto', 'Let it change', 'Clouds, squalls and sun come and go'], ...Object.entries(WX_PRESETS).map(([k, p]) => [k, p.label, p.sub])]
      .map(([k, l, s]) => `<button data-wx="${k}" class="${cur === k ? 'on' : ''}"><b>${l}</b><small>${s}</small></button>`).join('');
  box.querySelectorAll('[data-wx]').forEach(b => b.onclick = () => { setWeather(b.dataset.wx); sfx('click'); box.classList.remove('show'); });
  box.classList.add('show');
}
