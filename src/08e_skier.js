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
