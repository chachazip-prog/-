import * as N from './note.js';
const INK = '#1f2340', cv = document.getElementById('c'), g = cv.getContext('2d'), A = window.ATLAS, img = new Image(); img.src = A.src;
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('ttanjit.n6.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('ttanjit.n6.' + k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } } };
const KID = [['bg_c_f', '#7bc4f0', '하늘'], ['bg_a_m', '#f3a65a', '보리'], ['player_f_h1', '#b79bf0', '단비'], ['snitch_m', '#7ed39a', '마루'], ['bg_buddy_f', '#ffb3c4', '소라'], ['helper_m', '#8fb4f5', '도담'], ['bg_b_f', '#f28aa0', '누리'], ['accomplice_m', '#9fd8c8', '새벽'], ['helper_f', '#f7c873', '나래'], ['bg_b_m', '#a9c46c', '한결'], ['player_m', '#ffd45c', '나'], ['accomplice_f', '#c9a7e8', '이슬']];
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
const tip = (s) => { R(-60, -40, 300, 66, '#fff7d6'); T(s, 90, 13, 11.5); };
function big(id, s, x, w, y, c) { R(x, y + 2, w, 34, INK); B(x, y, w, 34, c); T(s, x + w / 2, y + 17, 12); btn(id, x, y, w, 36); }

// 쪽지에 적힌 말: 배달할 때마다 한 줄씩 이어짐. 판이 끝나도 다음 판에서 이어서
const TALK = [
  ['내 지우개 봤어?', '무슨 모양인데?', '토끼 모양', '아까 뛰어가던데', '지우개가 뛰어?', '토끼니까', '어디로 갔는데?', '네 필통 속!'],
  ['오늘 급식 뭐야?', '비밀인데 말해 줘?', '응응 빨리', '카레', '와아아!', '그런데 당근 많음', '당근은 내가 먹을게', '우리 평생 친구 하자'],
  ['창밖에 고양이 있어', '무슨 색?', '치즈색', '뭐 하고 있어?', '우리 보고 있어', '우리가 구경거리네', '방금 하품했어', '수업이 지루한가 봐'],
  ['나 어제 꿈 꿨어', '무슨 꿈?', '학교가 배였어', '어디로 갔는데?', '떡볶이 섬', '나도 있었어?', '네가 선장이었어', '오늘 밤에 또 가자'],
  ['세상에서 제일 긴 말?', '글쎄, 뭔데?', '맞혀 봐', '안녕하세요오오오?', '땡!', '힌트 줘', '점심까지 두 시간', '정답 인정'],
  ['우리 반 화분 이름은?', '초록이', '어제 싹이 났어!', '진짜? 몇 개?', '두 개', '그럼 이름 또 짓자', '파릇이랑 푸릇이', '초록이네 가족 완성'],
];
const LINES = TALK.flat(), line = (i) => LINES[i % LINES.length], SNACK = ['#ff8fa8', '#8a5a3c', '#ffd45c', '#8fd0ff', '#b9ecab'];
Object.assign(FX, { pick: (n) => tone(520 * Math.pow(1.09, Math.min(14, n)), 0.08, 0.05, 'square', 700 * Math.pow(1.09, Math.min(14, n))), paper: () => tone(1500, 0.05, 0.03, 'triangle', 900), cutt: () => { tone(900, 0.1, 0.08, 'square', 200); tone(500, 0.14, 0.05, 'sawtooth', 120, 0.05); }, puh: () => { for (let i = 0; i < 4; i++) tone(620 - i * 60, 0.07, 0.07, 'square', 900 - i * 80, i * 0.08); }, coin: (n) => { for (let i = 0; i < Math.min(8, n + 2); i++) tone(700 * Math.pow(1.12, i), 0.09, 0.05, 'square', 760 * Math.pow(1.12, i), i * 0.05); } });
let mode = 'title', sim = N.create(1), acc = 0, now = 0, down = null, want = null, fx = [], bits = [], shake = -9, beatT = 0, chalkT = 0, react = {}, say = null, endT = 0, final = null, taught = 0, hush = 0, mood = {};
const no = () => LS.get('line') || 0;
function start() { sim = N.create(Math.floor(Math.random() * 1e6)); acc = 0; fx = []; bits = []; react = {}; say = null; want = null; mode = 'ready'; taught = LS.get('games') ? 9 : 0; LS.set('games', (LS.get('games') || 0) + 1); }
const pop = (s, x, y, c, z = 13, d = 1) => fx.push({ s, x, y, c, z, d, t: now }), burst = (x, y, n, up = 60) => { for (let i = 0; i < n; i++) bits.push({ x, y, vx: (Math.random() - 0.5) * 100, vy: -30 - Math.random() * up, t: now, c: i, r: Math.random() * 6 }); };
function tick() {
  N.step(sim, want); for (const [e, a, b, c] of sim.ev) {
    if (e === 'turn') { FX.look(); } if (e === 'walk') pop('내려온다!', 90, 62, '#e0243c', 13, 1);
    if (e === 'candy') { FX.pick(c); buzz(8); pop(`${c}개`, a, b - 10, c >= 5 ? '#d99a00' : '#1f7ae0', 8 + Math.min(7, c), 0.5); }
    if (e === 'cut') { FX.cutt(); buzz(25); burst(a, b, c * 2); pop(`-${c}개`, a, b - 8, '#e0243c', 12, 0.8); }
    if (e === 'near') { FX.near(); pop('아슬!', sim.x, sim.y - 22, '#1f7ae0', 12, 0.7); }
    if (e === 'burst') { FX.puh(); react[a] = { k: 'burst', t: now }; shake = now; pop('푸하하!', N.SEATS[a][0], N.SEATS[a][1] - 30, '#e0243c', 14, 1.1); }
    if (e === 'done') { const [x, y] = N.SEATS[a]; react[a] = { k: 'done', t: now }; FX.coin(c); buzz(20); burst(x, y - 12, 5 + c * 2, 90); pop(`+${b}`, x, y + 16, '#d99a00', 13 + Math.min(12, c * 1.6), 1.1); say = { i: a, s: line(no()), t: now }; LS.set('line', no() + 1); }
    if (e === 'caught') { FX.crash(); buzz([80, 40, 120]); shake = now; pop('들켰다!', 90, 190, '#e0243c', 24, 1.2); want = null; }
    if (e === 'over') { mode = 'end'; endT = now; const best = LS.get('best') || 0; final = { pt: sim.pt, done: sim.done, tail: sim.best, best, up: sim.pt > best }; if (sim.pt > best) LS.set('best', sim.pt); LS.set('tail', Math.max(LS.get('tail') || 0, sim.best)); FX.bell(); }
  }
}
// ── 입력: 화면 어디를 끌어도 쪽지가 같은 방향으로 움직임(손가락이 쪽지를 가리지 않게)
const at = (e) => [e.clientX / K - (W - 180) / 2, e.clientY / K - OY], btns = [], btn = (id, x, y, w, h) => btns.push({ id, x, y, w, h }); let px = 0, py = 0;
cv.addEventListener('pointerdown', (e) => { e.preventDefault(); wake(); const [x, y] = at(e), b = btns.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h); if (b) { act(b.id); return; } if (down !== null) return; try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ } down = e.pointerId; px = x; py = y; want = null; });
cv.addEventListener('pointermove', (e) => { if (e.pointerId !== down) return; const [x, y] = at(e); drag(x - px, y - py); px = x; py = y; });
function drag(dx, dy) { if (mode === 'ready' && Math.hypot(dx, dy) > 0.3) { mode = 'play'; FX.paper(); } if (mode !== 'play' || sim.stun > 0) return; const q = want || [sim.x, sim.y]; let x = q[0] + dx * 1.35, y = q[1] + dy * 1.35; const d = Math.hypot(x - sim.x, y - sim.y), m = 26; if (d > m) { x = sim.x + (x - sim.x) * m / d; y = sim.y + (y - sim.y) * m / d; } want = [Math.max(N.BOX[0], Math.min(N.BOX[2], x)), Math.max(N.BOX[1], Math.min(N.BOX[3], y))]; }
const up = (e) => { if (e.pointerId === down) { down = null; want = null; } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); addEventListener('contextmenu', (e) => e.preventDefault());
const keys = {}; addEventListener('keydown', (e) => { if (e.code.startsWith('Arrow')) { keys[e.code] = 1; e.preventDefault(); } if (e.code === 'Space' && !e.repeat && (mode === 'title' || mode === 'end')) { wake(); act('go'); } }); addEventListener('keyup', (e) => { if (keys[e.code]) { delete keys[e.code]; want = null; } });
function act(id) { if (id === 'mute') { mute = !mute; LS.set('mute', mute); } if (id === 'go' && (mode === 'title' || now - endT > 0.6)) start(); }
// ── 그림
function room() {
  R(-60, 26, 300, 400, '#eec98f'); for (let y = 86; y < 420; y += 16) R(-60, y, 300, 1, '#e2b877'); R(-60, 26, 300, 52, '#fdf1d6'); R(-60, 76, 300, 3, '#8fc7a0'); B(22, 30, 136, 34, '#2f6f55'); R(23, 61, 134, 2, '#a9743f'); const w = sim.T.k === 'write' ? 1 : 0; T(mode === 'title' ? '조용히 하세요' : '오늘은 31일', 49, 46, 7.5, '#e9f5ec'); if (w) for (let i = 0; i < 3; i++) R(110, 38 + i * 6, 8 + ((now * 20 + i * 13) % 34), 1.6, 'rgba(255,255,255,.75)');
}
function cone() {
  const { x, y, a } = sim.T, h = N.half(sim), hot = Math.min(1, sim.ex / 0.2 + (sim.cut > 0 ? 0.4 : 0)); if (sim.T.k === 'turn') return; if (!N.on(sim)) return;
  g.save(); g.beginPath(); g.rect(-60, y > 74 ? 79 : 79, 300, 400); g.clip(); g.beginPath(); g.moveTo(x, y - 6); for (let i = -6; i <= 6; i++) g.lineTo(x + Math.sin(a + h * i / 6) * N.REACH, y + Math.cos(a + h * i / 6) * N.REACH); g.closePath(); const red = hot > 0 || sim.T.k === 'alert' || sim.stun > 0; g.fillStyle = red ? 'rgba(255,60,80,.5)' : 'rgba(255,236,80,.62)'; g.fill(); g.strokeStyle = red ? '#e0243c' : '#f0a800'; g.lineWidth = 1.2; g.stroke(); g.restore();
}
function teacher() {
  const { x, y, k, a } = sim.T, w = k === 'write', back = w || (k === 'walk' && Math.abs(a) > 1.8), z = 1.2, bob = k === 'walk' ? Math.abs(Math.sin(now * 9)) * 2 : 0; g.save(); g.translate(x, y - bob); if (k === 'turn') g.translate(Math.sin(now * 50) * 1.2, 0); g.scale(z, z); B(-10, -6, 20, 14, '#4c8f7c'); if (w) B(9, -14 + Math.sin(now * 16) * 2, 5, 12, '#4c8f7c'); g.rotate(back ? 0 : -Math.max(-0.22, Math.min(0.22, a * 0.3))); P(`head/hr_f_${back ? 'back' : 'front'}`, 0, 3); if (!back) P('mood/' + (sim.stun > 0 || k === 'alert' ? 'found' : 'suspect'), 0, 3); g.restore();
  if (k === 'turn') T('!', x + 18, y - 26, 20, '#e0243c', 'center', '#fff');
}
function kid(i) {
  const [x, y] = N.SEATS[i], [face, shirt] = KID[i], q = sim.seat[i], here = mode !== 'title' && sim.at === i && sim.stun <= 0, me = i === N.ME, goal = sim.to === i && mode !== 'title', re = react[i], a = re ? now - re.t : 9; let m = '', dx = 0, dy = 0, arm = 0, dir = 'back';
  if (a < 1.6 && re.k === 'done') { dir = 'front'; m = a < 0.35 ? 'look' : 'happy'; dy = a > 0.35 ? -Math.abs(Math.sin(a * 9)) * 6 : 0; arm = 2; } else if (q.cool > 0 || (a < 1.6 && re.k === 'burst')) { dir = 'front'; m = 'yum'; dx = Math.sin(now * 40) * 1.5; dy = -Math.abs(Math.sin(now * 16)) * 5; arm = 2; }
  else if (here) { dir = 'front'; const p = 1 - q.p; m = p < 0.35 ? 'happy' : p < 0.7 ? 'tense' : 'panic'; dx = p > 0.35 ? Math.sin(now * 55) * p * 1.8 : 0; } else if (goal) { dir = 'front'; m = 'happy'; arm = 1; dy = -Math.abs(Math.sin(now * 5)) * 2; } else if (mode === 'title') { dir = (i + Math.floor(now)) % 5 ? 'back' : 'front'; m = 'happy'; }
  if (me && dir === 'back' && sim.stun > 0) { dir = 'front'; m = 'panic'; }
  g.save(); g.translate(x + dx, y + dy); B(-9, -9, 18, 13, shirt); if (arm) B(9, -24 + Math.sin(now * 12) * 2, 5, 17, shirt); if (arm === 2) B(-14, -22, 5, 15, shirt); P(`head/${face}_${dir}`, 0, 2); if (m && dir === 'front') P('mood/' + m, 0, 2); if (face.startsWith('snitch') && dir === 'front') P('acc/glasses', 0, 2); g.restore();
  B(x - 16, y + 2, 32, 10, goal ? '#ffd84a' : '#c98c4a'); if (goal) { const p = Math.sin(now * 7) * 2; g.strokeStyle = '#e0243c'; g.lineWidth = 1.6; g.strokeRect(x - 19 - p / 2, y - 1 - p / 2, 38 + p, 16 + p); } else if (me && mode !== 'title') T('나', x, y + 7.4, 6, INK);
  if (here && !goal) { B(x - 15, y - 33, 30, 6, '#fff'); R(x - 14, y - 32, 28 * q.p, 4, q.p > 0.6 ? '#4caf6a' : q.p > 0.3 ? '#ffb020' : '#e0243c'); }
  if (goal && !here) { const p = Math.abs(Math.sin(now * 5)) * 4; g.fillStyle = '#e0243c'; g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 7, y - 40 - p); g.lineTo(x + 7, y - 40 - p); g.lineTo(x, y - 30 - p); g.closePath(); g.stroke(); g.fill(); }
}
function snack(k, x, y, z = 1) { g.save(); g.translate(x, y); g.scale(z, z); if (k === 0) { B(-4, -3, 8, 6, SNACK[0]); R(-7, -2, 3, 4, INK); R(4, -2, 3, 4, INK); } else if (k === 1) { B(-5, -4, 10, 8, SNACK[1]); R(-1, -3, 1, 6, '#6d4329'); R(-4, 0, 8, 1, '#6d4329'); } else if (k === 2) { g.fillStyle = SNACK[2]; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, 4.6, 0, 7); g.fill(); g.stroke(); R(-2, -2, 1.6, 1.6, '#8a5a3c'); R(1, 1, 1.6, 1.6, '#8a5a3c'); } else if (k === 3) { B(-3.5, -5, 7, 10, SNACK[3]); R(-2.5, -1, 5, 2, '#fff'); } else { B(-4, -4, 8, 8, SNACK[4]); R(-2, -2, 2, 2, '#fff'); } g.restore(); }
function note(x, y, z = 1) { g.save(); g.translate(x, y + Math.sin(now * 9) * 0.6); g.rotate(Math.sin(now * 5) * 0.1); g.scale(z, z); R(-7, -5, 15, 12, 'rgba(31,35,64,.25)'); B(-8, -6, 16, 12, '#fff'); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(-7.5, -5.5); g.lineTo(0, 1); g.lineTo(7.5, -5.5); g.stroke(); R(-1.5, 0, 3, 3, '#e0243c'); g.restore(); }
function hud() {
  R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); for (let i = 0; i < 3; i++) { const o = i < sim.life; g.fillStyle = o ? '#ff4d5e' : '#d7dbe6'; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); const x = 13 + i * 14, y = 11; g.moveTo(x, y + 6); g.bezierCurveTo(x - 10, y - 1, x - 5, y - 8, x, y - 2.5); g.bezierCurveTo(x + 5, y - 8, x + 10, y - 1, x, y + 6); g.fill(); g.stroke(); }
  T(`${sim.pt}`, 90, 13, 17); const n = sim.tail.length; if (n) { const w = N.worth(n); T(`전하면 +${w}`, 174, 13, 9 + Math.min(4, n * 0.5), n >= 4 ? '#e0243c' : '#d99a00', 'right'); } else T(`최고 ${Math.max(LS.get('best') || 0, sim.pt)}`, 174, 13, 8.5, '#6b7390', 'right');
}
function draw() {
  btns.length = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#eec98f'; g.fillRect(0, 0, cv.width, cv.height); const z = K * DPR; g.setTransform(z, 0, 0, z, ((W - 180) / 2) * z, OY * z); g.imageSmoothingEnabled = false; g.save(); g.beginPath(); g.rect(W > 200 ? 0 : -10, -40, W > 200 ? 180 : 200, 900); g.clip();
  g.save(); if (now - shake < 0.35) g.translate(Math.sin(now * 90) * 2.5, 0); room(); cone(); if (mode !== 'title') for (const c of sim.candy) { if (c.t < 2 && Math.sin(now * 22) > 0.3) continue; g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(c.x, c.y, 8.5, 0, 7); g.fill(); snack(c.k, c.x, c.y + Math.sin(now * 4 + c.x) * 1); }
  let t = false; for (let r = 0; r < 4; r++) { if (!t && sim.T.y < N.SY[r]) { teacher(); t = true; } for (let c = 0; c < 3; c++) kid(r * 3 + c); } if (!t) teacher();
  if (mode !== 'title' && sim.stun <= 0) { for (let i = sim.tail.length - 1; i >= 0; i--) { const [x, y] = N.piece(sim, i); snack(sim.tail[i], x, y + 2, 0.95); } note(sim.x, sim.y + 2); }
  bits = bits.filter((b) => now - b.t < 0.9); for (const b of bits) { const a = now - b.t; g.save(); g.translate(b.x + b.vx * a, b.y + b.vy * a + 220 * a * a); g.rotate(b.r * a * 2); R(-2, -2, 4, 4, SNACK[b.c % 5]); g.restore(); }
  if (say && now - say.t < 2.3) { const [x, y] = N.SEATS[say.i], a = now - say.t; g.font = '700 10px UI'; const w = g.measureText(say.s).width + 14, X = Math.max(3, Math.min(177 - w, x - w / 2)), Y = y - 48 - (a < 0.12 ? (0.12 - a) * 40 : 0); B(X, Y, w, 18, '#fff'); g.fillStyle = INK; g.beginPath(); g.moveTo(x - 4, Y + 17); g.lineTo(x + 4, Y + 17); g.lineTo(x, Y + 23); g.fill(); T(say.s, X + w / 2, Y + 9.5, 10); }
  g.restore();
  const hot = Math.min(1, sim.ex / 0.2); if (hot > 0 && mode === 'play') { g.strokeStyle = `rgba(224,36,60,${0.4 + hot * 0.6})`; const w = 3 + hot * 7; g.lineWidth = w; g.strokeRect(w / 2, 27 + w / 2, 180 - w, H - OY - 27 - w); }
  fx = fx.filter((f) => now - f.t < f.d); for (const f of fx) { const a = now - f.t; T(f.s, Math.max(24, Math.min(156, f.x)), f.y - 8 * Math.min(1, a * 4), f.z * (a < 0.12 ? 0.6 + a * 5 : 1.2 - Math.min(0.2, (a - 0.12) * 1.6)), f.c, 'center', '#fff'); }
  if (mode === 'title') title(); else if (mode === 'end') end(); else { hud(); coach(); } g.restore();
}
function coach() {
  if (mode === 'ready') { const [x, y] = N.SEATS[sim.to], a = (now * 0.7) % 1.3, p = Math.min(1, a), fxx = sim.x + (x - sim.x) * p, fy = sim.y + (y - sim.y) * p; g.setLineDash([4, 4]); g.lineDashOffset = -now * 20; g.strokeStyle = '#e0243c'; g.lineWidth = 2; g.beginPath(); g.moveTo(sim.x, sim.y); g.lineTo(x, y); g.stroke(); g.setLineDash([]); g.fillStyle = '#f6c79c'; g.strokeStyle = INK; g.lineWidth = 1.4; g.beginPath(); g.arc(fxx + 3, fy + 8, 6.5, 0, 7); g.fill(); g.stroke(); tip('쪽지를 끌어서 전해요', 96); return; }
  if (taught < 9 && mode === 'play') { if (N.on(sim) && taught < 1) taught = 1; if (sim.T.k === 'turn' || (taught === 1 && N.on(sim) && sim.done < 4)) tip('노란 눈길을 피해 친구 곁으로!', 96); else if (sim.done === 1 && !sim.got) tip('간식을 달고 가면 점수가 커져요', 96); if (sim.done >= 4) taught = 9; }
}
function title() { R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); T('몰래딴짓', 90, 13, 16); B(18, 166, 144, 44, '#fff'); note(40, 188, 1.5); T('선생님 몰래', 104, 180, 11); T('쪽지 돌리기', 104, 196, 13, '#e0243c'); big('go', '시작', 40, 100, 226, '#ffe36e'); B(163, 5, 13, 13, '#fff'); T(mute ? '×' : '♪', 169.5, 12, 8); btn('mute', 156, 0, 24, 24); }
function end() {
  const a = now - endT, F = final, y = 84 + Math.max(0, 1 - a * 5) * 40; hud(); g.fillStyle = 'rgba(31,35,64,.45)'; g.fillRect(-60, 27, 300, 500); if (a < 0.5) return; B(12, y, 156, 172, '#fff'); T(F.up && F.best ? '새 최고 기록!' : '오늘은 여기까지', 90, y + 17, 12, F.up && F.best ? '#e0243c' : INK); T(`${F.pt}점`, 90, y + 42, 26); T(F.up ? `쪽지 ${F.done}통 · 간식 줄 ${F.tail}개` : `최고 기록까지 ${F.best - F.pt + 1}점`, 90, y + 64, 9, '#6b7390');
  R(20, y + 76, 140, 1, '#d7dbe6'); T('다음 쪽지에는…', 90, y + 87, 8.5, '#1f7ae0'); const s = line(no()), w = 13, n = s.length, z = Math.min(w, 136 / n); for (let i = 0; i < n; i++) if (s[i] !== ' ') { B(90 + (i - n / 2) * z, y + 96, z - 1.5, 15, i === 0 ? '#ffe36e' : '#e3e9f5'); T(i === 0 ? s[0] : '?', 90 + (i - n / 2) * z + (z - 1.5) / 2, y + 104, 8.5, i === 0 ? INK : '#9aa1ad'); } big('go', '바로 다시', 24, 132, y + 126, '#ffe36e');
}
let last = 0;
function loop(ms) {
  const d = Math.min(0.1, (ms - last) / 1000); last = ms; now += d; const kx = (keys.ArrowRight || 0) - (keys.ArrowLeft || 0), ky = (keys.ArrowDown || 0) - (keys.ArrowUp || 0); if (kx || ky) drag(kx * 8, ky * 8);
  if (mode === 'play') { acc += d; while (acc >= 1 / N.HZ && mode === 'play') { acc -= 1 / N.HZ; tick(); } const k = sim.T.k; if (k === 'write' && (chalkT += d) > 0.14) { chalkT = 0; FX.chalk(); } if (N.on(sim) && (beatT -= d) <= 0) { const q = Math.hypot(sim.x - sim.T.x, 1); let an = Math.abs(Math.atan2(sim.x - sim.T.x, sim.y - sim.T.y) - sim.T.a); beatT = an < 0.5 ? 0.3 : 0.62; FX.beat(); } }
  draw(); requestAnimationFrame(loop);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); down = null; want = null; });
window.__tj = () => ({ mode, sim, final });
Promise.all([img.decode().catch(() => 0), document.fonts.load('700 12px UI', '몰래딴짓')]).then(() => requestAnimationFrame(loop));
