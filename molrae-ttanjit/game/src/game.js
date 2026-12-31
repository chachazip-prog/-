import * as S from './duel.js';
const INK = '#1f2340', cv = document.getElementById('c'), g = cv.getContext('2d'), A = window.ATLAS, img = new Image(); img.src = A.src;
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('ttanjit.d5.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('ttanjit.d5.' + k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } } };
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

const q1 = {};
Object.assign(FX, { cue: () => { tone(880, 0.07, 0.06, 'square', 1320); tone(1320, 0.1, 0.06, 'square', 1320, 0.08); }, ask: () => { tone(110, 0.35, 0.12, 'square', 70); tone(116, 0.35, 0.1, 'square', 74, 0.02); }, tick: () => tone(1200, 0.04, 0.05, 'square', 900), saved: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.11, 0.06, 'square', f, i * 0.07)), lost: () => [392, 370, 349, 262].forEach((f, i) => tone(f, i === 3 ? 0.5 : 0.16, 0.07, 'triangle', f * 0.97, i * 0.17)), boom: () => { for (let i = 0; i < 14; i++) tone(180 - i * 8 + Math.random() * 90, 0.13, 0.11, 'sawtooth', 35, i * 0.035); }, rise: () => { for (let i = 0; i < 10; i++) tone(300 + i * 70, 0.09, 0.035, 'triangle', 340 + i * 70, i * 0.08); }, wind: () => tone(500, 0.7, 0.03, 'sawtooth', 180), pop: () => tone(700, 0.05, 0.05, 'square', 1100) });
// ── 교시마다 다른 모습(얼굴은 몰래퇴근 그림 임시 사용)
const LOOK = [['hr_f', '#4c8f7c', '#eec07a', '#c98c4a'], ['senior_m', '#f3f6fb', '#c4d3dc', '#8fa6b5'], ['teamlead_f', '#ffb84d', '#f7f0e2', '#d8c7a4'], ['exec_f', '#8a62b8', '#d9b98a', '#a9804c'], ['guard_m', '#3f6fb5', '#cfd3da', '#9aa1ad']];

Object.assign(FX, { wind: () => tone(500, 0.4, 0.03, 'sawtooth', 180), off: (r) => tone([1175, 1047, 880, 784, 659, 523, 392, 294][r - 1], 0.14, 0.07, 'square', [1568, 1175, 880, 784, 587, 440, 294, 165][r - 1]), solo: () => [523, 784, 1047].forEach((f, i) => tone(f, 0.1, 0.06, 'square', f, i * 0.08)), plus: () => tone(1400, 0.06, 0.05, 'square', 1800), win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.16, 0.07, 'square', f, i * 0.12)) });
let mode = 'title', fl = 0, sim = null, plan, acc = 0, hold = false, down = null, fx = [], bits = [], shake = -9, now = 0, chalkT = 0, beatT = 0, seed = 0, total = {}, prev = {}, endT = 0, react = {}, flinch = -9, shown = false, final = null, log = [], rec = null, act1 = null, trk = null, lv = 1, big1 = null;
/** 위쪽 가운데에 크게 잠깐 보이는 말(얼굴을 가리지 않게) */
const shout = (s, c, d = 1.2) => { big1 = { s, c, d, t: now }; };
// 선생님 12명(얼굴은 몰래퇴근 그림 임시 사용): 교시별 [얼굴, 옷]
const FACE = [[['hr_f', '#4c8f7c'], ['senior_f', '#d9824a'], ['teamlead_m', '#7a6bb0']], [['senior_m', '#f3f6fb'], ['hr_m', '#6f7f8f']], [['teamlead_f', '#ffb84d'], ['snitch_f', '#5fa35a']], [['exec_f', '#8a62b8'], ['ceo_f', '#e08aa8']], [['guard_m', '#3f6fb5'], ['exec_m', '#d94f4f'], ['ceo_m', '#3f4a6b']]];
const SEATS = [[32, 95], [88, 95], [144, 95], [32, 138], [88, 138], [144, 138], [32, 181], null, [144, 181]], name = (i) => (i === S.ME ? '나' : KID[i][2]), IDX = Object.fromEntries(S.SEAT.map((q, i) => [q, i])), who = (i) => sim.k[IDX[i]];
const place = (i, t = total) => 1 + S.SEAT.filter((q) => (t[q] || 0) > (t[i] || 0)).length, leader = () => S.SEAT.reduce((a, b) => ((total[b] || 0) > (total[a] || 0) ? b : a));
function round(r) { fl = r; plan = S.plan(seed, r, lv); sim = S.create(plan); rec = S.recorder(); act1 = null; trk = null; big1 = null; acc = 0; fx = []; bits = []; react = {}; shake = flinch = -9; shown = false; mode = 'play'; prev = { ...total }; shout(plan.T.n, '#1f7ae0', 1.6); }
function match() { lv = (LS.get('games') || 0) + 1; seed = 500 + (LS.get('games') || 0) * 7 + Math.floor(Math.random() * 1e6); total = {}; log = []; LS.set('games', (LS.get('games') || 0) + 1); round(0); mode = 'ready'; }
const pop = (s, x, y, c, z = 13, d = 1) => fx.push({ s, x, y, c, z, d, t: now }), burst = (x, y, n) => { for (let i = 0; i < n; i++) bits.push({ x, y: y - i * 3, vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 60, t: now, c: i, r: Math.random() * 6 }); };
const PT = ['', '#d99a00', '#1f7ae0', '#1f7ae0', INK, INK, '#6b7390', '#6b7390', '#6b7390', '#e0243c'];
function tick() {
  const x = { hold }; if (act1) { x.act = act1; act1 = null; } rec.put(sim.n + 1, x); S.step(sim, x); for (const [e, a, b] of sim.ev) {
    if (e === 'tell') beatT = 0; if (e === 'look') { FX.look(); shake = now; buzz(30); }
    if (e === 'off') { react[a] = { r: b, t: now }; flinch = now; const [x, y] = SEATS[a]; FX.off(b); if (a === S.ME) { buzz(20); shout(`${b}등으로 뗐다!`, PT[b]); } }
    if (e === 'solo') { FX.solo(); shout(a === S.ME ? '나 혼자 남았다!' : `${name(a)} 혼자 버틴다!`, '#e0243c'); }
    if (e === 'plus' && who(S.ME).on) { FX.plus(); pop('+1', 116, 120, '#d99a00', 13, 0.5); }
    if (e === 'caught') { react[a] = { r: 9, t: now }; const [x, y] = SEATS[a]; burst(x + 23, y + 10, 8); FX.crash(); if (a === S.ME) { buzz([80, 40, 120]); shout('들켰다! 0점', '#e0243c', 1.6); } }
    if (e === 'cue' && who(S.ME).on) { trk = null; FX.cue(); }
    if (e === 'good') { const [x, y] = SEATS[a]; pop('+1', x + 23, y - 6, '#d99a00', a === S.ME ? 15 : 8, 0.7); q1[a] = now; if (a === S.ME) { FX.near(); buzz(15); burst(x + 23, y - 4, 5); } }
    if (e === 'miss' && a === S.ME) { FX.bad(); shout('앗, 놓쳤다!', '#6b7390', 0.9); }
    if (e === 'end') { mode = 'after'; endT = now; hold = false; log.push(rec.log); }
  }
}
/** 판이 끝나고 0.8초 뒤: 최종 등수로 다시 반응하고 점수를 더함 */
function settle() {
  shown = true; for (const q of sim.k) { total[q.seat] = (total[q.seat] || 0) + q.pt; const [x, y] = SEATS[q.seat]; if (!q.caught) { react[q.seat] = { r: q.rank, t: now, quiet: 1 }; } pop(q.pt ? '+' + q.pt : '0', x, y + 12, q.caught ? '#e0243c' : PT[q.rank], q.rank === 1 ? 15 : 11, 1.6); } const m = who(S.ME); FX[m.caught ? 'bad' : m.rank === 1 ? 'win' : 'good']();
}
function finish() {
  const L = S.SEAT.map((q) => ({ q, v: total[q] || 0 })).sort((a, b) => b.v - a.v || (b.q === S.ME) - (a.q === S.ME)); L.forEach((o) => { o.r = place(o.q); }); const i = L.findIndex((o) => o.q === S.ME), me = L[i], best = LS.get('best') || 0; if (me.r === 1) LS.set('wins', (LS.get('wins') || 0) + 1); if (me.v > best) LS.set('best', me.v);
  final = { L, me, up: i ? L[i - 1] : null, best: me.v > best && best > 0, same: S.SEAT.every((q) => log.reduce((a, o, r) => a + S.replay(S.plan(seed, r, lv), o).k[IDX[q]].pt, 0) === (total[q] || 0)) }; if (me.r > 1) LS.set('rival', final.up.q); mode = 'end'; endT = now; hold = false; me.r === 1 ? FX.win() : FX.bell();
}
// ── 입력: 화면 어디든 꾹
const at = (e) => [e.clientX / K - (W - 180) / 2, e.clientY / K - OY], btns = [], btn = (id, x, y, w, h) => btns.push({ id, x, y, w, h });
function press() { if (mode === 'ready') { mode = 'play'; hold = true; } else if (mode === 'after' && shown && now - endT > 1.5) { if (fl + 1 < S.ROUNDS) { round(fl + 1); hold = true; } else finish(); } }
cv.addEventListener('pointerdown', (e) => { e.preventDefault(); wake(); const [x, y] = at(e), b = btns.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h); if (b) { act(b.id); return; } if (down !== null) return; try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ } down = e.pointerId; if (mode === 'play') { if (who(S.ME).on) hold = true; const c = S.cue(sim); trk = c ? newTrk(c, x, y) : null; if (c && !who(S.ME).did) { if (c.g === 'tap' && taps.c === c) act1 = 'tap'; if (c.g === 'tap2' && taps.c === c && ++taps.n >= 2) act1 = 'tap2'; } return; } press(); });
// 손동작 읽기: 동작이 나온 순간부터만 봄
let taps = { c: null, n: 0 }; const newTrk = (c, x, y) => ({ c, x, y, px: x, py: y, dir: 0, flips: 0, ex: x, ang: null, sum: 0, len: 0 });
function move(x, y) {
  const c = S.cue(sim); if (!c || who(S.ME).did) return; if (!trk || trk.c !== c) { trk = newTrk(c, x, y); return; } const t = trk, dx = x - t.x, dy = y - t.y, g1 = c.g;
  if (g1 === 'L' || g1 === 'R' || g1 === 'U') { const m = g1 === 'U' ? -dy : g1 === 'L' ? -dx : dx, o = g1 === 'U' ? Math.abs(dx) : Math.abs(dy); if (m > 20 && m > o * 1.2) act1 = g1; else if (-m > 12) { t.x = x; t.y = y; } }
  if (g1 === 'rub') { const d = x - t.ex; if (!t.dir ? Math.abs(d) > 9 : d * t.dir < -9) { t.dir = Math.sign(d); t.flips++; t.ex = x; } else if (d * t.dir > 0) t.ex = x; if (t.flips >= 4) act1 = 'rub'; }
  if (g1 === 'spin') { const ax = x - t.px, ay = y - t.py, l = Math.hypot(ax, ay); if (l > 3.5) { const an = Math.atan2(ay, ax); if (t.ang !== null) { let q = an - t.ang; while (q > Math.PI) q -= Math.PI * 2; while (q < -Math.PI) q += Math.PI * 2; if (Math.abs(q) < 2.2) t.sum += q; } t.ang = an; t.px = x; t.py = y; t.len += l; } if (Math.abs(t.sum) > 5.2 && t.len > 45) act1 = 'spin'; }
}
cv.addEventListener('pointermove', (e) => { if (e.pointerId !== down || mode !== 'play') return; for (const q of e.getCoalescedEvents?.() || [e]) move(...at(q)); if (!e.getCoalescedEvents?.().length) move(...at(e)); });
const up = (e) => { if (e.pointerId === down) { down = null; hold = false; const c = mode === 'play' && S.cue(sim); if (c && taps.c !== c) taps = { c, n: 0 }; } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
addEventListener('blur', () => { down = null; hold = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { const c = mode === 'play' && S.cue(sim); if (c && e.code.startsWith('Arrow')) { act1 = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U' }[e.code] === c.g ? c.g : null; return; } if (e.code !== 'Space') return; e.preventDefault(); if (e.repeat) return; wake(); if (mode === 'title' || mode === 'end') act('go'); else if (mode === 'play') { if (who(S.ME).on) hold = true; if (c) act1 = c.g; } else press(); }); addEventListener('keyup', (e) => { if (e.code === 'Space') hold = false; });
function act(id) { if (id === 'mute') { mute = !mute; LS.set('mute', mute); } if (id === 'go' && (mode === 'title' || now - endT > 0.8)) match(); if (id === 'home') { mode = 'title'; sim = null; fl = 0; react = {}; } }
// ── 배경 5곳(교시마다 바뀜)
function room1() {
  R(0, 26, 180, 214, '#e9c994'); for (let y = 66; y < 240; y += 9) R(0, y, 180, 1, '#dfba82');
  R(0, 26, 180, 40, '#fbf3dc'); R(0, 58, 180, 8, '#8fc3a5'); R(0, 66, 180, 1, INK);
  for (let i = 0; i < 6; i++) { B(6 + i * 13, 34, 13, 29, ['#f6a76b', '#7cc1ea', '#8fd19e'][i % 3]); R(16 + i * 13, 49, 1, 1, INK); }
  B(94, 32, 49, 25, '#c98c4a'); ['#fff', '#ffe36e', '#ffc0d6', '#b9ecab'].forEach((c, i) => B(97 + i * 11, 35 + (i % 2) * 3, 9, 14, c));
  g.fillStyle = INK; g.beginPath(); g.arc(161, 43, 10.5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(161, 43, 9.5, 0, 7); g.fill();
  const a = sim ? Math.min(1, sim.t / 12) * Math.PI * 2 - Math.PI / 2 : 0; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(161, 43); g.lineTo(161 + Math.cos(a) * 7, 43 + Math.sin(a) * 7); g.stroke();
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
const IK = [['#fff', '#5aa9f0'], ['#dff6ff', '#7ce0a0'], ['#cfd6e4', '#eef2f9'], ['#fff', '#c9a6ee'], ['#d9a566', '#b98246']];
function brick(k, i, x, y, w, h) {
  const [a, b] = IK[k]; if (k === 2) w *= 1.15; if (h < 2.2) { R(x - w / 2, y - h, w, h, i % 2 ? a : b); return; } const X = x - w / 2, Y = y - h, F = (c, p = 0, q = 1, u = 0, v = 1) => R(X + 0.7 + (w - 1.4) * p, Y + 0.7 + (h - 0.8) * u, (w - 1.4) * (q - p), (h - 0.8) * (v - u), c); R(X, Y, w, h + 0.6, INK); F(a);
  if (k === 0) F(['#5aa9f0', '#f08aa8', '#6cc98a'][i % 3], 0.28, 0.72); else if (k === 1) F(['#ff7f9f', '#7ce0a0', '#7cc1ff', '#ffd95c'][i % 4], 0.08, 0.92, 0.35, 1); else if (k === 2) { F(b, 0.12, 0.88, 0.15, 0.7); F(['#e8a13c', '#e85a4a', '#7cc46a'][i % 3], 0.2, 0.45, 0.2, 0.6); } else if (k === 3) { F('#b7bdd0', 0.1, 0.9, 0.45, 0.6); F(INK, 0.2 + (i % 4) * 0.17, 0.32 + (i % 4) * 0.17, 0.2, 0.8); } else { F('#f3e2c0', 0.42, 0.58); F(b, 0, 1, 0.8, 1); }
}
function toyFace(x, y) { B(x - 9, y - 3, 19, 9, '#fff'); R(x, y - 3, 1, 9, INK); for (const a of [-6, 3]) { R(x + a, y, 4, 1, '#9fb0cc'); R(x + a, y + 2, 4, 1, '#9fb0cc'); } }
function tower(n, x, y, w, cap, k, wob) { const b = Math.min(w * 0.36, cap / Math.max(1, n)); for (let i = 0; i < n; i++) brick(k, i, x + Math.sin(now * 5 + i * 0.12) * wob * (i / Math.max(8, n)) ** 2 + (i % 2 ? 0.5 : -0.5), y - i * b, w, b); return y - n * b; }
const crown = (x, y) => { g.fillStyle = '#ffc83c'; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); [[-6, 4], [-7, -3], [-3, 0], [0, -5], [3, 0], [7, -3], [6, 4]].forEach(([p, q], i) => (i ? g.lineTo(x + p, y + q) : g.moveTo(x + p, y + q))); g.closePath(); g.fill(); g.stroke(); };
/** 등수별 반응. 1등~8등 + 들킴(9). a = 반응하고 지난 시간. 처음 1초는 크게, 그 뒤엔 작게 되풀이 */
const SAY = ['', '내가 1등!', '아깝다아!', '히히히', '이 정도면!', '휴우…', '흠…', '성급했나', '무서워!', '헉!'];
function pose(r, a, t) {
  const z = a < 1.2 ? 1 : 0.4, S1 = Math.sin, o = { mood: 'calm', dx: 0, dy: 0, rot: 0, sq: 1, arms: 0, ex: '' };
  if (r === 1) Object.assign(o, { mood: 'happy', dy: -Math.abs(S1(a * 8)) * 13 * z, arms: 1, ex: 'confetti' }); // 껑충 만세
  else if (r === 2) Object.assign(o, { mood: a < 1.2 ? 'found' : 'suspect', dy: Math.abs(S1(a * 13)) * 4 * z, dx: S1(a * 45) * 1.2 * z, arms: 2, ex: 'pound' }); // 책상 쾅쾅
  else if (r === 3) Object.assign(o, { mood: 'happy', rot: S1(a * 7) * 0.3 * z, dx: S1(a * 7) * 4 * z, ex: 'note' }); // 흔들흔들 춤
  else if (r === 4) Object.assign(o, { mood: 'yum', dy: -Math.abs(S1(a * 5)) * 3 * z, arms: 3 }); // 한 손 번쩍
  else if (r === 5) Object.assign(o, { mood: 'sleepy', sq: 1 + S1(Math.min(a, 1.2) * 5.2) * 0.13 * z, ex: 'puff' }); // 크게 한숨
  else if (r === 6) Object.assign(o, { mood: 'look', rot: Math.min(1, a * 4) * 0.28, ex: 'dots' }); // 고개 갸웃
  else if (r === 7) Object.assign(o, { mood: 'poker', sq: 1 - Math.min(1, a * 3) * 0.24, dy: Math.min(1, a * 3) * 4, ex: 'gloom' }); // 축 처짐
  else if (r === 8) Object.assign(o, { mood: 'panic', dy: Math.min(1, a * 6) * 12 - (a > 1 ? Math.max(0, S1(t * 2)) * 4 : 0), dx: S1(t * 60) * 0.9 }); // 책상 밑으로 숨기
  else Object.assign(o, { mood: a < 0.3 ? 'found' : 'panic', dx: S1(a * 70) * Math.max(0.3, 1.3 - a) * 2.5, dy: a < 0.3 ? -10 : 0, arms: 1, ex: 'bang' }); return o;
}
function kid(i) {
  const [x, y] = SEATS[i], [face, shirt] = KID[i], me = i === S.ME, t = now + i * 1.7, q = sim && mode !== 'title' ? who(i) : null, on = q && q.on && mode !== 'ready', re = react[i], d = danger(), [, , dk, dk2] = LOOK[fl]; let o = { mood: 'calm', dx: 0, dy: 0, rot: 0, sq: 1 + Math.sin(t * 2.2) * 0.012, arms: 0, ex: '' };
  if (re) o = pose(re.r, now - re.t, t);
  else if (on) { const n = S.left(sim), f = now - flinch; o.mood = d > 0.5 ? 'panic' : d > 0 || n <= 3 ? 'tense' : 'happy'; o.dy = -Math.abs(Math.sin(t * 8)) * 1.2; o.dx = d > 0 || n <= 3 ? Math.sin(t * 60) * (0.5 + d) : 0; if (f < 0.35) { o.dy -= Math.sin(f * 9) * 5; if (d < 0.5) o.mood = place(i) <= 3 ? 'yum' : 'look'; } if (d > 0) o.ex = 'sweat'; if (now - (q1[i] ?? -9) < 0.5) { o.arms = 3; o.mood = 'happy'; } }
  g.save(); g.translate(x + o.dx, y + o.dy + 2); g.rotate(o.rot); g.scale(2 - o.sq, o.sq); B(-10, -13, 20, 15, shirt); R(-3, -12, 6, 3, '#fff'); if (o.arms === 1 || o.arms === 3) { if (o.arms === 1) B(-17, -25, 5, 15, shirt); B(12, -27 + Math.sin(t * 14) * 2, 5, 17, shirt); } P(`head/${face}_front`, 0, 4); P(`mood/${o.mood}`, 0, 4); if (face.startsWith('snitch')) P('acc/glasses', 0, 4); g.restore();
  B(x - 17, y, 35, 13, dk); R(x - 16, y + 7, 33, 5, me ? '#ffc83c' : dk2); if (!q || mode === 'ready') toyFace(x, y); if (o.arms === 2) { const p = Math.abs(Math.sin((now - re.t) * 13)) * 6; B(x - 14, y - 2 - p, 7, 6, '#f6c79c'); B(x + 8, y - 2 - p, 7, 6, '#f6c79c'); }
  const a = re ? now - re.t : 0, v = total[i] || 0; T(sim && mode !== 'title' && (fl || shown) ? `${name(i)} ${v}` : name(i), x, y + 9.8, 5.6, me ? INK : '#fff'); if (q && mode !== 'ready' && !q.caught) tower(Math.floor(S.height(sim, q)), x + 23, y + 12, 9, 38, fl, on ? 1.5 + d * 2 : 0);
  if (o.ex === 'sweat') P(`emo/sweat_${Math.floor(t * 3) % 2}`, x + 14, y - 14); if (o.ex === 'note') for (const k of [0, 1]) { const p = (a * 1.1 + k * 0.5) % 1; T('♪', x - 14 + k * 28, y - 18 - p * 12, 8, '#1f7ae0', 'center', '#fff'); }
  if (o.ex === 'confetti' && a < 2.5) for (let k = 0; k < 10; k++) { const p = (a * 0.9 + k * 0.1) % 1; R(x - 20 + ((k * 13) % 40), y - 46 + p * 40, 2.4, 2.4, ALT[k % 4]); } if (o.ex === 'puff') { const p = (a * 0.8) % 1; g.globalAlpha = 1 - p; cloud(x + 14 + p * 10, y - 8, 0.35 + p * 0.25); g.globalAlpha = 1; } if (o.ex === 'dots') for (let k = 0; k < 3; k++) if (a * 3 % 4 > k) R(x + 12 + k * 4, y - 27, 2.4, 2.4, INK);
  if (o.ex === 'gloom') for (let k = 0; k < 4; k++) R(x - 9 + k * 6, y - 25 + (k % 2) * 2, 1.3, 8, '#5b6fb5'); if (o.ex === 'pound' && a < 1.2) for (const k of [-1, 1]) { R(x + k * 19 - 2, y - 5, 4, 1.4, '#e0243c'); R(x + k * 18, y - 9, 1.4, 4, '#e0243c'); } if (o.ex === 'bang' && a < 1.5) T('!!', x + 15, y - 24, 13, '#e0243c', 'center', '#fff');
  if (re && !re.quiet && a < 1.6) { g.font = '700 7px UI'; const s = (re.r === 9 ? '' : re.r + '등 ') + SAY[re.r], w = Math.max(35, g.measureText(s).width + 6), X = Math.max(1, Math.min(179 - w, x - w / 2)); B(X, y, w, 13, re.r === 1 ? '#ffe36e' : re.r === 9 ? '#ffc4cb' : '#fff'); T(s, X + w / 2, y + 7, 7, re.r === 9 ? '#e0243c' : PT[re.r] === '#d99a00' ? INK : PT[re.r]); }
  if (sim && mode !== 'title' && v && leader() === i) crown(x + o.dx, y - 25 + o.dy);
}
const ALT = ['#ff8fa8', '#ffe36e', '#8fd0ff', '#b9ecab'], danger = () => (mode === 'play' ? S.turn(sim) : 0);
function teacher(k, d) {
  const back = k === 'look', side = k === 'tell' && d >= S.RED, z = 1.4 + (k === 'tell' ? d * 0.1 : 0), [who, col] = FACE[fl][plan ? plan.tc : 0]; g.save(); g.translate(92 + (d > 0.8 ? Math.sin(now * 70) * 0.8 : 0), 246); g.scale(z, z); g.translate(0, k === 'write' ? Math.sin(now * 9) * 0.6 : 0); B(-12, -18, 25, 22, col); if (!back) R(-3, -17, 7, 9, fl === 1 ? '#7cc1ea' : '#fff');
  if (k === 'write') { const a = Math.sin(now * (fl === 3 ? 16 : 11)) * 3; B(12, -23 + a, 16, 6, col); B(26, -25 + a, 6, 7, '#f6c79c'); if (fl === 0) B(31, -25 + a, 6, 3, '#fff'); if (fl === 1) { B(31, -30 + a, 7, 11, '#eaf8ff'); R(32, -25 + a, 5, 5, '#7ce0a0'); } if (fl === 2) { B(31, -24 + a, 10, 3, '#cfd6e0'); B(39, -25 + a, 7, 6, '#cfd6e0'); } if (fl === 3) B(31, -28 + a, 2.5, 12, '#7a4a2a'); if (fl === 4) for (let i = 0; i < 3; i++) R(34 + i * 4, -18 + ((now * 30 + i * 7) % 16), 1.6, 1.6, '#e8b04a'); } if (k === 'tell') B(12, -14 + d * 4, 14 - d * 6, 6, col);
  P(back ? `head/${who}_back` : side ? `head/${who}_side` : `head/${who}_front`, 0, -2, side); if (!back) P('mood/' + (k === 'tell' ? (d > 0.2 ? 'suspect' : 'look') : 'calm'), side ? -3 : 0, -2, side); g.restore();
}
function strip(k) {
  R(0, 240, 180, 17, ['#2f6b52', '#46606b', '#a8693f', '#4a3a66', '#6b7482'][fl]); R(0, 240, 180, 1, INK); R(0, 256, 180, 3, '#4a4458'); if (!sim || mode !== 'play' || k === 'look') return; const c = S.cur(sim), p = c.k === 'write' && !c.more ? (sim.t - c.a) / (c.b - c.a) : 1;
  if (fl === 0) { const s = S.LINES[plan.li]; g.font = '700 9.5px UI'; const w = g.measureText(s).width, x = 90 - w / 2; T(s, x, 249.5, 9.5, 'rgba(255,255,255,.32)', 'left'); g.save(); g.beginPath(); g.rect(x - 1, 240, w * p + 1, 17); g.clip(); T(s, x, 249.5, 9.5, '#fff', 'left'); g.restore(); if (c.k === 'write') R(x + w * p, 244, 2, 9, '#ffe36e'); }
  else if (fl === 1) { B(40, 243, 100, 11, '#eaf8ff'); R(41, 244, 98 * p, 9, p > 0.8 ? '#ff7f7f' : '#7ce0a0'); for (let i = 0; i < 6; i++) { const q = (now * 1.4 + i * 0.17) % 1; if (i / 6 < p) R(46 + i * 16, 252 - q * 7, 2, 2, '#fff'); } }
  else if (fl === 2) for (let i = 0; i < 7; i++) { const x = 33 + i * 17; B(x, 244, 14, 9, '#f3f6fa'); const q = Math.max(0, Math.min(1, p * 7 - i)); if (q) R(x + 2, 246, 10 * q, 5, '#e8a13c'); }
  else if (fl === 3) { for (let i = 0; i < 4; i++) R(26, 244 + i * 3.4, 128, 0.7, '#a793c9'); for (let i = 0; i < 9; i++) { const x = 32 + i * 14, y = 252 - (i * 5 % 4) * 2.6, on = p * 9 > i; g.fillStyle = on ? '#ffe36e' : '#8d7bb0'; g.beginPath(); g.arc(x, y, 2.3, 0, 7); g.fill(); R(x + 1.6, y - 7, 0.9, 7, on ? '#ffe36e' : '#8d7bb0'); } }
  else for (let i = 0; i < 12; i++) if (i / 12 >= p - 0.001) R(38 + i * 9, 249 + (i % 3), 2.6, 2, '#ffd978'); else if (i === Math.floor(p * 12 - 0.001)) { const b = Math.abs(Math.sin(now * 14)) * 2; B(32 + i * 9, 244 + b, 8, 6, '#aab4c8'); R(38 + i * 9, 246 + b, 2, 1.5, '#ff9a3c'); }
  if (c.more) T('더!', 163, 249, 9, '#ffe36e');
}
function hud() {
  R(-60, -40, 300, 65, '#fff'); for (let i = 0; i < S.ROUNDS; i++) B(6 + i * 8, 9, 6, 7, i < fl ? '#c3c9d8' : i === fl ? '#ffc83c' : '#fff'); const n = S.left(sim), bg = big1 && now - big1.t < big1.d ? big1 : null; if (bg) { const a = now - bg.t; g.font = '700 12px UI'; T(bg.s, 98, 13, 11 * Math.min(1, 84 / g.measureText(bg.s).width) * (a < 0.12 ? 0.6 + a * 5 : 1.2 - Math.min(0.2, (a - 0.12) * 1.6)), bg.c); } else T(mode === 'play' ? (n ? `${n}명 남음` : '모두 뗐다') : `${fl + 1}교시 ${ROOM[fl]}`, 92, 12.5, mode === 'play' ? 13 : 10.5, mode === 'play' && n <= 3 ? '#e0243c' : INK); T(`${total[S.ME] || 0}점`, 174, 9, 9, INK, 'right'); if (total[S.ME] !== undefined) T(`${place(S.ME)}등`, 174, 18.5, 7, '#1f7ae0', 'right');
}
const ROOM = ['교실', '과학실', '급식실', '음악실', '옥상'];
function deck(d) {
  const y = 265, h = Math.min(H - OY, 330) - y - 8, m = who(S.ME), n = S.left(sim); R(-60, 259, 300, 400, '#e3e9f5'); let s, s2 = '', f = '#ffe36e', c = INK, z = 16;
  if (mode === 'ready') { s = '꾹 누르면 시작'; } else if (mode === 'after') { if (!shown || now - endT < 1.5) { s = m.caught ? '0점…' : `${m.rank}등!  +${m.pt}점`; f = '#fff'; } else if (fl + 1 < S.ROUNDS) { s = `꾹 누르면 ${fl + 2}교시`; const u = above(); s2 = u ? `${name(u)}까지 ${total[u] - total[S.ME]}점${fl + 2 === S.ROUNDS ? '  마지막은 점수 2배!' : ''}` : `지금 1등!${fl + 2 === S.ROUNDS ? '  마지막은 점수 2배!' : ''}`; } else s = '결과 보기'; }
  else if (m.on && S.cue(sim)) return cueDeck(S.cue(sim), m, y, h); else if (m.on && !hold && S.safe(sim)) { s = '다시 꾹!'; f = '#bfe3ff'; z = 20; }
  else if (m.on) { const v = (9 - n + m.bon + (n === 1 ? S.bonus(sim) : 0)) * plan.mul; s = `떼면 +${v}점`; s2 = n === 1 ? '버틸수록 +1점!' : ''; z = 17; if (d >= S.RED) { f = '#ff4d5e'; c = '#fff'; } else if (d > 0) f = '#ffb45c'; } else { s = `${m.at}등으로 뗐어요`; s2 = '누가 들키면 등수가 올라가요'; f = '#fff'; z = 13; }
  if (h < 44) z = Math.min(z, 14); const dn = hold ? 1.5 : 0, pu = mode === 'ready' ? Math.sin(now * 6) * 1.5 : 0; R(8 - pu, y + 2 - pu, 164 + pu * 2, h + pu * 2, INK); B(8 - pu, y + dn - pu, 164 + pu * 2, h + pu * 2, f); T(s, 90, y + dn + h / 2 - (s2 ? 6 : 0), z, c); if (s2) T(s2, 90, y + dn + h / 2 + 10, 8.5, c === '#fff' ? c : '#1f4fa0');
}
/** 동작 안내: 글자보다 움직이는 손가락이 먼저 보이게 */
function cueDeck(c, m, y, h) {
  const p = (sim.t - c.a) / (c.b - c.a), cx = 46, cy = y + h / 2, t = (now * 1.5) % 1, ok = m.did; R(8, y + 2, 164, h, INK); B(8, y, 164, h, ok ? '#b9ecab' : '#8fd0ff'); R(9, y + h - 5, 162 * (1 - p), 4, ok ? '#4caf6a' : p > 0.65 ? '#e0243c' : '#1f7ae0'); if (ok) { T(hold ? '좋아! +1' : '좋아! 다시 꾹', 90, cy, 17); return; }
  T(S.MOVES[c.g].n, 121, cy, S.MOVES[c.g].n.length > 7 ? 11.5 : 14); let x = cx, Y = cy, press1 = 1; g.strokeStyle = INK; g.lineWidth = 2.4; g.lineCap = 'round'; const line = (a, b, d, e) => { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); }, head = (a, b, an) => { for (const q of [2.5, -2.5]) line(a, b, a + Math.cos(an + q) * 6, b + Math.sin(an + q) * 6); };
  if (c.g === 'L') { line(cx + 20, cy, cx - 20, cy); head(cx - 20, cy, Math.PI); x = cx + 18 - 36 * t; } else if (c.g === 'R') { line(cx - 20, cy, cx + 20, cy); head(cx + 20, cy, 0); x = cx - 18 + 36 * t; } else if (c.g === 'U') { line(cx, cy + 15, cx, cy - 15); head(cx, cy - 15, -Math.PI / 2); Y = cy + 13 - 26 * t; }
  else if (c.g === 'rub') { for (let i = 0; i < 3; i++) line(cx - 18 + (i % 2) * 36, cy - 9 + i * 7, cx + 18 - (i % 2) * 36, cy - 2 + i * 7); x = cx + Math.sin(now * 14) * 17; } else if (c.g === 'spin') { g.beginPath(); g.arc(cx, cy, 14, 0.4, 5.6); g.stroke(); head(cx + Math.cos(5.6) * 14, cy + Math.sin(5.6) * 14, 5.6 + Math.PI / 2 + 0.2); x = cx + Math.cos(now * 8) * 14; Y = cy + Math.sin(now * 8) * 14; }
  else { const b = c.g === 'tap2' ? (now * 3) % 2 : (now * 1.8) % 1; press1 = c.g === 'tap2' ? (b < 0.35 || (b > 0.7 && b < 1.05) ? 1 : 0) : b < 0.45 ? 1 : 0; if (press1) { g.beginPath(); g.arc(cx, cy + 3, 13, 0, 7); g.stroke(); } Y = cy + (press1 ? 3 : -6); }
  g.fillStyle = '#f6c79c'; g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.arc(x, Y, 6, 0, 7); g.fill(); g.stroke();
}
const above = () => { const v = total[S.ME] || 0, L = S.SEAT.filter((q) => (total[q] || 0) > v).sort((a, b) => total[a] - total[b]); return L.length ? L[0] : null; };
function draw() {
  btns.length = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#e3e9f5'; g.fillRect(0, 0, cv.width, cv.height); const z = K * DPR; g.setTransform(z, 0, 0, z, ((W - 180) / 2) * z, OY * z); g.imageSmoothingEnabled = false; g.save(); g.beginPath(); g.rect(0, -40, 180, 900); g.clip();
  if (mode === 'end') end(); else world(); if (mode === 'title' || mode === 'end') { B(163, 5, 13, 13, '#fff'); T(mute ? '×' : '♪', 169.5, 12, 8); btn('mute', 156, 0, 24, 24); } g.restore();
}
function world() {
  const play = mode === 'play', k = play ? S.cur(sim).k : mode === 'after' && sim.k.some((q) => q.caught) ? 'look' : 'write', d = danger(), sh = now - shake < 0.4 ? Math.sin(now * 90) * 2.5 : 0; if (mode === 'title') S.SEAT.forEach((q, i) => { const r = 1 + ((i + Math.floor(now / 2.2)) % 9); if (!react[q] || react[q].r !== r) react[q] = { r, t: now }; });
  g.save(); g.beginPath(); g.rect(0, 25, 180, 235); g.clip(); g.translate(sh, 0); if (d > 0) { const q = 1 + d * d * 0.05; g.translate(90, 160); g.scale(q, q); g.translate(-90, -160); } room(fl);
  if (k === 'look') { g.fillStyle = 'rgba(255,60,80,.24)'; g.beginPath(); g.moveTo(90, 196); g.lineTo(-20, 70); g.lineTo(200, 70); g.closePath(); g.fill(); } for (const i of S.SEAT) kid(i); g.save(); g.translate(-2, 0); teacher(k, d); g.restore();
  bits = bits.filter((b) => now - b.t < 1.1); for (const b of bits) { const a = now - b.t; g.save(); g.translate(b.x + b.vx * a, Math.min(236, b.y + b.vy * a + 260 * a * a)); g.rotate(b.r * a * 2); brick(fl, b.c, 0, 0, 10, 4); g.restore(); } strip(k); g.restore();
  if (d > 0) { g.strokeStyle = `rgba(224,36,60,${d * 0.85})`; const w = 1 + d * 7; g.lineWidth = w; g.strokeRect(w / 2, 26 + w / 2, 180 - w, 214 - w); }
  fx = fx.filter((f) => now - f.t < f.d); for (const f of fx) { const a = now - f.t; T(f.s, f.x, f.y - 6 * Math.min(1, a * 5), f.z * (a < 0.12 ? 0.6 + a * 5 : 1.2 - Math.min(0.2, (a - 0.12) * 1.6)), f.c, 'center', '#fff'); }
  if (mode === 'title') { R(-60, -40, 300, 65, '#fff'); R(-60, 259, 300, 400, '#e3e9f5'); T('몰래딴짓', 90, 13, 16); B(28, 196, 124, 40, '#fff'); T('끝까지 버티면 1등', 90, 208, 11); T('들키면 0점!', 90, 224, 11, '#e0243c'); big('go', '8명 대결 시작', 8, 164, 270, '#ffe36e'); return; }
  hud(); deck(d); if (mode === 'after' && shown && now - endT > 1.5 && fl + 1 < S.ROUNDS) { const N2 = S.TEACH[fl + 1][(lv - 1) % S.TEACH[fl + 1].length]; tip(`다음은 ${N2.n}`, 41); tip(N2.say, 60); } const n = LS.get('games') || 0; if (n <= 1) { if (mode === 'ready') tip('늦게 뗄수록 점수가 커요', 44); else if (play && fl === 0 && who(S.ME).on && !S.cue(sim)) tip(k === 'write' ? '글씨를 다 쓰면 돌아봐요' : '들키기 전에 손을 떼요!', 44); } else if (mode === 'ready') { const r = LS.get('rival'), f = Object.values(S.MOVES).find((q) => q.from === lv); tip(f ? `새 동작: ${f.n}` : r !== null && r !== undefined ? `${name(r)}에게 갚아 줄 차례!` : '오늘도 1등!', 41); tip(`${plan.T.n}: ${plan.T.say}`, 60); }
}
const tip = (s, y) => { g.font = '700 10.5px UI'; const w = g.measureText(s).width + 16; B(90 - w / 2, y - 9, w, 18, '#fff'); T(s, 90, y + 0.5, 10.5); };
function big(id, s, x, w, y, c) { R(x, y + 2, w, 34, INK); B(x, y, w, 34, c); T(s, x + w / 2, y + 17, 12); btn(id, x, y, w, 36); }


/** 결과: 시상대에 1~3등, 아래 줄에 4~8등. 모두 등수대로 반응 */
function end() {
  const a = now - endT, F = final, mini = (q, r, x, y, z) => { const o = pose(r, a % 3, now + q), [f, c] = KID[q]; g.save(); g.translate(x + o.dx * z, y + o.dy * z * 0.7); g.rotate(o.rot); g.scale(z * (2 - o.sq), z * o.sq); B(-10, -13, 20, 17, c); if (o.arms === 1 || o.arms === 3) { if (o.arms === 1) B(-17, -25, 5, 15, c); B(12, -27, 5, 17, c); } P(`head/${f}_front`, 0, 4); P('mood/' + o.mood, 0, 4); if (f.startsWith('snitch')) P('acc/glasses', 0, 4); g.restore(); };
  R(-60, -40, 300, 400, '#e3e9f5'); R(0, 25, 180, 125, '#ffe9b8'); for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(90, 100); g.arc(90, 100, 160, now * 0.2 + i * 0.5236, now * 0.2 + i * 0.5236 + 0.26); g.fill(); } R(0, 150, 180, 1, INK); T(F.me.r === 1 ? '내가 1등!' : `${F.me.r}등`, 90, 13, 16, F.me.r === 1 ? '#d99a00' : INK);
  [[1, 34, 38], [0, 90, 52], [2, 146, 33]].forEach(([i, x, h], k) => { const o = F.L[i], u = Math.min(1, Math.max(0, a * 2.5 - k * 0.3)), y = 150 - h * u; mini(o.q, o.r, x, y - 1, 1.25); B(x - 25, y, 50, h * u + 1, o.q === S.ME ? '#ffc83c' : '#fff'); if (u === 1) { T(`${o.r}등`, x, y + 8, 9); T(name(o.q), x, y + 18, 8, o.q === S.ME ? INK : '#1f7ae0'); T(`${o.v}점`, x, y + 27, 7, '#6b7390'); } if (i === 0) crown(x, y - 38); });
  F.L.forEach((o, i) => { const me = o.q === S.ME; if (i < 3) return; const x = 20 + (i - 3) * 35; B(x - 17, 156, 34, 52, me ? '#fff3bf' : '#fff'); g.save(); g.beginPath(); g.rect(x - 16, 157, 32, 34); g.clip(); mini(o.q, Math.max(4, o.r), x, 190, 0.8); g.restore(); T(`${o.r}등 ${name(o.q)}`, x, 196, 6.5); T(`${o.v}점`, x, 203.5, 6, '#6b7390'); });
  const u = F.up; T(F.me.r === 1 ? `${F.L[1].v === F.me.v ? '공동 1등! ' : ''}지금까지 ${LS.get('wins')}번 1등` : `${name(u.q)}(${S.STYLE[u.q]})에게 ${u.v - F.me.v}점 차로 졌어요`, 90, 218, 10); T(F.best ? `내 최고 기록 ${F.me.v}점!` : `내 최고 기록 ${LS.get('best') || F.me.v}점`, 90, 230.5, 8.5, F.best ? '#e0243c' : '#6b7390'); { const f = Object.values(S.MOVES).find((q) => q.from === lv + 1), N3 = S.TEACH[1][lv % S.TEACH[1].length]; T(f ? `다음 대결에 새 동작이 나와요: ${f.n}` : `다음 대결은 선생님이 바뀌어요: ${N3.n}`, 90, 242, 7.5, '#1f7ae0'); }
  if (a > 0.8) { big('home', '처음', 8, 40, 262, '#fff'); big('go', F.me.r === 1 ? '한 판 더' : `${name(u.q)}에게 갚아 주기`, 54, 118, 262, '#ffe36e'); T('친구들은 연습용 컴퓨터예요', 90, 253, 6.5, '#6b7390'); }
}
let last = 0;
function loop(ms) {
  const d = Math.min(0.1, (ms - last) / 1000); last = ms; now += d;
  if (mode === 'play') { acc += d; while (acc >= 1 / S.HZ && mode === 'play') { acc -= 1 / S.HZ; tick(); } if (mode === 'play') { const k = S.cur(sim).k; if (k === 'write' && (chalkT += d) > [0.13, 0.22, 0.3, 0.18, 0.26][fl]) { chalkT = 0; if (fl === 0) FX.chalk(); else if (fl === 3) tone([523, 587, 659, 784, 880][Math.floor(Math.random() * 5)], 0.17, 0.035, 'triangle'); else tone([0, 400, 900, 0, 420][fl], 0.06, 0.025, 'sine', 600); } if (k === 'tell' && (beatT -= d) <= 0) { beatT = 0.4 - 0.22 * danger(); FX.beat(); } } }
  if (mode === 'after' && !shown && now - endT > 0.8) settle(); draw(); requestAnimationFrame(loop);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); down = null; hold = false; });
window.__tj = () => ({ mode, sim, fl, d: danger(), plan, hold, cue: sim && mode === 'play' && S.cue(sim), k: sim && S.cur(sim).k, me: sim && who(S.ME), left: sim && S.left(sim), total, final, react });
Promise.all([img.decode().catch(() => 0), document.fonts.load('700 12px UI', '몰래딴짓')]).then(() => requestAnimationFrame(loop));
