// ---------- save / load ----------
const SAVE_KEY = 'powderline-save-v4';
const projSave = o => o.built ? undefined : { cost: Math.round(o.cost), work: o.work, done: o.done, rush: o.rush, hold: o.hold, tc: o.treesCut };
function serialize() {
  const bld = b => ({ id: b.id, type: b.type, cx: b.cx, cy: b.cy, name: b.name, cost: b.cost, p: projSave(b) });
  const lift = L => ({ man: L.man ? L.man.map(m => ({ t: +m.t.toFixed(4), h: +m.h.toFixed(1) })) : undefined, id: L.id, type: L.type, x0: Math.round(L.x0), y0: Math.round(L.y0), x1: Math.round(L.x1), y1: Math.round(L.y1), name: L.name, open: L.open, rs: L.ridesSeason, cost: L.cost, p: projSave(L) });
  const trail = t => ({ id: t.id, pts: t.pts.map(p => [Math.round(p[0]), Math.round(p[1])]), w: t.w, name: t.name, open: t.open, groom: t.groom, made: Math.round(t.made), state: t.state, rs: t.runsSeason, cost: t.cost, p: projSave(t) });
  return {
    v: 4, seed: G.seed, name: G.name, rep: G.rep, goals: G.goals, bestDay: G.bestDay, totalVisitors: G.totalVisitors, nid: G.nid, fb: G.fb, skied: G.skied, bestAir: G.bestAir,
    blds: G.blds.map(bld), lifts: G.lifts.map(lift), trails: G.trails.map(trail),
    mode: G.mode, decor: G.decor.map(d => ({ id: d.id, type: d.type, x: Math.round(d.x * 10) / 10, y: Math.round(d.y * 10) / 10, rot: +d.rot.toFixed(3) })), td: terrDiff(), te: treeEdits(),
    projects: G.projects.map(o => ({ k: o.kind, d: o.kind === 'lift' ? lift(o) : o.kind === 'trail' ? trail(o) : bld(o) })),
  };
}
function saveGame(quiet) {
  if (!G || !G.seed || UI.preview) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(serialize())); } catch (e) { if (!quiet) toast('Could not save in this browser. Use the save code in the menu.', 'bad'); }
}
function loadSaved() { try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function exportCode() { try { return 'PL4:' + btoa(unescape(encodeURIComponent(JSON.stringify(serialize())))); } catch (e) { return ''; } }
function importCode(s) { s = s.trim(); if (s.startsWith('PL4:')) s = s.slice(4); else throw new Error('old'); return JSON.parse(decodeURIComponent(escape(atob(s)))); }

let worldSeed = null;
function setupWorld(seed) {
  if (worldSeed === seed && !worldEdited) return;
  genTerrain(seed); findPeaks(seed); HT0 = new Float32Array(HT); genTrees(seed); treeGenN = trees.length; initPaint();
  worldSeed = seed; worldEdited = false; if (R.worldSeed === seed) R.worldSeed = null;
}
function resetRuntime() { skiers = []; arrivals = []; cats = []; gunsOn = []; parts = []; UI.sel = null; UI.hover = null; followSkier = null; UI.liftStart = null; UI.trailRaw = null; }

function placeStarter() {
  const P = BLD_TYPES.parking;
  let spot = null;
  if (SITE) { // real terrain: the lowest broad, gentle spot in the lower part of the map, not far off centre
    let best = 1e9;
    for (let cy = GH - 12; cy > GH * 0.5; cy -= 2) for (let cx = 24; cx < GW - P.w - 28; cx += 3) {
      const x = (cx + P.w / 2) * CELL, y = (cy + P.h / 2) * CELL, sc = hAt(x, y) - H0 + Math.abs(x - WM / 2) * 0.12 + slopeAt(x, y) * 4;
      if (sc >= best) continue;
      if (bldCheck('parking', cx, cy).ok && bldCheck('lodge', cx + P.w + 1, cy - 1).ok) { best = sc; spot = [cx, cy]; }
    }
  }
  if (!spot) outer: for (let r = 0; r < 60; r++) for (const dx of [0, -r, r]) for (let cy = GH - 26; cy > GH - 50; cy -= 2) {
    const cx = Math.floor(GW / 2 - P.w / 2) + dx;
    if (bldCheck('parking', cx, cy).ok && bldCheck('lodge', cx + P.w + 1, cy - 1).ok) { spot = [cx, cy]; break outer; }
  }
  if (!spot) spot = [Math.floor(GW / 2 - 3), GH - 10];
  addBuilding('parking', spot[0], spot[1]);
  addBuilding('lodge', spot[0] + P.w + 1, spot[1] - 1);
  return spot;
}
function cameraHome(smooth) {
  const p = G.blds.find(b => b.type === 'parking');
  const x = p ? p.x + 60 : WM / 2, y = p ? p.y - 420 : HM * 0.6;
  if (smooth) flyCam({ x, y, dist: 1250, yaw: 0, pitch: 0.34 });
  else { Object.assign(UI.cam, { x, y, yaw: 0, pitch: 0.34, dist: 1250, h: undefined }); UI.fly = null; }
}
function newGame(opts) {
  setupWorld(opts.seed);
  resetRuntime();
  G = newGameState(opts);
  UI.preview = false;
  placeStarter();
  refreshTerrain(); rebuildNetwork();
  perfectWeather(); snowReset(); conditionsUpdate(); planDay();
  cameraHome(); syncSpeed(); setTool('select'); updateTop();
  saveGame(true);
}
function addSaved(k, d) {
  const P = d.p ? { cost: d.p.cost, work: d.p.work, done: d.p.done, rush: d.p.rush, hold: d.p.hold } : null;
  let o;
  if (k === 'bld') o = addBuilding(d.type, d.cx, d.cy, { id: d.id, name: d.name, project: P });
  else if (k === 'lift') { o = addLift(d.type, d.x0, d.y0, d.x1, d.y1, { id: d.id, name: d.name, open: d.open, project: P }); o.ridesSeason = d.rs || 0; if (d.man && d.man.length) { o.man = d.man; computeLift(o); } }
  else { o = addTrail(d.pts, d.w, { id: d.id, name: d.name, open: d.open, groom: d.groom, made: d.made, state: d.state, project: P }); o.runsSeason = d.rs || 0; if (d.p) o.treesCut = d.p.tc || 0; }
  if (d.cost) o.cost = d.cost;
  return o;
}
function loadGame(d) {
  setupWorld(d.seed);
  resetRuntime();
  G = newGameState({ seed: d.seed, name: d.name });
  UI.preview = false;
  for (const k of ['rep', 'goals', 'bestDay', 'totalVisitors', 'fb', 'skied', 'bestAir']) if (d[k] !== undefined) G[k] = d[k];
  try { applyTerrDiff(d.td); applyTreeEdits(d.te); } catch (e) { console.error(e); }
  for (const b of d.blds) addSaved('bld', b);
  for (const L of d.lifts) addSaved('lift', L);
  for (const t of d.trails) addSaved('trail', t);
  for (const p of d.projects || []) addSaved(p.k, p.d);
  for (const e of d.decor || []) if (DECOR[e.type]) addDecor(e.type, e.x, e.y, e.rot, { id: e.id });
  const all = [...G.blds, ...G.lifts, ...G.trails, ...G.projects, ...G.decor];
  G.nid = Math.max(d.nid || 1, ...all.map(o => o.id + 1));
  allocCrews();
  refreshTerrain(); rebuildNetwork(); conditionsUpdate(); updateParkCounts();
  perfectWeather(); snowReset(); G.clock = DAY_T; G.paused = false;
  planDay();
  cameraHome(); syncSpeed(); setTool('select'); updateTop();
}

// ---------- start screen ----------
let previewSeed = 0;
function showPreview(seed) {
  previewSeed = seed;
  setupWorld(seed); resetRuntime();
  G = newGameState({ seed, money: 0 }); G.clock = 10.5 * 3600; UI.preview = true; G.paused = true;
  refreshTerrain(); buildHash();
  Object.assign(UI.cam, { x: WM / 2, y: HM * 0.5, yaw: UI.cam.yaw || 0.5, pitch: 0.42, dist: 4300, h: undefined }); UI.fly = null; camVel.x = camVel.y = camVel.yaw = 0;
}
const randSeed = () => Math.floor(Math.random() * 99999) + 1;
const defaultSeed = () => SITES_OK && SITES[0].H ? SITES[0].seed : randSeed();
function siteVert(s) { if (s.vert === undefined && s.H) { let a = 1e9, b = -1e9; for (const v of s.H) { if (v < a) a = v; if (v > b) b = v; } s.vert = Math.round(b - a); } return s.vert || 0; }
function showStart() {
  const saved = loadSaved();
  if (!UI.preview) showPreview(defaultSeed());
  const real = SITES.filter(s => s.H);
  const card = (seed, title, sub) => `<button class="site${previewSeed === seed || (seed === 'gen' && !siteBySeed(previewSeed)) ? ' on' : ''}" data-seed="${seed}"><b>${title}</b><small>${sub}</small></button>`;
  openModal(`<h1>Powderline</h1><p style="font-size:17px;color:var(--ink)">Pick a real mountain, then build a ski area on it: string lifts up its ridges, cut trails down its faces, and ride and ski what you built.</p>
  <div class="sites">${real.map(s => card(s.seed, esc(s.name), `${esc(s.region)} · ${siteVert(s).toLocaleString('en-US')} m vertical`)).join('')}${card('gen', 'Made-up mountain', 'A new generated mountain')}</div>
  <p class="sblurb" id="sBlurb"></p>
  <div class="field"><label for="sName">Resort name</label><input type="text" id="sName" value="${esc(pick(['Whitepine Peak', 'Larch Valley', 'Cold Spring Basin', 'Granite Ridge', 'Silverhorn', 'Powder Mountain', 'Alder Bowl', 'Sky Pilot']))}" maxlength="30"></div>
  <div class="row" style="margin-top:16px"><button class="btn pri" id="sGo">Start building</button>${saved ? `<button class="btn dark" id="sCont">Continue ${esc(saved.name)}</button>` : ''}<button class="btn" id="sHelp">How to play</button></div>
  ${real.length ? '<p class="credit">Real mountains use public elevation data (Terrain Tiles on AWS Open Data: USGS 3DEP, Land Tirol and others). Lifts, runs and buildings are yours to place.</p>' : ''}`, true);
  const blurb = () => { const s = siteBySeed(previewSeed); $('#sBlurb').textContent = s ? s.blurb : `Mountain #${previewSeed}. Pick it again for another one.`; };
  blurb();
  $('#mbox').querySelectorAll('.site').forEach(b => b.onclick = () => {
    sfx('click');
    const sd = b.dataset.seed;
    showPreview(sd === 'gen' ? randSeed() : +sd);
    $('#mbox').querySelectorAll('.site').forEach(x => x.classList.toggle('on', x === b));
    blurb();
  });
  $('#sName').onkeydown = e => e.stopPropagation();
  $('#sGo').onclick = () => { ensureAudio(); const name = $('#sName').value.trim() || 'Powderline'; newGame({ seed: previewSeed, name }); closeModal(); sfx('bell'); };
  if (saved) $('#sCont').onclick = () => { ensureAudio(); try { loadGame(saved); closeModal(); toast(`Welcome back to <b>${esc(G.name)}</b>.`, 'good'); } catch (e) { console.error(e); toast('That save could not be loaded.', 'bad'); } };
  $('#sHelp').onclick = () => { const back = () => showStart(); showHelp(); $('#mbox').querySelectorAll('[data-close]').forEach(b => b.onclick = back); };
}

// ---------- boot ----------
let lastT = 0;
function loop(t) {
  const rdt = Math.min(0.1, (t - lastT) / 1000 || 0); lastT = t;
  try {
    if (!UI.preview) {
      if (!UI.ski && !UI.ride) keyCam(rdt);
      skiUpdate(rdt);
      simUpdate(rdt);
      builderTick(rdt);
      if (UI.brushing && UI.mouse.w) brushApply(UI.mouse.w, rdt);
      flushRefresh(rdt);
      if (followSkier && followSkier.gone) { followSkier = null; updateHint(); }
      camStep(rdt);
      if (!UI.pan && !UI.pinch && (UI.tool === 'select' || UI.tool === 'bulldoze')) { UI.hovT = (UI.hovT || 0) + rdt; if (UI.hovT > 0.15) { UI.hovT = 0; updatePreview(); } }
    } else { UI.cam.yaw += rdt * 0.05; }
    render(rdt);
    if (!UI.preview) {
      updateTip(); updateNavUI();
      uiTimer += rdt; if (uiTimer > 0.3) { uiTimer = 0; updateTop(); updAudio(); updateHint(); }
      UI.inspT += rdt; if (UI.inspT > 0.6) { UI.inspT = 0; if (!$('#insp').matches(':hover')) renderInsp(false); }
      goalTimer += rdt; if (goalTimer > 3) { goalTimer = 0; checkGoals(); }
    } else setTip(null);
  } catch (e) { console.error(e); }
  requestAnimationFrame(loop);
}
function boot() {
  if (typeof THREE === 'undefined') { $('#loading').innerHTML = '<div style="max-width:420px;text-align:center;padding:20px">Powderline needs the three.js 3D library, which could not be downloaded. Check your connection and reload the page.</div>'; return; }
  try { initRenderer(); } catch (e) { console.error(e); $('#loading').innerHTML = '<div style="max-width:420px;text-align:center;padding:20px">Your browser could not start WebGL, which Powderline needs for its 3D view.</div>'; return; }
  try { if (localStorage.getItem('powderline-shadows') === '0') setShadows(false); } catch (e) { }
  resize();
  window.addEventListener('resize', resize);
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', e => { UI.ptrs.delete(e.pointerId); UI.pan = null; UI.pinch = null; UI.trailRaw = null; UI.trailPrev = null; });
  cv.addEventListener('pointerleave', () => { UI.hover = null; UI.mouse.w = null; setTip(null); });
  cv.addEventListener('wheel', onWheel, { passive: false });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => { if (e.key === ' ' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') UI.spaceDown = true; onKey(e); });
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', () => keys.clear());
  document.querySelectorAll('.tool[data-tool]').forEach(b => b.onclick = () => { ensureAudio(); sfx('click'); setTool(UI.tool === b.dataset.tool && b.dataset.tool !== 'select' ? 'select' : b.dataset.tool); });
  bindRide();
  bindSkiPad();
  document.querySelectorAll('.tool[data-panel]').forEach(b => b.onclick = () => { ensureAudio(); sfx('click'); ({ guests: showGuests, goals: showGoals, map: showTrailMap })[b.dataset.panel](); });
  document.querySelectorAll('#speed button').forEach(b => b.onclick = () => { ensureAudio(); setSpeed(+b.dataset.sp); });
  bindNav(); bindSearch();
  $('#wx').onclick = e => { e.stopPropagation(); ensureAudio(); sfx('click'); showWeather(); };
  document.addEventListener('pointerdown', e => { const p = $('#wxPop'); if (p.classList.contains('show') && !p.contains(e.target) && e.target.closest('#wx') === null) p.classList.remove('show'); });
  try { const w = localStorage.getItem('powderline-wx'); if (w && (w === 'auto' || WX_PRESETS[w])) WX.lock = w; } catch (e) { }
  $('#bSound').onclick = () => { toggleMute(); };
  $('#sndW').style.display = AU.muted ? 'none' : '';
  $('#bMenu').onclick = () => { ensureAudio(); sfx('click'); showMenu(); };
  $('#rname').onclick = () => { if (!UI.preview) showMenu(); };
  $('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal' && !UI.modalLocked) closeModal(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(true); });
  // unpack the real mountains first (a moment), then show the start screen
  const go = () => { performance.mark('pl-sites-done'); $('#loading').remove(); showPreview(defaultSeed()); showStart(); requestAnimationFrame(loop); };
  performance.mark('pl-sites');
  if (SITES_OK) Promise.all(SITES.map(s => siteReady(s).catch(e => console.error(e)))).then(go, go); else go();
}
setTimeout(boot, 30);
