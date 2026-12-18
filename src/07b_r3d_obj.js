// ---------- 3D objects: lifts, buildings, trails, people, machines ----------
const LCOL = { carpet: '#7a8a99', tbar: '#7a8a99', double: '#2f7fd1', quad: '#d7263d', six: '#f2b632', gondola: '#d7263d', tram: '#c9302c' };
const TRAIL_COL = ['#2a9d4b', '#1d63d6', '#111111', '#111111'];
const ORANGE = '#ff7a1a', CONCRETE = '#a9aaa8', STEEL = '#5d6872', TIMBER = '#c8a165', SNOWROOF = '#f3f7fb';

// ---------- people ----------
function initSkierMeshes() {
  const b = new GB();
  b.box(0.17, 0.78, 0.22, -0.1, 0.05, 0, '#4a4a4a'); b.box(0.17, 0.78, 0.22, 0.1, 0.05, 0, '#4a4a4a');
  b.box(0.46, 0.62, 0.28, 0, 0.8, 0, '#ffffff');
  b.box(0.12, 0.55, 0.14, -0.29, 0.84, 0.04, '#eeeeee', 0, 0.3); b.box(0.12, 0.55, 0.14, 0.29, 0.84, 0.04, '#eeeeee', 0, 0.3);
  R.skBodyGeo = b.geo();
  const g = new GB();
  g.box(0.24, 0.26, 0.25, 0, 1.43, 0, '#f1c9a5'); g.box(0.27, 0.14, 0.28, 0, 1.6, -0.01, '#262b31'); g.box(0.25, 0.07, 0.04, 0, 1.5, 0.13, '#f2b632');
  g.box(0.09, 0.03, 1.7, -0.11, 0, 0.1, '#20262c'); g.box(0.09, 0.03, 1.7, 0.11, 0, 0.1, '#20262c');
  R.skGearGeo = g.geo();
  makeSkierMeshes(2500);
  const rg = new THREE.RingGeometry(0.75, 1, 32); rg.rotateX(-PI / 2);
  R.selRing = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffcc33, depthTest: false, transparent: true }));
  R.selRing.renderOrder = 10; R.selRing.visible = false; R.scene.add(R.selRing);
}
function makeSkierMeshes(cap) {
  if (R.skBody) { R.scene.remove(R.skBody, R.skGear); R.skBody.dispose(); R.skGear.dispose(); }
  R.skCap = cap;
  R.skBody = new THREE.InstancedMesh(R.skBodyGeo, R.matSk, cap); R.skGear = new THREE.InstancedMesh(R.skGearGeo, R.matV, cap);
  for (const m of [R.skBody, R.skGear]) { m.frustumCulled = false; m.count = 0; m.receiveShadow = false; R.scene.add(m); }
  R.skBody.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
}
const WORKER_C = LC(ORANGE);
function workerSpots() {
  const out = [];
  if (G.paused && !R.workFrozen) R.workFrozen = true;
  for (const o of G.projects) {
    if (!o.crews || !(o.rush || isWorkTime())) continue;
    const st = stageOf(o), n = Math.min(10, o.crews * 2 + 1), sp = [];
    if (o.kind === 'lift') {
      const at = f => [lerp(o.x0, o.x1, f), lerp(o.y0, o.y1, f)];
      const nt = o.towers.length;
      if (o.type === 'carpet') sp.push(at(st.i === 1 ? st.f : 0.5));
      else if (st.i === 0) sp.push(at(clearFrac(o)));
      else if (st.i === 1 || st.i === 2) { const t = o.towers[Math.min(nt - 1, Math.floor(st.f * nt))]; if (t) sp.push([t.x, t.y]); sp.push([o.x0, o.y0]); }
      else if (st.i === 5) sp.push([o.x0 - o.ux * 8, o.y0 - o.uy * 8]);
      else { sp.push([o.x0, o.y0]); sp.push([o.x1, o.y1]); }
    } else if (o.kind === 'trail') {
      const f = st.i === 0 ? st.f : st.i === 1 ? clearFrac(o) : st.i === 2 ? gradeFrac(o) : 0;
      const p = trailPoint(o, o.len * f); sp.push([p[0], p[1]]);
      if (st.i === 3) { const e = o.pts[o.pts.length - 1]; sp.push([e[0], e[1]]); }
    } else {
      const W = o.w * CELL, D = o.h * CELL;
      sp.push([o.x - W * 0.3, o.y + D * 0.3], [o.x + W * 0.3, o.y + D * 0.3], [o.x, o.y - D * 0.2]);
    }
    out.push({ o, sp, n, r: o.kind === 'bld' ? Math.min(o.w, o.h) * CELL * 0.35 : 9 });
  }
  return out;
}
function drawSkiers() {
  const cp = R.cam.position, k = 7 * 2 * Math.tan(R.cam.fov * PI / 360) / (1.8 * VHp);
  const need = skiers.length + 120;
  if (need > R.skCap) makeSkierMeshes(Math.ceil(need * 1.5));
  const B = R.skBody, Gm = R.skGear;
  let n = 0;
  const put = (x, y, z, yaw, lean, pitch, col, extra = 1) => {
    W3(x, y, z, _v2);
    if (!R.frustum.containsPoint(_v2)) return;
    let sc = Math.max(1, _v2.distanceTo(cp) * k); if (sc > 22) sc = 22;
    _q.setFromEuler(_e.set(pitch, yaw, lean, 'YXZ')); _s.set(sc, sc * extra, sc);
    _m.compose(_v2, _q, _s); B.setMatrixAt(n, _m); Gm.setMatrixAt(n, _m); B.setColorAt(n, col); n++;
  };
  for (const s of skiers) {
    if (s.st === ST.IN || s.gone || n >= R.skCap - 1) continue;
    if (!s.c3) s.c3 = LC(s.col);
    const yaw = Math.atan2(s.dirx || 0, s.diry || 1);
    let z, lean = 0, pitch = 0, ex = 1;
    if (s.st === ST.RIDE || s.st === ST.DOWN) {
      const L = s.lift; if (!L || L.T.cabin || !L.T.surface) continue;
      if (L.T.surface) z = hAt(s.x, s.y) + (L.T.belt ? 0.28 : 0);
      else { z = (s.z || hAt(s.x, s.y)) - 3.3; ex = 0.85; pitch = -0.25; }
    } else if (s.st === ST.FALL) { z = hAt(s.x, s.y) + 0.2; lean = PI / 2 * 0.95; }
    else {
      z = hAt(s.x, s.y);
      if (s.st === ST.SKI) { lean = Math.cos(s.ph) * 0.32; pitch = 0.2; }
    }
    put(s.x, s.y, z, yaw, lean, pitch, s.c3, ex);
  }
  // construction workers
  const t = R.simT;
  for (const ws of workerSpots()) {
    for (let i = 0; i < ws.n && n < R.skCap - 1; i++) {
      const sp = ws.sp[i % ws.sp.length], ph = t * 0.35 + i * 2.1 + ws.o.id;
      const x = sp[0] + Math.sin(ph * 0.6) * ws.r * (0.4 + (i % 3) * 0.3), y = sp[1] + Math.cos(ph * 0.47 + i) * ws.r * 0.7;
      const yaw = Math.atan2(Math.cos(ph * 0.6) * 0.6, -Math.sin(ph * 0.47 + i) * 0.47);
      put(x, y, hAt(x, y), yaw, 0, 0, WORKER_C);
    }
  }
  B.count = Gm.count = n;
  B.instanceMatrix.needsUpdate = Gm.instanceMatrix.needsUpdate = true; if (B.instanceColor) B.instanceColor.needsUpdate = true;
  const sh = UI.cam.dist < 700; B.castShadow = Gm.castShadow = sh;
  // selection ring
  const s = UI.sel;
  if (s && s.st !== undefined && !s.gone && s.st !== ST.IN) {
    const z = (s.st === ST.RIDE && s.z && !s.lift.T.surface) ? s.z - 3.2 : hAt(s.x, s.y) + 0.15;
    W3(s.x, s.y, z, R.selRing.position); const sc = Math.max(1.4, R.selRing.position.distanceTo(cp) * k * 1.5);
    R.selRing.scale.set(sc, sc, sc); R.selRing.visible = true;
  } else R.selRing.visible = false;
}

// ---------- object sync ----------
function objKey(o) {
  const v = ':' + (o.gv || 0);
  if (o.kind === 'lift') return (o.built ? 'B' : 'P' + o.vstep + ':' + o.stage) + (o.open ? 'o' : 'c') + v;
  if (o.kind === 'trail') return (o.built ? 'B' : 'P' + o.vstep) + o.diff + (o.open && !o.closedSnow ? 'o' : 'c') + v;
  return (o.built ? 'B' : 'P' + o.vstep) + v;
}
function syncObjects() {
  const seen = new Set();
  for (const arr of [G.lifts, G.trails, G.blds, G.projects]) for (const o of arr) {
    seen.add(o.id);
    let e = R.objs.get(o.id); const key = objKey(o);
    if (!e || e.o !== o || e.key !== key) {
      if (e) disposeObj(e.g);
      e = o.kind === 'lift' ? buildLift(o) : o.kind === 'trail' ? buildTrail(o) : buildBld(o);
      e.o = o; e.key = key; R.objs.set(o.id, e); R.objRoot.add(e.g);
    }
  }
  for (const [id, e] of R.objs) if (!seen.has(id)) { disposeObj(e.g); R.objs.delete(id); }
}

// ---------- lifts ----------
function liftFrame(L) {
  // local x = across the line (return cable at x=-3.2), local z = along the line (uphill)
  const ux = L.ux, uy = L.uy;
  return { ry: Math.atan2(ux, uy), at: (ax, ay, lx, lz) => [ax + lx * uy + lz * ux, ay - lx * ux + lz * uy] };
}
function liftBox(b, F, ax, ay, az, lx, lz, y0, w, h, d, col) { const [x, y] = F.at(ax, ay, lx, lz); b.box(w, h, d, x - OX, az - H0 + y0, y - OZ, col, F.ry); }
function liftTorus(b, F, ax, ay, az, lx, lz, y, r, col) { const [x, y2] = F.at(ax, ay, lx, lz); _m.compose(_v2.set(x - OX, az - H0 + y, y2 - OZ), _q.setFromEuler(_e.set(PI / 2, 0, 0)), _s.set(r, r, r)); b.add(UNIT.torus, _m, col); }
// cylinder in the lift's frame: axis 'y' (upright), 'x' (across the line) or 'z' (along it)
function liftCyl(b, F, ax, ay, az, lx, lz, y, r, len, col, axis = 'y') {
  const [x, y2] = F.at(ax, ay, lx, lz);
  b.put('cyl', r * 2, len, r * 2, x - OX, az - H0 + y, y2 - OZ, col, F.ry, axis === 'z' ? PI / 2 : 0, axis === 'x' ? PI / 2 : 0);
}
const DARK = '#2b3036', GRATE = '#68717a';
// aerial tram tower: a tapered steel lattice between the two track ropes, a crossarm with a rope saddle at each end
function tramTowerGeo(b, L, F, t, sy, yOff) {
  const H = (t.h || L.T.towerH) * sy, g = t.g + yOff, C = -L.T.sep / 2;
  const P = (lx, lz, yy) => { const [x, y] = F.at(t.x, t.y, lx, lz); return [x - OX, g - H0 + yy, y - OZ]; };
  const top = H - 2, legAt = (sx, sz, f) => [C + sx * lerp(4.5, 2.2, f), sz * lerp(3, 1.5, f)];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) { const a = legAt(sx, sz, 0), c = legAt(sx, sz, 1); b.beam(P(a[0], a[1], 0), P(c[0], c[1], top), 0.5, STEEL); }
  const nl = Math.max(2, Math.round(top / 7));
  for (let i = 1; i <= nl; i++) {
    const f0 = (i - 1) / nl, f1 = i / nl;
    for (let k = 0; k < 4; k++) {
      const [sx, sz] = corners[k], [tx, tz] = corners[(k + 1) % 4];
      const a = legAt(sx, sz, f1), c = legAt(tx, tz, f1); b.beam(P(a[0], a[1], top * f1), P(c[0], c[1], top * f1), 0.26, STEEL);
      const d0 = legAt(sx, sz, f0), d1 = legAt(tx, tz, f1); b.beam(P(d0[0], d0[1], top * f0), P(d1[0], d1[1], top * f1), 0.16, STEEL);
    }
  }
  liftBox(b, F, t.x, t.y, g, C, 0, -0.6, 12, 1.2, 8, CONCRETE);
  if (sy < 0.99) return;
  // crossarm, saddles and a walkway
  liftBox(b, F, t.x, t.y, g, C, 0, top, L.T.sep + 3.4, 1.3, 2.4, STEEL);
  liftBox(b, F, t.x, t.y, g, C, -1.7, top + 0.1, L.T.sep + 3, 0.08, 1.1, GRATE);
  liftBox(b, F, t.x, t.y, g, C, -2.25, top + 0.1, L.T.sep + 3, 1.0, 0.06, DARK);
  for (const lx of [0, -L.T.sep]) {
    liftBox(b, F, t.x, t.y, g, lx, 0, top + 1.3, 1.3, 0.55, 7.5, '#3a4048');
    for (const ez of [-3.7, 3.7]) liftBox(b, F, t.x, t.y, g, lx, ez, top + 1.1, 1.3, 0.5, 0.5, '#3a4048');
  }
  liftBox(b, F, t.x, t.y, g, C, 0, top + 1.3, 0.08, 3.2, 0.08, DARK);
  liftBox(b, F, t.x, t.y, g, C - 2.4, -1.6, 0.6, 0.5, top - 0.6, 0.06, DARK);
}
function towerGeo(b, L, F, t, sy = 1, yOff = 0) {
  if (L.T.tram) return tramTowerGeo(b, L, F, t, sy, yOff);
  const T = L.T, H = (t.h || T.towerH) * sy, cab = T.cabin, tb = T.surface, g = t.g + yOff;
  const cx = tb ? -0.8 : -1.6, arm = tb ? 2.6 : cab ? 6.4 : 5, r = cab ? 0.62 : tb ? 0.28 : 0.42;
  // tapered tube on a flanged base
  liftCyl(b, F, t.x, t.y, g, cx, 0, 0.2, r + 0.22, 0.8, STEEL);
  liftCyl(b, F, t.x, t.y, g, cx, 0, H * 0.3, r + 0.05, H * 0.6, STEEL);
  liftCyl(b, F, t.x, t.y, g, cx, 0, H * 0.75, r - 0.06, H * 0.5 - 0.4, STEEL);
  if (sy < 0.99) return;
  if (tb) { liftBox(b, F, t.x, t.y, g, cx, 0, H - 0.5, arm, 0.3, 0.3, STEEL); liftCyl(b, F, t.x, t.y, g, 0, 0, H - 0.75, 0.22, 0.12, DARK, 'x'); liftCyl(b, F, t.x, t.y, g, -1.6, 0, H - 0.75, 0.22, 0.12, DARK, 'x'); return; }
  // maintenance ladder up the downhill side
  liftBox(b, F, t.x, t.y, g, cx, -r - 0.12, 1.2, 0.42, H - 2, 0.06, DARK);
  // crossarm with a grated work platform and a lightning rod
  liftBox(b, F, t.x, t.y, g, cx, 0, H - 0.5, arm, 0.42, 0.42, STEEL);
  liftBox(b, F, t.x, t.y, g, cx, -0.7, H - 0.62, arm - 0.4, 0.08, 0.9, GRATE);
  liftBox(b, F, t.x, t.y, g, cx, -1.12, H - 0.54, arm - 0.4, 0.06, 0.06, DARK);
  liftBox(b, F, t.x, t.y, g, cx, -1.12, H + 0.45, arm - 0.4, 0.05, 0.05, DARK);
  liftBox(b, F, t.x, t.y, g, cx, 0, H - 0.1, 0.06, 1.6, 0.06, DARK);
  // sheave trains: the haul rope rides over a row of rubber-lined wheels on each side
  const nw = cab || H > 13 ? 6 : 4, len = nw * 0.62;
  for (const sx of [0, -3.2]) {
    liftBox(b, F, t.x, t.y, g, sx, 0, H - 0.75, 0.24, 0.62, 0.3, STEEL);
    liftBox(b, F, t.x, t.y, g, sx + (sx === 0 ? 0.2 : -0.2), 0, H - 0.78, 0.06, 0.34, len, DARK);
    for (let k = 0; k < nw; k++) liftCyl(b, F, t.x, t.y, g, sx, (k - (nw - 1) / 2) * 0.62, H - 0.42, 0.27, 0.14, k % 2 ? '#1c1f23' : '#3a4048', 'x');
  }
}
function footingGeo(b, L, F, t) { if (L.T.tram) { liftBox(b, F, t.x, t.y, t.g, -L.T.sep / 2, 0, -0.6, 12, 1.2, 8, CONCRETE); return; } liftBox(b, F, t.x, t.y, t.g, L.T.surface ? -0.8 : -1.6, 0, -0.5, 2.4, 0.9, 2.4, CONCRETE); }
// aerial tram station: a tall hall open on the line side, the cabins dock at a platform 7 m up
function tramStationGeo(b, wb, L, F, top, sy, x, y, z, col) {
  const C = -L.T.sep / 2, ez = top ? 1 : -1, cz = ez * 8, hh = 21 * sy, Wd = L.T.sep + 11, back = ez * 20, WALL = '#e4e9ee';
  liftBox(b, F, x, y, z, C, cz, -4, Wd + 2, 4.3, 26, CONCRETE);
  liftBox(b, F, x, y, z, C, cz - ez * 3, 0, Wd, Math.min(hh, 7.2), 20, '#b9c2cb');              // base block, the platform on top
  if (sy < 0.3) return;
  for (const s of [-1, 1]) liftBox(b, F, x, y, z, C + s * (Wd / 2 - 0.4), cz, 0, 0.8, hh, 24, WALL);  // side walls
  liftBox(b, F, x, y, z, C, back, 0, Wd, hh, 0.8, WALL);                                          // end wall
  if (sy < 0.99) return;
  liftBox(b, F, x, y, z, C, cz, hh, Wd + 1.2, 0.9, 25, '#c7cfd6');                                // flat roof
  liftBox(b, F, x, y, z, C, -ez * 4, hh - 3.2, Wd, 3.2, 0.8, col);                                // lintel over the opening
  for (const s of [-1, 1]) liftBox(b, F, x, y, z, C + s * (Wd / 2 - 0.2), cz, hh - 3.2, 0.9, 1.2, 24.4, col);
  for (const s of [-1, 1]) { const [wx, wy] = F.at(x, y, C + s * (Wd / 2 + 0.03), cz); wb.box(0.12, 4.4, 18, wx - OX, z - H0 + 9.5, wy - OZ, '#3d4f63', F.ry); }
  // bullwheel and counterweight shaft behind the hall
  liftCyl(b, F, x, y, z, C, back - ez * 1.5, hh + 0.9, 4, 1.4, '#3a4048');
  liftBox(b, F, x, y, z, C, back + ez * 3, 0, 6, hh + 5, 5, WALL);
  liftBox(b, F, x, y, z, C, back + ez * 3, hh + 5, 6.6, 0.6, 5.6, col);
  // stairs up to the platform beside the hall
  for (let i = 0; i < 8; i++) liftBox(b, F, x, y, z, C + Wd / 2 + 1.6, cz + ez * (6 - i * 1.2), 0, 2.4, 0.9 * (i + 1), 1.2, CONCRETE);
}
function terminalGeo(b, wb, L, F, top, sy) {
  const T = L.T, x = top ? L.x1 : L.x0, y = top ? L.y1 : L.y0, z = top ? L.z1 : L.z0, col = LCOL[L.type];
  const st = 5.5 * sy;
  if (T.surface) {
    const h = (T.towerH + 1.5) * sy;
    liftBox(b, F, x, y, z, -0.8, 0, -0.3, 0.6, h + 0.3, 0.6, STEEL);
    if (sy > 0.99) liftTorus(b, F, x, y, z, -0.8, 0, h, 0.8, '#2b3036');
    if (!top) { liftBox(b, F, x, y, z, 4.5, -1, -0.2, 3, 2.6 * sy, 3, '#8a5a3c'); if (sy > 0.99) { const [hx, hy] = F.at(x, y, 4.5, -1); b.roof(3.6, 1.4, 3.6, hx - OX, z - H0 + 2.4, hy - OZ, SNOWROOF, F.ry); } }
    return;
  }
  if (T.tram) return tramStationGeo(b, wb, L, F, top, sy, x, y, z, col);
  liftBox(b, F, x, y, z, -1.6, 0, -4, T.cabin ? 18 : T.express ? 11 : 10, 4.3, T.cabin ? 26 : T.express ? 23 : 12, CONCRETE);
  if (T.cabin) {
    liftBox(b, F, x, y, z, -1.6, top ? 3 : -3, 0, 14, 9.5 * sy, 22, '#e7ecf1');
    liftBox(b, F, x, y, z, -1.6, top ? 3 : -3, 0, 14.2, 2.6 * sy, 22.2, col);
    if (sy > 0.99) {
      const [hx, hy] = F.at(x, y, -1.6, top ? 3 : -3);
      b.roof(15.5, 2.4, 23.5, hx - OX, z - H0 + 9.5, hy - OZ, SNOWROOF, F.ry + PI / 2);
      for (const s of [-1, 1]) { const [wx, wy] = F.at(x, y, -1.6 + s * 7.15, top ? 3 : -3); wb.box(0.12, 2.2, 18, wx - OX, z - H0 + 4.6, wy - OZ, '#3d4f63', F.ry); }
    }
    return;
  }
  const ez = top ? 1 : -1; // the bullwheel end of the station
  if (T.express) {
    // raised drive-and-return housing on four legs, the bullwheel under its rounded nose
    for (const lx of [-4.2, 1]) for (const lz of [-4.5, 4.5]) liftCyl(b, F, x, y, z, lx, lz, (st - 1.6) / 2, 0.32, st - 1.6, STEEL);
    if (sy > 0.6) {
      liftBox(b, F, x, y, z, -1.6, 0, st - 2.2, 7.6, 2.4, 13, col);
      liftCyl(b, F, x, y, z, -1.6, ez * 6.5, st - 1, 3.8, 2.4, col);
      liftBox(b, F, x, y, z, -1.6, 0, st + 0.2, 7.2, 1.1, 12.6, '#eef2f5');
      liftCyl(b, F, x, y, z, -1.6, ez * 6.5, st + 0.75, 3.6, 1.1, '#eef2f5');
      liftCyl(b, F, x, y, z, -1.6, -ez * 6.5, st - 1, 3.8, 2.4, col);
      liftCyl(b, F, x, y, z, -1.6, -ez * 6.5, st + 0.75, 3.6, 1.1, '#eef2f5');
      liftBox(b, F, x, y, z, -1.6, 0, st - 2.35, 7.7, 0.2, 13.2, DARK);
      if (sy > 0.99) { liftTorus(b, F, x, y, z, -1.6, ez * 6.5, st - 2.6, 1.6, DARK); liftTorus(b, F, x, y, z, -1.6, -ez * 6.5, st - 2.6, 1.6, DARK); }
    }
  } else {
    // fixed-grip: bullwheel on a braced post
    liftCyl(b, F, x, y, z, -1.6, ez * 1.2, st / 2, 0.45, st, STEEL);
    liftBox(b, F, x, y, z, -1.6, ez * 1.2, st - 0.3, 0.5, 0.5, 2.8, STEEL);
    b.beam(...[[-1.6, 0.2, -ez * 0.6], [-1.6, st - 0.6, ez * 1.2]].map(([lx, ly, lz]) => { const [wx, wy] = F.at(x, y, lx, lz); return [wx - OX, z - H0 + ly, wy - OZ]; }), 0.22, STEEL);
    if (sy > 0.99) liftTorus(b, F, x, y, z, -1.6, ez * 2.4, st - 0.5, 1.6, DARK);
  }
  if (sy < 0.99) return;
  if (!top) {
    // operator booth at the load point, on the return side
    liftBox(b, F, x, y, z, -8, 6.5, -0.2, 3.2, 2.9, 3.2, '#8a5a3c');
    { const [hx, hy] = F.at(x, y, -8, 6.5); b.roof(3.8, 1.3, 3.8, hx - OX, z - H0 + 2.7, hy - OZ, SNOWROOF, F.ry); }
    for (const [lx, lz, w, d] of [[-6.38, 6.5, 0.1, 1.9], [-8, 8.12, 1.9, 0.1], [-8, 4.88, 1.9, 0.1]]) { const [wx, wy] = F.at(x, y, lx, lz); wb.box(w, 1.1, d, wx - OX, z - H0 + 1.2, wy - OZ, '#3d4f63', F.ry); }
    // the corral: rope lanes lining skiers up beside the station, then the load ramp
    for (let i = 0; i < 5; i++) {
      const lx = 3 + i * 1.7;
      liftBox(b, F, x, y, z, lx, -2, 0.75, 0.05, 0.12, 12, i % 2 ? '#2f7fd1' : '#f2b632');
      for (const lz of [-8, -2, 4]) liftBox(b, F, x, y, z, lx, lz, -0.3, 0.08, 1.15, 0.08, DARK);
    }
    liftBox(b, F, x, y, z, 0.4, 6.5, -0.25, 4.5, 0.3, 4.5, '#f6f9fc');
  } else {
    // unload ramp falling away beside the top station
    const [rx, ry] = F.at(x, y, -1.6, 9.5); const hz = hAt(rx, ry);
    b.put('wedge', 6.5, Math.max(0.6, z + 1.4 - hz), 7, rx - OX, hz - H0 - 0.1, ry - OZ, '#f6f9fc', F.ry + PI);
    liftBox(b, F, x, y, z, 6, 3, -0.2, 2.6, 2.5, 2.6, '#8a5a3c');
    { const [hx, hy] = F.at(x, y, 6, 3); b.roof(3.2, 1.2, 3.2, hx - OX, z - H0 + 2.3, hy - OZ, SNOWROOF, F.ry); }
  }
}
function chairGeo(L) {
  const T = L.T, b = new GB(), col = LCOL[L.type];
  if (T.tram) {
    // 60-person tram cabin under a carriage that runs on two track ropes
    const GL = '#9fc0da', DK = '#2b3036', y0 = -7.5, y1 = -4.6;
    b.box(1.3, 0.9, 6, 0, -0.55, 0, DK); for (const z of [-2.4, -0.8, 0.8, 2.4]) b.put('cyl', 0.7, 0.25, 0.7, 0, 0.05, z, '#4a525a', 0, 0, PI / 2);
    b.box(1.6, 0.3, 6.2, 0, -0.9, 0, col);
    b.beam([0, -1.0, -2.2], [0, y1 + 0.2, -1.0], 0.32, DK); b.beam([0, -1.0, 2.2], [0, y1 + 0.2, 1.0], 0.32, DK);
    b.beam([0, -1.0, -1.0], [0, y1 + 0.2, -1.0], 0.22, DK); b.beam([0, -1.0, 1.0], [0, y1 + 0.2, 1.0], 0.22, DK);
    b.box(2.6, 0.35, 3.2, 0, y1 + 0.05, 0, DK);
    b.put('sph', 4.1, 0.9, 7.4, 0, y1, 0, col);
    b.put('cyl', 4.16, 0.16, 7.46, 0, y1 - 0.1, 0, '#e8edf2');
    b.put('cyl', 4.12, 1.35, 7.42, 0, y1 - 0.85, 0, GL);
    for (const sx of [-1, 1]) for (const sz of [-1, -0.33, 0.33, 1]) b.box(0.1, 1.35, 0.1, sx * 1.95, y1 - 1.52, sz * 3.3, DK);
    b.put('cyl', 4.2, 1.4, 7.5, 0, y1 - 2.2, 0, col);
    b.put('cyl', 4.24, 0.2, 7.54, 0, y1 - 1.6, 0, '#f4f6f8');
    b.put('sph', 4.15, 0.7, 7.45, 0, y0 + 0.05, 0, col);
    for (const sz of [-1, 1]) b.box(1.2, 0.5, 0.04, 0, y1 - 2.4, sz * 3.76, '#f4f6f8');
  } else if (T.cabin) {
    // eight-seat cabin: grip, swept hanger arm, rounded shell with a wraparound window band
    const GL = '#9fc0da', DK = '#2b3036';
    b.box(0.34, 0.32, 0.6, 0, -0.32, 0, DK); b.box(0.12, 0.12, 0.7, 0, -0.5, -0.1, DK);
    b.put('cyl', 0.13, 1.05, 0.13, 0, -0.85, -0.42, DK, 0, -0.38);
    b.box(0.13, 0.13, 0.46, 0, -1.3, -0.62, DK); b.box(1.5, 0.1, 0.1, 0, -1.34, -0.62, DK);
    b.put('sph', 2.05, 0.7, 2.25, 0, -1.5, 0, col);
    b.put('cyl', 2.12, 0.14, 2.32, 0, -1.56, 0, '#e8edf2');
    b.put('cyl', 2.08, 1.0, 2.3, 0, -2.15, 0, GL);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.08, 1.0, 0.08, sx * 0.74, -2.65, sz * 0.8, DK, PI / 4);
    b.box(0.03, 1.0, 1.1, 1.05, -2.65, 0, DK);
    b.put('cyl', 2.16, 1.05, 2.36, 0, -3.12, 0, col);
    b.put('cyl', 2.2, 0.16, 2.4, 0, -2.75, 0, '#f4f6f8');
    b.put('sph', 2.1, 0.55, 2.3, 0, -3.6, 0, col);
    b.box(0.5, 0.3, 0.02, 0, -3.0, 1.19, '#f4f6f8');
  }
  else if (T.surface) { b.box(0.06, 1, 0.06, 0, -1, 0, '#4a525a'); b.box(1.25, 0.02, 0.08, 0, -1, 0, '#4a525a'); }
  else {
    const w = T.seats * 0.55 + 0.4;
    b.box(0.32, 0.3, 0.55, 0, -0.3, 0, '#2b3036'); // grip
    b.box(0.09, 2.3, 0.09, 0, -2.55, -0.32, '#2b3036'); b.box(0.09, 0.09, 0.4, 0, -0.32, -0.14, '#2b3036');
    b.box(w, 0.12, 0.62, 0, -2.66, 0.05, '#30363d'); b.box(w, 0.08, 0.62, 0, -2.74, 0.05, col);
    b.box(w, 0.72, 0.1, 0, -2.6, -0.3, col); b.box(w - 0.1, 0.6, 0.04, 0, -2.52, -0.24, '#30363d');
    for (const sx of [-1, 1]) { b.box(0.06, 0.06, 0.62, sx * w / 2, -2.25, 0.05, '#2b3036'); b.box(0.06, 0.4, 0.06, sx * w / 2, -2.62, 0.33, '#2b3036'); }
    b.box(w, 0.06, 0.06, 0, -2.0, 0.42, '#2b3036');
    b.box(0.06, 0.06, 1.0, 0, -2.0, 0.0, '#2b3036');
    b.box(0.05, 1.0, 0.05, 0, -3.0, 0.62, '#2b3036'); b.box(w * 0.8, 0.05, 0.28, 0, -3.02, 0.62, '#2b3036');
    if (T.warm) b.box(w + 0.1, 0.9, 0.08, 0, -2.0, 0.5, '#f2b632');
  }
  const g = b.geo(); return g;
}
function cableLoop(L, frac = 1) {
  const T = L.T, up = [], ret = [], n = Math.max(2, Math.ceil(L.clen / 8));
  if (T.surface) {
    const vis = liftVis(L);
    for (const p of vis) up.push([p.x, p.y, p.z]);
    for (let i = vis.length - 1; i >= 0; i--) { const p = vis[i]; ret.push([p.x + L.px * 1.6, p.y + L.py * 1.6, p.z]); }
  } else {
    for (let i = 0; i <= n; i++) { const p = cableAt(L, L.clen * i / n); up.push([p.x, p.y, p.z]); }
    for (let i = n; i >= 0; i--) { const p = cableAt(L, L.clen * i / n, true); ret.push([p.x, p.y, p.z]); }
  }
  let pts = up.concat(ret);
  if (frac < 1) pts = pts.slice(0, Math.max(2, Math.ceil(pts.length * frac)));
  return pts;
}
function liftVis(L) { // T-bar visual cable over towers
  if (L._vis) return L._vis;
  const T = L.T, pts = [{ x: L.x0, y: L.y0, z: L.z0 + T.towerH + 1.5, s: 0 }];
  for (const t of L.towers) pts.push({ x: t.x, y: t.y, z: t.g + T.towerH - 0.5, s: t.t * L.clen });
  pts.push({ x: L.x1, y: L.y1, z: L.z1 + T.towerH + 1.5, s: L.clen });
  return (L._vis = pts);
}
function visZ(L, s) { const v = liftVis(L); let i = 0; while (i < v.length - 2 && v[i + 1].s < s) i++; const a = v[i], b = v[i + 1]; return lerp(a.z, b.z, clamp((s - a.s) / Math.max(1, b.s - a.s), 0, 1)); }
function buildLift(L) {
  const e = { g: new THREE.Group() }, T = L.T, F = liftFrame(L);
  const built = L.built, st = built ? { i: 99, f: 1 } : stageOf(L), si = st.i, f = st.f;
  const b = new GB(), wb = new GB();
  L._vis = null;
  e.center = W3((L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2, (L.z0 + L.z1) / 2); e.rad = L.len / 2 + 60;
  if (T.belt) {
    const n = Math.max(2, Math.ceil(L.len2d / 5)), upto = built ? n : si === 0 ? 0 : si === 1 ? Math.ceil(n * f) : n;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, xa = lerp(L.x0, L.x1, t0), ya = lerp(L.y0, L.y1, t0), xb = lerp(L.x0, L.x1, t1), yb = lerp(L.y0, L.y1, t1);
      const za = hAt(xa, ya), zb = hAt(xb, yb), len = hyp(xb - xa, yb - ya, zb - za), pitch = -Math.atan2(zb - za, hyp(xb - xa, yb - ya));
      const mx = (xa + xb) / 2 - OX, my = (za + zb) / 2 - H0, mz = (ya + yb) / 2 - OZ;
      if (i < upto) { b.put('box', 1.3, 0.22, len + 0.05, mx, my + 0.12, mz, '#2f363d', F.ry, pitch); b.put('box', 0.12, 0.5, len + 0.05, mx + Math.cos(F.ry) * 0.75, my + 0.3, mz - Math.sin(F.ry) * 0.75, '#c8d0d8', F.ry, pitch); }
      else b.put('box', 1.6, 0.06, len, mx, my + 0.03, mz, '#9b8b74', F.ry, pitch);
    }
    if (built || si >= 1) { liftBox(b, F, L.x0, L.y0, L.z0, 3, -2, -0.2, 2.6, 2.5, 2.6, '#8a5a3c'); const [hx, hy] = F.at(L.x0, L.y0, 3, -2); b.roof(3.2, 1.2, 3.2, hx - OX, L.z0 - H0 + 2.3, hy - OZ, SNOWROOF, F.ry); }
    e.g.add(b.mesh());
    return e;
  }
  const n = L.towers.length;
  if (!built && si <= 3) e.g.add(ribbon(cableLoop(L).slice(0, Math.ceil(L.clen / 8) + 1).map(p => [p[0], p[1], hAt(p[0], p[1]) + 1.2]), ORANGE, { px: 1.6, dash: 14, opacity: 0.9 }));
  if (!built && si === 0) for (const t of [{ x: L.x0, y: L.y0, g: L.z0 }, ...L.towers, { x: L.x1, y: L.y1, g: L.z1 }]) { b.box(0.15, 1.6, 0.15, t.x - OX, t.g - H0, t.y - OZ, ORANGE); }
  if (built || si >= 1) {
    const nf = built || si > 1 ? n : Math.ceil(f * n);
    for (let i = 0; i < nf; i++) footingGeo(b, L, F, L.towers[i]);
    if (!T.tram) for (const top of [0, 1]) { const x = top ? L.x1 : L.x0, y = top ? L.y1 : L.y0, z = top ? L.z1 : L.z0; liftBox(b, F, x, y, z, -1.6, 0, -4, T.cabin ? 18 : T.express ? 11 : 10, 4.3, T.cabin ? 26 : T.express ? 23 : 12, CONCRETE); }
  }
  if (built || si >= 2) {
    const nt = built || si > 2 ? n : Math.floor(f * n);
    for (let i = 0; i < nt; i++) towerGeo(b, L, F, L.towers[i]);
    if (!built && si === 2 && nt < n) {
      e.fly = { i: nt, t: L.towers[nt] };
      const tb = new GB(); towerGeo(tb, L, F, { x: L.towers[nt].x, y: L.towers[nt].y, g: H0, h: L.towers[nt].h });
      const tm = tb.mesh(); tm.geometry.translate(-(L.towers[nt].x - OX), 0, -(L.towers[nt].y - OZ)); e.flyMesh = tm; e.g.add(tm);
    }
  }
  if (built || si >= 3) for (const top of [0, 1]) terminalGeo(b, wb, L, F, top, built || si > 3 ? 1 : Math.max(0.08, f));
  if (built || si >= 4) {
    const r = ribbon(cableLoop(L, built || si > 4 ? 1 : f), '#262a30', { px: 1.1, lift: 0.0008 });
    if (r) e.g.add(r);
  }
  if (!b.empty) e.g.add(b.mesh());
  if (!wb.empty) e.g.add(wb.mesh(R.winMat, false));
  if (built || si >= 5) {
    const cap = Math.floor(L.clen * 2 / L.spacing) + 2;
    e.chairs = new THREE.InstancedMesh(chairGeo(L), R.matV, cap); e.chairs.frustumCulled = false; e.chairs.castShadow = true;
    e.nChairs = built ? cap : Math.floor(cap * f); e.ph = 0;
    e.g.add(e.chairs);
  }
  return e;
}
function animLift(e, rdt) {
  const L = e.o, T = L.T;
  e.vis = R.frustum.intersectsSphere(_sph.set(e.center, e.rad));
  if (e.flyMesh) {
    const act = L.crews > 0 && (L.rush || isWorkTime());
    const st = stageOf(L), n = L.towers.length, lf = st.f * n - e.fly.i;
    const drop = (1 - smoothstep(0.05, 0.8, lf)) * 55;
    e.flyMesh.visible = act; e.flyMesh.position.set(0, e.fly.t.g - H0 + drop, 0);
    if (act && e.vis) R.heliJob = { x: e.fly.t.x, y: e.fly.t.y, z: e.fly.t.g + (e.fly.t.h || T.towerH) + drop + 16, yaw: Math.atan2(L.ux, L.uy) + 0.4 };
  }
  if (!e.chairs || !e.vis) return;
  if (T.tram) { // two cabins, one on each track rope, passing mid-way
    const rp = rideChairPhase(L), cars = rp !== null ? [rp, L.clen - rp] : L.built ? tramCars(L) : [0, L.clen];
    const ry = Math.atan2(L.ux, L.uy), wnd = (WX.cur.wind || 0) * liftExposure(L); let k2 = 0;
    for (let k = 0; k < 2 && k2 < e.nChairs; k++) {
      if (rp !== null && k === 0) continue;
      const sd = cars[k], p = cableAt(L, sd, k === 1), ex = clamp(Math.min(sd, L.clen - sd) / 60, 0, 1);
      const roll = ex * (wnd * 0.004 * (0.6 + 0.4 * Math.sin(frameT * 0.5 + k * 2.3)) + Math.sin(frameT * 0.7 + k) * 0.006);
      const pitch = ex * (L.windHold ? Math.sin(frameT * 0.9 + k) * 0.03 : Math.sin(frameT * 0.6 + k * 1.9) * 0.012);
      _m.compose(W3(p.x, p.y, p.z, _v2), _q.setFromEuler(_e.set(pitch, ry, roll, 'YXZ')), _s.set(1, 1, 1));
      e.chairs.setMatrixAt(k2++, _m);
    }
    e.chairs.count = k2; e.chairs.instanceMatrix.needsUpdate = true;
    return;
  }
  const sp = L.spacing, n = Math.floor(L.clen * 2 / sp);
  let ph; const rp = rideChairPhase(L);
  if (rp !== null) ph = rp % sp;
  else if (L.built) ph = L.phase % sp;
  else { if (L.crews && isWorkTime() && !G.paused && stageOf(L).f > 0.5) e.ph += rdt * T.speed * SIM_RATE * G.speed * 0.25; ph = e.ph % sp; }
  const ry = Math.atan2(L.ux, L.uy);
  let k2 = 0;
  for (let k = 0; k <= n && k2 < e.nChairs; k++) {
    const s = ph + k * sp; if (s > L.clen * 2) break;
    const ret = s > L.clen, sd = ret ? L.clen * 2 - s : s;
    if (rp !== null && !ret && Math.abs(sd - rp) < 0.5) continue;
    const p = cableAt(L, sd, ret);
    if (T.surface) {
      const cz = visZ(L, sd), x = p.x + (ret ? L.px * 1.6 : 0), y = p.y + (ret ? L.py * 1.6 : 0);
      const len = Math.max(0.5, cz - (ret ? hAt(x, y) + 2.2 : p.z + 0.5));
      _m.compose(W3(x, y, cz, _v2), _q.setFromAxisAngle(_v3.set(0, 1, 0), ry), _s.set(1, len, 1));
    } else {
      // chairs swing on their hangers: sideways in the wind, a nod as they leave the station
      const ex = clamp(Math.min(sd, L.clen - sd) / 40, 0, 1), wnd = (WX.cur.wind || 0) * liftExposure(L);
      const roll = ex * (wnd * 0.009 * (0.55 + 0.45 * Math.sin(frameT * 0.8 + k * 1.37 + L.id)) + Math.sin(frameT * 1.3 + k * 2.1) * 0.012) * (T.cabin ? 0.6 : 1) * (ret ? -1 : 1);
      const pitch = L.windHold ? Math.sin(frameT * 1.6 + k) * 0.05 * ex : (1 - ex) * 0.06 * Math.sin(frameT * 2 + k);
      _m.compose(W3(p.x, p.y, p.z, _v2), _q.setFromEuler(_e.set(pitch, ret ? ry + PI : ry, roll, 'YXZ')), _s.set(1, 1, 1));
    }
    e.chairs.setMatrixAt(k2++, _m);
  }
  e.chairs.count = k2; e.chairs.instanceMatrix.needsUpdate = true;
}
const _sph = new THREE.Sphere();

// ---------- buildings ----------
const B3 = {
  lodge: { wall: '#7a4b2f', trim: '#4a2c1a', bw: 0.78, bd: 0.6, wallH: 9, roofH: 7, deck: true, chim: true, crane: true },
  hut: { wall: '#6b4530', trim: '#45291a', bw: 0.68, bd: 0.6, wallH: 6, roofH: 6.5, deck: true, chim: true, crane: true },
  rental: { wall: '#b8323a', trim: '#7f1f26', bw: 0.72, bd: 0.58, wallH: 5.5, roofH: 4, sign: true },
  school: { wall: '#2b7a6c', trim: '#1c5249', bw: 0.78, bd: 0.58, wallH: 5.5, roofH: 4.5, crane: true },
  patrol: { wall: '#d7263d', trim: '#8f1323', bw: 0.6, bd: 0.55, wallH: 5, roofH: 4.5, cross: true },
  garage: { wall: '#5b6670', trim: '#3d454c', bw: 0.86, bd: 0.7, wallH: 7.5, roofH: 2.6, doors: 3, crane: true },
  hotel: { wall: '#8a5a3c', trim: '#5f3b25', bw: 0.84, bd: 0.6, wallH: 23, roofH: 8, floors: 6, chim: true, crane: true, balcony: true },
};
const B3H = t => t === 'parking' ? 1 : t === 'snowgun' ? 8 : (B3[t].wallH + B3[t].roofH);
function buildBld(o) {
  const e = { g: new THREE.Group() };
  const st = o.built ? { i: 99, f: 1 } : stageOf(o), si = st.i, f = st.f;
  if (o.type === 'parking') return buildParking(o, e, si, f);
  if (o.type === 'snowgun') return buildGun(o, e, si, f);
  const S = B3[o.type], W = o.w * CELL, D = o.h * CELL, bw = W * S.bw, bd = D * S.bd;
  const X = o.x - OX, Y = o.z - H0, Z = o.y - OZ - D * 0.06;
  const b = new GB(), wb = new GB();
  const done = o.built || si >= 4;
  b.box(W - 1, 0.14, D - 1, X, Y - 0.08, Z + D * 0.03, done ? '#dfe6ee' : '#8f7d66');
  if (!o.built && si === 0) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(0.15, 1.5, 0.15, X + sx * bw / 2, Y, Z + sz * bd / 2, ORANGE);
    for (let i = 0; i < 2 + Math.floor(f * 4); i++) b.box(5, 0.35, 1.4, X - bw / 2 + 3, Y + i * 0.36, Z + bd / 2 + 4, i % 2 ? '#b98c55' : TIMBER);
    b.box(2, 1.2, 2, X + bw / 2 - 2, Y, Z + bd / 2 + 4, '#7b8794');
  }
  if (o.built || si >= 1) b.box(bw + 1, si === 1 ? 0.25 + 0.6 * f : 0.85, bd + 1, X, Y, Z, CONCRETE);
  const y0 = Y + 0.85, H = S.wallH, RH = S.roofH;
  if (!o.built && si === 2) {
    const h = Math.max(0.6, H * f), steel = o.type === 'hotel', col = steel ? '#7b8794' : TIMBER;
    const nx = Math.max(2, Math.round(bw / 3.5)), nz = Math.max(2, Math.round(bd / 3.5));
    for (let i = 0; i <= nx; i++) for (const sz of [-1, 1]) b.box(0.3, h, 0.3, X - bw / 2 + bw * i / nx, y0, Z + sz * bd / 2, col);
    for (let i = 1; i < nz; i++) for (const sx of [-1, 1]) b.box(0.3, h, 0.3, X + sx * bw / 2, y0, Z - bd / 2 + bd * i / nz, col);
    const floors = S.floors || 1;
    for (let k = 1; k <= floors; k++) { const fy = H * k / floors; if (fy > h) break; b.box(bw, 0.25, bd, X, y0 + fy - 0.25, Z, steel ? '#9aa3ab' : '#b08a55'); }
  }
  if (o.built || si >= 3) {
    b.box(bw, H, bd, X, y0, Z, S.wall);
    b.box(bw + 0.4, 0.8, bd + 0.4, X, Y + 0.4, Z, '#6f6a64');
    const rh = o.built || si >= 4 ? RH : Math.max(0.3, RH * f);
    b.box(bw + 2.4, 0.35, bd + 2.4, X, y0 + H - 0.3, Z, S.trim);
    b.roof(bw + 2.4, rh, bd + 2.4, X, y0 + H, Z, done ? SNOWROOF : '#8b6b4c');
    if (!o.built && (si === 3 || (si === 4 && f < 0.6))) {
      const zf = Z + bd / 2 + 1.4;
      for (let k = 0; k <= Math.round(bw / 4); k++) b.box(0.12, H + 1, 0.12, X - bw / 2 + k * bw / Math.round(bw / 4), y0, zf, '#9aa3ab');
      for (let y = 2; y < H + 1; y += 2.2) b.box(bw, 0.1, 1.2, X, y0 + y, zf - 0.5, '#b08a55');
    }
    if (done) {
      const floors = S.floors || 1, fh = H / floors;
      for (let fl = 0; fl < floors; fl++) {
        const nwin = Math.max(2, Math.round(bw / (S.floors ? 3.4 : 5)));
        for (let k = 0; k < nwin; k++) {
          const wx = X - bw / 2 + bw * (k + 0.5) / nwin;
          if (fl === 0 && Math.abs(wx - X) < 2.2) continue;
          const wy = y0 + fh * fl + fh * 0.32, ww = S.floors ? 1.5 : 1.8, wh = S.floors ? 1.6 : Math.min(2.2, fh * 0.42);
          wb.box(ww, wh, 0.14, wx, wy, Z + bd / 2 + 0.05, '#3d4f63'); wb.box(ww, wh, 0.14, wx, wy, Z - bd / 2 - 0.05, '#3d4f63');
          if (S.balcony) b.box(ww + 1, 0.15, 1.1, wx, wy - 0.25, Z + bd / 2 + 0.55, '#6b4a32');
        }
        const ns = Math.max(1, Math.round(bd / 6));
        for (let k = 0; k < ns; k++) for (const sx of [-1, 1]) wb.box(0.14, Math.min(2, fh * 0.42), 1.6, X + sx * (bw / 2 + 0.05), y0 + fh * fl + fh * 0.32, Z - bd / 2 + bd * (k + 0.5) / ns, '#3d4f63');
      }
      wb.box(2.4, 1.6, 0.14, X, y0 + H + 0.6, Z + bd / 2 + 0.05, '#3d4f63');
      b.box(2.4, 2.8, 0.2, X, y0, Z + bd / 2 + 0.05, '#3b2a20');
      if (S.doors) for (let k = 0; k < S.doors; k++) { const dx = X - bw / 2 + bw * (k + 0.5) / S.doors; b.box(bw / S.doors * 0.72, H * 0.72, 0.2, dx, y0, Z + bd / 2 + 0.06, '#39424b'); for (let r = 1; r < 5; r++) b.box(bw / S.doors * 0.72, 0.08, 0.24, dx, y0 + H * 0.72 * r / 5, Z + bd / 2 + 0.07, '#57626c'); }
      if (S.cross) { b.box(0.7, 2.6, 0.12, X, y0 + H * 0.35, Z + bd / 2 + 0.08, '#ffffff'); b.box(2.6, 0.7, 0.12, X, y0 + H * 0.35 + 0.95, Z + bd / 2 + 0.08, '#ffffff'); }
      if (S.sign) { b.box(6, 1.2, 0.2, X, y0 + H - 1.6, Z + bd / 2 + 0.12, '#ffffff'); b.box(5.2, 0.5, 0.22, X, y0 + H - 1.25, Z + bd / 2 + 0.12, '#d7263d'); }
      if (S.chim) { b.box(1.5, RH + 2.4, 1.5, X + bw * 0.28, y0 + H, Z - bd * 0.12, '#77706a'); e.chim = [o.x + bw * 0.28, o.y - D * 0.06 - bd * 0.12, o.z + 0.85 + H + RH + 2.6]; }
      if (S.deck) {
        const dz = Z + bd / 2 + 3.2;
        b.box(bw * 0.85, 0.7, 5.6, X, Y, dz, '#8a6a4a');
        for (let k = 0; k < 4; k++) { const tx = X - bw * 0.3 + k * bw * 0.2; b.box(1.6, 0.8, 0.9, tx, Y + 0.7, dz, '#5a4030'); b.cyl(0.05, 2.4, tx, Y + 1.9, dz, '#ddd'); b.put('cyl', 2.6, 0.5, 2.6, tx, Y + 3.1, dz, k % 2 ? '#d7263d' : '#f4f1ea'); }
      }
      if (o.type === 'garage') { b.box(2.6, 1.4, 4.2, X + bw * 0.3, Y + 0.6, Z + bd / 2 + 6, '#d7263d'); b.box(2.2, 1.2, 1.8, X + bw * 0.3, Y + 2, Z + bd / 2 + 5.2, '#9ad1ff'); }
    }
  }
  e.g.add(b.mesh());
  if (!wb.empty) e.g.add(wb.mesh(R.winMat, false));
  if (S.crane && !o.built && si >= 1 && (si <= 3 || (si === 4 && f < 0.5))) {
    const ch = H + RH + 14, cg = new GB(), cx = X + bw / 2 + 6, cz = Z - bd / 2 - 4;
    cg.box(3.4, 1, 3.4, cx, Y, cz, '#7b8794'); cg.box(1.5, ch, 1.5, cx, Y + 1, cz, '#f2b632');
    for (let y = 3; y < ch; y += 3) cg.box(1.7, 0.2, 1.7, cx, Y + y, cz, '#c9921f');
    const mast = cg.mesh(); e.g.add(mast);
    const jb = new GB(); jb.box(34, 1.2, 1.2, 12, 0, 0, '#f2b632'); jb.box(10, 1, 1, -6, 0, 0, '#f2b632'); jb.box(2.6, 2.2, 2.6, -9.5, -1.5, 0, '#7b8794'); jb.box(2, 2, 2, 0, -2, 1.6, '#e8e8e8'); jb.box(0.08, 16, 0.08, 20, -16, 0, '#333'); jb.box(0.8, 0.8, 0.8, 20, -16.8, 0, '#333');
    const jib = jb.mesh(); jib.position.set(cx, Y + 1 + ch, cz); e.g.add(jib); e.jib = jib;
  }
  return e;
}
function buildParking(o, e, si, f) {
  const W = o.w * CELL, D = o.h * CELL, X = o.x - OX, Y = o.z - H0, Z = o.y - OZ, b = new GB();
  const done = o.built;
  if (!done && si === 0) b.box(W - 2, 0.12, D - 2, X, Y - 0.05, Z, '#9b8b74');
  else {
    const fr = done || si > 1 ? 1 : f;
    b.box(W - 2, 0.12, D - 2, X, Y - 0.05, Z, '#9b8b74');
    b.box(W - 2, 0.16, (D - 2) * fr, X, Y - 0.04, Z - (D - 2) * (1 - fr) / 2, '#4a5058');
  }
  const rows = 4, cols = 18;
  if (done || si >= 2) {
    for (let r = 0; r < rows; r++) {
      const zz = Z - D / 2 + (r + 0.5) * D / rows;
      for (let k = 0; k <= cols; k++) b.box(0.12, 0.02, 4.4, X - W / 2 + 5 + k * (W - 10) / cols, Y + 0.13, zz, '#e8edf2');
    }
  }
  if (done) {
    for (const sz of [-1, 1]) b.box(W, 1.2, 1.8, X, Y - 0.2, Z + sz * (D / 2 + 0.4), '#f2f6fa');
    for (const sx of [-1, 1]) b.box(1.8, 1.2, D, X + sx * (W / 2 + 0.4), Y - 0.2, Z, '#f2f6fa');
    e.lamps = [];
    for (let k = 0; k < 3; k++) { const lx = X - W / 2 + W * (k + 0.5) / 3; b.cyl(0.12, 8, lx, Y + 4, Z, '#6b7480'); b.box(1.4, 0.3, 0.5, lx, Y + 8, Z, '#3b4148'); e.lamps.push([lx + OX, o.y, o.z + 8]); }
    b.box(3, 3, 0.2, X - W / 2 + 4, Y + 2.4, Z + D / 2 - 1, '#1d63d6'); b.cyl(0.08, 2.4, X - W / 2 + 4, Y + 1.2, Z + D / 2 - 1, '#6b7480');
    const cg = new GB(); cg.box(1.8, 0.8, 4.2, 0, 0.25, 0, '#ffffff'); cg.box(1.6, 0.6, 2.2, 0, 1.05, -0.2, '#3a4652');
    const cars = new THREE.InstancedMesh(cg.geo(), R.matSk, rows * cols); cars.castShadow = true; cars.receiveShadow = true; cars.frustumCulled = false;
    let n = 0;
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      const xx = X - W / 2 + 5 + (k + 0.5) * (W - 10) / cols, zz = Z - D / 2 + (r + 0.5) * D / rows;
      _m.compose(_v2.set(xx, Y + 0.1, zz), _q.setFromAxisAngle(_v3.set(0, 1, 0), (r % 2 ? 0 : PI) + (hash2(o.id, n) % 7 - 3) * 0.02), _s.set(1, 1, 1));
      cars.setMatrixAt(n, _m); cars.setColorAt(n, LC(JACKETS[hash2(o.id * 7, n) % JACKETS.length])); n++;
    }
    cars.count = 0; e.cars = cars; e.g.add(cars);
  }
  e.g.add(b.mesh());
  return e;
}
function buildGun(o, e, si, f) {
  const X = o.x - OX, Y = o.z - H0, Z = o.y - OZ, b = new GB();
  if (!o.built && si === 0) { b.box(0.7, 0.12, 14 * Math.max(0.2, f), X, Y, Z + 7 * Math.max(0.2, f), '#8f7d66'); b.put('cyl', 0.3, 7, 0.3, X + 2, Y + 0.3, Z, '#9aa3ab', 0, 0, PI / 2); }
  else {
    const h = o.built ? 7 : Math.max(1, 7 * f);
    b.cyl(0.16, h, X, Y + h / 2, Z, '#9aa3ab');
    for (let k = 0; k < 3; k++) { const a = k / 3 * PI * 2; b.beam([X + Math.cos(a) * 1.6, Y, Z + Math.sin(a) * 1.6], [X, Y + 2.2, Z], 0.12, '#6b7480'); }
    if (o.built || f > 0.8) { b.put('cyl', 1.5, 1.7, 1.5, X + 0.5, Y + h + 0.2, Z, '#f2b632', 0, 0, -1.0); b.put('cyl', 1.2, 0.3, 1.2, X + 1.2, Y + h + 0.6, Z, '#333', 0, 0, -1.0); }
  }
  e.g.add(b.mesh());
  return e;
}

// ---------- trails ----------
function buildTrail(t) {
  const e = { g: new THREE.Group() };
  const pts = groundPts(t.pts.filter((p, i) => i % 2 === 0 || i === t.pts.length - 1), 1.0);
  if (t.built) {
    const closed = !t.open || t.closedSnow, d3 = t.diff === 3;
    e.m1 = ribbon(pts, '#ffffff', { px: d3 ? 4 : 3.2, opacity: 0.85, lift: 0.0035, order: 2 });
    e.m2 = ribbon(pts, closed ? '#8896a4' : TRAIL_COL[t.diff], { px: d3 ? 2.6 : 1.8, dash: closed ? 14 : 0, lift: 0.004, order: 3 });
    e.g.add(e.m1, e.m2);
    const b = new GB(), p0 = t.pts[Math.min(3, t.pts.length - 1)], x = p0[0] + t.nx[0] * (t.w / 2 + 3), y = p0[1] + t.ny[0] * (t.w / 2 + 3), z = hAt(x, y);
    const sc = TRAIL_COL[t.diff], X = x - OX, Z = y - OZ, Y = z - H0, ry = Math.atan2(t.pts[0][0] - t.pts[3 < t.pts.length ? 3 : 0][0], t.pts[0][1] - t.pts[3 < t.pts.length ? 3 : 0][1]);
    // trailhead sign: two posts, a white board and the difficulty symbol, facing uphill
    for (const s of [-1, 1]) b.box(0.16, 3.4, 0.16, X + Math.cos(ry) * s * 1.1, Y, Z - Math.sin(ry) * s * 1.1, '#6b4a32');
    b.box(2.7, 1.5, 0.12, X, Y + 1.7, Z, '#f4f6f8', ry);
    const fx = X + Math.sin(ry) * 0.09, fz = Z + Math.cos(ry) * 0.09;
    if (t.diff === 0) b.put('cyl', 1.0, 0.1, 1.0, fx, Y + 2.45, fz, sc, ry, PI / 2);
    else if (t.diff === 1) b.box(0.9, 0.9, 0.1, fx, Y + 2.0, fz, sc, ry);
    else if (t.diff === 2) b.box(0.75, 0.75, 0.1, fx, Y + 2.08, fz, sc, ry, 0, PI / 4);
    else for (const s of [-1, 1]) b.box(0.62, 0.62, 0.1, fx + Math.cos(ry) * s * 0.5, Y + 2.14, fz - Math.sin(ry) * s * 0.5, sc, ry, 0, PI / 4);
    b.box(2.7, 0.3, 0.14, X, Y + 3.2, Z, sc === '#111111' || t.diff >= 2 ? '#222222' : sc, ry);
    // boundary poles along both edges
    for (let d = 20; d < t.len - 10; d += 38) {
      const [px0, py0, i] = trailPoint(t, d);
      for (const sd of [-1, 1]) {
        const px = px0 + t.nx[i] * sd * (t.w / 2 + 1.5), py = py0 + t.ny[i] * sd * (t.w / 2 + 1.5), pz = hAt(px, py) - H0;
        b.cyl(0.07, 2.2, px - OX, pz + 1.1, py - OZ, '#e8e2d0');
        b.cyl(0.08, 0.6, px - OX, pz + 1.95, py - OZ, sd > 0 ? '#f07d1a' : sc);
      }
    }
    e.g.add(b.mesh(R.matV, false));
  } else {
    const st = stageOf(t);
    e.g.add(ribbon(pts, ORANGE, { px: 1.8, dash: 16, lift: 0.004, opacity: 0.95 }));
    const fl = st.i === 0 ? st.f : 1, b = new GB();
    for (let d = 0; d <= t.len * fl; d += 30) {
      const [x, y, i] = trailPoint(t, d);
      for (const sd of [-1, 1]) { const px = x + t.nx[i] * sd * (t.w / 2 + 1), py = y + t.ny[i] * sd * (t.w / 2 + 1), z = hAt(px, py); b.box(0.1, 1.5, 0.1, px - OX, z - H0, py - OZ, ORANGE); }
    }
    if (!b.empty) e.g.add(b.mesh(R.matV, false));
  }
  return e;
}

// ---------- machines (pooled meshes) ----------
function machineGeo(kind) {
  const b = new GB();
  if (kind === 'heli') {
    b.box(2.2, 2.2, 6, 0, -1.1, 0, '#d7263d'); b.box(2.0, 1.4, 2, 0, -0.6, 2.2, '#9ad1ff'); b.box(0.5, 0.6, 7, 0, -0.2, -6, '#d7263d'); b.box(0.15, 2, 1.4, 0, 0.3, -9.2, '#f4f4f4');
    for (const s of [-1, 1]) b.box(0.15, 0.15, 6, s * 1.3, -2.4, 0.3, '#333');
    b.box(0.4, 0.6, 0.4, 0, 1.1, 0, '#333');
  } else if (kind === 'rotor') { b.box(13, 0.08, 0.5, 0, 0, 0, '#2b2b2b'); b.box(0.5, 0.08, 13, 0, 0, 0, '#2b2b2b'); }
  else if (kind === 'dozer') { b.box(2.6, 1.3, 3.4, 0, 0.6, 0, '#f2b632'); b.box(1.8, 1.4, 1.6, 0, 1.9, -0.6, '#f2b632'); b.box(1.6, 1, 1.4, 0, 2.0, -0.6, '#9ad1ff'); b.box(3.6, 1.1, 0.3, 0, 0.1, 2.3, '#555'); for (const s of [-1, 1]) b.box(0.6, 0.9, 3.8, s * 1.4, 0, 0, '#2b2b2b'); }
  else if (kind === 'cat') {
    // snow groomer: wide rubber tracks, a cab with wraparound glass, a light bar, a curved front blade and a rear tiller
    const RED = '#d7263d', DK = '#23272c', GLS = '#8fb6d6';
    for (const sx of [-1, 1]) {
      b.box(1.15, 0.95, 4.6, sx * 1.55, 0.05, 0, DK);
      for (const z of [-1.6, -0.55, 0.5, 1.55]) b.put('cyl', 0.8, 0.22, 0.8, sx * 1.55, 0.5, z, '#4a5058', 0, 0, PI / 2);
      b.box(1.2, 0.06, 4.4, sx * 1.55, 1.0, 0, '#3a3f45');
    }
    b.box(2.0, 0.9, 4.2, 0, 0.75, -0.1, RED);                         // hull
    b.box(2.1, 0.75, 1.6, 0, 1.55, -1.1, RED);                        // engine deck
    b.box(1.9, 0.35, 1.9, 0, 1.6, 0.7, RED);                          // cab base
    b.box(1.86, 1.05, 1.75, 0, 1.95, 0.7, GLS);                       // glass
    b.box(1.96, 0.16, 1.95, 0, 3.0, 0.7, RED);                        // roof
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.08, 1.05, 0.08, sx * 0.92, 1.95, 0.7 + sz * 0.86, DK);
    b.box(1.5, 0.14, 0.18, 0, 3.16, 1.45, DK); for (const sx of [-0.55, -0.18, 0.18, 0.55]) b.box(0.2, 0.14, 0.06, sx, 3.16, 1.55, '#fff3c4');
    b.put('cyl', 0.2, 0.22, 0.2, 0.6, 3.27, 0.2, '#ff9a1a');            // beacon
    // front blade on its push arms
    for (const sx of [-0.8, 0.8]) b.box(0.18, 0.18, 1.0, sx, 0.75, 2.4, DK);
    b.box(4.3, 1.1, 0.18, 0, 0.15, 3.05, '#e6e9ec', 0, -0.18);
    for (const sx of [-1, 1]) b.box(0.12, 1.1, 0.5, sx * 2.15, 0.15, 2.9, '#e6e9ec', sx * 0.35);
    // tiller and finisher comb at the back
    b.box(0.3, 0.3, 1.1, 0, 0.6, -2.55, DK);
    b.put('cyl', 0.8, 4.0, 0.8, 0, 0.4, -3.2, '#8a9096', 0, 0, PI / 2);
    b.box(4.0, 0.08, 0.9, 0, 0.05, -3.9, '#b8bec4');
  }
  else if (kind === 'truck') { b.box(2.4, 1.1, 6.5, 0, 0.6, 0, '#e8e8e8'); b.box(2.4, 2.1, 2, 0, 1.5, 2.6, '#f2b632'); b.box(2.2, 0.9, 0.2, 0, 2, 3.62, '#9ad1ff'); b.put('cyl', 2.3, 3.6, 2.3, 0, 2.6, -0.9, '#d0d4d8', 0, PI / 2 - 0.2); }
  const g = b.geo(); g.userData.shared = true; return g;
}
function poolGet(kind) {
  const P = R.pools[kind] || (R.pools[kind] = { list: [], used: 0, geo: machineGeo(kind) });
  if (P.used >= P.list.length) { const m = new THREE.Mesh(P.geo, R.matV); m.castShadow = true; R.scene.add(m); P.list.push(m); }
  const m = P.list[P.used++]; m.visible = true; return m;
}
function poolReset() { for (const k in R.pools) R.pools[k].used = 0; }
function poolHide() { for (const k in R.pools) { const P = R.pools[k]; for (let i = P.used; i < P.list.length; i++) P.list[i].visible = false; } }
function placeMachine(m, x, y, z, yaw, sc = 1) { W3(x, y, z, m.position); m.rotation.set(0, yaw, 0); m.scale.setScalar(sc); }
function drawMachines(rdt) {
  poolReset();
  const k = 4.5 * 2 * Math.tan(R.cam.fov * PI / 360) / (3 * VHp), cp = R.cam.position;
  const vsc = (x, y, z) => Math.min(8, Math.max(1, W3(x, y, z, _v2).distanceTo(cp) * k));
  if (R.heliJob) {
    const j = R.heliJob, sc = vsc(j.x, j.y, j.z), h = poolGet('heli'), r = poolGet('rotor');
    const bob = Math.sin(frameT * 1.3) * 0.6;
    placeMachine(h, j.x, j.y, j.z + bob, j.yaw, sc); placeMachine(r, j.x, j.y, j.z + bob + 1.45 * sc, frameT * 25, sc);
    R.heliJob = null;
  }
  const act = o => o.crews > 0 && (o.rush || isWorkTime());
  for (const o of G.projects) {
    if (!act(o)) continue;
    const st = stageOf(o);
    if (o.kind === 'trail' && (st.i === 2 || st.i === 1)) {
      const d = o.len * (st.i === 2 ? gradeFrac(o) : clearFrac(o)), [x, y, i] = trailPoint(o, d), [x2, y2] = trailPoint(o, d + 5);
      const lat = Math.sin(R.simT * 0.4 + o.id) * o.w * 0.28, px = x + o.nx[i] * lat, py = y + o.ny[i] * lat;
      placeMachine(poolGet('dozer'), px, py, hAt(px, py), Math.atan2(x2 - x, y2 - y) + (Math.sin(R.simT * 0.4 + o.id) > 0 ? 0 : PI), vsc(px, py, hAt(px, py)));
      if (!G.paused && rnd() < rdt * 6) puff(px, py, 2, 0.8, st.i === 2 ? 0 : 4);
    } else if (o.kind === 'bld' && st.i <= 1 && o.type !== 'snowgun') {
      const x = o.x + o.w * CELL * 0.42, y = o.y + o.h * CELL * 0.5 + 4;
      placeMachine(poolGet('truck'), x, y, hAt(x, y), PI * 0.5 + Math.sin(R.simT * 0.05) * 0.2, vsc(x, y, o.z));
      if (!G.paused && rnd() < rdt * 4) puff(o.x, o.y, 2, 1, 4);
    } else if (o.kind === 'lift' && st.i === 0 && !G.paused && rnd() < rdt * 5) { const f = clearFrac(o); puff(lerp(o.x0, o.x1, f), lerp(o.y0, o.y1, f), 3, 1.5, 4); }
  }
  // snowcats grooming after a storm: headlights on in grey weather, snow kicked up by the tiller
  if (cats.length) {
    const lit = 0.25 + (R.oc || 0) * 0.75;
    for (const c of cats) {
      const cp = catPos(c); c.x = undefined;
      if (!cp) continue;
      const t = cp.t, d = cp.d;
      const [x, y] = trailPoint(t, d), [x2, y2] = trailPoint(t, d + 4);
      c.x = x; c.y = y; c.dx = x2 - x; c.dy = y2 - y;
      const yaw = Math.atan2(c.dx, c.dy), z = hAt(x, y), sc = vsc(x, y, z);
      placeMachine(poolGet('cat'), x, y, z, yaw, sc);
      const fx = x + Math.sin(yaw) * 14 * sc, fy = y + Math.cos(yaw) * 14 * sc;
      glowAt(x + Math.sin(yaw) * 3 * sc, y + Math.cos(yaw) * 3 * sc, z + 2 * sc, 6 * sc, 1, 0.95, 0.8, 0.9 * lit);
      glowAt(fx, fy, hAt(fx, fy) + 0.5, 22 * sc, 1, 0.95, 0.75, 0.35 * lit);
      glowAt(x - Math.sin(yaw) * 2.5 * sc, y - Math.cos(yaw) * 2.5 * sc, z + 3.2 * sc, 2.5 * sc, 1, 0.5, 0.2, 0.9);
      if (!G.paused && rnd() < 0.5 && parts.length < PMAX - 50) { const bx = x - Math.sin(yaw) * 4.2 * sc, by = y - Math.cos(yaw) * 4.2 * sc; parts.push({ x: bx + rr(-1.5, 1.5), y: by + rr(-1.5, 1.5), z: hAt(bx, by) + 0.6, vx: rr(-1, 1), vy: rr(-1, 1), vz: rr(0.5, 1.8), life: 0, max: rr(0.8, 1.6), k: 0 }); }
    }
  }
  poolHide();
}

// ---------- per-frame object animation, lights, smoke ----------
function animObjects(rdt) {
  const dark = R.T.dark, emit = !G.paused;
  const night = G.clock >= NIGHT_T || G.clock < MORNING_T;
  const parks = G.blds.filter(b => b.type === 'parking').length || 1;
  const near = UI.cam.dist < 1200 ? 1 : 0.4;
  for (const [, e] of R.objs) {
    const o = e.o;
    if (o.kind === 'lift') {
      animLift(e, rdt);
      if (dark > 0.05 && o.built) for (const top of [0, 1]) glowAt(top ? o.x1 : o.x0, top ? o.y1 : o.y0, (top ? o.z1 : o.z0) + 6, o.T.cabin ? 34 : 18, 1, 0.82, 0.55, 0.5 * dark);
    } else if (o.kind === 'trail') {
      if (e.m2) { const op = UI.cam.dist < 260 ? 0.55 : 1; e.m2.material.uniforms.opacity.value = op; e.m1.material.uniforms.opacity.value = op * 0.85; }
    } else {
      if (e.jib && o.crews && (o.rush || isWorkTime())) e.jib.rotation.y = Math.sin(R.simT * 0.08 + o.id) * 1.6;
      if (e.cars) { let n = Math.min(72, Math.round(skiers.length / 2.4 / parks)); if (G.clock < OPEN_T - 1800 || night) n = Math.min(n, 3); e.cars.count = n; }
      if (dark > 0.05 && o.built) {
        if (e.lamps) for (const l of e.lamps) { glowAt(l[0], l[1], l[2], 16, 1, 0.8, 0.5, 0.55 * dark); glowAt(l[0], l[1], l[2] - 7.5, 30, 1, 0.75, 0.45, 0.16 * dark); }
        else if (o.type !== 'snowgun') glowAt(o.x, o.y + o.h * CELL * 0.35, o.z + 3, o.w * CELL * 0.9, 1, 0.68, 0.32, 0.32 * dark);
      }
      if (emit && e.chim && rnd() < rdt * 1.2 * near) parts.push({ x: e.chim[0], y: e.chim[1], z: e.chim[2], vx: rr(0.6, 1.6), vy: rr(-0.3, 0.3), vz: rr(1.4, 2.4), life: 0, max: 5, k: 1 });
      if (emit && o.type === 'snowgun' && night && gunsOn.includes(o)) for (let i = 0; i < 3; i++) parts.push({ x: o.x + 1.4, y: o.y, z: o.z + 8, vx: rr(5, 10), vy: rr(-2, 2), vz: rr(1, 4), life: 0, max: rr(1.5, 3.5), k: 2 });
      if (!o.built && o.rush && dark > 0.2 && o.crews) glowAt(o.x, o.y, o.z + 10, o.w * CELL * 1.4, 0.9, 0.95, 1, 0.3 * dark);
    }
    if (!o.built && o.rush && o.crews && dark > 0.2 && o.kind !== 'bld') { const p = o.kind === 'lift' ? [o.x0, o.y0, o.z0] : [o.pts[0][0], o.pts[0][1], o.h[0]]; glowAt(p[0], p[1], p[2] + 10, 60, 0.9, 0.95, 1, 0.3 * dark); }
  }
  if (emit) for (const s of skiers) if (s.st === ST.SKI && s.v > 9 && rnd() < rdt * 2 * near) puff(s.x, s.y, 2, 0.3);
}
function celebrate(o) {
  const p = o.kind === 'lift' ? [[o.x0, o.y0, o.z0 + 8], [o.x1, o.y1, o.z1 + 8]] : o.kind === 'trail' ? [[o.pts[0][0], o.pts[0][1], o.h[0] + 6]] : [[o.x, o.y, o.z + B3H(o.type) + 4]];
  for (const q of p) confetti(q[0], q[1], q[2], o.kind === 'bld' && o.type === 'snowgun' ? 40 : 140);
}

// ---------- highlight & previews ----------
function hlFor(o, col, out) {
  if (o.kind === 'lift') { const r = ribbon(o.T.surface || !o.cp ? cableLoop(o).slice(0, Math.ceil(o.clen / 8) + 1).map(p => [p[0], p[1], hAt(p[0], p[1]) + 1]) : cableLoop(o), col, { px: 5, opacity: 0.55, order: 4 }); if (r) out.push(r); for (const top of [0, 1]) out.push(ribbon(circlePts(top ? o.x1 : o.x0, top ? o.y1 : o.y0, 14, 0.8), col, { px: 2.5, order: 4 })); }
  else if (o.kind === 'trail') out.push(ribbon(groundPts(o.pts, 1.1), col, { px: Math.max(5, 7), opacity: 0.5, lift: 0.003, order: 1 }));
  else if (o.kind === 'bld') { const pad = o.type === 'snowgun' ? 4 : 1; out.push(ribbon(rectPts(o.cx * CELL - pad, o.cy * CELL - pad, (o.cx + o.w) * CELL + pad, (o.cy + o.h) * CELL + pad), col, { px: 2.6, order: 4 })); if (o.type === 'snowgun') out.push(ribbon(circlePts(o.x, o.y, BLD_TYPES.snowgun.radius, 1.2, 64), '#4f96e6', { px: 1.6, dash: 10, order: 4 })); }
}
function syncHighlight() {
  const items = [];
  if (UI.sel && UI.sel.kind) items.push([UI.sel, UI.tool === 'bulldoze' ? '#d7263d' : '#ffcc33']);
  if (UI.hover && UI.hover.kind && UI.hover !== UI.sel) items.push([UI.hover, UI.tool === 'bulldoze' ? '#d7263d' : '#ffe9a0']);
  const key = items.map(([o, c]) => o.id + ':' + c + ':' + (o.rv || 0) + (o.built ? 'b' : 'p')).join('|');
  if (key === R.hlKey) return;
  R.hlKey = key;
  while (R.hlRoot.children.length) disposeObj(R.hlRoot.children[0]);
  const out = [];
  for (const [o, c] of items) hlFor(o, c, out);
  for (const m of out) if (m) R.hlRoot.add(m);
}
function syncPreview() {
  const t = UI.tool, g = UI.mouse.w;
  let key = t;
  if (t === 'lift') key += UI.liftStart ? ':' + Math.round(UI.liftStart.x) + ',' + Math.round(UI.liftStart.y) + ':' + (g ? Math.round(g.x / 3) + ',' + Math.round(g.y / 3) : '') + UI.liftType : ':' + (g ? Math.round(g.x / 4) + ',' + Math.round(g.y / 4) : '');
  else if (t === 'trail') key += ':' + (UI.trailPrev ? UI.trailPrev.pts.length + ':' + UI.trailRaw.length + (UI.trailPrev.ok ? 'k' : 'x') : '') + UI.trailW + routeKey();
  else if (t === 'towers' && UI.editLift && UI.editLift.draft) key += ':' + UI.editLift.type + (UI.editLift.gv || 0);
  else if (t === 'build') key += UI.bldPrev ? ':' + UI.bldPrev.cx + ',' + UI.bldPrev.cy + UI.bldPrev.ok + UI.bldType : '';
  if (key === R.prevKey) return;
  R.prevKey = key;
  while (R.prevRoot.children.length) disposeObj(R.prevRoot.children[0]);
  const add = m => m && R.prevRoot.add(m);
  if (t === 'lift') {
    if (!UI.liftStart && g) add(ribbon(circlePts(g.x, g.y, 10, 0.8, 32), '#13212e', { px: 2, order: 6 }));
    if (UI.liftStart) add(ribbon(circlePts(UI.liftStart.x, UI.liftStart.y, 7, 0.8, 24), '#13212e', { px: 3, order: 6 }));
    const r = UI.liftPrev;
    if (r && r.tmp) {
      const L = r.tmp, col = r.ok ? '#2a9d4b' : '#d7263d';
      add(ribbon(L.cp.map(p => [p.x, p.y, p.z]), col, { px: 2.4, dash: 10, order: 6, lift: 0.002 }));
      add(ribbon(L.cp.map(p => [p.x, p.y, hAt(p.x, p.y) + 0.8]), col, { px: 1.2, order: 6, opacity: 0.6 }));
      for (const tw of L.towers) add(ribbon([[tw.x, tw.y, tw.g], [tw.x, tw.y, tw.g + (tw.h || L.T.towerH)]], col, { px: 1.6, order: 6 }));
      for (const q of L.low || []) add(ribbon(circlePts(q.x, q.y, 2.5, 0.5, 10), '#d7263d', { px: 3, order: 7 }));
      add(ribbon(circlePts(r.x1, r.y1, 7, 0.8, 24), col, { px: 3, order: 6 }));
    }
  } else if (t === 'towers' && UI.editLift && UI.editLift.draft) {
    // the planned line: survey stakes on the ground, the cable as it will hang, tower outlines
    const L = UI.editLift, bad = (L.low || []).length, col = bad ? '#d7263d' : '#e0a100';
    const P = L._prof || liftProfile(L);
    add(ribbon(P.c.map(([d, z]) => [L.x0 + L.ux * d, L.y0 + L.uy * d, z]), '#15191d', { px: 1.8, order: 6, lift: 0.002 }));
    add(ribbon(P.k.map(([d, z]) => [L.x0 + L.ux * d, L.y0 + L.uy * d, z]), col, { px: 2, dash: 6, order: 6, opacity: 0.8 }));
    add(ribbon(L.cp.map(p => [p.x, p.y, hAt(p.x, p.y) + 0.8]), ORANGE, { px: 1.4, dash: 14, order: 6, opacity: 0.85 }));
    const F = liftFrame(L), b = new GB();
    for (const tw of L.towers) { const h = tw.h || L.T.towerH; b.box(0.5, h, 0.5, tw.x - OX, tw.g - H0, tw.y - OZ, '#e0a100'); b.box(3.2, 0.35, 0.35, tw.x - OX, tw.g - H0 + h - 0.6, tw.y - OZ, '#e0a100', F.ry); }
    for (const [x, y, z] of [[L.x0, L.y0, L.z0], [L.x1, L.y1, L.z1]]) b.box(5, 4, 5, x - OX, z - H0, y - OZ, '#e0a100', F.ry);
    add(b.mesh());
    for (const q of L.low || []) add(ribbon(circlePts(q.x, q.y, 2.5, 0.5, 10), '#d7263d', { px: 3, order: 7 }));
  } else if (t === 'trail' && UI.route) {
    routePreview(add);
  } else if (t === 'trail' && UI.trailPrev && UI.trailPrev.pts.length > 1) {
    const r = UI.trailPrev, pts = groundPts(r.pts, 1.2);
    add(ribbon(pts, '#ffffff', { px: Math.max(4, 5), opacity: 0.6, order: 6 }));
    const cols = pts.map((p, i) => { const a = r.ang[Math.min(i, r.ang.length - 1)] ?? 0, bad = r.badAt >= 0 && i >= r.badAt && i < r.badAt + 6; return bad ? '#d7263d' : a < 14 ? '#2a9d4b' : a < 22 ? '#1d63d6' : a < 31 ? '#111111' : '#7a0f1d'; });
    add(ribbon(pts, cols, { px: 2.2, order: 7 }));
  } else if (t === 'build' && UI.bldPrev) {
    const b = UI.bldPrev, T = BLD_TYPES[UI.bldType], x0 = b.cx * CELL, y0 = b.cy * CELL, x1 = (b.cx + T.w) * CELL, y1 = (b.cy + T.h) * CELL;
    let mn = 1e9; for (let j = b.cy * HR; j <= (b.cy + T.h) * HR; j++) for (let i = b.cx * HR; i <= (b.cx + T.w) * HR; i++) { if (i >= 0 && j >= 0 && i < VW && j < VH) mn = Math.min(mn, HT[j * VW + i]); }
    const h = B3H(UI.bldType) * (UI.bldType === 'parking' ? 1 : 0.8);
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, y1 - y0), b.ok ? R.ghostOk : R.ghostBad);
    m.position.set((x0 + x1) / 2 - OX, mn - H0 + h / 2 - 1, (y0 + y1) / 2 - OZ); add(m);
    add(ribbon(rectPts(x0, y0, x1, y1), b.ok ? '#2a9d4b' : '#d7263d', { px: 2.4, order: 6 }));
    if (UI.bldType === 'snowgun') add(ribbon(circlePts(b.cx * CELL + 7.5, b.cy * CELL + 7.5, BLD_TYPES.snowgun.radius, 1.2, 64), '#4f96e6', { px: 1.6, dash: 10, order: 6 }));
  }
}

// ---------- labels (HTML overlay) ----------
const labelBox = $('#labels');
R.labels = [];
function labelEl(i) {
  let L = R.labels[i];
  if (!L) { const el = document.createElement('div'); labelBox.appendChild(el); L = R.labels[i] = { el, html: '', cls: '' }; el.addEventListener('pointerdown', ev => { ev.stopPropagation(); if (el.dataset.id[0] === 'p') { const pk = PEAKS[+el.dataset.id.slice(1)]; if (pk) flyToPeak(pk); return; } const id = +el.dataset.id; const o = [...G.projects, ...G.lifts, ...G.trails, ...G.blds].find(x => x.id === id); if (o) { setTool('select'); selectObj(o); sfx('click'); } }); }
  return L;
}
function updateLabels() {
  const show = UI.labels === 2 || (UI.labels === 1 && UI.cam.dist < 2600 && UI.cam.dist > 420);
  const placed = [];
  const free = (x, y, w, h) => { for (const r of placed) if (x < r[0] + r[2] && x + w > r[0] && y < r[1] + r[3] && y + h > r[1]) return false; placed.push([x, y, w, h]); return true; };
  let n = 0;
  const put = (sx, sy, w, h, html, cls, id) => {
    if (sx < -60 || sx > VWp + 60 || sy < 50 || sy > VHp + 20) return false;
    if (!free(sx - w / 2, sy - h, w, h)) return false;
    const L = labelEl(n++);
    if (L.html !== html) { L.el.innerHTML = html; L.html = html; }
    if (L.cls !== cls) { L.el.className = cls; L.cls = cls; }
    L.el.dataset.id = id;
    L.el.style.transform = `translate(${Math.round(sx)}px,${Math.round(sy)}px)`;
    L.el.style.display = '';
    return true;
  };
  if (UI.labels > 0 && !UI.preview) {
    for (const o of G.projects) {
      let p;
      if (o.kind === 'lift') p = toScreen(o.x0, o.y0, o.z0 + 14);
      else if (o.kind === 'trail') p = toScreen(o.pts[0][0], o.pts[0][1], o.h[0] + 8);
      else p = toScreen(o.x, o.y, o.z + B3H(o.type) + 5);
      if (!p) continue;
      const pct = Math.floor(o.prog * 100), state = o.hold ? 'On hold' : !o.crews ? 'Queued' : !(o.rush || isWorkTime()) ? 'Crews off duty' : stageOf(o).name;
      put(p[0], p[1], 170, 40, `<b>${esc(o.name)}</b><span>${state}</span><i style="width:${pct}%"></i><em>${pct}%</em>`, 'chip' + (o.hold || !o.crews ? ' idle' : '') + (o.rush ? ' rush' : ''), o.id);
    }
  }
  if (UI.labels > 0 && !UI.preview && UI.cam.dist > 300) for (const [pi, pk] of PEAKS.entries()) {
    const p = toScreen(pk.x, pk.y, pk.z + 25); if (!p) continue;
    put(p[0], p[1], pk.name.length * 7 + 60, 34, `<b>${esc(pk.name)}</b><small>${Math.round(pk.z).toLocaleString('en-US')} m</small>`, 'lbl peak', 'p' + pi);
  }
  if (show || UI.tool === 'lift') for (const L of G.lifts) {
    const p = toScreen((L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2, (L.z0 + L.z1) / 2 + L.T.towerH + 8); if (!p) continue;
    put(p[0], p[1], L.name.length * 7 + (L.windHold ? 70 : 22), 22, esc(L.name) + (L.windHold ? ' <span class="wh">Wind hold</span>' : ''), 'lbl lift' + (L.open && !L.windHold ? '' : ' off'), L.id);
  }
  if (show) for (const t of G.trails) {
    for (const fr of [0.3, 0.55, 0.15, 0.75]) {
      const [x, y] = trailPoint(t, t.len * fr), p = toScreen(x, y, hAt(x, y) + 2); if (!p) continue;
      if (put(p[0] + 30, p[1], t.name.length * 7 + 34, 22, diffBadge(t.diff, 11) + esc(t.name), 'lbl' + (!t.open || t.closedSnow ? ' off' : ''), t.id)) break;
    }
  }
  for (let i = n; i < R.labels.length; i++) if (R.labels[i].el.style.display !== 'none') R.labels[i].el.style.display = 'none';
}

// ---------- frame ----------
function render(rdt) {
  frameT += rdt;
  if (!G.paused) R.simT += rdt * (G.speed || 1);
  if (R.worldSeed !== worldSeed) { buildWorld(); R.worldSeed = worldSeed; }
  if (terrainDirty) { const d = terrainDirty; terrainDirty = null; terrainNormals(d.i0 - 1, d.i1 + 1, d.j0 - 1, d.j1 + 1); }
  if (texDirty) {
    R.terrTex.needsUpdate = true; texDirty = false;
    if (forestD) { const a = R.forestTex.image.data; for (let k = 0; k < GW * GH; k++) { const v = Math.min(255, forestD[k] * 255) | 0; a[k * 4] = a[k * 4 + 1] = a[k * 4 + 2] = v; a[k * 4 + 3] = 255; } R.forestTex.needsUpdate = true; }
  }
  { const u = R.terrU.uSlope; u.value += ((UI.slopeView ? 1 : 0) - u.value) * Math.min(1, rdt * 8); if (u.value < 0.01 && !UI.slopeView) u.value = 0; }
  if (treeDirty.size) updateTreeChunks();
  if (UI.ski) skiPose(rdt); else if (!(UI.ride && ridePose(rdt))) camPose();
  updateLighting();
  cullTrees();
  syncObjects();
  animObjects(rdt);
  drawSkiers(); gtrkDraw(rdt); updateSeated();
  drawMachines(rdt);
  syncHighlight();
  syncPreview(); syncSuggest();
  syncDecor(); animDecor(rdt); trailLines(); decorPreview(); syncTowerHandles(); brushRing();
  drawParticles();
  drawGlows();
  updateWeather(rdt);
  R.r.render(R.scene, R.cam);
  updateLabels();
}
