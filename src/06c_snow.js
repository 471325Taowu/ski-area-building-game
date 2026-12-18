// ---------- new snow, powder days and avalanche control ----------
// Snow that falls builds up on the mountain. Runs left ungroomed turn to fresh powder. In a storm, steep runs in
// open avalanche terrain close; once it eases, ski patrol works through them with explosives, sets off small slides
// and opens each one to untracked snow. A Ski Patrol HQ makes the work go faster.
const SNOW = { fresh: 0, since: 0, work: null, slides: [], warned: -1e9, storm: false };
function snowReset() { SNOW.fresh = 0; SNOW.since = 0; SNOW.work = null; SNOW.slides.length = 0; SNOW.storm = false; }
// avalanche terrain: black runs and steeper whose steep pitch lies in the open, above the trees or in a big clearing
function trailAvy(t) {
  if (t._avyK === t.len) return t._avy;
  let open = 0, n = 0;
  for (let i = 0; i < t.pts.length; i += 2) { n++; if (t.h[i] > TL - 40) open++; }
  t._avyK = t.len; t._avy = t.diff >= 2 && t.p90 >= 28 && open / Math.max(1, n) >= 0.25;
  return t._avy;
}
const freshCm = () => Math.round(SNOW.fresh);
function patrolCount() { return G.blds.filter(b => b.type === 'patrol').length; }
function avyClosedList() { return G.trails.filter(t => t.avyClosed); }
function snowUpdate(dt) {
  if (!dt || !G.trails) return;
  const c = WX.cur, falling = c.snow * (c.cover > 0.8 ? 1 : 0.55);
  // about 30 cm in a three-minute storm; between storms it settles and gets skied off
  if (falling > 0.12) SNOW.fresh += falling * 0.17 * dt;
  else SNOW.fresh = Math.max(0, SNOW.fresh - dt * (0.01 + SNOW.fresh * 0.0006));
  SNOW.since = Math.min(SNOW.since, SNOW.fresh);
  // every 8 cm of new snow resets the ungroomed runs to untracked powder
  if (SNOW.fresh - SNOW.since >= 8) {
    SNOW.since = SNOW.fresh;
    for (const t of G.trails) if ((!t.groom || t.diff >= 2) && !t.avyClosed) { t.state = 'powder'; t.runsToday = 0; }
  }
  // storm: heavy snow piling up, or wind loading new snow onto the lee slopes
  const storm = (c.snow > 0.55 && SNOW.fresh > 12) || (c.wind > 11 && SNOW.fresh > 8);
  if (storm) {
    let closed = 0;
    for (const t of G.trails) if (!t.avyClosed && trailAvy(t)) { t.avyClosed = true; t.closedSnow = true; closed++; if (SNOW.work && SNOW.work.t === t) SNOW.work = null; }
    if (closed) {
      const now = performance.now() / 1000; if (!UI.preview && now - SNOW.warned > 60) { SNOW.warned = now; toast(`<b>Avalanche danger.</b> ${closed} steep run${closed > 1 ? 's are' : ' is'} closed until ski patrol has done control work.`, 'bad', 6000); }
    }
  }
  SNOW.storm = storm;
  // patrol: once the snow eases, clear the closed runs one at a time, highest first
  if (!storm && c.snow < 0.4) {
    if (!SNOW.work) {
      const t = avyClosedList().sort((a, b) => b.h[0] - a.h[0])[0];
      if (t) SNOW.work = { t, left: 26 / (1 + patrolCount() * 0.8) + 6, shot: false };
    }
    const w = SNOW.work;
    if (w) {
      if (!G.trails.includes(w.t)) SNOW.work = null;
      else {
        w.left -= dt;
        if (w.left <= 4 && !w.shot) { w.shot = true; avyBlast(w.t); }
        if (w.left <= 0) {
          const t = w.t; t.avyClosed = false; t.closedSnow = false; t.state = 'powder'; t.runsToday = 0; SNOW.work = null;
          if (!UI.preview) toast(`Ski patrol has opened <b>${esc(t.name)}</b>: ${freshCm()} cm of untracked powder.`, 'good', 4500);
        }
      }
    }
  }
  updSlides(dt);
}
// the charge goes off near the top of the steep pitch and a slab runs down the fall line
function avyBlast(t) {
  const i0 = Math.max(0, Math.min(t.pts.length - 1, (t.pts.findIndex((p, i) => t.h[0] - t.h[i] > 30) + 1 || 1) - 1));
  let [x, y] = t.pts[i0];
  // set it off a little to the side, in the slope above the run
  const q = t.pts[Math.min(t.pts.length - 1, i0 + 2)], dx = q[0] - x, dy = q[1] - y, dl = Math.hypot(dx, dy) || 1;
  x += -dy / dl * 22; y += dx / dl * 22;
  for (let k = 0; k < 40 && parts.length < PMAX; k++) { const a = rnd() * PI * 2, s = rr(4, 16); parts.push({ x, y, z: hAt(x, y) + 1, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rr(6, 20), life: 0, max: rr(1.5, 3.2), k: 5 }); }
  for (let k = 0; k < 24 && parts.length < PMAX; k++) parts.push({ x: x + rr(-4, 4), y: y + rr(-4, 4), z: hAt(x, y) + 2, vx: rr(-3, 3), vy: rr(-3, 3), vz: rr(8, 18), life: 0, max: rr(2.5, 4.5), k: 4 });
  glowAt(x, y, hAt(x, y) + 4, 30, 1, 0.75, 0.4, 0.9);
  SNOW.flash = { x, y, t: 0.5 };
  sfx('boom');
  // path down the fall line
  const path = [[x, y]]; let px = x, py = y;
  for (let s = 0; s < 90; s++) {
    const e = 4, gx = hAt(px + e, py) - hAt(px - e, py), gy = hAt(px, py + e) - hAt(px, py - e), gl = Math.hypot(gx, gy);
    if (gl < 1e-3) break;
    px -= gx / gl * 6; py -= gy / gl * 6;
    if (px < 5 || py < 5 || px > WM - 5 || py > HM - 5) break;
    path.push([px, py]);
    if (s > 20 && slopeAt(px, py) < 18) break;
  }
  if (path.length > 6) { SNOW.slides.push({ path, d: 0, v: 7, w: rr(14, 26), t: 0 }); setTimeout(() => sfx('rumble'), 300); }
}
function updSlides(dt) {
  for (let i = SNOW.slides.length - 1; i >= 0; i--) {
    const s = SNOW.slides[i]; s.t += dt;
    const k = Math.min(s.path.length - 1, Math.floor(s.d / 6)), [x, y] = s.path[k], sl = slopeAt(x, y);
    s.v = clamp(s.v + (Math.sin(sl / DEG) * 9.8 * 0.6 - 0.04 * s.v * s.v) * dt, 0, 30);
    s.d += s.v * dt;
    if (s.d >= (s.path.length - 1) * 6 || (s.t > 3 && s.v < 1.5)) { SNOW.slides.splice(i, 1); continue; }
    // the powder cloud boils up at the front; debris settles behind it
    s.acc = (s.acc || 0) + dt * (22 + s.v * 5); const n = Math.min(40, Math.floor(s.acc)); s.acc -= n;
    for (let j = 0; j < n && parts.length < PMAX; j++) {
      const a = rr(-1, 1) * s.w * (0.5 + s.d / 400);
      const nx = s.path[Math.min(s.path.length - 1, k + 1)], ux = nx[0] - x, uy = nx[1] - y, ul = Math.hypot(ux, uy) || 1;
      const qx = x - uy / ul * a, qy = y + ux / ul * a;
      parts.push({ x: qx, y: qy, z: hAt(qx, qy) + rr(0, 3), vx: ux / ul * s.v * 0.6 + rr(-2, 2), vy: uy / ul * s.v * 0.6 + rr(-2, 2), vz: rr(1, 4) + s.v * 0.15, life: 0, max: rr(4, 8), k: 5 });
    }
  }
  if (SNOW.flash) { SNOW.flash.t -= dt; if (SNOW.flash.t <= 0) SNOW.flash = null; else glowAt(SNOW.flash.x, SNOW.flash.y, hAt(SNOW.flash.x, SNOW.flash.y) + 6, 60 * SNOW.flash.t, 1, 0.7, 0.35, SNOW.flash.t * 1.6); }
}
