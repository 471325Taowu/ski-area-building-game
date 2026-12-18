// ---------- audio ----------
const AU = { ctx: null, master: null, wind: null, windF: null, muted: false };
try { AU.muted = localStorage.getItem('powderline-muted') === '1'; } catch (e) { }
function ensureAudio() {
  if (AU.ctx || AU.muted) return;
  try {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ac = new C(); AU.ctx = ac;
    AU.master = ac.createGain(); AU.master.gain.value = 0.5; AU.master.connect(ac.destination);
    const len = ac.sampleRate * 3, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    AU.windF = ac.createBiquadFilter(); AU.windF.type = 'lowpass'; AU.windF.frequency.value = 500;
    AU.wind = ac.createGain(); AU.wind.gain.value = 0;
    src.connect(AU.windF); AU.windF.connect(AU.wind); AU.wind.connect(AU.master); src.start();
  } catch (e) { AU.ctx = null; }
}
function updAudio() {
  if (!AU.ctx) return;
  const target = AU.muted ? 0 : UI.ski ? 0.04 + (UI.skiWind || 0) * 0.6 + WX.cur.wind * 0.01 : (0.05 + WX.cur.wind * 0.02 + WX.snowHere * 0.12) * (0.6 + 0.4 * clamp(UI.cam.dist / 3000, 0, 1));
  const t = AU.ctx.currentTime;
  AU.wind.gain.setTargetAtTime(target, t, 0.8);
  AU.windF.frequency.setTargetAtTime(350 + Math.sin(t * 0.3) * 150 + WX.cur.wind * 40, t, 0.5);
}
function tone(f, d, type = 'sine', v = 0.2, when = 0, slide) {
  const ac = AU.ctx; const t = ac.currentTime + when;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + d + 0.05);
}
function sfx(n) {
  if (!AU.ctx || AU.muted) return;
  try {
    if (n === 'click') tone(880, 0.06, 'triangle', 0.08);
    else if (n === 'build') { tone(110, 0.25, 'sine', 0.35, 0, 60); tone(660, 0.18, 'triangle', 0.12, 0.08); tone(990, 0.25, 'triangle', 0.1, 0.16); }
    else if (n === 'cash') { tone(1320, 0.12, 'square', 0.06); tone(1760, 0.3, 'square', 0.06, 0.09); }
    else if (n === 'error') tone(160, 0.22, 'sawtooth', 0.08, 0, 110);
    else if (n === 'demolish') { tone(90, 0.4, 'sawtooth', 0.15, 0, 40); }
    else if (n === 'sheave') { for (let i = 0; i < 6; i++) tone(150 + (i % 2) * 40, 0.035, 'square', 0.035, i * 0.075, 120); }
    else if (n === 'bar') { tone(240, 0.5, 'triangle', 0.04, 0, 150); tone(520, 0.08, 'square', 0.03, 0.45); }
    else if (n === 'boom') { tone(70, 1.4, 'sine', 0.45, 0, 28); tone(160, 0.5, 'sawtooth', 0.12, 0, 40); tone(48, 2.2, 'triangle', 0.2, 0.05, 30); }
    else if (n === 'rumble') { for (let i = 0; i < 5; i++) tone(42 + i * 7, 2.6, 'sawtooth', 0.035, i * 0.35, 30); }
    else if (n === 'bell') { tone(784, 1.2, 'sine', 0.15); tone(1176, 1.0, 'sine', 0.07, 0.01); }
  } catch (e) { }
}
function toggleMute() {
  AU.muted = !AU.muted; try { localStorage.setItem('powderline-muted', AU.muted ? '1' : '0'); } catch (e) { }
  if (!AU.muted) ensureAudio();
  if (AU.ctx) AU.master.gain.value = AU.muted ? 0 : 0.5;
  $('#sndW').style.display = AU.muted ? 'none' : '';
}
