import * as S from './sim.js';
const INK = '#1f2340', cv = document.getElementById('c'), g = cv.getContext('2d'), A = window.ATLAS, img = new Image(); img.src = A.src;
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('ttanjit.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('ttanjit.' + k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } } };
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
// ── 쌓는 물건: 지금까지 쌓은 층으로 하나씩 열림(모양만 다름)
const TOYS = [[0, '지우개'], [150, '초코과자'], [400, '만화책'], [800, '실내화'], [1400, '급식판'], [2200, '고양이 인형']];
const toyOf = (n) => TOYS.reduce((a, q, i) => (n >= q[0] ? i : a), 0);
const NEWS = { 2: ['친구들도 탑을 쌓아요', '누가 더 많이 숨길까요?'], 3: ['이제 버튼이 안 알려 줘요', '선생님 고개를 잘 보세요'], 4: ['선생님이 속이기도 해요', '멈췄다가 다시 써요'], 5: ['분필이 부러지면', '바로 돌아봐요. 조심!'], 6: ['친구가 손을 들면', '손을 떼고 그쪽으로 밀어요'], 7: ['돌아선 선생님이', '한 번 더 돌아볼 수 있어요'] };
let mode = 'title', lesson = LS.get('l2') || 1, total = LS.get('total') || 0, sim = null, plan, rec, foes = [], acc = 0, inp = {}, down = null, fx = [], bits = [], shake = -9, crash = -9, laugh = -9, freeze = 0, now = 0, board = null, chalkT = 0, beatT = 0, waiting = false, bankShow = 0, bankT = -9;
const seedOf = (n) => 9000 + n * 17;
function start(n) {
  hud.n = 0;
  lesson = n; LS.set('l2', n); plan = S.plan(seedOf(n), n); sim = S.create(plan); rec = S.recorder(); acc = 0; inp = {}; down = null; fx = []; bits = []; bankShow = 0; waiting = n === 1; crash = laugh = shake = -9;
  const mine = LS.get('b2.' + n), sk = [0.05, 0.3, 0.55, 0.8, 0.42, 0.18, 0.68].map((v) => Math.min(0.97, v + (n - 1) * 0.02)); let i = 0;
  foes = n < 2 ? [] : KID.map((k, s) => { if (!k || s === S.ME) return null; const me = s === 3 && mine; return { seat: s, name: me ? '지난 나' : k[2], me: !!me, s: S.create(plan), f: S.player(me ? mine.log : S.bot(plan, n * 100 + s, sk[i++]).log), jump: -9, crash: -9 }; });
  mode = NEWS[n] && !LS.get('n.' + n) ? 'news' : 'play';
}
const live = () => foes.filter(Boolean);
const pop = (s, x, y, c, z = 13, d = 1) => fx.push({ s, x, y, c, z, d, t: now });
const TX = 119, TY = 150, bh = (h) => Math.min(5, 104 / Math.max(1, h));
function tick() {
  const h0 = sim.h, x = { hold: inp.hold && !(down && down.swipe), to: inp.to }; inp.to = undefined; rec.put(sim.n + 1, x); S.step(sim, x); events(h0);
  for (const f of live()) if (!f.s.over) { S.step(f.s, f.f(f.s.n + 1)); if (f.s.ev.includes('near')) f.jump = now; if (f.s.ev.includes('crash')) f.crash = now; }
  if (sim.over) finish();
}
function events(h0) {
  const c = S.cur(sim);
  for (const e of sim.ev) {
    if (e === 'floor') FX.floor(sim.h);
    if (e === 'tell') { beatT = 0; if (c.snap) { FX.snap(); pop('뚝!', 128, 222, '#e0243c', 15, 0.6); } }
    if (e === 'look') FX.look();
    if (e === 'hide' || e === 'near') { const n = e === 'near'; bankT = now; for (let i = 0; i < Math.min(16, h0); i++) bits.push({ x: TX, y: TY - i * bh(h0), tx: 90, ty: 14, t: now + i * 0.012, fly: 1, c: i }); if (n) { FX.near(); freeze = 0.13; buzz(20); pop(sim.max ? '심장 철렁! 2배' : sim.streak > 1 ? `간발의 차 ×${sim.streak}!` : '간발의 차!', 90, 84, '#1f7ae0', 16, 1.1); } else FX.hide(); pop('+' + sim.last, 90, 104, n ? '#1f7ae0' : INK, n ? 22 : 16, 1.1); }
    if (e === 'crash') { FX.crash(); buzz([60, 40, 90]); shake = crash = laugh = now; const n = Math.max(3, Math.min(26, sim.last)); for (let i = 0; i < n; i++) bits.push({ x: TX, y: TY - i * bh(sim.last), vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 60, t: now, c: i, r: Math.random() * 6 }); pop(sim.last ? `와르르 -${sim.last}` : '들켰다!', 90, 90, '#e0243c', 19, 1.2); }
    if (e === 'note') FX.note(); if (e === 'gift') { FX.good(); pop('고마워! +8', 90, 104, '#1f7ae0', 15); } if (e === 'heart') { FX.good(); pop('하트 +1', 90, 104, '#e0243c', 15); } if (e === 'wrong') { FX.bad(); pop('저쪽 친구!', 90, 104, '#e0243c'); }
    if ((e === 'gift' || e === 'heart')) { const f = foes[plan.notes[sim.ni - 1].to]; if (f) f.jump = now; }
    if (e === 'bell' || e === 'out') FX.bell();
  }
}
function finish() {
  for (const f of live()) while (!f.s.over) S.step(f.s, f.f(f.s.n + 1));
  const v = sim.bank, b = LS.get('b2.' + lesson), up = v > (b ? b.v : 0), t0 = total; if (up) LS.set('b2.' + lesson, { v, log: rec.log }); total += v; LS.set('total', total);
  const rows = [...live().map((f) => ({ n: f.name, v: f.s.bank, me: f.me ? 2 : 0 })), { n: '나', v, me: 1 }].sort((a, c) => c.v - a.v || c.me - a.me), r = rows.findIndex((q) => q.me === 1);
  board = { v, best: up && b ? v : 0, prev: b ? b.v : 0, out: sim.out, won: S.won(sim), t: now, rank: r + 1, rows, same: S.replay(S.plan(plan.seed, plan.l), rec.log).bank === v, t0, open: toyOf(total) > toyOf(t0) ? toyOf(total) : 0, near: sim.near }; mode = 'end'; down = null; inp = {};
}
// ── 입력: 화면 어디든 꾹
const at = (e) => [e.clientX / K - (W - 180) / 2, e.clientY / K - OY];
const btns = []; const btn = (id, x, y, w, h) => btns.push({ id, x, y, w, h });
cv.addEventListener('pointerdown', (e) => {
  e.preventDefault(); wake(); const [x, y] = at(e), b = btns.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h); if (b) { act(b.id); return; } if (mode !== 'play' || down) return;
  try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ } down = { id: e.pointerId, x, y, swipe: false }; inp.hold = true; waiting = false;
});
cv.addEventListener('pointermove', (e) => {
  if (!down || e.pointerId !== down.id || down.sent || !sim || !sim.note) return; const [x, y] = at(e), dx = x - down.x, dy = y - down.y, d = Math.hypot(dx, dy); if (d > 9) down.swipe = true;
  if (d > 24) { down.sent = true; inp.hold = false; let best = null; S.SEATS.forEach((s, i) => { if (!s || i === S.ME) return; const c = Math.cos(Math.atan2(s[1] - 138, s[0] - 90) - Math.atan2(dy, dx)); if (!best || c > best[0]) best = [c, i]; }); inp.to = best[1]; const t = S.SEATS[best[1]]; fx.push({ fly: 1, x: 90, y: 133, tx: t[0], ty: t[1], t: now, d: 0.3 }); }
});
const up = (e) => { if (down && e.pointerId === down.id) { down = null; inp.hold = false; } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
addEventListener('blur', () => { down = null; inp.hold = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); wake(); if (mode === 'play') { inp.hold = true; waiting = false; } else if (!e.repeat) act(mode === 'end' ? (board.won ? 'next' : 'again') : 'go'); } }); addEventListener('keyup', (e) => { if (e.code === 'Space') inp.hold = false; });
function act(id) { if (id === 'mute') { mute = !mute; LS.set('mute', mute); } if (id === 'go') { if (mode === 'news') { LS.set('n.' + lesson, 1); mode = 'play'; } else start(lesson); } if (id === 'again') start(lesson); if (id === 'next') start(lesson + 1); }
// ── 그림
function room() {
  R(0, 26, 180, 214, '#e9c994'); for (let y = 66; y < 240; y += 9) R(0, y, 180, 1, '#dfba82');
  R(0, 26, 180, 40, '#fbf3dc'); R(0, 58, 180, 8, '#8fc3a5'); R(0, 66, 180, 1, INK);
  for (let i = 0; i < 6; i++) { B(6 + i * 13, 34, 13, 29, ['#f6a76b', '#7cc1ea', '#8fd19e'][i % 3]); R(16 + i * 13, 49, 1, 1, INK); }
  B(94, 32, 49, 25, '#c98c4a'); ['#fff', '#ffe36e', '#ffc0d6', '#b9ecab'].forEach((c, i) => B(97 + i * 11, 35 + (i % 2) * 3, 9, 14, c));
  g.fillStyle = INK; g.beginPath(); g.arc(161, 43, 10.5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(161, 43, 9.5, 0, 7); g.fill();
  const a = sim ? (sim.t / sim.p.end) * Math.PI * 2 - Math.PI / 2 : 0; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(161, 43); g.lineTo(161 + Math.cos(a) * 7, 43 + Math.sin(a) * 7); g.stroke();
}

function brick(k, i, x, y, w, h) {
  if (h < 2.2) { R(x - w / 2, y - h, w, h, ['#8fd0ff', '#ffc0d6', '#ffe36e', '#b9ecab'][i % 4]); return; } const X = x - w / 2, Y = y - h; R(X, Y, w, h + 0.6, INK); const f = (c, a = 0, b = 1) => R(X + 0.7 + (w - 1.4) * a, Y + 0.7, (w - 1.4) * (b - a), h - 0.8, c);
  if (k === 0) { f('#fff'); f(['#5aa9f0', '#f08aa8', '#6cc98a'][i % 3], 0.25, 0.75); } else if (k === 1) { f('#7a4a2a'); f('#fff1d0', 0, 1); R(X + 0.7, Y + 0.7, w - 1.4, (h - 0.8) * 0.45, '#7a4a2a'); } else if (k === 2) { f(['#ff8fa8', '#ffe36e', '#8fd0ff', '#b9ecab'][i % 4]); f('#fff', 0.86, 1); } else if (k === 3) { f('#fff'); f(['#e85a5a', '#4a86e0'][i % 2], 0, 0.35); } else if (k === 4) { f('#cfd6e4'); f('#eef2f9', 0.15, 0.85); } else { f(['#f3a65a', '#e8e2d6', '#8a8fa8'][i % 3]); R(X + 1, Y - 1, 2, 1.4, INK); R(X + w - 3, Y - 1, 2, 1.4, INK); R(x - 2.4, Y + h * 0.4, 1, 1, INK); R(x + 1.4, Y + h * 0.4, 1, 1, INK); }
}
function tower(h, x, y, w, cap, k, wob) { const n = Math.floor(h); if (!n) return y; const b = Math.min(w * 0.36, cap / Math.max(1, h)); for (let i = 0; i < n; i++) { const q = i / Math.max(8, n); brick(k, i, x + Math.sin(now * 5 + i * 0.12) * wob * q * q + (i % 2 ? 0.5 : -0.5), y - i * b, w, b); } return y - n * b; }
function toyFace(x, y) { B(x - 9, y - 3, 19, 9, '#fff'); R(x, y - 3, 1, 9, INK); for (const a of [-6, 3]) { R(x + a, y, 4, 1, '#9fb0cc'); R(x + a, y + 2, 4, 1, '#9fb0cc'); } }
function kid(i, s, o) {
  const [x, y] = S.SEATS[i], [who, shirt] = KID[i], t = now + i * 1.7, busy = s.h > 0, c = now - o.crash, j = now - o.jump, w = o.watched; let mood = 'calm', dy = 0, dx = 0, rot = 0, sq = 1 + Math.sin(t * 2.2) * 0.012, emo = null, arms = false;
  if (busy) { mood = s.h > 11 || o.tell ? 'tense' : 'happy'; if (o.tell) { emo = 'sweat'; dx = Math.sin(t * 60) * 0.7; } dy = -Math.abs(Math.sin(t * 8)) * 1.2; } else if (w) mood = 'poker';
  if (now - laugh < 1.3 && i !== S.ME && !(c < 1.3)) { mood = 'happy'; dy = -Math.abs(Math.sin(t * 12)) * 2.5; }
  if (c < 1.3) { mood = c < 0.35 ? 'found' : 'panic'; emo = 'sweat'; dx = Math.sin(t * 70) * (1.3 - c) * 2; } if (j < 0.7) { dy = -Math.abs(Math.sin(j * 9)) * 8; mood = 'happy'; emo = 'note'; arms = true; }
  if (s.out) mood = 'sleepy';
  g.save(); g.translate(x + dx, y + dy + 2); g.rotate(rot); g.scale(2 - sq, sq); B(-10, -13, 20, 13, shirt); R(-3, -12, 6, 3, '#fff'); if (arms) { B(-17, -24, 5, 14, shirt); B(12, -24, 5, 14, shirt); }
  P(`head/${who}_front`, 0, 4); P(`mood/${mood}`, 0, 4); if (who.startsWith('snitch')) P('acc/glasses', 0, 4); g.restore(); if (emo) P(`emo/${emo}_${Math.floor(t * 3) % 2}`, x + 14, y - 14);
  B(x - 17, y, 35, 13, '#eec07a'); R(x - 16, y + 7, 33, 5, i === S.ME ? '#ffc83c' : '#c98c4a'); if (!busy) toyFace(x, y); else R(x - 8, y + 2, 17, 3, '#d79f58');
  if (o.name) T(o.name, x, y + 9.8, 5.6, i === S.ME ? INK : '#fff'); if (i !== S.ME && busy) tower(s.h, x + 23, y + 12, 9, 34, 0, 1);
}
/** 돌아보기까지 얼마나 왔는지 0~1. 이 값이 고개 돌림·심장 소리·붉은 테두리를 모두 움직인다 */
const danger = () => (mode === 'play' ? S.turn(sim) : 0);
function teacher(k, d) {
  const back = k === 'look', side = k === 'tell' && d >= S.RED, z = 1.4 + (k === 'tell' ? d * 0.1 : 0); g.save(); g.translate(90 + (d > 0.8 ? Math.sin(now * 70) * 0.8 : 0), 246); g.scale(z, z); g.translate(0, k === 'write' ? Math.sin(now * 9) * 0.6 : 0);
  B(-12, -18, 25, 22, '#4c8f7c'); if (!back) R(-3, -17, 7, 9, '#fff'); if (k === 'write') { const a = Math.sin(now * 11) * 3; B(12, -23 + a, 16, 6, '#4c8f7c'); B(26, -25 + a, 6, 7, '#f6c79c'); B(31, -25 + a, 6, 3, '#fff'); } if (k === 'tell') { B(12, -14 + d * 4, 14 - d * 6, 6, '#4c8f7c'); }
  P(back ? 'head/hr_f_back' : side ? 'head/hr_f_side' : 'head/hr_f_front', 0, -2, side); if (!back) P('mood/' + (k === 'tell' ? (d > 0.2 ? 'suspect' : 'look') : 'calm'), side ? -3 : 0, -2, side); g.restore();
}
function strip(k) {
  R(0, 240, 180, 17, '#2f6b52'); R(0, 240, 180, 1, INK); R(0, 256, 180, 3, '#7a5230'); if (!sim || mode !== 'play') return; const c = S.cur(sim), s = S.LINES[c.li]; g.font = '700 9.5px UI'; const w = g.measureText(s).width, x = 90 - w / 2, p = c.k === 'write' ? (c.more ? 1 : c.p0 + (c.p1 - c.p0) * (sim.t - c.a) / (c.b - c.a)) : c.p1;
  if (k === 'look') return; T(s, x, 249.5, 9.5, 'rgba(255,255,255,.32)', 'left'); g.save(); g.beginPath(); g.rect(x - 1, 240, w * p + 1, 17); g.clip(); T(s, x, 249.5, 9.5, '#fff', 'left'); g.restore(); if (c.k === 'write') { if (c.more) T('…', x + w + 6, 248, 9, '#ffe36e'); else R(x + w * p, 244, 2, 9, '#ffe36e'); } if (c.snap) T('뚝', x + w * p + 7, 249, 9, '#ff9aa5');
}
function heart(x, y, on, z = 1) { g.save(); g.translate(x, y); g.scale(z, z); for (const [c, o] of [[INK, 0], [on ? '#ff4d5e' : '#dfe5f2', 1]]) { const a = [[1, 0, 3], [6, 0, 3], [0, 1, 10], [0, 2, 10], [0, 3, 10], [1, 4, 8], [2, 5, 6], [3, 6, 4], [4, 7, 2]]; for (const [q, r, w] of a) if (!o) R(q - 0.8, r - 0.8, w + 1.6, 2.6, c); else R(q, r, w, 1.05, c); } g.restore(); }
function hud() {
  R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); const hit = now - crash < 0.8 ? Math.sin(now * 40) * 1.2 : 0; for (let i = 0; i < 3; i++) heart(6 + i * 13 + (i === sim.hearts ? hit : 0), 8, i < sim.hearts);
  bankShow += (sim.bank - bankShow) * 0.2; if (Math.abs(sim.bank - bankShow) < 0.6) bankShow = sim.bank; const z = 15 + Math.max(0, 0.35 - (now - bankT)) * 12; T(`${Math.round(bankShow)}층`, 90, 9.5, z); const G = S.goal(lesson); let s, c = '#6b7390';
  if (sim.bank < G) s = `성공까지 ${G - sim.bank}층`; else { const a = live().filter((f) => f.s.bank > sim.bank).sort((p, q) => p.s.bank - q.s.bank)[0]; s = a ? `${a.name}까지 ${a.s.bank - sim.bank + 1}층` : live().length ? '지금 1등!' : '성공! 더 쌓아 봐요'; c = '#1f7ae0'; } T(s, 90, 20.5, 7, c);
  const n = S.cur(sim).k === 'write' ? S.cur(sim).n : null; if (n !== null) hud.n = n; for (let i = 0; i < plan.N; i++) { const q = 172 - (plan.N - 1 - i) * 8; B(q - 3, 10, 6, 6, i < (hud.n || 0) ? '#c3c9d8' : i === hud.n ? '#ffc83c' : '#fff'); }
}
function deck(k, d) {
  const bot = Math.min(H - OY, 330), y = 265, h = bot - y - 8, held = sim.hold; R(-60, 259, 300, 400, '#e3e9f5'); let s = '꾹 눌러 쌓기', f = '#ffe36e', c = INK, z = 15;
  if (k === 'look') { s = now - crash < 1.2 ? '들켰다!' : '바른 자세'; f = '#fff'; } else if (k === 'tell') { if (lesson > 2 && sim.h > 0) { s = `떼면 +${Math.floor(sim.h)}`; z = 17; } else if (sim.h > 0 && d >= S.RED) { s = '지금 떼!'; f = '#ff4d5e'; c = '#fff'; z = 17 + d * 9; } else if (sim.h > 0) { s = '아직…'; f = '#ffb45c'; z = 17; } else { s = '쉿…'; f = '#fff'; } } else if (sim.note) { s = `${KID[sim.note.to][2]} 쪽으로 밀기`; f = '#bfe3ff'; } else if (sim.h > 0) { s = `떼면 +${Math.floor(sim.h)}`; z = 17; }
  const dn = held ? 1.5 : 0, pul = waiting ? Math.sin(now * 6) * 1.5 : 0; R(8 - pul, y + 2 - pul, 164 + pul * 2, h + pul * 2, INK); B(8 - pul, y + dn - pul, 164 + pul * 2, h + pul * 2, f); T(s, 90, y + dn + h / 2, z, c);
}
const note = (x, y) => { B(x - 7, y - 5, 14, 10, '#fff'); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 6, y - 4); g.lineTo(x, y + 1); g.lineTo(x + 6, y - 4); g.stroke(); };
function draw() {
  btns.length = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#e3e9f5'; g.fillRect(0, 0, cv.width, cv.height); const z = K * DPR; g.setTransform(z, 0, 0, z, ((W - 180) / 2) * z, OY * z); g.imageSmoothingEnabled = false; g.save(); g.beginPath(); g.rect(0, -40, 180, 900); g.clip();
  const st = sim || S.create(plan || (plan = S.plan(1))), play = mode === 'play', k = play ? S.phase(sim) : 'write', d = danger(), seen = k === 'look', sh = now - shake < 0.4 ? Math.sin(now * 90) * 2.5 : 0, my = play ? sim.h : 0, kk = toyOf(total);
  g.save(); g.beginPath(); g.rect(0, 26, 180, 234); g.clip(); g.translate(sh, 0); if (d > 0 && my) { const q = 1 + d * d * 0.05; g.translate(90, 160); g.scale(q, q); g.translate(-90, -160); } room();
  if (seen) { const a = Math.min(1, (sim.t - S.cur(sim).a) * 10); g.fillStyle = `rgba(255,60,80,${0.27 * a})`; g.beginPath(); g.moveTo(90, 196); g.lineTo(-20, 70); g.lineTo(200, 70); g.closePath(); g.fill(); }
  for (let i = 0; i < 9; i++) if (S.SEATS[i]) { const f = foes[i], me = i === S.ME, show = mode === 'title'; kid(i, me ? { h: my, out: false } : f && mode !== 'news' ? f.s : { h: show ? Math.max(0, Math.sin(now * 0.9 + i * 2)) * 9 : 0 }, { name: me ? '나' : f && f.me ? '지난 나' : f ? String(f.s.bank) : '', watched: seen, tell: k === 'tell', jump: f ? f.jump : me && fx.some((q) => q.s && /^(간발|심장)/.test(q.s)) ? now - 0.2 : -9, crash: me ? crash : f ? f.crash : -9 }); }
  if (play && lesson > 1) { const a = [...live().map((f) => [f.s.bank, f.seat]), [sim.bank, S.ME]].sort((p, q) => q[0] - p[0])[0]; if (a[0] > 0) { const [x, y0] = S.SEATS[a[1]], y = y0 - 29; g.fillStyle = '#ffc83c'; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); [[-6, 4], [-7, -3], [-3, 0], [0, -5], [3, 0], [7, -3], [6, 4]].forEach(([p, q], i) => i ? g.lineTo(x + p, y + q) : g.moveTo(x + p, y + q)); g.closePath(); g.fill(); g.stroke(); } }
  teacher(k, d); if (my >= 1) { const ty = tower(my, TX, TY, 15, 104, kk, 2 + my * 0.16 + d * 3); T(String(Math.floor(my)), TX, ty - 8, 12, d > 0 ? '#e0243c' : INK, 'center', '#fff'); }
  bits = bits.filter((b) => now - b.t < (b.fly ? 0.32 : 1.1)); for (const b of bits) { const a = now - b.t; if (a < 0) { brick(kk, b.c, b.x, b.y, 15, 5); continue; } if (b.fly) { const q = a / 0.32; brick(kk, b.c, b.x + (b.tx - b.x) * q * q, b.y + (b.ty - b.y) * q * q, 15 - 7 * q, 5 - 2 * q); } else { g.save(); g.translate(b.x + b.vx * a, Math.min(236, b.y + b.vy * a + 260 * a * a)); g.rotate(b.r * a * 2); brick(kk, b.c, 0, 0, 15, 5); g.restore(); } }
  if (play && sim.note) { const q = sim.note, [x, y] = S.SEATS[q.to], a = Math.atan2(y - 138, x - 90), L = Math.hypot(x - 90, y - 138) - 16; for (let i = 0; i < 7; i++) { const e = 14 + ((i / 7 + now * 0.9) % 1) * (L - 14); B(88 + Math.cos(a) * e, 130 + Math.sin(a) * e, 4, 4, '#3aa7f0'); } const b = Math.sin(now * 10) * 2; B(x + 10, y - 34 + b, 6, 16, KID[q.to][1]); B(x + 9.5, y - 39 + b, 7, 7, '#f6c79c'); note(90, 129 + Math.sin(now * 8)); }
  strip(k); g.restore();
  if (play && (seen || d > 0)) { g.strokeStyle = `rgba(224,36,60,${seen ? 0.8 : d * 0.8})`; const w = seen ? 3 : 1 + d * 7; g.lineWidth = w; g.strokeRect(w / 2, 27 + w / 2, 180 - w, 213 - w); }
  fx = fx.filter((f) => now - f.t < f.d); for (const f of fx) { const a = now - f.t; if (f.fly) note(f.x + (f.tx - f.x) * a / 0.3, f.y + (f.ty - f.y) * a / 0.3 - Math.sin(a / 0.3 * 3.1) * 12); else T(f.s, f.x, f.y - 6 * Math.min(1, a * 5), f.z * (a < 0.12 ? 0.6 + a * 5 : 1.2 - Math.min(0.2, (a - 0.12) * 1.6)), f.c, 'center', '#fff'); }
  if (play) { hud(); deck(k, d); if (lesson === 1) coach(k); } else if (mode === 'title') title(); else if (mode === 'news') news(); else end();
  if (!play) { B(163, 30, 13, 13, '#fff'); T(mute ? '×' : '♪', 169.5, 37, 8); btn('mute', 158, 25, 24, 24); } g.restore();
}
const tip = (s, y) => { g.font = '700 10.5px UI'; const w = g.measureText(s).width + 16; B(90 - w / 2, y - 9, w, 18, '#fff'); T(s, 90, y + 0.5, 10.5); };
function coach(k) { const n = hud.n || 0; if (waiting) tip('꾹 누르면 탑이 높아져요', 60); else if (n === 0 && k === 'write' && sim.h > 0) tip('글씨를 다 쓰면 돌아봐요', 60); else if (n === 0 && k === 'tell' && sim.h > 0) tip(S.turn(sim) >= S.RED ? '지금 손을 떼요!' : '빨개질 때까지 기다려요', 60); else if (n === 1 && k === 'write' && sim.t < S.cur(sim).a + 2.4) tip('아슬아슬하게 떼면 1.5배!', 60); }
function big(id, s, x, w, y, c) { R(x, y + 2, w, 34, INK); B(x, y, w, 34, c); T(s, x + w / 2, y + 17, 12); btn(id, x, y, w, 36); }
const bar = (s) => { R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); R(-60, 259, 300, 400, '#e3e9f5'); T(s, 90, 13, 11); };
function title() { bar(`${lesson}교시`); B(24, 72, 132, 50, '#fff'); T('몰래딴짓', 90, 91, 22); T('선생님 몰래 탑 쌓기', 90, 111, 8.5); big('go', '시작', 8, 164, 270, '#ffe36e'); }
function news() { bar(`${lesson}교시`); const n = NEWS[lesson]; B(18, 84, 144, 62, '#fff'); T(n[0], 90, 107, 12); T(n[1], 90, 126, 9.5, '#1f7ae0'); big('go', '좋아!', 8, 164, 270, '#ffe36e'); }
function end() {
  const b = board, a = Math.min(1, (now - b.t) * 3), G = S.goal(lesson); bar(`${lesson}교시 끝`); g.save(); g.translate(0, (1 - a) * 40); g.globalAlpha = a; B(14, 32, 152, 206, '#fff');
  T(b.out ? '심부름 당첨!' : b.won ? (b.rows.length > 1 && b.rank === 1 ? '우리 반 1등!' : '성공!') : '아깝다!', 90, 50, 17, b.out ? '#e0243c' : b.won ? '#1f7ae0' : INK); T(`${Math.round(b.v * Math.min(1, (now - b.t) * 1.6))}층`, 90, 76, 24); T(b.best ? `최고 기록! 지난번 ${b.prev}층` : !b.won && !b.out ? `${G - b.v}층만 더 쌓으면 성공` : b.near ? `간발의 차 ${b.near}번` : '돌아보기 직전에 떼면 최대 2배', 90, 95, 8, '#6b7390');
  if (b.rows.length > 1) { const i = Math.max(0, Math.min(b.rows.length - 3, b.rank - 2)); b.rows.slice(i, i + 3).forEach((r, j) => { const y = 106 + j * 19; if (r.me === 1) R(19, y, 142, 18, '#fff3bf'); T(`${i + j + 1}등`, 26, y + 9.5, 9, INK, 'left'); T(r.n, 54, y + 9.5, 9.5, r.me === 2 ? '#1f7ae0' : INK, 'left'); T(`${r.v}층`, 154, y + 9.5, 9.5, INK, 'right'); }); T('친구들은 연습용 컴퓨터예요', 90, 171, 6.5, '#6b7390'); }
  else T('2교시부터 친구들과 겨뤄요', 90, 138, 9.5, '#1f7ae0');
  const k = toyOf(total), nx = TOYS[k + 1], p0 = TOYS[k][0], q = nx ? (total - p0) / (nx[0] - p0) : 1; R(24, 180, 132, 1, '#dfe5f2'); if (b.open) { T(`새 물건: ${TOYS[k][1]}!`, 90, 192, 11, '#1f7ae0'); for (let i = 0; i < 4; i++) brick(k, i, 90 + Math.sin(now * 5 + i) * 0.6, 230 - i * 7, 20, 7); } else { T(nx ? `다음 물건 ${nx[1]}까지 ${nx[0] - total}층` : '물건을 모두 모았어요', 90, 194, 9); B(30, 204, 120, 9, '#dfe5f2'); R(31, 205, 118 * q, 7, '#ffc83c'); T(`지금까지 쌓은 탑 ${total}층`, 90, 224, 7.5, '#6b7390'); } g.restore();
  if (now - b.t > 0.45) { if (b.won) { big('again', '다시', 8, 54, 270, '#fff'); big('next', `${lesson + 1}교시`, 68, 104, 270, '#ffe36e'); } else big('again', '바로 다시', 8, 164, 270, '#ffe36e'); }
}
let last = 0;
function loop(ms) {
  const d = Math.min(0.1, (ms - last) / 1000); last = ms; now += d;
  if (mode === 'play' && !waiting) { if (freeze > 0) freeze -= d; else { const q = danger(), teach = lesson === 1 && q > 0 && sim.h > 0 && (hud.n || 0) < 1; acc += d * (teach ? 0.3 : 1); while (acc >= 1 / S.HZ && mode === 'play' && freeze <= 0) { acc -= 1 / S.HZ; tick(); } if (mode === 'play') { const k = S.phase(sim); if (k === 'write' && (chalkT += d) > 0.13) { chalkT = 0; FX.chalk(); } if (k === 'tell' && (beatT -= d) <= 0) { beatT = 0.42 - 0.2 * danger(); FX.beat(); } } } }
  draw(); requestAnimationFrame(loop);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); down = null; inp.hold = false; });
window.__tj = () => ({ mode, sim, plan, board, foes, waiting, lesson, d: danger(), phase: sim && S.phase(sim) });
Promise.all([img.decode().catch(() => 0), document.fonts.load('700 12px UI', '몰래딴짓')]).then(() => requestAnimationFrame(loop));
