// ---------- lift designer: a side profile of the line, like a lift engineer's drawing ----------
// Used twice: right after both stations are placed (a draft you shape before building it),
// and for "Edit towers" on a lift that already exists.
const CLEAR_MIN = 0.6, TOWER_H = [5, 40], TRAM_H = [12, 75];
const towerHR = L => L.T.tram ? TRAM_H : TOWER_H;
function liftEdited(L) { computeLift(L); L.gv = (L.gv || 0) + 1; if (L.draft) R.prevKey = null; else refreshObj(L); }

// sampled cable and chair path along the line; d = horizontal distance from the bottom station
function liftProfile(L) {
  const P = { d: [], g: [], c: [], k: [], spans: [], lowest: 1e9, lowD: 0, maxSpan: 0, steep: 0 }, DROP = hangOf(L.T);
  const n = Math.max(40, Math.min(400, Math.round(L.len2d / 4)));
  for (let i = 0; i <= n; i++) { const d = L.len2d * i / n; P.d.push(d); P.g.push(hAt(L.x0 + L.ux * d, L.y0 + L.uy * d)); }
  // the cable between supports, sagging under the chairs
  const cp = L.cp;
  for (let i = 0; i < cp.length - 1; i++) {
    const a = cp[i], b = cp[i + 1], da = a.t * L.len2d, db = b.t * L.len2d, span = db - da;
    P.spans.push({ da, db, span, ang: Math.atan2(b.z - a.z, span) * DEG });
    P.maxSpan = Math.max(P.maxSpan, span); P.steep = Math.max(P.steep, Math.atan2(b.z - a.z, span) * DEG);
    const m = Math.max(4, Math.ceil(span / 6));
    for (let s = i ? 1 : 0; s <= m; s++) {
      const u = s / m, d = da + span * u, cz = a.z + (b.z - a.z) * u - Math.sin(u * PI) * sagOf(L.T, span);
      const gz = hAt(L.x0 + L.ux * d, L.y0 + L.uy * d), cl = cz - DROP - gz;
      P.c.push([d, cz]); P.k.push([d, cz - DROP, cl]);
      if (s > 0 && s < m && cl < P.lowest) { P.lowest = cl; P.lowD = d; }
    }
  }
  return P;
}

function liftDesignHTML(L) {
  const T = L.T, draft = !!L.draft;
  const types = Object.entries(LIFT_TYPES).filter(([k, t]) => !t.surface);
  return `<h3>${draft ? 'Design your ' + esc(T.name.toLowerCase()) : esc(L.name) + ' · towers'}</h3>
  ${draft ? `<div class="seg ltypes">${types.map(([k, t]) => `<button data-dlt="${k}" class="${L.type === k ? 'on' : ''}">${esc(t.short || t.name)}</button>`).join('')}</div>` : ''}
  <div class="lpwrap"><canvas id="lp" class="lprof" aria-label="Side profile of the lift line"></canvas><div class="lpkey"><span><i class="kc"></i>Cable</span><span><i class="kk"></i>${T.cabin ? 'Cabins' : 'Chairs'}</span><span><i class="kt"></i>Tower, drag to move or resize</span></div></div>
  <div id="lpMsg"></div>
  <div class="lpstats" id="lpStats"></div>
  <div class="seg"><button id="tAdd">Add tower</button><button id="tDel" ${UI.towerSel >= 0 ? '' : 'disabled'}>Remove tower</button><button id="tAuto">Auto-place</button></div>
  <div class="row">${draft ? '<button class="btn pri" id="tBuild">Build this lift</button><button class="btn" id="tBack">Back</button>' : '<button class="btn pri" id="tDone">Done</button>'}</div>`;
}
function liftDesignStats(L) {
  const P = L._prof || (L._prof = liftProfile(L)), T = L.T;
  const fmtT = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
  const sel = UI.towerSel >= 0 ? L.man[UI.towerSel] : null;
  const ex = T.belt ? 0.4 : liftExposure(L), exL = ex < 0.8 ? 'Sheltered' : ex < 1.05 ? 'Moderate' : 'Exposed', holdAt = kmh((WIND_TOL[L.type] || 99) / (ex * 1.25));
  $('#lpStats').innerHTML = `<span>Length<b>${fmtDist(L.len)}</b></span><span>Vertical<b>${Math.round(L.vert)} m</b></span><span>Average grade<b>${Math.round(L.vert / L.len2d * 100)}%</b></span>
  <span>Ride<b>${fmtT(L.rideTime)}</b></span><span>Towers<b>${L.towers.length}</b></span><span>Longest span<b>${Math.round(P.maxSpan)} m</b></span>
  <span>Lowest ${T.cabin ? 'cabin' : 'chair'}<b class="${P.lowest < CLEAR_MIN ? 'bad' : P.lowest < 2 ? 'warn' : ''}">${P.lowest > 1e8 ? '-' : P.lowest.toFixed(1) + ' m'}</b></span><span>Capacity<b>${liftCap(L).toLocaleString("en-US")}/h</b></span>
  ${sel ? `<span>Tower ${UI.towerSel + 1}<b>${Math.round(sel.h)} m tall</b></span>` : `<span>Wind exposure<b class="${ex > 1.05 ? 'warn' : ''}">${exL}</b></span>`}`;
  const low = (L.low || []).length;
  $('#lpMsg').innerHTML = low ? `<div class="warnbox">${T.cabin ? 'Cabins' : 'Chairs'} would drag through the snow in ${low} spot${low > 1 ? 's' : ''} (red). Raise a tower nearby, or add one.</div>`
    : P.maxSpan > (T.tram ? 2200 : 420) ? `<div class="warnbox">A ${Math.round(P.maxSpan)} m span is very long. It will work, but the cable swings in the wind.</div>`
    : `<div class="okbox">${T.cabin ? 'Cabins' : 'Chairs'} clear the ground everywhere.</div>`;
  if (!T.belt) $('#lpMsg').innerHTML += `<div class="lpwind">${ex > 1.05 ? 'The top station sits high and open: expect wind holds' : ex < 0.8 ? 'Low and sheltered: it keeps running in most wind' : 'Partly exposed: it may stop'} when the wind blows over about ${holdAt} km/h.${T.tram ? ' Tram cabins are heavy and ride out stronger gusts than chairs or gondolas.' : T.cabin ? ' Gondola cabins catch the wind more than chairs.' : ''}</div>`;
}
function drawLiftProfile(L) {
  const cv2 = $('#lp'); if (!cv2) return;
  const P = L._prof = liftProfile(L), T = L.T;
  const W = cv2.clientWidth || 400, H = cv2.clientHeight || 190, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv2.width !== Math.round(W * dpr)) { cv2.width = Math.round(W * dpr); cv2.height = Math.round(H * dpr); }
  const g = cv2.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  let zlo = 1e9, zhi = -1e9;
  for (const z of P.g) { zlo = Math.min(zlo, z); zhi = Math.max(zhi, z); }
  for (const [, z] of P.c) zhi = Math.max(zhi, z);
  const pl = 34, pr = 10, pt = 12, pb = 20, w = W - pl - pr, h = H - pt - pb;
  // true scale where it fits, exaggerated up to 2.5x on gentle lines so the shape reads
  const sx = w / L.len2d, zr = Math.max(20, zhi - zlo), ex = clamp(h / (zr * sx), 1, 2.5), sy = Math.min(sx * ex, h / zr);
  const z0 = zlo - (h / sy - zr) * 0.5 + 0;
  const X = d => pl + d * sx, Y = z => pt + h - (z - z0) * sy;
  L._pmap = { X, Y, sx, sy, z0, pl, pt, h, W, H };
  // grid: every 100 m of height
  g.font = '600 10px Barlow,system-ui,sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
  const step = zr > 700 ? 200 : zr > 300 ? 100 : 50;
  for (let z = Math.ceil(z0 / step) * step; Y(z) > pt - 2; z += step) { const y = Y(z); g.strokeStyle = 'rgba(21,25,29,.08)'; g.lineWidth = 1; g.beginPath(); g.moveTo(pl, y); g.lineTo(W - pr, y); g.stroke(); g.fillStyle = 'rgba(21,25,29,.5)'; g.fillText(z.toLocaleString('en-US'), pl - 4, y); }
  // ground: snow over a darker edge
  g.beginPath(); g.moveTo(X(0), H); P.d.forEach((d, i) => g.lineTo(X(d), Y(P.g[i]))); g.lineTo(X(L.len2d), H); g.closePath();
  const gr = g.createLinearGradient(0, pt, 0, H); gr.addColorStop(0, '#f4f7fb'); gr.addColorStop(1, '#d8e0ea'); g.fillStyle = gr; g.fill();
  g.strokeStyle = '#7d8b99'; g.lineWidth = 1.4; g.beginPath(); P.d.forEach((d, i) => i ? g.lineTo(X(d), Y(P.g[i])) : g.moveTo(X(d), Y(P.g[i]))); g.stroke();
  // trees along the line, so you can see what gets cleared
  g.fillStyle = 'rgba(42,90,64,.55)';
  for (let i = 0; i < P.d.length; i += 2) { const d = P.d[i], x = L.x0 + L.ux * d, y = L.y0 + L.uy * d; if (forestAt(x, y) > 0.35 && !L.built) { const gx = X(d), gy = Y(P.g[i]); g.beginPath(); g.moveTo(gx, gy - 9); g.lineTo(gx + 2.6, gy); g.lineTo(gx - 2.6, gy); g.fill(); } }
  // chair path, red where it drags
  for (let i = 1; i < P.k.length; i++) { const a = P.k[i - 1], b = P.k[i]; g.strokeStyle = Math.min(a[2], b[2]) < CLEAR_MIN ? '#d7263d' : 'rgba(29,99,214,.55)'; g.lineWidth = Math.min(a[2], b[2]) < CLEAR_MIN ? 3 : 1.6; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); }
  g.setLineDash([]);
  // cable
  g.strokeStyle = '#15191d'; g.lineWidth = 1.6; g.beginPath(); P.c.forEach(([d, z], i) => i ? g.lineTo(X(d), Y(z)) : g.moveTo(X(d), Y(z))); g.stroke();
  // terminals
  for (const [d, z] of [[0, L.z0], [L.len2d, L.z1]]) { g.fillStyle = '#4a5560'; g.fillRect(X(d) - 5, Y(z) - (T.cabin ? 12 : 8), 10, T.cabin ? 12 : 8); }
  // towers with grab handles
  L.towers.forEach((tw, i) => {
    const d = tw.t * L.len2d, top = tw.g + (tw.h || T.towerH), x = X(d), sel = i === UI.towerSel, hov = i === UI.towerPHov;
    g.strokeStyle = sel ? '#e0a100' : '#3b4650'; g.lineWidth = sel ? 3 : 2; g.beginPath(); g.moveTo(x, Y(tw.g)); g.lineTo(x, Y(top)); g.stroke();
    g.fillStyle = sel ? '#ffcc33' : hov ? '#9be3ff' : '#fff'; g.strokeStyle = sel ? '#b07d00' : '#3b4650'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(x, Y(top), sel || hov ? 6 : 4.5, 0, PI * 2); g.fill(); g.stroke();
    if (sel || hov) { g.fillStyle = '#15191d'; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText(`${Math.round(tw.h || T.towerH)} m`, x, Y(top) - 8); }
  });
  // distance axis
  g.fillStyle = 'rgba(21,25,29,.5)'; g.textAlign = 'center'; g.textBaseline = 'top';
  const ds = L.len2d > 1500 ? 500 : L.len2d > 600 ? 200 : 100;
  for (let d = 0; d <= L.len2d; d += ds) g.fillText(d ? fmtDist(d) : '0', clamp(X(d), pl + 8, W - pr - 14), H - pb + 5);
  liftDesignStats(L);
}
function bindLiftDesign(L) {
  const cv2 = $('#lp'); if (!cv2) return;
  const f = $('#fly');
  f.querySelectorAll('[data-dlt]').forEach(b => b.onclick = () => { sfx('click'); draftSetType(b.dataset.dlt); });
  $('#tAdd').onclick = () => towerAutoAdd(L);
  $('#tDel').onclick = () => towerRemove(L, UI.towerSel);
  $('#tAuto').onclick = () => { delete L.man; computeLift(L); L.man = L.towers.map(t => ({ t: t.t, h: t.h || L.T.towerH })); UI.towerSel = -1; towerChanged(L); };
  if ($('#tBuild')) $('#tBuild').onclick = () => buildDraft();
  if ($('#tBack')) $('#tBack').onclick = () => cancelDraft();
  if ($('#tDone')) $('#tDone').onclick = () => setTool('select');
  const pos = e => { const r = cv2.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const hit = (x, y) => { const M = L._pmap; if (!M) return -1; let bi = -1, bd = 13; L.towers.forEach((tw, i) => { const dd = hyp(M.X(tw.t * L.len2d) - x, M.Y(tw.g + (tw.h || L.T.towerH)) - y); if (dd < bd) { bd = dd; bi = i; } }); return bi; };
  let drag = null;
  cv2.onpointerdown = e => {
    e.preventDefault(); cv2.setPointerCapture(e.pointerId);
    const [x, y] = pos(e), i = hit(x, y);
    if (i >= 0) { UI.towerSel = i; drag = { i, moved: false, x, y }; drawLiftProfile(L); return; }
    drag = { i: -1, x, y };
  };
  cv2.onpointermove = e => {
    const [x, y] = pos(e), M = L._pmap; if (!M) return;
    if (!drag) { const h = hit(x, y); if (h !== UI.towerPHov) { UI.towerPHov = h; cv2.style.cursor = h >= 0 ? 'grab' : 'copy'; drawLiftProfile(L); } return; }
    if (drag.i < 0) return;
    if (!drag.moved && hyp(x - drag.x, y - drag.y) < 3) return;
    drag.moved = true; cv2.style.cursor = 'grabbing';
    const M2 = L.man, i = drag.i, lo = i > 0 ? M2[i - 1].t : 0, hi = i < M2.length - 1 ? M2[i + 1].t : 1, gap = 12 / L.len2d;
    const t = clamp((x - M.pl) / M.sx / L.len2d, lo + gap, hi - gap), gz = hAt(L.x0 + L.ux * t * L.len2d, L.y0 + L.uy * t * L.len2d);
    const z = M.z0 + (M.pt + M.h - y) / M.sy;
    M2[i].t = t; M2[i].h = clamp(Math.round((z - gz) * 2) / 2, towerHR(L)[0], towerHR(L)[1]);
    liftEdited(L); drawLiftProfile(L);
  };
  cv2.onpointerup = e => {
    const d = drag; drag = null; cv2.style.cursor = '';
    if (!d) return;
    if (d.i >= 0) { if (d.moved) { sfx('click'); towerChanged(L); } else renderFly(); return; }
    // a click on open sky above the line adds a tower there
    const M = L._pmap, [x] = pos(e); if (!M) return;
    const t = (x - M.pl) / M.sx / L.len2d;
    if (t > 0.03 && t < 0.97) towerAddAt(L, t);
  };
  cv2.onpointerleave = () => { if (!drag && UI.towerPHov >= 0) { UI.towerPHov = -1; drawLiftProfile(L); } };
  requestAnimationFrame(() => drawLiftProfile(L));
}

// ---------- drafts: a lift you are still designing ----------
function startLiftDraft(r) {
  const L = { draft: true, kind: 'lift', id: -1, name: 'New lift', type: UI.liftType, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, trips: [], queue: [], built: false };
  computeLift(L); L.man = L.towers.map(t => ({ t: t.t, h: t.h || L.T.towerH })); computeLift(L);
  if (L.T.surface) { doBuildLift(r); return; } // tows and carpets follow the ground: nothing to design
  UI.draftR = r; setTool('towers'); UI.editLift = L; UI.towerSel = -1; UI.towerPHov = -1;
  renderFly(); updateHint(); R.prevKey = null; sfx('click');
}
function draftSetType(k) {
  const L = UI.editLift; if (!L || !L.draft) return;
  const r = liftCheck(k, L.x0, L.y0, L.x1, L.y1);
  if (!r.ok) { toast(r.msg, 'bad'); sfx('error'); return; }
  if (LIFT_TYPES[k].surface) return;
  UI.liftType = k; L.type = k; delete L.man; computeLift(L); L.man = L.towers.map(t => ({ t: t.t, h: t.h || L.T.towerH }));
  UI.draftR = r; UI.towerSel = -1; liftEdited(L); renderFly(); updateHint();
}
function buildDraft() {
  const D = UI.editLift; if (!D || !D.draft) return;
  const r = liftCheck(D.type, D.x0, D.y0, D.x1, D.y1);
  if (!r.ok) { toast(r.msg, 'bad'); sfx('error'); return; }
  const man = D.man.map(m => ({ t: m.t, h: m.h }));
  UI.editLift = null; UI.liftType = D.type;
  setTool('lift');
  doBuildLift(r);
  const L = G.projects[G.projects.length - 1];
  if (L && L.kind === 'lift') { L.man = man; computeLift(L); L.work = projWork(L); L.prog = L.done / L.work; L.gv = (L.gv || 0) + 1; refreshObj(L); }
}
function cancelDraft() { UI.editLift = null; UI.draftR = null; setTool('lift'); sfx('click'); }
