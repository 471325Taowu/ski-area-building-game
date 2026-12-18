// ---------- trail map: the resort rendered as a panorama, with runs, lifts and a legend drawn over it ----------
const MAP_SYM = ['#2a9d4b', '#1d63d6', '#111111', '#111111'];
function mapSymbol(g, d, x, y, s) {
  g.save(); g.translate(x, y);
  g.fillStyle = MAP_SYM[d]; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, s * 0.16);
  const dia = (cx) => { g.beginPath(); g.moveTo(cx, -s * 0.62); g.lineTo(cx + s * 0.62, 0); g.lineTo(cx, s * 0.62); g.lineTo(cx - s * 0.62, 0); g.closePath(); g.stroke(); g.fill(); };
  if (d === 0) { g.beginPath(); g.arc(0, 0, s * 0.5, 0, PI * 2); g.stroke(); g.fill(); }
  else if (d === 1) { g.strokeRect(-s * 0.45, -s * 0.45, s * 0.9, s * 0.9); g.fillRect(-s * 0.45, -s * 0.45, s * 0.9, s * 0.9); }
  else if (d === 2) dia(0);
  else { dia(-s * 0.42); dia(s * 0.42); }
  g.restore();
}
function mapFrame(W, H) {
  // frame the whole ski area from the valley, the classic trail-map view
  const cam = new THREE.PerspectiveCamera(26, W / H, 20, 80000);
  const tx = WM / 2, ty = HM * 0.52, tz = lerp(H0, H1, 0.42);
  const pitch = 0.6, yaw = 0;
  let dist = 9000;
  const fit = d => {
    cam.position.copy(W3(tx + Math.sin(yaw) * Math.cos(pitch) * d, ty + Math.cos(yaw) * Math.cos(pitch) * d, tz + Math.sin(pitch) * d));
    cam.lookAt(W3(tx, ty, tz)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let mx = 0, my = 0;
    for (const [x, y] of [[0, 0], [WM, 0], [0, HM], [WM, HM], [WM / 2, 0]]) { W3(x, y, hAt(clamp(x, 0, WM - 1), clamp(y, 0, HM - 1)), _v).project(cam); mx = Math.max(mx, Math.abs(_v.x)); my = Math.max(my, Math.abs(_v.y)); }
    return Math.max(mx, my);
  };
  for (let k = 0; k < 12; k++) { const m = fit(dist); dist *= lerp(1, m / 0.86, 0.85); }
  fit(dist);
  // shift so the crest sits near the top and the base near the bottom
  return cam;
}
function renderMapImage(W, H) {
  const r = R.r, cam = mapFrame(W, H);
  // a clean, clear day for the picture
  const save = { ...WX.cur }, vis = [R.clouds, R.sea, R.band, R.curtains, R.wx, R.parts, R.glow, R.selRing, R.hlRoot, R.prevRoot, R.sugRoot, R.towRoot].filter(Boolean).map(o => [o, o.visible]);
  Object.assign(WX.cur, { cover: 0.0, snow: 0, fog: 0, sea: 0, cirrus: 0.15 });
  const prevCam = R.cam; R.cam = cam;
  updateLighting();
  for (const [o] of vis) o.visible = false;
  const fogFar = R.fog.far, fogNear = R.fog.near; R.fog.near = 9000; R.fog.far = 60000;
  R.frustum.setFromProjectionMatrix(R.projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  cullTrees();
  const RT = r.capabilities.isWebGL2 && THREE.WebGLMultisampleRenderTarget ? THREE.WebGLMultisampleRenderTarget : THREE.WebGLRenderTarget;
  const rt = new RT(W, H, { format: THREE.RGBAFormat }); rt.texture.encoding = THREE.sRGBEncoding;
  const buf = new Uint8Array(W * H * 4);
  try {
    r.setRenderTarget(rt); r.render(R.scene, cam); r.setRenderTarget(null);
    r.readRenderTargetPixels(rt, 0, 0, W, H, buf);
  } finally {
    rt.dispose();
    R.cam = prevCam; Object.assign(WX.cur, save);
    for (const [o, v] of vis) o.visible = v;
    R.fog.near = fogNear; R.fog.far = fogFar;
    updateLighting();
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  g.putImageData(img, 0, 0);
  return { c, g, cam };
}
function drawTrailMap(W, H) {
  const { c, g, cam } = renderMapImage(W, H);
  const S = W / 1600; // type scale
  const P = (x, y, z) => { W3(x, y, z, _v).project(cam); return [(_v.x + 1) / 2 * W, (1 - _v.y) / 2 * H, _v.z]; };
  const placed = [];
  const free = (x, y, w, h) => { for (const b of placed) if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]) return false; return x > 4 && y > 4 && x + w < W - 4 && y + h < H - 4; };
  const FONT = '"Barlow Condensed",Barlow,system-ui,sans-serif';
  // runs: white casing under a coloured line, sized to the real trail width
  const trails = G.trails.filter(t => t.built !== false && t.pts && t.pts.length > 1).sort((a, b) => a.diff - b.diff);
  const tp = trails.map(t => t.pts.map(p => P(p[0], p[1], hAt(p[0], p[1]) + 2)));
  const ppm = (x, y) => { const a = P(x, y, hAt(x, y)), b = P(x + 10, y, hAt(x, y)); return hyp(b[0] - a[0], b[1] - a[1]) / 10; };
  g.lineJoin = g.lineCap = 'round';
  for (const pass of [0, 1]) trails.forEach((t, k) => {
    const pts = tp[k], m = t.pts[t.pts.length >> 1], lw = clamp(t.w * ppm(m[0], m[1]) * 0.6, 2.6 * S, 9 * S);
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    if (pass === 0) { g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = lw + 3.2 * S; g.setLineDash([]); g.stroke(); }
    else { g.strokeStyle = MAP_SYM[t.diff]; g.lineWidth = lw; g.setLineDash(t.diff === 3 ? [lw * 2.4, lw * 1.1] : []); g.stroke(); g.setLineDash([]); }
  });
  // lifts: red line, tower ticks, terminals
  const lifts = G.lifts.filter(L => L.built && L.cp);
  for (const L of lifts) {
    const pts = L.cp.map(p => P(p.x, p.y, p.z));
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 5 * S; g.stroke();
    g.strokeStyle = L.T.surface ? '#7a2b35' : '#c8102e'; g.lineWidth = 2.6 * S; g.setLineDash(L.T.surface ? [6 * S, 4 * S] : []); g.stroke(); g.setLineDash([]);
    for (const tw of L.towers) { const q = P(tw.x, tw.y, tw.g + (tw.h || L.T.towerH)); g.fillStyle = '#c8102e'; g.fillRect(q[0] - 1.6 * S, q[1] - 1.6 * S, 3.2 * S, 3.2 * S); }
    for (const e of [pts[0], pts[pts.length - 1]]) { g.fillStyle = '#fff'; g.fillRect(e[0] - 5 * S, e[1] - 5 * S, 10 * S, 10 * S); g.fillStyle = '#c8102e'; g.fillRect(e[0] - 3.5 * S, e[1] - 3.5 * S, 7 * S, 7 * S); }
  }
  // peaks
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (const pk of PEAKS) {
    const p = P(pk.x, pk.y, pk.z); if (p[2] > 1) continue;
    g.fillStyle = '#1b2733'; g.beginPath(); g.moveTo(p[0], p[1] - 9 * S); g.lineTo(p[0] + 6 * S, p[1]); g.lineTo(p[0] - 6 * S, p[1]); g.closePath(); g.fill();
    g.font = `600 ${17 * S}px ${FONT}`; const t1 = pk.name, t2 = `${Math.round(pk.z).toLocaleString()} m`;
    g.lineWidth = 4 * S; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.strokeText(t1, p[0], p[1] - 26 * S); g.fillStyle = '#1b2733'; g.fillText(t1, p[0], p[1] - 26 * S);
    g.font = `500 ${13 * S}px ${FONT}`; g.strokeText(t2, p[0], p[1] - 12 * S); g.fillText(t2, p[0], p[1] - 12 * S);
    placed.push([p[0] - 60 * S, p[1] - 44 * S, 120 * S, 46 * S]);
  }
  // buildings
  for (const b of G.blds) {
    if (b.type === 'snowgun' || b.type === 'garage') continue;
    const p = P(b.x, b.y, hAt(b.x, b.y) + 4);
    g.font = `600 ${12.5 * S}px ${FONT}`; const t = b.type === 'parking' ? 'P' : b.name; const w = g.measureText(t).width + 10 * S, h = 18 * S;
    const x = p[0] - w / 2, y = p[1] - h - 8 * S; if (!free(x, y, w, h)) continue;
    g.fillStyle = b.type === 'parking' ? '#1d63d6' : '#6b4a32'; roundRect(g, x, y, w, h, 4 * S); g.fill();
    g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(t, p[0], y + h / 2 + 0.5); g.textBaseline = 'alphabetic';
    placed.push([x, y, w, h]);
  }
  // lift names in red tags
  for (const L of lifts) {
    const a = P(L.x0, L.y0, L.z0), b2 = P(L.x1, L.y1, L.z1);
    g.font = `600 ${13.5 * S}px ${FONT}`; const t = L.name, w = g.measureText(t).width + 12 * S, h = 20 * S;
    for (const f of [0.42, 0.3, 0.55, 0.2, 0.68]) {
      const mx = lerp(a[0], b2[0], f), my = lerp(a[1], b2[1], f), x = mx + 9 * S, y = my - h / 2;
      if (!free(x, y, w, h)) continue;
      g.fillStyle = '#c8102e'; roundRect(g, x, y, w, h, 3 * S); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(t, x + 6 * S, y + h / 2 + 0.5); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      placed.push([x, y, w, h]); break;
    }
  }
  // run names along the runs
  trails.forEach((t, k) => {
    const pts = tp[k], n = pts.length; if (n < 6) return;
    g.font = `600 ${14 * S}px ${FONT}`;
    const label = t.name, tw = g.measureText(label).width, sym = 13 * S, total = tw + sym + 6 * S;
    for (const f of [0.5, 0.35, 0.65, 0.22, 0.8]) {
      const i = Math.floor(n * f), i0 = Math.max(0, i - 4), i1 = Math.min(n - 1, i + 4);
      let ang = Math.atan2(pts[i1][1] - pts[i0][1], pts[i1][0] - pts[i0][0]);
      if (ang > PI / 2) ang -= PI; if (ang < -PI / 2) ang += PI;
      if (Math.abs(ang) > 1.25) ang = ang > 0 ? 1.25 : -1.25;
      const off = 11 * S, cx = pts[i][0] + Math.sin(ang) * off, cy = pts[i][1] - Math.cos(ang) * off;
      const bw = Math.abs(Math.cos(ang)) * total + Math.abs(Math.sin(ang)) * 16 * S, bh = Math.abs(Math.sin(ang)) * total + Math.abs(Math.cos(ang)) * 16 * S;
      if (!free(cx - bw / 2, cy - bh / 2, bw, bh)) continue;
      g.save(); g.translate(cx, cy); g.rotate(ang);
      mapSymbol(g, t.diff, -total / 2 + sym / 2, 0, sym);
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.lineWidth = 3.5 * S; g.strokeStyle = 'rgba(255,255,255,0.92)'; g.strokeText(label, -total / 2 + sym + 6 * S, 0.5);
      g.fillStyle = '#16202a'; g.fillText(label, -total / 2 + sym + 6 * S, 0.5);
      g.restore();
      placed.push([cx - bw / 2, cy - bh / 2, bw, bh]); break;
    }
  });
  // title block and legend
  const pad = 22 * S, bx = 24 * S, by = 24 * S;
  const counts = [0, 0, 0, 0]; trails.forEach(t => counts[t.diff]++);
  const vert = Math.round(Math.max(0, ...lifts.map(L => L.z1)) - Math.min(H1, ...lifts.map(L => L.z0)));
  const rows = [['Easiest', 0], ['More difficult', 1], ['Most difficult', 2], ['Experts only', 3]];
  const bw = 300 * S, bh = 226 * S;
  g.fillStyle = 'rgba(255,255,255,0.9)'; roundRect(g, bx, by, bw, bh, 10 * S); g.fill();
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#16202a';
  g.font = `700 ${34 * S}px ${FONT}`; g.fillText(G.name, bx + pad, by + pad + 26 * S, bw - pad * 2);
  g.font = `500 ${14 * S}px ${FONT}`; g.fillStyle = '#5b6875';
  g.fillText(`Trail map · ${lifts.length} lift${lifts.length === 1 ? '' : 's'} · ${trails.length} run${trails.length === 1 ? '' : 's'}${lifts.length ? ` · ${vert} m lift-served vertical` : ''}`, bx + pad, by + pad + 48 * S, bw - pad * 2);
  rows.forEach(([name, d], i) => {
    const y = by + pad + 78 * S + i * 25 * S;
    mapSymbol(g, d, bx + pad + 9 * S, y - 5 * S, 14 * S);
    g.fillStyle = '#16202a'; g.font = `600 ${15 * S}px ${FONT}`; g.fillText(name, bx + pad + 26 * S, y);
    g.fillStyle = '#5b6875'; g.font = `500 ${14 * S}px ${FONT}`; g.textAlign = 'right'; g.fillText(String(counts[d]), bx + bw - pad, y); g.textAlign = 'left';
  });
  { const y = by + pad + 78 * S + 4 * 25 * S; g.strokeStyle = '#c8102e'; g.lineWidth = 3 * S; g.beginPath(); g.moveTo(bx + pad, y - 5 * S); g.lineTo(bx + pad + 18 * S, y - 5 * S); g.stroke();
    g.fillStyle = '#16202a'; g.font = `600 ${15 * S}px ${FONT}`; g.fillText('Lift', bx + pad + 26 * S, y); }
  // north arrow (the view faces north)
  const nx = W - 46 * S, ny = 52 * S;
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(nx, ny, 24 * S, 0, PI * 2); g.fill();
  g.save(); g.translate(nx, ny); g.rotate(northRad());
  g.fillStyle = '#c8102e'; g.beginPath(); g.moveTo(0, -16 * S); g.lineTo(7 * S, 6 * S); g.lineTo(0, 1 * S); g.lineTo(-7 * S, 6 * S); g.closePath(); g.fill();
  g.fillStyle = '#16202a'; g.font = `700 ${12 * S}px ${FONT}`; g.textAlign = 'center'; g.fillText('N', 0, 18 * S); g.restore();
  g.textAlign = 'right'; g.fillStyle = 'rgba(22,32,42,0.55)'; g.font = `500 ${12 * S}px ${FONT}`; g.fillText(SITE ? `${SITE.name}, ${SITE.region} · real terrain from public elevation data · Powderline` : `Mountain #${G.seed} · Powderline`, W - 14 * S, H - 12 * S);
  return c;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function showTrailMap() {
  pauseForModal();
  openModal(`${XBTN}<h2>Trail map</h2><p>${esc(G.name)} as guests see it. Tap the map to zoom in.</p><div id="tmap" class="tmap"><p class="flynote">Drawing…</p></div>
  <div class="tmrow"><button class="btn dark" id="tmSave">Save image</button><button class="btn" data-close>Close</button></div>`);
  $('#mbox').classList.add('wide');
  bindClose();
  setTimeout(() => {
    const W = IS_MOBILE ? 1600 : 2400, H = Math.round(W * 0.62);
    let c;
    try { c = drawTrailMap(W, H); } catch (e) { $('#tmap').innerHTML = '<p class="flynote">This device could not draw the map.</p>'; return; }
    const url = c.toDataURL('image/png');
    $('#tmap').innerHTML = `<img src="${url}" alt="Trail map of ${esc(G.name)}">`;
    const tm = $('#tmap'), img = tm.querySelector('img');
    img.onclick = e => { const r = img.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      tm.classList.toggle('zoom');
      if (tm.classList.contains('zoom')) { tm.scrollLeft = fx * img.clientWidth - tm.clientWidth / 2; tm.scrollTop = fy * img.clientHeight - tm.clientHeight / 2; } };
    const fname = (G.name || 'resort').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '-trail-map.png';
    const btn = $('#tmSave');
    // inside Claude the page saves through the downloads capability; on its own it uses a plain link
    const cl = window.claude && typeof window.claude.use === 'function' ? window.claude : null;
    let dl = null;
    if (cl) { btn.disabled = true; btn.textContent = 'Preparing…'; cl.use('downloads').then(d => { dl = d; if (!btn.isConnected) return; if (d) { btn.disabled = false; btn.textContent = 'Save image'; } else btn.style.display = 'none'; }, () => { if (btn.isConnected) btn.style.display = 'none'; }); }
    btn.onclick = () => {
      if (dl) {
        c.toBlob(blob => {
          if (!blob) { toast('The image could not be prepared.', 'bad'); return; }
          dl.save({ filename: fname, data: blob }).then(() => toast('Trail map saved', 'info', 1800), e => {
            const code = e && e.code;
            if (code === 'declined') return;
            if (code === 'rate_limited') toast('A save is already waiting for your answer.', 'info');
            else if (code === 'host_unavailable') toast('This app cannot save files. Open Powderline in a browser to save the map.', 'bad');
            else { toast('Saving is not available here.', 'bad'); btn.style.display = 'none'; }
          });
        }, 'image/png');
        return;
      }
      if (cl) return;
      const a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
    };
  }, 30);
}
