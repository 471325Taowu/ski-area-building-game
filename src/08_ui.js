// ---------- UI ----------
const UI = {
  cam: { x: WM / 2, y: HM * 0.6, yaw: 0, pitch: 0.34, dist: 1800 }, fly: null,
  brush: { mode: 'raise', r: 40, str: 1 }, decType: 'kicker', decRot: null, editLift: null, towerSel: -1, towerHov: -1, ride: null,
  tool: 'select', liftType: 'double', bldType: 'lodge', trailW: 'normal', sel: null, hover: null, labels: 1, slopeView: false,
  mouse: { x: 0, y: 0, w: null }, liftStart: null, trailRaw: null, trailPrev: null, liftPrev: null, bldPrev: null, ptrs: new Map(), pan: null, pinch: null, inspT: 0, modal: '',
};
// ---------- camera (see 07c_cam.js) ----------
function objCenter(o) {
  if (o.kind === 'lift') return [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, clamp(o.len * 1.1, 350, 3200)];
  if (o.kind === 'trail') { const p = trailPoint(o, o.len / 2); return [p[0], p[1], clamp(o.len * 0.9, 350, 3000)]; }
  if (o.kind === 'bld') return [o.x, o.y, o.type === 'snowgun' ? 180 : 320];
  return [o.x, o.y, 160];
}
function flyTo(o) { const c = objCenter(o); centerOn(c[0], c[1], c[2]); }

// ---------- toasts, hint & tooltip ----------
function toast(html, kind = 'info', ms = 4500, action) {
  const el = document.createElement('div'); el.className = 'toast glass ' + kind; el.innerHTML = '<div>' + html + '</div>';
  if (action) { const b = document.createElement('button'); b.className = 'btn'; b.style.height = '32px'; b.textContent = action.label; b.onclick = () => { action.fn(); el.remove(); }; el.appendChild(b); }
  const box = $('#toasts'); box.prepend(el);
  while (box.children.length > (innerWidth < 700 ? 1 : 3)) box.lastChild.remove();
  setTimeout(() => { el.style.transition = 'opacity .4s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 400); }, ms);
}
function setHint(html) { const h = $('#hint'); if (!html) { h.classList.remove('show'); return; } if (h.innerHTML !== html) h.innerHTML = html; h.classList.add('show'); }
function trailFromLiftTop() { for (const L of allLifts()) for (const t of allTrails()) if (hyp(t.pts[0][0] - L.exitX, t.pts[0][1] - L.exitY) < 70) return true; return false; }
function updateHint() {
  if ($('#modal').classList.contains('show')) return setHint('');
  const t = UI.tool;
  if (t === 'lift') return setHint(UI.liftStart ? `Click <b>uphill</b> to place the top station of your ${LIFT_TYPES[UI.liftType].name}. <b>Esc</b> cancels.` : `Click to place the <b>bottom station</b> of a ${LIFT_TYPES[UI.liftType].name}. Put your first lift close to the parking lot.`);
  if (t === 'trail') {
    if (UI.trailMode === 'draw') return setHint(UI.trailRaw ? 'Keep dragging downhill. Let go to build.' : '<b>Drag downhill</b> to paint a run. Start at a lift top, finish at a lift bottom.');
    const R0 = UI.route;
    return setHint(!R0 ? 'Click where the run <b>starts</b>, usually a lift top station.' : !R0.end ? 'Click where it <b>finishes</b>: a lift bottom or another run. Click elsewhere to add a bend. <b>Backspace</b> undoes.' : '<b>Enter</b> builds the run. Drag the dots to reshape it. <b>Esc</b> discards.');
  }
  if (t === 'build') return setHint(`Click to place a <b>${BLD_TYPES[UI.bldType].name}</b>. Needs fairly flat ground.`);
  if (t === 'terrain') return setHint(`<b>Hold and paint</b> to ${BRUSHES[UI.brush.mode][1].toLowerCase()}. <b>[</b> <b>]</b> change brush size. Lifts and trails follow the new ground.`);
  if (t === 'decor') return setHint(`Click to place a <b>${DECOR[UI.decType].name}</b>. <b>R</b> rotates${DECOR[UI.decType].cat === 'park' ? '; park features face downhill on their own' : ''}.`);
  if (t === 'towers' && UI.editLift && UI.editLift.draft) return setHint(`Shape your lift: drag towers in the profile or on the mountain, click above the line to add one. <b>Enter</b> builds it, <b>Esc</b> goes back.`);
  if (t === 'towers' && UI.editLift) return setHint(`Editing <b>${esc(UI.editLift.name)}</b>: drag a tower along the line, scroll over it to change its height, click the cable to add one. <b>Del</b> removes, <b>Esc</b> finishes.`);
  if (t === 'ski') return setHint('Click anywhere on the slopes to <b>drop in</b> and ski. Steer with ← → or A/D.');
  if (t === 'bulldoze') return setHint('Click a lift, trail or building to <b>remove</b> it (40% back), or a construction site to <b>cancel</b> it.');
  if (followSkier) return setHint(`Following <b>${esc(followSkier.name)}</b>. Drag the map or press <b>Esc</b> to stop.`);
  if (UI.preview) return setHint('');
  if (!allLifts().length) return setHint('Pick <b>Lifts</b>, click near the parking lot for the bottom station, then up the slope for the top.');
  if (!trailFromLiftTop()) return setHint('Now pick <b>Trails</b>, click your lift\'s top station, then its bottom station. Or select the lift and press <b>Plan runs</b>.');
  if (!skiers.length && G.forecast && G.forecast.why === 'noaccess') return setHint('No guests yet: they need a lift that starts near the parking lot, and a green, blue or black run back down to it.');
  if (!G.skied) return setHint('Try it yourself: pick <b>Ski</b> and click anywhere on the slopes, or select a trail and press <b>Ski it</b>.');
  return setHint('');
}
function setTip(html, x, y) {
  const el = $('#tip');
  if (!html) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
  if (el._h !== html) { el.innerHTML = html; el._h = html; }
  el.style.display = 'block';
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.transform = `translate(${Math.round(clamp(x, 6, VWp - w - 6))}px,${Math.round(clamp(y, 64, VHp - h - 6))}px)`;
}

// ---------- tools ----------
function setTool(t) {
  if (stroke) brushEnd();
  if (UI.tool === 'towers' && t !== 'towers') { const L = UI.editLift; UI.editLift = null; UI.draftR = null; if (L && !L.draft && (L.low || []).length) toast(`<b>${esc(L.name)}</b>: the cable still scrapes the ground in ${L.low.length} spot${L.low.length > 1 ? 's' : ''}.`, 'bad'); }
  if (t !== 'trail') UI.route = null; UI.tool = t; UI.liftStart = null; UI.trailRaw = null; UI.trailPrev = null; UI.liftPrev = null; UI.bldPrev = null;
  UI.slopeView = t === 'trail' ? UI.slopeAuto !== false : false;
  document.querySelectorAll('.tool[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  document.body.className = 't-' + t + (isBuilder() ? ' builder' : '') + (UI.ride ? ' riding' : '');
  cv.style.cursor = t === 'select' || t === 'towers' ? 'default' : t === 'bulldoze' ? 'not-allowed' : t === 'terrain' ? 'none' : 'crosshair';
  renderFly(); updateHint();
  if (t !== 'select') selectObj(null);
}
function renderFly() {
  const f = $('#fly'); const t = UI.tool;
  if (t === 'lift') {
    f.innerHTML = '<h3>Lifts</h3>' + Object.entries(LIFT_TYPES).map(([k, T]) => `<button class="card ${UI.liftType === k ? 'on' : ''}" data-lt="${k}"><span class="ic">${ICONS[k]}</span><span><b>${T.name}</b><small>${T.desc}<br>${T.cap.toLocaleString()} riders/h · up to ${fmtDist(T.maxL)}</small></span><span class="pr">${isBuilder() ? '' : fmtMoney(T.base) + '+'}</span></button>`).join('') + '<p class="flynote">Click the bottom station, then the top. You then shape the line on a side profile: move towers, change their height and check the chairs clear the snow, before crews clear the line, pour footings, fly in towers by helicopter and string the cable.</p>';
    f.querySelectorAll('[data-lt]').forEach(b => b.onclick = () => { UI.liftType = b.dataset.lt; UI.liftStart = null; renderFly(); updateHint(); sfx('click'); });
  } else if (t === 'build') {
    f.innerHTML = '<h3>Buildings</h3>' + Object.entries(BLD_TYPES).filter(([k]) => k !== 'snowgun' && k !== 'garage').map(([k, T]) => `<button class="card ${UI.bldType === k ? 'on' : ''}" data-bt="${k}"><span class="ic">${ICONS[k]}</span><span><b>${T.name}</b><small>${T.desc}</small></span><span class="pr">${isBuilder() ? '' : fmtMoney(T.cost)}</span></button>`).join('');
    f.querySelectorAll('[data-bt]').forEach(b => b.onclick = () => { UI.bldType = b.dataset.bt; renderFly(); updateHint(); sfx('click'); });
  } else if (t === 'trail') {
    f.innerHTML = trailFly(); bindTrailFly(f);
  } else if (t === 'terrain') {
    const B = UI.brush;
    f.innerHTML = `<h3>Terrain</h3><div class="brushes">${Object.entries(BRUSHES).map(([k, v]) => `<button data-bm="${k}" class="${B.mode === k ? 'on' : ''}">${v[0]}<small>${v[1]}</small></button>`).join('')}</div>
    <label class="sl">Size<input type="range" id="bR" min="10" max="140" step="5" value="${B.r}"><b id="bRv">${B.r} m</b></label>
    <label class="sl">Strength<input type="range" id="bS" min="0.2" max="2.5" step="0.1" value="${B.str}"></label>
    <div class="seg"><button id="slopeTg" class="${UI.slopeView ? 'on' : ''}">Slope colours ${UI.slopeView ? 'on' : 'off'}</button></div>
    <p class="flynote">Buildings and lift stations stay put. Lifts and trails nearby re-fit to the new ground when you let go, and their ratings update.</p>`;
    f.querySelectorAll('[data-bm]').forEach(b => b.onclick = () => { B.mode = b.dataset.bm; renderFly(); updateHint(); sfx('click'); });
    $('#bR').oninput = e => { B.r = +e.target.value; $('#bRv').textContent = B.r + ' m'; };
    $('#bS').oninput = e => { B.str = +e.target.value; };
    $('#slopeTg').onclick = () => { UI.slopeView = !UI.slopeView; UI.slopeAuto = UI.slopeView; renderFly(); };
  } else if (t === 'decor') {
    const card = ([k, D]) => `<button data-dt="${k}" class="${UI.decType === k ? 'on' : ''}">${D.name}<small>${isBuilder() ? D.desc : fmtMoney(D.cost)}</small></button>`;
    f.innerHTML = `<h3>Terrain park</h3><div class="dcards">${Object.entries(DECOR).filter(e => e[1].cat === 'park').map(card).join('')}</div>
    <h3 style="margin-top:10px">Decorations</h3><div class="dcards">${Object.entries(DECOR).filter(e => e[1].cat === 'decor').map(card).join('')}</div>
    <div class="seg" style="margin-top:8px"><button id="dRotL">${IC_ROT(-1)} Rotate</button><button id="dRotA" class="${UI.decRot === null ? 'on' : ''}">${DECOR[UI.decType].cat === 'park' ? 'Face downhill' : 'Default'}</button><button id="dRotR">Rotate ${IC_ROT(1)}</button></div>
    <p class="flynote">Park features on a trail make it more fun for freestylers. Light towers glow at night.</p>`;
    f.querySelectorAll('[data-dt]').forEach(b => b.onclick = () => { UI.decType = b.dataset.dt; UI.decRot = null; renderFly(); updateHint(); sfx('click'); });
    $('#dRotL').onclick = () => rotDecor(-1); $('#dRotR').onclick = () => rotDecor(1); $('#dRotA').onclick = () => { UI.decRot = null; renderFly(); };
  } else if (t === 'towers' && UI.editLift) {
    f.innerHTML = liftDesignHTML(UI.editLift); bindLiftDesign(UI.editLift);
  } else { f.classList.remove('show'); return; }
  f.classList.toggle('wide', t === 'towers');
  f.classList.add('show');
}
function rotDecor(d) {
  const g = UI.decPrev; const base = UI.decRot === null ? (g ? g.rot : 0) : UI.decRot;
  UI.decRot = base + d * PI / 8; if (UI.tool === 'decor') renderFly(); sfx('click');
}

// ---------- picking (screen space) ----------
function pxPerM(x, y, z) { W3(x, y, z, _v); return VHp / (2 * Math.max(1, _v.distanceTo(R.cam.position)) * Math.tan(R.cam.fov * PI / 360)); }
function pickObject(sx, sy, withSkiers = true) {
  if (!R.cam) return null;
  if (withSkiers) {
    let best = null, bd = 14;
    for (const s of skiers) {
      if (s.st === ST.IN || s.gone) continue;
      const z = (s.st === ST.RIDE || s.st === ST.DOWN) && s.lift && !s.lift.T.surface ? (s.z || 0) - 2.4 : hAt(s.x, s.y) + 1;
      const p = toScreen(s.x, s.y, z); if (!p) continue;
      const d = hyp(p[0] - sx, p[1] - sy); if (d < bd) { bd = d; best = s; }
    }
    if (best) return best;
  }
  let hit = null, hd = 1e9;
  for (const b of allBlds()) {
    const x0 = b.cx * CELL, x1 = (b.cx + b.w) * CELL, y0 = b.cy * CELL, y1 = (b.cy + b.h) * CELL, z0 = b.z, z1 = b.z + B3H(b.type);
    let mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9, ok = false;
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) { const p = toScreen(x, y, z); if (!p) continue; ok = true; mnx = Math.min(mnx, p[0]); mxx = Math.max(mxx, p[0]); mny = Math.min(mny, p[1]); mxy = Math.max(mxy, p[1]); }
    const pad = b.type === 'snowgun' ? 9 : 2;
    if (ok && sx >= mnx - pad && sx <= mxx + pad && sy >= mny - pad && sy <= mxy + pad) { const d = W3(b.x, b.y, b.z, _v).distanceTo(R.cam.position); if (d < hd) { hd = d; hit = b; } }
  }
  if (hit) return hit;
  { const d = pickDecor(sx, sy); if (d) return d; }
  for (const L of allLifts()) {
    let prev = null;
    const pts = L.cp;
    for (let i = 0; i < pts.length; i++) {
      const z = L.built ? pts[i].z : hAt(pts[i].x, pts[i].y) + 1;
      const p = toScreen(pts[i].x, pts[i].y, z);
      if (p && prev && segDist(sx, sy, prev[0], prev[1], p[0], p[1])[0] < 8) return L;
      prev = p;
    }
    for (const top of [0, 1]) { const p = toScreen(top ? L.x1 : L.x0, top ? L.y1 : L.y0, (top ? L.z1 : L.z0) + 3); if (p && hyp(p[0] - sx, p[1] - sy) < 14) return L; }
  }
  let bt = null, bd = 1e9;
  for (const t of allTrails()) {
    let prev = null; const ppm = pxPerM(t.pts[0][0], t.pts[0][1], t.h[0]), thr = Math.max(9, t.w * 0.5 * ppm);
    for (let i = 0; i < t.pts.length; i += 2) {
      const p = toScreen(t.pts[i][0], t.pts[i][1], t.h[i]);
      if (p && prev) { const d = segDist(sx, sy, prev[0], prev[1], p[0], p[1])[0]; if (d < thr && d < bd) { bd = d; bt = t; } }
      prev = p;
    }
  }
  return bt;
}
function selectObj(o) {
  UI.sel = o; if (!o) { followSkier = null; }
  renderInsp(true);
}

// ---------- inspector ----------
function activity(s) {
  switch (s.st) {
    case ST.WALK: return s.walkKind === 'lift' ? `Heading to ${s.walkTo.name}` : s.walkKind === 'trail' ? `Heading to ${s.walkTo.t.name}` : s.walkKind === 'bld' ? `Going to ${s.walkTo.name}` : s.walkKind === 'leave' ? 'Heading home' : 'Looking around';
    case ST.QUEUE: return `In line for ${s.lift.name} (${Math.round(s.wait * CLOCK_PER_SIM / 60)} min so far)`;
    case ST.RIDE: return `Riding ${s.lift.name}`;
    case ST.DOWN: return `Riding ${s.lift.name} back down`;
    case ST.SKI: return `${s.board ? 'Riding' : 'Skiing'} ${s.trail.name}`;
    case ST.IN: return `At ${s.inB.name}`;
    case ST.FALL: return s.injured ? 'Injured, waiting for patrol' : 'Fell, getting up';
  }
  return '';
}
const STATE_LABEL = { groomed: 'Groomed corduroy', powder: 'Fresh powder', packed: 'Packed powder', moguls: 'Moguls', icy: 'Icy', slush: 'Spring slush' };
function bar(v, col) { return `<div class="bar"><i style="width:${clamp(v, 0, 100)}%;background:${col}"></i></div>`; }
function objIcon(o) { return o.kind === 'trail' ? diffBadge(o.diff, 18) : `<span class="ic">${ICONS[o.type]}</span>`; }
function objTypeName(o) { return o.kind === 'lift' ? o.T.name : o.kind === 'trail' ? DIFF[o.diff].short + ' trail' : BLD_TYPES[o.type].name; }
function projStatus(o) {
  if (o.hold) return 'On hold: crews are working elsewhere.';
  if (!o.crews) return 'Waiting: every crew is busy on a higher-priority project. Move this up or hire another crew.';
  if (!o.rush && !isWorkTime()) return 'Crews are off duty until 7 AM. Rush the project to keep them working through the night.';
  if (G.wx.cond === 'storm') return 'Snowstorm: crews are mostly sheltering today.';
  if (G.wx.cond === 'snow' || G.wx.cond === 'rain') return 'Bad weather is slowing the crews down.';
  return '';
}
function renderInsp(force) {
  const el = $('#insp'); const o = UI.sel;
  const alive = o && (o.kind === 'lift' ? (G.lifts.includes(o) || G.projects.includes(o)) : o.kind === 'trail' ? (G.trails.includes(o) || G.projects.includes(o)) : o.kind === 'bld' ? (G.blds.includes(o) || G.projects.includes(o)) : o.kind === 'decor' ? G.decor.includes(o) : !o.gone);
  if (!alive) { el.classList.remove('show'); el.innerHTML = ''; if (o) UI.sel = null; return; }
  if (!force && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  let h = '<button class="iconbtn x" data-act="close" aria-label="Close"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2"/></svg></button>';
  if (o.kind && !o.built) {
    const st = stageOf(o), etas = projectETAs(), pct = Math.floor(o.prog * 100), qi = G.projects.indexOf(o), note = projStatus(o);
    const refund = Math.round(o.cost * (1 - o.prog) * 0.9);
    h += `<h2>${objIcon(o)}<input data-name value="${esc(o.name)}" aria-label="Name"></h2><div class="sub">Under construction · ${objTypeName(o)}</div>
    <div class="stage"><span>Stage ${st.i + 1} of ${st.n}</span><b>${st.name}</b></div>${bar(pct, o.hold ? '#9aa8b5' : 'var(--gold)')}
    <ol class="steps">${stagesOf(o).map((s, i) => `<li class="${i < st.i ? 'done' : i === st.i ? 'now' : ''}">${s[1]}</li>`).join('')}</ol>
    <div class="kv"><span>Progress</span><b>${pct}%</b>`;
    if (o.kind === 'lift') h += `<span>Length</span><b>${fmtDist(o.len)} · ${o.towers.length} towers</b>`;
    if (o.kind === 'trail') h += `<span>Length</span><b>${fmtDist(o.len)} · ${Math.round(o.vert)} m drop</b>`;
    h += `</div>${note ? `<p class="tag" style="white-space:normal;background:${o.hold || !o.crews ? '#fff4d6' : '#e9f0f6'}">${note}</p>` : ''}
    <div class="row">${isBuilder() ? `<button class="btn" data-act="hold">${o.hold ? 'Resume' : 'Pause'}</button><button class="btn danger" data-act="demolish">Cancel</button>` : `<button class="btn" data-act="top" ${qi === 0 ? 'disabled' : ''}>Top priority</button><button class="btn ${o.rush ? 'dark' : ''}" data-act="rush">${o.rush ? 'Rushing: 24 h' : 'Rush +' + fmtMoney(rushFee(o))}</button><button class="btn" data-act="hold">${o.hold ? 'Resume' : 'Hold'}</button><button class="btn danger" data-act="demolish">Cancel +${fmtMoney(refund)}</button>`}</div>`;
  } else if (o.kind === 'lift') {
    const T = o.T, w = liftWait(o) * CLOCK_PER_SIM / 60;
    h += `<h2><span class="ic">${ICONS[o.type]}</span><input data-name value="${esc(o.name)}" aria-label="Lift name"></h2><div class="sub">${T.name} · ${o.windHold ? '<b style="color:var(--red)">Wind hold</b>' : o.open ? 'Open' : 'Closed'}</div>
    <div class="kv"><span>Length</span><b>${fmtDist(o.len)}</b><span>Vertical rise</span><b>${Math.round(o.vert)} m</b><span>Ride time</span><b>${Math.floor(o.rideTime / 60)}:${String(Math.round(o.rideTime % 60)).padStart(2, '0')}</b><span>Capacity</span><b>${liftCap(o).toLocaleString()} / h</b>
    <span>In line now</span><b>${o.queue.length}</b><span>Wait</span><b style="color:${w > 15 ? 'var(--red)' : 'inherit'}">${w < 1 ? 'none' : Math.round(w) + ' min'}</b><span>Rides</span><b>${o.ridesSeason.toLocaleString()}</b>${T.belt ? '' : `<span>Wind at the top</span><b style="color:${o.windHold ? 'var(--red)' : 'inherit'}">${kmh(liftWind(o))} km/h</b><span>Stops in gusts over</span><b>${kmh(WIND_TOL[o.type])} km/h</b>`}</div>`;
    if (o.windHold) h += '<p class="tag" style="background:#fbe9eb;white-space:normal">Stopped on a wind hold. It restarts on its own when the gusts ease. Lower, sheltered lines hold less often.</p>';
    if (!o.topOpts || (!o.topOpts.trails.length && !o.topOpts.lifts.length)) h += '<p class="tag" style="background:#fbe9eb;white-space:normal">No trail starts at the top yet. Draw one from the top station.</p>';
    else if (o.ease === Infinity) h += '<p class="tag" style="background:#fff4d6;white-space:normal">Trails from the top don’t lead back to the base.</p>';
    else h += `<p class="tag">Easiest way down: ${diffBadge(o.ease, 12)} ${DIFF[o.ease].short}</p>`;
    if ((o.low || []).length) h += `<p class="tag" style="background:#fbe9eb;white-space:normal">The cable scrapes the ground in ${o.low.length} spot${o.low.length > 1 ? 's' : ''}. Edit the towers to fix it.</p>`;
    h += `<div class="row"><button class="btn pri" data-act="ride">Ride it</button><button class="btn" data-act="plan">Plan runs</button>${o.T.surface ? '' : '<button class="btn" data-act="towers">Edit towers</button>'}<button class="btn ${o.open ? '' : 'dark'}" data-act="toggle">${o.open ? 'Close lift' : 'Open lift'}</button><button class="btn danger" data-act="demolish">Remove</button></div>`;
    const S = UI.suggest;
    if (S && S.L === o) h += S.list.length ? `<h3 class="ih">Suggested runs</h3>${S.list.map((x, i) => `<div class="sug">${diffBadge(x.d, 15)}<span><b>${DIFF[x.d].short}</b><small>${fmtDist(x.res.len)} · ${Math.round(x.res.p90)}° steepest${x.res.graded > 1 ? ' · ' + fmtDist(x.res.graded) + ' catwalk' : ''}</small></span><button class="btn" data-act="sugE" data-i="${i}">Edit</button><button class="btn dark" data-act="sugB" data-i="${i}">Build</button></div>`).join('')}` : '<p class="flynote">All suggested runs are built.</p>';
  } else if (o.kind === 'trail') {
    h += `<h2>${diffBadge(o.diff, 18)}<input data-name value="${esc(o.name)}" aria-label="Trail name"></h2><div class="sub">${DIFF[o.diff].name} · ${o.avyClosed ? (SNOW.work && SNOW.work.t === o ? 'Closed: avalanche control under way' : 'Closed: avalanche danger') : o.closedSnow ? 'Closed: thin snow' : o.open ? 'Open' : 'Closed'}</div>
    <div class="kv"><span>Length</span><b>${fmtDist(o.len)}</b><span>Vertical drop</span><b>${Math.round(o.vert)} m</b><span>Rated pitch</span><b>${Math.round(o.p90)}° (steepest 30 m)</b><span>Steepest spot</span><b>${Math.round(o.maxA)}°</b>${o.park ? `<span>Park features</span><b>${o.park}</b>` : ''}<span>Width</span><b>${o.w} m</b>
    <span>Conditions</span><b>${STATE_LABEL[o.state] || o.state}</b><span>Skiers now</span><b>${o.count}</b><span>Runs skied</span><b>${o.runsSeason.toLocaleString()}</b></div>`;
    if (o.ease === Infinity) h += '<p class="tag" style="background:#fff4d6;white-space:normal">This trail doesn’t connect back to a lift or the base.</p>';
    h += `<div class="row"><button class="btn pri" data-act="ski">Ski it</button><button class="btn" data-act="reshape">Reshape</button><button class="btn ${o.open ? '' : 'dark'}" data-act="toggle">${o.open ? 'Close' : 'Open'}</button><button class="btn danger" data-act="demolish">Remove</button></div>`;
  } else if (o.kind === 'bld') {
    const T = BLD_TYPES[o.type];
    h += `<h2><span class="ic">${ICONS[o.type]}</span><input data-name value="${esc(o.name)}" aria-label="Building name"></h2><div class="sub">${T.desc}</div><div class="kv">`;
    if (o.type === 'parking') h += `<span>Daily capacity</span><b>${T.cap} guests</b><span>Guests on mountain</span><b>${skiers.length}</b>`;
    else if (o.type === 'garage') h += `<span>Grooming capacity</span><b>${T.groomKm} km / night</b><span>Trails set to groom</span><b>${G.trails.filter(t => t.groom).length}</b>`;
    else if (o.type === 'snowgun') { const n = G.trails.filter(t => t.pts.some(p => hyp(p[0] - o.x, p[1] - o.y) < T.radius)); h += `<span>Covers</span><b>${n.length ? n.map(t => esc(t.name)).join(', ') : 'no trails'}</b><span>Running tonight</span><b>${gunsOn.includes(o) ? 'yes' : 'no'}</b>`; }
    else if (o.type === 'patrol') h += `<span>Coverage</span><b>${T.radius} m radius</b><span>Injuries</span><b>${G.dayStats.injuries}</b>`;
    else { h += `<span>Visits</span><b>${o.visitsToday}</b>`; if (T.seats) h += `<span>Inside now</span><b>${o.inside} / ${T.seats}</b>`; }
    h += `</div><div class="row"><button class="btn danger" data-act="demolish">Remove</button></div>`;
  } else if (o.kind === 'decor') {
    const D = DECOR[o.type];
    h += `<h2><input data-name value="${esc(o.name)}" aria-label="Name"></h2><div class="sub">${D.cat === 'park' ? 'Terrain park' : 'Decoration'} · ${esc(D.desc)}</div>
    <div class="row"><button class="btn" data-act="rotl">${IC_ROT(-1)} Rotate</button><button class="btn" data-act="rotr">Rotate ${IC_ROT(1)}</button>${D.cat === 'park' ? '<button class="btn" data-act="rotd">Face downhill</button>' : ''}<button class="btn danger" data-act="demolish">Remove</button></div>`;
  } else {
    const s = o;
    h += `<h2>${esc(s.name)}</h2><div class="sub"><span class="tag">${SKILL[s.skill]} ${s.board ? 'snowboarder' : 'skier'}</span> ${s.hotel ? '<span class="tag">Hotel guest</span>' : ''}</div>
    <p style="margin:6px 0 10px;font-weight:600">${esc(activity(s))}</p>
    <div class="kv" style="grid-template-columns:1fr"><span>Happiness ${Math.round(s.happy)}</span></div>${bar(s.happy, s.happy > 60 ? 'var(--green)' : s.happy > 35 ? 'var(--gold)' : 'var(--red)')}
    <div class="grid2" style="gap:8px"><div><span style="font-size:13px;color:var(--ink2)">Hunger</span>${bar(s.hunger, '#e9a23b')}</div><div><span style="font-size:13px;color:var(--ink2)">Energy</span>${bar(s.energy, '#2f7fd1')}</div></div>
    <div class="kv"><span>Runs</span><b>${s.runs}</b><span>Vertical skied</span><b>${Math.round(s.vert).toLocaleString()} m</b></div>
    <ul class="thoughts">${s.thoughts.map(t => `<li class="${t.good ? 'good' : t.bad ? 'bad' : ''}">“${esc(t.text)}”</li>`).join('') || '<li>Just arrived.</li>'}</ul>
    <div class="row"><button class="btn ${followSkier === s ? 'dark' : ''}" data-act="follow">${followSkier === s ? 'Following' : 'Follow'}</button></div>`;
  }
  el.innerHTML = h; el.classList.add('show');
  const nm = el.querySelector('[data-name]');
  if (nm) { nm.onchange = () => { o.name = nm.value.trim().slice(0, 40) || o.name; }; nm.onkeydown = e => { if (e.key === 'Enter') nm.blur(); e.stopPropagation(); }; }
  el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const a = b.dataset.act; sfx('click');
    if (a === 'close') selectObj(null);
    else if (a === 'toggle') { o.open = !o.open; rebuildNetwork(); renderInsp(true); }
    else if (a === 'groom') { o.groom = !o.groom; renderInsp(true); }
    else if (a === 'demolish') { doDemolish(o); }
    else if (a === 'follow') { followSkier = followSkier === o ? null : o; renderInsp(true); updateHint(); }
    else if (a === 'top') { moveProject(o, 'top'); renderInsp(true); }
    else if (a === 'rush') { setRush(o, !o.rush); renderInsp(true); }
    else if (a === 'hold') { o.hold = !o.hold; allocCrews(); renderInsp(true); }
    else if (a === 'ride' || a === 'ski') startRide(o);
    else if (a === 'towers') startTowerEdit(o);
    else if (a === 'plan') { const l = suggestRuns(o); if (!l.length) toast('No clean run fits from this lift\'s top back to its bottom. Try the Trails tool with bends.', 'bad'); renderInsp(true); }
    else if (a === 'reshape') reshapeTrail(o);
    else if (a === 'sugB') buildSuggestion(+b.dataset.i), renderInsp(true);
    else if (a === 'sugE') openSuggestion(+b.dataset.i);
    else if (a === 'rotl' || a === 'rotr') { o.rot += (a === 'rotl' ? -1 : 1) * PI / 8; }
    else if (a === 'rotd') { o.rot = fallLineRot(o.x, o.y); }
  });
}

// ---------- construction actions ----------
function replanIfMorning() { if (G.clock < OPEN_T - 600 && !skiers.length && G.clock >= MORNING_T) planDay(); }
function startedToast(o) {
  if (isBuilder()) return;
  const etas = projectETAs();
  toast(`Construction started: <b>${esc(o.name)}</b> · ${fmtMoney(o.cost)}<br><small>${o.crews ? o.crews + ' crew' + (o.crews > 1 ? 's' : '') + ' on site. ' : 'Queued behind other projects. '}${etaText(o, etas)}.</small>`, 'good', 5500);
}
function doBuildLift(r) {
  spend(r.cost);
  const L = addLift(UI.liftType, r.x0, r.y0, r.x1, r.y1, { project: { cost: r.cost } });
  refreshObj(L);
  sfx('build'); startedToast(L);
}
function doBuildTrail(r, w, name) {
  spend(r.cost);
  const nt = r.trees ?? treesNear(r.pts, w / 2);
  const t = addTrail(r.pts, w, { name: name || undefined, project: { cost: r.cost, work: trailWork(r.len, nt) } });
  t.treesCut = nt;
  refreshObj(t);
  sfx('build'); startedToast(t);
  return t;
}
function doBuildBld(type, cx, cy) {
  const T = BLD_TYPES[type]; spend(T.cost);
  const b = addBuilding(type, cx, cy, { project: { cost: T.cost } });
  refreshObj(b);
  sfx('build'); startedToast(b);
}
function specOf(o) {
  const s = o.kind === 'lift' ? { k: 'lift', type: o.type, x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1, name: o.name, open: o.open, id: o.id }
    : o.kind === 'trail' ? { k: 'trail', pts: o.pts, w: o.w, name: o.name, groom: o.groom, made: o.made, id: o.id }
      : { k: 'bld', type: o.type, cx: o.cx, cy: o.cy, name: o.name, id: o.id };
  s.cost = o.cost;
  if (!o.built) s.project = { cost: o.cost, work: o.work, done: o.done, rush: o.rush, hold: o.hold };
  return s;
}
function addFromSpec(s) {
  const P = s.project || null, opts = { name: s.name, id: s.id, project: P };
  let o;
  if (s.k === 'lift') o = addLift(s.type, s.x0, s.y0, s.x1, s.y1, { ...opts, open: s.open });
  else if (s.k === 'trail') o = addTrail(s.pts, s.w, { ...opts, groom: s.groom, made: s.made, state: s.state, open: s.open });
  else o = addBuilding(s.type, s.cx, s.cy, opts);
  if (s.cost) o.cost = s.cost;
  return o;
}
function doDemolish(o) {
  if (o.kind === 'decor') {
    const sp = { ...o }, refund = removeDecor(o); if (UI.sel === o) selectObj(null); sfx('demolish');
    toast(`Removed <b>${esc(o.name)}</b>`, 'info', 5000, { label: 'Undo', fn: () => { G.money -= refund; addDecor(sp.type, sp.x, sp.y, sp.rot, { id: sp.id, name: sp.name }); updateParkCounts(); } });
    return;
  }
  if (o.kind === 'bld' && o.built && o.type === 'parking' && G.blds.filter(b => b.type === 'parking').length === 1) { toast('You need at least one parking lot.', 'bad'); sfx('error'); return; }
  const spec = specOf(o), wasProject = !o.built;
  const refund = demolish(o);
  if (UI.sel === o) selectObj(null);
  sfx('demolish');
  toast(`${wasProject ? 'Cancelled' : 'Removed'} <b>${esc(o.name)}</b>`, 'info', 6000, {
    label: 'Undo', fn: () => {
      G.money -= refund; G.today.refunds -= refund; G.season.refunds -= refund;
      const n = addFromSpec(spec); refreshObj(n);
      rebuildNetwork(); conditionsUpdate(); sfx('build');
    }
  });
}

// ---------- previews & tooltip ----------
function updatePreview() {
  const m = UI.mouse; const g = m.w;
  UI.liftPrev = null; UI.bldPrev = null;
  if (UI.tool === 'lift' && UI.liftStart && g) {
    const r = liftCheck(UI.liftType, UI.liftStart.x, UI.liftStart.y, g.x, g.y);
    const tmp = { type: UI.liftType, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, trips: [], queue: [] };
    if (hyp(r.x1 - r.x0, r.y1 - r.y0) > 5) { computeLift(tmp); r.tmp = tmp; }
    UI.liftPrev = r;
  } else if (UI.tool === 'build' && g) {
    const T = BLD_TYPES[UI.bldType];
    const cx = Math.floor(g.x / CELL - T.w / 2 + 0.5), cy = Math.floor(g.y / CELL - T.h / 2 + 0.5);
    UI.bldPrev = { cx, cy, ...bldCheck(UI.bldType, cx, cy) };
  }
  if ((UI.tool === 'select' || UI.tool === 'bulldoze') && !UI.pan) UI.hover = pickObject(m.x, m.y, UI.tool === 'select'); else UI.hover = null;
  if (UI.hover && UI.hover.kind === undefined && UI.tool === 'bulldoze') UI.hover = null;
}
function updateTip() {
  const t = UI.tool, m = UI.mouse; let html = null;
  if (UI.ride || UI.ski || UI.pan || UI.pinch || $('#modal').classList.contains('show')) return setTip(null);
  if (t === 'lift' && UI.liftPrev && UI.liftPrev.tmp) {
    const r = UI.liftPrev, T = LIFT_TYPES[UI.liftType];
    html = r.ok ? `<b>${T.name}</b> · ${fmtDist(r.len)} · ${Math.round(r.vert)} m rise<br>${costSpan(r.cost)}${r.tmp.towers.length} towers${(r.tmp.low || []).length ? ' · <span class="bad">cable low</span>' : ''}<br><small>${bTime(liftWork(UI.liftType, r.len, r.tmp.towers.length), maxCrews(r.tmp.kind ? r.tmp : { kind: 'lift', type: UI.liftType }))}</small>` : `<span class="bad">${r.msg}</span>`;
  } else if (t === 'trail' && UI.trailPrev) {
    const r = UI.trailPrev;
    if (r.len < 150 && !r.uphillBad && r.uphill < 0) html = `${fmtDist(r.len)} · ${r.msg}`;
    else html = r.ok ? `${diffBadge(r.diff, 12)} <b>${DIFF[r.diff].short}</b> · rated ${Math.round(r.p90)}° · ${fmtDist(r.len)}<br>${costSpan(r.cost)}${r.trees} trees to cut<br><small>${bTime(trailWork(r.len, r.trees), 3)}</small>` : `<span class="bad">${r.msg}</span>`;
  } else if (t === 'build' && UI.bldPrev) {
    const b = UI.bldPrev, T = BLD_TYPES[UI.bldType];
    html = b.ok ? `<b>${T.name}</b>${isBuilder() ? '' : ' · <span class="money">' + fmtMoney(T.cost) + '</span>'}<br><small>${bTime(BLD_WORK[UI.bldType], maxCrews({ kind: 'bld', type: UI.bldType }))}</small>` : `<span class="bad">${b.msg}</span>`;
  } else if (t === 'decor' && UI.decPrev) {
    const d = UI.decPrev, D = DECOR[d.type];
    html = d.ok ? `<b>${D.name}</b>${isBuilder() ? '' : ' · <span class="money">' + fmtMoney(D.cost) + '</span>'}` : `<span class="bad">${d.msg}</span>`;
  } else if (t === 'towers' && UI.editLift && UI.towerHov >= 0) {
    const tw = UI.editLift.towers[UI.towerHov]; html = tw ? `Tower ${UI.towerHov + 1} · ${Math.round(tw.h || UI.editLift.T.towerH)} m<br><small>Drag to move · scroll to change height</small>` : null;
  } else if (UI.hover && (t === 'select' || t === 'bulldoze') && UI.hover !== UI.sel) {
    const o = UI.hover;
    if (t === 'bulldoze') html = o.built ? `Remove <b>${esc(o.name)}</b>` : `Cancel <b>${esc(o.name)}</b>`;
    else if (o.kind && !o.built) html = `<b>${esc(o.name)}</b><br>${Math.floor(o.prog * 100)}% · ${o.hold ? 'on hold' : !o.crews ? 'queued' : stageOf(o).name.toLowerCase()}`;
    else if (o.kind === 'lift') { const w = liftWait(o) * CLOCK_PER_SIM / 60; html = `<b>${esc(o.name)}</b><br>${o.T.name} · ${o.open ? (w < 1 ? 'no wait' : Math.round(w) + ' min wait') : 'closed'}`; }
    else if (o.kind === 'trail') html = `${diffBadge(o.diff, 12)} <b>${esc(o.name)}</b><br>${DIFF[o.diff].short} · ${fmtDist(o.len)} · ${(STATE_LABEL[o.state] || '').toLowerCase()}`;
    else if (o.kind === 'decor') html = t === 'bulldoze' ? `Remove <b>${esc(o.name)}</b>` : `<b>${esc(o.name)}</b>`;
    else if (o.kind === 'bld') html = `<b>${esc(o.name)}</b><br>${o.type === 'parking' ? `${skiers.length} guests on the mountain` : BLD_TYPES[o.type].food ? `${o.inside} inside` : BLD_TYPES[o.type].name}`;
    else html = `<b>${esc(o.name)}</b><br>${esc(activity(o))}`;
  }
  if (!html && m.w && !UI.hover && (UI.slopeView || t === 'trail' || t === 'terrain') && !UI.trailRaw) {
    const a = slopeAt(m.w.x, m.w.y), k = a < 14 ? 0 : a < 22 ? 1 : a < 31 ? 2 : a < 45 ? 3 : 4;
    html = `<b>${a.toFixed(1)}°</b> · ${k < 4 ? diffBadge(k, 12) + ' ' + DIFF[k].short : 'Cliff'}<br><small>${Math.round(hAt(m.w.x, m.w.y))} m elevation</small>`;
  }
  setTip(html, m.x + 16, m.y + 18);
}
const costSpan = v => isBuilder() ? '' : `<span class="money">${fmtMoney(v)}</span> · `;
const bTime = (work, crews) => isBuilder() ? `Builds in about ${Math.round(clamp(6 + work * 0.05, 7, 22))} seconds` : 'Build: ' + buildTimeText(work, crews);

// ---------- input ----------
function canvasXY(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function snapTrailStart(g) {
  let best = null, bd = 45;
  for (const L of allLifts()) { const d = hyp(L.exitX - g.x, L.exitY - g.y); if (d < bd) { bd = d; best = { x: L.exitX, y: L.exitY }; } }
  if (!best) { bd = 25; for (const t of allTrails()) for (let i = 0; i < t.pts.length; i += 2) { const p = t.pts[i]; const d = hyp(p[0] - g.x, p[1] - g.y); if (d < bd && t.len - t.cum[i] > 50) { bd = d; best = { x: p[0], y: p[1] }; } } }
  return best || g;
}
function snapTrailEnd(pt) {
  let best = null, bd = 55;
  for (const L of allLifts()) { const x = L.x0 - L.ux * 14, y = L.y0 - L.uy * 14; const d = hyp(x - pt[0], y - pt[1]); if (d < bd && hAt(x, y) < hAt(pt[0], pt[1]) + 4) { bd = d; best = [x, y]; } }
  if (!best) { bd = 28; for (const t of allTrails()) for (let i = 0; i < t.pts.length; i++) { const p = t.pts[i]; const d = hyp(p[0] - pt[0], p[1] - pt[1]); if (d < bd) { bd = d; best = [p[0], p[1]]; } } }
  return best;
}
function onDown(e) {
  ensureAudio();
  cv.setPointerCapture(e.pointerId);
  const [x, y] = canvasXY(e);
  UI.ptrs.set(e.pointerId, { x, y });
  camVel.x = camVel.y = camVel.yaw = 0;
  if (UI.ride) { UI.rideDrag = { x, y }; return; }
  if (UI.ptrs.size === 2) {
    const [a, b] = [...UI.ptrs.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    UI.pinch = { d: hyp(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), mx, my, grab: grabStart(mx, my) };
    UI.trailRaw = null; UI.trailPrev = null; UI.pan = null; if (UI.brushing) { UI.brushing = false; brushEnd(); } return;
  }
  const orbit = e.button === 2 || (e.button === 0 && (e.ctrlKey || e.altKey || e.metaKey));
  if (orbit) { const g = screenToGround(x, y); UI.pan = { x, y, lx: x, ly: y, moved: 0, orbit: true, pivot: g ? { x: g.x, y: g.y, z: hAt(g.x, g.y) } : null }; return; }
  if (e.button === 1 || (e.button === 0 && UI.spaceDown)) { UI.pan = { x, y, lx: x, ly: y, moved: 99, grab: grabStart(x, y) }; return; }
  if (e.button !== 0) return;
  if (UI.ride || UI.ski) return;
  if (UI.tool === 'terrain') {
    const g = screenToGround(x, y); if (!g) { UI.pan = { x, y, lx: x, ly: y, moved: 0, grab: grabStart(x, y) }; return; }
    UI.mouse.w = g; brushStart(g); UI.brushing = true; return;
  }
  if (UI.tool === 'towers' && UI.editLift) {
    const i = towerHit(UI.editLift, x, y);
    if (i >= 0) { UI.towerSel = i; UI.towerDrag = { i, moved: false }; renderFly(); return; }
  }
  if (UI.tool === 'trail' && routeHandleDown(x, y)) return;
  if (UI.tool === 'trail' && UI.trailMode === 'draw') {
    const g = screenToGround(x, y); if (!g) { UI.pan = { x, y, lx: x, ly: y, moved: 0, grab: grabStart(x, y) }; return; }
    const s = snapTrailStart(g); UI.trailRaw = [[s.x, s.y]]; UI.trailPrev = null; updateHint(); return;
  }
  UI.pan = { x, y, lx: x, ly: y, moved: 0, grab: grabStart(x, y) };
}
function onMove(e) {
  const [x, y] = canvasXY(e);
  if (UI.ptrs.has(e.pointerId)) UI.ptrs.set(e.pointerId, { x, y });
  UI.mouse.x = x; UI.mouse.y = y;
  if (UI.rideDrag) { if (UI.ride) rideLook(x - UI.rideDrag.x, y - UI.rideDrag.y); UI.rideDrag = { x, y }; return; }
  if (UI.pinch && UI.ptrs.size === 2) {
    const P = UI.pinch, [a, b] = [...UI.ptrs.values()]; const d = hyp(a.x - b.x, a.y - b.y), an = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dd = d - P.d, dmy = my - P.my; let da = wrapPI(an - P.a);
    const tilt = Math.abs(dmy) > 1.5 && Math.abs(dmy) > Math.abs(dd) * 2.5 && Math.abs(da) < 0.03 && Math.abs(a.y - b.y) < d * 0.6;
    if (tilt) { orbitAround(null, 0, -dmy * 0.004); P.grab = grabStart(mx, my); }
    else {
      if (Math.abs(da) > 0.001) orbitAround(P.grab, da, 0);
      if (d > 10 && P.d > 10) zoomAt(mx, my, P.d / d, false);
      if (!grabMove(P.grab, mx, my)) panBy(mx - P.mx, my - P.my);
    }
    camInterrupt(); P.d = d; P.a = an; P.mx = mx; P.my = my; return;
  }
  if (UI.pan) {
    const p = UI.pan, dx = x - p.lx, dy = y - p.ly; const was = p.moved; p.moved = Math.max(p.moved, hyp(x - p.x, y - p.y));
    if (p.moved > 5) {
      if (was <= 5) camInterrupt();
      if (p.orbit) { orbitAround(p.pivot, -dx * 0.006, dy * 0.0045, p.x, p.y); camVel.yaw = lerp(camVel.yaw, -dx * 0.006 * 60, 0.4); }
      else if (!grabMove(p.grab, x, y)) panBy(dx, dy);
    }
    p.lx = x; p.ly = y;
    return;
  }
  if (UI.tool === 'trail' && routeHandleMove(x, y)) return;
  UI.mouse.w = screenToGround(x, y);
  if (UI.towerDrag && UI.editLift && UI.mouse.w) {
    const L = UI.editLift, i = UI.towerDrag.i, M = L.man, lo = i > 0 ? M[i - 1].t : 0, hi = i < M.length - 1 ? M[i + 1].t : 1, gap = 12 / L.len2d;
    M[i].t = clamp(lineT(L, UI.mouse.w), lo + gap, hi - gap); UI.towerDrag.moved = true;
    liftEdited(L); drawLiftProfile(L); return;
  }
  if (UI.tool === 'towers' && UI.editLift) { const h = towerHit(UI.editLift, x, y); if (h !== UI.towerHov) { UI.towerHov = h; } }
  if (UI.tool === 'trail' && UI.trailRaw && UI.mouse.w) {
    const last = UI.trailRaw[UI.trailRaw.length - 1]; const g = UI.mouse.w;
    if (hyp(g.x - last[0], g.y - last[1]) > 9) { UI.trailRaw.push([g.x, g.y]); const r = trailCheck(UI.trailRaw, TRAIL_W[UI.trailW]); r.trees = treesNear(r.pts, TRAIL_W[UI.trailW] / 2); UI.trailPrev = r; }
  }
  if (UI.tool === 'trail' && UI.route) routeHover(UI.mouse.w);
  updatePreview();
}
function onUp(e) {
  const [x, y] = canvasXY(e);
  UI.ptrs.delete(e.pointerId);
  if (UI.rideDrag) { UI.rideDrag = null; return; }
  if (UI.pinch) { if (UI.ptrs.size < 2) UI.pinch = null; return; }
  if (UI.brushing) { UI.brushing = false; brushEnd(); return; }
  if (UI.towerDrag) { const d = UI.towerDrag; UI.towerDrag = null; if (d.moved) towerChanged(UI.editLift); return; }
  if (UI.tool === 'trail' && UI.trailRaw) {
    const raw = UI.trailRaw; UI.trailRaw = null;
    const end = snapTrailEnd(raw[raw.length - 1]); if (end && raw.length > 2) raw.push(end);
    const w = TRAIL_W[UI.trailW], r = trailCheck(raw, w); UI.trailPrev = null;
    if (r.ok) { r.trees = treesNear(r.pts, w / 2); doBuildTrail(r, w); }
    else if (raw.length > 3) { toast(r.msg, 'bad'); sfx('error'); }
    updateHint(); return;
  }
  const p = UI.pan; UI.pan = null;
  if (UI.tool === 'trail' && routeHandleUp()) return;
  if (!p) return;
  if (p.moved > 5) { if (p.orbit) { if (Math.abs(camVel.yaw) < 0.3) camVel.yaw = 0; } else grabEnd(p.grab); return; }
  camVel.yaw = 0;
  if (p.orbit) { if (UI.liftStart) { UI.liftStart = null; updateHint(); } return; }
  const now = performance.now(), last = UI.lastClick, dbl = last && now - last.t < 320 && hyp(last.x - x, last.y - y) < 12;
  UI.lastClick = dbl ? null : { t: now, x, y };
  if (dbl && UI.tool === 'select') { const g = screenToGround(x, y); if (g) flyCam({ x: g.x, y: g.y, dist: UI.cam.dist * 0.42 }, 0.9); return; }
  click(x, y, dbl);
}
function click(x, y, dbl) {
  const g = screenToGround(x, y);
  if (UI.tool === 'select') {
    const o = pickObject(x, y, true); selectObj(o); if (o) sfx('click');
  } else if (UI.tool === 'bulldoze') {
    const o = pickObject(x, y, false); if (o) doDemolish(o);
  } else if (UI.tool === 'lift') {
    if (!g) return;
    if (!UI.liftStart) {
      let s = { x: g.x, y: g.y };
      for (const t of allTrails()) { const e = t.pts[t.pts.length - 1]; if (hyp(e[0] - g.x, e[1] - g.y) < 30) s = { x: e[0], y: e[1] }; }
      UI.liftStart = s; sfx('click');
    } else {
      const r = liftCheck(UI.liftType, UI.liftStart.x, UI.liftStart.y, g.x, g.y);
      if (r.ok) { UI.liftStart = null; UI.liftPrev = null; startLiftDraft(r); return; }
      else { toast(r.msg, 'bad'); sfx('error'); }
    }
    updateHint();
  } else if (UI.tool === 'build') {
    UI.mouse.w = g; updatePreview(); const b = UI.bldPrev; if (!b) return;
    if (b.ok) doBuildBld(UI.bldType, b.cx, b.cy); else { toast(b.msg, 'bad'); sfx('error'); }
  } else if (UI.tool === 'trail') {
    routeClick(x, y, g, dbl);
  } else if (UI.tool === 'ski') {
    if (g) startSki(g.x, g.y);
  } else if (UI.tool === 'decor') {
    UI.mouse.w = g; decorPreview(); const d = UI.decPrev; if (!d) return;
    if (d.ok) placeDecor(d.type, d.x, d.y, d.rot); else { toast(d.msg, 'bad'); sfx('error'); }
  } else if (UI.tool === 'towers' && UI.editLift) {
    const L = UI.editLift;
    let best = -1, bd = 14;
    for (let i = 0; i <= 40; i++) { const p = cableAt(L, L.clen * i / 40), s = toScreen(p.x, p.y, p.z); if (s) { const d = hyp(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = i / 40; } } }
    if (best >= 0 && g) towerAddAt(L, lineT(L, g)); else if (UI.towerSel >= 0) { UI.towerSel = -1; renderFly(); }
  }
}
function onWheel(e) {
  e.preventDefault(); const [x, y] = canvasXY(e);
  if (UI.ride) { rideZoom(e.deltaY * (e.deltaMode === 1 ? 33 : 1)); return; }
  if (UI.ski) return;
  if (UI.tool === 'towers' && UI.editLift) {
    const i = towerHit(UI.editLift, x, y);
    if (i >= 0) { const L = UI.editLift, m = L.man[i]; m.h = clamp(m.h - Math.sign(e.deltaY) * 1, towerHR(L)[0], towerHR(L)[1]); UI.towerSel = i; clearTimeout(UI.towT); liftEdited(L); drawLiftProfile(L); UI.towT = setTimeout(() => towerChanged(L), 250); return; }
  }
  if (UI.tool === 'terrain' && (e.altKey || e.shiftKey)) { UI.brush.r = clamp(UI.brush.r - Math.sign(e.deltaY) * 5, 10, 140); renderFly(); return; }
  if (e.shiftKey) { orbitAround({ x: UI.cam.x, y: UI.cam.y }, -e.deltaY * 0.003, 0); return; }
  const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
  zoomSmooth(x, y, clamp(dy * (e.ctrlKey ? 0.012 : 0.0016), -0.8, 0.8));
}
const keys = new Set();
function onKey(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if ($('#modal').classList.contains('show')) { if (e.key === 'Escape' && G && G.started !== undefined && !UI.modalLocked) closeModal(); return; }
  const k = e.key.toLowerCase();
  if (e.type === 'keyup') { keys.delete(k); if (k === ' ') UI.spaceDown = false; return; }
  keys.add(k);
  if (UI.preview) return;
  if (UI.ski) {
    if (k === 'escape') stopSki(); else if (k === 'v') { UI.skiCam = UI.ski.cam = 1 - UI.ski.cam; } else if (k === 'r') startSki(UI.ski.x0, UI.ski.y0, UI.ski.h0);
    else if (k === ' ') { e.preventDefault(); skiJump(); } else if (k.startsWith('arrow')) e.preventDefault();
    return;
  }
  if (UI.ride) {
    if (k === 'escape') stopRide(); else if (k === ' ') { e.preventDefault(); setSpeed(G.paused ? (UI.lastSpeed || 1) : 0); }
    else if (k === '1' || k === '2' || k === '3') { UI.rideRate = UI.ride.rate = +k - 1; renderRideRate(); }
    else if (k.startsWith('arrow')) e.preventDefault();
    return;
  }
  if (UI.tool === 'towers' && UI.editLift && (k === 'delete' || k === 'backspace')) { towerRemove(UI.editLift, UI.towerSel); return; }
  if (UI.tool === 'towers' && UI.editLift && UI.editLift.draft && k === 'enter') { buildDraft(); return; }
  if (UI.tool === 'towers' && UI.editLift && UI.editLift.draft && k === 'escape') { cancelDraft(); return; }
  if (UI.tool === 'terrain' && (k === '[' || k === ']')) { UI.brush.r = clamp(UI.brush.r + (k === ']' ? 10 : -10), 10, 140); renderFly(); return; }
  if (UI.tool === 'decor' && k === 'r') { rotDecor(e.shiftKey ? -1 : 1); return; }
  if (UI.tool === 'trail' && UI.route) {
    if (k === 'escape') { routeCancel(); return; }
    if (k === 'backspace' || k === 'delete') { e.preventDefault(); routeUndo(); return; }
    if (k === 'enter') { if (UI.route.end) routeBuild(); else if (UI.route.wp.length >= 2) { UI.route.end = true; UI.route.hover = null; routeCompose(); updateHint(); } return; }
  }
  if (k === ' ') { e.preventDefault(); setSpeed(G.paused ? (UI.lastSpeed || 1) : 0); }
  else if (k === 'escape') { if (UI.liftStart || UI.trailRaw) { UI.liftStart = null; UI.trailRaw = null; UI.trailPrev = null; updateHint(); } else if (UI.tool !== 'select') setTool('select'); else selectObj(null); }
  else if ('12345678'.includes(k) && k.length === 1) setTool(['select', 'lift', 'trail', 'build', 'terrain', 'decor', 'ski', 'bulldoze'][+k - 1]);
  else if (k === 'm') { UI.labels = (UI.labels + 1) % 3; toast(['Labels hidden', 'Labels when zoomed in', 'All labels shown'][UI.labels], 'info', 1500); }
  else if (k === 'g') { UI.slopeView = !UI.slopeView; UI.slopeAuto = UI.slopeView; if (UI.tool === 'trail') renderFly(); }
  else if (k === '=' || k === '+') zoomSmooth(VWp / 2, VHp / 2, -0.5);
  else if (k === '-') zoomSmooth(VWp / 2, VHp / 2, 0.5);
  else if (k === 'n') flyNorth();
  else if (k === 'p') showTrailMap();
  else if (k === 'u') toggleTilt();
  else if (k === '/') { e.preventDefault(); $('#q').focus(); }
  else if (k === 'delete' || k === 'backspace') { if (UI.sel && UI.sel.kind) doDemolish(UI.sel); }
  else if (k === 'f') setSpeed(G.speed >= 4 ? 1 : G.speed * 2);
  else if (k === 'h') cameraHome(true);
  else if (k === 'c' && UI.sel) flyTo(UI.sel.kind ? UI.sel : { x: UI.sel.x, y: UI.sel.y });
}
// ---------- top bar ----------
function setSpeed(sp) {
  if (sp === 0) { G.paused = true; }
  else {
    G.paused = false; G.speed = sp; UI.lastSpeed = sp;
  }
  syncSpeed(); sfx('click'); updateHint();
}
function syncSpeed() { document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', G.paused ? b.dataset.sp === '0' : +b.dataset.sp === G.speed)); }
const WXI = {
  sunny: '<svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="4" fill="#f2b632"/><g stroke="#f2b632" stroke-width="1.6" stroke-linecap="round"><path d="M9 1v2M9 15v2M1 9h2M15 9h2M3.3 3.3l1.4 1.4M13.3 13.3l1.4 1.4M3.3 14.7l1.4-1.4M13.3 4.7l1.4-1.4"/></g></svg>',
  partly: '<svg width="18" height="18" viewBox="0 0 18 18"><circle cx="7" cy="7" r="3.4" fill="#f2b632"/><g stroke="#f2b632" stroke-width="1.4" stroke-linecap="round"><path d="M7 1.2v1.4M1.2 7h1.4M2.9 2.9l1 1M11.1 2.9l-1 1"/></g><path d="M6 15h7.5a2.6 2.6 0 0 0 0-5.2 3.5 3.5 0 0 0-6.6-.9A3 3 0 0 0 6 15z" fill="#9aa7b4"/></svg>',
  cloudy: '<svg width="18" height="18" viewBox="0 0 18 18"><path d="M5 14h8a3 3 0 0 0 0-6 4 4 0 0 0-7.6-1A3.5 3.5 0 0 0 5 14z" fill="#8c9aa8"/></svg>',
  snow: '<svg width="18" height="18" viewBox="0 0 18 18"><path d="M5 10h8a3 3 0 0 0 0-6 4 4 0 0 0-7.6-1A3.5 3.5 0 0 0 5 10z" fill="#8c9aa8"/><g fill="#2f7fd1"><circle cx="6" cy="13" r="1.2"/><circle cx="10" cy="15" r="1.2"/><circle cx="13" cy="12.5" r="1.2"/></g></svg>',
  storm: '<svg width="18" height="18" viewBox="0 0 18 18"><path d="M5 9h8a3 3 0 0 0 0-6 4 4 0 0 0-7.6-1A3.5 3.5 0 0 0 5 9z" fill="#5d6b78"/><g fill="#2f7fd1"><circle cx="5" cy="12" r="1.2"/><circle cx="9" cy="14" r="1.2"/><circle cx="13" cy="12" r="1.2"/><circle cx="7" cy="16.5" r="1.2"/><circle cx="11.5" cy="16.5" r="1.2"/></g></svg>',
  rain: '<svg width="18" height="18" viewBox="0 0 18 18"><path d="M5 10h8a3 3 0 0 0 0-6 4 4 0 0 0-7.6-1A3.5 3.5 0 0 0 5 10z" fill="#8c9aa8"/><path d="M6 12l-1 3M10 12l-1 3M14 12l-1 3" stroke="#2f7fd1" stroke-width="1.4" stroke-linecap="round"/></svg>',
};
const WXN = { sunny: 'Sunny', cloudy: 'Cloudy', snow: 'Snowing', storm: 'Snowstorm', rain: 'Rain' };
function updateTop() {
  $('#rname').textContent = G.name;
  { const k = WX.lock !== 'auto' ? WX.lock : WX_CYCLE[WX.i % WX_CYCLE.length], ic = WX.snowHere > 0.2 ? 'snow' : WX.cur.cover > 0.55 ? 'cloudy' : WX.cur.cover > 0.2 ? 'partly' : 'sunny'; $('#sWx').innerHTML = `${WXI[ic] || WXI.sunny} ${WX_PRESETS[k].label}`; }
  { const w = WX.cur.wind, held = G.lifts.filter(L => L.windHold).length; const avy = G.trails.filter(t => t.avyClosed).length, fc = freshCm(); $('#sWx2').textContent = held ? `Wind hold on ${held} lift${held > 1 ? 's' : ''}` : avy ? `Avalanche control: ${avy} run${avy > 1 ? 's' : ''} closed` : fc >= 3 ? `${fc} cm new snow` : w > 6 ? `Wind ${windFrom()} ${kmh(w)} km/h` : 'Perfect snow'; $('#sWx2').style.color = held || avy ? 'var(--red)' : ''; }
  $('#sGuests').textContent = skiers.length.toLocaleString();
  $('#sGuests2').textContent = 'on the mountain';
  $('#sStars').innerHTML = starsHTML(stars());
  $('#sRep').textContent = `Rating ${stars().toFixed(1)}`;
  updateCQ();
}

// ---------- construction queue widget & panel ----------
function projRowState(o, etas) {
  const st = stageOf(o);
  return { pct: Math.floor(o.prog * 100), line: o.hold ? 'Paused' : st.name, eta: '' };
}
function updateCQ() {
  const el = $('#cq'), P = G.projects;
  if (!P.length || UI.preview) { if (el.classList.contains('show')) { el.classList.remove('show'); el.dataset.key = ''; } return; }
  el.classList.add('show');
  const key = P.slice(0, 4).map(o => o.id + (o.hold ? 'h' : '') + (o.rush ? 'r' : '')).join(',') + ':' + P.length + ':' + G.crews;
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    el.innerHTML = `<div class="cqh"><b>Building</b><span>${P.length} going up</span></div>` +
      P.slice(0, 4).map(o => `<button class="cqr" data-cq="${o.id}"><span class="cqi">${o.kind === 'trail' ? diffBadge(o.diff, 14) : ICONS[o.type].replace(/width="30" height="30"/, 'width="22" height="22"')}</span><span class="cqm"><b>${esc(o.name)}</b><small data-l></small><span class="bar"><i data-b></i></span></span><em data-p></em></button>`).join('') +
      (P.length > 4 ? `<div class="cqmore">+${P.length - 4} more in the queue</div>` : '');
    el.querySelectorAll('[data-cq]').forEach(b => b.onclick = () => {
      sfx('click');
      const o = G.projects.find(x => x.id === +b.dataset.cq); if (o) { setTool('select'); selectObj(o); flyTo(o); }
    });
  }
  const etas = projectETAs();
  el.querySelectorAll('.cqr').forEach(r => {
    const o = G.projects.find(x => x.id === +r.dataset.cq); if (!o) return;
    const s = projRowState(o, etas);
    r.querySelector('[data-l]').textContent = s.line; r.querySelector('[data-b]').style.width = s.pct + '%'; r.querySelector('[data-p]').textContent = s.pct + '%';
    r.classList.toggle('idle', o.hold || !o.crews);
  });
}

// ---------- modals ----------
function openModal(html, locked) { UI.modal = ''; $('#mbox').classList.remove('wide'); $('#mbox').innerHTML = html; $('#modal').classList.add('show'); UI.modalLocked = !!locked; setHint(''); setTip(null); }
function closeModal() { $('#modal').classList.remove('show'); UI.modalLocked = false; UI.modal = ''; if (UI.resumeAfter) { UI.resumeAfter = false; G.paused = false; syncSpeed(); } updateHint(); }
function pauseForModal() { if (!G.paused) { G.paused = true; UI.resumeAfter = true; syncSpeed(); } }
const XBTN = '<button class="iconbtn x" data-close aria-label="Close"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2"/></svg></button>';
function bindClose() { $('#mbox').querySelectorAll('[data-close]').forEach(b => b.onclick = () => { sfx('click'); closeModal(); }); }

function drawChart() {
  const c = $('#chart'); if (!c) return; const W = c.clientWidth, H = c.clientHeight; const d = Math.min(2, window.devicePixelRatio || 1);
  c.width = W * d; c.height = H * d; const g = c.getContext('2d'); g.scale(d, d);
  const hs = G.history.slice(-30);
  if (!hs.length) { g.fillStyle = '#7a8a99'; g.font = '14px Barlow'; g.fillText('No days completed yet.', 4, 20); return; }
  const mx = Math.max(1, ...hs.map(h => Math.abs(h.profit)));
  const bw = W / 30; const mid = H / 2;
  g.strokeStyle = '#c9d3dc'; g.beginPath(); g.moveTo(0, mid); g.lineTo(W, mid); g.stroke();
  hs.forEach((h, i) => { const v = h.profit / mx * (mid - 8); g.fillStyle = v >= 0 ? '#2a9d4b' : '#d7263d'; g.fillRect(i * bw + 1, v >= 0 ? mid - v : mid, bw - 2, Math.abs(v)); });
  g.fillStyle = '#4a5b6b'; g.font = '12px Barlow'; g.fillText('+' + fmtMoney(mx), 2, 11); g.fillText('-' + fmtMoney(mx), 2, H - 3);
}
function showGuests() {
  const fb = Object.entries(G.fb).sort((a, b) => b[1].n - a[1].n);
  const good = fb.filter(f => f[1].good).slice(0, 6), bad = fb.filter(f => f[1].bad).slice(0, 8);
  const avgNow = skiers.length ? skiers.reduce((a, s) => a + s.happy, 0) / skiers.length : null;
  const mix = [0, 1, 2, 3].map(k => skiers.filter(s => s.skill === k).length);
  const f = (list) => list.map(([k, v]) => `<div class="fb ${v.good ? 'good' : 'bad'}"><span>“${esc(v.text)}”</span><b>${Math.max(1, Math.round(v.n))}</b></div>`).join('') || '<p>Nothing yet.</p>';
  openModal(`${XBTN}<h2>Guests</h2>
  <div class="grid2"><div><div class="big">${starsHTML(stars())}</div><p>Rating ${stars().toFixed(1)} of 5 · reputation ${Math.round(G.rep)}</p></div>
  <div class="kv"><span>On the mountain</span><b>${skiers.length}</b><span>Mood right now</span><b>${avgNow === null ? '-' : Math.round(avgNow) + ' / 100'}</b><span>Biggest crowd</span><b>${G.bestDay.toLocaleString()}</b><span>Guests welcomed</span><b>${G.totalVisitors.toLocaleString()}</b></div></div>
  ${skiers.length ? `<p>Skill mix now: ${mix.map((n, i) => `${SKILL[i]} ${n}`).join(' · ')}</p>` : ''}
  <h3>What guests complain about</h3>${f(bad)}<h3>What guests love</h3>${f(good)}`);
  bindClose();
}
function showGoals() {
  openModal(`${XBTN}<h2>Goals</h2><p>Milestones for your resort.</p>${GOALS.map(g => `<div class="goal ${G.goals[g.id] === true ? 'done' : ''}"><span class="ck">${G.goals[g.id] === true ? '✓' : ''}</span><span><b>${g.t}</b><small>${g.d}</small></span></div>`).join('')}`);
  bindClose();
}
function showMenu() {
  pauseForModal();
  openModal(`${XBTN}<h2>${esc(G.name)}</h2><p>Mountain #${G.seed}</p>
  <div class="row"><button class="btn dark" data-close>Resume</button><button class="btn" id="mSave">Save now</button><button class="btn" id="mMap">Trail map</button><button class="btn" id="mNew">New game</button><button class="btn" id="mHelp">How to play</button></div>
  <h3>Save code</h3><p>Your game autosaves in this browser. Copy the code to keep it safe or move it to another device.</p>
  <div class="field"><textarea id="mCode" aria-label="Save code" spellcheck="false"></textarea></div>
  <div class="row"><button class="btn" id="mCopy">Copy code</button><button class="btn" id="mLoad">Load from code</button><span id="mMsg" style="align-self:center;color:var(--ink2);font-size:14px"></span></div>
  <h3>Display</h3><div class="row"><button class="btn" id="mLab">Labels: ${['hidden', 'when zoomed in', 'always'][UI.labels]}</button><button class="btn" id="mShadow">Shadows: ${R.r.shadowMap.enabled ? 'on' : 'off'}</button></div>`);
  bindClose();
  $('#mCode').value = exportCode();
  $('#mSave').onclick = () => { saveGame(); $('#mMsg').textContent = 'Saved.'; };
  $('#mCopy').onclick = () => { const t = $('#mCode'); t.select(); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => $('#mMsg').textContent = 'Copied.', () => { document.execCommand && document.execCommand('copy'); $('#mMsg').textContent = 'Selected: copy it with your keyboard.'; }); };
  $('#mLoad').onclick = () => { try { const d = importCode($('#mCode').value); loadGame(d); closeModal(); toast('Game loaded.', 'good'); } catch (e) { $('#mMsg').textContent = 'That code did not work.'; } };
  $('#mNew').onclick = () => showStart();
  $('#mMap').onclick = () => showTrailMap();
  $('#mHelp').onclick = () => showHelp();
  $('#mLab').onclick = () => { UI.labels = (UI.labels + 1) % 3; $('#mLab').textContent = 'Labels: ' + ['hidden', 'when zoomed in', 'always'][UI.labels]; };
  $('#mShadow').onclick = () => { setShadows(!R.r.shadowMap.enabled); $('#mShadow').textContent = 'Shadows: ' + (R.r.shadowMap.enabled ? 'on' : 'off'); };
}
function setShadows(on) {
  R.r.shadowMap.enabled = on; R.sun.castShadow = on;
  R.scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m.needsUpdate = true); } });
  try { localStorage.setItem('powderline-shadows', on ? '1' : '0'); } catch (e) { }
}
function showHelp() {
  openModal(`${XBTN}<h2>How to play</h2>
  <p>Build the ski area of your dreams. It is always a bright day with perfect snow: no budget, no seasons, just building, and skiing what you built.</p>
  <h3>Your mountain</h3><p>Ten of the mountains are real: their ground is built from public elevation data, so the ridges, bowls, chutes and gullies are where they are in real life. Your lifts and runs are your own; nothing of the real resort is placed for you. The made-up mountain is generated from a seed.</p>
  <h3>Getting started</h3><p>1. Pick <b>Lifts</b> and click near the parking lot for the bottom station, then up the slope for the top. 2. Shape the line on the side profile: drag towers to move them, drag up or down to change their height, click above the line to add one. Red dashes mean the chairs would drag through the snow. Press <b>Build this lift</b> (or Enter). 3. Pick <b>Trails</b> and drag from the lift top back down. Guests start arriving on their own.</p>
  <h3>Shape the mountain</h3><p><b>Terrain</b> brushes raise, lower, flatten and smooth the ground, clear glades and plant forest. Lifts and trails re-fit to the new ground. The slope colours are exact: green under 14°, blue to 22°, black to 31°, double black to 45°, purple cliffs beyond. Hover anywhere to read the angle. A trail is rated by its steepest 30 m stretch.</p>
  <h3>Make it yours</h3><p><b>Park</b> places jumps, rails, a halfpipe, slalom gates and decorations (R rotates). Select a built chairlift and choose <b>Edit towers</b> to reopen its profile and reshape it.</p>
  <h3>Lifts</h3><p>Magic carpets and T-bars suit gentle beginner slopes. Chairlifts and gondolas carry the most people. The <b>Aerial Tram</b> is different: two 60-person cabins shuttle back and forth on long, high spans with few towers, so it can climb to a rocky summit where nothing else fits, but it moves fewer people per hour.</p>
  <h3>Weather and wind</h3><p>The weather moves through bluebird days, cloud, snow showers, heavy snowfall, blizzards and high winds; open the weather button in the top bar to see what is coming or to fix one. When gusts at the top of a lift pass what it can take, it goes on <b>wind hold</b>: chairs stop and rock, the queue waits, and it restarts once the wind drops. Gondolas and lifts on exposed ridges stop first; T-bars and lines kept low in the trees keep running longest. The lift designer shows how sheltered a line is and the wind speed it stops at. In a strong wind, snow streams off the ridges and the trees bend.</p>
  <h3>Powder and avalanches</h3><p>Snow that falls piles up: the top bar shows how much is new. Every few centimetres every run is buried in untracked powder, which good skiers love and beginners find hard work. Watch the first guests carve their lines into it until the run is skied out. When the storm ends, a <b>Snowcat Garage</b> sends out groomers that bring the runs set to be groomed back to corduroy; you can watch the fresh stripes appear behind them. In a storm, black and double black runs in open terrain above the trees close for <b>avalanche danger</b>. When the snow stops, ski patrol works through them one at a time, sets off a charge and a small slide, then opens the run to fresh powder. A <b>Ski Patrol HQ</b> makes the work go faster.</p>
  <h3>Go skiing</h3><p>Pick <b>Ski</b> and click anywhere to drop in, or press <b>Ski it</b> on a trail. Steer with <b>A/D</b> or the arrow keys, <b>W</b> to tuck, <b>S</b> to brake, <b>Space</b> to pop a jump, <b>V</b> to switch camera. Hit the kickers for big air. Stop near a lift to ride it back up.</p>
  <h3>Happy guests</h3><p>Guests want variety, short lines, food up the hill and a way back to the base. Click any skier to read their mind.</p>
  <h3>Controls</h3><div class="kbdlist"><kbd>Drag</kbd><span>Move the map (two fingers on touch)</span><kbd>Right-drag</kbd><span>Rotate and tilt (or Ctrl+drag, Q/E, Z/X)</span><kbd>Wheel</kbd><span>Zoom (pinch on touch)</span><kbd>WASD</kbd><span>Move the camera</span><kbd>1-8</kbd><span>Inspect, Lifts, Trails, Build, Terrain, Park, Ski, Remove</span><kbd>[ ]</kbd><span>Brush size (Terrain)</span><kbd>R</kbd><span>Rotate (Park)</span><kbd>Space</kbd><span>Pause / play guests</span><kbd>H / C</kbd><span>Home view / centre on selection</span><kbd>M</kbd><span>Labels</span><kbd>P</kbd><span>Trail map</span><kbd>G</kbd><span>Slope colours</span><kbd>Esc</kbd><span>Cancel / deselect</span><kbd>Del</kbd><span>Remove selected</span></div>
  <div class="row"><button class="btn dark" data-close>Got it</button></div>`);
  bindClose();
}
function showSeasonSummary(s) {
  openModal(`<h1>Season ${s.year} wrap</h1><p>The lifts are spinning down for summer. Here is how ${esc(G.name)} did.</p>
  <div class="grid2" style="margin-top:12px"><div><div class="big">${s.visitors.toLocaleString()}</div><p>visitors</p></div><div><div class="big" style="color:${s.profit >= 0 ? 'var(--green)' : 'var(--red)'}">${fmtMoney(s.profit)}</div><p>operating profit</p></div>
  <div><div class="big">${fmtMoney(s.inc)}</div><p>income</p></div><div><div class="big">${s.best.toLocaleString()}</div><p>best day</p></div></div>
  <p>Construction spending: ${fmtMoney(s.build)} · Rating ${stars().toFixed(1)} stars</p>
  <p>Your crews get a short building season before season ${s.year + 1} opens on ${dateLabel(0)}.</p>
  <div class="row"><button class="btn pri" data-close>Start the building season</button></div>`, true);
  bindClose();
}
function gameOver() {
  G.paused = true; syncSpeed();
  openModal(`<h1>Bankrupt</h1><p>The bank has called in its loans. ${esc(G.name)} closes its gates after ${G.year > 1 ? G.year - 1 + ' seasons and ' : ''}${Math.max(0, G.day + 1)} days.</p><div class="row"><button class="btn pri" id="goNew">Try a new mountain</button></div>`, true);
  $('#goNew').onclick = () => showStart();
}
