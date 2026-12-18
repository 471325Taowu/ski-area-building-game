// ---------- world state & construction ----------
let G = null;
let skiers = [];
const emptyLedger = () => ({ visitors: 0, tickets: 0, food: 0, rental: 0, lessons: 0, lodging: 0, ops: 0, staff: 0, snow: 0, groom: 0, build: 0, refunds: 0 });
const incomeOf = l => l.tickets + l.food + l.rental + l.lessons + l.lodging + l.refunds;
const expenseOf = l => l.ops + l.staff + l.snow + l.groom;

function newGameState(opts) {
  return {
    v: 1, seed: opts.seed, name: opts.name || 'Powderline', diff: opts.diff || 'std',
    money: 1e15, year: 1, day: 0, clock: 11.75 * 3600, speed: 1, paused: false,
    ticket: 49, lifts: [], trails: [], blds: [], projects: [], crews: 3, nid: 1, rep: 50, goals: {}, fb: {},
    wx: { cond: 'sunny', hi: -4, lo: -9, newSnow: 0, base: 160, dry: 0, snowingNow: 0, amt: 0 },
    today: emptyLedger(), season: emptyLedger(), history: [], snowmaking: true,
    bestDay: 0, totalVisitors: 0, usedNames: {}, dayStats: { happySum: 0, happyN: 0, injuries: 0, peak: 0 },
    seasonNo: 1, started: true, tut: 0, mode: 'build', decor: [],
  };
}
const nid = () => G.nid++;
function uniqName(list, fallback) {
  const free = list.filter(n => !G.usedNames[n]);
  let n = free.length ? pick(free) : fallback + ' ' + (Object.keys(G.usedNames).length + 1);
  G.usedNames[n] = 1; return n;
}
function spend(amount, cat = 'build') {
  if (G.mode === 'build') return;
  G.money -= amount; G.today[cat] = (G.today[cat] || 0) + amount; G.season[cat] = (G.season[cat] || 0) + amount;
}
function earn(amount, cat) {
  return;
  G.money += amount; G.today[cat] += amount; G.season[cat] += amount;
}

// ---------- lifts ----------
function liftCheck(type, x0, y0, x1, y1) {
  const T = LIFT_TYPES[type];
  let z0 = hAt(x0, y0), z1 = hAt(x1, y1);
  if (z1 < z0) { [x0, y0, x1, y1] = [x1, y1, x0, y0];[z0, z1] = [z1, z0]; }
  const len2d = hyp(x1 - x0, y1 - y0), vert = z1 - z0, len = hyp(len2d, vert);
  const ang = Math.atan2(vert, Math.max(1, len2d)) * DEG;
  const cost = Math.round((T.base + T.perM * len) / 1000) * 1000;
  const r = { ok: true, msg: '', x0, y0, x1, y1, len, vert, cost, ang };
  if (len < T.minL) { r.ok = false; r.msg = `Too short: a ${T.name} needs at least ${T.minL} m`; }
  else if (len > T.maxL) { r.ok = false; r.msg = `Too long: a ${T.name} can span at most ${fmtDist(T.maxL)}`; }
  else if (vert < 8) { r.ok = false; r.msg = 'A lift has to climb: pick a higher top station'; }
  else if (T.maxSlope && ang > T.maxSlope) { r.ok = false; r.msg = `Too steep for a ${T.name} (${ang.toFixed(0)}° > ${T.maxSlope}°)`; }
  else if (cost > G.money) { r.ok = false; r.msg = `Not enough money (${fmtMoney(cost)})`; }
  else {
    for (const b of allBlds()) {
      if (b.type === 'snowgun') continue;
      const rad = Math.max(b.w, b.h) * CELL * 0.5 + 4;
      if (segDist(b.x, b.y, x0, y0, x1, y1)[0] < rad) { r.ok = false; r.msg = `The line runs into the ${BLD_TYPES[b.type].name}`; break; }
    }
  }
  return r;
}

// how far a cable sags mid-span, and how far the carrier hangs below it
const sagOf = (T, span) => T.tram ? Math.min(48, span * 0.045) : Math.min(6, span * 0.02);
const hangOf = T => T.hang || 3.4;
// aerial tram: two cabins shuttle; each trip accelerates, cruises, slows into the station, then waits
function tramPlan(L) {
  const T = L.T, v = T.speed, a = 0.55, len = L.clen || L.len, dA = v * v / (2 * a);
  const run = len > 2 * dA ? len / v + v / a : 2 * Math.sqrt(len / a);
  return { v, a, run, dwell: T.dwell, cyc: run + T.dwell, len };
}
function tramProf(P, t) { // distance travelled t seconds after leaving the station
  const { v, a, run, len } = P; t = clamp(t, 0, run);
  const tA = Math.min(v / a, run / 2), vm = a * tA, dA = 0.5 * a * tA * tA;
  if (t < tA) return 0.5 * a * t * t;
  if (t > run - tA) { const r = run - t; return len - 0.5 * a * r * r; }
  return dA + (t - tA) * vm;
}
function liftCap(L) { const T = L.T; if (!T.tram) return T.cap; return Math.round(T.seats * 3600 / tramPlan(L).cyc / 10) * 10; }
function computeLift(L) {
  const T = LIFT_TYPES[L.type];
  L.T = T;
  L.z0 = hAt(L.x0, L.y0); L.z1 = hAt(L.x1, L.y1);
  L.len2d = hyp(L.x1 - L.x0, L.y1 - L.y0); L.vert = L.z1 - L.z0; L.len = hyp(L.len2d, L.vert);
  L.ux = (L.x1 - L.x0) / L.len2d; L.uy = (L.y1 - L.y0) / L.len2d;
  L.px = -L.uy; L.py = L.ux;
  // cable points
  const st = T.surface ? (T.belt ? 0.6 : 1.1) : T.tram ? 15 : 5.5;
  let cp = [];
  if (T.surface) {
    const n = Math.max(2, Math.ceil(L.len2d / 12));
    for (let k = 0; k <= n; k++) { const t = k / n, x = L.x0 + (L.x1 - L.x0) * t, y = L.y0 + (L.y1 - L.y0) * t; cp.push({ x, y, z: hAt(x, y) + st, t }); }
    L.towers = [];
    if (T.towerSp) { const n2 = Math.max(1, Math.round(L.len2d / T.towerSp)); for (let k = 1; k < n2; k++) { const t = k / n2, x = L.x0 + (L.x1 - L.x0) * t, y = L.y0 + (L.y1 - L.y0) * t; L.towers.push({ x, y, g: hAt(x, y), t }); } }
  } else {
    const at = (t, h) => { const x = L.x0 + (L.x1 - L.x0) * t, y = L.y0 + (L.y1 - L.y0) * t; return { x, y, g: hAt(x, y), t, h: h || T.towerH }; };
    const zOf = (p, i, arr) => (i === 0 || i === arr.length - 1) ? p.g + st : p.g + p.h;
    let pts;
    if (L.man) { // towers placed by hand
      L.man.sort((a, b) => a.t - b.t);
      pts = [at(0), ...L.man.map(m => at(m.t, m.h)), at(1)];
    } else {
      const n = Math.max(1, Math.round(L.len2d / T.towerSp));
      const ts = [0]; for (let k = 1; k < n; k++) ts.push(k / n); ts.push(1);
      pts = ts.map(t => at(t));
      // insert towers where terrain pokes through cable
      for (let iter = 0; iter < 40; iter++) {
        let worst = 0, wt = -1, wi = -1;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1], za = zOf(a, i, pts), zb = zOf(b, i + 1, pts);
          const span = (b.t - a.t) * L.len2d;
          for (let s = 1; s < 12; s++) { // the chairs hang 3.4 m under a cable that sags between towers
            const u = s / 12, t = a.t + (b.t - a.t) * u, p = at(t), cz = za + (zb - za) * u - Math.sin(u * PI) * sagOf(T, span);
            const v = p.g + hangOf(T) + (T.tram ? 6 : 1.2) - cz; if (v > worst) { worst = v; wt = t; wi = i; }
          }
        }
        if (wi < 0) break;
        pts.splice(wi + 1, 0, at(wt, T.tram ? clamp(Math.round(T.towerH + worst * 1.3), T.towerH, 70) : undefined)); // a tram gets one tall tower rather than several short ones
      }
    }
    cp = pts.map((p, i) => ({ x: p.x, y: p.y, z: zOf(p, i, pts), t: p.t }));
    L.towers = pts.slice(1, -1);
    // clearance check: where would the chairs drag through the snow?
    L.low = [];
    for (let i = 0; i < cp.length - 1; i++) {
      const a = cp[i], b = cp[i + 1], span = hyp(b.x - a.x, b.y - a.y);
      for (let s = 1; s < 12; s++) {
        const u = s / 12, x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u;
        const cz = a.z + (b.z - a.z) * u - Math.sin(u * PI) * sagOf(T, span);
        if (cz - hangOf(T) < hAt(x, y) + 0.6) L.low.push({ x, y, z: cz });
      }
    }
  }
  const cum = [0];
  for (let i = 1; i < cp.length; i++) cum.push(cum[i - 1] + hyp(cp[i].x - cp[i - 1].x, cp[i].y - cp[i - 1].y, cp[i].z - cp[i - 1].z));
  if (!L.low) L.low = [];
  L.cp = cp; L.cum = cum; L.clen = cum[cum.length - 1];
  L.spacing = T.tram ? L.clen * 2 + 10 : T.seats * T.speed * 3600 / T.cap;
  L.rideTime = T.tram ? tramPlan(L).run : L.clen / T.speed;
  L.exitX = L.x1 + L.ux * 10; L.exitY = L.y1 + L.uy * 10;
  if (!L.trips) { L.trips = []; L.queue = []; L.phase = 0; L.ridesToday = 0; L.ridesSeason = 0; L.waitAvg = 0; }
}
// detachable lifts: the carrier crawls through the station, then accelerates out onto the line.
// u is the even running distance (what the simulation counts); the result is where along the cable it is.
function detS(L, u) {
  const len = L.clen, cab = L.T.cabin, a = cab ? 26 : 18, b = a + (cab ? 36 : 30), r = 0.28;
  if (len < (a + b) * 2.5) return u;
  const m = (len - r * (a + b)) / (len - a - b);
  const g = v => v < a ? r * v : v < b ? r * a + (v - a) * r + (m - r) * (v - a) * (v - a) / (2 * (b - a)) : r * a + (b - a) * (r + m) / 2 + (v - b) * m;
  return u <= len / 2 ? g(u) : len - g(len - u);
}
function cableAt(L, s, ret = false) { // s distance along cable, returns {x,y,z}
  const c = L.cp, cum = L.cum; s = clamp(s, 0, L.clen);
  if (L.T.express && L.cum) s = detS(L, s);
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const a = c[lo], b = c[hi], u = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
  let x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, z = a.z + (b.z - a.z) * u;
  if (!L.T.surface) z -= Math.sin(u * PI) * sagOf(L.T, hyp(b.x - a.x, b.y - a.y));
  if (ret) { const o = L.T.surface ? 0 : L.T.sep || 3.2; x += L.px * o; y += L.py * o; }
  return { x, y, z };
}
function addLift(type, x0, y0, x1, y1, opts = {}) {
  const L = { id: opts.id || nid(), kind: 'lift', type, x0, y0, x1, y1, name: opts.name || uniqName(LIFT_NAMES, 'Lift'), open: opts.open !== false };
  if (opts.name) G.usedNames[opts.name] = 1;
  computeLift(L);
  if (opts.project) addProject(L, opts.project); else { L.built = true; G.lifts.push(L); }
  return L;
}

// ---------- trails ----------
function chaikin(pts, it = 2) {
  for (let k = 0; k < it; k++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(pts[pts.length - 1]); pts = out;
  }
  return pts;
}
function resample(pts, step = 6) {
  const out = [pts[0]]; let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let [ax, ay] = out[out.length - 1]; const [bx, by] = pts[i];
    let d = hyp(bx - ax, by - ay);
    while (d >= step) { const t = step / d; ax += (bx - ax) * t; ay += (by - ay) * t; out.push([ax, ay]); d = hyp(bx - ax, by - ay); }
  }
  const last = pts[pts.length - 1], lo = out[out.length - 1];
  if (hyp(last[0] - lo[0], last[1] - lo[1]) > step * 0.3) out.push([last[0], last[1]]);
  return out;
}
function trailStats(pts) {
  const n = pts.length, cum = [0], h = [];
  for (let i = 0; i < n; i++) { h.push(hAt(pts[i][0], pts[i][1])); if (i) cum.push(cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
  const len = cum[n - 1], vert = h[0] - h[n - 1];
  // difficulty uses the terrain's own steepness under the trail: the same number the slope colours show
  const ang = []; let uphill = -1;
  for (let i = 0; i < n - 1; i++) {
    ang.push(slopeAt(pts[i][0], pts[i][1]));
    let j = i; while (j < n - 1 && cum[j] - cum[i] < 30) j++;
    const dist = Math.max(1, cum[j] - cum[i]), drop = h[i] - h[j];
    if (-drop > 4 + dist * 0.04 && uphill < 0) uphill = i;
  }
  // rated by the steepest stretch at least 30 m long
  let p90 = 0, maxA = 0, ratedAt = 0;
  for (let i = 0; i < ang.length; i++) {
    maxA = Math.max(maxA, ang[i]);
    let j = i, m = ang[i]; while (j < ang.length - 1 && cum[j] - cum[i] < 30) { j++; m = Math.min(m, ang[j]); }
    if (cum[j] - cum[i] >= 24 || len < 40) { if (m > p90) { p90 = m; ratedAt = i; } }
  }
  const diff = p90 < 14 ? 0 : p90 < 22 ? 1 : p90 < 31 ? 2 : 3;
  return { cum, h, len, vert, ang, p90, maxA, diff, uphill, ratedAt, cliff: p90 >= 45 };
}
function treesNear(pts, r) {
  let c = 0; const minY = Math.min(...pts.map(p => p[1])) - r, maxY = Math.max(...pts.map(p => p[1])) + r;
  for (let j = Math.max(0, Math.floor(minY / CELL)); j <= Math.min(GH - 1, Math.floor(maxY / CELL)); j++)
    for (const t of treeRows[j]) { if (!t.a) continue; for (let i = 0; i < pts.length; i += 2) { const p = pts[i]; if (Math.abs(p[0] - t.x) < r && Math.abs(p[1] - t.y) < r && hyp(p[0] - t.x, p[1] - t.y) < r) { c++; break; } } }
  return c;
}
function trailCheck(raw, w) {
  if (raw.length < 2) return { ok: false, msg: 'Drag downhill to draw a trail', pts: raw };
  let pts = resample(chaikin(raw, 2), 6);
  const s = trailStats(pts);
  const r = { ok: true, msg: '', pts, ...s };
  r.cost = Math.round((s.len * (45 + w * 1.6)) / 500) * 500;
  if (s.len < 150) { r.ok = false; r.msg = 'Keep drawing: a trail needs at least 150 m'; }
  else if (s.uphill >= 0) { r.ok = false; r.msg = 'Trails must keep going downhill'; r.badAt = s.uphill; }
  else if (s.vert < 25) { r.ok = false; r.msg = 'Not enough vertical drop'; }
  else if (s.cliff) { r.ok = false; r.msg = 'Crosses a cliff (over 45°). Go around it or smooth it with the Terrain tools.'; r.badAt = s.ratedAt; }
  else if (r.cost > G.money) { r.ok = false; r.msg = `Not enough money (${fmtMoney(r.cost)})`; }
  return r;
}
function computeTrail(t) {
  const s = trailStats(t.pts);
  Object.assign(t, { cum: s.cum, h: s.h, len: s.len, vert: s.vert, diff: s.diff, p90: s.p90, maxA: s.maxA });
  const n = t.pts.length; t.sl = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); t.sl[i] = Math.atan(Math.max(-0.1, (s.h[a] - s.h[b])) / Math.max(1, s.cum[b] - s.cum[a])); }
  // normals for lateral offsets
  t.nx = new Float32Array(n); t.ny = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = t.pts[Math.max(0, i - 1)], b = t.pts[Math.min(n - 1, i + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], l = hyp(dx, dy) || 1; t.nx[i] = -dy / l; t.ny[i] = dx / l; }
  let minX = 1e9, maxX = -1e9; for (const p of t.pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); }
  t.minX = minX - t.w; t.maxX = maxX + t.w;
}
function addTrail(pts, w, opts = {}) {
  const t = { id: opts.id || nid(), kind: 'trail', pts, w, open: opts.open !== false, state: opts.state || 'groomed', wear: 0, made: opts.made || 0, runsToday: 0, runsSeason: 0, count: 0, snowDays: 0 };
  computeTrail(t);
  t.name = opts.name || uniqName(TRAIL_NAMES[t.diff], 'Trail');
  if (opts.name) G.usedNames[opts.name] = 1;
  t.groom = opts.groom !== undefined ? opts.groom : t.diff <= 2;
  if (opts.project) addProject(t, opts.project); else { t.built = true; G.trails.push(t); }
  return t;
}
function trailPoint(t, d) { // returns [x,y,i,u]
  const cum = t.cum; d = clamp(d, 0, t.len);
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const u = (d - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
  const a = t.pts[lo], b = t.pts[hi];
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, lo, u];
}

// ---------- buildings ----------
function bldCheck(type, cx, cy) {
  const T = BLD_TYPES[type];
  const r = { ok: true, msg: '', cost: T.cost };
  if (cx < 1 || cy < 1 || cx + T.w > GW - 1 || cy + T.h > GH - 1) { r.ok = false; r.msg = 'Out of bounds'; return r; }
  let mn = 1e9, mx = -1e9;
  for (let j = cy * HR; j <= (cy + T.h) * HR; j++) for (let i = cx * HR; i <= (cx + T.w) * HR; i++) { const h = HT[j * VW + i]; mn = Math.min(mn, h); mx = Math.max(mx, h); }
  const sl = Math.atan((mx - mn) / (Math.max(T.w, T.h) * CELL)) * DEG;
  if (sl > T.maxSlope) { r.ok = false; r.msg = `Too steep here (${sl.toFixed(0)}°, max ${T.maxSlope}°)`; return r; }
  for (const b of allBlds()) {
    if (cx < b.cx + b.w && cx + T.w > b.cx && cy < b.cy + b.h && cy + T.h > b.cy) { r.ok = false; r.msg = 'Overlaps ' + b.name; return r; }
  }
  const x = (cx + T.w / 2) * CELL, y = (cy + T.h / 2) * CELL;
  if (type !== 'snowgun') {
    let m = 0, n = 0;
    for (let j = cy; j < cy + T.h; j++) for (let i = cx; i < cx + T.w; i++) { m += maskAt((i + 0.5) * CELL, (j + 0.5) * CELL); n++; }
    if (m / n > 0.2) { r.ok = false; r.msg = 'That would block a trail'; return r; }
    const half = Math.min(T.w, T.h) * CELL * 0.5;
    for (const t of G.projects) if (t.kind === 'trail' && x > t.minX - 60 && x < t.maxX + 60 && polyDist(x, y, t.pts) < half + t.w / 2 - 4) { r.ok = false; r.msg = 'That would block the planned ' + t.name; return r; }
  }
  const rad = Math.max(T.w, T.h) * CELL * 0.5 + 3;
  for (const L of allLifts()) {
    if (segDist(x, y, L.x0, L.y0, L.x1, L.y1)[0] < rad + 5) { r.ok = false; r.msg = 'Too close to ' + L.name; return r; }
  }
  if (T.cost > G.money) { r.ok = false; r.msg = `Not enough money (${fmtMoney(T.cost)})`; }
  return r;
}
function levelGround(b) {
  if (b.type === 'snowgun') { b.z = hAt(b.x, b.y); return; }
  let s = 0, n = 0;
  const i0 = b.cx * HR, i1 = (b.cx + b.w) * HR, j0 = b.cy * HR, j1 = (b.cy + b.h) * HR;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { s += HT[j * VW + i]; n++; }
  const avg = s / n, M = 3;
  for (let j = j0 - M; j <= j1 + M; j++) for (let i = i0 - M; i <= i1 + M; i++) {
    if (i < 0 || j < 0 || i >= VW || j >= VH) continue;
    const d = Math.max(i0 - i, i - i1, j0 - j, j - j1, 0);
    const k = j * VW + i; HT[k] = lerp(HT[k], avg, d === 0 ? 1 : smoothstep(M + 1, 0, d));
  }
  computeDerived(j0 - M - 2, j1 + M + 2, i0 - M - 2, i1 + M + 2);
  b.z = avg;
}
function addBuilding(type, cx, cy, opts = {}) {
  const T = BLD_TYPES[type];
  const b = { id: opts.id || nid(), kind: 'bld', type, cx, cy, w: T.w, h: T.h, x: (cx + T.w / 2) * CELL, y: (cy + T.h / 2) * CELL, visitsToday: 0, revToday: 0, inside: 0 };
  b.name = opts.name || T.name;
  levelGround(b);
  b.doorX = b.x; b.doorY = (cy + T.h) * CELL + 3;
  if (opts.project) addProject(b, opts.project); else { b.built = true; G.blds.push(b); }
  return b;
}
const allBlds = () => G.projects.length ? G.blds.concat(G.projects.filter(o => o.kind === 'bld')) : G.blds;
const allLifts = () => G.projects.length ? G.lifts.concat(G.projects.filter(o => o.kind === 'lift')) : G.lifts;
const allTrails = () => G.projects.length ? G.trails.concat(G.projects.filter(o => o.kind === 'trail')) : G.trails;

// ---------- terrain refresh ----------
function stampDisk(M, x, y, r) {
  const i0 = Math.max(0, Math.floor((x - r) / MC) - 1), i1 = Math.min(MWm - 1, Math.ceil((x + r) / MC) + 1);
  const j0 = Math.max(0, Math.floor((y - r) / MC) - 1), j1 = Math.min(MHm - 1, Math.ceil((y + r) / MC) + 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = hyp((i + 0.5) * MC - x, (j + 0.5) * MC - y);
    const v = clamp((r - d) / 6 + 0.5, 0, 1) * 255; const k = j * MWm + i;
    if (v > M[k]) M[k] = v;
  }
}
function stampTrail(M, t, r, from, to) {
  for (let i = 0; i < t.pts.length; i++) {
    const c = t.cum[i]; if (c < from || c > to) continue;
    stampDisk(M, t.pts[i][0], t.pts[i][1], r);
    if (i < t.pts.length - 1 && t.cum[i + 1] <= to) stampDisk(M, (t.pts[i][0] + t.pts[i + 1][0]) / 2, (t.pts[i][1] + t.pts[i + 1][1]) / 2, r);
  }
}
function rebuildMask() {
  TMASK.fill(0); CMASK.fill(0);
  for (const t of G.trails) {
    stampTrail(CMASK, t, t.w / 2 + 1, 0, 1e9);
    // corduroy only where it has been groomed: a run buried in new powder shows plain snow until the cats have been over it
    if (t.state !== 'powder') stampTrail(TMASK, t, t.w / 2, 0, 1e9);
    else if (t._gsec) for (const sc of t._gsec) if (sc.g > 0) stampTrail(TMASK, t, t.w / 2, sc.a, sc.a + sc.g);
  }
  for (const t of G.projects) {
    if (t.kind !== 'trail') continue;
    const cf = clearFrac(t), gf = gradeFrac(t);
    if (cf > 0) stampTrail(CMASK, t, t.w / 2 + 1, 0, cf * t.len);
    if (gf > 0) stampTrail(TMASK, t, t.w / 2, 0, gf * t.len);
  }
}
function treeBlocked(t, BL, LI) {
  if (t.cut) return true;
  if (G && G.decor) for (const d of G.decor) { const r = DECOR[d.type].r + 2.5; if (Math.abs(t.x - d.x) < r && Math.abs(t.y - d.y) < r) return true; }
  if (maskSamp(CMASK, t.x, t.y) > 0.1) return true;
  for (const b of BL) { if (b.type === 'snowgun') continue; if (t.x > b.cx * CELL - 6 && t.x < (b.cx + b.w) * CELL + 6 && t.y > b.cy * CELL - 6 && t.y < (b.cy + b.h) * CELL + 10) return true; }
  for (const L of LI) {
    const cw = L.T.tram ? 20 : L.type === 'gondola' ? 13 : L.T.surface ? 5 : 11, sr = L.T.tram ? 44 : L.T.cabin ? 34 : L.T.surface ? 16 : 28;
    if (Math.abs(t.x - (L.x0 + L.x1) / 2) > Math.abs(L.x1 - L.x0) / 2 + 40) continue;
    if (Math.abs(t.y - (L.y0 + L.y1) / 2) > Math.abs(L.y1 - L.y0) / 2 + 40) continue;
    let f = 1;
    if (!L.built) { f = clearFrac(L); if (hyp(t.x - L.x0, t.y - L.y0) < sr) return true; if (f <= 0) continue; }
    const ex = L.x0 + (L.x1 - L.x0) * f, ey = L.y0 + (L.y1 - L.y0) * f;
    if (segDist(t.x, t.y, L.x0, L.y0, ex, ey)[0] < cw || hyp(t.x - L.x0, t.y - L.y0) < sr || (f >= 1 && hyp(t.x - L.x1, t.y - L.y1) < sr)) return true;
  }
  return false;
}
function clearTrees(x0 = 0, x1 = WM, y0 = 0, y1 = HM) {
  const j0 = Math.max(0, Math.floor((y0 - 20) / CELL)), j1 = Math.min(GH - 1, Math.floor((y1 + 20) / CELL));
  const BL = allBlds(), LI = allLifts();
  for (let j = j0; j <= j1; j++) for (const t of treeRows[j]) {
    if (t.x < x0 - 20 || t.x > x1 + 20) continue;
    const a = treeBlocked(t, BL, LI) ? 0 : 1;
    if (a !== t.a) { t.a = a; treeDirty.add(t.c); }
  }
}
function refreshTerrain(x0 = 0, x1 = WM, y0 = 0, y1 = HM) {
  rebuildMask(); clearTrees(x0, x1, y0, y1); paintTerrain(x0, x1, y0, y1);
}
function objBounds(o) {
  if (o.kind === 'lift') return [Math.min(o.x0, o.x1) - 40, Math.max(o.x0, o.x1) + 40, Math.min(o.y0, o.y1) - 40, Math.max(o.y0, o.y1) + 40];
  if (o.kind === 'trail') { let y0 = 1e9, y1 = -1e9; for (const p of o.pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return [o.minX - 30, o.maxX + 30, y0 - o.w - 30, y1 + o.w + 30]; }
  return [o.cx * CELL - 40, (o.cx + o.w) * CELL + 40, o.cy * CELL - 40, (o.cy + o.h) * CELL + 40];
}
function refreshObj(o) { const b = objBounds(o); refreshTerrain(b[0], b[1], b[2], b[3]); }

// ---------- network ----------
let TH = new Map();
const THS = 60;
function buildHash() {
  TH = new Map();
  for (const t of G.trails) for (let i = 0; i < t.pts.length; i++) {
    const k = Math.floor(t.pts[i][0] / THS) + ',' + Math.floor(t.pts[i][1] / THS);
    let a = TH.get(k); if (!a) TH.set(k, a = []); a.push(t, i);
  }
}
function optionsAt(x, y, R = 45, liftR = 60, bldR = 80) {
  const o = { lifts: [], trails: [], blds: [], base: false };
  for (const L of G.lifts) { const d = hyp(L.x0 - x, L.y0 - y); if (d < liftR) o.lifts.push(L); }
  const best = new Map();
  const gx0 = Math.floor((x - R) / THS), gx1 = Math.floor((x + R) / THS), gy0 = Math.floor((y - R) / THS), gy1 = Math.floor((y + R) / THS);
  for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
    const a = TH.get(gx + ',' + gy); if (!a) continue;
    for (let k = 0; k < a.length; k += 2) {
      const t = a[k], i = a[k + 1], p = t.pts[i]; const d = hyp(p[0] - x, p[1] - y);
      if (d < R) { const b = best.get(t); if (!b || d < b[1] - 3 || (d < b[1] + 3 && i < b[0])) best.set(t, [i, d]); }
    }
  }
  for (const [t, [i]] of best) if (t.len - t.cum[i] > 80) o.trails.push({ t, i });
  for (const b of G.blds) { if (b.type === 'snowgun' || b.type === 'garage' || b.type === 'parking') continue; if (hyp(b.doorX - x, b.doorY - y) < bldR) o.blds.push(b); }
  for (const b of G.blds) if (b.type === 'parking' && hyp(b.doorX - x, b.doorY - y) < 280) { o.base = true; break; }
  return o;
}
function rebuildNetwork() {
  buildHash();
  for (const t of G.trails) {
    t.junc = [];
    const seen = new Set([t]);
    for (let i = 2; i < t.pts.length - 1; i += 2) {
      const p = t.pts[i];
      const o = optionsAt(p[0], p[1], 20, 35, 45);
      const j = { d: t.cum[i], lifts: [], trails: [], blds: [], base: false };
      for (const L of o.lifts) if (!seen.has(L)) { seen.add(L); j.lifts.push(L); }
      for (const tr of o.trails) if (!seen.has(tr.t) && tr.t.cum[tr.i] < tr.t.len - 120) { seen.add(tr.t); j.trails.push(tr); }
      for (const b of o.blds) if (!seen.has(b)) { seen.add(b); j.blds.push(b); }
      if (j.lifts.length || j.trails.length || j.blds.length) t.junc.push(j);
    }
    const e = t.pts[t.pts.length - 1];
    t.endOpts = optionsAt(e[0], e[1], 45, 70, 90);
    t.endOpts.trails = t.endOpts.trails.filter(o => o.t !== t);
    t.terminal = t.endOpts.base;
  }
  for (const L of G.lifts) {
    L.topOpts = optionsAt(L.exitX, L.exitY, 60, 70, 90);
    L.topOpts.lifts = L.topOpts.lifts.filter(l => l !== L);
  }
  // easiest-way-down and distance to base
  for (const t of G.trails) { t.ease = Infinity; t.bd = Infinity; }
  for (const L of G.lifts) { L.ease = Infinity; L.bd = Infinity; }
  const succ = n => {
    if (n.kind === 'lift') return [...n.topOpts.lifts, ...n.topOpts.trails.map(o => o.t)];
    const s = [...n.endOpts.lifts, ...n.endOpts.trails.map(o => o.t)];
    for (const j of n.junc) { s.push(...j.lifts, ...j.trails.map(o => o.t)); }
    return s;
  };
  const nodes = [...G.trails, ...G.lifts];
  const S = new Map(nodes.map(n => [n, succ(n)]));
  for (let it = 0; it < 50; it++) {
    let ch = false;
    for (const n of nodes) {
      if (!n.open) { if (n.ease !== Infinity) { n.ease = Infinity; n.bd = Infinity; ch = true; } continue; }
      let be = Infinity, bb = Infinity;
      for (const s of S.get(n)) { if (!s.open) continue; if (s.ease < be) be = s.ease; if (s.bd < bb) bb = s.bd; }
      let ne, nb;
      if (n.kind === 'trail') { ne = n.terminal ? n.diff : (be === Infinity ? Infinity : Math.max(n.diff, be)); if (n.terminal) ne = n.diff; nb = n.terminal ? 0 : bb + 1; }
      else { ne = be; nb = bb + 1; }
      if (ne !== n.ease || nb !== n.bd) { n.ease = ne; n.bd = nb; ch = true; }
    }
    if (!ch) break;
  }
}

// ---------- demolition ----------
function demolish(o) {
  let refund = 0;
  if (!o.built) return cancelProject(o);
  if (o.kind === 'lift') {
    G.lifts.splice(G.lifts.indexOf(o), 1);
    refund = Math.round((o.cost || LIFT_TYPES[o.type].base + LIFT_TYPES[o.type].perM * o.len) * 0.4);
    for (const s of o.queue) skierRelocate(s, o.x0, o.y0);
    for (const tr of o.trips) for (const s of tr.r) skierRelocate(s, o.x0, o.y0);
    o.queue = []; o.trips = [];
    for (const s of skiers) if (s.walkTo === o) skierRelocate(s, s.x, s.y);
    refreshObj(o);
  } else if (o.kind === 'trail') {
    G.trails.splice(G.trails.indexOf(o), 1);
    for (const s of skiers) if (s.trail === o || (s.walkTo && s.walkTo.t === o)) skierRelocate(s, s.x, s.y);
    refreshObj(o);
  } else if (o.kind === 'bld') {
    G.blds.splice(G.blds.indexOf(o), 1);
    refund = Math.round((o.cost || BLD_TYPES[o.type].cost) * 0.4);
    for (const s of skiers) if (s.inB === o || s.walkTo === o) skierRelocate(s, o.doorX, o.doorY);
    refreshObj(o);
  }
  if (refund) { G.money += refund; G.today.refunds += refund; G.season.refunds += refund; }
  rebuildNetwork();
  return refund;
}
