// ---------- run designer: auto-routed trails ----------
// Pick a start and an end; a path search lays the run across the mountain so that it stays inside the colour you asked for,
// winding around pitches that are too steep or, if you allow it, cutting a graded catwalk across them.
const BAND_HI = [12.4, 20.6, 29.6, 43.5], BAND_LO = [0, 14, 22, 31];
const RN_W = GW + 1, RN_H = GH + 1, RN_N = RN_W * RN_H, RS = CELL;
const RDIRS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]].map(([a, b]) => [a, b, hyp(a, b) * RS]);
const RG = { h: new Float32Array(RN_N), s: new Float32Array(RN_N), t: new Float32Array(RN_N), b: new Uint8Array(RN_N), avoid: new Float32Array(RN_N), g: new Float32Array(RN_N), came: new Int32Array(RN_N), closed: new Uint8Array(RN_N), ver: -1 };
UI.trailMode = 'route'; UI.routeDiff = 1; UI.routeGrade = true; UI.route = null;

function routePrep() {
  for (let j = 0; j < RN_H; j++) for (let i = 0; i < RN_W; i++) {
    const k = j * RN_W + i, x = Math.min(WM, i * RS), y = Math.min(HM, j * RS);
    RG.h[k] = hAt(x, y);
    // the steeper of the point and its close neighbours, so a narrow steep band is not stepped over
    let s = slopeAt(x, y); for (const [dx, dy] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) s = Math.max(s, slopeAt(clamp(x + dx, 0, WM), clamp(y + dy, 0, HM)) * 0.92);
    RG.s[k] = s; RG.t[k] = forestAt(x, y); RG.b[k] = i < 1 || j < 1 || i >= RN_W - 1 || j >= RN_H - 1 ? 1 : 0;
  }
  for (const b of allBlds()) {
    if (b.type === 'snowgun') continue;
    for (let j = b.cy - 1; j <= b.cy + b.h + 1; j++) for (let i = b.cx - 1; i <= b.cx + b.w + 1; i++) if (i >= 0 && j >= 0 && i < RN_W && j < RN_H) RG.b[j * RN_W + i] = 1;
  }
  for (const L of allLifts()) for (const [x, y] of [[L.x0, L.y0], [L.x1, L.y1]]) { const i = Math.round(x / RS), j = Math.round(y / RS); if (i >= 0 && j >= 0 && i < RN_W && j < RN_H) RG.b[j * RN_W + i] = 1; }
  RG.avoid.fill(0);
}
const rNode = (x, y) => clamp(Math.round(y / RS), 0, RN_H - 1) * RN_W + clamp(Math.round(x / RS), 0, RN_W - 1);

// A* over a 15 m grid with 16 move directions. diff = target colour (0-3) or -1 for "follow the fall line".
function routeSearch(ax, ay, bx, by, diff, grade) {
  const s0 = rNode(ax, ay), g0 = rNode(bx, by);
  const { h, s, t, b, avoid, g, came, closed } = RG;
  g.fill(Infinity); came.fill(-1); closed.fill(0);
  const hi = diff < 0 ? 44 : BAND_HI[diff], lo = diff < 0 ? 0 : BAND_LO[diff];
  const gi = g0 % RN_W, gj = (g0 / RN_W) | 0;
  const heapN = [], heapF = [];
  const push = (n, f) => { let i = heapN.length; heapN.push(n); heapF.push(f); while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapN[i] = heapN[p]; heapF[i] = heapF[p]; i = p; } heapN[i] = n; heapF[i] = f; };
  const pop = () => { const top = heapN[0], ln = heapN.pop(), lf = heapF.pop(); if (heapN.length) { let i = 0; const n = heapN.length; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= lf) break; heapN[i] = heapN[c]; heapF[i] = heapF[c]; i = c; } heapN[i] = ln; heapF[i] = lf; } return top; };
  const H = n => hyp((n % RN_W) - gi, ((n / RN_W) | 0) - gj) * RS * 1.15;
  g[s0] = 0; push(s0, H(s0));
  let it = 0;
  while (heapN.length && it++ < 200000) {
    const a = pop(); if (closed[a]) continue; closed[a] = 1;
    if (a === g0) break;
    const ai = a % RN_W, aj = (a / RN_W) | 0, ha = h[a];
    for (const [di, dj, L] of RDIRS) {
      const ni = ai + di, nj = aj + dj; if (ni < 0 || nj < 0 || ni >= RN_W || nj >= RN_H) continue;
      const n = nj * RN_W + ni; if (closed[n] || (b[n] && n !== g0)) continue;
      const pitch = Math.atan((ha - h[n]) / L) * DEG;
      const sN = Math.max(s[a], s[n]);
      let sl = sN, mult = 1;
      if (grade && diff >= 0 && sN > hi - 1) { const sp = Math.max(0, pitch) + 4; if (sp < sN) { sl = sp; mult += (sN - sp) * 0.04; } }
      if (sl > hi - 1) mult += 1.5 + ((sl - hi + 1) / 1.6) ** 2 * 4;
      if (sl >= 44.5) mult += 300;
      if (diff >= 1 && sl < lo) mult += (lo - sl) / lo * 0.45;
      if (pitch < -1.2) mult += 40 + (-pitch) * 12; else if (pitch < 1) mult += 0.5;
      mult += t[n] * 0.4 + avoid[n];
      const ng = g[a] + L * mult;
      if (ng < g[n]) { g[n] = ng; came[n] = a; push(n, ng + H(n)); }
    }
  }
  if (came[g0] < 0 && g0 !== s0) return null;
  const path = []; for (let n = g0; n >= 0; n = came[n]) { path.push([Math.min(WM, (n % RN_W) * RS), Math.min(HM, ((n / RN_W) | 0) * RS)]); if (n === s0) break; }
  path.reverse(); path[0] = [ax, ay]; path[path.length - 1] = [bx, by];
  return { pts: path, cost: g[g0] };
}

// smooth a raw route, work out where it must be graded, and predict its rating
function routeFinish(raw, diff, grade, w) {
  if (raw.length < 2) return null;
  const pts = resample(chaikin(raw, 2), 6), n = pts.length;
  const h = pts.map(p => hAt(p[0], p[1])), cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const terr = pts.map(p => slopeAt(p[0], p[1])), pitch = [];
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3); pitch.push(Math.atan(Math.max(0, h[a] - h[b]) / Math.max(1, cum[b] - cum[a])) * DEG); }
  const hi = diff < 0 ? 44 : BAND_HI[diff];
  let mask = new Float32Array(n);
  if (grade && diff >= 0) {
    for (let i = 0; i < n; i++) if (terr[i] > hi - 0.5 && pitch[i] + 2 < terr[i]) mask[i] = 1;
    const m2 = new Float32Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = -4; k <= 4; k++) v = Math.max(v, mask[clamp(i + k, 0, n - 1)]); m2[i] = v; }
    for (let i = 0; i < n; i++) { let v = 0, c = 0; for (let k = -3; k <= 3; k++) { v += m2[clamp(i + k, 0, n - 1)]; c++; } mask[i] = v / c; }
  }
  const pred = terr.map((a, i) => lerp(a, Math.min(a, pitch[i] + 1.5), mask[i]));
  let p90 = 0; for (let i = 0; i < n - 1; i++) { let j = i, m = pred[i]; while (j < n - 1 && cum[j] - cum[i] < 30) { j++; m = Math.min(m, pred[j]); } if (cum[j] - cum[i] >= 24 && m > p90) p90 = m; }
  let uphill = -1; for (let i = 0; i < n - 1 && uphill < 0; i++) { let j = i; while (j < n - 1 && cum[j] - cum[i] < 30) j++; if (h[j] - h[i] > 4 + (cum[j] - cum[i]) * 0.04) uphill = i; }
  let graded = 0; for (let i = 1; i < n; i++) if (mask[i] > 0.5) graded += cum[i] - cum[i - 1];
  const len = cum[n - 1], vert = h[0] - h[n - 1];
  const rd = p90 < 14 ? 0 : p90 < 22 ? 1 : p90 < 31 ? 2 : 3;
  let avg = 0; for (let i = 0; i < n; i++) avg += pred[i]; avg /= n;
  return { pts, h, cum, pred, mask, len, vert, p90, diff: rd, uphill, graded, avg, trees: treesNear(pts, w / 2), cliff: p90 >= 45 };
}

// ---- cut and fill along a run so its surface follows a smooth, always-descending profile ----
function gradeTrail(pts, mask, w) {
  const n = pts.length; if (!mask.some(v => v > 0.05)) return false;
  const h = pts.map(p => hAt(p[0], p[1])), hs = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -4; k <= 4; k++) { const j = clamp(i + k, 0, n - 1); s += h[j]; c++; } hs[i] = s / c; }
  for (let i = 1; i < n; i++) hs[i] = Math.min(hs[i], hs[i - 1] - 0.05);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const reach = w / 2 + 46;
  pts.forEach((p, i) => { if (mask[i] > 0.02) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } });
  const i0 = Math.max(1, Math.floor((x0 - reach) / HC)), i1 = Math.min(VW - 2, Math.ceil((x1 + reach) / HC)), j0 = Math.max(1, Math.floor((y0 - reach) / HC)), j1 = Math.min(VH - 2, Math.ceil((y1 + reach) / HC));
  const lock = lockGrid(), sub = pts.map((p, i) => i).filter(i => mask[i] > 0.02 || mask[Math.max(0, i - 6)] > 0.02 || mask[Math.min(n - 1, i + 6)] > 0.02);
  const sp = sub.map(i => pts[i]);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * VW + i; if (lock[k]) continue;
    const x = i * HC, y = j * HC, pd = polyDist(x, y, sp); const d = pd[0]; if (d > reach) continue;
    const ia = sub[pd[1]], ib = sub[Math.min(sub.length - 1, pd[1] + 1)], u = pd[2];
    const wm = lerp(mask[ia], mask[ib], u); if (wm <= 0.01) continue;
    const target = lerp(hs[ia], hs[ib], u), diff = Math.abs(HT[k] - target), bank = Math.min(46, diff * 1.15 + 4);
    const f = d <= w / 2 ? 1 : smoothstep(w / 2 + bank, w / 2, d);
    HT[k] = lerp(HT[k], target, f * wm);
  }
  computeDerived(j0 - 2, j1 + 2, i0 - 2, i1 + 2);
  const bx0 = i0 * HC, bx1 = i1 * HC, by0 = j0 * HC, by1 = j1 * HC;
  for (let cy = Math.floor(by0 / TCH); cy <= Math.floor(by1 / TCH); cy++) for (let cx = Math.floor(bx0 / TCH); cx <= Math.floor(bx1 / TCH); cx++) if (cx >= 0 && cy >= 0 && cx < TCW && cy < TCHN) treeDirty.add(cx + cy * TCW);
  paintTerrain(bx0 - 20, bx1 + 20, by0 - 20, by1 + 20);
  for (const L of allLifts()) if (Math.max(L.x0, L.x1) > bx0 - 30 && Math.min(L.x0, L.x1) < bx1 + 30 && Math.max(L.y0, L.y1) > by0 - 30 && Math.min(L.y0, L.y1) < by1 + 30) { computeLift(L); L.gv = (L.gv || 0) + 1; }
  for (const t of allTrails()) if (t.maxX > bx0 && t.minX < bx1 && t.pts.some(p => p[1] > by0 && p[1] < by1)) { computeTrail(t); t.gv = (t.gv || 0) + 1; }
  worldEdited = true;
  for (let i = 0; i < n; i += 4) if (mask[i] > 0.5) puff(pts[i][0], pts[i][1], 3, 1, 1);
  return true;
}

// ---- the planning session ----
function routeEndSnap(g) {
  const s = snapTrailEnd([g.x, g.y]); if (s) return { x: s[0], y: s[1], snap: true };
  return { x: g.x, y: g.y, snap: false };
}
function routeLeg(a, b) {
  const r = routeSearch(a.x, a.y, b.x, b.y, UI.routeDiff, UI.routeGrade);
  return r ? r.pts : [[a.x, a.y], [b.x, b.y]];
}
function routeRecalc(all) {
  const R0 = UI.route; if (!R0) return;
  if (all || R0.legs.length !== R0.wp.length - 1) { routePrep(); R0.legs = []; for (let i = 0; i < R0.wp.length - 1; i++) R0.legs.push(routeLeg(R0.wp[i], R0.wp[i + 1])); }
  routeCompose();
}
function routeCompose() {
  const R0 = UI.route; const raw = [];
  R0.legs.forEach((l, i) => { for (let k = i ? 1 : 0; k < l.length; k++) raw.push(l[k]); });
  if (R0.hover) for (let k = raw.length ? 1 : 0; k < R0.hover.length; k++) raw.push(R0.hover[k]);
  R0.res = raw.length > 1 ? routeFinish(raw, UI.routeDiff, UI.routeGrade, TRAIL_W[UI.trailW]) : null;
  R0.ver = (R0.ver || 0) + 1;
  if (UI.tool === 'trail') renderFly();
}
function routeStatus(res) {
  if (!res) return { ok: false, msg: '' };
  if (res.len < 150) return { ok: false, msg: 'Too short: a run needs at least 150 m.' };
  if (res.uphill >= 0) return { ok: false, msg: 'Part of this route climbs. Move the end lower or add a bend.' };
  if (res.vert < 25) return { ok: false, msg: 'Not enough vertical drop.' };
  if (res.cliff) return { ok: false, msg: 'The route crosses a cliff. Add a bend to go around it.' };
  return { ok: true, msg: '' };
}
function routeClick(x, y, g, dbl) {
  if (UI.trailMode !== 'route' || !g) return;
  const R0 = UI.route;
  if (!R0) {
    const s = snapTrailStart(g); routePrep();
    UI.route = { wp: [{ x: s.x, y: s.y }], legs: [], hover: null, end: false };
    sfx('click'); updateHint(); renderFly(); return;
  }
  if (R0.end) return;
  if (dbl && R0.wp.length >= 2) { R0.hover = null; R0.end = true; routeCompose(); updateHint(); return; }
  const e = routeEndSnap(g), last = R0.wp[R0.wp.length - 1];
  if (hyp(e.x - last.x, e.y - last.y) < 20) return;
  R0.wp.push(e); R0.legs.push(R0.hover && R0.hoverTo && hyp(R0.hoverTo.x - e.x, R0.hoverTo.y - e.y) < 1 ? R0.hover : routeLeg(last, e)); R0.hover = null;
  if (e.snap) R0.end = true;
  sfx('click'); routeCompose(); updateHint();
}
function routeHover(g) {
  const R0 = UI.route; if (!R0 || R0.end || !g || UI.trailMode !== 'route') return;
  const e = routeEndSnap(g), last = R0.wp[R0.wp.length - 1];
  const key = rNode(e.x, e.y); if (key === R0.hoverKey) return;
  const now = performance.now(); if (now - (R0.hoverT || 0) < 45) return;
  R0.hoverT = now; R0.hoverKey = key; R0.hoverTo = e;
  R0.hover = hyp(e.x - last.x, e.y - last.y) > 20 ? routeLeg(last, e) : null;
  routeCompose();
}
function routeUndo() {
  const R0 = UI.route; if (!R0) return false;
  if (R0.end) { R0.end = false; if (R0.edit) return true; }
  if (R0.wp.length > 1) { R0.wp.pop(); R0.legs.pop(); R0.hover = null; R0.hoverKey = -1; routeCompose(); } else UI.route = null;
  updateHint(); renderFly(); return true;
}
function routeCancel() { UI.route = null; R.prevKey = ''; updateHint(); if (UI.tool === 'trail') renderFly(); }
function routeBuild() {
  const R0 = UI.route; if (!R0 || !R0.res) return;
  const res = R0.res, st = routeStatus(res); if (!st.ok) { toast(st.msg, 'bad'); sfx('error'); return; }
  const w = TRAIL_W[UI.trailW];
  const edit = R0.edit && (G.trails.includes(R0.edit) || G.projects.includes(R0.edit)) ? R0.edit : null;
  let name = null; if (edit) { name = edit.name; demolish(edit); if (UI.sel === edit) selectObj(null); }
  if (UI.routeGrade) gradeTrail(res.pts, res.mask, w);
  const r = trailCheck(res.pts, w);
  if (!r.ok) { toast(r.msg, 'bad'); sfx('error'); return; }
  r.trees = treesNear(r.pts, w / 2);
  const t = doBuildTrail(r, w, name);
  t.target = UI.routeDiff; t.wps = R0.wp.map(p => ({ x: p.x, y: p.y }));
  rebuildNetwork(); conditionsUpdate();
  UI.route = null; R.prevKey = ''; updateHint(); renderFly();
  return t;
}
function reshapeTrail(t) {
  setTool('trail'); UI.trailMode = 'route';
  if (t.target !== undefined) UI.routeDiff = t.target; else UI.routeDiff = t.diff;
  UI.trailW = Object.keys(TRAIL_W).reduce((a, k) => Math.abs(TRAIL_W[k] - t.w) < Math.abs(TRAIL_W[a] - t.w) ? k : a, 'normal');
  let wp = t.wps;
  if (!wp) { const n = clamp(Math.round(t.len / 220), 1, 8); wp = []; for (let i = 0; i <= n; i++) { const p = trailPoint(t, t.len * i / n); wp.push({ x: p[0], y: p[1] }); } }
  // keep the run's own line between handles until a handle is moved
  const legs = []; let ci = 0;
  for (let i = 0; i < wp.length - 1; i++) { const a = nearestIdx(t.pts, wp[i + 1]); const seg = t.pts.slice(ci, Math.max(ci + 2, a + 1)).map(p => [p[0], p[1]]); legs.push(seg); ci = a; }
  routePrep();
  UI.route = { wp: wp.map(p => ({ x: p.x, y: p.y })), legs, hover: null, end: true, edit: t };
  routeCompose(); updateHint(); flyTo(t);
}
function nearestIdx(pts, p) { let b = 0, bd = 1e18; for (let i = 0; i < pts.length; i++) { const d = (pts[i][0] - p.x) ** 2 + (pts[i][1] - p.y) ** 2; if (d < bd) { bd = d; b = i; } } return b; }

// ---- drag handles: move a bend, or pull the line to add one ----
function routeHit(x, y) {
  const R0 = UI.route; if (!R0 || UI.trailMode !== 'route') return null;
  for (let i = 0; i < R0.wp.length; i++) { const p = R0.wp[i], s = toScreen(p.x, p.y, hAt(p.x, p.y) + 1); if (s && hyp(s[0] - x, s[1] - y) < 16) return { i }; }
  if (!R0.end) return null;
  let best = null, bd = 10;
  R0.legs.forEach((l, li) => { for (let k = 1; k < l.length - 1; k++) { const s = toScreen(l[k][0], l[k][1], hAt(l[k][0], l[k][1]) + 1); if (s) { const d = hyp(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = { leg: li }; } } } });
  return best;
}
function routeHandleDown(x, y) {
  const h = routeHit(x, y); if (!h) return false;
  const R0 = UI.route;
  if (h.leg !== undefined) { const g = screenToGround(x, y); if (!g) return false; R0.wp.splice(h.leg + 1, 0, { x: g.x, y: g.y }); R0.legs.splice(h.leg, 1, [], []); h.i = h.leg + 1; R0.dirty = [h.i - 1, h.i]; }
  UI.routeDrag = { i: h.i, moved: false }; return true;
}
function routeHandleMove(x, y) {
  const D = UI.routeDrag; if (!D) { const h = routeHit(x, y); cv.style.cursor = h ? (h.i !== undefined ? 'grab' : 'copy') : 'crosshair'; return false; }
  const g = screenToGround(x, y); if (!g) return true;
  const R0 = UI.route, i = D.i, last = i === R0.wp.length - 1;
  const p = i === 0 ? snapTrailStart(g) : last ? routeEndSnap(g) : { x: g.x, y: g.y };
  R0.wp[i] = { x: p.x, y: p.y }; D.moved = true;
  const now = performance.now(); if (now - (D.t || 0) < 50) return true; D.t = now;
  if (i > 0) R0.legs[i - 1] = routeLeg(R0.wp[i - 1], R0.wp[i]);
  if (i < R0.wp.length - 1) R0.legs[i] = routeLeg(R0.wp[i], R0.wp[i + 1]);
  routeCompose(); return true;
}
function routeHandleUp() {
  const D = UI.routeDrag; if (!D) return false; UI.routeDrag = null;
  const R0 = UI.route, i = D.i;
  if (i > 0) R0.legs[i - 1] = routeLeg(R0.wp[i - 1], R0.wp[i]);
  if (i < R0.wp.length - 1) R0.legs[i] = routeLeg(R0.wp[i], R0.wp[i + 1]);
  routeCompose(); return true;
}

// ---- run suggestions for a lift ----
function suggestRuns(L) {
  routePrep();
  const sx = L.exitX, sy = L.exitY, ex = L.x0 - L.ux * 14, ey = L.y0 - L.uy * 14, out = [];
  const w = TRAIL_W.normal;
  for (const d of [0, 1, 2, 3]) {
    const r = routeSearch(sx, sy, ex, ey, d, true); if (!r) continue;
    const res = routeFinish(r.pts, d, true, w); if (!res || !routeStatus(res).ok) continue;
    if (res.diff !== d) continue;
    if (out.some(o => { let c = 0; for (let i = 0; i < res.pts.length; i += 5) if (polyDist(res.pts[i][0], res.pts[i][1], o.res.pts)[0] < 40) c++; return c > res.pts.length / 5 * 0.6; })) continue;
    out.push({ d, res, wp: [{ x: sx, y: sy }, { x: ex, y: ey }], raw: r.pts });
    // spread the next suggestion away from this one
    for (const p of res.pts) { const i0 = Math.round(p[0] / RS), j0 = Math.round(p[1] / RS); for (let j = j0 - 6; j <= j0 + 6; j++) for (let i = i0 - 6; i <= i0 + 6; i++) if (i >= 0 && j >= 0 && i < RN_W && j < RN_H) { const dd = hyp(i - i0, j - j0); if (dd < 6) RG.avoid[j * RN_W + i] = Math.max(RG.avoid[j * RN_W + i], (1 - dd / 6) * 0.9); } }
  }
  UI.suggest = { L, list: out, ver: (UI.suggest ? UI.suggest.ver : 0) + 1 };
  return out;
}
function buildSuggestion(i) {
  const S = UI.suggest; if (!S || !S.list[i]) return;
  const s = S.list[i]; UI.routeDiff = s.d; UI.routeGrade = true; UI.trailW = 'normal';
  UI.route = { wp: s.wp, legs: [s.raw], hover: null, end: true }; routeCompose();
  const t = routeBuild(); if (t) { S.list.splice(i, 1); S.ver++; }
  return t;
}
function openSuggestion(i) {
  const S = UI.suggest; if (!S || !S.list[i]) return;
  const s = S.list[i]; setTool('trail'); UI.trailMode = 'route'; UI.routeDiff = s.d; UI.routeGrade = true;
  routePrep(); UI.route = { wp: s.wp.map(p => ({ ...p })), legs: [s.raw], hover: null, end: true }; routeCompose(); updateHint();
}

// ---- profile chart and flyout ----
const BAND_COL = ['#2a9d4b', '#1d63d6', '#15191d', '#b0121f'];
const bandOf = a => a < 14 ? 0 : a < 22 ? 1 : a < 31 ? 2 : 3;
function profileSVG(res, W = 276, Hh = 92) {
  const n = res.pts.length, hmin = Math.min(...res.h), hmax = Math.max(...res.h), span = Math.max(30, hmax - hmin);
  const X = i => (res.cum[i] / res.len * W).toFixed(1), Y = i => (6 + (1 - (res.h[i] - hmin) / span) * (Hh - 12)).toFixed(1);
  let polys = '', i = 0;
  while (i < n - 1) {
    const b = bandOf(res.pred[i]); let j = i; while (j < n - 1 && bandOf(res.pred[j]) === b) j++;
    let d = `M${X(i)} ${Hh}`; for (let k = i; k <= j; k++) d += `L${X(k)} ${Y(k)}`; d += `L${X(j)} ${Hh}Z`;
    polys += `<path d="${d}" fill="${BAND_COL[b]}" opacity="${b === 2 ? 0.85 : 0.78}"/>`; i = j;
  }
  let line = ''; for (let k = 0; k < n; k++) line += (k ? 'L' : 'M') + X(k) + ' ' + Y(k);
  let gl = ''; for (let k = 0; k < n; k++) if (res.mask[k] > 0.5) gl += `<rect x="${X(k)}" y="${Hh - 4}" width="${(6 / res.len * W + 0.6).toFixed(1)}" height="4" fill="#e8a317"/>`;
  return `<svg class="prof" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" role="img" aria-label="Elevation profile">${polys}<path d="${line}" stroke="#fff" stroke-width="1.6" fill="none"/>${gl}</svg>
  <div class="profax"><span>${Math.round(hmax).toLocaleString('en-US')} m</span><span>${fmtDist(res.len)}</span><span>${Math.round(hmin).toLocaleString('en-US')} m</span></div>`;
}
function routeCard() {
  const R0 = UI.route, res = R0 && R0.res;
  if (!R0) return `<p class="flynote">Click a lift's top station (or any point on the mountain) to start. Then click where the run should finish: a lift's bottom station, another run, or anywhere for a bend.</p><p class="flynote">The route bends around ground that is too steep for the colour you chose. Allow catwalks and it cuts a graded track across steep faces instead.</p>`;
  if (!res) return `<p class="flynote">Now click where the run should finish.</p>`;
  const st = routeStatus(res), hit = res.diff === UI.routeDiff;
  return `${profileSVG(res)}
  <div class="kv"><span>Rated</span><b>${diffBadge(res.diff, 13)} ${DIFF[res.diff].short} · ${Math.round(res.p90)}° steepest</b>
  <span>Length</span><b>${fmtDist(res.len)}</b><span>Vertical drop</span><b>${Math.round(res.vert)} m</b><span>Average pitch</span><b>${Math.round(res.avg)}°</b>
  <span>Trees to clear</span><b>${res.trees}</b>${res.graded > 1 ? `<span>Graded catwalk</span><b>${fmtDist(res.graded)}</b>` : ''}</div>
  ${!st.ok ? `<div class="warnbox">${st.msg}</div>` : !hit && UI.routeDiff >= 0 ? `<div class="warnbox">No ${DIFF[UI.routeDiff].short.toLowerCase()} line fits between these points${UI.routeGrade ? '' : ' without catwalks'}. ${res.diff > UI.routeDiff ? 'Try a lower finish, add a bend, or allow catwalks.' : 'The ground here is gentler than that.'}</div>` : ''}
  ${R0.end ? `<p class="flynote">Drag a white dot to move a bend. Drag the line to add one.</p><div class="row"><button class="btn pri" id="rBuild" ${st.ok ? '' : 'disabled'}>${R0.edit ? 'Apply new line' : 'Build run'}</button><button class="btn" id="rBack">Undo</button><button class="btn" id="rCancel">Discard</button></div>`
      : `<p class="flynote">Click to add a bend. Click a lift's bottom station or another run to finish, or double-click anywhere.</p><div class="row"><button class="btn" id="rBack">Undo</button><button class="btn" id="rCancel">Discard</button></div>`}`;
}
function trailFly() {
  const route = UI.trailMode === 'route';
  const diffs = [0, 1, 2, 3].map(d => `<button data-rd="${d}" class="${UI.routeDiff === d ? 'on' : ''}" title="${DIFF[d].name}">${diffBadge(d, 13)}<span>${DIFF[d].short === 'Double black' ? 'Expert' : DIFF[d].short}</span></button>`).join('');
  return `<h3>Trails</h3>
  <div class="seg"><button data-tm="route" class="${route ? 'on' : ''}">Auto route</button><button data-tm="draw" class="${route ? '' : 'on'}">Freehand</button></div>
  ${route ? `<div class="flab">Aim for</div><div class="seg diffs">${diffs}</div>` : ''}
  <div class="flab">Width</div><div class="seg">${Object.keys(TRAIL_W).map(k => `<button data-tw="${k}" class="${UI.trailW === k ? 'on' : ''}">${k[0].toUpperCase() + k.slice(1)} ${TRAIL_W[k]} m</button>`).join('')}</div>
  ${route ? `<label class="tog"><input type="checkbox" id="rGrade" ${UI.routeGrade ? 'checked' : ''}><span>Cut graded catwalks across faces that are too steep</span></label>` : ''}
  <label class="tog"><input type="checkbox" id="slopeTg" ${UI.slopeView ? 'checked' : ''}><span>Show slope colours on the ground</span></label>
  <div id="rCard">${route ? routeCard() : `<p class="flynote">Drag downhill to paint a run by hand. It is rated by its steepest 30 m stretch: green under 14°, blue to 22°, black to 31°, double black to 45°.</p>`}</div>`;
}
function bindTrailFly(f) {
  f.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { UI.trailMode = b.dataset.tm; if (UI.trailMode !== 'route') UI.route = null; R.prevKey = ''; renderFly(); updateHint(); sfx('click'); });
  f.querySelectorAll('[data-rd]').forEach(b => b.onclick = () => { UI.routeDiff = +b.dataset.rd; sfx('click'); if (UI.route) routeRecalc(true); else renderFly(); });
  f.querySelectorAll('[data-tw]').forEach(b => b.onclick = () => { UI.trailW = b.dataset.tw; sfx('click'); if (UI.route) routeCompose(); else renderFly(); });
  const g = $('#rGrade'); if (g) g.onchange = () => { UI.routeGrade = g.checked; if (UI.route) routeRecalc(true); };
  $('#slopeTg').onchange = e => { UI.slopeView = e.target.checked; UI.slopeAuto = UI.slopeView; };
  const bb = $('#rBuild'); if (bb) bb.onclick = () => routeBuild();
  const bk = $('#rBack'); if (bk) bk.onclick = () => { routeUndo(); sfx('click'); };
  const bc = $('#rCancel'); if (bc) bc.onclick = () => { routeCancel(); sfx('click'); };
}

// ---- 3D preview of the route and of suggestions ----
function routePreview(add) {
  const R0 = UI.route; if (!R0) return;
  const res = R0.res;
  if (res && res.pts.length > 1) {
    const pts = groundPts(res.pts, 1.4), st = routeStatus(res);
    add(ribbon(pts, '#ffffff', { px: 7, opacity: 0.75, order: 6 }));
    add(ribbon(pts, res.pred.map((a, i) => (res.uphill >= 0 && i >= res.uphill && i < res.uphill + 8) || !st.ok && res.cliff && a >= 45 ? '#d7263d' : BAND_COL[bandOf(a)]), { px: 3.6, order: 7 }));
    const gp = []; res.pts.forEach((p, i) => { if (res.mask[i] > 0.5) gp.push([p[0], p[1], hAt(p[0], p[1]) + 1.6]); else if (gp.length) { if (gp.length > 1) add(ribbon(gp.splice(0), '#e8a317', { px: 1.6, dash: 6, order: 8 })); else gp.length = 0; } });
    if (gp.length > 1) add(ribbon(gp, '#e8a317', { px: 1.6, dash: 6, order: 8 }));
  }
  R0.wp.forEach((p, i) => {
    const r = i === 0 || i === R0.wp.length - 1 ? 9 : 7;
    add(ribbon(circlePts(p.x, p.y, r, 1.5, 28), '#15191d', { px: 5, order: 9 }));
    add(ribbon(circlePts(p.x, p.y, r, 1.5, 28), '#ffffff', { px: 2.6, order: 10 }));
  });
}
function routeKey() { const R0 = UI.route; return R0 ? 'r' + (R0.ver || 0) + ':' + R0.wp.length : ''; }
function syncSuggest() {
  const S = UI.suggest, key = S && UI.sel === S.L ? 's' + S.ver : '';
  if (key === R.sugKey) return; R.sugKey = key;
  if (!R.sugRoot) { R.sugRoot = new THREE.Group(); R.scene.add(R.sugRoot); }
  while (R.sugRoot.children.length) disposeObj(R.sugRoot.children[0]);
  if (!key) return;
  for (const s of S.list) {
    const pts = groundPts(s.res.pts, 1.3);
    R.sugRoot.add(ribbon(pts, '#ffffff', { px: 6, opacity: 0.6, order: 6 }));
    R.sugRoot.add(ribbon(pts, BAND_COL[s.d], { px: 3, dash: 14, order: 7 }));
  }
}
