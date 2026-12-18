// ---------- skiers ----------
const ST = { WALK: 1, QUEUE: 2, RIDE: 3, SKI: 4, IN: 5, FALL: 6, DOWN: 7 };
let followSkier = null;

function spawnSkier(park, hotel) {
  const r = rnd();
  let skill = r < 0.28 ? 0 : r < 0.62 ? 1 : r < 0.88 ? 2 : 3;
  if (G.wx.newSnow >= 15 && rnd() < 0.3) skill = Math.min(3, skill + 1);
  const s = {
    id: nid(), name: pick(FIRST) + ' ' + pick(LAST), skill, col: pick(JACKETS), pants: pick(['#222', '#2b2d42', '#3d405b', '#1d3557', '#444', '#5c4033']),
    board: rnd() < 0.3, x: park.doorX + rr(-20, 20), y: park.doorY + rr(-6, 6), st: ST.WALK, happy: 72, hunger: rr(0, 25), energy: rr(85, 100), cold: 0,
    spent: 0, runs: 0, vert: 0, visited: new Set(), thoughts: [], leaveAt: Infinity, leaving: false,
    v: 0, d: 0, lat: 0, ph: rnd() * 6, fac: rr(0.85, 1.2), wait: 0, needRent: rnd() < [0.75, 0.3, 0.12, 0.05][skill], lesson: skill === 0 && rnd() < 0.55,
    tx: 0, ty: 0, walkTo: null, walkKind: '', trail: null, inB: null, timer: 0, lift: null, lastDecision: 0, hotel: !!hotel, mood: '',
  };
  s.tx = s.x; s.ty = s.y;
  // price perception
  const fair = fairPrice();

  skiers.push(s);
  decide(s);
  return s;
}
function addThought(s, key, text, dh = 0) {
  s.happy = clamp(s.happy + dh, 0, 100);
  if (s.thoughts.length && s.thoughts[0].key === key) return;
  s.thoughts.unshift({ key, text, good: dh > 0, bad: dh < 0, t: G.clock });
  if (s.thoughts.length > 6) s.thoughts.pop();
  const f = G.fb[key] || (G.fb[key] = { text, n: 0, good: dh > 0, bad: dh < 0 });
  f.n++; f.text = text;
}
function skierRelocate(s, x, y) {
  s.x = x; s.y = y; s.trail = null; s.inB = null; s.lift = null; s.walkTo = null; s.st = ST.WALK; s.tx = x; s.ty = y; s.walkKind = 'decide';
}
function walkTo(s, x, y, kind, target, speed) {
  s.st = ST.WALK; s.tx = x; s.ty = y; s.walkKind = kind; s.walkTo = target; s.wspd = speed || 1.6;
}

function liftWait(L) { return L.queue.length / (liftCap(L) / 3600); }
function trailScore(s, t, iEnter = 0) {
  if (!t.open || t.closedSnow) return 0;
  const maxD = SKILL_MAX[s.skill] + (s.tol || 0);
  if (t.diff > maxD + (s.skill >= 2 ? 1 : 0)) return 0;
  if (t.ease > maxD + 1) return 0;
  let sc = PREF[s.skill][t.diff] + 0.02;
  if (t.diff > maxD) sc *= 0.15;
  if (!s.visited.has(t.id)) sc *= 1.5;
  const st = t.state;
  if (st === 'powder') sc *= [0.6, 0.9, 1.6, 2.2][s.skill];
  else if (st === 'groomed') sc *= [1.3, 1.25, 1.0, 0.85][s.skill];
  else if (st === 'moguls') sc *= [0.2, 0.5, 1.1, 1.4][s.skill];
  else if (st === 'icy') sc *= 0.6;
  else if (st === 'slush') sc *= 0.8;
  const crowd = t.count / Math.max(1, t.len / 100) / (t.w / 34); if (crowd > 3) sc *= 0.6;
  const frac = (t.len - t.cum[iEnter]) / t.len; sc *= 0.4 + 0.6 * frac;
  return sc;
}
function liftScore(s, L) {
  if (!L.open || !G.liftsRunning || G.clock > LAST_CHAIR_T - 300) return 0;
  const maxD = SKILL_MAX[s.skill] + (s.tol || 0);
  if (L.ease > maxD) return 0;
  let best = 0;
  for (const o of L.topOpts.trails) best = Math.max(best, trailScore(s, o.t, o.i));
  for (const L2 of L.topOpts.lifts) if (L2.open && L2.ease <= maxD) best = Math.max(best, 0.5);
  if (best <= 0) return 0;
  const w = liftWait(L);
  let sc = best * Math.exp(-w / 700) + 0.02;
  if (L.T.warm && G.wx.hi < -8) sc *= 1.4;
  if (L.T.express) sc *= 1.15;
  if (L.windHold) sc *= 0.15;
  if (L.type === 'carpet') sc *= s.skill === 0 ? 1.6 : 0.05;
  return sc;
}

function decide(s) {
  s.dc = (s.dc || 0) + 1;
  if (s.dc > 8 && !s.leaving) { s.leaving = true; addThought(s, 'stuck', 'I keep going in circles here. I\'m going home.', -15); }
  if (s.dc > 14) { removeSkier(s); return; }
  s.walkTo = null; s.trail = null; s.lift = null; s.inB = null;
  const atBase = isNearParking(s.x, s.y, 120);
  const o = atBase ? optionsAt(s.x, s.y, 80, 400, 400) : optionsAt(s.x, s.y, 45, 70, 90);
  if (G.clock > s.leaveAt || s.energy <= 0 || s.happy < 12 || G.clock >= CLOSE_T - 900 || !G.liftsRunning) s.leaving = true;
  const cands = [];
  if (s.leaving) {
    if (atBase || o.base) { const p = nearestParking(s.x, s.y); if (p) { walkTo(s, p.doorX + rr(-25, 25), p.doorY + rr(-8, 8), 'leave', p, 2); return; } }
    // ski home: prefer smallest base distance
    const maxD = SKILL_MAX[s.skill];
    let best = null, bs = 1e9;
    for (const tr of o.trails) { const t = tr.t; if (!t.open || t.closedSnow) continue; const pen = t.diff > maxD ? 30 : 0; const sc = t.bd * 10 + pen + t.diff + rnd(); if (sc < bs) { bs = sc; best = { k: 'trail', ...tr }; } }
    for (const L of o.lifts) { if (!L.open || !G.liftsRunning || L.ease > maxD + 1) continue; const sc = L.bd * 10 + 15 + liftWait(L) / 60; if (sc < bs) { bs = sc; best = { k: 'lift', L }; } }
    if (best) return go(s, best);
    return fallback(s);
  }
  // needs first
  for (const b of o.blds) {
    if (b.type === 'rental' && s.needRent) cands.push({ k: 'bld', b, w: 6 });
    if (b.type === 'school' && s.lesson && !s.needRent) cands.push({ k: 'bld', b, w: 5 });
    if (BLD_TYPES[b.type].food && s.hunger > 60) cands.push({ k: 'bld', b, w: 2 + s.hunger / 25 });
    if (BLD_TYPES[b.type].warm && s.cold > 60) cands.push({ k: 'bld', b, w: 2 + s.cold / 30 });
    if (b.type === 'hotel' && s.energy < 20) cands.push({ k: 'bld', b, w: 1 });
  }
  if (s.hunger > 60 || s.cold > 60) {
    for (const b of G.blds) {
      if (!(BLD_TYPES[b.type].food || BLD_TYPES[b.type].warm) || o.blds.includes(b)) continue;
      const d = hyp(b.doorX - s.x, b.doorY - s.y);
      if (d < 320 && b.z < hAt(s.x, s.y) + 40) cands.push({ k: 'bld', b, w: 1.5 + s.hunger / 30 });
    }
  }
  const rentNeeded = s.needRent && !cands.some(c => c.b && c.b.type === 'rental');
  if (rentNeeded && atBase) { s.needRent = false; addThought(s, 'norental', 'I had to bring my own gear. Where is the rental shop?', -6); }
  if (!s.needRent || !atBase) {
    for (const L of o.lifts) { const sc = liftScore(s, L); if (sc > 0) cands.push({ k: 'lift', L, w: sc * 2 }); }
    for (const tr of o.trails) { const sc = trailScore(s, tr.t, tr.i); if (sc > 0) cands.push({ k: 'trail', ...tr, w: sc }); }
  }
  if (!cands.length && !s.tol && s.skill < 3) {
    s.tol = 1;
    addThought(s, 'noterrain:' + s.skill, s.skill === 0 ? 'No beginner terrain I can reach. I guess I\'ll try a blue run...' : s.skill === 1 ? 'Nothing at my level from here. Time to try a black!' : 'Nothing worth skiing here.', -10);
    return decide(s);
  }
  if (!cands.length) return fallback(s, o);
  let tot = 0; for (const c of cands) tot += c.w * c.w;
  let r = rnd() * tot;
  for (const c of cands) { r -= c.w * c.w; if (r <= 0) return go(s, c); }
  go(s, cands[cands.length - 1]);
}
function go(s, c) {
  if (c.k === 'lift') {
    const L = c.L; const q = queueSlot(L, L.queue.length);
    walkTo(s, q[0], q[1], 'lift', L, isNearParking(s.x, s.y, 120) ? 1.8 : 3);
  } else if (c.k === 'trail') {
    const p = c.t.pts[c.i];
    walkTo(s, p[0], p[1], 'trail', { t: c.t, i: c.i }, 3);
  } else if (c.k === 'bld') {
    walkTo(s, c.b.doorX + rr(-5, 5), c.b.doorY + rr(-2, 3), 'bld', c.b, 2);
  }
}
function fallback(s, o) {
  // at the top of a lift with no way down: ride it down
  if (s.lastLift && hyp(s.x - s.lastLift.exitX, s.y - s.lastLift.exitY) < 60 && s.lastLift.open) {
    const L = s.lastLift;
    addThought(s, 'download:' + L.id, `No trail I can ski from the top of ${L.name}. Riding back down.`, -8);
    s.st = ST.DOWN; s.lift = L; s.d = L.clen; s.lastLift = null; return;
  }
  // hike to the nearest lift bottom or parking
  let best = null, bd = 1e9;
  for (const L of G.lifts) { if (!L.open) continue; const d = hyp(L.x0 - s.x, L.y0 - s.y); if (d < bd && d > 30) { bd = d; best = [L.x0, L.y0]; } }
  for (const b of G.blds) if (b.type === 'parking') { const d = hyp(b.doorX - s.x, b.doorY - s.y); if (d < bd) { bd = d; best = [b.doorX, b.doorY]; } }
  if (!best || (isNearParking(s.x, s.y, 100) && hyp(best[0] - s.x, best[1] - s.y) < 40)) {
    if (!s.leaving) addThought(s, 'nothing:' + s.skill, s.skill === 0 ? 'There was nothing for a beginner like me.' : 'There was nothing I wanted to ski.', -25);
    removeSkier(s); return;
  }
  if (!isNearParking(s.x, s.y, 140)) addThought(s, 'hike', 'Nothing to ski here. I had to hike!', -5);
  walkTo(s, best[0], best[1], 'decide', null, 1.5);
}
function isNearParking(x, y, r) { for (const b of G.blds) if (b.type === 'parking' && hyp(b.doorX - x, b.doorY - y) < r + 60) return true; return false; }
function nearestParking(x, y) { let best = null, bd = 1e9; for (const b of G.blds) if (b.type === 'parking') { const d = hyp(b.doorX - x, b.doorY - y); if (d < bd) { bd = d; best = b; } } return best; }

function queueSlot(L, i) {
  const row = Math.floor(i / 6), col = i % 6;
  const back = 9 + row * 2.6, side = ((row & 1) ? 5 - col : col) * 2.4 - 6;
  return [L.x0 - L.ux * back + L.px * side, L.y0 - L.uy * back + L.py * side];
}
function removeSkier(s) {
  s.gone = true;
  G.dayStats.happySum += s.happy; G.dayStats.happyN++;
  if (followSkier === s) followSkier = null;
  if (UI.sel === s) selectObj(null);
}

function arrive(s) {
  const k = s.walkKind, tg = s.walkTo;
  if (k === 'lift') {
    if (!G.lifts.includes(tg) || !tg.open || !G.liftsRunning) return decide(s);
    s.st = ST.QUEUE; s.lift = tg; s.wait = 0; tg.queue.push(s); s.dc = 0;
  } else if (k === 'trail') {
    if (!G.trails.includes(tg.t)) return decide(s);
    startTrail(s, tg.t, tg.t.cum[tg.i]);
  } else if (k === 'bld') {
    if (!G.blds.includes(tg)) return decide(s);
    enterBld(s, tg);
  } else if (k === 'leave') {
    removeSkier(s);
  } else decide(s);
}
function enterBld(s, b) {
  s.st = ST.IN; s.inB = b; b.visitsToday++; b.inside++;
  const T = BLD_TYPES[b.type];
  if (b.type === 'rental') { s.needRent = false; const p = 45; earn(p, 'rental'); s.spent += p; b.revToday += p; s.timer = 300; addThought(s, 'rented', 'Got some nice rental skis.', 2); }
  else if (b.type === 'school') { s.lesson = false; const p = 89; earn(p, 'lessons'); s.spent += p; b.revToday += p; s.timer = 1500; s.lessonDone = true; }
  else if (T.food) {
    const crowd = b.inside / T.seats;
    const p = Math.round((b.type === 'hut' ? 24 : 17) * (0.8 + rnd() * 0.5));
    earn(p, 'food'); s.spent += p; b.revToday += p; s.hunger = 0; s.cold = 0; s.energy = Math.min(100, s.energy + 25); s.timer = 700 + rnd() * 500;
    if (crowd > 1) addThought(s, 'crowdfood:' + b.id, `${b.name} was packed. No seats!`, -6);
    else if (b.type === 'hut') addThought(s, 'hutview', `Lunch at ${b.name} with that view!`, 8);
    else addThought(s, 'lunch', 'Lunch break. Warmed up!', 4);
  } else if (b.type === 'hotel') { s.timer = 99999; s.leaving = true; }
  else s.timer = 300;
}
function startTrail(s, t, d) {
  s.dc = 0;
  s.st = ST.SKI; s.gt = null; s.trail = t; s.d = d; s.v = Math.max(2, s.v * 0.5); s.lat = 0; t.count++; s.trailStart = d;
  s.ph = rnd() * 6;
}
function finishRun(s) {
  const t = s.trail; t.runsToday++; t.runsSeason++; s.runs++;
  const drop = t.h[0] - t.h[t.h.length - 1];
  s.vert += drop * (1 - s.trailStart / t.len);
  s.visited.add(t.id);
  const p = PREF[s.skill][t.diff];
  if (t.diff > SKILL_MAX[s.skill]) addThought(s, 'toohard', `${t.name} was way too hard for me!`, -8);
  else if (p >= 0.7) {
    if (t.state === 'powder' && s.skill >= 2) addThought(s, 'powder', `Fresh powder on ${t.name}! Best day ever.`, 9);
    else addThought(s, 'goodrun:' + t.id, `${t.name} was a great run.`, 3 + (s.visited.size < 4 ? 1 : 0));
  } else if (p < 0.3) addThought(s, 'boring:' + s.skill, s.skill >= 2 ? 'Not enough challenging terrain here.' : 'I wish there were more easy runs.', -3);
  if (t.park && s.skill >= 1 && (s.board || s.skill >= 2)) addThought(s, 'park:' + t.id, `Hit the jumps on ${t.name}. So much fun!`, 2 + Math.min(4, t.park));
  if (t.state === 'icy') addThought(s, 'icy', `${t.name} is a sheet of ice.`, -4);
  else if (t.state === 'moguls') { if (s.skill >= 3) addThought(s, 'bumps', `Loved the bumps on ${t.name}.`, 3); else addThought(s, 'moguls:' + t.id, `${t.name} is all moguls. Groom it, please!`, -4); }
  else if (t.state === 'slush') addThought(s, 'slush', 'Slushy spring snow...', -1);
  else if (t.state === 'groomed' && s.skill <= 1) s.happy = Math.min(100, s.happy + 1.5);
  const crowd = t.count / Math.max(1, t.len / 100) / (t.w / 34);
  if (crowd > 4.5) addThought(s, 'crowd:' + t.id, `${t.name} is way too crowded.`, -3);
  if (t.snowDepth < 35) addThought(s, 'rocks', `Hit rocks on ${t.name}. Thin cover!`, -4);
  t.wear += 1;
  if (t.state === 'powder' && t.runsToday > 30 + t.len / 30) t.state = 'packed';
  if (t.state === 'groomed' && t.runsToday > 90 + t.len / 12) t.state = 'packed';
  if (s.lessonDone && s.skill === 0 && rnd() < 0.15) { s.skill = 1; addThought(s, 'levelup', 'My lesson paid off. Ready for blue runs!', 10); s.lessonDone = false; }
  else if (s.skill < 3 && s.runs > 6 && rnd() < 0.012) { s.skill++; addThought(s, 'levelup', `I'm getting better! Now ${SKILL[s.skill].toLowerCase()}.`, 6); }
}

function updSkier(s, dt) {
  switch (s.st) {
    case ST.WALK: {
      const dx = s.tx - s.x, dy = s.ty - s.y, d = hyp(dx, dy), st = (s.wspd || 1.6) * dt;
      if (d <= st) { s.x = s.tx; s.y = s.ty; arrive(s); }
      else { s.x += dx / d * st; s.y += dy / d * st; s.dirx = dx / d; s.diry = dy / d; }
      break;
    }
    case ST.QUEUE: {
      s.wait += dt;
      if (G.clock > LAST_CHAIR_T || !s.lift.open || !G.lifts.includes(s.lift)) { const q = s.lift.queue, k = q.indexOf(s); if (k >= 0) q.splice(k, 1); s.leaving = true; s.lift = null; decide(s); break; }
      const i = s.lift.queue.indexOf(s);
      const q = queueSlot(s.lift, Math.max(0, i));
      s.x += (q[0] - s.x) * Math.min(1, dt * 1.5); s.y += (q[1] - s.y) * Math.min(1, dt * 1.5);
      if (s.wait > 300) { s.happy -= dt * 0.012; if (s.wait > 600 && !s.wq) { s.wq = 1; addThought(s, 'line:' + s.lift.id, `The line for ${s.lift.name} is too long!`, -4); } }
      break;
    }
    case ST.RIDE: break; // positioned by lift
    case ST.DOWN: {
      const L = s.lift; s.d -= L.T.speed * dt;
      const p = cableAt(L, Math.max(0, s.d), true); s.x = p.x; s.y = p.y; s.z = p.z; s.dirx = -L.ux; s.diry = -L.uy;
      if (s.d <= 0) { s.x = L.x0 - L.ux * 6; s.y = L.y0 - L.uy * 6; s.lift = null; decide(s); }
      break;
    }
    case ST.SKI: {
      const t = s.trail;
      if (!t || !G.trails.includes(t)) { decide(s); break; }
      const [, , i] = trailPoint(t, s.d);
      const sl = t.sl[i];
      let vt = SKILL_V[s.skill] * s.fac * (0.45 + 1.7 * Math.sin(Math.max(0.02, sl)));
      vt = Math.min(vt, SKILL_V[s.skill] * 1.6);
      if (t.state === 'powder') vt *= 0.85; if (t.state === 'moguls') vt *= 0.75;
      s.v += (vt - s.v) * Math.min(1, dt * 0.7);
      const pd = s.d; s.d += s.v * dt;
      const turn = [9, 14, 20, 26][s.skill];
      s.ph += s.v * dt / turn * PI;
      const amp = s.amp = Math.min(t.w * 0.36, [6, 8, 9, 7][s.skill] * (s.board ? 1.2 : 1));
      s.lat = Math.sin(s.ph) * amp + (s.lane || 0);
      const [x, y, ii] = trailPoint(t, s.d);
      const nx = s.lat * t.nx[ii], ny = s.lat * t.ny[ii];
      const ox = s.x, oy = s.y;
      s.x = x + nx; s.y = y + ny; s.dirx = s.x - ox; s.diry = s.y - oy;
      gtrkStep(s, t);
      // falls
      const over = t.diff - s.skill;
      let fr = over >= 1 ? 0.004 * over : 0.0004;
      if (t.state === 'icy') fr *= 2.5; if (t.state === 'moguls' && s.skill < 3) fr *= 2;
      if (rnd() < fr * dt) { s.st = ST.FALL; s.timer = 6 + rnd() * 8; s.v = 0; puff(s.x, s.y, 10); addThought(s, 'fall', 'Ouch, I wiped out!', -3);
        const pat = patrolNear(s.x, s.y);
        if (rnd() < (pat ? 0.03 : 0.12)) { s.injured = true; s.timer = 40; G.dayStats.injuries++; addThought(s, 'injury', pat ? 'Injured, but ski patrol got to me fast.' : 'Injured, and it took forever for help to come.', pat ? -20 : -45); }
        break; }
      // junctions
      if (t.junc) for (const j of t.junc) {
        if (j.d > pd && j.d <= s.d) { if (takeJunction(s, j)) return; }
      }
      if (s.d >= t.len) { t.count = Math.max(0, t.count - 1); const e = t.pts[t.pts.length - 1]; s.x = e[0]; s.y = e[1]; finishRun(s); decide(s); }
      break;
    }
    case ST.FALL: {
      s.timer -= dt;
      if (s.timer <= 0) {
        if (s.injured) { if (s.trail) s.trail.count = Math.max(0, s.trail.count - 1); removeSkier(s); return; }
        s.st = ST.SKI;
      }
      break;
    }
    case ST.IN: {
      s.timer -= dt;
      if (s.timer <= 0 || (G.clock > CLOSE_T && s.inB.type !== 'hotel')) { s.inB.inside--; const b = s.inB; s.x = b.doorX + rr(-6, 6); s.y = b.doorY + rr(0, 4); s.inB = null; if (b.type === 'hotel') { removeSkier(s); return; } decide(s); }
      break;
    }
  }
  // needs over time
  if (s.st !== ST.IN) {
    s.hunger += dt * 0.034; s.energy -= dt * 0.012 * (s.st === ST.SKI ? 2 : 1);
    if (G.wx.hi < -10 && s.st !== ST.RIDE) s.cold += dt * 0.012 * (-G.wx.hi - 8) / 5;
    else if (s.st === ST.RIDE && !(s.lift && s.lift.T.warm) && G.wx.hi < -10) s.cold += dt * 0.03;
    if (s.hunger > 85 && !s.hq) { s.hq = 1; const f = G.blds.some(b => BLD_TYPES[b.type].food); addThought(s, f ? 'hungry' : 'nofood', f ? "I'm starving. Need lunch." : 'There is nowhere to eat on this mountain!', f ? -2 : -10); }
    if (s.hunger > 100) { s.happy -= dt * 0.004; }
    if (s.cold > 80 && !s.cq) { s.cq = 1; addThought(s, 'cold', 'Freezing! I need to warm up.', -5); }
    if (s.hunger < 50) s.hq = 0; if (s.cold < 50) s.cq = 0;
  }
}
function takeJunction(s, j) {
  const maxD = SKILL_MAX[s.skill];
  const cur = s.trail;
  const opts = [];
  if (s.leaving) {
    for (const tr of j.trails) if (tr.t.open && !tr.t.closedSnow && tr.t.bd < cur.bd && tr.t.diff <= maxD) opts.push({ k: 'trail', ...tr, w: 1 });
    if (opts.length && rnd() < 0.7) { const c = pick(opts); s.trail.count--; startTrail(s, c.t, c.t.cum[c.i]); return true; }
    return false;
  }
  for (const L of j.lifts) { const sc = liftScore(s, L); if (sc > 0) opts.push({ k: 'lift', L, w: sc * 1.4 }); }
  for (const tr of j.trails) { const sc = trailScore(s, tr.t, tr.i); if (sc > 0) opts.push({ k: 'trail', ...tr, w: sc * 0.8 }); }
  for (const b of j.blds) { if (BLD_TYPES[b.type].food && s.hunger > 60) opts.push({ k: 'bld', b, w: 2 }); if (BLD_TYPES[b.type].warm && s.cold > 60) opts.push({ k: 'bld', b, w: 2 }); }
  if (!opts.length) return false;
  const stay = trailScore(s, cur, Math.min(cur.pts.length - 1, Math.floor(s.d / 6))) * 1.2 + 0.15;
  let tot = stay; for (const o of opts) tot += o.w;
  let r = rnd() * tot - stay; if (r <= 0) return false;
  for (const o of opts) {
    r -= o.w; if (r <= 0) {
      cur.count = Math.max(0, cur.count - 1);
      if (s.d - s.trailStart > cur.len * 0.4) { cur.runsToday++; cur.runsSeason++; s.runs++; s.visited.add(cur.id); }
      if (o.k === 'trail') startTrail(s, o.t, o.t.cum[o.i]); else go(s, o);
      return true;
    }
  }
  return false;
}
function patrolNear(x, y) { for (const b of G.blds) if (b.type === 'patrol' && hyp(b.x - x, b.y - y) < BLD_TYPES.patrol.radius) return true; return false; }

// ---------- lifts running ----------
// ---------- wind holds ----------
const WIND_TOL = { carpet: 99, tbar: 24, double: 17, quad: 16, six: 17.5, gondola: 14, tram: 21 }; // m/s at the top station
// how exposed the line is: high, open top stations catch the full wind
function liftExposure(L) { const top = Math.max(L.z0, L.z1); return 0.5 + 0.8 * smoothstep(H0 + (H1 - H0) * 0.3, H1, top) - (L.T.surface ? 0.15 : 0); }
function liftWind(L) {
  const t = G.simT || 0, gust = 1 + 0.2 * Math.sin(t * 0.011 + L.id * 1.7) + 0.12 * Math.sin(t * 0.037 + L.id * 0.6);
  return (typeof WX !== 'undefined' ? WX.cur.wind : 3) * gust * liftExposure(L);
}
const kmh = ms => Math.round(ms * 3.6);
function updWindHold(L) {
  const w = liftWind(L), tol = WIND_TOL[L.type] || 99;
  if (!L.windHold && w > tol) {
    L.windHold = true; L.windHoldW = w;
    if (L.built && !UI.preview) { toast(`Wind hold on <b>${esc(L.name)}</b>: gusts of ${kmh(w)} km/h at the top. Chairs stop until it eases.`, 'bad', 5000); sfx('error'); }
  } else if (L.windHold && w < tol - 2.5) {
    L.windHold = false;
    if (L.built && !UI.preview) toast(`<b>${esc(L.name)}</b> is turning again: the wind has eased.`, 'good', 3500);
  }
}
// aerial tram: the cabin at the bottom loads while it waits, then both cabins run; the full one unloads at the top
function updTram(L, dt) {
  const P = tramPlan(L), tm = L.tram || (L.tram = { t: 0, k: 0 }), run = L.open && G.liftsRunning;
  if (!L.trips.length) L.trips.push({ s: 0, r: [] });
  const tr = L.trips[0];
  if (tm.t < P.dwell) {
    if (run && G.clock <= LAST_CHAIR_T) while (L.queue.length && tr.r.length < L.T.seats) {
      const s = L.queue.shift(); s.st = ST.RIDE; s.lift = L; s.wq = 0; L.ridesToday++; L.ridesSeason++;
      L.waitAvg = L.waitAvg * 0.95 + s.wait * 0.05; tr.r.push(s);
    }
    if (!run && !tr.r.length) return; // closed: the cabins wait in the stations
  }
  tm.t += dt;
  if (tm.t >= P.cyc) { // arrived at the top
    unloadTrip(L, tr); L.trips.length = 0; tm.t -= P.cyc; tm.t = Math.min(tm.t, P.dwell * 0.5); tm.k++;
    return;
  }
  tr.s = tm.t < P.dwell ? 0 : tramProf(P, tm.t - P.dwell);
  const line = tm.k % 2 === 1, p = cableAt(L, tr.s, line), n = tr.r.length;
  for (let k = 0; k < n; k++) { // standing room: spread over the cabin floor
    const s = tr.r[k], ox = ((k % 6) - 2.5) * 0.6, oz = (Math.floor(k / 6) - 4.5) * 0.45;
    s.x = p.x + L.px * ox + L.ux * oz; s.y = p.y + L.py * ox + L.uy * oz; s.z = p.z; s.dirx = L.ux; s.diry = L.uy;
  }
}
// where the two tram cabins are: the one on line 0 and the one on line 1 (distance from the bottom)
function tramCars(L) {
  const P = tramPlan(L), tm = L.tram || { t: 0, k: 0 }, d = tm.t < P.dwell ? 0 : tramProf(P, tm.t - P.dwell);
  return tm.k % 2 === 0 ? [d, P.len - d] : [P.len - d, d];
}
function unloadTrip(L, tr) {
  for (const s of tr.r) {
    s.st = ST.WALK; s.lift = null; s.lastLift = L; s.x = L.x1; s.y = L.y1;
    walkTo(s, L.exitX + L.px * rr(-6, 6), L.exitY + L.py * rr(-6, 6), 'decide', null, 2.5);
    if (L.T.warm && G.wx.hi < -8) s.cold = Math.max(0, s.cold - 20);
  }
}
function updLift(L, dt) {
  const T = L.T;
  updWindHold(L);
  if (L.windHold) return; // stopped on the line: chairs, riders and the queue all wait
  if (T.tram) return updTram(L, dt);
  if (!L.trips.length && (!G.liftsRunning || !L.open)) return;
  L.phase += T.speed * dt;
  // move trips
  for (let i = L.trips.length - 1; i >= 0; i--) {
    const tr = L.trips[i]; tr.s += T.speed * dt;
    if (tr.s >= L.clen) {
      for (const s of tr.r) {
        s.st = ST.WALK; s.lift = null; s.lastLift = L; s.x = L.x1; s.y = L.y1;
        walkTo(s, L.exitX + L.px * rr(-6, 6), L.exitY + L.py * rr(-6, 6), 'decide', null, 2.5);
        if (T.warm && G.wx.hi < -8) s.cold = Math.max(0, s.cold - 20);
      }
      L.trips.splice(i, 1);
    } else {
      for (let k = 0; k < tr.r.length; k++) {
        const s = tr.r[k]; const p = cableAt(L, tr.s); const o = T.belt ? 0 : (k - (tr.r.length - 1) / 2) * (T.surface ? 0.75 : 0.62);
        s.x = p.x + L.px * o; s.y = p.y + L.py * o; s.z = p.z; s.dirx = L.ux; s.diry = L.uy;
      }
    }
  }
  // boarding
  while (L.phase >= L.spacing) {
    L.phase -= L.spacing;
    if (!L.open || !G.liftsRunning || G.clock > LAST_CHAIR_T) continue;
    if (!L.queue.length) continue;
    const r = L.queue.splice(0, T.seats);
    for (const s of r) {
      s.st = ST.RIDE; s.lift = L; s.wq = 0; L.ridesToday++; L.ridesSeason++;
      L.waitAvg = L.waitAvg * 0.95 + s.wait * 0.05;
      if (s.wait < 60 && T.express) s.happy = Math.min(100, s.happy + 0.5);
    }
    L.trips.push({ s: L.phase, r });
  }
}
