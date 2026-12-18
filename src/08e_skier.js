// ---------- the skier you play: posed model and the tracks you leave ----------
function buildPlayer() {
  const jacket = '#d7263d', pants = '#262c35', DARK = '#1c2127';
  const root = new THREE.Group(), tilt = new THREE.Group(), upper = new THREE.Group();
  const lo = new GB(), up = new GB();
  for (const s of [-1, 1]) {
    lo.box(0.09, 0.03, 1.7, s * 0.11, 0, 0.12, '#f2b632'); lo.box(0.09, 0.03, 0.16, s * 0.11, 0.035, 1.02, '#f2b632', 0, -0.5);
    lo.box(0.13, 0.2, 0.3, s * 0.11, 0.03, 0.03, DARK);
    lo.beam([s * 0.11, 0.18, 0.03], [s * 0.11, 0.55, 0.2], 0.13, pants);
  }
  // upper body pivots at the knees so a deeper crouch folds the whole skier forward
  for (const s of [-1, 1]) up.beam([s * 0.11, 0, 0], [s * 0.1, 0.33, -0.24], 0.16, pants);
  up.box(0.42, 0.58, 0.25, 0, 0.3, -0.2, jacket, 0, 0.32);
  up.box(0.22, 0.23, 0.24, 0, 0.88, -0.02, '#f1c9a5'); up.box(0.26, 0.14, 0.27, 0, 1.03, -0.03, '#20262c'); up.box(0.24, 0.08, 0.04, 0, 0.94, 0.11, '#f2b632');
  for (const s of [-1, 1]) {
    up.beam([s * 0.23, 0.78, -0.08], [s * 0.3, 0.5, 0.26], 0.11, jacket);
    up.box(0.09, 0.09, 0.11, s * 0.3, 0.45, 0.27, DARK);
    up.beam([s * 0.3, 0.5, 0.28], [s * 0.36, -0.52, -0.12], 0.024, '#9aa3ab');
  }
  const lm = new THREE.Mesh(lo.geo(), R.matV), um = new THREE.Mesh(up.geo(), R.matV);
  lm.castShadow = um.castShadow = true;
  upper.position.set(0, 0.55, 0.2); upper.add(um);
  tilt.add(lm, upper); root.add(tilt);
  root.userData = { tilt, upper };
  R.scene.add(root);
  return root;
}
// pose: heading, lean into the turn, crouch (tuck / compression), pitch to the slope
function poseSkier(s, rdt, sp) {
  const m = R.skier, { tilt, upper } = m.userData;
  W3(s.x, s.y, s.z, m.position);
  m.rotation.set(0, s.h, 0);
  // lean from lateral acceleration (v * turn rate), the way a carving skier inclines
  const dh = Math.atan2(Math.sin(s.h - (s.hPrev ?? s.h)), Math.cos(s.h - (s.hPrev ?? s.h))) / Math.max(1e-3, rdt);
  s.hPrev = s.h;
  const want = s.air || s.crash > 0 ? 0 : clamp(-Math.atan(sp * dh / 9.81) * 0.85, -0.85, 0.85);
  s.lean = (s.lean || 0) + (want - (s.lean || 0)) * Math.min(1, rdt * 9);
  // fore-aft: follow the slope under the skis
  const ax = s.x + Math.sin(s.h), ay = s.y + Math.cos(s.h), bx = s.x - Math.sin(s.h), by = s.y - Math.cos(s.h);
  const pitch = s.air ? clamp(-s.vz * 0.03, -0.4, 0.4) : Math.atan2(skiSurf(bx, by) - skiSurf(ax, ay), 2);
  s.pitchV = (s.pitchV || 0) + (pitch - (s.pitchV || 0)) * Math.min(1, rdt * 10);
  tilt.rotation.set(s.pitchV, 0, s.lean, 'YXZ');
  // crouch: tuck, absorbing bumps, landing, crashing
  const inp = skiInput();
  s.comp = Math.max(0, (s.comp || 0) - rdt * 2.2);
  const crouch = s.crash > 0 ? 1.4 : Math.min(1.2, (inp.tuck && !s.air ? 0.85 : inp.brake ? 0.35 : 0.15) + s.comp + Math.abs(s.lean) * 0.3);
  s.crouch = (s.crouch || 0) + (crouch - (s.crouch || 0)) * Math.min(1, rdt * 8);
  upper.rotation.x = 0.12 + s.crouch * 0.55;
  upper.position.y = 0.55 - s.crouch * 0.13;
  if (s.crash > 0) { tilt.rotation.z = 1.35; upper.rotation.x = 0.4; }
  m.visible = s.cam === 0;
}

// ---------- ski tracks: two thin grooves that stay in the snow ----------
const TRK_N = 1800;
const TRK = { pts: [], dirty: false, mesh: null };
function trackInit() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRK_N * 2 * 2 * 3), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(TRK_N * 12), 1));
  const mat = new THREE.MeshBasicMaterial({ color: 0x9fb0c4, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  TRK.mesh = new THREE.Mesh(g, mat); TRK.mesh.frustumCulled = false; TRK.mesh.renderOrder = 2;
  R.scene.add(TRK.mesh);
}
function trackAdd(s) {
  if (!TRK.mesh) trackInit();
  const P = TRK.pts, last = P[P.length - 1];
  const on = !s.air && s.crash <= 0 && hyp(s.vx, s.vy) > 1;
  if (!on) { if (last && !last.gap) last.gap = true; return; }
  if (last && !last.gap && hyp(last.x - s.x, last.y - s.y) < 0.7) return;
  // the skis track a little apart when carving and spread when skidding
  const mv = Math.atan2(s.vx, s.vy), skid = Math.abs(Math.sin(mv - s.h));
  P.push({ x: s.x, y: s.y, h: mv, w: 0.045 + skid * 0.25, gap: false });
  if (P.length > TRK_N) P.shift();
  TRK.dirty = true;
}
function trackDraw() {
  if (!TRK.mesh || !TRK.dirty) return;
  TRK.dirty = false;
  const P = TRK.pts, pos = TRK.mesh.geometry.attributes.position.array, idx = TRK.mesh.geometry.index;
  let o = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i], lx = Math.cos(p.h), ly = -Math.sin(p.h), z = skiSurf(p.x, p.y) + 0.02;
    for (const sd of [-0.12, 0.12]) {
      const cx = p.x + lx * sd, cy = p.y + ly * sd;
      for (const e of [-p.w, p.w]) { W3(cx + lx * e, cy + ly * e, z, _v); pos[o++] = _v.x; pos[o++] = _v.y; pos[o++] = _v.z; }
    }
  }
  // quads between consecutive samples, none across a jump or a fall
  const ix = idx.array; let n = 0;
  for (let i = 0; i < P.length - 1; i++) {
    if (P[i].gap) continue;
    for (let k = 0; k < 2; k++) { const a = (i * 2 + k) * 2, b = a + 4; ix[n++] = a; ix[n++] = b; ix[n++] = a + 1; ix[n++] = a + 1; ix[n++] = b; ix[n++] = b + 1; }
  }
  idx.needsUpdate = true;
  TRK.mesh.geometry.attributes.position.needsUpdate = true;
  TRK.mesh.geometry.setDrawRange(0, n);
}

// ---------- guest tracks: lines left in untracked powder until it is skied out, groomed or snowed over ----------
// a ring of short quads; each remembers its run and how far down it lies so cats and new snow can wipe them
const GT_N = 90000, GT_STEP = 1.8, GT_PER = 11000;
const GT = { mesh: null, n: 0, head: 0, segT: new Array(GT_N).fill(null), segD: new Float32Array(GT_N), lo: 1e9, hi: -1, full: false, byT: new Map(), chk: 0 };
function gtrkInit() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GT_N * 4 * 3), 3));
  const ix = new Uint32Array(GT_N * 6);
  for (let k = 0; k < GT_N; k++) { const a = k * 4, o = k * 6; ix[o] = a; ix[o + 1] = a + 2; ix[o + 2] = a + 1; ix[o + 3] = a + 1; ix[o + 4] = a + 2; ix[o + 5] = a + 3; }
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  const mat = new THREE.MeshBasicMaterial({ color: 0x8297b2, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  GT.mesh = new THREE.Mesh(g, mat); GT.mesh.frustumCulled = false; GT.mesh.renderOrder = 2;
  R.scene.add(GT.mesh);
}
function gtrkReset() {
  if (!GT.mesh) return;
  GT.mesh.geometry.attributes.position.array.fill(0); GT.segT.fill(null); GT.byT.clear();
  GT.n = 0; GT.head = 0; GT.full = true; GT.lo = 1e9; GT.hi = -1;
  for (const s of skiers) s.gt = null;
}
// called from the guest sim while skiing a run
function gtrkStep(s, t) {
  if (!GT.mesh || t.state !== 'powder' || UI.preview) { s.gt = null; return; }
  const g = s.gt;
  if (!g || g.t !== t) {
    // only the first dozen or two passes show (more on a wide run): after that it reads as tracked out anyway
    // whole passes are budgeted up front so a line never stops halfway down
    const np = t._gtp || 0, mx = clamp(Math.min(Math.round(t.w * 0.5), Math.floor(GT_PER / (t.len * 1.3 / GT_STEP))), 4, 20);
    s.gt = np < mx ? { t, d: s.d, ph: s.ph, x: s.x, y: s.y } : { t, off: true };
    if (np < mx) t._gtp = np + 1;
    return;
  }
  if (g.off) return;
  const l = hyp(s.x - g.x, s.y - g.y);
  if (l < GT_STEP) return;
  const sync = () => { g.d = s.d; g.ph = s.ph; g.x = s.x; g.y = s.y; };
  // a fall, a teleport or a stretch a cat has already groomed: no line
  if (l > 60 || s.d <= g.d) return sync();
  if (t._gsec) for (const q of t._gsec) if (s.d >= q.a && s.d < q.a + q.g) return sync();
  if ((GT.byT.get(t) || 0) >= GT_PER * 1.5) { g.off = true; return; }
  // the sim moves a guest several metres a step: rebuild the curve in between from their turn phase
  const n = Math.min(24, Math.ceil(l / GT_STEP)), amp = s.amp || 0, lane = s.lane || 0, w = s.board ? 0.3 : 0.22;
  const pos = GT.mesh.geometry.attributes.position.array;
  let px = g.x, py = g.y, pz = skiSurf(px, py) + 0.03;
  for (let q = 1; q <= n; q++) {
    const f = q / n, d = g.d + (s.d - g.d) * f, lat = Math.sin(g.ph + (s.ph - g.ph) * f) * amp + lane;
    let x, y;
    if (q === n) { x = s.x; y = s.y; } else { const p = trailPoint(t, d); x = p[0] + lat * t.nx[p[2]]; y = p[1] + lat * t.ny[p[2]]; }
    const dx = x - px, dy = y - py, sl = hyp(dx, dy) || 1, nx = -dy / sl * w, ny = dx / sl * w, z = skiSurf(x, y) + 0.03;
    const k = GT.head; let o = k * 12;
    const put = (a, b, c) => { W3(a, b, c, _v); pos[o++] = _v.x; pos[o++] = _v.y; pos[o++] = _v.z; };
    put(px + nx, py + ny, pz); put(px - nx, py - ny, pz); put(x + nx, y + ny, z); put(x - nx, y - ny, z);
    const old = GT.segT[k]; if (old) { const c = GT.byT.get(old) - 1; if (c > 0) GT.byT.set(old, c); else GT.byT.delete(old); }
    GT.segT[k] = t; GT.segD[k] = d; GT.byT.set(t, (GT.byT.get(t) || 0) + 1);
    GT.head = (k + 1) % GT_N; GT.n = Math.min(GT_N, GT.n + 1);
    if (k < GT.lo) GT.lo = k; if (k > GT.hi) GT.hi = k;
    px = x; py = y; pz = z;
  }
  sync();
}
// wipe a run's tracks, or only the stretch [d0, d1] of it a cat has just groomed
function gtrkClear(t, d0 = -1, d1 = 1e9) {
  if (!GT.mesh || !GT.byT.has(t)) { if (d0 < 0) t._gtp = 0; return; }
  const pos = GT.mesh.geometry.attributes.position.array;
  let c = GT.byT.get(t);
  for (let k = 0; k < GT_N && c > 0; k++) {
    if (GT.segT[k] !== t) continue;
    const d = GT.segD[k]; if (d < d0 || d > d1) continue;
    pos.fill(0, k * 12, k * 12 + 12); GT.segT[k] = null; c--;
    if (k < GT.lo) GT.lo = k; if (k > GT.hi) GT.hi = k;
  }
  if (c > 0) GT.byT.set(t, c); else GT.byT.delete(t);
  if (d0 < 0) t._gtp = 0;
}
function gtrkDraw(rdt) {
  if (!GT.mesh) gtrkInit();
  // runs that are skied out, groomed or gone lose their tracks
  GT.chk -= rdt;
  if (GT.chk <= 0) { GT.chk = 1; for (const t of [...GT.byT.keys()]) if (t.state !== 'powder' || !G.trails.includes(t)) gtrkClear(t); }
  // falling snow slowly fills them back in
  const fill = typeof SNOW !== 'undefined' ? clamp((SNOW.fresh - SNOW.since) / 8, 0, 1) : 0;
  GT.mesh.material.opacity = 0.42 * (1 - fill * 0.75);
  GT.mesh.visible = GT.n > 0;
  const a = GT.mesh.geometry.attributes.position;
  if (GT.full) { a.updateRange = { offset: 0, count: -1 }; a.needsUpdate = true; GT.full = false; }
  else if (GT.hi >= GT.lo) { a.updateRange = { offset: GT.lo * 12, count: (GT.hi - GT.lo + 1) * 12 }; a.needsUpdate = true; }
  GT.lo = 1e9; GT.hi = -1;
  GT.mesh.geometry.setDrawRange(0, GT.n * 6);
}
