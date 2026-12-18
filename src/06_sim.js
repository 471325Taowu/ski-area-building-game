// ---------- simulation ----------
const SIM_RATE = 20, CLOCK_PER_SIM = 6;
const OPEN_T = 8.5 * 3600, LAST_CHAIR_T = 16 * 3600, CLOSE_T = 16.5 * 3600, NIGHT_T = 17.25 * 3600, MORNING_T = 7 * 3600;
const SEASON_DAYS = 136; // Nov 28 .. Apr 12
const PRESEASON = -21; // building days before opening (Nov 7)
let arrivals = [], cats = [], gunsOn = [], uiTimer = 0, goalTimer = 0;

function seasonDate(day = G.day) { return new Date(2025 + G.year, 10, 28 + day); }
function dateLabel(day = G.day) { const d = seasonDate(day); return MONTHS[d.getMonth()] + ' ' + d.getDate(); }
function weekday(day = G.day) { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][seasonDate(day).getDay()]; }
function holidayName(day = G.day) {
  const d = seasonDate(day), m = d.getMonth(), dd = d.getDate(), wd = d.getDay();
  if ((m === 11 && dd >= 20) || (m === 0 && dd <= 3)) return 'Holidays';
  const nth = Math.ceil(dd / 7);
  if (m === 0 && ((wd === 1 && nth === 3) || ((wd === 6 || wd === 0) && dd >= 13 && dd <= 21))) return 'Long weekend';
  if (m === 1 && dd >= 14 && dd <= 23) return 'Presidents’ week';
  if (m === 2 && dd >= 7 && dd <= 29) return 'Spring break';
  return '';
}
function stars() { return clamp((G.rep - 28) / 12.5, 0.5, 5); }
const STAR_P = 'M8 1.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7L8 12l-4.2 2.2.8-4.7L1.2 6.2l4.7-.7z';
function starsHTML(v) {
  const full = Math.round(v * 2) / 2; let s = '';
  for (let i = 1; i <= 5; i++) {
    const f = full >= i ? 1 : full >= i - 0.5 ? 0.5 : 0, id = 'sh' + i + Math.round(v * 10);
    s += `<svg class="star" width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">${f === 0.5 ? `<defs><clipPath id="${id}"><rect width="8" height="16"/></clipPath></defs>` : ''}<path d="${STAR_P}" fill="#d5dde4"/>${f ? `<path d="${STAR_P}" fill="#e9a91b"${f === 0.5 ? ` clip-path="url(#${id})"` : ''}/>` : ''}</svg>`;
  }
  return `<span class="stars-r" role="img" aria-label="${full} of 5 stars">${s}</span>`;
}
function trailKm(openOnly = true) { let s = 0; for (const t of G.trails) if (!openOnly || (t.open && !t.closedSnow)) s += t.len; return s / 1000; }
function fairPrice() { return Math.round(26 + 9 * stars() + 6.5 * Math.sqrt(trailKm())); }
function uphillCap() { let s = 0; for (const L of G.lifts) if (L.open) s += liftCap(L); return s; }

const DAY_T = 11.75 * 3600; // it is always a bright late morning on the mountain
function appeal() {
  const km = trailKm();
  const variety = [0, 1, 2, 3].filter(d => G.trails.some(t => t.diff === d && t.open)).length;
  const lifts = G.lifts.filter(L => L.open).length;
  const has = ty => G.blds.some(b => b.type === ty) ? 1 : 0;
  return 60 * Math.sqrt(km) + 40 * variety + 15 * Math.min(lifts, 12) + 25 * has('hut') + 20 * has('lodge') + 20 * has('rental') + 20 * has('school') + 30 * has('hotel') + 12 * Math.min(10, G.decor.filter(d => DECOR[d.type].cat === 'park').length);
}
// how many guests the resort draws at once
function computeVisitors() {
  let access = false;
  for (const p of G.blds) if (p.type === 'parking') { const o = optionsAt(p.doorX, p.doorY, 80, 400, 400); if (o.lifts.some(L => L.open && L.ease <= 2)) access = true; }
  if (!access) return { n: 0, why: 'noaccess' };
  let cap = 0; for (const b of G.blds) { if (b.type === 'parking') cap += BLD_TYPES.parking.cap * 0.45; if (b.type === 'hotel') cap += BLD_TYPES.hotel.beds; }
  const v = (20 + appeal() * (0.6 + G.rep / 80)) * 0.45;
  return { n: Math.round(Math.min(v, cap)), capped: v > cap, cap: Math.round(cap) };
}
function perfectWeather() { Object.assign(G.wx, { cond: 'sunny', hi: -4, lo: -9, newSnow: 0, base: 160, amt: 0, rain: 0, dry: 0 }); }
function planDay() { G.forecast = computeVisitors(); arrivals = []; }
function conditionsUpdate() { for (const t of G.trails) { t.snowDepth = 160; t.closedSnow = !!t.avyClosed; if (t.state !== 'powder') t.state = 'groomed'; } }
function morning() {}
function endOfDay() {}
function applySpring() { if (G.wx.hi > 4) for (const t of G.trails) if (t.state !== 'groomed' || G.wx.hi > 7) t.state = 'slush'; }

function simUpdate(rdt) {
  if (G.paused) return;
  let dt = rdt * SIM_RATE * G.speed;
  while (dt > 0) { const h = Math.min(dt, 0.5); simStep(h); dt -= h; }
}
function simStep(dt) {
  G.clock = DAY_T; G.liftsRunning = true; G.simT = (G.simT || 0) + dt;
  // a gentle flurry now and then keeps the snow fresh
    // guests keep arriving while there is room
  G.forecastT = (G.forecastT || 0) - dt;
  if (G.forecastT <= 0) { G.forecast = computeVisitors(); G.forecastT = 60; }
  const want = G.forecast ? G.forecast.n : 0;
  if (skiers.length < want) {
    G.spawnAcc = (G.spawnAcc || 0) + dt * Math.max(0.08, (want - skiers.length) / 50);
    const parks = G.blds.filter(b => b.type === 'parking');
    while (G.spawnAcc >= 1 && parks.length) { G.spawnAcc -= 1; spawnSkier(pick(parks)); G.today.visitors++; G.totalVisitors++; }
  }
  for (const t of G.trails) t.count = 0;
  for (const s of skiers) if (s.st === ST.SKI && s.trail) s.trail.count++;
  for (const L of G.lifts) updLift(L, dt);
  for (let i = 0; i < skiers.length; i++) { const s = skiers[i]; if (!s.gone) updSkier(s, dt); }
  if (skiers.some(s => s.gone)) skiers = skiers.filter(s => !s.gone);
  G.dayStats.peak = Math.max(G.dayStats.peak, skiers.length);
  if (skiers.length > G.bestDay) G.bestDay = skiers.length;
  // reputation follows how happy the guests are right now
  G.repT = (G.repT || 0) + dt;
  if (G.repT > 20) { G.repT = 0; if (skiers.length >= 5) { const avg = skiers.reduce((a, s) => a + s.happy, 0) / skiers.length; G.rep = clamp(G.rep * 0.96 + avg * 0.04, 0, 100); G.lastAvgHappy = avg; } }
  updParticles(dt);
}

// ---------- goals ----------
const GOALS = [
  { id: 'lift', t: 'First chair', d: 'Build any lift near your parking lot.', f: () => G.lifts.length > 0 },
  { id: 'trail', t: 'First tracks', d: 'Draw a trail that starts at the top of a lift.', f: () => G.lifts.some(L => L.topOpts && L.topOpts.trails.length) },
  { id: 'skied', t: 'Test pilot', d: 'Ski one of your own trails.', f: () => !!G.skied },
  { id: 'mix', t: 'Something for everyone', d: 'Have a green, a blue and a black run.', f: () => [0, 1, 2].every(d => G.trails.some(t => t.diff === d)) },
  { id: 'food', t: 'Fuel the crowd', d: 'Build a Mountain Hut up on the hill.', f: () => G.blds.some(b => b.type === 'hut') },
  { id: 'park', t: 'Send it', d: 'Put three terrain park features on a trail.', f: () => G.trails.some(t => (t.park || 0) >= 3) },
  { id: 'crowd', t: 'Busy hill', d: 'Have 150 guests on the mountain at once.', f: () => skiers.length >= 150 },
  { id: 'express', t: 'Express service', d: 'Build an Express Quad, Bubble Six or Gondola.', f: () => G.lifts.some(L => L.T.express) },
  { id: 'dbl', t: 'Experts only', d: 'Build a double black diamond run.', f: () => G.trails.some(t => t.diff === 3) },
  { id: 'air', t: 'Big air', d: 'Get 2 seconds of airtime while skiing.', f: () => (G.bestAir || 0) >= 2 },
  { id: 'stars3', t: 'Three stars', d: 'Reach a 3-star rating.', f: () => stars() >= 3 },
  { id: 'km20', t: 'Big mountain', d: 'Build 20 km of trails.', f: () => trailKm(false) >= 20 },
  { id: 'gondola', t: 'Landmark', d: 'Build a Gondola.', f: () => G.lifts.some(L => L.type === 'gondola') },
  { id: 'tram', t: 'To the summit', d: 'Build an Aerial Tram.', f: () => G.lifts.some(L => L.type === 'tram') },
  { id: 'crowd2', t: 'Bluebird crowd', d: 'Have 500 guests on the mountain at once.', f: () => skiers.length >= 500 },
  { id: 'stars5', t: 'Five-star resort', d: 'Reach a 4.5-star rating.', f: () => stars() >= 4.5 },
];
function checkGoals() {
  for (const g of GOALS) {
    if (G.goals[g.id] === true) continue;
    if (g.f()) { G.goals[g.id] = true; toast(`Goal · <b>${g.t}</b>`, 'good', 4000); sfx('cash'); }
  }
}
