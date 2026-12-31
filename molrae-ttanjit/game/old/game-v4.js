import * as S from '../src/tower.js';
const INK = '#1f2340', cv = document.getElementById('c'), g = cv.getContext('2d'), A = window.ATLAS, img = new Image(); img.src = A.src;
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('ttanjit.f4.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('ttanjit.f4.' + k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } } };
const KID = [['bg_c_f', '#7bc4f0', '하늘'], ['bg_a_m', '#f3a65a', '보리'], ['player_f_h1', '#b79bf0', '단비'], ['snitch_m', '#7ed39a', '마루'], ['player_m', '#ffd45c', '나'], ['bg_b_f', '#f28aa0', '누리'], ['helper_m', '#8fb4f5', '도담'], null, ['accomplice_m', '#f2b0c8', '새벽']];
let W = 180, H = 320, K = 2, OY = 0, DPR = 1;
function fit() { DPR = Math.min(3, devicePixelRatio || 1); const w = innerWidth, h = innerHeight; K = Math.min(w / 180, h / 306); H = h / K; OY = Math.max(0, Math.min(20, (H - 320) / 2)); cv.width = w * DPR; cv.height = h * DPR; cv.style.width = w + 'px'; cv.style.height = h + 'px'; W = w / K; }
addEventListener('resize', fit); fit();
const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, B = (x, y, w, h, c) => { R(x, y, w, h, INK); R(x + 1, y + 1, w - 2, h - 2, c); };
const T = (s, x, y, z, c = INK, al = 'center', st) => { g.font = `700 ${z}px UI`; g.textAlign = al; g.textBaseline = 'middle'; if (st) { g.lineWidth = z / 4; g.lineJoin = 'round'; g.strokeStyle = st; g.strokeText(s, x, y); } g.fillStyle = c; g.fillText(s, x, y); };
const P = (f, x, y, flip) => { const q = A.f[f]; if (!q) return; const [sx, sy, w, h, ax, ay] = q; g.save(); g.translate(x, y); if (flip) g.scale(-1, 1); g.drawImage(img, sx, sy, w, h, -w * ax, -h * ay, w, h); g.restore(); };

// ── 소리(파일 없이 만듦)
let ac = null, mute = !!LS.get('mute');
const tone = (f, d, v = 0.05, ty = 'square', to = f, at = 0) => { if (!ac || mute) return; const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime + at; o.type = ty; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + d); a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(a).connect(ac.destination); o.start(t); o.stop(t + d); };
const FX = { chalk: () => tone(2300 + Math.random() * 900, 0.035, 0.02, 'triangle', 1500), floor: (h) => tone(330 * Math.pow(1.045, Math.min(34, h)), 0.06, 0.04), snap: () => tone(1800, 0.09, 0.12, 'square', 300), beat: () => { tone(78, 0.11, 0.2, 'sine', 50); tone(70, 0.11, 0.14, 'sine', 45, 0.13); }, look: () => tone(140, 0.2, 0.07, 'square', 90), hide: () => tone(500, 0.12, 0.05, 'triangle', 950), near: () => [784, 988, 1318].forEach((f, i) => tone(f, 0.13, 0.06, 'square', f, i * 0.06)), crash: () => { for (let i = 0; i < 9; i++) tone(260 - i * 18 + Math.random() * 120, 0.09, 0.09, 'square', 60, i * 0.045); }, note: () => { tone(880, 0.08, 0.05); tone(1174, 0.1, 0.05, 'square', 1174, 0.09); }, good: () => [659, 784, 1047].forEach((f, i) => tone(f, 0.12, 0.05, 'square', f, i * 0.08)), bad: () => tone(220, 0.22, 0.06, 'square', 140), bell: () => [784, 659, 587, 392].forEach((f, i) => tone(f, 0.4, 0.06, 'triangle', f, i * 0.28)) };
const wake = () => { if (!ac) try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* 소리 없음 */ } if (ac && ac.state === 'suspended') ac.resume(); };
const buzz = (v) => { try { navigator.vibrate && navigator.vibrate(v); } catch { /* 진동 없음 */ } };

Object.assign(FX, { ask: () => { tone(110, 0.35, 0.12, 'square', 70); tone(116, 0.35, 0.1, 'square', 74, 0.02); }, tick: () => tone(1200, 0.04, 0.05, 'square', 900), saved: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.11, 0.06, 'square', f, i * 0.07)), lost: () => [392, 370, 349, 262].forEach((f, i) => tone(f, i === 3 ? 0.5 : 0.16, 0.07, 'triangle', f * 0.97, i * 0.17)), boom: () => { for (let i = 0; i < 14; i++) tone(180 - i * 8 + Math.random() * 90, 0.13, 0.11, 'sawtooth', 35, i * 0.035); }, rise: () => { for (let i = 0; i < 10; i++) tone(300 + i * 70, 0.09, 0.035, 'triangle', 340 + i * 70, i * 0.08); }, wind: () => tone(500, 0.7, 0.03, 'sawtooth', 180), pop: () => tone(700, 0.05, 0.05, 'square', 1100) });
// ── 층마다 다른 모습(얼굴은 몰래퇴근 그림 임시 사용)
const LOOK = [['hr_f', '#4c8f7c', '#eec07a', '#c98c4a'], ['senior_m', '#f3f6fb', '#c4d3dc', '#8fa6b5'], ['teamlead_f', '#ffb84d', '#f7f0e2', '#d8c7a4'], ['exec_f', '#8a62b8', '#d9b98a', '#a9804c'], ['guard_m', '#3f6fb5', '#cfd3da', '#9aa1ad']];
const NF = S.FLOORS.length;
let mode = 'title', fl = Math.min(NF - 1, LS.get('at') || 0), sim = null, plan, rec, foes = [], acc = 0, inp = {}, down = null, fx = [], bits = [], shake = -9, laugh = -9, happy = -9, now = 0, freeze = 0, waiting = false, big0 = 0, tEnd = 0, talk = null, beatT = 0, chalkT = 0, tries = LS.get('tries') || {}, enter = -9, crack = 0, tickN = 9;
const FL = () => S.FLOORS[fl];
function start(n, again) {
  fl = n; const carry = (LS.get('carry') || {})[n] || 0; tries[n] = (tries[n] || 0) + 1; LS.set('tries', tries); plan = S.plan(n, 7000 + n * 101 + tries[n] * 13, carry); plan.calm = !LS.get('asked'); sim = S.create(plan); rec = S.recorder(); acc = 0; inp = {}; down = null; fx = []; bits = []; talk = null; freeze = 0; big0 = carry; crack = 0; shake = laugh = happy = -9; waiting = n === 0 && !again && !LS.get('at'); hud.n = 0;
  foes = S.SEATS.map((q, i) => (q && i !== S.ME ? { s: S.create(plan), f: S.player(S.bot(plan, n * 100 + i, [0.1, 0.4, 0.7][i % 3], 1).log) } : null)); mode = 'play'; enter = again ? -9 : now;
}
const pop = (s, x, y, c, z = 13, d = 1) => fx.push({ s, x, y, c, z, d, t: now }), TX = 119, TY = 150;
function tick() {
  const h0 = S.floors(sim), x = { hold: inp.hold, pick: inp.pick }; inp.pick = undefined; rec.put(sim.n + 1, x); S.step(sim, x); events(h0);
  if (!sim.ask) for (const f of foes) if (f && !f.s.over && !f.s.ask) S.step(f.s, f.f(f.s.n + 1)); else if (f && f.s.ask) S.step(f.s, f.f(f.s.n + 1));
}
const fly = (n) => { for (let i = 0; i < Math.min(18, n); i++) bits.push({ x: TX, y: TY - i * 5, fly: 1, t: now + i * 0.014, c: i }); };
const burst = (x, y, n, sp = 90) => { for (let i = 0; i < n; i++) bits.push({ x: x + (Math.random() - 0.5) * 10, y: y - i * 5, vx: (Math.random() - 0.5) * sp, vy: -30 - Math.random() * 60, t: now, c: i, r: Math.random() * 6 }); };
function events(h0) {
  const c = S.cur(sim);
  for (const e of sim.ev) {
    if (e === 'floor') FX.floor(sim.h); if (e === 'blow') { FX.pop(); bits.push({ x: TX, y: TY - h0 * 5, vx: 130 + Math.random() * 50, vy: -40, t: now, c: h0, r: 5 }); } if (e === 'gust') FX.wind();
    if (e === 'tell') { beatT = 0; if (c.snap) { FX.boom(); shake = now; pop('펑!', 90, 205, '#e0243c', 22, 0.7); } } if (e === 'look') FX.look();
    if (e === 'hide' || e === 'near') { fly(h0); if (e === 'near') { FX.near(); freeze = 0.12; buzz(20); pop(sim.max ? '심장 철렁! 2배' : '간발의 차!', 96, 84, '#1f7ae0', 16, 1.1); happy = now; } else FX.hide(); pop('+' + sim.last, 96, 104, e === 'near' ? '#1f7ae0' : INK, e === 'near' ? 22 : 16, 1.1); }
    if (e === 'spill') { FX.crash(); shake = now; burst(TX, TY, 14); pop('넘쳤다!', 92, 92, '#e0243c', 18, 1); }
    if (e === 'ask') { FX.ask(); buzz(60); shake = now; down = null; inp.hold = false; tickN = 9; talk = { t: now, ask: sim.ask, h: h0, st: 'ask', sur: c.k !== 'look' }; }
    if (e === 'grab') { FX.crash(); buzz([60, 40, 90]); shake = laugh = now; burst(TX, TY, Math.max(3, h0)); pop('들켰다!', 92, 90, '#e0243c', 19, 1.2); }
    if (e === 'saved' || e === 'lost') { const ok = e === 'saved', f = FL(); LS.set('asked', 1); talk = { ...talk, st: 'say', t: now, ok, line: sim.said < 0 ? ['저기… 그게… 음…', '말을 잃었구나'] : (ok ? f.ok[sim.was.ok] : f.no[sim.was.no]), v: sim.last }; FX.pop(); if (ok) { const k = LS.get('found') || {}; k[fl + '.' + sim.was.ok] = 1; LS.set('found', k); } }
    if (e === 'bell') FX.bell();
  }
  if (sim.over && !talk) finish();
}
function talkEnd() { const q = talk; talk = null; if (q.ok) { fly(q.h); happy = now; pop('+' + q.v, 96, 104, '#1f7ae0', 20, 1); } else { burst(TX, TY, 12); laugh = shake = now; FX.crash(); } if (sim.over) finish(); }
function finish() {
  down = null; inp = {}; tEnd = now; const c = LS.get('carry') || {};
  if (sim.win) { c[fl] = 0; mode = 'break'; FX.boom(); buzz([80, 40, 160]); setTimeout(() => FX.rise(), 900); LS.set('at', Math.max(LS.get('at') || 0, fl + 1)); } else { c[fl] = Math.min(Math.floor(plan.goal / 2), Math.floor(sim.bank * 0.4)); mode = 'fail'; if (sim.out) FX.bell(); } LS.set('carry', c);
}
// ── 입력
const at = (e) => [e.clientX / K - (W - 180) / 2, e.clientY / K - OY], btns = [], btn = (id, x, y, w, h) => btns.push({ id, x, y, w, h });
cv.addEventListener('pointerdown', (e) => {
  e.preventDefault(); wake(); const [x, y] = at(e), b = btns.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h); if (b) { act(b.id); return; }
  if (talk) { if (talk.st === 'say' && now - talk.t > 1.5) talkEnd(); return; } if (mode !== 'play' || down) return;
  try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ } down = { id: e.pointerId }; inp.hold = true; waiting = false; enter = -9;
});
const up = (e) => { if (down && e.pointerId === down.id) { down = null; inp.hold = false; } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
addEventListener('blur', () => { down = null; inp.hold = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (talk && talk.st === 'ask' && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) { act(e.code === 'ArrowUp' ? 'p0' : 'p1'); return; } if (e.code !== 'Space') return; e.preventDefault(); wake(); if (e.repeat) return; if (talk) { if (talk.st === 'say' && now - talk.t > 1.5) talkEnd(); } else if (mode === 'play') { inp.hold = true; waiting = false; enter = -9; } else act('go'); }); addEventListener('keyup', (e) => { if (e.code === 'Space') inp.hold = false; });
function act(id) {
  if (id === 'mute') { mute = !mute; LS.set('mute', mute); } if (id === 'home') { mode = 'title'; sim = null; fl = Math.min(NF - 1, LS.get('at') || 0); }
  if (id[0] === 'p' && talk && talk.st === 'ask' && now - talk.t > 0.35) { inp.pick = +id[1]; tick(); }
  if (id === 'go') { if (mode === 'title') start(fl); else if (mode === 'fail') start(fl, true); else if (mode === 'break' && now - tEnd > 2.6) { if (fl + 1 < NF) start(fl + 1); else act('home'); } }
  if (id[0] === 'f' && mode === 'title') start(+id.slice(1));
}
// ── 배경 5곳
function room1() {
  R(0, 26, 180, 214, '#e9c994'); for (let y = 66; y < 240; y += 9) R(0, y, 180, 1, '#dfba82');
  R(0, 26, 180, 40, '#fbf3dc'); R(0, 58, 180, 8, '#8fc3a5'); R(0, 66, 180, 1, INK);
  for (let i = 0; i < 6; i++) { B(6 + i * 13, 34, 13, 29, ['#f6a76b', '#7cc1ea', '#8fd19e'][i % 3]); R(16 + i * 13, 49, 1, 1, INK); }
  B(94, 32, 49, 25, '#c98c4a'); ['#fff', '#ffe36e', '#ffc0d6', '#b9ecab'].forEach((c, i) => B(97 + i * 11, 35 + (i % 2) * 3, 9, 14, c));
  g.fillStyle = INK; g.beginPath(); g.arc(161, 43, 10.5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(161, 43, 9.5, 0, 7); g.fill();
  const a = sim ? (sim.t / plan.end) * Math.PI * 2 - Math.PI / 2 : 0; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(161, 43); g.lineTo(161 + Math.cos(a) * 7, 43 + Math.sin(a) * 7); g.stroke();
}


const cloud = (x, y, z, c = '#fff') => { g.fillStyle = c; for (const [a, b, r] of [[-9, 0, 7], [0, -4, 9], [10, 0, 7], [0, 3, 8]]) { g.beginPath(); g.arc(x + a * z, y + b * z, r * z, 0, 7); g.fill(); } };
function room(n) {
  if (n === 0) return room1();
  if (n === 1) { // 과학실
    R(0, 26, 180, 214, '#b9d3d6'); for (let y = 66; y < 240; y += 18) for (let x = (y / 18 & 1) * 18; x < 180; x += 36) R(x, y, 18, 18, '#aec9cd'); R(0, 26, 180, 40, '#e8f6f2'); R(0, 66, 180, 1, INK);
    for (let k = 0; k < 2; k++) { B(20 + k * 82, 53, 72, 4, '#8a6a4a'); for (let i = 0; i < 5; i++) { const x = 25 + k * 82 + i * 13, c = ['#ff7f9f', '#7ce0a0', '#7cc1ff', '#ffd95c', '#c49bf5'][(i + k * 2) % 5], h = i % 2 ? 14 : 10; B(x, 53 - h, 9, h, '#f4fbff'); R(x + 1, 53 - h / 2 - 1, 7, h / 2, c); const q = (now * 0.9 + i * 0.37) % 1; R(x + 3 + (i % 3), 50 - h - q * 9, 2, 2, c); } } B(130, 30, 44, 10, '#fff'); T('실험 중', 152, 35.5, 6.5);
  } else if (n === 2) { // 급식실
    R(0, 26, 180, 214, '#ffe7c2'); for (let y = 66; y < 240; y += 15) for (let x = 0; x < 180; x += 30) R(x + (y / 15 & 1) * 15, y, 15, 15, '#ffdba8'); R(0, 26, 180, 40, '#fff8ea'); for (let x = 0; x < 180; x += 12) R(x, 26, 1, 32, '#f1e3c8'); R(0, 57, 180, 9, '#ef8a5a'); R(0, 66, 180, 1, INK);
    B(22, 31, 60, 23, '#3f6b57'); T('오늘은 카레', 52, 39, 8, '#fff'); T('국물 리필 됨', 52, 48, 5.5, '#ffe36e'); for (let i = 0; i < 3; i++) { const x = 98 + i * 26; B(x, 46, 21, 11, '#cfd6e0'); R(x + 1, 47, 19, 3, ['#e8a13c', '#e85a4a', '#7cc46a'][i]); for (let k = 0; k < 2; k++) { const q = (now * 0.6 + i * 0.3 + k * 0.5) % 1; g.globalAlpha = 1 - q; R(x + 6 + k * 7 + Math.sin(q * 9) * 2, 44 - q * 13, 3, 4, '#fff'); g.globalAlpha = 1; } }
  } else if (n === 3) { // 음악실
    R(0, 26, 180, 214, '#d8b48c'); for (let y = 66; y < 240; y += 12) R(0, y, 180, 1, '#c9a279'); R(0, 26, 180, 40, '#eadcf7'); for (let i = 0; i < 15; i++) R(i * 12, 26, 6, 40, '#e1cff3'); R(0, 66, 180, 1, INK);
    B(24, 38, 48, 27, '#2c2f4a'); R(26, 51, 44, 6, '#fff'); for (let i = 0; i < 11; i++) R(28 + i * 4, 51, 1.6, 3.5, INK); for (let i = 0; i < 3; i++) { const x = 92 + i * 28; B(x, 35, 20, 24, '#fff'); T('♪', x + 10, 47 + Math.sin(now * 4 + i) * 1.5, 13, ['#e0588a', '#3f8fe0', '#38a869'][i]); }
  } else { // 옥상
    R(0, 26, 180, 90, '#8fd0ff'); R(0, 26, 180, 24, '#a9dcff'); for (let i = 0; i < 9; i++) { const h = 12 + (i * 29) % 20; R(i * 21, 66 - h, 18, h, '#7fb2dd'); for (let k = 0; k < 3; k++) R(i * 21 + 3 + k * 5, 70 - h, 2, 2, '#cfe8ff'); } cloud((now * 5) % 240 - 30, 40, 0.9); cloud((now * 3 + 130) % 240 - 30, 34, 0.7);
    R(0, 66, 180, 174, '#c3c8d1'); for (let y = 90; y < 240; y += 30) R(0, y, 180, 1, '#b2b8c3'); for (let x = 0; x < 180; x += 9) R(x, 52, 1.5, 14, '#5f6b80'); R(0, 51, 180, 2, '#5f6b80'); R(0, 66, 180, 1, INK);
  }
}
/** 교실 위쪽 경계. 옥상만 구름 */
function ceiling(n, q) {
  if (n === NF - 1) { for (let i = 0; i < 9; i++) cloud(i * 23 - 4, 27 + (i % 2) * 3, 1, i % 2 ? '#fff' : '#eef6ff'); return; }
  R(0, 25, 180, 7, '#8c93a6'); R(0, 25, 180, 1, INK); R(0, 31, 180, 1, INK); g.strokeStyle = INK; g.lineWidth = 0.9; const k = Math.ceil(q * 6); for (let i = 0; i < k; i++) { const a = [0.1, 0.7, 1.3, 1.9, 2.5, 3][i]; g.beginPath(); g.moveTo(9, 31); g.lineTo(9 + Math.cos(a) * 7, 31 + Math.sin(a) * 6 * q); g.lineTo(9 + Math.cos(a + 0.3) * (9 + q * 9), 32 + Math.sin(a + 0.2) * (8 + q * 7)); g.stroke(); }
}
// ── 물건 5가지
const IK = [['#fff', '#5aa9f0'], ['#dff6ff', '#7ce0a0'], ['#cfd6e4', '#eef2f9'], ['#fff', '#c9a6ee'], ['#d9a566', '#b98246']];
function brick(k, i, x, y, w, h) {
  const [a, b] = IK[k]; if (k === 2) w *= 1.15; if (h < 2.2) { R(x - w / 2, y - h, w, h, i % 2 ? a : b); return; } const X = x - w / 2, Y = y - h, F = (c, p = 0, q = 1, u = 0, v = 1) => R(X + 0.7 + (w - 1.4) * p, Y + 0.7 + (h - 0.8) * u, (w - 1.4) * (q - p), (h - 0.8) * (v - u), c); R(X, Y, w, h + 0.6, INK); F(a);
  if (k === 0) F(['#5aa9f0', '#f08aa8', '#6cc98a'][i % 3], 0.28, 0.72); else if (k === 1) F(['#ff7f9f', '#7ce0a0', '#7cc1ff', '#ffd95c'][i % 4], 0.08, 0.92, 0.35, 1); else if (k === 2) { F(b, 0.12, 0.88, 0.15, 0.7); F(['#e8a13c', '#e85a4a', '#7cc46a'][i % 3], 0.2, 0.45, 0.2, 0.6); } else if (k === 3) { F('#b7bdd0', 0.1, 0.9, 0.45, 0.6); F(INK, 0.2 + (i % 4) * 0.17, 0.32 + (i % 4) * 0.17, 0.2, 0.8); } else { F('#f3e2c0', 0.42, 0.58); F(b, 0, 1, 0.8, 1); }
}
const lean = (i, n, wob) => Math.sin(now * 5 + i * 0.12) * wob * (i / Math.max(8, n)) ** 2 + (i % 2 ? 0.5 : -0.5);
function tower(n, x, y, w, cap, k, wob, push = 0) { const b = Math.min(w * 0.36, cap / Math.max(1, n)); for (let i = 0; i < n; i++) brick(k, i, x + lean(i, n, wob) + push * (i / Math.max(8, n)) ** 2, y - i * b, w, b); return y - n * b; }
/** 왼쪽 벽 뒤에 숨긴 탑. q = 천장까지 비율 */
function hidden(q, top = 32) { const n = Math.max(0, Math.round(q * 40)), h = (238 - top) / 40; for (let i = 0; i < n; i++) brick(fl, i, 9 + (i % 2 ? 0.6 : -0.6) + (sim && q > 0.75 ? Math.sin(now * 30 + i) * 0.3 : 0), 238 - i * h, 13, h); return 238 - n * h; }
function toyFace(x, y) { B(x - 9, y - 3, 19, 9, '#fff'); R(x, y - 3, 1, 9, INK); for (const a of [-6, 3]) { R(x + a, y, 4, 1, '#9fb0cc'); R(x + a, y + 2, 4, 1, '#9fb0cc'); } }
function kid(i, s, o) {
  const [x, y] = S.SEATS[i], [who, shirt] = KID[i], me = i === S.ME, t = now + i * 1.7, busy = s.h > 0, [, , dk, dk2] = LOOK[fl]; let mood = 'calm', dy = 0, dx = 0, emo = null, arms = false; const sq = 1 + Math.sin(t * 2.2) * 0.012;
  if (busy) { mood = s.h > 11 || o.tell ? 'tense' : 'happy'; if (o.tell) { emo = 'sweat'; dx = Math.sin(t * 60) * 0.7; } dy = -Math.abs(Math.sin(t * 8)) * 1.2; } else if (o.watched) mood = 'poker';
  if (now - laugh < 1.3) { if (me) { mood = 'panic'; dx = Math.sin(t * 70) * 1.5; } else { mood = 'happy'; dy = -Math.abs(Math.sin(t * 12)) * 2.5; } } if (now - happy < 0.8 && me) { dy = -Math.abs(Math.sin((now - happy) * 9)) * 8; mood = 'happy'; emo = 'note'; arms = true; }
  g.save(); g.translate(x + dx, y + dy + 2); g.scale(2 - sq, sq); B(-10, -13, 20, 13, shirt); R(-3, -12, 6, 3, '#fff'); if (arms) { B(-17, -24, 5, 14, shirt); B(12, -24, 5, 14, shirt); } P(`head/${who}_front`, 0, 4); P(`mood/${mood}`, 0, 4); if (who.startsWith('snitch')) P('acc/glasses', 0, 4); g.restore(); if (emo) P(`emo/${emo}_${Math.floor(t * 3) % 2}`, x + 14, y - 14);
  B(x - 17, y, 35, 13, dk); R(x - 16, y + 7, 33, 5, me ? '#ffc83c' : dk2); if (!busy) toyFace(x, y); if (me) T('나', x, y + 9.8, 5.6); else if (busy) tower(S.floors(s), x + 23, y + 12, 9, 34, fl, 1);
}
const danger = () => (mode === 'play' && !talk ? S.turn(sim) : 0);
function teacher(k, d) {
  const back = k === 'look', side = k === 'tell' && d >= S.RED, z = 1.4 + (k === 'tell' ? d * 0.1 : 0), [who, col] = LOOK[fl]; g.save(); g.translate(92 + (d > 0.8 ? Math.sin(now * 70) * 0.8 : 0), 246); g.scale(z, z); g.translate(0, k === 'write' ? Math.sin(now * 9) * 0.6 : 0); B(-12, -18, 25, 22, col); if (!back) R(-3, -17, 7, 9, fl === 1 ? '#7cc1ea' : '#fff');
  if (k === 'write') { const a = Math.sin(now * (fl === 3 ? 16 : 11)) * 3; B(12, -23 + a, 16, 6, col); B(26, -25 + a, 6, 7, '#f6c79c'); if (fl === 0) B(31, -25 + a, 6, 3, '#fff'); if (fl === 1) { B(31, -30 + a, 7, 11, '#eaf8ff'); R(32, -25 + a, 5, 5, '#7ce0a0'); } if (fl === 2) { B(31, -24 + a, 10, 3, '#cfd6e0'); B(39, -25 + a, 7, 6, '#cfd6e0'); } if (fl === 3) B(31, -28 + a, 2.5, 12, '#7a4a2a'); if (fl === 4) for (let i = 0; i < 3; i++) R(34 + i * 4, -18 + ((now * 30 + i * 7) % 16), 1.6, 1.6, '#e8b04a'); } if (k === 'tell') B(12, -14 + d * 4, 14 - d * 6, 6, col);
  P(back ? `head/${who}_back` : side ? `head/${who}_side` : `head/${who}_front`, 0, -2, side); if (!back) P('mood/' + (k === 'tell' ? (d > 0.2 ? 'suspect' : 'look') : 'calm'), side ? -3 : 0, -2, side); g.restore();
}
/** 맨 아래 띠: 선생님이 하던 일이 얼마나 남았나. 다 끝나면 돌아본다 */
function strip(k) {
  R(0, 240, 180, 17, ['#2f6b52', '#46606b', '#a8693f', '#4a3a66', '#6b7482'][fl]); R(0, 240, 180, 1, INK); R(0, 256, 180, 3, '#4a4458'); if (!sim || mode !== 'play' || k === 'look') return; const c = S.cur(sim), p = c.k === 'write' ? (c.more ? 1 : c.p0 + (c.p1 - c.p0) * (sim.t - c.a) / (c.b - c.a)) : c.p1;
  if (fl === 0) { const s = S.LINES[c.li]; g.font = '700 9.5px UI'; const w = g.measureText(s).width, x = 90 - w / 2; T(s, x, 249.5, 9.5, 'rgba(255,255,255,.32)', 'left'); g.save(); g.beginPath(); g.rect(x - 1, 240, w * p + 1, 17); g.clip(); T(s, x, 249.5, 9.5, '#fff', 'left'); g.restore(); if (c.k === 'write') R(x + w * p, 244, 2, 9, '#ffe36e'); }
  else if (fl === 1) { B(40, 243, 100, 11, '#eaf8ff'); R(41, 244, 98 * p, 9, p > 0.8 ? '#ff7f7f' : '#7ce0a0'); for (let i = 0; i < 6; i++) { const q = (now * 1.4 + i * 0.17) % 1; if (i / 6 < p) R(46 + i * 16, 252 - q * 7, 2, 2, '#fff'); } }
  else if (fl === 2) for (let i = 0; i < 7; i++) { const x = 33 + i * 17; B(x, 244, 14, 9, '#f3f6fa'); const q = Math.max(0, Math.min(1, p * 7 - i)); if (q) R(x + 2, 246, 10 * q, 5, '#e8a13c'); }
  else if (fl === 3) { for (let i = 0; i < 4; i++) R(26, 244 + i * 3.4, 128, 0.7, '#a793c9'); for (let i = 0; i < 9; i++) { const x = 32 + i * 14, y = 252 - (i * 5 % 4) * 2.6, on = p * 9 > i; g.fillStyle = on ? '#ffe36e' : '#8d7bb0'; g.beginPath(); g.arc(x, y, 2.3, 0, 7); g.fill(); R(x + 1.6, y - 7, 0.9, 7, on ? '#ffe36e' : '#8d7bb0'); } }
  else for (let i = 0; i < 12; i++) if (i / 12 >= p - 0.001) R(38 + i * 9, 249 + (i % 3), 2.6, 2, '#ffd978'); else if (i === Math.floor(p * 12 - 0.001)) { const b = Math.abs(Math.sin(now * 14)) * 2; B(32 + i * 9, 244 + b, 8, 6, '#aab4c8'); R(38 + i * 9, 246 + b, 2, 1.5, '#ff9a3c'); }
  if (c.more) T('더!', 163, 249, 9, '#ffe36e');
}
function heart(x, y, on, z = 1) { g.save(); g.translate(x, y); g.scale(z, z); for (const [c, o] of [[INK, 0], [on ? '#ff4d5e' : '#dfe5f2', 1]]) { const a = [[1, 0, 3], [6, 0, 3], [0, 1, 10], [0, 2, 10], [0, 3, 10], [1, 4, 8], [2, 5, 6], [3, 6, 4], [4, 7, 2]]; for (const [q, r, w] of a) if (!o) R(q - 0.8, r - 0.8, w + 1.6, 2.6, c); else R(q, r, w, 1.05, c); } g.restore(); }
function hud() {
  R(-60, -40, 300, 65, '#fff'); const hit = now - laugh < 0.8 ? Math.sin(now * 40) * 1.2 : 0; for (let i = 0; i < 3; i++) heart(6 + i * 13 + (i === sim.hearts ? hit : 0), 8, i < sim.hearts); big0 += (sim.bank - big0) * 0.18; if (Math.abs(sim.bank - big0) < 0.5) big0 = sim.bank;
  const left = Math.max(0, plan.goal - Math.round(big0)); T(`${fl === NF - 1 ? '구름' : '천장'}까지 ${left}층`, 92, 12, 12, left < plan.goal * 0.25 ? '#e0243c' : INK); const c = S.cur(sim); if (c.k === 'write') hud.n = c.n; for (let i = 0; i < plan.f.N; i++) R(172 - (plan.f.N - 1 - i) * 4.6, 9, 3.4, 7, i < hud.n ? '#d5dae6' : i === hud.n ? '#ffc83c' : '#8d95ab');
}
function deck(k, d) {
  const y = 265, h = Math.min(H - OY, 330) - y - 8, fl0 = S.floors(sim); R(-60, 259, 300, 400, '#e3e9f5'); if (talk) return talkDeck(y, h); let s = '꾹 눌러 쌓기', f = '#ffe36e', c = INK, z = 15;
  if (k === 'look') { s = '바른 자세'; f = '#fff'; } else if (S.gust(sim) === 1 && fl0) { s = '날아간다!'; f = '#ff4d5e'; c = '#fff'; z = 18; } else if (k === 'tell') { if (sim.h > 0) { if (fl > 0) { s = `떼면 +${fl0}`; z = 17; } else if (d >= S.RED) { s = '지금 떼!'; f = '#ff4d5e'; c = '#fff'; z = 17 + d * 9; } else { s = '아직…'; f = '#ffb45c'; z = 17; } } else { s = '쉿…'; f = '#fff'; } } else if (sim.h > 0) { s = `떼면 +${fl0}`; z = 17; }
  const dn = sim.hold ? 1.5 : 0, pul = waiting ? Math.sin(now * 6) * 1.5 : 0; R(8 - pul, y + 2 - pul, 164 + pul * 2, h + pul * 2, INK); B(8 - pul, y + dn - pul, 164 + pul * 2, h + pul * 2, f); T(s, 90, y + dn + h / 2, z, c);
}
// ── 변명
const bubble = (s, x, y, z, tx, ty, c = '#fff') => { g.font = `700 ${z}px UI`; const w = Math.min(168, g.measureText(s).width + 14), X = Math.max(4, Math.min(176 - w, x - w / 2)); g.fillStyle = c; g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.roundRect(X, y - z, w, z * 2, 5); g.fill(); g.stroke(); const bx = Math.max(X + 8, Math.min(X + w - 14, tx)), up0 = ty < y; g.beginPath(); g.moveTo(bx, up0 ? y - z + 0.5 : y + z - 0.5); g.lineTo(tx, ty); g.lineTo(bx + 7, up0 ? y - z + 0.5 : y + z - 0.5); g.fill(); g.beginPath(); g.moveTo(bx, up0 ? y - z : y + z); g.lineTo(tx, ty); g.lineTo(bx + 7, up0 ? y - z : y + z); g.stroke(); T(s, X + w / 2, y + 0.5, z); };
function person(who, col, x, y, z, mood, tie = '#fff') { g.save(); g.translate(x, y); g.scale(z, z); B(-13, -13, 27, 40, col); R(-3, -12, 7, 10, tie); P(`head/${who}_front`, 0, 0); P('mood/' + mood, 0, 0); g.restore(); }
function talkDraw() {
  const a = now - talk.t, ask = talk.st === 'ask', e = ask ? Math.min(1, a * 5) : 1, [who, col] = LOOK[fl], f = FL(), rep = !ask && a > 0.95, ok = talk.ok; g.fillStyle = `rgba(28,24,52,${0.72 * e})`; g.fillRect(-20, 20, 220, 245);
  const jx = ask && a < 0.4 ? Math.sin(a * 80) * 3 : 0, nod = rep && ok ? Math.abs(Math.sin(a * 8)) * 3 : 0; g.save(); g.beginPath(); g.rect(-10, 26, 200, 233); g.clip();
  person(who, col, 132 + (1 - e) * 80 + jx, 150 - nod, 2.7, rep ? (ok ? 'happy' : 'poker') : 'suspect', fl === 1 ? '#7cc1ea' : '#fff'); person('player_m', KID[4][1], 42 - (1 - e) * 60, 208 + (rep ? (ok ? -Math.abs(Math.sin(a * 9)) * 7 : 6) : Math.sin(a * 30) * 0.8), 1.9, rep ? (ok ? 'happy' : 'panic') : ask ? 'found' : 'happy');
  const n = Math.min(14, Math.max(5, talk.h)); if (!rep || ok) tower(n, 84, 222, 22, 90, fl, rep ? 1 : 3); else { const q = Math.min(1, (a - 0.95) * 2.2); g.save(); g.translate(84 + 70 * q, 222 - 40 * q); g.rotate(q * 0.5); tower(n, 0, 0, 22, 90, fl, 2); g.restore(); } g.restore();
  if (ask) bubble(talk.sur ? '잠깐! 그게 뭐니?' : '그게 뭐니?', 92, 50, 12, 126, 82); else { if (!rep) bubble(talk.line[0], 80, 126, 9.5, 48, 158, '#fff7cf'); else { bubble(talk.line[1], 92, 50, 11 * (a < 1.05 ? 0.7 + (a - 0.95) * 3 : 1), 126, 82); T(ok ? '통했다!' : '압수!', 48, 128, 20 * (a < 1.1 ? 1.3 : 1), ok ? '#1f7ae0' : '#e0243c', 'center', '#fff'); } }
}
function talkDeck(y, h) {
  if (talk.st !== 'ask') { T(talk.ok ? `${FL().weak}에 약한 ${FL().who}` : '선생님마다 통하는 말이 달라요', 90, y + h / 2, 10, '#6b7390'); return; } const q = talk.ask, f = FL(), hh = Math.max(25, h / 2 - 2), L = q.left ? [f.ok[q.ok][0], f.no[q.no][0]] : [f.no[q.no][0], f.ok[q.ok][0]];
  y = y + h - hh * 2 - 4; if (hh === 25) R(0, y - 9, 180, 90, '#e3e9f5'); L.forEach((s, i) => { const Y = y + i * (hh + 4); R(8, Y + 1.5, 164, hh, INK); B(8, Y, 164, hh, i ? '#bfe3ff' : '#ffe36e'); T(s, 90, Y + hh / 2, 10.5); btn('p' + i, 8, Y, 164, hh + 2); }); if (!plan.calm) { const p = Math.max(0, 1 - sim.at / S.ASK); R(8, y - 5, 164, 3.4, '#c9d0de'); R(8, y - 5, 164 * p, 3.4, p < 0.35 ? '#e0243c' : '#1f7ae0'); }
}
// ── 화면
function scene0(n, dark) { g.save(); room(n); if (dark) { g.fillStyle = `rgba(18,16,44,${dark})`; g.fillRect(0, 26, 180, 234); } g.restore(); }
function draw() {
  btns.length = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#e3e9f5'; g.fillRect(0, 0, cv.width, cv.height); const z = K * DPR; g.setTransform(z, 0, 0, z, ((W - 180) / 2) * z, OY * z); g.imageSmoothingEnabled = false; g.save(); g.beginPath(); g.rect(0, -40, 180, 900); g.clip();
  if (mode === 'title') title(); else if (mode === 'break') breaking(); else { play(); if (mode === 'fail') fail(); } if (mode !== 'play') { B(163, 5, 13, 13, '#fff'); T(mute ? '×' : '♪', 169.5, 12, 8); btn('mute', 156, 0, 24, 24); } g.restore();
}
function play() {
  const on = mode === 'play', k = S.phase(sim), d = danger(), seen = on && k === 'look', gu = on ? S.gust(sim) : 0, sh = now - shake < 0.4 ? Math.sin(now * 90) * 2.5 : 0, my = on && !talk ? S.floors(sim) : 0;
  g.save(); g.beginPath(); g.rect(0, 25, 180, 235); g.clip(); g.translate(sh, 0); if (d > 0 && my) { const q = 1 + d * d * 0.05; g.translate(92, 160); g.scale(q, q); g.translate(-92, -160); } room(fl); const q = Math.min(1, big0 / plan.goal); hidden(q); ceiling(fl, Math.max(0, (q - 0.4) / 0.6)); if (fl) { B(1, 236, 17, 6, '#6b5a4a'); for (const x of [2, 7, 12]) R(x, 233, 3, 4, '#6b5a4a'); }
  if (seen) { const a = Math.min(1, (sim.t - S.cur(sim).a) * 10); g.fillStyle = `rgba(255,60,80,${0.27 * a})`; g.beginPath(); g.moveTo(92, 196); g.lineTo(-20, 70); g.lineTo(200, 70); g.closePath(); g.fill(); }
  for (let i = 0; i < 9; i++) if (S.SEATS[i]) kid(i, i === S.ME ? { h: my } : foes[i].s, { watched: seen, tell: k === 'tell' && !talk });
  if (gu > 0) { g.strokeStyle = `rgba(255,255,255,${0.4 + gu * 0.5})`; g.lineWidth = gu === 1 ? 2 : 1; for (let i = 0; i < (gu === 1 ? 14 : 5); i++) { const x = ((i * 53 + now * (gu === 1 ? 420 : 180)) % 260) - 40, y = 76 + (i * 31) % 150; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 18, y - 4, x + 34, y); g.stroke(); } if (gu < 1) T('바람 온다!', 92, 60, 13 + gu * 4, '#1f7ae0', 'center', '#fff'); }
  teacher(on ? k : 'write', d); if (S.cur(sim).snap && k === 'tell' && on) { const t = sim.t - S.cur(sim).a; for (let i = 0; i < 7; i++) cloud(60 + i * 11, 236 - t * 22 - (i % 3) * 9, 0.8, `rgba(170,240,190,${Math.max(0, 0.9 - t)})`); }
  if (my) { const c = plan.f.cap, ty = tower(my, TX, TY, 15, 104, fl, 2 + my * 0.16 + d * 3, gu * 22); T(String(my), TX + gu * 20, ty - 8, 12, d > 0 || (c && my > c - 4) ? '#e0243c' : INK, 'center', '#fff'); if (plan.f.combo && sim.chain) T(`빠르기 +${Math.min(120, sim.chain * 20)}%`, TX, ty - 18, 7, '#1f7ae0', 'center', '#fff'); } if (on && plan.f.cap && !talk) { const y = TY - plan.f.cap * 5; for (let i = 0; i < 5; i++) R(TX - 13 + i * 5.5, y, 3.5, 1.4, '#e0243c'); T('넘침', TX + 23, y + 0.5, 6, '#e0243c', 'center', '#fff'); }
  bits = bits.filter((b) => now - b.t < (b.fly ? 0.36 : 1.1)); for (const b of bits) { const a = now - b.t; if (a < 0) { brick(fl, b.c, b.x, b.y, 15, 5); continue; } if (b.fly) { const e = a / 0.36, ty = 238 - q * 206; brick(fl, b.c, b.x + (9 - b.x) * e, b.y + (ty - b.y) * e * e, 15 - 3 * e, 5); } else { g.save(); g.translate(b.x + b.vx * a, Math.min(236, b.y + b.vy * a + 260 * a * a)); g.rotate(b.r * a * 2); brick(fl, b.c, 0, 0, 15, 5); g.restore(); } }
  strip(on ? k : 'look'); const en = now - enter; if (en < 0.7) { g.fillStyle = `rgba(18,16,44,${0.85 * (1 - en / 0.7)})`; g.fillRect(-10, 20, 200, 240); } if (talk) talkDraw(); g.restore();
  if (on && !talk && (seen || d > 0)) { g.strokeStyle = `rgba(224,36,60,${seen ? 0.8 : d * 0.8})`; const w = seen ? 3 : 1 + d * 7; g.lineWidth = w; g.strokeRect(w / 2, 26 + w / 2, 180 - w, 214 - w); }
  fx = fx.filter((f) => now - f.t < f.d); if (!talk) for (const f of fx) { const a = now - f.t; T(f.s, f.x, f.y - 6 * Math.min(1, a * 5), f.z * (a < 0.12 ? 0.6 + a * 5 : 1.2 - Math.min(0.2, (a - 0.12) * 1.6)), f.c, 'center', '#fff'); }
  if (on) { hud(); deck(k, d); if (fl === 0 && !talk) coach(k); else if (!talk && en < 3) { tip(`${fl + 1}층 ${FL().n}`, 48); tip(`${FL().item}: ${FL().say}`, 68); } } else { R(-60, -40, 300, 65, '#fff'); R(-60, 259, 300, 400, '#e3e9f5'); }
}
const tip = (s, y) => { g.font = '700 10.5px UI'; const w = g.measureText(s).width + 16; B(90 - w / 2, y - 9, w, 18, '#fff'); T(s, 90, y + 0.5, 10.5); };
function coach(k) { const n = hud.n || 0; if (waiting) tip('꾹 눌러 탑을 쌓아요', 60); else if (n === 0 && k === 'write' && sim.h > 0) tip('글씨를 다 쓰면 돌아봐요', 60); else if (n === 0 && k === 'tell' && sim.h > 0) tip(S.turn(sim) >= S.RED ? '지금 손을 떼요!' : '빨개질 때까지 기다려요', 60); else if (n === 1 && k === 'write' && sim.t < S.cur(sim).a + 1.1) tip('왼쪽 탑으로 천장을 뚫어요!', 60); }
function big(id, s, x, w, y, c) { R(x, y + 2, w, 34, INK); B(x, y, w, 34, c); T(s, x + w / 2, y + 17, 12); btn(id, x, y, w, 36); }

/** 얼굴 그림자(캔버스 filter는 아이폰에서 안 돼서 직접 만듦) */
const SH = {}; function shade(f) { const [sx, sy, w, h, ax, ay] = A.f[f]; if (!SH[f]) { const c = SH[f] = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d'); q.drawImage(img, sx, sy, w, h, 0, 0, w, h); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#07061a'; q.fillRect(0, 0, w, h); } g.drawImage(SH[f], -w * ax, -h * ay); }
/** 천장을 뚫고 위층이 살짝 보이는 장면 */
function breaking() {
  const a = now - tEnd, last = fl === NF - 1, q = Math.max(0, Math.min(1, (a - 0.95) / 1.25)), e = q * q * (3 - 2 * q), cam = e * 200, sh = a < 0.95 ? Math.sin(now * 95) * (a < 0.45 ? 1.5 + a * 4 : 4 * (1 - (a - 0.45) * 2)) : 0;
  g.save(); g.beginPath(); g.rect(0, 25, 180, 235); g.clip(); g.translate(sh, 0); g.save(); g.translate(0, cam); room(fl); hidden(1, a < 0.45 ? 32 : 26); for (let i = 0; i < 9; i++) if (S.SEATS[i]) { const o = laugh; laugh = -9; kid(i, { h: 0 }, { watched: false }); laugh = o; } teacher(a > 0.4 ? 'look' : 'tell', 0.9); strip('look'); ceiling(fl, 1); g.restore();
  if (a > 0.45) { g.save(); g.translate(0, cam - 234); if (last) { R(0, 0, 180, 262, '#5fb4f5'); R(0, 26, 180, 110, '#2b3f8f'); R(0, 110, 180, 60, '#4674c9'); for (let i = 0; i < 24; i++) R((i * 47) % 180, 30 + (i * 29) % 90, 1.6, 1.6, '#fff'); for (let i = 0; i < 7; i++) cloud(i * 30, 226 + (i % 2) * 6, 1.5); g.fillStyle = '#dbe4f5'; g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath(); g.arc(112, 114, 16, Math.PI, 0); g.fillStyle = '#9fe8ff'; g.fill(); g.stroke(); g.fillStyle = '#c3cde2'; g.beginPath(); g.ellipse(112, 120, 34, 10, 0, 0, 7); g.fill(); g.stroke(); for (let i = 0; i < 5; i++) R(88 + i * 11, 119, 4, 3, Math.floor(now * 5 + i) % 3 ? '#ffe36e' : '#ff7f9f'); }
    else { scene0(fl + 1, 0.74); const [who] = LOOK[fl + 1], p = now * 1.3; g.save(); g.translate(112, 196); g.scale(2.6, 2.6); R(-13, -13, 27, 27.4, '#07061a'); shade(`head/${who}_front`); if (p % 3 > 0.15) for (const x of [-6, 3]) { R(x, -21, 4, 4, '#fff'); R(x + 1, -19, 2, 2, '#07061a'); } g.restore(); } g.restore();
    const ht = 238 + cam - 208, up = Math.min(1, Math.max(0, (a - 0.5) / 0.5)) * 34; g.save(); g.translate(0, 0); if (!last || cam < 190) { g.fillStyle = INK; g.beginPath(); g.moveTo(-2, ht + 3); [[4, -5], [9, -9], [18, -6], [27, -8], [24, 1], [29, 6]].forEach(([x, y]) => g.lineTo(x, ht + y)); g.fill(); } for (let i = 0; i < up / 5; i++) brick(fl, i, 10 + Math.sin(now * 5 + i * 0.4) * i * 0.35, ht - i * 5, 13, 5); if (a > 0.45 && a < 1.7) for (let i = 0; i < 22; i++) { const t = a - 0.45, an = i * 1.7; g.save(); g.translate(12 + Math.cos(an) * 120 * t, ht + Math.sin(an) * 90 * t + 190 * t * t); g.rotate(i + t * 7); i % 3 ? B(-4, -3, 8, 6, last ? '#fff' : '#8c93a6') : brick(fl, i, 0, 0, 13, 5); g.restore(); } g.restore(); }
  if (a > 0.42 && a < 0.54) R(-10, 20, 200, 240, '#fff'); g.restore(); R(-60, -40, 300, 65, '#fff'); R(-60, 259, 300, 400, '#e3e9f5'); T(last ? '구름을 뚫었다!' : `${fl + 1}층 돌파!`, 90, 12, 13, '#1f7ae0');
  if (a > 0.45 && a < 1.2) T('콰광!', 104, 80, 34 * (a < 0.6 ? 1.4 - (a - 0.45) * 2.6 : 1), '#e0243c', 'center', '#fff'); if (a > 2.1) { const y = 62 + Math.sin(now * 3) * 1.5; if (last) { bubble('삐리? 누구냐…?', 100, y - 8, 13, 108, 92); } else { T(S.FLOORS[fl + 1].sound + '…', 104, y, 22, '#ffe36e', 'center', INK); bubble('누구니…?', 44, 112, 11, 80, 128); } }
  if (a > 2.6) big('go', last ? '여기까지 만들었어요' : `${fl + 2}층으로 올라가기`, 8, 164, 270, '#ffe36e');
}
function fail() {
  const a = Math.min(1, (now - tEnd) * 3), left = plan.goal - sim.bank, keep = (LS.get('carry') || {})[fl] || 0; T(`${fl + 1}층 ${FL().n}`, 90, 12, 12); g.save(); g.globalAlpha = a; g.translate(0, (1 - a) * 30); B(28, 62, 140, 128, '#fff'); T(sim.out ? '하트를 다 썼어요' : '종이 쳤어요', 98, 80, 10, '#6b7390'); T(`${left}층`, 98, 104, 26, '#e0243c'); T(`더 쌓으면 ${fl === NF - 1 ? '구름을' : '천장을'} 뚫어요`, 98, 125, 10); R(38, 138, 120, 1, '#dfe5f2'); T(keep ? `탑 ${keep}층은 남아 있어요` : '처음부터 다시 쌓아요', 98, 153, 10, '#1f7ae0'); T(fl + 1 < NF ? `위에서 ${S.FLOORS[fl + 1].sound} 소리가 나요` : '구름 위에 뭔가 있어요', 98, 172, 9, '#6b7390'); g.restore();
  if (now - tEnd > 0.5) { big('home', '처음', 8, 44, 270, '#fff'); big('go', '바로 다시', 58, 114, 270, '#ffe36e'); }
}
/** 첫 화면: 내 탑이 뚫고 올라간 학교 단면 */
function title() {
  const top = LS.get('at') || 0, rh = 37, by = 252, found = LS.get('found') || {}; R(-60, -40, 300, 400, '#9ad4ff'); cloud((now * 4) % 240 - 30, 40, 1); cloud((now * 2.5 + 120) % 240 - 30, 56, 0.8); T('몰래딴짓', 84, 14, 18, INK, 'center', '#fff'); R(-60, by, 300, 400, '#8ccf7a'); R(-60, by, 300, 1.5, INK);
  for (let i = 0; i < NF; i++) { const y = by - (i + 1) * rh, open = i <= top, roof = i === NF - 1; g.save(); g.beginPath(); g.rect(22, y, 146, rh); g.clip(); if (open) { g.save(); g.translate(22, y - 4); g.scale(0.81, 1); g.translate(0, -26); room(i); g.restore(); R(22, y + rh - 5, 146, 5, LOOK[i][3]); const [who, col] = LOOK[i]; g.save(); g.translate(138, y + rh + 2); B(-12, -13, 25, 22, col); P(`head/${who}_front`, 0, 0); P('mood/' + (i < top ? 'happy' : 'suspect'), 0, 0); g.restore(); } else { R(22, y, 146, rh, roof ? '#4d6f9e' : '#2c2a4c'); T(S.FLOORS[i].sound + '…', 95 + Math.sin(now * 3 + i) * 2, y + rh / 2, 11, 'rgba(255,255,255,.62)'); } g.restore(); g.strokeStyle = INK; g.lineWidth = 1.5; g.strokeRect(22, y, 146, rh);
    if (open) { const s = `${i + 1}층 ${S.FLOORS[i].n}`; g.font = '700 8px UI'; const w = g.measureText(s).width + 8; B(26, y + 3, w, 12, i === fl ? '#ffe36e' : '#fff'); T(s, 26 + w / 2, y + 9.5, 8); const n = [0, 1, 2].filter((k) => found[i + '.' + k]).length; if (n) { const t = `${S.FLOORS[i].weak}에 약함  변명 ${n}/3`; g.font = '700 6.5px UI'; const v = g.measureText(t).width + 6; B(26, y + 20, v, 10, '#fff'); T(t, 26 + v / 2, y + 25.5, 6.5, '#1f7ae0'); } btn('f' + i, 22, y, 146, rh); } }
  const n = Math.round(((Math.min(top, NF) * rh + (top < NF ? 6 + ((LS.get('carry') || {})[top] || 0) / S.FLOORS[Math.min(top, NF - 1)].goal * 26 : 18)) / 4)); for (let i = 0; i < n; i++) brick(Math.min(NF - 1, Math.floor(i * 4 / rh)), i, 12 + Math.sin(now * 2 + i * 0.1) * (i / 40) ** 2, by - i * 4, 13, 4); T('?', 96, by - NF * rh - 11 + Math.sin(now * 3) * 2, 15, '#fff', 'center', INK);
  big('go', top >= NF ? '옥상 다시 하기' : top ? `${fl + 1}층 도전` : '시작', 8, 164, 270, '#ffe36e');
}
let last = 0;
function loop(ms) {
  const d = Math.min(0.1, (ms - last) / 1000); last = ms; now += d;
  if (mode === 'play') {
    if (talk && talk.st === 'say') { if (now - talk.t > 0.95 && !talk.snd) { talk.snd = 1; FX[talk.ok ? 'saved' : 'lost'](); } if (now - talk.t > 3) talkEnd(); }
    else if (!waiting && now - enter > 0.7) { if (freeze > 0) freeze -= d; else { const slow = fl === 0 && !talk && danger() > 0 && sim.h > 0 && !hud.n && !LS.get('at'); acc += d * (slow ? 0.3 : 1); while (acc >= 1 / S.HZ && mode === 'play' && freeze <= 0 && !(talk && talk.st === 'say')) { acc -= 1 / S.HZ; tick(); } if (mode === 'play' && !talk) { const k = S.phase(sim); if (k === 'write' && (chalkT += d) > [0.13, 0.22, 0.3, 0.18, 0.26][fl]) { chalkT = 0; if (fl === 0) FX.chalk(); else if (fl === 1) tone(300 + Math.random() * 300, 0.06, 0.025, 'sine', 700); else if (fl === 2) tone(900, 0.05, 0.02, 'triangle', 500); else if (fl === 3) tone([523, 587, 659, 784, 880][Math.floor(Math.random() * 5)], 0.17, 0.035, 'triangle'); else tone(420, 0.08, 0.025, 'sine', 330); } if (k === 'tell' && (beatT -= d) <= 0) { beatT = 0.42 - 0.2 * danger(); FX.beat(); } } if (talk && talk.st === 'ask' && !plan.calm) { const n = Math.ceil(S.ASK - sim.at); if (n < tickN) { tickN = n; FX.tick(); } } } }
  }
  draw(); requestAnimationFrame(loop);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); down = null; inp.hold = false; });
window.__tj = () => ({ mode, sim, plan, waiting, fl, d: danger(), phase: sim && S.phase(sim), talk, rec, same: sim && sim.over && S.replay(Object.assign(S.plan(fl, plan.seed, plan.start), { calm: plan.calm }), rec.log).bank === sim.bank });
Promise.all([img.decode().catch(() => 0), document.fonts.load('700 12px UI', '몰래딴짓')]).then(() => requestAnimationFrame(loop));
