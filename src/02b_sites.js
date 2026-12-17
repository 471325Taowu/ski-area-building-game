// ---------- real mountains: decoding and lookup ----------
let SITE = null; // the real site the current world is built on, or null for a generated mountain
const siteBySeed = seed => SITES.find(s => s.seed === seed) || null;
async function inflateB64(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const buf = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  return new Int16Array(buf);
}
function unpredict(r, n, m, q, base) {
  const Q = new Int32Array(n * m), out = new Float32Array(n * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const p = j === 0 ? (i === 0 ? 0 : Q[k - 1]) : i === 0 ? Q[k - n] : Q[k - 1] + Q[k - n] - Q[k - n - 1];
    Q[k] = p + r[k]; out[k] = Q[k] * q + base;
  }
  return out;
}
const SITES_OK = typeof DecompressionStream === 'function';
function siteReady(s) {
  if (!s.ready) s.ready = (async () => {
    s.H = unpredict(await inflateB64(s.inner), VW, VH, s.q, s.ib);
    s.O = unpredict(await inflateB64(s.outer), s.on, s.om, s.oq, s.ob);
    s.inner = s.outer = null; // free the text
    return s;
  })();
  return s.ready;
}
// the real country around the map, on its 100 m grid (map-aligned, centred on the map)
function siteOuter(s, x, y) {
  let fx = (x - WM / 2) / s.ostep + (s.on - 1) / 2, fy = (y - HM / 2) / s.ostep + (s.om - 1) / 2;
  fx = clamp(fx, 0, s.on - 1.001); fy = clamp(fy, 0, s.om - 1.001);
  const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * s.on + i, O = s.O;
  // smooth (cubic Hermite) weights soften the coarse grid's creases
  const wx = tx * tx * (3 - 2 * tx), wy = ty * ty * (3 - 2 * ty);
  return (O[k] * (1 - wx) + O[k + 1] * wx) * (1 - wy) + (O[k + s.on] * (1 - wx) + O[k + s.on + 1] * wx) * wy;
}
// map metres <-> latitude/longitude for a site (the top of the map faces s.bear)
function siteLatLon(s, x, y) {
  const t = s.bear * Math.PI / 180, rx = x - WM / 2, up = -(y - HM / 2);
  const e = rx * Math.cos(t) + up * Math.sin(t), n = -rx * Math.sin(t) + up * Math.cos(t);
  return [s.lat + n / 111320, s.lon + e / (111320 * Math.cos(s.lat * Math.PI / 180))];
}
// heading of true north on the map, radians clockwise from map-up
const northRad = () => SITE ? -SITE.bear * Math.PI / 180 : 0;
function loadSiteTerrain(s) {
  HT.set(s.H);
  // the elevation data is smoothed: give steep ground its ribs, gullies and crags back
  { const B = new Float32Array(HT); boxBlur(B, 2); boxBlur(B, 2);
    const add = new Float32Array(HT.length);
    for (let j = 1; j < VH - 1; j++) for (let i = 1; i < VW - 1; i++) {
      const k = j * VW + i, sl = Math.atan(Math.hypot(HT[k + 1] - HT[k - 1], HT[k + VW] - HT[k - VW]) / (2 * HC)) * DEG;
      const f = smoothstep(24, 40, sl), x = i * HC, y = j * HC;
      const crag = (NZ.ridged(x / 26, y / 26, 3) - 0.5) * 2;
      add[k] = (HT[k] - B[k]) * 0.7 * f + crag * 2.6 * smoothstep(32, 46, sl);
    }
    const edge = (i, j) => Math.min(1, Math.min(i, j, VW - 1 - i, VH - 1 - j) / 12);
    for (let j = 0; j < VH; j++) for (let i = 0; i < VW; i++) HT[j * VW + i] += add[j * VW + i] * edge(i, j); }
  // gullies: how far the ground sits below its surroundings
  const B = new Float32Array(HT); boxBlur(B, 6); boxBlur(B, 6);
  for (let k = 0; k < HT.length; k++) GULLY[k] = clamp((HT[k] - B[k]) * 0.8, -14, 10);
  H0 = 1e9; H1 = -1e9;
  for (let k = 0; k < HT.length; k++) { if (HT[k] < H0) H0 = HT[k]; if (HT[k] > H1) H1 = HT[k]; }
  H0 -= 10;
  TL = s.tl;
  computeDerived();
}
