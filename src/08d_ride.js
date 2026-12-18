// ---------- lift ride: seated first-person ride on a real chair ----------
// The chair hangs from its grip at the cable point. Local frame: +z uphill (the way riders face), +y up, grip at the origin.
const RIDE_JK = ['#d7263d', '#1d63d6', '#f2b632', '#2a9d4b', '#ff7a1a', '#3b3f46', '#e85d9c', '#14a3b8', '#f4f1ea'];
const PANTS = ['#2c3440', '#1b1f24', '#4a4f57', '#28405e', '#5a4636', '#e9ecef'];
const SKIS = ['#d7263d', '#20262c', '#f2b632', '#1d63d6', '#f4f1ea', '#2a9d4b'];

// A seated person. Origin at the seat surface under the rider; faces +z (or -z when flip).
function seatedFigure(b, x, y, z, col, parts = { body: true, head: true, legs: true }, flip = false) {
  const f = flip ? -1 : 1, ry = flip ? PI : 0;
  const P = (w, h, d, dx, dy, dz, c, rx = 0) => b.box(w, h, d, x + f * dx, y + dy, z + f * dz, c, ry, rx);
  if (parts.legs) {
    for (const s of [-1, 1]) {
      P(0.17, 0.16, 0.48, s * 0.1, -0.02, 0.2, col.pants);
      P(0.15, 0.5, 0.15, s * 0.1, -0.5, 0.42, col.pants);
      P(0.13, 0.17, 0.3, s * 0.1, -0.64, 0.47, '#2a2f35');
      P(0.085, 0.025, 1.68, s * 0.11, -0.665, 0.6, col.skis);
      P(0.085, 0.025, 0.14, s * 0.11, -0.625, 1.45, col.skis, -0.5);
    }
  }
  if (parts.body) {
    P(0.44, 0.6, 0.28, 0, 0.02, -0.12, col.jacket, -0.1);
    for (const s of [-1, 1]) P(0.12, 0.44, 0.13, s * 0.28, 0.12, 0.02, col.jacket, -0.75);
  }
  if (parts.head) {
    P(0.23, 0.25, 0.24, 0, 0.64, -0.17, '#f1c9a5');
    P(0.27, 0.15, 0.28, 0, 0.82, -0.18, col.helmet);
    P(0.25, 0.08, 0.05, 0, 0.73, -0.04, '#f2b632');
  }
}
// a standing person holding their skis upright (or a cabin operator without them)
function standingFigure(b, x, y, z, col, flip = false, noSkis = false) {
  const f = flip ? -1 : 1;
  for (const s of [-1, 1]) { b.box(0.16, 0.82, 0.18, x + s * 0.11, y, z, col.pants); b.box(0.15, 0.14, 0.3, x + s * 0.11, y, z + f * 0.05, '#2a2f35'); }
  b.box(0.46, 0.64, 0.28, x, y + 0.82, z, col.jacket);
  for (const s of [-1, 1]) b.box(0.12, 0.56, 0.13, x + s * 0.3, y + 0.86, z + f * 0.03, col.jacket);
  b.box(0.23, 0.25, 0.24, x, y + 1.46, z, '#f1c9a5'); b.box(0.27, 0.15, 0.28, x, y + 1.64, z - f * 0.01, col.helmet || '#262b31');
  if (!noSkis) { b.box(0.09, 1.72, 0.03, x + 0.42, y + 0.05, z + f * 0.12, col.skis || '#d7263d'); b.box(0.09, 1.66, 0.03, x + 0.5, y + 0.05, z + f * 0.12, col.skis || '#d7263d'); }
}
function randCol(rng) { const p = a => a[Math.floor(rng() * a.length)]; return { jacket: p(RIDE_JK), pants: p(PANTS), helmet: p(['#262b31', '#f4f1ea', '#d7263d', '#1d63d6', '#3b3f46']), skis: p(SKIS) }; }

function initSeatMeshes() {
  // instanced seated riders for every chairlift: tinted body + untinted gear
  const b = new GB(), g = new GB();
  seatedFigure(b, 0, 0, 0, { jacket: '#ffffff', pants: '#4a4a4a', skis: '#20262c' }, { body: true, legs: false });
  seatedFigure(g, 0, 0, 0, { pants: '#2c3440', skis: '#20262c', helmet: '#262b31' }, { legs: true, head: true });
  const cap = 1500;
  R.seatBody = new THREE.InstancedMesh(b.geo(), R.matSk, cap); R.seatGear = new THREE.InstancedMesh(g.geo(), R.matV, cap);
  R.seatBody.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
  for (const m of [R.seatBody, R.seatGear]) { m.frustumCulled = false; m.count = 0; m.castShadow = true; R.scene.add(m); }
  R.seatCap = cap;
}

// ---------- the chair you sit on ----------
function seatX(T, i) { return (i - (T.seats - 1) / 2) * 0.56; }
function buildRideRig(L, rng) {
  const T = L.T, col = LCOL[L.type], DARK = '#2b3036', PAD = '#1f2a36';
  const rig = new THREE.Group(), b = new GB(), bar = new GB();
  const me = { jacket: '#1d63d6', pants: '#2c3440', helmet: '#262b31', skis: '#d7263d' };
  let eye, barPivot = null, mySeat = 0;
  if (T.tram) {
    // inside a 60-person tram cabin: standing room, windows all round, an operator at the front
    const W = 4.0, D = 7.3, y0 = -7.45, y1 = -4.7, sill = -6.35, head = -4.95, wall = '#e9edf1';
    b.box(1.2, 0.8, 5.5, 0, -0.55, 0, DARK); b.beam([0, -0.9, -1.0], [0, y1, -1.0], 0.2, DARK); b.beam([0, -0.9, 1.0], [0, y1, 1.0], 0.2, DARK);
    b.box(W, 0.08, D, 0, y0, 0, '#3a4148');
    b.box(W, 0.12, D, 0, y1 - 0.12, 0, col); b.box(W - 0.2, 0.02, D - 0.2, 0, y1 - 0.14, 0, '#f4f6f8');
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.12, y1 - y0, 0.12, sx * (W / 2 - 0.06), y0, sz * (D / 2 - 0.06), DARK);
    for (const s of [-1, 1]) {
      b.box(W, sill - y0, 0.05, 0, y0, s * (D / 2 - 0.025), col); b.box(0.05, sill - y0, D, s * (W / 2 - 0.025), y0, 0, col);
      b.box(W, y1 - head, 0.05, 0, head, s * (D / 2 - 0.025), col); b.box(0.05, y1 - head, D, s * (W / 2 - 0.025), head, 0, col);
      b.box(W - 0.1, 0.05, 0.08, 0, sill, s * (D / 2 - 0.06), DARK); b.box(0.08, 0.05, D - 0.1, s * (W / 2 - 0.06), sill, 0, DARK);
      for (const m of [-1, 1]) b.box(0.05, head - sill, 0.05, m * 0.7, sill, s * (D / 2 - 0.03), DARK);
      for (const m of [-1.2, 0, 1.2]) b.box(0.05, head - sill, 0.05, s * (W / 2 - 0.03), sill, m * 1.8, DARK);
      b.box(0.05, 0.05, D - 0.6, s * 0.7, y1 - 0.5, 0, '#9aa3ab');                                   // grab rails
      for (const m of [-2, -0.5, 1, 2.5]) b.box(0.03, 0.32, 0.03, s * 0.7, y1 - 0.82, m, '#9aa3ab');
    }
    b.box(1.1, 1.0, 0.45, -1.2, y0, D / 2 - 0.4, '#3a4148'); b.box(1.0, 0.06, 0.4, -1.2, y0 + 1.0, D / 2 - 0.42, '#1b2a38');
    standingFigure(b, -1.2, y0, D / 2 - 0.95, { jacket: '#c9302c', pants: '#2c3440', helmet: '#262b31' }, false, true);
    for (let i = 0; i < 16; i++) {
      const x = (rng() - 0.5) * (W - 0.9), z = (rng() - 0.5) * (D - 1.4) - 0.6;
      if (z > D / 2 - 1.8 && x > 0) continue;
      standingFigure(b, x, y0, z, randCol(rng), rng() < 0.5);
    }
    mySeat = 0; eye = new THREE.Vector3(0.05, y0 + 1.68, D / 2 - 0.55);
  } else if (T.cabin) {
    // cabin interior, seen from the inside
    const W = 2.1, D = 2.3, y0 = -3.6, y1 = -1.3, sill = -2.72, head = -1.55, wall = '#e9edf1';
    b.box(0.3, 0.3, 0.8, 0, -0.25, 0, DARK); b.beam([0, -0.1, 0], [0, y1, 0], 0.12, DARK);
    b.box(W, 0.06, D, 0, y0, 0, '#3a4148');                                    // floor
    b.box(W, 0.1, D, 0, y1 - 0.1, 0, col); b.box(W - 0.2, 0.02, D - 0.2, 0, y1 - 0.12, 0, '#f4f6f8'); // roof + ceiling
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.1, y1 - y0, 0.1, sx * (W / 2 - 0.05), y0, sz * (D / 2 - 0.05), DARK);
    for (const s of [-1, 1]) {
      b.box(W, sill - y0, 0.05, 0, y0, s * (D / 2 - 0.025), col); b.box(0.05, sill - y0, D, s * (W / 2 - 0.025), y0, 0, col);
      b.box(W, y1 - head, 0.05, 0, head, s * (D / 2 - 0.025), col); b.box(0.05, y1 - head, D, s * (W / 2 - 0.025), head, 0, col);
      b.box(W - 0.1, 0.05, 0.06, 0, sill, s * (D / 2 - 0.05), DARK); b.box(0.06, 0.05, D - 0.1, s * (W / 2 - 0.05), sill, 0, DARK);
      b.box(0.04, head - sill, 0.05, 0, sill, s * (D / 2 - 0.03), DARK);                       // window mullions
      b.box(W - 0.2, 0.42, 0.42, 0, y0, s * (D / 2 - 0.27), wall);                              // benches
      b.box(W - 0.2, 0.06, 0.44, 0, y0 + 0.42, s * (D / 2 - 0.28), PAD);
      b.box(W - 0.2, 0.5, 0.06, 0, y0 + 0.5, s * (D / 2 - 0.08), PAD);
    }
    mySeat = 0.42; eye = new THREE.Vector3(0.45, y0 + 0.48 + 0.78, -(D / 2 - 0.3));
    const m1 = randCol(rng), m2 = randCol(rng);
    seatedFigure(b, -0.45, y0 + 0.48, D / 2 - 0.3, m1, undefined, true);
    if (rng() < 0.6) seatedFigure(b, 0.5, y0 + 0.48, D / 2 - 0.3, m2, undefined, true);
    seatedFigure(b, 0.45, y0 + 0.48, -(D / 2 - 0.3), me, { legs: true });
  } else if (T.surface) {
    // standing on skis, towed up the snow
    for (const s of [-1, 1]) {
      b.box(0.16, 0.8, 0.18, s * 0.12, 0.12, 0.05, me.pants, 0, 0.15);
      b.box(0.13, 0.17, 0.3, s * 0.12, 0.03, 0.08, '#2a2f35');
      b.box(0.085, 0.025, 1.68, s * 0.12, 0.0, 0.2, me.skis); b.box(0.085, 0.025, 0.14, s * 0.12, 0.04, 1.05, me.skis, 0, -0.5);
    }
    if (!T.belt) { b.box(0.9, 0.05, 0.05, 0, 0.62, -0.18, '#4a525a'); b.beam([0, 0.64, -0.18], [0, 3.4, -1.6], 0.05, '#4a525a'); }
    eye = new THREE.Vector3(0, 1.66, 0);
  } else {
    const n = T.seats, w = n * 0.56 + 0.3, hw = w / 2, sy = -2.62;
    // grip and hanger
    b.box(0.3, 0.28, 0.75, 0, -0.26, 0, DARK); b.box(0.36, 0.12, 0.3, 0, -0.34, 0, '#4a525a');
    b.beam([0, -0.2, 0], [0, -1.05, -0.12], 0.09, DARK); b.beam([0, -1.05, -0.12], [0, -1.45, -0.62], 0.09, DARK);
    b.beam([0, -1.45, -0.62], [0, -2.25, -0.62], 0.09, DARK);
    b.beam([-hw + 0.08, -2.25, -0.6], [hw - 0.08, -2.25, -0.6], 0.07, DARK);
    for (const s of [-1, 1]) {
      b.beam([s * (hw - 0.08), -2.25, -0.6], [s * hw, sy - 0.1, -0.42], 0.07, DARK);
      b.beam([s * hw, sy - 0.1, -0.42], [s * hw, sy - 0.1, 0.32], 0.07, DARK);
      b.box(0.05, 0.04, 0.5, s * (hw + 0.02), sy + 0.22, -0.05, DARK);           // armrests
      b.beam([s * (hw + 0.02), sy + 0.22, 0.18], [s * hw, sy - 0.08, 0.2], 0.04, DARK);
    }
    b.box(w, 0.08, 0.66, 0, sy - 0.14, 0.0, col); b.box(w, 0.66, 0.06, 0, sy - 0.04, -0.38, col, 0, -0.14);
    for (let i = 0; i < n; i++) {
      const x = seatX(T, i);
      b.box(0.5, 0.09, 0.56, x, sy - 0.06, 0.02, PAD); b.box(0.5, 0.52, 0.07, x, sy + 0.02, -0.32, PAD, 0, -0.14);
    }
    if (T.warm) { // bubble frame (the bubble itself is up behind you)
      b.beam([-hw, -1.5, -0.7], [hw, -1.5, -0.7], 0.06, DARK);
    }
    // restraint bar: hinged behind the riders' heads, comes over the top and down in front
    barPivot = new THREE.Group(); barPivot.position.set(0, -1.72, -0.48);
    for (const s of [-1, 1]) bar.beam([s * (hw - 0.04), 0, 0], [s * (hw - 0.04), -0.42, 0.98], 0.05, DARK);
    bar.beam([-hw + 0.04, -0.42, 0.98], [hw - 0.04, -0.42, 0.98], 0.05, '#3a4148');
    for (let i = 0; i < n; i += 2) {
      const x = (seatX(T, i) + seatX(T, Math.min(n - 1, i + 1))) / 2;
      bar.beam([x, -0.42, 0.98], [x, -1.2, 1.12], 0.045, '#3a4148');
      bar.beam([x - 0.42, -1.2, 1.12], [x + 0.42, -1.2, 1.12], 0.05, '#3a4148');
    }
    mySeat = Math.max(0, Math.floor((n - 1) / 2));
    const mx = seatX(T, mySeat);
    for (const s of [-1, 1]) bar.box(0.075, 0.07, 0.1, mx + s * 0.19, -0.455, 0.965, '#20262c');   // your gloves on the bar
    for (let i = 0; i < n; i++) {
      if (i === mySeat) { seatedFigure(b, mx, sy, 0.02, me, { legs: true }); continue; }
      if (Math.abs(i - mySeat) >= 2 && rng() < 0.7) seatedFigure(b, seatX(T, i), sy, 0.02, randCol(rng));
    }
    eye = new THREE.Vector3(mx, sy + 0.82, -0.12);
  }
  const mat = R.rideMat || (R.rideMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  if (!mat.userData.cl) { mat.userData.cl = 1; cloudify(mat); }
  const m = new THREE.Mesh(b.geo(), mat); m.castShadow = true; m.receiveShadow = true; rig.add(m);
  if (barPivot) { const bm = new THREE.Mesh(bar.geo(), mat); bm.castShadow = true; barPivot.add(bm); rig.add(barPivot); }
  return { rig, eye, barPivot };
}

// ---------- ride state ----------
const RIDE_RATES = [1, 3, 8];
function startRide(o) {
  if (!o || !o.built) return;
  if (o.kind === 'trail') { const p = o.pts[0], q = o.pts[Math.min(4, o.pts.length - 1)]; startSki(p[0], p[1], Math.atan2(q[0] - p[0], q[1] - p[1])); return; }
  if (UI.ski) stopSkiQuiet();
  endRideRig();
  const L = o, rng = mulberry32((L.id * 7919 + (Date.now() & 0xffff)) >>> 0);
  const { rig, eye, barPivot } = buildRideRig(L, rng);
  R.scene.add(rig);
  // where the towers are along the cable
  const tw = L.towers.map(t => { let bi = 0, bd = 1e9; for (let i = 0; i < L.cp.length; i++) { const d = hyp(L.cp[i].x - t.x, L.cp[i].y - t.y); if (d < bd) { bd = d; bi = i; } } return L.cum[bi]; }).sort((a, b) => a - b);
  UI.ride = {
    o: L, d: L.T.surface ? 2 : 0, v: 0, t: 0, rig, eye, barPivot, bar: L.T.surface || L.T.cabin ? 0 : 1, barT: 0, tw, twi: 0,
    yaw: 0, pitch: L.T.cabin ? -0.08 : -0.22, fov: 62, idle: 0, sa: 0, va: 0, sb: 0, vb: 0, bob: 0, vbob: 0, rate: UI.rideRate ?? 1, unload: 0, rng,
  };
  document.body.classList.add('riding'); selectObj(null); setTool('select');
  $('#rideName').innerHTML = rideLabel(L); renderRideRate();
  rideMsg('Drag to look around', 3);
  sfx('click');
}
function rideLabel(o) { return `<span class="ic">${ICONS[o.type]}</span><span><b>${esc(o.name)}</b><small id="rideSub"></small></span><span id="rideProg"><i></i></span>`; }
function renderRideRate() {
  const r = UI.ride; if (!r) return;
  document.querySelectorAll('#rideRate button').forEach((b, i) => b.classList.toggle('on', i === r.rate));
}
function rideMsg(html, secs) { skiMsg(html, secs); }
function endRideRig() { const r = UI.ride; if (r && r.rig) { R.scene.remove(r.rig); r.rig.traverse(o => { if (o.geometry) o.geometry.dispose(); }); } }
function stopRide() {
  const r = UI.ride; if (!r) return;
  endRideRig(); UI.ride = null; document.body.classList.remove('riding');
  const L = r.o, p = cableAt(L, r.d), c = UI.cam;
  Object.assign(c, { x: clamp(p.x, 0, WM), y: clamp(p.y, 0, HM), dist: 320, pitch: 0.34, yaw: Math.atan2(-L.ux, -L.uy), h: undefined });
  camVel.x = camVel.y = camVel.yaw = 0; UI.fly = null;
  R.cam.fov = 40; R.cam.near = 1; R.cam.updateProjectionMatrix();
}
function rideLook(dx, dy) {
  const r = UI.ride; if (!r) return;
  r.yaw = clamp(r.yaw + dx * 0.0042 * (r.fov / 62), -2.6, 2.6); r.pitch = clamp(r.pitch + dy * 0.0042 * (r.fov / 62), -1.25, 0.9); r.idle = 0;
}
function rideZoom(dy) { const r = UI.ride; if (r) r.fov = clamp(r.fov * Math.exp(dy * 0.0012), 28, 80); }
function rideSpeedProfile(r, L) {
  // detachables crawl through the terminals; fixed grips run at line speed the whole way
  const T = L.T, line = T.speed;
  if (T.surface) return line;
  if (L.windHold) return 0; // stopped on a wind hold
  if (T.tram) { const a = 0.55; return Math.min(line, 0.8 + Math.sqrt(2 * a * r.d), 0.35 + Math.sqrt(2 * a * Math.max(0, L.clen - 2.5 - r.d))); }
  if (!T.express) return Math.min(line, 0.6 + r.t * 1.2);
  return line; // the station crawl is in the cable mapping (detS), shared with every chair
}
function ridePose(rdt) {
  const r = UI.ride, L = r && r.o;
  if (!L || !G.lifts.includes(L)) { stopRide(); return false; }
  const T = L.T;
  r.t += rdt; r.idle += rdt;
  // keyboard look
  const kx = (keys.has('arrowleft') || keys.has('a') ? 1 : 0) - (keys.has('arrowright') || keys.has('d') ? 1 : 0), ky = (keys.has('arrowup') || keys.has('w') ? 1 : 0) - (keys.has('arrowdown') || keys.has('s') ? 1 : 0);
  if (kx || ky) rideLook(-kx * rdt * 330, ky * rdt * 330);
  if (L.windHold && !r.heldMsg) { r.heldMsg = 1; rideMsg(`<b>Wind hold.</b> The lift has stopped and the ${T.cabin ? 'cabin' : 'chair'} rocks in the gusts. It restarts when the wind eases.`, 6); sfx('bar'); }
  else if (!L.windHold) r.heldMsg = 0;
  // travel
  const fast = keys.has('f') || keys.has('shift');
  const rate = fast ? 8 : RIDE_RATES[r.rate] || 1;
  const vt = rideSpeedProfile(r, L), v0 = r.v;
  r.v += (vt - r.v) * Math.min(1, rdt * 1.6);
  const acc = (r.v - v0) / Math.max(1e-3, rdt);
  r.d = Math.min(L.clen, r.d + r.v * rdt * rate);
  // towers: the chair rolls over the sheave train
  while (r.twi < r.tw.length && (T.express ? detS(L, r.d) : r.d) >= r.tw[r.twi] - 1.2) {
    r.twi++; r.vb += 0.16 + r.v * 0.02 + (T.tram ? 0.12 : 0); r.vbob -= 0.55; r.va += (r.rng() - 0.5) * 0.08;
    if (rate < 4) sfx('sheave');
  }
  // pendulum swing (real time, not sped up)
  const w2 = 9.81 / (T.tram ? 6.5 : 2.6), wind = (WX.cur.wind || 0.2);
  const gust = Math.sin(r.t * 0.37) * 0.6 + Math.sin(r.t * 1.13 + 1.7) * 0.4;
  r.va += (-w2 * r.sa - 0.32 * r.va + gust * wind * 0.05) * rdt; r.sa += r.va * rdt;
  r.vb += (-w2 * r.sb - 0.42 * r.vb - acc * 0.05) * rdt; r.sb += r.vb * rdt;
  r.vbob += (-28 * r.bob - 3.2 * r.vbob) * rdt; r.bob += r.vbob * rdt;
  // restraint bar: down after the station, up again before the top
  if (r.barPivot) {
    const want = r.d > 26 && r.d < L.clen - 55 ? 0 : 1;
    if ((want === 0 && r.bar === 1 && r.barT === 0) || (want === 1 && r.bar === 0 && r.barT === 0)) { r.barT = want ? 1 : -1; sfx('bar'); }
    if (r.barT) { r.bar = clamp(r.bar + r.barT * rdt / 1.4, 0, 1); if (r.bar === 0 || r.bar === 1) r.barT = 0; }
    r.barPivot.rotation.x = -1.78 * easeIO(r.bar);
  }
  // pose the rig
  const p = cableAt(L, r.d), ry = Math.atan2(L.ux, L.uy);
  if (T.surface) {
    const z = hAt(p.x, p.y), z2 = hAt(p.x + L.ux * 2, p.y + L.uy * 2);
    W3(p.x, p.y, z + (T.belt ? 0.28 : 0), r.rig.position);
    r.slope = Math.atan2(z2 - z, 2);
    r.rig.rotation.set(-r.slope, ry, Math.sin(r.t * 1.7) * 0.015, 'YXZ');
  } else {
    W3(p.x, p.y, p.z + r.bob * 0.12, r.rig.position);
    r.rig.rotation.set(r.sb, ry, r.sa, 'YXZ');
  }
  r.rig.updateMatrixWorld(true);
  // unloading: stand up and ski away
  const endAt = T.surface ? L.clen - 3 : L.clen - 2.5;
  if (r.d >= endAt) {
    if (!r.unload) {
      r.unload = 1;
      const from = { pos: R.cam.position.clone(), look: _v2.copy(R.cam.position).add(_v3.set(0, 0, -1).applyQuaternion(R.cam.quaternion).multiplyScalar(20)).clone() };
      endRideRig(); UI.ride = null; document.body.classList.remove('riding');
      R.cam.near = 1;
      const t = G.trails.filter(t => t.open && hyp(t.pts[0][0] - L.exitX, t.pts[0][1] - L.exitY) < 80)[0];
      const h = t ? Math.atan2(t.pts[Math.min(4, t.pts.length - 1)][0] - t.pts[0][0], t.pts[Math.min(4, t.pts.length - 1)][1] - t.pts[0][1]) : Math.atan2(L.ux, L.uy);
      const ex = T.tram ? 26 : T.cabin ? 17 : T.surface ? 5 : 10, sx = L.x1 + L.ux * ex, sy = L.y1 + L.uy * ex;
      startSki(sx, sy, Math.atan2(L.ux, L.uy), { v: 3.2, from, steerTo: h, quiet: true });
      skiMsg(`Top of ${esc(L.name)}${t ? ` · ${diffBadge(t.diff, 14)} ${esc(t.name)}` : ''}`, 2.2);
      return skiPose(0);
    }
  }
  // camera: seated head, look offset, head-stabilised against half of the swing
  if (r.idle > 7) { r.yaw *= Math.exp(-rdt * 0.4); r.pitch += ((T.cabin ? -0.08 : -0.22) - r.pitch) * (1 - Math.exp(-rdt * 0.4)); }
  const eye = r.rig.localToWorld(_v.copy(r.eye));
  R.cam.position.copy(eye);
  _q.setFromEuler(_e.set(T.surface ? (r.slope || 0) * 0.8 : r.sb * 0.5, ry + PI, -r.sa * 0.5, 'YXZ'));
  R.cam.quaternion.copy(_q).multiply(new THREE.Quaternion().setFromEuler(_e.set(r.pitch, r.yaw, 0, 'YXZ')));
  R.cam.up.set(0, 1, 0);
  R.cam.fov = r.fov; R.cam.near = 0.06; R.cam.far = 60000; R.cam.updateProjectionMatrix(); R.cam.updateMatrixWorld();
  R.projScreen.multiplyMatrices(R.cam.projectionMatrix, R.cam.matrixWorldInverse); R.frustum.setFromProjectionMatrix(R.projScreen);
  UI.cam.x = p.x; UI.cam.y = p.y; UI.cam.dist = 40;
  // HUD
  const left = Math.max(0, (L.clen - r.d) / Math.max(0.5, T.speed * rate));
  const sub = $('#rideSub'); if (sub) sub.textContent = L.windHold ? ` ${Math.round(L.clen - r.d)} m · stopped: wind hold` : ` ${Math.round(L.clen - r.d)} m · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} to the top`;
  const pr = $('#rideProg i'); if (pr) pr.style.width = (r.d / L.clen * 100).toFixed(1) + '%';
  return true;
}
// chairs on the line you ride move in step with yours, and the chair you sit in is drawn by the rig
function rideChairPhase(L) { const r = UI.ride; return r && r.o === L ? r.d : null; }

// seated riders on every chairlift (instanced)
function putSeated(k, x, y, z, yaw, c3) {
  W3(x, y, z, _v2); _q.setFromAxisAngle(_v3.set(0, 1, 0), yaw); _m.compose(_v2, _q, _s.set(1, 1, 1));
  R.seatBody.setMatrixAt(k, _m); R.seatGear.setMatrixAt(k, _m); R.seatBody.setColorAt(k, c3);
}
const _seatC = RIDE_JK.map(c => LC(c));
function updateSeated() {
  if (!R.seatBody) return;
  let n = 0; const cap = R.seatCap - 1, r = UI.ride;
  for (const L of G.lifts) {
    const T = L.T; if (!L.built || T.surface || T.cabin) continue;
    if (!R.frustum.intersectsSphere(_sph.set(W3((L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2, (L.z0 + L.z1) / 2, _v), L.clen / 2 + 50))) continue;
    const ry = Math.atan2(L.ux, L.uy), sp = L.spacing;
    if (r && r.o === L) {
      // ride: fill the chairs around you from a stable hash so they don't flicker
      const base = Math.floor(r.d / sp), ph = r.d - base * sp;
      for (let k = -40; k <= 40 && n < cap; k++) {
        if (k === 0) continue;
        const s = ph + (base + k) * sp; if (s < 4 || s > L.clen - 4) continue;
        const id = base + k, p = cableAt(L, s);
        for (let i = 0; i < T.seats && n < cap; i++) {
          const hsh = Math.sin(id * 91.7 + i * 13.3 + L.id) * 43758.5453, u = hsh - Math.floor(hsh);
          if (u > 0.5) continue;
          const sx = seatX(T, i); putSeated(n++, p.x + L.px * sx, p.y + L.py * sx, p.z - 2.62, ry, _seatC[Math.floor(u * 20) % _seatC.length]);
        }
      }
      continue;
    }
    // sim riders: seat them on the chairs in groups
    const riders = skiers.filter(s => s.lift === L && s.st === ST.RIDE);
    let slot = 0;
    for (const s of riders) {
      if (n >= cap) break;
      if (!s.c3) s.c3 = LC(s.col);
      const sx = seatX(T, slot++ % T.seats);
      putSeated(n++, s.x + L.px * sx, s.y + L.py * sx, (s.z || hAt(s.x, s.y)) - 2.62, ry, s.c3);
    }
  }
  R.seatBody.count = R.seatGear.count = n;
  R.seatBody.instanceMatrix.needsUpdate = R.seatGear.instanceMatrix.needsUpdate = true; if (R.seatBody.instanceColor) R.seatBody.instanceColor.needsUpdate = true;
}
function bindRide() {
  $('#rideExit').onclick = () => stopRide();
  document.querySelectorAll('#rideRate button').forEach((b, i) => b.onclick = () => { UI.rideRate = i; if (UI.ride) UI.ride.rate = i; renderRideRate(); });
}
