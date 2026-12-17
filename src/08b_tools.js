// ---------- builder mode, terrain & tree brushes, decor & park, tower editor, ride camera ----------
const isBuilder = () => true;
const priceTxt = v => isBuilder() ? '' : fmtMoney(v);
let worldEdited = false, HT0 = null, treeGenN = 0;

// Builder mode: every project builds at once, on screen, in a few seconds (even while time is paused)
function builderTick(rdt) {
  if (!isBuilder() || !G.projects.length) return;
  const sp = G.paused ? 1 : Math.min(2, G.speed || 1);
  let fin = null;
  for (const o of G.projects) {
    if (o.hold) { o.crews = 0; continue; }
    o.crews = maxCrews(o);
    const secs = clamp(6 + o.work * 0.05, 7, 22);
    o.done = Math.min(o.work, o.done + o.work * rdt * sp / secs);
    o.prog = o.done / o.work; projStep(o);
    if (o.done >= o.work - 1e-6) (fin || (fin = [])).push(o);
  }
  if (fin) for (const o of fin) completeProject(o);
}

// ---------- terrain brush ----------
const BRUSHES = {
  raise: ['Raise', 'Pile up snow and earth'], lower: ['Lower', 'Dig down'], flatten: ['Flatten', 'Level to the height where you start'],
  smooth: ['Smooth', 'Even out bumps and tame steep pitches'], cut: ['Clear trees', 'Cut glades and open up runs'], plant: ['Plant trees', 'Grow forest back'],
};
let stroke = null;
function lockGrid() {
  const L = new Uint8Array(VW * VH);
  for (const b of allBlds()) { if (b.type === 'snowgun') continue; for (let j = b.cy * HR - 1; j <= (b.cy + b.h) * HR + 1; j++) for (let i = b.cx * HR - 1; i <= (b.cx + b.w) * HR + 1; i++) if (i >= 0 && j >= 0 && i < VW && j < VH) L[j * VW + i] = 1; }
  for (const l of allLifts()) for (const [x, y] of [[l.x0, l.y0], [l.x1, l.y1]]) { const r = 14; for (let j = Math.floor((y - r) / HC); j <= Math.ceil((y + r) / HC); j++) for (let i = Math.floor((x - r) / HC); i <= Math.ceil((x + r) / HC); i++) if (i >= 0 && j >= 0 && i < VW && j < VH && hyp(i * HC - x, j * HC - y) < r) L[j * VW + i] = 1; }
  return L;
}
function brushStart(g) {
  stroke = { x0: g.x, x1: g.x, y0: g.y, y1: g.y, target: hAt(g.x, g.y), vol: 0, cut: 0, plant: 0, lock: lockGrid(), paintT: 0 };
}
function brushApply(g, dt) {
  if (!stroke || !g) return;
  const B = UI.brush, r = B.r, m = B.mode;
  stroke.x0 = Math.min(stroke.x0, g.x - r); stroke.x1 = Math.max(stroke.x1, g.x + r); stroke.y0 = Math.min(stroke.y0, g.y - r); stroke.y1 = Math.max(stroke.y1, g.y + r);
  if (m === 'cut' || m === 'plant') { treeBrush(g, dt); return; }
  const i0 = Math.max(1, Math.floor((g.x - r) / HC)), i1 = Math.min(VW - 2, Math.ceil((g.x + r) / HC));
  const j0 = Math.max(1, Math.floor((g.y - r) / HC)), j1 = Math.min(VH - 2, Math.ceil((g.y + r) / HC));
  const src = m === 'smooth' ? new Float32Array(HT) : null, str = B.str;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = hyp(i * HC - g.x, j * HC - g.y); if (d > r) continue;
    const k = j * VW + i; if (stroke.lock[k]) continue;
    const q = 1 - (d / r) * (d / r), w = q * q, old = HT[k];
    if (m === 'raise') HT[k] += 16 * str * w * dt;
    else if (m === 'lower') HT[k] -= 16 * str * w * dt;
    else if (m === 'flatten') HT[k] += (stroke.target - HT[k]) * Math.min(1, w * dt * 6 * str);
    else if (m === 'smooth') { let s = 0; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) s += src[(j + dj) * VW + i + di]; HT[k] += (s / 25 - HT[k]) * Math.min(1, w * dt * 8 * str); }
    HT[k] = Math.max(H0 + 2, HT[k]);
    stroke.vol += Math.abs(HT[k] - old) * HC * HC;
  }
  computeDerived(j0 - 2, j1 + 2, i0 - 2, i1 + 2);
  for (let cy = Math.floor((g.y - r) / TCH); cy <= Math.floor((g.y + r) / TCH); cy++) for (let cx = Math.floor((g.x - r) / TCH); cx <= Math.floor((g.x + r) / TCH); cx++) if (cx >= 0 && cy >= 0 && cx < TCW && cy < TCHN) treeDirty.add(cx + cy * TCW);
  worldEdited = true;
  stroke.paintT += dt; if (stroke.paintT > 0.12) { stroke.paintT = 0; paintTerrain(g.x - r - 10, g.x + r + 10, g.y - r - 10, g.y + r + 10); }
}
function treeBrush(g, dt) {
  const r = UI.brush.r;
  if (UI.brush.mode === 'cut') {
    for (let j = Math.max(0, Math.floor((g.y - r) / CELL)); j <= Math.min(GH - 1, Math.floor((g.y + r) / CELL)); j++) for (const t of treeRows[j]) {
      if (t.cut || hyp(t.x - g.x, t.y - g.y) > r) continue;
      t.cut = 1; if (t.a) { t.a = 0; stroke.cut++; } treeDirty.add(t.c);
    }
  } else {
    const n = Math.ceil(r * r * 0.0011 * dt * 6 * UI.brush.str + Math.random() * 0.6), BL = allBlds(), LI = allLifts();
    for (let k = 0; k < n; k++) {
      const a = Math.random() * PI * 2, d = Math.sqrt(Math.random()) * r, x = g.x + Math.cos(a) * d, y = g.y + Math.sin(a) * d;
      if (x < 5 || y < 5 || x > WM - 5 || y > HM - 5) continue;
      const h = hAt(x, y); if (slopeAt(x, y) > 38 || h > TL + 60 || maskSamp(TMASK, x, y) > 0.05) continue;
      const row = Math.min(GH - 1, Math.floor(y / CELL)), near = treeRows[row].some(o => o.a && Math.abs(o.x - x) < 3.5 && Math.abs(o.y - y) < 3.5); if (near) continue;
      const t = { x, y, s: (0.75 + Math.random() * 0.6) * (h > TL - 70 ? 0.7 : 1), v: Math.random(), r: Math.random() * 6.283, a: 1, planted: 1, c: Math.min(TCW - 1, Math.floor(x / TCH)) + Math.min(TCHN - 1, Math.floor(y / TCH)) * TCW };
      if (treeBlocked(t, BL, LI)) continue;
      trees.push(t); treeRows[row].push(t); if (R.chunks && R.chunks[t.c]) { R.chunks[t.c].list.push(t); ensureChunkCap(R.chunks[t.c]); }
      treeDirty.add(t.c); stroke.plant++;
    }
  }
  worldEdited = true;
  stroke.paintT += dt; if (stroke.paintT > 0.2) { stroke.paintT = 0; paintTerrain(g.x - r - 10, g.x + r + 10, g.y - r - 10, g.y + r + 10); }
}
function ensureChunkCap(ch) {
  if (ch.list.length <= ch.cap) return;
  const n = Math.ceil(ch.list.length * 1.5) + 64;
  for (const key of ['hi', 'lo']) {
    const old = ch[key], m = new THREE.InstancedMesh(old.geometry, old.material, n);
    m.castShadow = old.castShadow; m.receiveShadow = old.receiveShadow; m.frustumCulled = false; m.count = 0;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    old.parent.add(m); old.parent.remove(old); old.dispose(); ch[key] = m;
  }
  ch.cap = n; treeDirty.add(R.chunks.indexOf(ch));
}
function brushEnd() {
  if (!stroke) return;
  const s = stroke; stroke = null;
  paintTerrain(s.x0 - 20, s.x1 + 20, s.y0 - 20, s.y1 + 20);
  if (s.vol > 1) {
    // lifts and trails that sit on the reshaped ground adapt to it
    for (const L of allLifts()) if (Math.max(L.x0, L.x1) > s.x0 - 30 && Math.min(L.x0, L.x1) < s.x1 + 30 && Math.max(L.y0, L.y1) > s.y0 - 30 && Math.min(L.y0, L.y1) < s.y1 + 30) { computeLift(L); L.gv = (L.gv || 0) + 1; }
    const before = new Map(allTrails().map(t => [t, t.diff]));
    for (const t of allTrails()) if (t.maxX > s.x0 && t.minX < s.x1 && t.pts.some(p => p[1] > s.y0 && p[1] < s.y1)) { computeTrail(t); t.gv = (t.gv || 0) + 1; }
    for (const [t, d] of before) if (t.diff !== d) toast(`${diffBadge(t.diff, 12)} <b>${esc(t.name)}</b> is now rated ${DIFF[t.diff].short} (${Math.round(t.p90)}°)`, 'info', 4500);
    rebuildNetwork(); conditionsUpdate(); updateParkCounts();
  }
  const cost = Math.round((s.vol * 1.2 + s.cut * 40 + s.plant * 25) / 100) * 100;
  if (cost > 0 && !isBuilder()) { spend(cost, 'build'); toast(`Earthworks and forestry · ${fmtMoney(cost)}`, 'info', 2200); }
  if (s.vol > 1) sfx('build');
}

// ---------- decor & terrain park ----------
const DECOR = {
  kicker: { cat: 'park', name: 'Kicker jump', desc: 'A tabletop jump. Freestylers love it.', cost: 12000, r: 7, maxSl: 32 },
  bigair: { cat: 'park', name: 'Big air jump', desc: 'A huge booter for the pros.', cost: 38000, r: 13, maxSl: 30 },
  rail: { cat: 'park', name: 'Rail', desc: 'A long flat-down rail.', cost: 6000, r: 5, maxSl: 32 },
  box: { cat: 'park', name: 'Fun box', desc: 'A wide box beginners can slide.', cost: 5000, r: 4, maxSl: 32 },
  halfpipe: { cat: 'park', name: 'Halfpipe', desc: 'A 60 m superpipe carved into the slope.', cost: 90000, r: 30, maxSl: 24 },
  gates: { cat: 'park', name: 'Slalom course', desc: 'Race gates down the fall line.', cost: 8000, r: 26, maxSl: 30 },
  pine: { cat: 'decor', name: 'Grand pine', desc: 'A tall landmark tree.', cost: 1500, r: 3, maxSl: 38 },
  bench: { cat: 'decor', name: 'Bench', desc: 'Somewhere to buckle boots.', cost: 800, r: 1.5, maxSl: 20 },
  table: { cat: 'decor', name: 'Picnic table', desc: 'With a big sun umbrella.', cost: 1500, r: 2.5, maxSl: 18 },
  flag: { cat: 'decor', name: 'Flag pole', desc: 'Fly the resort colours.', cost: 1200, r: 1, maxSl: 30 },
  snowman: { cat: 'decor', name: 'Snowman', desc: 'Carrot nose included.', cost: 200, r: 1.2, maxSl: 25 },
  lamp: { cat: 'decor', name: 'Light tower', desc: 'Floodlights the slope at night.', cost: 9000, r: 2, maxSl: 34 },
  fence: { cat: 'decor', name: 'Fence', desc: 'An orange safety fence, 10 m.', cost: 600, r: 5, maxSl: 36 },
  fire: { cat: 'decor', name: 'Fire pit', desc: 'A crackling fire with benches.', cost: 3000, r: 3.5, maxSl: 15 },
  board: { cat: 'decor', name: 'Trail map board', desc: 'Helps guests find their way.', cost: 2500, r: 2, maxSl: 25 },
  igloo: { cat: 'decor', name: 'Igloo', desc: 'A snow hut for photos.', cost: 2000, r: 3, maxSl: 18 },
  arch: { cat: 'decor', name: 'Start arch', desc: 'An inflatable race arch.', cost: 4000, r: 6, maxSl: 25 },
};
function decorGeo(type) {
  R.decGeo = R.decGeo || {};
  if (R.decGeo[type]) return R.decGeo[type];
  const b = new GB(), SN = '#f2f6fb', SN2 = '#dfe8f2';
  const wedge = (w, h, d, x, y, z, col, ry = 0) => b.put('wedge', w, h, d, x, y, z, col, ry);
  if (type === 'kicker' || type === 'bigair') {
    const k = type === 'bigair' ? 2.2 : 1, W = 5 * k, H = 1.8 * k;
    wedge(W, H, 5 * k, 0, 0, -7 * k, SN); b.box(W, H, 6 * k, 0, 0, -1.5 * k, SN2); wedge(W, H, 9 * k, 0, 0, 6 * k, SN, PI);
    b.box(W + 0.05, 0.08, 0.3, 0, H - 0.05, -4.6 * k, '#2f7fd1'); b.box(W + 0.05, 0.08, 0.3, 0, H - 0.05, 1.5 * k, '#2f7fd1');
    for (const s of [-1, 1]) b.cyl(0.08, 1.8, s * (W / 2 + 0.6), 0.9, -4.6 * k, ORANGE);
  } else if (type === 'rail') {
    wedge(1.6, 0.9, 2, 0, 0, -5.2, SN); b.cyl(0.07, 9, 0, 1.0, 0, '#f2b632', PI / 2); for (const z of [-3.5, 0, 3.5]) b.cyl(0.08, 1, 0, 0.5, z, '#5d6872');
  } else if (type === 'box') {
    wedge(2.2, 0.7, 1.6, 0, 0, -4, SN); b.box(1.6, 0.7, 6, 0, 0, 0, '#d7263d'); b.box(1.62, 0.08, 6.02, 0, 0.66, 0, '#f4f4f4');
  } else if (type === 'halfpipe') {
    const Rr = 5.5, F = 6, L = 60;
    b.box(F + 2 * Rr + 6, 0.4, L, 0, -0.35, 0, SN2);
    for (const sd of [-1, 1]) {
      for (let k = 0; k < 9; k++) { const a0 = k / 9 * PI / 2, a1 = (k + 1) / 9 * PI / 2, am = (a0 + a1) / 2; const x = sd * (F / 2 + Rr * Math.sin(am)), y = Rr * (1 - Math.cos(am)); b.put('box', Rr * (a1 - a0) * 1.05, 0.9, L, x + sd * Math.cos(am) * 0.45, y - Math.sin(am) * 0.45, 0, k % 3 === 0 ? SN2 : SN, 0, 0, sd * am); }
      b.box(3, Rr + 0.2, L, sd * (F / 2 + Rr + 1.5), 0, 0, SN2);
      for (let z = -L / 2 + 4; z < L / 2; z += 12) b.cyl(0.06, 1.4, sd * (F / 2 + Rr + 2.6), Rr + 0.9, z, '#2f7fd1');
    }
  } else if (type === 'gates') {
    for (let k = 0; k < 7; k++) { const z = -24 + k * 8, x = (k % 2 ? 1 : -1) * 4, col = k % 2 ? '#1d63d6' : '#d7263d'; b.cyl(0.04, 1.9, x - 0.6, 0.95, z, col); b.cyl(0.04, 1.9, x + 0.6, 0.95, z, col); b.box(1.2, 0.8, 0.03, x, 1.0, z, col); }
  } else if (type === 'pine') {
    b.put('cyl5', 0.9, 4, 0.9, 0, 2, 0, '#4b3628');
    [[5.2, 7, 2], [4, 6, 6], [2.8, 5.5, 9.5], [1.6, 4, 12.5]].forEach(([r, h, y]) => { b.put('cone', r * 2, h, r * 2, 0, y + h / 2, 0, '#245a3e'); b.put('cone', r * 1.5, h * 0.42, r * 1.5, 0, y + h * 0.82, 0, '#e9f0f7'); });
  } else if (type === 'bench') {
    b.box(1.8, 0.08, 0.45, 0, 0.45, 0, '#8a5a36'); b.box(1.8, 0.4, 0.06, 0, 0.55, -0.22, '#8a5a36'); for (const x of [-0.75, 0.75]) b.box(0.08, 0.45, 0.4, x, 0, 0, '#3b4148');
  } else if (type === 'table') {
    b.box(1.8, 0.08, 0.9, 0, 0.75, 0, '#a0703f'); for (const z of [-0.75, 0.75]) b.box(1.8, 0.06, 0.3, 0, 0.45, z, '#a0703f'); for (const x of [-0.7, 0.7]) b.box(0.08, 0.75, 0.8, x, 0, 0, '#5a3d24');
    b.cyl(0.04, 2.5, 0, 1.25, 0, '#dddddd'); b.put('cone', 3.2, 0.7, 3.2, 0, 2.55, 0, '#d7263d');
  } else if (type === 'flag') {
    b.cyl(0.06, 8, 0, 4, 0, '#d0d6dc'); b.box(0.05, 1.2, 1.9, 0, 6.6, 1, '#d7263d'); b.box(0.06, 0.4, 1.9, 0, 6.6, 1, '#ffffff');
  } else if (type === 'snowman') {
    b.put('sph', 1.3, 1.2, 1.3, 0, 0.55, 0, SN); b.put('sph', 0.95, 0.9, 0.95, 0, 1.45, 0, SN); b.put('sph', 0.65, 0.65, 0.65, 0, 2.1, 0, SN);
    b.put('cone', 0.1, 0.35, 0.1, 0, 2.12, 0.42, ORANGE, 0, PI / 2); b.cyl(0.22, 0.35, 0, 2.55, 0, '#20262c'); b.cyl(0.32, 0.04, 0, 2.38, 0, '#20262c'); b.box(0.8, 0.12, 0.12, 0, 1.75, 0.1, '#d7263d');
  } else if (type === 'lamp') {
    b.cyl(0.18, 12, 0, 6, 0, '#7a838c'); b.box(2.4, 0.6, 0.5, 0, 12, 0.1, '#3b4148'); for (const x of [-0.8, 0, 0.8]) b.box(0.55, 0.45, 0.1, x, 12.07, 0.38, '#fff6d0');
  } else if (type === 'fence') {
    for (let k = 0; k <= 5; k++) b.cyl(0.05, 1.3, -5 + k * 2, 0.65, 0, '#6b5a4a');
    b.box(10, 0.9, 0.04, 0, 0.3, 0, ORANGE);
  } else if (type === 'fire') {
    for (let k = 0; k < 10; k++) { const a = k / 10 * PI * 2; b.box(0.4, 0.35, 0.3, Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9, '#7d7a80', -a); }
    for (let k = 0; k < 3; k++) b.cyl(0.1, 1.2, 0, 0.25, 0, '#4b3628', PI / 2, 0, k * 1.05);
    b.put('cone', 0.7, 0.9, 0.7, 0, 0.7, 0, '#ff8a1a');
    for (let k = 0; k < 3; k++) { const a = k / 3 * PI * 2 + 0.4; b.box(1.6, 0.4, 0.4, Math.cos(a) * 2.6, 0.2, Math.sin(a) * 2.6, '#8a5a36', -a + PI / 2); }
  } else if (type === 'board') {
    for (const x of [-1.1, 1.1]) b.box(0.12, 2.6, 0.12, x, 0, 0, '#5a3d24');
    b.box(2.4, 1.5, 0.08, 0, 1.1, 0.05, '#f4f6f8');
    [['#2a9d4b', -0.6], ['#1d63d6', -0.1], ['#111111', 0.4]].forEach(([c, x]) => b.box(0.1, 1.1, 0.02, x, 1.3, 0.1, c, 0, 0, 0.3));
    b.roof(2.8, 0.5, 0.6, 0, 2.6, 0, '#2a5a44');
  } else if (type === 'igloo') {
    b.put('sph', 5, 4.2, 5, 0, 0, 0, SN); b.box(1.3, 1.2, 1.8, 0, 0, 2.4, SN2); b.box(0.8, 0.9, 0.05, 0, 0, 3.31, '#3b4b5c');
  } else if (type === 'arch') {
    for (const x of [-4, 4]) b.cyl(0.6, 4.8, x, 2.4, 0, '#d7263d');
    b.put('cyl', 1.2, 8.6, 1.2, 0, 5.2, 0, '#d7263d', 0, 0, PI / 2); b.box(5, 0.9, 0.1, 0, 4.8, 0.62, '#ffffff');
  }
  const g = b.geo(); g.userData.shared = true; R.decGeo[type] = g; return g;
}
const decorPitch = (type, x, y, rot) => {
  if (DECOR[type].cat !== 'park') return 0;
  const L = type === 'halfpipe' ? 28 : type === 'gates' ? 22 : type === 'bigair' ? 18 : 8, dx = Math.sin(rot), dy = Math.cos(rot);
  return Math.atan2(hAt(x - dx * L, y - dy * L) - hAt(x + dx * L, y + dy * L), 2 * L);
};
const fallLineRot = (x, y) => { const e = 8, gx = hAt(x + e, y) - hAt(x - e, y), gy = hAt(x, y + e) - hAt(x, y - e); return Math.atan2(-gx, -gy); };
function decorCheck(type, x, y, rot) {
  const D = DECOR[type], r = { ok: true, msg: '', cost: D.cost };
  if (x < 10 || y < 10 || x > WM - 10 || y > HM - 10) return { ok: false, msg: 'Out of bounds' };
  const sl = slopeAt(x, y); if (sl > D.maxSl) return { ok: false, msg: `Too steep here (${Math.round(sl)}°, max ${D.maxSl}°)` };
  if (D.cat === 'decor' && type !== 'lamp' && type !== 'fence' && maskAt(x, y) > 0.3) return { ok: false, msg: 'That would sit in the middle of a trail' };
  for (const b of allBlds()) if (x > b.cx * CELL - D.r && x < (b.cx + b.w) * CELL + D.r && y > b.cy * CELL - D.r && y < (b.cy + b.h) * CELL + D.r) return { ok: false, msg: 'Overlaps ' + b.name };
  for (const L of allLifts()) if (segDist(x, y, L.x0, L.y0, L.x1, L.y1)[0] < D.r * 0.6 + 6) return { ok: false, msg: 'Too close to ' + L.name };
  for (const d of G.decor) if (hyp(d.x - x, d.y - y) < (D.r + DECOR[d.type].r) * 0.55) return { ok: false, msg: 'Too close to the ' + DECOR[d.type].name.toLowerCase() };
  if (!isBuilder() && D.cost > G.money) return { ok: false, msg: `Not enough money (${fmtMoney(D.cost)})` };
  return r;
}
function addDecor(type, x, y, rot, opts = {}) {
  const d = { id: opts.id || nid(), kind: 'decor', type, x, y, rot, name: opts.name || DECOR[type].name, built: true };
  G.decor.push(d);
  return d;
}
function placeDecor(type, x, y, rot) {
  const c = decorCheck(type, x, y, rot); if (!c.ok) { toast(c.msg, 'bad'); sfx('error'); return null; }
  if (!isBuilder()) spend(DECOR[type].cost, 'build');
  const d = addDecor(type, x, y, rot);
  clearTrees(x - DECOR[type].r - 30, x + DECOR[type].r + 30, y - DECOR[type].r - 30, y + DECOR[type].r + 30);
  updateParkCounts(); sfx('build'); puff(x, y, 10, 0.5, 4);
  return d;
}
function removeDecor(d) {
  const i = G.decor.indexOf(d); if (i >= 0) G.decor.splice(i, 1);
  { const r = DECOR[d.type].r + 30; clearTrees(d.x - r, d.x + r, d.y - r, d.y + r); }
  const refund = isBuilder() ? 0 : Math.round(DECOR[d.type].cost * 0.4);
  if (refund) { G.money += refund; G.today.refunds += refund; G.season.refunds += refund; }
  updateParkCounts(); return refund;
}
function updateParkCounts() {
  for (const t of G.trails) { t.park = 0; for (const d of G.decor) if (DECOR[d.type].cat === 'park' && d.x > t.minX - 10 && d.x < t.maxX + 10 && polyDist(d.x, d.y, t.pts)[0] < t.w / 2 + 12) t.park++; }
}
function syncDecor() {
  if (!R.decRoot) { R.decRoot = new THREE.Group(); R.scene.add(R.decRoot); R.decObjs = new Map(); }
  const seen = new Set();
  for (const d of G.decor) {
    seen.add(d.id);
    const z = hAt(d.x, d.y), key = d.type + Math.round(d.x * 10) + ',' + Math.round(d.y * 10) + ',' + d.rot.toFixed(3) + ',' + z.toFixed(1);
    let e = R.decObjs.get(d.id);
    if (e && e.key === key) continue;
    if (!e) { e = { m: new THREE.Mesh(decorGeo(d.type), R.matV) }; e.m.castShadow = true; e.m.receiveShadow = true; R.decRoot.add(e.m); R.decObjs.set(d.id, e); }
    e.key = key; e.d = d;
    const sink = DECOR[d.type].cat === 'park' ? 0.15 : 0.05;
    W3(d.x, d.y, z - sink, e.m.position); e.m.rotation.set(decorPitch(d.type, d.x, d.y, d.rot), d.rot, 0, 'YXZ');
  }
  for (const [id, e] of R.decObjs) if (!seen.has(id)) { R.decRoot.remove(e.m); R.decObjs.delete(id); }
}
function animDecor(rdt) {
  if (!R.decObjs) return;
  const night = G.clock >= NIGHT_T - 1200 || G.clock < MORNING_T + 600, emit = Math.random() < rdt * 6;
  for (const [, e] of R.decObjs) {
    const d = e.d;
    if (d.type === 'lamp' && night) { const z = hAt(d.x, d.y) + 12; glowAt(d.x + Math.sin(d.rot) * 0.6, d.y + Math.cos(d.rot) * 0.6, z, 26, 1, 0.92, 0.7, 0.55); }
    if (d.type === 'fire') { glowAt(d.x, d.y, hAt(d.x, d.y) + 0.9, 7, 1, 0.55, 0.2, 0.8); if (emit) parts.push({ x: d.x, y: d.y, z: hAt(d.x, d.y) + 1.4, vx: rr(-0.3, 0.3), vy: rr(-0.3, 0.3), vz: rr(1.5, 2.5), life: 0, max: rr(2, 4), k: 1 }); }
  }
}
function decorPreview() {
  if (!R.decGhost) { R.decGhost = new THREE.Mesh(decorGeo('bench'), R.ghostOk); R.decGhost.renderOrder = 5; R.scene.add(R.decGhost); }
  const gh = R.decGhost, g = UI.mouse.w;
  if (UI.tool !== 'decor' || !g || UI.pan) { gh.visible = false; UI.decPrev = null; return; }
  const type = UI.decType, rot = UI.decRot === null ? (DECOR[type].cat === 'park' ? fallLineRot(g.x, g.y) : 0) : UI.decRot;
  const c = decorCheck(type, g.x, g.y, rot); UI.decPrev = { type, x: g.x, y: g.y, rot, ...c };
  if (gh.geometry !== decorGeo(type)) gh.geometry = decorGeo(type);
  gh.material = c.ok ? R.ghostOk : R.ghostBad; gh.visible = true;
  W3(g.x, g.y, hAt(g.x, g.y), gh.position); gh.rotation.set(decorPitch(type, g.x, g.y, rot), rot, 0, 'YXZ');
}
function pickDecor(sx, sy) {
  let best = null, bd = 1e9;
  for (const d of G.decor) {
    const D = DECOR[d.type], z = hAt(d.x, d.y) + Math.min(4, D.r * 0.4), p = toScreen(d.x, d.y, z); if (!p) continue;
    const rad = Math.max(12, D.r * pxPerM(d.x, d.y, z) * 0.8), dd = hyp(p[0] - sx, p[1] - sy);
    if (dd < rad && dd < bd) { bd = dd; best = d; }
  }
  return best;
}

// ---------- lift tower editor ----------
function startTowerEdit(L) {
  if (!L || L.T.surface) return;
  if (!L.man) L.man = L.towers.map(t => ({ t: t.t, h: t.h || L.T.towerH }));
  UI.editLift = L; UI.towerSel = -1; setTool('towers'); UI.editLift = L; renderFly(); flyTo(L);
}
function towerChanged(L) { liftEdited(L); if (L.built && !L.draft) rebuildNetwork(); renderFly(); }
function towerAddAt(L, t) {
  t = clamp(t, 0.03, 0.97);
  if (L.man.some(m => Math.abs(m.t - t) * L.len2d < 15)) return;
  if (!isBuilder() && L.built) { if (G.money < 30000) { toast('Adding a tower costs $30k.', 'bad'); return; } spend(30000, 'build'); }
  L.man.push({ t, h: L.T.towerH }); L.man.sort((a, b) => a.t - b.t); UI.towerSel = L.man.findIndex(m => m.t === t);
  towerChanged(L); sfx('build');
}
function towerAutoAdd(L) { // add one in the span with the worst clearance, or the longest span
  const pts = [0, ...L.man.map(m => m.t), 1]; let bi = 0, bl = 0;
  for (let i = 0; i < pts.length - 1; i++) { const mid = (pts[i] + pts[i + 1]) / 2, bad = (L.low || []).some(q => { const tt = ((q.x - L.x0) * L.ux + (q.y - L.y0) * L.uy) / L.len2d; return tt > pts[i] && tt < pts[i + 1]; }); const sc = (pts[i + 1] - pts[i]) + (bad ? 10 : 0); if (sc > bl) { bl = sc; bi = i; } }
  towerAddAt(L, (pts[bi] + pts[bi + 1]) / 2);
}
function towerRemove(L, i) { if (i < 0 || i >= L.man.length) return; L.man.splice(i, 1); UI.towerSel = -1; towerChanged(L); sfx('demolish'); }
function towerHit(L, sx, sy) {
  let bi = -1, bd = 16;
  L.towers.forEach((t, i) => { const p = toScreen(t.x, t.y, t.g + (t.h || L.T.towerH)); if (!p) return; const d = hyp(p[0] - sx, p[1] - sy); if (d < bd) { bd = d; bi = i; } });
  return bi;
}
function lineT(L, g) { return ((g.x - L.x0) * L.ux + (g.y - L.y0) * L.uy) / L.len2d; }
function syncTowerHandles() {
  if (!R.towRoot) { R.towRoot = new THREE.Group(); R.scene.add(R.towRoot); R.towGeo = new THREE.SphereGeometry(1, 16, 12); R.towMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.95 }); R.towMatS = new THREE.MeshBasicMaterial({ color: 0xffcc33, depthTest: false, transparent: true }); R.towMatH = new THREE.MeshBasicMaterial({ color: 0x9be3ff, depthTest: false, transparent: true }); }
  const L = UI.tool === 'towers' ? UI.editLift : null;
  const key = L ? L.id + ':' + (L.gv || 0) + ':' + UI.towerSel + ':' + UI.towerHov + ':' + L.towers.length : '';
  const sc = L ? clamp(UI.cam.dist * 0.006, 1.2, 9) : 1;
  R.towRoot.children.forEach(m => { if (m.isMesh && m.geometry === R.towGeo) m.scale.setScalar(sc); });
  if (key === R.towKey) return;
  R.towKey = key;
  while (R.towRoot.children.length) disposeObj(R.towRoot.children[0]);
  if (!L) return;
  L.towers.forEach((t, i) => {
    const top = t.g + (t.h || L.T.towerH) + 1.2;
    const m = new THREE.Mesh(R.towGeo, i === UI.towerSel ? R.towMatS : i === UI.towerHov ? R.towMatH : R.towMat); m.renderOrder = 12; W3(t.x, t.y, top, m.position); m.scale.setScalar(sc); R.towRoot.add(m);
    R.towRoot.add(ribbon([[t.x, t.y, t.g], [t.x, t.y, top]], i === UI.towerSel ? '#ffcc33' : '#ffffff', { px: 2, order: 11, depthTest: false }));
  });
  for (const q of L.low || []) R.towRoot.add(ribbon(circlePts(q.x, q.y, 3, 0.6, 12), '#d7263d', { px: 3.5, order: 11, depthTest: false }));
  R.towRoot.add(ribbon(L.cp.map(p => [p.x, p.y, p.z]), (L.low || []).length ? '#ff6b6b' : '#7ee0a1', { px: 2, order: 10, opacity: 0.8, lift: 0.002 }));
}

// ---------- saving edits ----------
function terrDiff() {
  if (!HT0) return [];
  const segs = [], N = HT.length; let k = 0;
  const dv = i => Math.round((HT[i] - HT0[i]) * 10);
  while (k < N) {
    if (!dv(k)) { k++; continue; }
    const st = k, v = []; let z = 0;
    while (k < N) { const d = dv(k); if (!d) { if (++z > 6) break; } else z = 0; v.push(d); k++; }
    while (v.length && !v[v.length - 1]) v.pop();
    segs.push([st, v]);
  }
  return segs;
}
function applyTerrDiff(segs) {
  if (!segs || !segs.length) return;
  for (const [st, v] of segs) for (let i = 0; i < v.length; i++) if (st + i < HT.length) HT[st + i] = HT0[st + i] + v[i] / 10;
  computeDerived(); worldEdited = true;
}
function treeEdits() {
  const cut = []; for (let i = 0; i < treeGenN; i++) if (trees[i].cut) cut.push(i);
  return { cut, plant: trees.filter(t => t.planted).map(t => [Math.round(t.x * 10) / 10, Math.round(t.y * 10) / 10, Math.round(t.s * 100) / 100]) };
}
function applyTreeEdits(e) {
  if (!e) return;
  for (const i of e.cut || []) if (trees[i]) { trees[i].cut = 1; trees[i].a = 0; treeDirty.add(trees[i].c); }
  for (const [x, y, s] of e.plant || []) {
    const t = { x, y, s, v: Math.random(), r: Math.random() * 6.283, a: 1, planted: 1, c: Math.min(TCW - 1, Math.floor(x / TCH)) + Math.min(TCHN - 1, Math.floor(y / TCH)) * TCW };
    trees.push(t); treeRows[Math.min(GH - 1, Math.floor(y / CELL))].push(t); treeDirty.add(t.c);
  }
  if (e.cut && e.cut.length || e.plant && e.plant.length) worldEdited = true;
}

function brushRing() {
  const u = R.terrU.uBrush.value, g = UI.mouse.w;
  if (UI.tool === 'terrain' && g && !UI.pan && !UI.ride) {
    u.set(g.x - OX, g.y - OZ, UI.brush.r, 1);
    const m = UI.brush.mode; R.terrU.uBrushCol.value.setRGB(...(m === 'lower' ? [0.35, 0.7, 1] : m === 'cut' ? [1, 0.45, 0.3] : m === 'plant' ? [0.35, 0.9, 0.45] : m === 'smooth' ? [0.85, 0.8, 1] : [1, 0.72, 0.15]));
  } else if (UI.tool === 'decor' && UI.decPrev && !UI.decPrev.ok) { u.set(UI.decPrev.x - OX, UI.decPrev.y - OZ, DECOR[UI.decPrev.type].r, 0.6); R.terrU.uBrushCol.value.setRGB(0.95, 0.25, 0.2); }
  else u.w = 0;
}
// trail ribbons are a map aid: shown when zoomed out, while planning, or for the selected trail
function trailLines() {
  const far = UI.cam.dist > 1300 || UI.tool === 'trail' || UI.tool === 'terrain' || UI.slopeView;
  for (const [, e] of R.objs) {
    if (!e.m1) continue;
    const on = !UI.ride && (far || e.o === UI.sel || e.o === UI.hover);
    e.m1.visible = e.m2.visible = on;
  }
}

// ---------- playable skiing ----------
// heights of terrain park features, in their own frame (z = downhill, a = across)
function parkProfile(type, z, a) {
  if (type === 'kicker' || type === 'bigair') {
    const k = type === 'bigair' ? 2.2 : 1, W = 5 * k, H = 1.8 * k;
    if (Math.abs(a) > W / 2 || z < -9.5 * k || z > 10.5 * k) return 0;
    if (z < -4.5 * k) return H * (z + 9.5 * k) / (5 * k);
    if (z < 1.5 * k) return H;
    return H * (1 - (z - 1.5 * k) / (9 * k));
  }
  if (type === 'rail') {
    if (Math.abs(a) < 0.8 && z > -6.2 && z < -4.2) return 0.9 * (z + 6.2) / 2;
    if (Math.abs(a) < 0.3 && z >= -4.5 && z < 4.5) return 1.07;
    return 0;
  }
  if (type === 'box') {
    if (Math.abs(a) < 1.1 && z > -4.8 && z < -3.2) return 0.7 * (z + 4.8) / 1.6;
    if (Math.abs(a) < 0.8 && z >= -3 && z < 3) return 0.74;
    return 0;
  }
  if (type === 'halfpipe') {
    if (Math.abs(z) > 30) return 0;
    const aa = Math.abs(a);
    if (aa < 3) return 0.05;
    if (aa < 8.5) { const q = aa - 3; return 5.5 - Math.sqrt(Math.max(0, 30.25 - q * q)); }
    if (aa < 11.5) return 5.5;
    return 0;
  }
  return 0;
}
const PARK_R = { kicker: 11.5, bigair: 24.5, rail: 7, box: 6, halfpipe: 33 };
function rampH(x, y) {
  let h = 0;
  for (const d of G.decor) {
    if (d.type !== 'kicker' && d.type !== 'bigair' && d.type !== 'rail' && d.type !== 'box' && d.type !== 'halfpipe') continue;
    const dx = x - d.x, dy = y - d.y, r = PARK_R[d.type]; if (dx * dx + dy * dy > r * r) continue;
    const s = Math.sin(d.rot), c = Math.cos(d.rot);
    const v = parkProfile(d.type, dx * s + dy * c, dx * c - dy * s); if (v > h) h = v;
  }
  return h;
}
const skiSurf = (x, y) => hAt(x, y) + rampH(x, y);
const gx2 = s => (skiSurf(s.x + 1.2, s.y) - skiSurf(s.x - 1.2, s.y)) / 2.4, gy2 = s => (skiSurf(s.x, s.y + 1.2) - skiSurf(s.x, s.y - 1.2)) / 2.4;

function startSki(x, y, h, opt = {}) {
  if (UI.ride) { endRideRig(); UI.ride = null; }
  // never start inside a tree
  for (let k = 0; k < 8; k++) { const row = Math.floor(clamp(y, 0, HM - 1) / CELL); const t = treeRows[row] && treeRows[row].find(t => t.a && hyp(t.x - x, t.y - y) < 2.5); if (!t) break; x += 3; }
  x = clamp(x, 20, WM - 20); y = clamp(y, 20, HM - 20);
  if (h === undefined) h = fallLineRot(x, y);
  const v0 = opt.v ?? 2;
  UI.ski = { x, y, z: skiSurf(x, y), vx: Math.sin(h) * v0, vy: Math.cos(h) * v0, blend: opt.from ? { ...opt.from, t: 0 } : null, auto: opt.steerTo !== undefined ? { h: opt.steerTo, t: 2.2 } : null, vz: 0, h, air: false, airT: 0, spin: 0, crash: 0, stillT: 0, top: 0, t: 0, vert: 0, steer: 0, cam: UI.skiCam || 0, trail: null, trailT: 0, look: null, shake: 0, fov: 55, x0: x, y0: y, h0: h, msgT: 0, immune: 1.5 };
  document.body.classList.add('riding', 'skiing'); selectObj(null); if (UI.tool !== 'select') setTool('select');
  if (!opt.quiet) skiMsg('Steer with A / D or the arrow keys · W tuck · S brake · Space jump', 3.5);
  if (!R.skier) R.skier = buildPlayer();
  R.skier.visible = true; sfx('click');
}
function stopSki() {
  const s = UI.ski; if (!s) return;
  UI.ski = null; document.body.classList.remove('riding', 'skiing'); if (R.skier) R.skier.visible = false;
  Object.assign(UI.cam, { x: s.x, y: s.y, yaw: s.h + PI, pitch: 0.32, dist: 180, h: undefined }); UI.fly = null;
  R.cam.fov = 40; R.cam.updateProjectionMatrix();
}
function skiMsg(html, secs = 1.6) { const el = $('#skiMsg'); el.innerHTML = html; el.classList.add('show'); clearTimeout(skiMsg.t); skiMsg.t = setTimeout(() => el.classList.remove('show'), secs * 1000); }
function skiCrash(s, why, ox, oy) {
  if (ox !== undefined) { const dx = s.x - ox, dy = s.y - oy, l = Math.hypot(dx, dy) || 1; s.x = ox + dx / l * 2.6; s.y = oy + dy / l * 2.6; }
  s.immune = 2.6; s.crash = 1.8; s.vx *= -0.15; s.vy *= -0.15; s.vz = 0; s.shake = 0.6; s.air = false;
  skiMsg(`${why}`, 1.8); sfx('error');
  for (let i = 0; i < 26 && parts.length < PMAX; i++) parts.push({ x: s.x, y: s.y, z: s.z + 0.5, vx: rr(-3, 3), vy: rr(-3, 3), vz: rr(1, 4), life: 0, max: rr(0.6, 1.4), k: 0 });
}
function skiInput() {
  const t = UI.skiTouch || {};
  const L = keys.has('a') || keys.has('arrowleft') || t.l, Rr = keys.has('d') || keys.has('arrowright') || t.r;
  return { steer: (Rr ? 1 : 0) - (L ? 1 : 0), tuck: keys.has('w') || keys.has('arrowup') || t.tuck, brake: keys.has('s') || keys.has('arrowdown') || t.brake };
}
function skiUpdate(rdt) {
  const s = UI.ski; if (!s) return;
  if (G.paused) updParticles(rdt);
  const inp = skiInput(), g = 9.81;
  if (s.auto) {
    s.auto.t -= rdt;
    if (inp.steer || s.auto.t <= 0) s.auto = null;
    else { const d = Math.atan2(Math.sin(s.auto.h - s.h), Math.cos(s.auto.h - s.h)); inp.steer = Math.abs(d) < 0.08 ? 0 : clamp(d * 2, -0.8, 0.8); }
  }
  s.steer += (inp.steer - s.steer) * Math.min(1, rdt * 7);
  let dt = Math.min(rdt, 0.05); const n = Math.ceil(dt / 0.012); dt /= n;
  for (let it = 0; it < n; it++) {
    s.t += dt;
    if (s.crash > 0) {
      s.crash -= dt; s.vx *= 0.9; s.vy *= 0.9; s.x += s.vx * dt; s.y += s.vy * dt; s.z = skiSurf(s.x, s.y);
      if (s.crash <= 0) { s.h = fallLineRot(s.x, s.y); s.vx = s.vy = 0; }
      continue;
    }
    const fx = Math.sin(s.h), fy = Math.cos(s.h), lx = Math.cos(s.h), ly = -Math.sin(s.h);
    if (!s.air) {
      const e = 1.5, gx = (skiSurf(s.x + e, s.y) - skiSurf(s.x - e, s.y)) / (2 * e), gy = (skiSurf(s.x, s.y + e) - skiSurf(s.x, s.y - e)) / (2 * e), k = 1 + gx * gx + gy * gy;
      s.vx -= g * gx / k * dt; s.vy -= g * gy / k * dt;
      const sp = hyp(s.vx, s.vy);
      // steering: carve at speed, pivot when slow
      s.h += s.steer * (sp < 3 ? 2.6 : clamp(2.4 - sp * 0.035, 1.1, 2.4)) * dt;
      let vf = s.vx * fx + s.vy * fy, vl = s.vx * lx + s.vy * ly;
      const grip = inp.brake ? 3 : 7.5, nl = vl * Math.exp(-grip * dt);
      // a carve redirects the speed along the skis; a skid (braking or skiing backwards) scrubs it
      if (vf >= 0 && !inp.brake) vf = Math.sqrt(Math.max(0, vf * vf + vl * vl - nl * nl) * (1 - 0.6 * dt * Math.min(1, Math.abs(vl) / (Math.abs(vf) + 1))));
      else if (vf < 0) vf *= Math.exp(-3 * dt);
      vl = nl;
      s.vx = fx * vf + lx * vl; s.vy = fy * vf + ly * vl;
      // snow friction, air drag, braking, carving bleed
      const sp2 = hyp(s.vx, s.vy);
      if (sp2 > 1e-4) {
        const dec = (inp.brake ? 4.2 : 0.35) + (inp.tuck ? 0.0028 : 0.0062) * sp2 * sp2 + Math.abs(s.steer) * sp2 * 0.05;
        const ns = Math.max(0, sp2 - dec * dt); s.vx *= ns / sp2; s.vy *= ns / sp2;
      }
      const z0 = s.z; s.x += s.vx * dt; s.y += s.vy * dt;
      const gz = skiSurf(s.x, s.y);
      // take off only when the ground falls away from the jump arc by more than the legs can absorb
      const onRamp = rampH(s.x, s.y) > 0.05, T = onRamp ? 0.22 : 0.3, zbT = z0 + s.vz * T - 0.5 * g * T * T, gT = skiSurf(s.x + s.vx * T, s.y + s.vy * T);
      if (sp2 > 5 && zbT > gT + (onRamp ? 0.3 : 1.6) && z0 + s.vz * dt > gz) { s.air = true; s.z = z0 + s.vz * dt - 0.5 * g * dt * dt; s.vz -= g * dt; s.airT = 0; s.spin = 0; }
      else { s.z = gz; s.vz = s.vx * gx2(s) + s.vy * gy2(s); }
      s.vert = Math.max(s.vert, s.vert);
      // spray
      if (sp2 > 6 && (Math.abs(s.steer) > 0.5 || inp.brake) && parts.length < PMAX - 20 && Math.random() < 0.7) {
        const side = s.steer > 0 ? -1 : 1;
        parts.push({ x: s.x + lx * side * 0.5, y: s.y + ly * side * 0.5, z: s.z + 0.15, vx: s.vx * 0.3 + lx * side * rr(1.5, 4), vy: s.vy * 0.3 + ly * side * rr(1.5, 4), vz: rr(0.8, 2.6), life: 0, max: rr(0.4, 0.9), k: 0 });
      }
    } else {
      s.airT += dt; s.vz -= g * dt;
      const turn = s.steer * 6.5 * dt; s.h += turn; s.spin += turn;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const gz = skiSurf(s.x, s.y);
      if (s.z <= gz) {
        // landing
        const e = 1.5, gx = (skiSurf(s.x + e, s.y) - skiSurf(s.x - e, s.y)) / (2 * e), gy = (skiSurf(s.x, s.y + e) - skiSurf(s.x, s.y - e)) / (2 * e), nl = Math.sqrt(1 + gx * gx + gy * gy);
        const nx = -gx / nl, ny = -gy / nl, nz = 1 / nl, vn = s.vx * nx + s.vy * ny + s.vz * nz;
        const sp = hyp(s.vx, s.vy), dirOff = sp > 2 ? Math.abs(Math.atan2(Math.sin(Math.atan2(s.vx, s.vy) - s.h), Math.cos(Math.atan2(s.vx, s.vy) - s.h))) : 0;
        const spins = Math.round(Math.abs(s.spin) / PI) * 180;
        s.z = gz; s.air = false; s.comp = clamp(-vn * 0.07, 0.1, 0.9);
        if (vn < -11) skiCrash(s, 'Flat landing.');
        else if (dirOff > 1.25 && dirOff < PI - 0.5) skiCrash(s, 'Landed sideways.');
        else {
          if (dirOff >= PI - 0.5) s.h += PI; // landed switch: just turn around
          s.vx -= nx * vn; s.vy -= ny * vn; s.vz = 0;
          if (s.airT > 0.6) {
            G.bestAir = Math.max(G.bestAir || 0, s.airT);
            skiMsg(`${spins >= 360 ? `<b>${spins}</b> · ` : ''}${s.airT.toFixed(1)} s air`, 1.6);
            if (spins >= 360 || s.airT > 1.2) sfx('cash');
            for (let i = 0; i < 14 && parts.length < PMAX; i++) parts.push({ x: s.x, y: s.y, z: s.z + 0.2, vx: rr(-2.5, 2.5) + s.vx * 0.2, vy: rr(-2.5, 2.5) + s.vy * 0.2, vz: rr(1, 3), life: 0, max: rr(0.5, 1), k: 0 });
          }
        }
      }
    }
    // obstacles: trees, buildings, lift towers
    if (s.immune > 0) s.immune -= dt;
    if (s.crash <= 0 && !(s.immune > 0) && s.z - hAt(s.x, s.y) < 5) {
      const row = Math.floor(s.y / CELL);
      for (let j = Math.max(0, row - 1); j <= Math.min(GH - 1, row + 1) && s.crash <= 0; j++) for (const t of treeRows[j]) {
        if (!t.a) continue; const dx = t.x - s.x, dy = t.y - s.y, r = 0.7 + t.s * 0.45;
        if (dx * dx + dy * dy < r * r) { skiCrash(s, 'Hugged a tree.', t.x, t.y); break; }
      }
      if (s.crash <= 0) for (const b of G.blds) { if (b.type === 'snowgun' || b.type === 'parking') continue; if (s.x > b.cx * CELL + 1 && s.x < (b.cx + b.w) * CELL - 1 && s.y > b.cy * CELL + 1 && s.y < (b.cy + b.h) * CELL - 1) { skiCrash(s, `Ran into the ${BLD_TYPES[b.type].name.toLowerCase()}.`); s.immune = 0; s.x = clamp(s.x, b.cx * CELL - 3, (b.cx + b.w) * CELL + 3); s.y = (b.cy + b.h) * CELL + 3; break; } }
      if (s.crash <= 0) for (const L of G.lifts) for (const tw of L.towers) { const dx = tw.x - s.x, dy = tw.y - s.y; if (dx * dx + dy * dy < 1.6) { skiCrash(s, 'Clipped a lift tower.', tw.x, tw.y); break; } }
    }
    if (s.x < 5 || s.y < 5 || s.x > WM - 5 || s.y > HM - 5) { s.x = clamp(s.x, 5, WM - 5); s.y = clamp(s.y, 5, HM - 5); s.vx *= -0.3; s.vy *= -0.3; }
  }
  const sp = hyp(s.vx, s.vy);
  s.top = Math.max(s.top, sp);
  if (!G.skied && s.t > 8) { G.skied = true; checkGoals(); }
  // which trail are we on?
  s.trailT -= rdt;
  if (s.trailT <= 0) {
    s.trailT = 0.3; let on = null;
    for (const t of G.trails) if (s.x > t.minX && s.x < t.maxX && polyDist(s.x, s.y, t.pts)[0] < t.w / 2 + 2) { on = t; break; }
    s.trail = on;
  }
  // stop near a lift bottom to ride it
  if (sp < 3 && !s.air && s.crash <= 0) {
    const L = G.lifts.find(l => l.open && hyp(l.x0 - s.x, l.y0 - s.y) < 32);
    s.stillT = L ? s.stillT + rdt : 0;
    if (L && s.stillT > 0.8) { stopSkiQuiet(); startRide(L); return; }
  } else s.stillT = 0;
  // HUD
  $('#skSpd').textContent = Math.round(sp * 3.6);
  $('#skInfo').innerHTML = `${s.trail ? `${diffBadge(s.trail.diff, 12)} ${esc(s.trail.name)}` : 'Off piste'} · top ${Math.round(s.top * 3.6)} km/h${G.bestAir ? ` · best air ${G.bestAir.toFixed(1)} s` : ''}`;
  // wind sound follows speed
  UI.skiWind = clamp(sp / 28, 0, 1);
}
function stopSkiQuiet() { const s = UI.ski; UI.ski = null; if (R.skier) R.skier.visible = false; document.body.classList.remove('skiing'); R.cam.fov = 40; R.cam.updateProjectionMatrix(); return s; }
function skiPose(rdt) {
  const s = UI.ski; if (!s) return false;
  const sp = hyp(s.vx, s.vy), mv = sp > 1.5 ? Math.atan2(s.vx, s.vy) : s.h;
  // skier model
  const tuck = skiInput().tuck && !s.air;
  if (rdt > 0) poseSkier(s, rdt, sp);
  trackAdd(s); trackDraw();
  // camera
  const want = 55 + clamp(sp * 0.7, 0, 20);
  s.fov += (want - s.fov) * Math.min(1, rdt * 2);
  let eye, at;
  if (s.cam === 0) {
    const back = 5.6 + sp * 0.07, up = 1.9 + sp * 0.02;
    s.camH = s.camH === undefined ? mv : s.camH + Math.atan2(Math.sin(mv - s.camH), Math.cos(mv - s.camH)) * Math.min(1, rdt * 2.6);
    const cx = s.x - Math.sin(s.camH) * back, cy = s.y - Math.cos(s.camH) * back;
    const tz = s.z + up; s.camZ = s.camZ === undefined ? tz : s.camZ + (tz - s.camZ) * Math.min(1, rdt * 6);
    const cz = Math.max(s.camZ, hAt(cx, cy) + 1.4);
    const ax = s.x + Math.sin(s.camH) * 12, ay = s.y + Math.cos(s.camH) * 12;
    eye = [cx, cy, cz]; at = [ax, ay, lerp(s.z + 0.7, skiSurf(ax, ay) + 0.9, 0.55)];
  } else {
    eye = [s.x, s.y, s.z + (s.crash > 0 ? 0.5 : tuck ? 1.25 : 1.65)];
    const ax = s.x + Math.sin(s.h) * 30, ay = s.y + Math.cos(s.h) * 30;
    at = [ax, ay, lerp(s.z + 1.4, skiSurf(ax, ay) + 1.5, 0.55)];
  }
  if (s.shake > 0) { s.shake -= rdt; eye[0] += rr(-0.15, 0.15); eye[2] += rr(-0.15, 0.15); }
  W3(eye[0], eye[1], eye[2], _v); W3(at[0], at[1], at[2], _v2);
  R.cam.up.set(0, 1, 0);
  if (!s.look) s.look = _v2.clone(); else s.look.lerp(_v2, Math.min(1, rdt * 10));
  if (s.blend) {
    const B = s.blend; B.t += rdt; const k = easeIO(Math.min(1, B.t / 1.1));
    R.cam.position.lerpVectors(B.pos, _v, k); R.cam.lookAt(_v3.lerpVectors(B.look, s.look, k));
    if (B.t >= 1.1) s.blend = null;
  } else { R.cam.position.copy(_v); R.cam.lookAt(s.look); }
  R.cam.rotateZ(s.cam === 1 ? (s.lean || 0) * 0.3 : (s.lean || 0) * 0.12);
  R.cam.fov = s.fov; R.cam.near = 0.2; R.cam.far = 60000; R.cam.updateProjectionMatrix(); R.cam.updateMatrixWorld();
  R.projScreen.multiplyMatrices(R.cam.projectionMatrix, R.cam.matrixWorldInverse); R.frustum.setFromProjectionMatrix(R.projScreen);
  UI.cam.x = s.x; UI.cam.y = s.y; UI.cam.dist = 30;
  return true;
}
function skiJump() { const s = UI.ski; if (!s || s.air || s.crash > 0) return; s.vz += 4.2; s.air = true; s.airT = 0; s.spin = 0; s.z += 0.05; }
function bindSkiPad() {
  UI.skiTouch = {};
  document.querySelectorAll('#skiPad [data-k]').forEach(b => {
    const k = b.dataset.k, on = e => { e.preventDefault(); if (k === 'jump') skiJump(); else UI.skiTouch[k] = true; b.classList.add('on'); }, off = e => { e.preventDefault(); UI.skiTouch[k] = false; b.classList.remove('on'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
  });
  $('#skCam').onclick = () => { UI.skiCam = 1 - (UI.skiCam || 0); if (UI.ski) UI.ski.cam = UI.skiCam; };
  $('#skReset').onclick = () => { const s = UI.ski; if (s) startSki(s.x0, s.y0, s.h0); };
  $('#skExit').onclick = () => stopSki();
}
