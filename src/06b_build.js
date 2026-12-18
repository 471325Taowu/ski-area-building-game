// ---------- construction ----------
const WORK_START = 7 * 3600, WORK_END = 19 * 3600, PRE_RATE = 5;
const CREW_WAGE = 1000, CREW_HIRE = 25000, CREW_MAX = 10, RUSH_FEE = 0.25;
const STAGES = {
  lift: [[0.12, 'Clearing the line'], [0.3, 'Pouring foundations'], [0.6, 'Flying in towers'], [0.75, 'Building terminals'], [0.9, 'Stringing the cable'], [1, 'Hanging chairs and load testing']],
  carpet: [[0.25, 'Grading the slope'], [0.8, 'Laying the belt'], [1, 'Testing']],
  trail: [[0.15, 'Flagging the line'], [0.55, 'Cutting trees'], [0.85, 'Grading the slope'], [1, 'Snow and signage']],
  bld: [[0.15, 'Site preparation'], [0.35, 'Pouring the foundation'], [0.65, 'Framing'], [0.9, 'Walls and roof'], [1, 'Finishing touches']],
  parking: [[0.3, 'Clearing and grading'], [0.85, 'Paving'], [1, 'Painting the lines']],
  snowgun: [[0.5, 'Trenching the water line'], [1, 'Installing the gun']],
};
let refreshQ = new Set(), refreshT = 0;

function stagesOf(o) { return o.kind === 'lift' ? (o.type === 'carpet' ? STAGES.carpet : STAGES.lift) : o.kind === 'trail' ? STAGES.trail : (STAGES[o.type] || STAGES.bld); }
function stageOf(o) {
  const S = stagesOf(o), p = o.built ? 1 : o.prog;
  let i = 0; while (i < S.length - 1 && p >= S[i][0]) i++;
  const a = i ? S[i - 1][0] : 0, b = S[i][0];
  return { i, n: S.length, name: S[i][1], f: clamp((p - a) / (b - a), 0, 1) };
}
function clearFrac(o) { if (o.built) return 1; if (o.kind === 'lift') return o.type === 'carpet' ? 1 : clamp(o.prog / 0.12, 0, 1); if (o.kind === 'trail') return clamp((o.prog - 0.15) / 0.4, 0, 1); return 1; }
function gradeFrac(o) { if (o.built) return 1; return o.kind === 'trail' ? clamp((o.prog - 0.55) / 0.3, 0, 1) : 0; }

function liftWork(type, len, towers) {
  const k = { carpet: [6, 40, 0], tbar: [16, 60, 1.5], double: [26, 45, 2], quad: [40, 40, 2.5], six: [54, 35, 2.5], gondola: [80, 30, 3], tram: [110, 28, 8] }[type];
  return k[0] + len / k[1] + towers * k[2];
}
const BLD_WORK = { parking: 10, lodge: 40, hut: 32, rental: 14, school: 16, patrol: 10, garage: 26, snowgun: 2, hotel: 110 };
function projWork(o) {
  if (o.kind === 'lift') return liftWork(o.type, o.len, o.towers.length);
  if (o.kind === 'trail') return trailWork(o.len, o.treesCut || 0);
  return BLD_WORK[o.type] * (o.type === 'hut' && o.z > TL - 60 ? 1.3 : 1);
}
const trailWork = (len, nt) => 3 + len / 90 + nt * 0.015;
function maxCrews(o) {
  if (o.kind === 'lift') return o.type === 'carpet' ? 2 : o.type === 'tbar' ? 3 : 4;
  if (o.kind === 'trail') return 3;
  return { snowgun: 1, parking: 2, patrol: 2, rental: 2, hotel: 4 }[o.type] || 3;
}
function addProject(o, P) {
  P = P === true ? {} : P;
  o.built = false; o.cost = P.cost || o.cost || 0; o.work = P.work || projWork(o); o.done = P.done || 0;
  o.rush = !!P.rush; o.hold = !!P.hold; o.crews = 0; o.prog = o.done / o.work; o.vstep = -1; o.rv = 0;
  G.projects.push(o);
  allocCrews();
}
function allocCrews() {
  let left = G.crews;
  for (const o of G.projects) o.crews = 0;
  const order = [...G.projects.filter(o => o.rush), ...G.projects.filter(o => !o.rush)];
  for (const o of order) { if (o.hold || left <= 0) continue; const n = Math.min(maxCrews(o), left); o.crews = n; left -= n; }
  return left;
}
function workOverlap(from, dt) {
  const seg = (a, b) => Math.max(0, Math.min(b, WORK_END) - Math.max(a, WORK_START));
  const end = from + dt;
  if (end <= 86400) return seg(from, end);
  return seg(from, 86400) + seg(0, end - 86400);
}
const isWorkTime = (c = G.clock) => c >= WORK_START && c < WORK_END;
function wxFactor() { return { storm: 0.25, snow: 0.75, rain: 0.7 }[G.wx.cond] || 1; }
function buildTick(from, dt) {
  if (isBuilder()) return;
  if (!G.projects.length || dt <= 0) return;
  allocCrews();
  const wh = workOverlap(from, dt) / 3600, all = dt / 3600, wf = wxFactor();
  let fin = null;
  for (const o of G.projects) {
    if (!o.crews) continue;
    const h = o.rush ? all : wh; if (h <= 0) continue;
    o.done = Math.min(o.work, o.done + o.crews * h * wf);
    o.prog = o.done / o.work;
    projStep(o);
    if (o.done >= o.work - 1e-6) (fin || (fin = [])).push(o);
  }
  if (fin) for (const o of fin) completeProject(o);
}
function projStep(o) {
  const vs = Math.floor(o.prog * 60);
  if (vs === o.vstep) return;
  o.vstep = vs; o.rv++;
  const st = stageOf(o).i;
  if (st !== o.stage) { o.stage = st; o.rv++; }
  if ((o.kind === 'trail' && o.prog > 0.14) || (o.kind === 'lift' && o.prog < 0.14)) refreshQ.add(o);
}
function flushRefresh(rdt) {
  refreshT += rdt;
  if (!refreshQ.size || refreshT < 0.35) return;
  refreshT = 0;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const o of refreshQ) { const b = objBounds(o); x0 = Math.min(x0, b[0]); x1 = Math.max(x1, b[1]); y0 = Math.min(y0, b[2]); y1 = Math.max(y1, b[3]); }
  refreshQ.clear();
  refreshTerrain(x0, x1, y0, y1);
}
function completeProject(o) {
  const i = G.projects.indexOf(o); if (i >= 0) G.projects.splice(i, 1);
  refreshQ.delete(o);
  o.built = true; o.prog = 1; o.crews = 0; o.rush = false; o.hold = false; o.rv++;
  if (o.kind === 'lift') G.lifts.push(o); else if (o.kind === 'trail') G.trails.push(o); else G.blds.push(o);
  refreshObj(o); rebuildNetwork(); conditionsUpdate(); replanIfMorning();
  allocCrews();
  celebrate(o);
  if (o.kind === 'lift') toast(`<b>${esc(o.name)}</b> is running · ${o.T.name}${o.topOpts && !o.topOpts.trails.length ? '<br><small>No run down from the top yet. Select the lift and choose Plan runs.</small>' : ''}`, 'good', 6000);
  else if (o.kind === 'trail') toast(`${diffBadge(o.diff, 12)} <b>${esc(o.name)}</b> is open for skiing · ${fmtDist(o.len)}`, 'good', 5500);
  else toast(`<b>${esc(o.name)}</b> is finished and open.`, 'good', 5000);
  sfx('cash');
  if (UI.sel === o) renderInsp(true);
  checkGoals();
}
function cancelProject(o) {
  const i = G.projects.indexOf(o); if (i >= 0) G.projects.splice(i, 1);
  refreshQ.delete(o);
  const refund = Math.round(o.cost * (1 - o.prog) * 0.9);
  if (refund) { G.money += refund; G.today.refunds += refund; G.season.refunds += refund; }
  refreshObj(o); allocCrews();
  return refund;
}
function rushFee(o) { return Math.round(o.cost * RUSH_FEE * (1 - o.prog) / 1000) * 1000; }
function setRush(o, on) {
  if (on === o.rush) return true;
  if (on) { const f = rushFee(o); if (f > G.money) { toast(`Not enough money to rush (${fmtMoney(f)}).`, 'bad'); sfx('error'); return false; } spend(f, 'build'); toast(`Crews on <b>${esc(o.name)}</b> now work around the clock · ${fmtMoney(f)}`, 'info'); }
  o.rush = on; return true;
}
function moveProject(o, where) {
  const L = G.projects, i = L.indexOf(o); if (i < 0) return;
  L.splice(i, 1);
  if (where === 'top') L.unshift(o); else if (where === 'up') L.splice(Math.max(0, i - 1), 0, o); else if (where === 'down') L.splice(Math.min(L.length, i + 1), 0, o); else L.push(o);
  allocCrews();
}
function hireCrew() {
  if (G.crews >= CREW_MAX) { toast(`${CREW_MAX} crews is the most you can manage.`, 'bad'); return false; }
  if (G.money < CREW_HIRE) { toast(`Hiring a crew costs ${fmtMoney(CREW_HIRE)}.`, 'bad'); sfx('error'); return false; }
  spend(CREW_HIRE, 'build'); G.crews++; allocCrews(); sfx('cash'); return true;
}
function releaseCrew() { if (G.crews <= 1) return false; G.crews--; allocCrews(); return true; }

// ---------- estimates ----------
function projectETAs() {
  const rem = new Map(), eta = new Map();
  const list = [...G.projects.filter(o => !o.hold && o.rush), ...G.projects.filter(o => !o.hold && !o.rush)];
  for (const o of list) rem.set(o, o.work - o.done);
  let t = 0, guard = 0;
  while (list.length && guard++ < 200) {
    let left = G.crews; const al = list.map(o => { const n = Math.min(maxCrews(o), left); left -= n; return n; });
    let step = Infinity; list.forEach((o, i) => { if (al[i]) step = Math.min(step, rem.get(o) / al[i]); });
    if (!isFinite(step)) break;
    t += step;
    for (let i = list.length - 1; i >= 0; i--) { const o = list[i]; if (!al[i]) continue; rem.set(o, rem.get(o) - al[i] * step); if (rem.get(o) <= 1e-6) { eta.set(o, t / wxFactor()); list.splice(i, 1); } }
  }
  return eta;
}
function etaWhen(h, rush) {
  let day = G.day, c = G.clock, need = h * 3600, guard = 0;
  while (need > 0 && guard++ < 500) {
    if (rush) { const room = 86400 - c; if (need <= room) { c += need; need = 0; } else { need -= room; c = 0; day++; } continue; }
    if (c < WORK_START) c = WORK_START;
    if (c >= WORK_END) { c = WORK_START; day++; continue; }
    const room = WORK_END - c; if (need <= room) { c += need; need = 0; } else { need -= room; c = WORK_START; day++; }
  }
  return { day, c };
}
function etaText(o, etas) {
  if (o.hold) return 'On hold';
  const h = etas.get(o); if (h === undefined) return 'Waiting for a free crew';
  const w = etaWhen(h, o.rush);
  if (w.day === G.day) return 'Done today, about ' + fmtClock(w.c);
  if (w.day === G.day + 1) return 'Done tomorrow, about ' + fmtClock(w.c);
  return 'Done ' + weekday(w.day) + ' ' + dateLabel(w.day);
}
function buildTimeText(work, maxc) {
  const crews = Math.max(1, Math.min(G.crews, maxc));
  const h = work / crews;
  const s = h < 11 ? `about ${Math.max(1, Math.round(h))} work hours` : `about ${(Math.round(h / 12 * 2) / 2).toString().replace(/\.0$/, '')} days`;
  return s + ` with ${crews} crew${crews > 1 ? 's' : ''}` + (G.projects.length ? `, after ${G.projects.length} queued` : '');
}
