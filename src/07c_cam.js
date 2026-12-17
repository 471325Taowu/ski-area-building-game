// ---------- Earth-style camera ----------
// Grab the ground and drag it, fling with inertia, zoom toward the cursor, orbit around the point you grabbed,
// and fly in arcs between places (pull back, travel, settle in).
const CAMLIM = { dMin: 28, dMax: 7200, pMin: 0.05, pMax: 1.53 };
const camVel = { x: 0, y: 0, yaw: 0 };
let zoomQ = null;
const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const wrapPI = a => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI; };
function camGroundH(x, y) { return hAt(clamp(x, 0, WM), clamp(y, 0, HM)); }

function camPose() {
  const c = UI.cam;
  if (c.h === undefined || !isFinite(c.h)) c.h = camGroundH(c.x, c.y);
  const t = W3(c.x, c.y, c.h, _v3), cp = Math.cos(c.pitch);
  _v.set(Math.sin(c.yaw) * cp, Math.sin(c.pitch), Math.cos(c.yaw) * cp).multiplyScalar(c.dist).add(t);
  const gx = _v.x + OX, gy = _v.z + OZ, inside = gx >= 0 && gx <= WM && gy >= 0 && gy <= HM;
  const gh = (inside ? hAt(gx, gy) : outerH(gx, gy)) - H0 + 3 + c.dist * 0.012;
  if (_v.y < gh) _v.y = gh;
  R.cam.position.copy(_v); R.cam.lookAt(t);
  R.cam.near = clamp(c.dist * 0.012, 0.5, 30); R.cam.far = 80000; R.cam.updateProjectionMatrix(); R.cam.updateMatrixWorld();
  R.projScreen.multiplyMatrices(R.cam.projectionMatrix, R.cam.matrixWorldInverse); R.frustum.setFromProjectionMatrix(R.projScreen);
}
function clampCam() {
  const c = UI.cam;
  c.x = clamp(c.x, -200, WM + 200); c.y = clamp(c.y, -200, HM + 400);
  c.dist = clamp(c.dist, CAMLIM.dMin, CAMLIM.dMax); c.pitch = clamp(c.pitch, CAMLIM.pMin, CAMLIM.pMax);
}
function camAltitude() { return R.cam ? R.cam.position.y + H0 : 0; }
// where a screen ray meets the horizontal plane at height z
function rayPlane(sx, sy, z) {
  const r = screenRay(sx, sy), o = r.origin, d = r.direction, py = z - H0;
  if (Math.abs(d.y) < 1e-5) return null;
  const t = (py - o.y) / d.y; if (t <= 0 || t > 90000) return null;
  return { x: o.x + d.x * t + OX, y: o.z + d.z * t + OZ, t };
}
function camInterrupt() { UI.fly = null; if (followSkier) { followSkier = null; updateHint(); renderInsp(true); } }
function moveCam(dx, dy) { const c = UI.cam; c.x += dx; c.y += dy; clampCam(); camPose(); }

// ---- grab & drag ----
function grabStart(sx, sy) {
  camInterrupt(); camVel.x = camVel.y = camVel.yaw = 0; zoomQ = null;
  const g = screenToGround(sx, sy);
  if (g) return { x: g.x, y: g.y, z: hAt(g.x, g.y), t: performance.now() };
  const c = UI.cam, p = rayPlane(sx, sy, c.h);
  return p ? { x: p.x, y: p.y, z: c.h, t: performance.now() } : null;
}
function grabMove(grab, sx, sy) {
  if (!grab) return false;
  const hit = rayPlane(sx, sy, grab.z); if (!hit || hit.t > UI.cam.dist * 14) return false;
  let dx = grab.x - hit.x, dy = grab.y - hit.y; const lim = UI.cam.dist * 1.2, l = hyp(dx, dy);
  if (l > lim) { dx *= lim / l; dy *= lim / l; }
  moveCam(dx, dy);
  const now = performance.now(), dt = Math.max(4, now - grab.t) / 1000; grab.t = now;
  camVel.x = lerp(camVel.x, dx / dt, 0.45); camVel.y = lerp(camVel.y, dy / dt, 0.45);
  return true;
}
function grabEnd(grab) {
  if (!grab || performance.now() - grab.t > 90) { camVel.x = camVel.y = 0; return; }
  const sp = hyp(camVel.x, camVel.y), max = UI.cam.dist * 3.5; if (sp > max) { camVel.x *= max / sp; camVel.y *= max / sp; }
}
// screen-space pan (keyboard, or a drag that started in the sky)
function panBy(dx, dy) {
  const c = UI.cam, k = 2 * c.dist * Math.tan(R.cam.fov * PI / 360) / Math.max(1, VHp), s = Math.sin(c.yaw), co = Math.cos(c.yaw);
  const fy = 1 / Math.max(0.35, Math.sin(c.pitch));
  camInterrupt(); moveCam((-co * dx - s * dy * fy) * k, (s * dx - co * dy * fy) * k);
}

// ---- orbit around a point (right-drag, ctrl-drag, two-finger twist) ----
function orbitAround(p, dYaw, dPitch, sx, sy) {
  const c = UI.cam; camInterrupt();
  if (dYaw && p) { const ca = Math.cos(dYaw), sa = Math.sin(dYaw), rx = c.x - p.x, ry = c.y - p.y; c.x = p.x + rx * ca + ry * sa; c.y = p.y - rx * sa + ry * ca; }
  c.yaw += dYaw;
  if (dPitch) {
    c.pitch = clamp(c.pitch + dPitch, CAMLIM.pMin, CAMLIM.pMax); clampCam(); camPose();
    // keep the pivot under the pointer while tilting
    if (p && sx !== undefined) { const h = rayPlane(sx, sy, p.z); if (h && h.t < c.dist * 6) { let dx = p.x - h.x, dy = p.y - h.y; const l = hyp(dx, dy), lim = c.dist * 0.25; if (l > lim) { dx *= lim / l; dy *= lim / l; } c.x += dx; c.y += dy; } }
  }
  clampCam(); camPose();
}
function orbitBy(dx, dy) { orbitAround({ x: UI.cam.x, y: UI.cam.y }, -dx * 0.006, dy * 0.004); }

// ---- zoom toward the cursor ----
function zoomAt(sx, sy, f, autoTilt = true) {
  const c = UI.cam;
  let g = screenToGround(sx, sy); const gz = g ? hAt(g.x, g.y) : c.h;
  if (!g) g = rayPlane(sx, sy, c.h);
  const nd = clamp(c.dist * f, CAMLIM.dMin, CAMLIM.dMax);
  if (nd === c.dist) return;
  c.dist = nd;
  if (autoTilt) { // like a globe viewer: lean toward the horizon as you come in close, look down as you pull away
    const want = clamp(0.2 + (Math.log(nd) - Math.log(120)) / (Math.log(6000) - Math.log(120)) * 0.95, 0.2, 1.15);
    if ((f < 1 && c.pitch > want) || (f > 1 && c.pitch < want)) c.pitch += (want - c.pitch) * Math.min(1, Math.abs(Math.log(f)) * 1.6);
  }
  clampCam(); camPose();
  if (g) { const h = rayPlane(sx, sy, gz); if (h && h.t < nd * 10) { let dx = g.x - h.x, dy = g.y - h.y; const l = hyp(dx, dy), lim = nd * 1.5; if (l > lim) { dx *= lim / l; dy *= lim / l; } moveCam(dx, dy); } }
}
function zoomSmooth(sx, sy, logF) {
  camInterrupt();
  if (zoomQ && Math.abs(zoomQ.sx - sx) < 30 && Math.abs(zoomQ.sy - sy) < 30) { zoomQ.left += logF; zoomQ.sx = sx; zoomQ.sy = sy; }
  else zoomQ = { left: logF, sx, sy };
  zoomQ.left = clamp(zoomQ.left, -3, 3);
}

// ---- arc flights ----
function flyCam(to, dur) {
  const c = UI.cam;
  const from = { x: c.x, y: c.y, dist: c.dist, yaw: c.yaw, pitch: c.pitch };
  const T = { x: to.x ?? c.x, y: to.y ?? c.y, dist: clamp(to.dist ?? c.dist, CAMLIM.dMin, CAMLIM.dMax), yaw: to.yaw ?? c.yaw, pitch: clamp(to.pitch ?? c.pitch, CAMLIM.pMin, CAMLIM.pMax) };
  T.yaw = from.yaw + wrapPI(T.yaw - from.yaw);
  const travel = hyp(T.x - from.x, T.y - from.y);
  const bump = Math.max(0, Math.min(4500, travel * 0.55) - Math.max(from.dist, T.dist) * 0.6);
  dur = dur ?? clamp(0.8 + Math.sqrt(travel) * 0.022 + Math.abs(Math.log(T.dist / from.dist)) * 0.22 + Math.abs(T.yaw - from.yaw) * 0.2, 0.7, 3);
  UI.fly = { from, to: T, bump, t: 0, dur };
  camVel.x = camVel.y = camVel.yaw = 0; zoomQ = null;
}
function centerOn(x, y, dist, smooth = true) {
  if (!smooth) { Object.assign(UI.cam, { x, y }); if (dist) UI.cam.dist = dist; UI.cam.h = undefined; UI.fly = null; return; }
  flyCam({ x, y, dist });
}
function flyNorth() { flyCam({ yaw: 0 }, 0.8); }
function toggleTilt() { const c = UI.cam; flyCam(c.pitch > 1.2 ? { pitch: 0.42 } : { pitch: 1.5 }, 0.9); }

function camStep(rdt) {
  const c = UI.cam;
  if (UI.fly) {
    const f = UI.fly; f.t = Math.min(1, f.t + rdt / f.dur); const e = easeIO(f.t), A = f.from, B = f.to;
    c.x = lerp(A.x, B.x, e); c.y = lerp(A.y, B.y, e); c.yaw = lerp(A.yaw, B.yaw, e); c.pitch = lerp(A.pitch, B.pitch, e);
    c.dist = Math.exp(lerp(Math.log(A.dist), Math.log(B.dist), e)) + f.bump * Math.sin(PI * e);
    if (f.t >= 1) UI.fly = null;
  }
  if (zoomQ) {
    const step = zoomQ.left * (1 - Math.exp(-rdt * 13));
    zoomAt(zoomQ.sx, zoomQ.sy, Math.exp(step)); zoomQ.left -= step;
    if (Math.abs(zoomQ.left) < 0.002) zoomQ = null;
  }
  const dragging = UI.pan || UI.pinch;
  if (!dragging && (camVel.x || camVel.y)) {
    c.x += camVel.x * rdt; c.y += camVel.y * rdt;
    const k = Math.exp(-rdt * 3.6); camVel.x *= k; camVel.y *= k;
    if (hyp(camVel.x, camVel.y) < c.dist * 0.01) camVel.x = camVel.y = 0;
  }
  if (!dragging && camVel.yaw) { c.yaw += camVel.yaw * rdt; camVel.yaw *= Math.exp(-rdt * 4); if (Math.abs(camVel.yaw) < 0.01) camVel.yaw = 0; }
  if (followSkier) { const s = followSkier; c.x += (s.x - c.x) * Math.min(1, rdt * 4); c.y += (s.y - c.y) * Math.min(1, rdt * 4); }
  // the look-at point settles onto the ground under it, but holds still while you are dragging
  const th = camGroundH(c.x, c.y);
  if (c.h === undefined) c.h = th; else if (!dragging) c.h += (th - c.h) * Math.min(1, rdt * 2.5);
  clampCam();
}

// ---- keyboard flying ----
function keyCam(rdt) {
  let dx = 0, dy = 0; const sp = 700 * rdt, sh = keys.has('shift');
  const up = keys.has('w') || keys.has('arrowup'), dn = keys.has('s') || keys.has('arrowdown'), lf = keys.has('a') || keys.has('arrowleft'), rt = keys.has('d') || keys.has('arrowright');
  if (sh) {
    if (up || dn) orbitAround(null, 0, ((up ? 1 : 0) - (dn ? 1 : 0)) * rdt * 0.8);
    if (lf || rt) orbitAround({ x: UI.cam.x, y: UI.cam.y }, ((lf ? 1 : 0) - (rt ? 1 : 0)) * rdt * 1.2, 0);
  } else {
    if (up) dy += sp; if (dn) dy -= sp; if (lf) dx += sp; if (rt) dx -= sp;
    if (dx || dy) panBy(dx, dy);
  }
  if (keys.has('q')) orbitAround({ x: UI.cam.x, y: UI.cam.y }, rdt * 1.2, 0); if (keys.has('e')) orbitAround({ x: UI.cam.x, y: UI.cam.y }, -rdt * 1.2, 0);
  if (keys.has('z')) orbitAround(null, 0, -rdt * 0.7); if (keys.has('x')) orbitAround(null, 0, rdt * 0.7);
  if (keys.has('pageup')) zoomAt(VWp / 2, VHp / 2, Math.exp(-rdt * 1.6)); if (keys.has('pagedown')) zoomAt(VWp / 2, VHp / 2, Math.exp(rdt * 1.6));
}

// ---- compass, scale bar and cursor readout ----
function updateNavUI() {
  const nd = $('#needle'); if (nd) { const a = ((-UI.cam.yaw + northRad()) * DEG).toFixed(1); if (nd.dataset.a !== a) { nd.style.transform = `rotate(${a}deg)`; nd.dataset.a = a; } }
  const tb = $('#nTilt'); if (tb) { const top = UI.cam.pitch > 1.2; if (tb.dataset.top !== String(top)) { tb.dataset.top = String(top); tb.textContent = top ? '3D' : '2D'; tb.title = top ? 'Tilt into 3D (U)' : 'Look straight down (U)'; } }
  // scale bar at the centre of the view
  const sb = $('#scale'); if (sb && R.cam) {
    const a = rayPlane(VWp / 2 - 50, VHp * 0.62, UI.cam.h), b = rayPlane(VWp / 2 + 50, VHp * 0.62, UI.cam.h);
    if (a && b) {
      const mpp = hyp(b.x - a.x, b.y - a.y) / 100, steps = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
      let m = steps[0]; for (const s of steps) if (s / mpp <= 120) m = s;
      const w = Math.round(m / mpp), txt = m >= 1000 ? m / 1000 + ' km' : m + ' m';
      if (sb.dataset.t !== txt + w) { sb.dataset.t = txt + w; sb.querySelector('i').style.width = w + 'px'; sb.querySelector('span').textContent = txt; }
    }
  }
  const st = $('#cursorInfo'); if (st) {
    const g = UI.mouse.w; let s = '';
    if (g && !UI.pan) { const sl = slopeAt(g.x, g.y), d = sl < 14 ? 0 : sl < 22 ? 1 : sl < 31 ? 2 : sl < 45 ? 3 : 4; s = `${Math.round(hAt(g.x, g.y)).toLocaleString('en-US')} m · ${Math.round(sl)}° ${d < 4 ? DIFF[d].short.toLowerCase() + ' pitch' : 'cliff'}`; }
    const eye = 'Eye ' + (camAltitude() >= 10000 ? (camAltitude() / 1000).toFixed(1) + ' km' : Math.round(camAltitude()).toLocaleString('en-US') + ' m');
    const txt = s ? s + '<em>' + eye + '</em>' : eye;
    if (st.dataset.t !== txt) { st.dataset.t = txt; st.innerHTML = txt; }
  }
}
function bindNav() {
  const comp = $('#compass');
  let cd = null;
  comp.addEventListener('pointerdown', e => { e.stopPropagation(); comp.setPointerCapture(e.pointerId); const r = comp.getBoundingClientRect(); cd = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, a: null, moved: 0 }; });
  comp.addEventListener('pointermove', e => {
    if (!cd) return; const a = Math.atan2(e.clientX - cd.cx, -(e.clientY - cd.cy));
    if (cd.a !== null) { const d = wrapPI(a - cd.a); cd.moved += Math.abs(d); orbitAround({ x: UI.cam.x, y: UI.cam.y }, -d, 0); }
    cd.a = a;
  });
  comp.addEventListener('pointerup', () => { if (cd && cd.moved < 0.05) { flyNorth(); sfx('click'); } cd = null; });
  $('#nTilt').onclick = () => { toggleTilt(); sfx('click'); };
  $('#nIn').onclick = () => { zoomSmooth(VWp / 2, VHp / 2, -0.7); sfx('click'); };
  $('#nOut').onclick = () => { zoomSmooth(VWp / 2, VHp / 2, 0.7); sfx('click'); };
  $('#nHome').onclick = () => { cameraHome(true); sfx('click'); };
}

// ---------- named peaks ----------
let PEAKS = [];
const PEAK_NAMES = ['Raven Peak', 'Mount Alder', 'The Horn', 'Granite Dome', 'Sentinel', 'Ptarmigan Peak', 'Larkspur', 'Old Baldy', 'Watchtower', 'Silvertip', 'Corniche', 'Kestrel Knob', 'Hoarfrost', 'Twin Spires', 'Lookout Point'];
function findPeaks(seed) {
  const R2 = mulberry32(seed * 7 + 3), names = PEAK_NAMES.slice().sort(() => R2() - 0.5);
  const S = 4, cand = [];
  for (let j = S * 2; j < VH - S * 2; j += S) for (let i = S * 2; i < VW - S * 2; i += S) {
    const h = HT[j * VW + i]; let top = true;
    for (let dj = -40; dj <= 40 && top; dj += 4) for (let di = -40; di <= 40; di += 4) { if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= VW || jj >= VH) continue; if (HT[jj * VW + ii] > h) { top = false; break; } }
    if (top) cand.push({ x: i * HC, y: j * HC, z: h });
  }
  cand.sort((a, b) => b.z - a.z);
  const out = [];
  for (const c of cand) {
    if (out.some(p => hyp(p.x - c.x, p.y - c.y) < 420)) continue;
    if (c.z < H0 + (H1 - H0) * 0.32) continue;
    out.push(c); if (out.length >= 6) break;
  }
  if (SITE) out.forEach((p, i) => p.name = i === 0 && SITE.summit && Math.abs(p.z - SITE.summit[1]) < 30 ? SITE.summit[0] : 'Point ' + Math.round(p.z).toLocaleString('en-US'));
  else out.forEach((p, i) => p.name = names[i % names.length]);
  PEAKS = out;
}
function flyToPeak(p) {
  // look at the summit from the resort side, a little above it
  flyCam({ x: p.x, y: p.y + 80, dist: 1300, pitch: 0.36, yaw: 0 });
}

// ---------- fly-to search ----------
function searchItems() {
  const out = [];
  for (const p of PEAKS) out.push({ k: 'peak', name: p.name, sub: Math.round(p.z).toLocaleString('en-US') + ' m summit', go: () => flyToPeak(p) });
  for (const L of allLifts()) out.push({ k: 'lift', name: L.name, sub: L.T.name + (L.built ? '' : ' · building'), go: () => { selectObj(L); flyTo(L); } });
  for (const t of allTrails()) out.push({ k: 'trail', d: t.diff, name: t.name, sub: DIFF[t.diff].short + ' · ' + fmtDist(t.len), go: () => { selectObj(t); flyTo(t); } });
  for (const b of allBlds()) if (b.type !== 'snowgun') out.push({ k: 'bld', name: b.name, sub: BLD_TYPES[b.type].name, go: () => { selectObj(b); flyTo(b); } });
  return out;
}
function bindSearch() {
  const box = $('#search'), inp = $('#q'), list = $('#qList');
  let items = [], sel = 0;
  const icon = it => it.k === 'peak' ? '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 14 L6 4 L9 9 L11 6 L15 14Z" fill="currentColor"/></svg>' : it.k === 'trail' ? diffBadge(it.d, 13) : it.k === 'lift' ? '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M1 4 L15 1 M8 2.5 V7 M4 7 h8 v3 h-8z" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>' : '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M2 8 L8 3 L14 8 V14 H2Z" fill="currentColor"/></svg>';
  const draw = () => {
    const q = inp.value.trim().toLowerCase();
    items = searchItems().filter(it => !q || it.name.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q)).slice(0, 9);
    sel = clamp(sel, 0, Math.max(0, items.length - 1));
    list.innerHTML = items.length ? items.map((it, i) => `<button data-i="${i}" class="${i === sel ? 'on' : ''}"><span class="qi">${icon(it)}</span><span><b>${esc(it.name)}</b><small>${esc(it.sub)}</small></span></button>`).join('') : '<p>No match</p>';
    list.querySelectorAll('button').forEach(b => b.onpointerdown = e => { e.preventDefault(); go(items[+b.dataset.i]); });
  };
  const go = it => { if (!it) return; it.go(); inp.value = ''; inp.blur(); box.classList.remove('open'); sfx('click'); };
  inp.onfocus = () => { box.classList.add('open'); sel = 0; draw(); };
  inp.onblur = () => setTimeout(() => box.classList.remove('open'), 120);
  inp.oninput = () => { sel = 0; draw(); };
  inp.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') { sel++; draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel--; draw(); e.preventDefault(); }
    else if (e.key === 'Enter') go(items[sel]); else if (e.key === 'Escape') inp.blur();
  };
  $('#qBtn').onclick = () => inp.focus();
}
