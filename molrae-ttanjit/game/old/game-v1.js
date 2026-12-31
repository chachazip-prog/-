import * as S from './sim-v1.js';
const INK = '#1f2340', cv = document.getElementById('c'), g = cv.getContext('2d'), A = window.ATLAS, img = new Image(); img.src = A.src;
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('ttanjit.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('ttanjit.' + k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } } };
const KID = [['bg_c_f', '#7bc4f0', '하늘'], ['bg_a_m', '#f3a65a', '보리'], ['player_f_h1', '#b79bf0', '단비'], ['snitch_m', '#7ed39a', '마루'], ['player_m', '#ffd45c', '나'], ['bg_b_f', '#f28aa0', '누리'], ['helper_m', '#8fb4f5', '도담'], null, ['accomplice_m', '#f2b0c8', '새벽']];
const TOY = ['nap', 'snack', 'comic', 'tower', 'comic', 'plane', 'tower', null, 'snack'];
let W = 180, H = 320, K = 2, OY = 0, DPR = 1;
function fit() { DPR = Math.min(3, devicePixelRatio || 1); const w = innerWidth, h = innerHeight; K = Math.min(w / 180, h / 306); H = h / K; OY = Math.max(0, Math.min(20, (H - 320) / 2)); cv.width = w * DPR; cv.height = h * DPR; cv.style.width = w + 'px'; cv.style.height = h + 'px'; W = w / K; }
addEventListener('resize', fit); fit();
const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, B = (x, y, w, h, c) => { R(x, y, w, h, INK); R(x + 1, y + 1, w - 2, h - 2, c); };
const T = (s, x, y, z, c = INK, al = 'center', st) => { g.font = `700 ${z}px UI`; g.textAlign = al; g.textBaseline = 'middle'; if (st) { g.lineWidth = z / 4; g.lineJoin = 'round'; g.strokeStyle = st; g.strokeText(s, x, y); } g.fillStyle = c; g.fillText(s, x, y); };
const P = (f, x, y, flip) => { const q = A.f[f]; if (!q) return; const [sx, sy, w, h, ax, ay] = q; g.save(); g.translate(x, y); if (flip) g.scale(-1, 1); g.drawImage(img, sx, sy, w, h, -w * ax, -h * ay, w, h); g.restore(); };
// ── 소리(파일 없이 만듦)
let ac = null, mute = !!LS.get('mute');
const tone = (f, d, v = 0.05, ty = 'square', to = f, at = 0) => { if (!ac || mute) return; const o = ac.createOscillator(), a = ac.createGain(), t = ac.currentTime + at; o.type = ty; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + d); a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(a).connect(ac.destination); o.start(t); o.stop(t + d); };
const FX = { chalk: () => tone(2300 + Math.random() * 900, 0.035, 0.022, 'triangle', 1500), tell: () => tone(330, 0.16, 0.05, 'sawtooth', 210), look: () => { tone(150, 0.25, 0.09, 'square', 90); }, page: () => tone(900, 0.05, 0.025, 'triangle', 1500), caught: () => tone(520, 0.3, 0.09, 'sawtooth', 120), note: () => { tone(880, 0.08, 0.05); tone(1174, 0.1, 0.05, 'square', 1174, 0.09); }, good: () => [659, 784, 1047].forEach((f, i) => tone(f, 0.12, 0.05, 'square', f, i * 0.08)), bad: () => tone(220, 0.22, 0.06, 'square', 140), burst: () => [500, 640, 500, 700].forEach((f, i) => tone(f, 0.09, 0.07, 'sawtooth', f * 1.3, i * 0.08)), bell: () => [784, 659, 587, 392].forEach((f, i) => tone(f, 0.4, 0.06, 'triangle', f, i * 0.28)) };
const wake = () => { if (!ac) try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* 소리 없음 */ } if (ac && ac.state === 'suspended') ac.resume(); };
// ── 판
let mode = 'title', lesson = LS.get('lesson') || 1, sim, plan, rec, foes = [], acc = 0, inp = {}, down = null, fx = [], shake = 0, now = 0, msg = null, board = null, chalkT = 0, pageN = 0, wasMine = false;
const seedOf = (n) => 7000 + n * 13;
function start(n) {
  lesson = n; LS.set('lesson', n); plan = S.plan(seedOf(n), Math.min(4, n - 1)); sim = S.create(plan); rec = S.recorder(); acc = 0; inp = {}; down = null; fx = []; msg = null; pageN = 0; mode = 'play';
  const mine = LS.get('best.' + n); wasMine = !!mine;
  const sk = [0.12, 0.35, 0.6, 0.85, 0.45, 0.25, 0.7].map((v) => Math.min(1, v + (n - 1) * 0.03)); let i = 0;
  foes = KID.map((k, s) => { if (!k || s === S.ME) return null; const me = s === 3 && mine, b = me ? mine.log : S.bot(plan, n * 100 + s, sk[i++]).log; return { seat: s, name: me ? '지난 나' : k[2], me: !!me, s: S.create(plan), f: S.player(b), jump: 0 }; });
}
const rank = () => 1 + foes.filter((f) => f && S.score(f.s) > S.score(sim)).length;
const say = (s, c = INK, d = 1.1) => { msg = { s, c, t: now, d }; };
const pop = (s, x, y, c) => fx.push({ s, x, y, c, t: now });
function tick() {
  const x = { hold: inp.hold && !(down && down.swipe), to: inp.to, ans: inp.ans }; inp.to = inp.ans = undefined; rec.put(sim.n + 1, x); S.step(sim, x); events();
  for (const f of foes) if (f && !f.s.over) { S.step(f.s, f.f(f.s.n + 1)); if (f.s.ev.includes('passok') || f.s.ev.includes('quizok')) f.jump = now; }
  if (Math.floor(sim.page) !== pageN) { pageN = Math.floor(sim.page); if (sim.hold) { FX.page(); fx.push({ leaf: 1, x: 90, y: 129, t: now, d: Math.random() * 2 - 1 }); } }
  if (sim.over) finish();
}
function events() {
  const [mx, my] = S.SEATS[S.ME];
  for (const e of sim.ev) {
    if (e === 'tell') FX.tell(); if (e === 'look') FX.look();
    if (e === 'caught') { FX.caught(); shake = now; pop('들켰다!', mx, my - 34, '#e0243c'); }
    if (e === 'burst') { FX.burst(); shake = now; pop('푸하하!', mx, my - 34, '#e0243c'); }
    if (e === 'note') { FX.note(); } if (e === 'passok') { FX.good(); const f = foes[plan.pass[sim.pi - 1].to]; if (f) f.jump = now; pop('+4쪽', mx, my - 34, '#1f7ae0'); }
    if (e === 'passno') { FX.bad(); pop('저쪽 친구!', mx, my - 34, '#e0243c'); } if (e === 'passcaught') { FX.caught(); shake = now; pop('지금은 안 돼!', mx, my - 34, '#e0243c'); } if (e === 'passlate') pop('놓쳤다', mx, my - 34, '#6b7390');
    if (e === 'quizok') { FX.good(); pop('정답! +4쪽', mx, my - 34, '#1f7ae0'); } if (e === 'quizno') { FX.bad(); pop('땡!', mx, my - 34, '#e0243c'); }
    if (e === 'bell' || e === 'out') FX.bell();
  }
}
function finish() {
  for (const f of foes) if (f) while (!f.s.over) S.step(f.s, f.f(f.s.n + 1));
  const v = S.score(sim), b = LS.get('best.' + lesson), up = !b || v > b.v; if (up && v > 0) LS.set('best.' + lesson, { v, log: rec.log });
  // 서버가 할 확인과 같은 방식: 기록을 다시 돌려 점수가 같은지
  board = { v, up: up && !!b, ok: !sim.out && v >= S.GOAL, out: sim.out, t: now, rank: rank(), same: S.score(S.replay(S.plan(plan.seed, plan.level), rec.log)) === v, rows: [...foes.filter(Boolean).map((f) => ({ n: f.name, v: S.score(f.s), out: f.s.out, me: f.me ? 2 : 0 })), { n: '나', v, out: sim.out, me: 1 }].sort((a, c) => c.v - a.v || c.me - a.me) };
  mode = 'end'; down = null; inp = {};
}
// ── 입력: 화면 어디든 꾹, 밀면 전달
const at = (e) => [e.clientX / K - (W - 180) / 2, e.clientY / K - OY];
const btns = []; const btn = (id, x, y, w, h) => btns.push({ id, x, y, w, h });
cv.addEventListener('pointerdown', (e) => {
  e.preventDefault(); wake(); const [x, y] = at(e), b = btns.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
  if (b) { act(b.id); return; } if (mode !== 'play') return;
  try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ } down = { id: e.pointerId, x, y, swipe: false }; inp.hold = true;
});
cv.addEventListener('pointermove', (e) => {
  if (!down || e.pointerId !== down.id || down.sent) return; const [x, y] = at(e), dx = x - down.x, dy = y - down.y, d = Math.hypot(dx, dy); down.cx = x; down.cy = y;
  if (sim.pass && d > 9) down.swipe = true;
  if (sim.pass && d > 26) { down.sent = true; inp.hold = false; let best = null; S.SEATS.forEach((s, i) => { if (!s || i === S.ME) return; const a = Math.atan2(s[1] - S.SEATS[S.ME][1], s[0] - 90) - Math.atan2(dy, dx), c = Math.cos(a); if (!best || c > best[0]) best = [c, i]; }); inp.to = best[1]; const t = S.SEATS[best[1]]; fx.push({ fly: 1, x: 90, y: 133, tx: t[0], ty: t[1], t: now }); }
});
const up = (e) => { if (down && e.pointerId === down.id) { down = null; inp.hold = false; } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
addEventListener('blur', () => { down = null; inp.hold = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); wake(); if (mode === 'play') inp.hold = true; else if (!e.repeat) act(mode === 'title' ? 'go' : 'again'); } }); addEventListener('keyup', (e) => { if (e.code === 'Space') inp.hold = false; });
function act(id) { if (id === 'mute') { mute = !mute; LS.set('mute', mute); } if (id === 'go' || id === 'again') start(lesson); if (id === 'next') start(lesson + 1); if (id === 'a0' || id === 'a1') { inp.ans = +id[1]; } }
// ── 그림
function room() {
  R(0, 26, 180, 214, '#e9c994'); for (let y = 66; y < 240; y += 9) R(0, y, 180, 1, '#dfba82');
  R(0, 26, 180, 40, '#fbf3dc'); R(0, 58, 180, 8, '#8fc3a5'); R(0, 66, 180, 1, INK);
  for (let i = 0; i < 6; i++) { B(6 + i * 13, 34, 13, 29, ['#f6a76b', '#7cc1ea', '#8fd19e'][i % 3]); R(16 + i * 13, 49, 1, 1, INK); }
  B(94, 32, 49, 25, '#c98c4a'); ['#fff', '#ffe36e', '#ffc0d6', '#b9ecab'].forEach((c, i) => B(97 + i * 11, 35 + (i % 2) * 3, 9, 14, c));
  g.fillStyle = INK; g.beginPath(); g.arc(161, 43, 10.5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(161, 43, 9.5, 0, 7); g.fill();
  const a = sim ? (sim.t / S.DUR) * Math.PI * 2 - Math.PI / 2 : 0; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(161, 43); g.lineTo(161 + Math.cos(a) * 7, 43 + Math.sin(a) * 7); g.stroke();
}
function toy(k, x, y, t) {
  if (k === 'book') { B(x - 9, y - 3, 19, 9, '#fff'); R(x, y - 3, 1, 9, INK); R(x - 6, y, 4, 1, '#9fb0cc'); R(x + 3, y, 4, 1, '#9fb0cc'); R(x - 6, y + 2, 4, 1, '#9fb0cc'); R(x + 3, y + 2, 4, 1, '#9fb0cc'); }
  if (k === 'comic') { B(x - 10, y - 7, 21, 13, '#fff'); R(x - 9, y - 6, 9, 11, '#ffe36e'); R(x + 1, y - 6, 9, 11, '#ff8fa8'); R(x, y - 7, 1, 13, INK); const f = (t * 5) % 1; if (f < 0.5) R(x + 1, y - 7, 9 * (1 - f * 2), 12, '#fff'); }
  if (k === 'snack') { B(x - 6, y - 7, 12, 13, '#ff9d3c'); R(x - 3, y - 3, 6, 4, '#ffe58a'); R(x - 6, y - 9 + Math.floor(t * 4) % 2, 4, 2, '#ffe58a'); }
  if (k === 'tower') ['#fff', '#8fd0ff', '#ffc0d6', '#b9ecab'].slice(0, 1 + Math.floor(t * 1.5) % 4).forEach((c, i) => B(x - 6 + (i % 2), y + 1 - i * 4, 12, 5, c));
  if (k === 'plane') { const w = Math.sin(t * 5) * 3; g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 9, y + 1 + w); g.lineTo(x + 9, y - 4 + w); g.lineTo(x - 3, y + 5 + w); g.closePath(); g.fill(); g.stroke(); }
}
function kid(i, s, name, watched, jump, mine) {
  const [x, y] = S.SEATS[i], [who, shirt] = KID[i], fun = s.hold && !s.out, t = now + i * 1.7; let mood = 'calm', dy = 0, dx = 0, rot = 0, sq = 1, toyK = 'book', emo = null;
  if (s.out) { mood = 'sleepy'; toyK = null; } else if (fun) { toyK = TOY[i]; mood = TOY[i] === 'nap' ? 'sleepy' : TOY[i] === 'snack' ? 'yum' : TOY[i] === 'plane' ? 'look' : 'happy'; dy = -Math.abs(Math.sin(t * 7)) * 1.6; rot = Math.sin(t * 5) * 0.06; if (s.giggle > 0.6) { dx = Math.sin(t * 60) * (s.giggle - 0.5) * 2.5; mood = 'tense'; emo = 'sweat'; } }
  else { sq = 1 + Math.sin(t * 2.2) * 0.012; if (watched) { mood = 'poker'; if (mine && s.risk > 0.5) { mood = 'tense'; emo = 'sweat'; } } else if (s.risk > 0.7) mood = 'tense'; }
  if (s.burst) { mood = 'found'; toyK = 'comic'; dx = Math.sin(t * 70) * 1.6; } if (s.caught && watched) { mood = 'panic'; emo = 'sweat'; }
  const ja = now - jump; if (ja < 0.8) { dy -= Math.abs(Math.sin(ja * 8)) * 8; mood = 'happy'; emo = 'note'; }
  g.save(); g.translate(x + dx, y + dy + 2); g.rotate(rot); g.scale(2 - sq, sq); B(-10, -13, 20, 13, shirt); R(-3, -12, 6, 3, '#fff');
  if (ja < 0.8) { B(-17, -24, 5, 14, shirt); B(12, -24, 5, 14, shirt); }
  P(`head/${who}_front`, 0, 4); P(`mood/${mood}`, 0, 4); if (who.startsWith('snitch')) P('acc/glasses', 0, 4); g.restore();
  if (emo) P(`emo/${emo}_${Math.floor(t * 3) % 2}`, x + 14, y - 14);
  if (s.pass && mine) { const q = s.pass; void q; }
  B(x - 17, y, 35, 13, '#eec07a'); R(x - 16, y + 7, 33, 5, mine ? '#ffc83c' : '#c98c4a'); if (toyK) toy(toyK, x, y, t);
  if (mode === 'play' || mode === 'end') T(name === '나' ? '나' : name === '지난 나' ? '지난 나' : String(S.score(s)), x, y + 9.8, 5.6, mine ? INK : '#fff');
}
function teacher(k, s) {
  const back = k === 'look' || k === 'ask', seg = s && s.p.seg[s.i], late = k === 'tell' && (s.burst ? true : s.t - seg.a > (seg.b - seg.a) * 0.45), x = 90, z = 1.4;
  g.save(); g.translate(x, 246); const b = k === 'write' ? Math.sin(now * 9) * 0.6 : 0; g.scale(z, z); g.translate(0, b);
  B(-12, -18, 25, 22, '#4c8f7c'); if (!back) R(-3, -17, 7, 9, '#fff');
  if (k === 'write') { const a = Math.sin(now * 11) * 3; B(12, -23 + a, 16, 6, '#4c8f7c'); B(26, -25 + a, 6, 7, '#f6c79c'); B(31, -25 + a, 6, 3, '#fff'); }
  if (k === 'tell') { B(12, -14, 14, 6, '#4c8f7c'); B(24, -15, 6, 7, '#f6c79c'); }
  if (k === 'ask') { B(-18, -34, 7, 20, '#4c8f7c'); B(-18, -40, 7, 7, '#f6c79c'); }
  P(back ? 'head/hr_f_back' : late ? 'head/hr_f_side' : 'head/hr_f_front', 0, -2, late && !back); if (!back) P('mood/' + (k === 'tell' ? 'suspect' : 'calm'), late ? -3 : 0, -2, late); g.restore();
  if (k === 'tell') T('!', 118, 196, 20, '#e0243c', 'center', '#fff');
}
function strip() {
  R(0, 240, 180, 17, '#2f6b52'); R(0, 240, 180, 1, INK); R(0, 256, 180, 3, '#7a5230'); const q = plan && plan.quiz; if (!sim || !q) return;
  if (sim.t > q.a - 13 && sim.t < q.a) { const s = S.QUIZ[q.q][0], n = Math.ceil((sim.t - q.a + 13) * 7); T(s.slice(0, n), 90, 249, 8.5, '#fff'); } else R(20, 248, 30 + ((sim.t * 9) % 90), 1, 'rgba(255,255,255,.5)');
}
function hud() {
  R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); const v = S.score(sim), r = rank();
  T(`${r}등`, 6, 13, 14, r === 1 ? '#1f7ae0' : INK, 'left'); T('쪽', 60, 8, 6.5, INK, 'right'); T('눈치', 60, 19, 6.5, INK, 'right');
  B(63, 4.5, 74, 7, '#dfe5f2'); R(64, 5.5, 72 * Math.min(1, v / S.GOAL), 5, v >= S.GOAL ? '#35b36a' : '#3aa7f0'); B(63, 15.5, 74, 7, '#dfe5f2'); R(64, 16.5, 72 * sim.risk, 5, sim.risk > 0.6 ? '#ff4d5e' : '#ffc83c');
  T(`${v}/${S.GOAL}`, 140, 8.5, 7, INK, 'left'); T(`${Math.max(0, Math.ceil(S.DUR - sim.t))}초`, 175, 19, 8, sim.t > S.DUR - 10 ? '#e0243c' : INK, 'right');
}
function deck(k) {
  const bot = Math.min(H - OY, 330), y = 265, h = bot - y - 8; R(-60, 259, 300, 400, '#e3e9f5');
  if (k === 'ask' && sim.quizOk === null) { const q = S.QUIZ[plan.quiz.q], a = plan.quiz.flip ? [q[3], q[2]] : [q[2], q[3]]; a.forEach((s, i) => { B(8 + i * 84, y, 80, h, '#fff'); T(s, 48 + i * 84, y + h / 2, 13); btn('a' + i, 8 + i * 84, y, 80, h); }); return; }
  const seen = k !== 'write', gg = sim.giggle; let s = '꾹 눌러 만화책', c = INK, f = '#ffe36e';
  if (seen) { s = k === 'tell' ? (sim.hold ? '손 떼!' : '쉿…') : '바른 자세!'; c = sim.hold ? '#fff' : INK; f = sim.hold ? '#ff4d5e' : '#fff'; }
  else if (sim.pass) { s = `${KID[sim.pass.to][2]}에게 밀어서 전달`; f = '#bfe3ff'; } else if (sim.hold) { s = gg > 0.72 ? '웃음 터진다, 손 떼!' : `재밌다! ×${S.mult(sim).toFixed(1)}`; if (gg > 0.72) c = '#c01530'; } else if (gg > 0.45) s = '웃음 가라앉히는 중';
  const dn = sim.hold ? 1.5 : 0; R(8, y + 2, 164, h, INK); B(8, y + dn, 164, h, f); if (!seen && gg > 0.02) R(9, y + dn + 1, 162 * gg, h - 2, gg > 0.72 ? '#ff9aa5' : '#ffc83c'); T(s, 90, y + dn + h / 2, 13, c);
}
function passHint() {
  const q = sim.pass; if (!q) return; const [x, y] = S.SEATS[q.to], a = Math.atan2(y - 138, x - 90), L = Math.hypot(x - 90, y - 138) - 16;
  for (let i = 0; i < 7; i++) { const d = 14 + ((i / 7 + now * 0.9) % 1) * (L - 14); B(90 + Math.cos(a) * d - 2, 132 + Math.sin(a) * d - 2, 4, 4, '#3aa7f0'); }
  const b = Math.sin(now * 10) * 2; B(x + 10, y - 34 + b, 6, 16, KID[q.to][1]); B(x + 9.5, y - 39 + b, 7, 7, '#f6c79c'); note(90, 129 + Math.sin(now * 8));
}
const note = (x, y) => { B(x - 7, y - 5, 14, 10, '#fff'); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 6, y - 4); g.lineTo(x, y + 1); g.lineTo(x + 6, y - 4); g.stroke(); };
function draw() {
  btns.length = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#e3e9f5'; g.fillRect(0, 0, cv.width, cv.height); const z = K * DPR, sh = now - shake < 0.35 ? Math.sin(now * 90) * 1.5 : 0;
  g.setTransform(z, 0, 0, z, ((W - 180) / 2) * z, OY * z); g.imageSmoothingEnabled = false; const cl = () => { g.beginPath(); g.rect(0, -40, 180, 900); g.clip(); };
  g.save(); cl(); const st = sim || S.create(plan = plan || S.plan(1)), k = mode === 'play' ? S.phase(sim) : 'write', seen = k === 'look' || k === 'ask'; g.save(); g.translate(sh, 0); room();
  if (seen) { const a = Math.min(1, (sim.t - (sim.burst ? sim.burst.a : plan.seg[sim.i].a)) * 9); g.fillStyle = `rgba(255,60,80,${0.27 * a})`; g.beginPath(); g.moveTo(90, 190); g.lineTo(-20, 70); g.lineTo(200, 70); g.closePath(); g.fill(); }
  for (let i = 0; i < 9; i++) if (S.SEATS[i]) { const f = foes[i]; if (i === S.ME) kid(i, mode === 'title' ? { ...st, hold: Math.sin(now) > 0, giggle: 0 } : sim, '나', seen, -9, true); else kid(i, f ? (seen ? { ...f.s, hold: false } : f.s) : { ...st, hold: Math.sin(now * 0.8 + i * 2) > -0.2, giggle: 0 }, f ? f.name : '', seen, f ? f.jump : -9, false); }
  if (mode === 'play') { let top = null; for (const f of foes) if (f && !f.s.out && (!top || f.s.page > top.s.page)) top = f; const p = top && top.s.page > sim.page ? S.SEATS[top.seat] : S.SEATS[S.ME]; if (sim.t > 3) { g.fillStyle = '#ffc83c'; g.strokeStyle = INK; g.lineWidth = 1; const x = p[0], y = p[1] - 29; g.beginPath(); g.moveTo(x - 6, y + 4); g.lineTo(x - 7, y - 3); g.lineTo(x - 3, y); g.lineTo(x, y - 5); g.lineTo(x + 3, y); g.lineTo(x + 7, y - 3); g.lineTo(x + 6, y + 4); g.closePath(); g.fill(); g.stroke(); } }
  teacher(k, sim); strip(); if (mode === 'play') passHint();
  if (k === 'ask') { B(22, 148, 136, 22, '#fff'); T(S.QUIZ[plan.quiz.q][1], 90, 159, 9.5); }
  fx = fx.filter((f) => now - f.t < (f.fly ? 0.3 : 1)); for (const f of fx) { const a = now - f.t; if (f.fly) note(f.x + (f.tx - f.x) * a / 0.3, f.y + (f.ty - f.y) * a / 0.3 - Math.sin(a / 0.3 * 3.1) * 12); else if (f.leaf) { g.globalAlpha = 1 - a; B(f.x + f.d * 26 * a - 3, f.y - 30 * a, 6, 7, '#fff'); g.globalAlpha = 1; } else T(f.s, Math.max(28, Math.min(152, f.x)), f.y - 8 * Math.min(1, a * 4), 12, f.c, 'center', '#fff'); }
  g.restore(); if (seen) { g.strokeStyle = 'rgba(224,36,60,.75)'; g.lineWidth = 3; g.strokeRect(1.5, 28, 177, 211); }
  if (mode === 'play') { hud(); deck(k); } else if (mode === 'title') title(); else end();
  g.restore(); g.save(); const mx = 163, my = 30; if (mode !== 'play') { B(mx, my, 13, 13, '#fff'); T(mute ? '×' : '♪', mx + 6.5, my + 7, 8); btn('mute', mx - 5, my - 5, 24, 24); } g.restore();
}
function big(id, s, x, w, y, c) { R(x, y + 2, w, 34, INK); B(x, y, w, 34, c); T(s, x + w / 2, y + 17, 12); btn(id, x, y, w, 36); }
function title() { R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); T(`${lesson}교시`, 90, 13, 11); R(-60, 259, 300, 400, '#e3e9f5'); B(24, 70, 132, 52, '#fff'); T('몰래딴짓', 90, 90, 22); T('선생님이 돌아보면 손을 떼요', 90, 110, 8); big('go', '시작', 8, 164, 270, '#ffe36e'); }
function end() {
  const b = board, a = Math.min(1, (now - b.t) * 3); R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); R(-60, 259, 300, 400, '#e3e9f5'); T(`${lesson}교시 결과`, 90, 13, 11); g.save(); g.translate(0, (1 - a) * 40); g.globalAlpha = a;
  B(14, 34, 152, 200, '#fff'); T(b.out ? '심부름 당첨!' : b.rank === 1 ? '우리 반 1등!' : b.ok ? `${b.rank}등, 성공!` : '조금만 더!', 90, 50, 16, b.out ? '#e0243c' : b.ok ? '#1f7ae0' : INK);
  T(b.up ? '최고 기록을 넘었어요' : b.out ? '눈치가 가득 찼어요' : b.ok ? '다음 교시로 갈 수 있어요' : `${S.GOAL}쪽을 읽으면 성공`, 90, 65, 7.5);
  const m = Math.max(1, b.rows[0].v); b.rows.forEach((r, i) => { const y = 76 + i * 18, w = 74 * (r.v / m) * Math.min(1, Math.max(0, (now - b.t) * 1.6 - i * 0.08)); if (r.me === 1) R(18, y - 1, 144, 17, '#fff3bf'); T(`${i + 1}`, 27, y + 7.5, 9); T(r.n, 36, y + 7.5, 8.5, r.me === 2 ? '#1f7ae0' : INK, 'left'); R(66, y + 3, w, 9, r.out ? '#c3c9d8' : r.me === 1 ? '#ffc83c' : r.me === 2 ? '#7cb8ff' : '#a9d8bd'); T(`${r.v}쪽`, 158, y + 7.5, 8.5, INK, 'right'); });
  T(wasMine ? "나머지 친구는 연습용 컴퓨터예요" : '친구들은 연습용 컴퓨터예요', 90, 226, 6.5, '#6b7390'); g.restore();
  if (now - b.t > 0.5) { if (b.ok) { big('again', '다시', 8, 60, 270, '#fff'); big('next', '다음 교시', 74, 98, 270, '#ffe36e'); } else big('again', '바로 다시', 8, 164, 270, '#ffe36e'); }
}
let last = 0; function loop(ms) { const d = Math.min(0.1, (ms - last) / 1000); last = ms; now += d; if (mode === 'play') { acc += d; while (acc >= 1 / S.HZ && mode === 'play') { acc -= 1 / S.HZ; tick(); } if (mode === 'play' && S.phase(sim) === 'write' && (chalkT += d) > 0.13) { chalkT = 0; FX.chalk(); } } draw(); requestAnimationFrame(loop); }
document.addEventListener('visibilitychange', () => { last = performance.now(); down = null; inp.hold = false; });
window.__tj = () => ({ mode, sim, plan, board, foes, phase: sim && S.phase(sim) });
Promise.all([img.decode().catch(() => 0), document.fonts.load('700 12px UI', '몰래딴짓')]).then(() => requestAnimationFrame(loop));
