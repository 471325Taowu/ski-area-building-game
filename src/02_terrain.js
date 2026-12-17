// ---------- terrain ----------
// Building/mask grid: CELL (15 m). Height grid: HC (7.5 m), HGW x HGH cells, VW x VH vertices.
const CELL = 15, GW = 240, GH = 180, WM = GW * CELL, HM = GH * CELL;
const HR = 2, HC = CELL / HR, HGW = GW * HR, HGH = GH * HR, VW = HGW + 1, VH = HGH + 1;
const HT = new Float32Array(VW * VH), AO = new Float32Array(VW * VH), SLP = new Float32Array(VW * VH);
let H0 = 0, H1 = 0, NZ = null, TL = 0;
const MR = 2, MWm = GW * MR, MHm = GH * MR, MC = CELL / MR;
const TMASK = new Uint8Array(MWm * MHm); // groomed trail surface
const CMASK = new Uint8Array(MWm * MHm); // cleared corridor (no trees)
let trees = [], treeRows = [];
const TCH = 400, TCW = Math.ceil(WM / TCH), TCHN = Math.ceil(HM / TCH); // tree chunks
const treeDirty = new Set();
let terrainDirty = null; // {i0,i1,j0,j1} vertex region whose heights changed
let texDirty = false;

function sampV(A, x, y) {
  let fx = x / HC, fy = y / HC;
  fx = fx < 0 ? 0 : fx > HGW - 0.0001 ? HGW - 0.0001 : fx;
  fy = fy < 0 ? 0 : fy > HGH - 0.0001 ? HGH - 0.0001 : fy;
  const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * VW + i;
  return (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - ty) + (A[k + VW] * (1 - tx) + A[k + VW + 1] * tx) * ty;
}
const hAt = (x, y) => sampV(HT, x, y);
const slopeAt = (x, y) => sampV(SLP, x, y);
const hIdx = (x, y) => clamp(Math.round(y / HC), 0, VH - 1) * VW + clamp(Math.round(x / HC), 0, VW - 1);
function maskSamp(M, x, y) {
  let fx = x / MC - 0.5, fy = y / MC - 0.5;
  if (fx < 0 || fy < 0 || fx >= MWm - 1 || fy >= MHm - 1) return 0;
  const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * MWm + i;
  return ((M[k] * (1 - tx) + M[k + 1] * tx) * (1 - ty) + (M[k + MWm] * (1 - tx) + M[k + MWm + 1] * tx) * ty) / 255;
}
const maskAt = (x, y) => maskSamp(TMASK, x, y);
function hash2(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) >>> 0; }

// A ski mountain laid out the way real ones are: an alpine summit ridge with cirque bowls under its peaks,
// spur ridges and drainages fanning down from it, a mid-mountain bench, long forested fall-line faces,
// then a gentle lower apron easing out onto a flat valley floor where the base village sits.
let GULLY = new Float32Array(VW * VH);
function genTerrain(seed) {
  SITE = siteBySeed(seed);
  if (SITE && SITE.H) { NZ = makeNoise(mulberry32(seed)); loadSiteTerrain(SITE); return; }
  SITE = null;
  const R = mulberry32(seed); const N = makeNoise(R); NZ = N;
  const ox = R() * 100, oy = R() * 100, rr2 = (a, b) => a + R() * (b - a);
  const X = i => i * HC, Y = j => j * HC;
  const F = 2700, side = R() < 0.5 ? -1 : 1, VALLEY = 1500;
  const ridgeY = u => HM * 0.19 + N.fbm(u / WM * 2 + ox, oy, 2) * HM * 0.07 + ((u / WM - 0.5) ** 2) * HM * 0.18;
  const VALY = HM * 0.9;
  // summits and cols along the crest
  const nPk = 2 + (R() < 0.6 ? 1 : 0), peaks = [];
  for (let k = 0; k < nPk; k++) peaks.push({ x: WM * ((k + 0.5) / nPk + rr2(-0.07, 0.07)), a: rr2(120, 250), w: rr2(260, 420) });
  peaks[Math.floor(R() * nPk)].a *= 1.35;
  const crest = u => { let h = VALLEY + 640 + N.fbm(u / WM * 4 + oy, 2, 2) * 40; for (const p of peaks) h += p.a * Math.exp(-(((u - p.x) / p.w) ** 2)); return h; };
  // spurs reach far into the valley, drainages between them are short and steep
  const spurs = []; { let x = rr2(-200, 100); while (x < WM + 300) { spurs.push({ x, a: rr2(0.18, 0.36), w: rr2(150, 260) }); x += rr2(420, 640); } }
  const reachF = u => { let v = 0.8; for (const p of spurs) v += p.a * Math.exp(-(((u - p.x) / p.w) ** 2)); return v + 0.06 * N.fbm(u / 180 + ox, 4, 2); };
  // one side is steeper overall (the expert side)
  const steep = u => clamp(1 + side * (u / WM - 0.5) * 0.35 + 0.12 * N.fbm(u / WM * 1.6 + oy, ox + 3, 2), 0.8, 1.25);
  // the fall-line profile: steep summit faces, a mid-mountain bench, long faces, an easing apron, flat valley
  const benchS = u => 0.46 + 0.05 * N.fbm(u / WM * 2 + ox + 9, 1.5, 2);
  const slopeDeg = (s, k, b) => {
    const K = [[0, 36], [0.08, 31], [0.3, 25], [b - 0.06, 22], [b - 0.025, 8], [b + 0.035, 9], [b + 0.075, 21], [0.72, 17], [0.82, 11], [0.93, 5.5], [1.0, 3]];
    if (s <= 0) return 36; if (s >= 1) return 3;
    let i = 0; while (i < K.length - 2 && s > K[i + 1][0]) i++;
    const a = lerp(K[i][1], K[i + 1][1], smoothstep(K[i][0], K[i + 1][0], s));
    return a > 9 ? a * k : a;
  };
  const NS = 400, NU = 40, tab = new Float32Array(NU * (NS + 1));
  for (let c = 0; c < NU; c++) {
    const u = c / (NU - 1) * WM, k = steep(u), b = benchS(u); let acc = 0;
    tab[c * (NS + 1)] = 0;
    for (let i = 1; i <= NS; i++) { acc += Math.tan(slopeDeg((i - 0.5) / NS, k, b) / DEG); tab[c * (NS + 1) + i] = acc; }
    for (let i = 1; i <= NS; i++) tab[c * (NS + 1) + i] /= acc;
  }
  const P = (u, s) => { // normalised drop 0..1 from crest to valley floor
    if (s <= 0) return -s * 0.62; if (s >= 1) return 1 + (s - 1) * 0.05;
    const fc = clamp(u / WM, 0, 1) * (NU - 1), c = Math.min(NU - 2, fc | 0), tc = fc - c, fs = s * NS, i = Math.min(NS - 1, fs | 0), ts = fs - i;
    const A = tab[c * (NS + 1) + i] * (1 - ts) + tab[c * (NS + 1) + i + 1] * ts, B = tab[(c + 1) * (NS + 1) + i] * (1 - ts) + tab[(c + 1) * (NS + 1) + i + 1] * ts;
    return A + (B - A) * tc;
  };
  // cirque bowls below two of the summits
  const bowls = peaks.slice().sort((a, b) => b.a - a.a).slice(0, 2).map(p => ({ x: p.x + rr2(-150, 150), s: rr2(0.1, 0.16), r: rr2(340, 440), d: rr2(95, 140) }));
  for (let j = 0; j < VH; j++) for (let i = 0; i < VW; i++) {
    const x = X(i), y = Y(j), nx = i / HGW, ny = j / HGH;
    const wx = x + N.fbm(nx * 2.5 + ox, ny * 2.5 + oy, 3) * 110, wy = y + N.fbm(nx * 2.5 + oy + 7, ny * 2.5 + ox, 3) * 70;
    // fan coordinates: fall lines converge on the base area
    const fu = WM / 2 + Math.atan2(wx - WM / 2, wy + F) * F, fv = hyp(wx - WM / 2, wy + F) - F;
    const ry = ridgeY(fu), top = crest(fu), V = top - VALLEY;
    const front = (VALY - ry) * reachF(fu);
    let s = (fv - ry) / front;
    if (s < 0) s = (fv - ry) / 950; // the back side drops away steeply
    let h = top - V * P(fu, s);
    const alt = clamp((h - VALLEY) / V, 0, 1);
    // cirques: concave bowls with steep headwalls and rolling floors
    for (const b of bowls) { const dd = hyp((fu - b.x) / b.r, (s - b.s) * front / (b.r * 0.9)); if (dd < 1) { const q = 1 - dd * dd; h -= b.d * q * q * (s < b.s ? 1 : lerp(1, 0.5, smoothstep(0, 0.7, (s - b.s) * front / b.r))); } }
    // small fall-line gullies and the jagged rock of the summit ridge
    const env = smoothstep(0, 0.15, s) * (1 - smoothstep(0.65, 0.92, s));
    h += (N.ridged(fu / 300 + oy, fv / 850 + ox, 2) - 0.5) * 30 * env;
    h += (N.ridged(wx / 240 + ox, wy / 300 + oy, 3) - 0.55) * 80 * smoothstep(0.7, 1, alt) ** 2;
    // framing ridges along the east and west edges of the valley
    const ex = Math.abs(nx - 0.5) * 2; h += smoothstep(0.8, 1.04, ex) * 170 * (1 - smoothstep(0.6, 1, ny));
    // knolls and rolls
    h += N.fbm(nx * 7 + oy, ny * 7 + ox, 2) * 10 * (0.4 + env) + N.fbm(nx * 24 + ox, ny * 24, 2) * 3.5;
    // a creek meandering along the valley floor, and a bunny hill by the base
    const creekY = HM * 0.965 + Math.sin(nx * 7 + ox) * 35;
    h -= 8 * Math.exp(-(((y - creekY) / 40) ** 2));
    h += 16 * Math.exp(-(((x - WM * 0.5) / 170) ** 2 + ((y - HM * 0.86) / 110) ** 2));
    HT[j * VW + i] = h;
  }
  const pre = new Float32Array(HT);
  erode(R, 30000);
  const dl = new Float32Array(HT.length); for (let k = 0; k < HT.length; k++) dl[k] = HT[k] - pre[k];
  boxBlur(dl, 3); boxBlur(dl, 3);
  // droplets cannot run off the map, so its border would stay uneroded and stand as a rim: carry the
  // erosion of the ground just inside out to the edge
  { const m = 30, src = new Float32Array(dl);
    for (let j = 0; j < VH; j++) for (let i = 0; i < VW; i++) {
      const e = Math.min(i, j, VW - 1 - i, VH - 1 - j); if (e >= m) continue;
      const ii = clamp(i, m, VW - 1 - m), jj = clamp(j, m, VH - 1 - m);
      dl[j * VW + i] = lerp(src[jj * VW + ii], src[j * VW + i], smoothstep(0, m, e));
    } }
  for (let k = 0; k < HT.length; k++) { HT[k] = pre[k] + dl[k] * 1.25; GULLY[k] = dl[k]; }
  const tmp = new Float32Array(HT);
  for (let j = 1; j < VH - 1; j++) for (let i = 1; i < VW - 1; i++) {
    const k = j * VW + i;
    HT[k] = tmp[k] * 0.6 + (tmp[k - 1] + tmp[k + 1] + tmp[k - VW] + tmp[k + VW]) * 0.1;
  }
  H0 = 1e9; H1 = -1e9;
  for (let k = 0; k < HT.length; k++) { if (HT[k] < H0) H0 = HT[k]; if (HT[k] > H1) H1 = HT[k]; }
  H0 -= 10;
  TL = H0 + (H1 - H0) * 0.56;
  computeDerived();
}
function boxBlur(A, r) {
  const t = new Float32Array(A.length);
  for (let j = 0; j < VH; j++) { let acc = 0, n = 0; for (let i = -r; i < VW + r; i++) { if (i + r < VW) { acc += A[j * VW + i + r]; n++; } if (i - r - 1 >= 0) { acc -= A[j * VW + i - r - 1]; n--; } if (i >= 0 && i < VW) t[j * VW + i] = acc / n; } }
  for (let i = 0; i < VW; i++) { let acc = 0, n = 0; for (let j = -r; j < VH + r; j++) { if (j + r < VH) { acc += t[(j + r) * VW + i]; n++; } if (j - r - 1 >= 0) { acc -= t[(j - r - 1) * VW + i]; n--; } if (j >= 0 && j < VH) A[j * VW + i] = acc / n; } }
}
// droplet hydraulic erosion: carves gullies and builds fans on the height grid
function erode(R, drops) {
  const inertia = 0.06, capK = 0.7, minSlope = 0.02, erodeK = 0.2, depK = 0.25, evap = 0.025, grav = 9, maxSteps = 48;
  const W = VW, Hh = VH;
  const grad = (x, y) => {
    const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * W + i;
    const a = HT[k], b = HT[k + 1], c = HT[k + W], d = HT[k + W + 1];
    return [(b - a) * (1 - v) + (d - c) * v, (c - a) * (1 - u) + (d - b) * u, a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v];
  };
  const put = (x, y, amt) => {
    const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * W + i;
    HT[k] += amt * (1 - u) * (1 - v); HT[k + 1] += amt * u * (1 - v); HT[k + W] += amt * (1 - u) * v; HT[k + W + 1] += amt * u * v;
  };
  for (let n = 0; n < drops; n++) {
    let x = 1 + R() * (W - 3), y = 1 + R() * (Hh * 0.86 - 3), dx = 0, dy = 0, sp = 1, water = 1, sed = 0;
    for (let s = 0; s < maxSteps; s++) {
      const g = grad(x, y);
      dx = dx * inertia - g[0] * (1 - inertia); dy = dy * inertia - g[1] * (1 - inertia);
      const l = Math.hypot(dx, dy); if (l < 1e-6) break; dx /= l; dy /= l;
      const nx = x + dx, ny = y + dy;
      if (nx < 1 || ny < 1 || nx >= W - 2 || ny >= Hh - 2) break;
      const dh = grad(nx, ny)[2] - g[2];
      const cap = Math.max(-dh / HC, minSlope) * sp * water * capK;
      const flat = smoothstep(0.7, 0.95, y / Hh);
      if (sed > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * depK;
        sed -= dep; put(x, y, dep);
      } else {
        const er = Math.min((cap - sed) * erodeK, -dh) * (1 - flat);
        put(x, y, -er); sed += er;
      }
      sp = Math.sqrt(Math.max(0, sp * sp + dh / HC * -grav * 0.1 + 0.02));
      water *= 1 - evap; x = nx; y = ny;
    }
  }
}

function computeDerived(j0 = 0, j1 = VH - 1, i0 = 0, i1 = VW - 1) {
  j0 = Math.max(0, j0); j1 = Math.min(VH - 1, j1); i0 = Math.max(0, i0); i1 = Math.min(VW - 1, i1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * VW + i;
    const il = Math.max(0, i - 1), ir = Math.min(VW - 1, i + 1), ju = Math.max(0, j - 1), jd = Math.min(VH - 1, j + 1);
    const gx = (HT[j * VW + ir] - HT[j * VW + il]) / ((ir - il) * HC);
    const gy = (HT[jd * VW + i] - HT[ju * VW + i]) / ((jd - ju) * HC);
    const lap = (HT[j * VW + il] + HT[j * VW + ir] + HT[ju * VW + i] + HT[jd * VW + i]) * 0.25 - HT[k];
    AO[k] = clamp(1 - lap * 0.06, 0.72, 1.12);
    SLP[k] = Math.atan(hyp(gx, gy)) * DEG;
  }
  if (!terrainDirty) terrainDirty = { i0, i1, j0, j1 };
  else { const d = terrainDirty; d.i0 = Math.min(d.i0, i0); d.i1 = Math.max(d.i1, i1); d.j0 = Math.min(d.j0, j0); d.j1 = Math.max(d.j1, j1); }
}

// ---------- trees ----------
// forest density for any point, on the map or beyond its edge (g: gully depth, 0 off the map)
function forestRule(x, y, h, sl, g) {
  // a ragged treeline: closed forest below it, islands of stunted trees around it
  let d = smoothstep(TL + 30, TL - 170, h);
  const isl = smoothstep(0.08, 0.32, NZ.fbm(x / 150 + 11, y / 150 + 3, 3));
  d = Math.max(d, smoothstep(TL + 70, TL - 30, h) * isl * 0.75);
  // thin on steep ground, none on rock
  d *= 1 - smoothstep(31, 41, sl);
  // avalanche paths: steep gullies on the upper mountain are swept clear
  d *= 1 - smoothstep(-1.5, -6, g) * smoothstep(23, 31, sl) * smoothstep(TL - 520, TL - 200, h) * 0.95;
  // meadows and natural openings, larger on gentle ground
  d *= 1 - smoothstep(0.2, 0.36, NZ.fbm(x / 480 + 5, y / 480 + 9, 3)) * (1 - smoothstep(12, 24, sl) * 0.55);
  // real valleys: flat floors are open meadow, pasture and parkland
  if (SITE) d *= 1 - (1 - smoothstep(3, 9, sl)) * smoothstep(TL - 350, TL - 700, h) * 0.85;
  // glades: thinner patches inside the forest
  d *= clamp(0.72 + NZ.n2(x / 100 + 9, y / 100) * 1.05, 0.2, 1);
  // creeks keep a line of trees, the valley floor is mostly open
  const vy = SITE ? 0 : y / HM + NZ.fbm(x / 260 + 2, 7.7, 2) * 0.05;
  return Math.max(d * (1 - smoothstep(0.85, 0.97, vy) * 0.8), smoothstep(-3, -9, g) * smoothstep(TL - 200, TL - 400, h) * 0.6 * (1 - smoothstep(26, 34, sl)));
}
function genTrees(seed) {
  const R = mulberry32(seed ^ 0x9e3779b9);
  trees = [];
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL;
    const d = forestRule(x, y, hAt(x, y), slopeAt(x, y), sampV(GULLY, x, y));
    const c = Math.floor(d * 3.9 + R());
    for (let k = 0; k < c; k++) {
      const tx = (i + R()) * CELL, ty = (j + R()) * CELL, th = hAt(tx, ty);
      const stunt = smoothstep(TL - 120, TL + 50, th);
      trees.push({ x: tx, y: ty, s: (0.72 + R() * 0.65) * (1 - stunt * 0.45), v: R(), r: R() * 6.283, a: 1, c: Math.min(TCW - 1, Math.floor(tx / TCH)) + Math.min(TCHN - 1, Math.floor(ty / TCH)) * TCW });
    }
  }
  treeRows = Array.from({ length: GH }, () => []);
  for (const t of trees) treeRows[Math.min(GH - 1, Math.floor(t.y / CELL))].push(t);
  for (let c = 0; c < TCW * TCHN; c++) treeDirty.add(c);
}

// ---------- terrain colour texture (top-down, lit in 3D) ----------
const TEXW = 2048, TEXH = 1536;
const texC = document.createElement('canvas'); texC.width = TEXW; texC.height = TEXH;
const texG = texC.getContext('2d');
let texImg = null, noiseTile = null, forestD = null;
let slopeDirty = true;
function initPaint() {
  if (!noiseTile) {
    noiseTile = new Float32Array(512 * 512);
    const N = makeNoise(mulberry32(99));
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      // tileable by blending four offset samples
      const u = i / 512, v = j / 512, f = (x, y) => N.fbm(x * 0.07, y * 0.07, 4);
      noiseTile[j * 512 + i] = f(i, j) * (1 - u) * (1 - v) + f(i + 512, j) * u * (1 - v) + f(i, j + 512) * (1 - u) * v + f(i + 512, j + 512) * u * v;
    }
  }
  texImg = texG.createImageData(TEXW, TEXH);
  forestD = new Float32Array(GW * GH);
}
function computeForest(i0 = 0, i1 = GW - 1, j0 = 0, j1 = GH - 1) {
  const raw = new Float32Array(GW * GH);
  for (const t of trees) if (t.a) { const i = Math.min(GW - 1, t.x / CELL | 0), j = Math.min(GH - 1, t.y / CELL | 0); raw[j * GW + i] += t.s; }
  for (let j = Math.max(0, j0); j <= Math.min(GH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(GW - 1, i1); i++) {
    let s = 0, n = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue; const w = di || dj ? 1 : 2; s += raw[jj * GW + ii] * w; n += w; }
    forestD[j * GW + i] = Math.min(1, s / n / 2.2);
  }
}
function forestAt(x, y) {
  let fx = x / CELL - 0.5, fy = y / CELL - 0.5; fx = clamp(fx, 0, GW - 1.001); fy = clamp(fy, 0, GH - 1.001);
  const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * GW + i;
  return (forestD[k] * (1 - tx) + forestD[k + 1] * tx) * (1 - ty) + (forestD[k + GW] * (1 - tx) + forestD[k + GW + 1] * tx) * ty;
}
function paintTerrain(x0 = 0, x1 = WM, y0 = 0, y1 = HM) {
  const px0 = Math.max(0, Math.floor(x0 / WM * TEXW) - 1), px1 = Math.min(TEXW, Math.ceil(x1 / WM * TEXW) + 1);
  const py0 = Math.max(0, Math.floor(y0 / HM * TEXH) - 1), py1 = Math.min(TEXH, Math.ceil(y1 / HM * TEXH) + 1);
  if (px1 <= px0 || py1 <= py0) return;
  computeForest(Math.floor(x0 / CELL) - 2, Math.ceil(x1 / CELL) + 2, Math.floor(y0 / CELL) - 2, Math.ceil(y1 / CELL) + 2);
  const d = texImg.data, sx = WM / TEXW, sy = HM / TEXH;
  for (let py = py0; py < py1; py++) {
    const y = (py + 0.5) * sy;
    for (let px = px0; px < px1; px++) {
      const x = (px + 0.5) * sx;
      const ao = sampV(AO, x, y), sl = sampV(SLP, x, y), h = sampV(HT, x, y);
      const n1 = noiseTile[(py & 511) * 512 + (px & 511)], n2 = noiseTile[(((py >> 2) + 211) & 511) * 512 + (((px >> 2) + 97) & 511)];
      let v = (0.94 + n1 * 0.05 + n2 * 0.06) * ao;
      let r = 226 * v, g = 234 * v, b = 248 * Math.min(1.08, v + 0.03);
      const alt = (h - H0) / (H1 - H0);
      r -= (1 - alt) * 7; g -= (1 - alt) * 3;
      // shaded snow under forest canopy
      const fd = forestAt(x, y);
      if (fd > 0.01) { const m = Math.min(0.85, fd * 0.85); r = lerp(r, 96, m); g = lerp(g, 116, m); b = lerp(b, 124, m); }
      // rock on steep faces
      const rk = smoothstep(30, 50, sl) * 0.12;
      r *= 1 - rk; g *= 1 - rk; b *= 1 - rk * 0.6;
      // groomed trail surface
      const tm = maskAt(x, y);
      if (tm > 0.01) {
        const m = Math.min(1, tm * 1.15);
        const cord = ((px + py) & 3) === 0 ? 0.985 : 1;
        r = lerp(r, 250 * cord, m); g = lerp(g, 252 * cord, m); b = lerp(b, 255 * cord, m);
        const e = tm * (1 - tm) * 4; r -= e * 42; g -= e * 32; b -= e * 14;
      }
      const k = (py * TEXW + px) * 4;
      d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 255;
    }
  }
  texG.putImageData(texImg, 0, 0, px0, py0, px1 - px0, py1 - py0);
  texDirty = true; slopeDirty = true;
}
