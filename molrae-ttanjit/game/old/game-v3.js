import * as S from '../src/sim.js';
import { ITEMS, TEACHERS, EVENTS, ASKS, CONDS, FEEL } from '../src/pieces.js';
import DATA from '../../data/missions.json';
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
// ── 미션: 첫 주 20개 + 뒤쪽 맛보기
const WEEK = 20, DAY = '월화수목금', LAND = [[0, '바닥'], [60, '교탁'], [160, '교실 천장'], [350, '기린'], [700, '학교 옥상'], [1300, '느티나무'], [2200, '아파트'], [4000, '뒷산'], [8000, '구름'], [20000, '우주']];
const landOf = (n) => LAND.reduce((a, q, i) => (n >= q[0] ? i : a), 0);
const missionOf = (i) => ({ i, c: DATA.m[i].slice(0, 5), goal: DATA.m[i].slice(5) });
const nameDay = (i) => `${DAY[Math.floor(i / 4) % 5]}요일 ${(i % 4) + 1}교시`;
// 선생님 얼굴과 옷(임시: 몰래퇴근 얼굴)
const LOOKS = [['hr_f', '#4c8f7c'], ['teamlead_m', '#7a6bb0'], ['senior_f', '#d9824a'], ['senior_m', '#e9edf5'], ['teamlead_f', '#c9577a'], ['exec_m', '#5b7fb5'], ['guard_m', '#e0b23c'], ['exec_f', '#3f9fae'], ['hr_m', '#6f7f8f'], ['ceo_f', '#8a5a44'], ['guard_f', '#5fa35a'], ['ceo_m', '#3f4a6b']];
// 들켰을 때 장면(중간 10 + 끝 3). 안 본 것부터 무작위. 게임 시간은 멈추므로 기록·점수에 영향 없음
const SCENES = [['seize', '압수!'], ['poem', '낭독 당첨!'], ['dust', '콜록콜록!'], ['join', '선생님도 한 층!'], ['spot', '모두 주목!'], ['eyes', '다 봤다!'], ['rain', '머리 위로 배달!'], ['stomp', '쿵!'], ['ice', '얼음!'], ['run', '탑이 도망간다!']], FINALS = [['errand', '심부름 당첨!'], ['clean', '청소 당번!'], ['move', '맨 앞자리로 이사!']];
let scene = null, lastScene = '';
function caught(out) {
  const seen = LS.get('scenes') || [], all = out ? FINALS : SCENES; let c = all.filter((q) => !seen.includes(q[0])); if (!c.length) c = all.filter((q) => q[0] !== lastScene);
  const q = c[Math.floor(Math.random() * c.length)]; lastScene = q[0]; const fresh = !seen.includes(q[0]); if (fresh) LS.set('scenes', [...seen, q[0]]);
  scene = { id: q[0], s: q[1], t: now, d: out ? 2.5 : 1.7, out, fresh, h: Math.max(4, Math.min(18, sim.last || 4)) };
}
let mode = 'title', lesson = Math.min(WEEK - 1, LS.get('w3') || 0), taste = false, total = LS.get('total') || 0, sim = null, plan, rec, foes = [], acc = 0, inp = {}, down = null, fx = [], bits = [], shake = -9, crash = -9, laugh = -9, freeze = 0, now = 0, board = null, chalkT = 0, beatT = 0, waiting = false, bankShow = 0, bankT = -9;
/** 새로 나온 조각 [종류, 이름, 설명] */
const news = (m) => { const o = []; [['물건', ITEMS], ['선생님', TEACHERS], ['사건', EVENTS], ['부탁', ASKS], ['조건', CONDS]].forEach(([k, L], a) => { const j = m.c[a], q = L[j]; if (q && (taste || (m.i > 0 && DATA.from[k][j] === m.i))) o.push([k, a ? (a === 1 ? q.n + ' 선생님' : q.n) : q[0], a ? q.say : FEEL[q[1]].say]); }); if (!taste && m.i === 1) o.push(['', '친구들도 쌓아요', '누가 더 많이 숨길까요?']); if (!taste && m.i === 2) o.push(['', '버튼이 안 알려 줘요', '선생님 고개를 잘 보세요']); return o; };
function start(n, again) {
  hud.n = 0; scene = null; lesson = n; const m = missionOf(n); plan = S.plan(m); sim = S.create(plan); rec = S.recorder(); acc = 0; inp = {}; down = null; fx = []; bits = []; bankShow = 0; waiting = n === 0; crash = laugh = shake = -9;
  const mine = LS.get('b3.' + n), sk = [0.05, 0.3, 0.55, 0.8, 0.42, 0.18, 0.68].map((v) => Math.min(0.97, v + n * 0.00005)); let i = 0;
  foes = n < 1 ? [] : KID.map((k, s) => { if (!k || s === S.ME) return null; const me = s === 3 && mine; return { seat: s, name: me ? '지난 나' : k[2], me: !!me, s: S.create(plan), f: S.player(me ? mine.log : S.bot(plan, n * 100 + s, sk[i++]).log), jump: -9, crash: -9 }; });
  mode = n === 0 || again ? 'play' : 'news';
}
const live = () => foes.filter(Boolean);
const pop = (s, x, y, c, z = 13, d = 1) => fx.push({ s, x, y, c, z, d, t: now });
const TX = 119, TY = 150, bh = (h) => Math.min(5, 104 / Math.max(1, h));
function tick() {
  const h0 = sim.h, x = { hold: inp.hold && !(down && down.swipe), to: inp.to }; inp.to = undefined; rec.put(sim.n + 1, x); S.step(sim, x); events(h0);
  for (const f of live()) if (!f.s.over) { S.step(f.s, f.f(f.s.n + 1)); if (f.s.ev.includes('near')) f.jump = now; if (f.s.ev.includes('crash')) f.crash = now; }
  if (sim.over && !scene) finish();
}
function events(h0) {
  const c = S.cur(sim);
  for (const e of sim.ev) {
    if (e === 'floor') FX.floor(sim.h);
    if (e === 'tell') { beatT = 0; if (c.snap) { FX.snap(); pop('뚝!', 128, 222, '#e0243c', 15, 0.6); } }
    if (e === 'look') FX.look();
    if (e === 'hide' || e === 'near') { const n = e === 'near'; bankT = now; for (let i = 0; i < Math.min(16, h0); i++) bits.push({ x: TX, y: TY - i * bh(h0), tx: 90, ty: 14, t: now + i * 0.012, fly: 1, c: i }); if (n) { FX.near(); freeze = 0.13; buzz(20); pop(sim.max ? '심장 철렁! 2배' : sim.streak > 1 ? `간발의 차 ×${sim.streak}!` : '간발의 차!', 90, 84, '#1f7ae0', 16, 1.1); } else FX.hide(); pop('+' + sim.last, 90, 104, n ? '#1f7ae0' : INK, n ? 22 : 16, 1.1); }
    if (e === 'topple') { FX.crash(); shake = now; for (let i = 0; i < 16; i++) bits.push({ x: TX, y: TY - i * 5, vx: 20 + Math.random() * 60, vy: -20 - Math.random() * 30, t: now, c: i, r: Math.random() * 6 }); pop('기우뚱!', 90, 92, '#e0243c', 17, 1); }
    if (e === 'write' && c.ev && !c.more && EVENTS[plan.m.c[2]].fake !== 1 && !EVENTS[plan.m.c[2]].snap) pop(EVENTS[plan.m.c[2]].n, 90, 62, '#7a4fd0', 14, 1.3);
    if (e === 'crash') { caught(sim.hearts <= 0); FX.crash(); buzz([60, 40, 90]); shake = crash = laugh = now; const n = Math.max(3, Math.min(26, sim.last)); for (let i = 0; i < n; i++) bits.push({ x: TX, y: TY - i * bh(sim.last), vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 60, t: now, c: i, r: Math.random() * 6 }); if (sim.kept) pop(`반은 남았다 +${sim.kept}`, 90, 60, '#1f7ae0', 12, 2.4); }
    if (e === 'note') FX.note(); if (e === 'gift') { FX.good(); pop(`고마워! +${plan.gift}`, 90, 104, '#1f7ae0', 15); } if (e === 'heart') { FX.good(); pop('하트 +1', 90, 104, '#e0243c', 15); } if (e === 'wrong') { FX.bad(); pop('저쪽 친구!', 90, 104, '#e0243c'); }
    if ((e === 'gift' || e === 'heart')) { const f = foes[sim.gave]; if (f) f.jump = now; }
    if (e === 'bell' || e === 'out') FX.bell();
  }
}
function finish() {
  for (const f of live()) while (!f.s.over) S.step(f.s, f.f(f.s.n + 1));
  const v = sim.bank, b = LS.get('b3.' + lesson), up = v > (b ? b.v : 0), t0 = total, st = S.stars(sim); if (up && !taste) LS.set('b3.' + lesson, { v, log: rec.log }); total += v; LS.set('total', total);
  const SS = LS.get('stars') || {}, FF = LS.get('fails') || {}; if (!taste) { if (st) { SS[lesson] = Math.max(SS[lesson] || 0, st); LS.set('stars', SS); LS.set('w3', Math.max(LS.get('w3') || 0, Math.min(WEEK - 1, lesson + 1))); } else { FF[lesson] = (FF[lesson] || 0) + 1; LS.set('fails', FF); } }
  const rows = [...live().map((f) => ({ n: f.name, v: f.s.bank, me: f.me ? 2 : 0 })), { n: '나', v, me: 1 }].sort((a, c) => c.v - a.v || c.me - a.me), r = rows.findIndex((q) => q.me === 1);
  board = { v, best: up && b ? v : 0, prev: b ? b.v : 0, out: sim.out, won: S.won(sim), t: now, rank: r + 1, rows, stars: st, skip: !taste && !st && FF[lesson] >= 2, same: S.replay(S.plan(plan.m), rec.log).bank === v, open: landOf(total) > landOf(t0) ? landOf(total) : 0, near: sim.near }; mode = 'end'; down = null; inp = {};
}
// ── 입력: 화면 어디든 꾹
const at = (e) => [e.clientX / K - (W - 180) / 2, e.clientY / K - OY];
const btns = []; const btn = (id, x, y, w, h) => btns.push({ id, x, y, w, h });
cv.addEventListener('pointerdown', (e) => {
  e.preventDefault(); wake(); const [x, y] = at(e), b = btns.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h); if (b) { act(b.id); return; } if (scene) { if (now - scene.t > 0.6) endScene(); return; } if (mode !== 'play' || down) return;
  try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ } down = { id: e.pointerId, x, y, swipe: false }; inp.hold = true; waiting = false;
});
cv.addEventListener('pointermove', (e) => {
  if (!down || e.pointerId !== down.id || down.sent || !sim || !sim.note) return; const [x, y] = at(e), dx = x - down.x, dy = y - down.y, d = Math.hypot(dx, dy); if (d > 9) down.swipe = true;
  if (d > 24) { down.sent = true; inp.hold = false; let best = null; S.SEATS.forEach((s, i) => { if (!s || i === S.ME) return; const c = Math.cos(Math.atan2(s[1] - 138, s[0] - 90) - Math.atan2(dy, dx)); if (!best || c > best[0]) best = [c, i]; }); inp.to = best[1]; const t = S.SEATS[best[1]]; fx.push({ fly: 1, x: 90, y: 133, tx: t[0], ty: t[1], t: now, d: 0.3 }); }
});
const up = (e) => { if (down && e.pointerId === down.id) { down = null; inp.hold = false; } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
addEventListener('blur', () => { down = null; inp.hold = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); wake(); if (mode === 'play') { inp.hold = true; waiting = false; } else if (!e.repeat) act(mode === 'end' ? (board.won ? 'next' : 'again') : 'go'); } }); addEventListener('keyup', (e) => { if (e.code === 'Space') inp.hold = false; });
function endScene() { scene = null; if (sim.over) finish(); }
const canGo = (n) => n <= (LS.get('w3') || 0);
function act(id) {
  if (id === 'mute') { mute = !mute; LS.set('mute', mute); } if (id === 'home') { mode = 'title'; sim = null; taste = false; lesson = Math.min(WEEK - 1, LS.get('w3') || 0); }
  if (id === 'go') { if (mode === 'news') mode = 'play'; else { taste = false; start(lesson); } } if (id === 'again') start(lesson, true);
  if (id === 'taste' || (id === 'next' && taste)) { taste = true; start(WEEK + Math.floor(Math.random() * (DATA.m.length - WEEK))); }
  else if (id === 'next') { LS.set('w3', Math.max(LS.get('w3') || 0, Math.min(WEEK - 1, lesson + 1))); if (lesson >= WEEK - 1) act('home'); else start(lesson + 1); }
  if (id[0] === 'c' && canGo(+id.slice(1))) { taste = false; start(+id.slice(1)); }
}
// ── 그림
function room() {
  R(0, 26, 180, 214, '#e9c994'); for (let y = 66; y < 240; y += 9) R(0, y, 180, 1, '#dfba82');
  R(0, 26, 180, 40, '#fbf3dc'); R(0, 58, 180, 8, '#8fc3a5'); R(0, 66, 180, 1, INK);
  for (let i = 0; i < 6; i++) { B(6 + i * 13, 34, 13, 29, ['#f6a76b', '#7cc1ea', '#8fd19e'][i % 3]); R(16 + i * 13, 49, 1, 1, INK); }
  B(94, 32, 49, 25, '#c98c4a'); ['#fff', '#ffe36e', '#ffc0d6', '#b9ecab'].forEach((c, i) => B(97 + i * 11, 35 + (i % 2) * 3, 9, 14, c));
  g.fillStyle = INK; g.beginPath(); g.arc(161, 43, 10.5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(161, 43, 9.5, 0, 7); g.fill();
  const a = sim ? (sim.t / sim.p.end) * Math.PI * 2 - Math.PI / 2 : 0; g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(161, 43); g.lineTo(161 + Math.cos(a) * 7, 43 + Math.sin(a) * 7); g.stroke();
}

const COL = [['#fff', '#5aa9f0'], ['#ff8fa8', '#fff'], ['#7a4a2a', '#fff1d0'], ['#cfd6e4', '#eef2f9'], ['#f3a65a', '#ffe2bd'], ['#ffc83c', '#f6c79c'], ['#ffe9a8', '#8a4b20'], ['#6d8fe0', '#c8d6fb'], ['#fff', '#e85a5a'], ['#b9ecab', '#fff'], ['#ff7fae', '#ffc4da'], ['#ffe36e', '#e0463c'], ['#3f5f9f', '#fff'], ['#8fd0ff', '#dff2ff'], ['#e85a5a', '#8fd0ff'], ['#4f9f7a', '#fff'], ['#fff', '#ffb0b0'], ['#ee8a3c', '#7a3f16'], ['#ff9f6e', '#fff'], ['#c79bf0', '#ffe36e'], ['#e8483c', '#ff8a7c'], ['#fff6e6', '#eadcc0'], ['#3cb0c8', '#ff6f91'], ['#c98c4a', '#a86f34']];
const ALT = ['#ff8fa8', '#ffe36e', '#8fd0ff', '#b9ecab'];
/** k = 물건 번호. 느낌마다 모양이 다르고, 물건마다 색이 다름 */
function brick(k, i, x, y, w, h) {
  const [a, b] = COL[k], f = ITEMS[k][1]; if (h < 2.2) { R(x - w / 2, y - h, w, h, i % 2 ? a : f === '묵직' ? ALT[i % 4] : b); return; }
  if (f === '덩어리') w *= 1.15; if (f === '연속') w *= 1.1; const X = x - w / 2, Y = y - h, F = (c, p = 0, q = 1, u = 0, v = 1) => R(X + 0.7 + (w - 1.4) * p, Y + 0.7 + (h - 0.8) * u, (w - 1.4) * (q - p), (h - 0.8) * (v - u), c);
  R(X, Y, w, h + 0.6, INK); F(a);
  if (f === '기본') F(k === 0 ? ['#5aa9f0', '#f08aa8', '#6cc98a'][i % 3] : b, 0.28, 0.72); else if (f === '묵직') { F(k === 1 ? ALT[i % 4] : a); F(b, 0.86, 1); } else if (f === '가벼움') F(b, 0, 1, 0.45, 1); else if (f === '덩어리') F(b, 0.12, 0.88, 0.15, 0.7);
  else if (f === '한계') { if (k === 4) { F(['#f3a65a', '#e8e2d6', '#8a8fa8'][i % 3]); R(X + 1, Y - 1, 2, 1.4, INK); R(X + w - 3, Y - 1, 2, 1.4, INK); R(x - 2.4, Y + h * 0.4, 1, 1, INK); R(x + 1.4, Y + h * 0.4, 1, 1, INK); } else F(b, 0.42, 0.58); }
  else if (f === '연속') { F(b, 0.82, 1); F('#ff8fa8', 0, 0.14); } else if (f === '욕심') { F(b, 0, 1, 0, 0.35); F('#fff', 0.15, 0.3, 0.5, 0.8); } else { F(b, 0, 1, 0.6, 1); F(INK, 0.45, 0.55, 0.3, 0.9); }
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
  if (o.name) T(o.name, x, y + 9.8, 5.6, i === S.ME ? INK : '#fff'); if (i !== S.ME && busy) tower(s.h, x + 23, y + 12, 9, 34, sim ? plan.m.c[0] : 0, 1);
}
/** 돌아보기까지 얼마나 왔는지 0~1. 이 값이 고개 돌림·심장 소리·붉은 테두리를 모두 움직인다 */
const danger = () => (mode === 'play' ? S.turn(sim) : 0);
function teacher(k, d) {
  const back = k === 'look', side = k === 'tell' && d >= S.RED, z = 1.4 + (k === 'tell' ? d * 0.1 : 0); g.save(); g.translate(90 + (d > 0.8 ? Math.sin(now * 70) * 0.8 : 0), 246); g.scale(z, z); g.translate(0, k === 'write' ? Math.sin(now * 9) * 0.6 : 0);
  const [who, col] = LOOKS[sim ? plan.m.c[1] : 0]; B(-12, -18, 25, 22, col); if (!back) R(-3, -17, 7, 9, '#fff'); if (k === 'write') { const a = Math.sin(now * 11) * 3; B(12, -23 + a, 16, 6, col); B(26, -25 + a, 6, 7, '#f6c79c'); B(31, -25 + a, 6, 3, '#fff'); } if (k === 'tell') { B(12, -14 + d * 4, 14 - d * 6, 6, col); }
  P(back ? `head/${who}_back` : side ? `head/${who}_side` : `head/${who}_front`, 0, -2, side); if (!back) P('mood/' + (k === 'tell' ? (d > 0.2 ? 'suspect' : 'look') : 'calm'), side ? -3 : 0, -2, side); g.restore();
}
function strip(k) {
  R(0, 240, 180, 17, '#2f6b52'); R(0, 240, 180, 1, INK); R(0, 256, 180, 3, '#7a5230'); if (!sim || mode !== 'play') return; const c = S.cur(sim), s = S.LINES[c.li]; g.font = '700 9.5px UI'; const w = g.measureText(s).width, x = 90 - w / 2, p = c.k === 'write' ? (c.more ? 1 : c.p0 + (c.p1 - c.p0) * (sim.t - c.a) / (c.b - c.a)) : c.p1;
  if (k === 'look') return; if (c.dark) { T('?'.repeat(6), 90, 249.5, 9.5, 'rgba(255,255,255,.3)'); return; } T(s, x, 249.5, 9.5, 'rgba(255,255,255,.32)', 'left'); g.save(); g.beginPath(); g.rect(x - 1, 240, w * p + 1, 17); g.clip(); T(s, x, 249.5, 9.5, '#fff', 'left'); g.restore(); if (c.k === 'write') { if (c.more) T('…', x + w + 6, 248, 9, '#ffe36e'); else R(x + w * p, 244, 2, 9, '#ffe36e'); } if (c.snap) T('뚝', x + w * p + 7, 249, 9, '#ff9aa5');
}
function heart(x, y, on, z = 1) { g.save(); g.translate(x, y); g.scale(z, z); for (const [c, o] of [[INK, 0], [on ? '#ff4d5e' : '#dfe5f2', 1]]) { const a = [[1, 0, 3], [6, 0, 3], [0, 1, 10], [0, 2, 10], [0, 3, 10], [1, 4, 8], [2, 5, 6], [3, 6, 4], [4, 7, 2]]; for (const [q, r, w] of a) if (!o) R(q - 0.8, r - 0.8, w + 1.6, 2.6, c); else R(q, r, w, 1.05, c); } g.restore(); }
function hud() {
  R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); const hit = now - crash < 0.8 ? Math.sin(now * 40) * 1.2 : 0; for (let i = 0; i < plan.hearts; i++) heart(6 + i * 13 + (i === sim.hearts ? hit : 0), 8, i < sim.hearts);
  bankShow += (sim.bank - bankShow) * 0.2; if (Math.abs(sim.bank - bankShow) < 0.6) bankShow = sim.bank; const z = 15 + Math.max(0, 0.35 - (now - bankT)) * 12; T(`${Math.round(bankShow)}층`, 90, 9.5, z); const G = plan.m.goal[0]; let s, c = '#6b7390';
  if (sim.bank < G) s = `성공까지 ${G - sim.bank}층`; else if (plan.banks) { s = `숨기기 ${plan.banks - sim.hides}번 남음`; } else { const a = live().filter((f) => f.s.bank > sim.bank).sort((p, q) => p.s.bank - q.s.bank)[0]; s = a ? `${a.name}까지 ${a.s.bank - sim.bank + 1}층` : live().length ? '지금 1등!' : '성공! 더 쌓아 봐요'; c = '#1f7ae0'; } T(s, 90, 20.5, 7, c);
  const n = S.cur(sim).k === 'write' ? S.cur(sim).n : null; if (n !== null) hud.n = n; for (let i = 0; i < plan.N; i++) { const q = 172 - (plan.N - 1 - i) * (plan.N > 6 ? 5.6 : 8); B(q - 3, 10, 6, 6, i < (hud.n || 0) ? '#c3c9d8' : i === hud.n ? '#ffc83c' : '#fff'); }
}
function deck(k, d) {
  const bot = Math.min(H - OY, 330), y = 265, h = bot - y - 8, held = sim.hold, fl = S.floors(sim), wo = plan.item.greed && S.turn(sim) <= 0.6 ? Math.ceil(fl / 2) : fl; R(-60, 259, 300, 400, '#e3e9f5'); let s = '꾹 눌러 쌓기', f = '#ffe36e', c = INK, z = 15;
  if (k === 'look') { s = now - crash < 1.2 ? '들켰다!' : '바른 자세'; f = '#fff'; } else if (k === 'tell') { if (lesson > 1 && sim.h > 0) { s = `떼면 +${wo}`; z = 17; } else if (sim.h > 0 && d >= S.RED) { s = '지금 떼!'; f = '#ff4d5e'; c = '#fff'; z = 17 + d * 9; } else if (sim.h > 0) { s = '아직…'; f = '#ffb45c'; z = 17; } else { s = '쉿…'; f = '#fff'; } } else if (sim.note && k !== 'look') { s = `${KID[sim.note.to][2]} 쪽으로 밀기`; f = '#bfe3ff'; } else if (sim.h > 0) { s = `떼면 +${wo}`; z = 17; } else if (plan.banks && sim.hides >= plan.banks) { s = '다 숨겼어요'; f = '#fff'; }
  const dn = held ? 1.5 : 0, pul = waiting ? Math.sin(now * 6) * 1.5 : 0; R(8 - pul, y + 2 - pul, 164 + pul * 2, h + pul * 2, INK); B(8 - pul, y + dn - pul, 164 + pul * 2, h + pul * 2, f); T(s, 90, y + dn + h / 2, z, c);
}
const note = (x, y) => { B(x - 7, y - 5, 14, 10, '#fff'); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 6, y - 4); g.lineTo(x, y + 1); g.lineTo(x + 6, y - 4); g.stroke(); };
function draw() {
  btns.length = 0; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#e3e9f5'; g.fillRect(0, 0, cv.width, cv.height); const z = K * DPR; g.setTransform(z, 0, 0, z, ((W - 180) / 2) * z, OY * z); g.imageSmoothingEnabled = false; g.save(); g.beginPath(); g.rect(0, -40, 180, 900); g.clip();
  const st = sim || S.create(plan || (plan = S.plan(missionOf(0)))), play = mode === 'play', k = play ? S.phase(sim) : 'write', d = danger(), seen = k === 'look', sh = now - shake < 0.4 ? Math.sin(now * 90) * 2.5 : 0, my = play ? S.floors(sim) : 0, kk = plan.m.c[0];
  g.save(); g.beginPath(); g.rect(0, 26, 180, 234); g.clip(); g.translate(sh, 0); if (scene && scene.id === 'stomp') g.translate(0, Math.abs(Math.sin((now - scene.t) * 9)) * 5); if (d > 0 && my) { const q = 1 + d * d * 0.05; g.translate(90, 160); g.scale(q, q); g.translate(-90, -160); } room();
  if (seen) { const a = Math.min(1, (sim.t - S.cur(sim).a) * 10); g.fillStyle = `rgba(255,60,80,${0.27 * a})`; g.beginPath(); g.moveTo(90, 196); g.lineTo(-20, 70); g.lineTo(200, 70); g.closePath(); g.fill(); }
  for (let i = 0; i < 9; i++) if (S.SEATS[i]) { const f = foes[i], me = i === S.ME, show = mode === 'title'; kid(i, me ? { h: my, out: false } : f && mode !== 'news' ? f.s : { h: show ? Math.max(0, Math.sin(now * 0.9 + i * 2)) * 9 : 0 }, { name: me ? '나' : f && f.me ? '지난 나' : f ? String(f.s.bank) : '', watched: seen, tell: k === 'tell', jump: f ? f.jump : me && fx.some((q) => q.s && /^(간발|심장)/.test(q.s)) ? now - 0.2 : -9, crash: me ? crash : f ? f.crash : -9 }); }
  if (play && lesson > 0) { const a = [...live().map((f) => [f.s.bank, f.seat]), [sim.bank, S.ME]].sort((p, q) => q[0] - p[0])[0]; if (a[0] > 0) { const [x, y0] = S.SEATS[a[1]], y = y0 - 29; g.fillStyle = '#ffc83c'; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); [[-6, 4], [-7, -3], [-3, 0], [0, -5], [3, 0], [7, -3], [6, 4]].forEach(([p, q], i) => i ? g.lineTo(x + p, y + q) : g.moveTo(x + p, y + q)); g.closePath(); g.fill(); g.stroke(); } }
  teacher(k, d); if (my >= 1) { const ty = tower(my, TX, TY, 15, 104, kk, 2 + my * 0.16 + d * 3); T(String(my), TX, ty - 8, 12, d > 0 ? '#e0243c' : INK, 'center', '#fff'); if (plan.item.combo && sim.chain) T(`빠르기 +${Math.min(120, sim.chain * 20)}%`, TX, ty - 18, 7, '#1f7ae0', 'center', '#fff'); }
  if (play && plan.item.cap && !scene) { const y = TY - plan.item.cap * Math.min(5, 104 / plan.item.cap); for (let i = 0; i < 5; i++) R(TX - 13 + i * 5.5, y, 3.5, 1.4, '#e0243c'); T('여기까지', TX + 27, y + 0.5, 6, '#e0243c', 'center', '#fff'); }
  bits = bits.filter((b) => now - b.t < (b.fly ? 0.32 : 1.1)); for (const b of bits) { const a = now - b.t; if (a < 0) { brick(kk, b.c, b.x, b.y, 15, 5); continue; } if (b.fly) { const q = a / 0.32; brick(kk, b.c, b.x + (b.tx - b.x) * q * q, b.y + (b.ty - b.y) * q * q, 15 - 7 * q, 5 - 2 * q); } else { g.save(); g.translate(b.x + b.vx * a, Math.min(236, b.y + b.vy * a + 260 * a * a)); g.rotate(b.r * a * 2); brick(kk, b.c, 0, 0, 15, 5); g.restore(); } }
  if (play && sim.note) { const q = sim.note, [x, y] = S.SEATS[q.to], a = Math.atan2(y - 138, x - 90), L = Math.hypot(x - 90, y - 138) - 16; for (let i = 0; i < 7; i++) { const e = 14 + ((i / 7 + now * 0.9) % 1) * (L - 14); B(88 + Math.cos(a) * e, 130 + Math.sin(a) * e, 4, 4, '#3aa7f0'); } const b = Math.sin(now * 10) * 2; B(x + 10, y - 34 + b, 6, 16, KID[q.to][1]); B(x + 9.5, y - 39 + b, 7, 7, '#f6c79c'); note(90, 129 + Math.sin(now * 8)); }
  strip(k); if (play && S.cur(sim).dim) { g.fillStyle = 'rgba(16,18,44,.62)'; g.fillRect(-20, 20, 220, 220); } if (scene) sceneDraw(now - scene.t); g.restore();
  if (play && !scene && (seen || d > 0)) { g.strokeStyle = `rgba(224,36,60,${seen ? 0.8 : d * 0.8})`; const w = seen ? 3 : 1 + d * 7; g.lineWidth = w; g.strokeRect(w / 2, 27 + w / 2, 180 - w, 213 - w); }
  fx = fx.filter((f) => now - f.t < f.d); for (const f of fx) { const a = now - f.t; if (f.fly) note(f.x + (f.tx - f.x) * a / 0.3, f.y + (f.ty - f.y) * a / 0.3 - Math.sin(a / 0.3 * 3.1) * 12); else T(f.s, f.x, f.y - 6 * Math.min(1, a * 5), f.z * (a < 0.12 ? 0.6 + a * 5 : 1.2 - Math.min(0.2, (a - 0.12) * 1.6)), f.c, 'center', '#fff'); }
  if (play) { hud(); deck(k, d); if (lesson === 0) coach(k); } else if (mode === 'title') title(); else if (mode === 'news') card(); else end();
  if (!play) { B(163, 30, 13, 13, '#fff'); T(mute ? '×' : '♪', 169.5, 37, 8); btn('mute', 158, 25, 24, 24); } g.restore();
}
const tip = (s, y) => { g.font = '700 10.5px UI'; const w = g.measureText(s).width + 16; B(90 - w / 2, y - 9, w, 18, '#fff'); T(s, 90, y + 0.5, 10.5); };
function coach(k) { const n = hud.n || 0; if (waiting) tip('꾹 누르면 탑이 높아져요', 60); else if (n === 0 && k === 'write' && sim.h > 0) tip('글씨를 다 쓰면 돌아봐요', 60); else if (n === 0 && k === 'tell' && sim.h > 0) tip(S.turn(sim) >= S.RED ? '지금 손을 떼요!' : '빨개질 때까지 기다려요', 60); else if (n === 1 && k === 'write' && sim.t < S.cur(sim).a + 2.4) tip('아슬아슬하게 떼면 1.5배!', 60); }
function big(id, s, x, w, y, c) { R(x, y + 2, w, 34, INK); B(x, y, w, 34, c); T(s, x + w / 2, y + 17, 12); btn(id, x, y, w, 36); }
const bar = (s) => { R(-60, -40, 300, 66, '#fff'); R(-60, 26, 300, 1, INK); R(-60, 259, 300, 400, '#e3e9f5'); T(s, 90, 13, 11); };
const star = (x, y, r, on) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fillStyle = on ? '#ffc83c' : '#e6eaf3'; g.strokeStyle = INK; g.lineWidth = Math.max(0.6, r * 0.13); g.fill(); g.stroke(); };
function title() {
  bar('몰래딴짓'); const SS = LS.get('stars') || {}, top = LS.get('w3') || 0; B(10, 34, 160, 182, '#fff'); T('1학년 3월 첫째 주', 90, 47, 10.5);
  for (let i = 0; i < WEEK; i++) { const x = 18 + Math.floor(i / 4) * 29.5, y = 70 + (i % 4) * 33, open = i <= top; if (i % 4 === 0) T(DAY[i / 4], x + 13, 63, 8.5, '#6b7390'); B(x, y, 26, 29, !open ? '#eceff6' : i === lesson ? '#ffe36e' : '#fff'); if (open) { brick(DATA.m[i][0], 1, x + 13, y + 14, 13, 6); for (let k = 0; k < 3; k++) star(x + 6 + k * 7, y + 22, 3.2, (SS[i] || 0) > k); btn('c' + i, x, y, 28, 31); } else T(`${(i % 4) + 1}`, x + 13, y + 15, 9, '#b4bbcc'); }
  T(`지금까지 쌓은 탑 ${total}층   들킨 장면 ${(LS.get('scenes') || []).length}/${SCENES.length + FINALS.length}`, 90, 208, 7.5, '#6b7390'); B(24, 220, 132, 17, '#fff'); T('선생님 몰래 탑 쌓기', 90, 229, 9);
  big('taste', '뒤쪽 맛보기', 8, 66, 270, '#fff'); big('go', Object.keys(SS).length ? nameDay(lesson) : '시작', 80, 92, 270, '#ffe36e');
}
function card() {
  const m = plan.m, N = news(m), te = LOOKS[m.c[1]], co = CONDS[m.c[4]]; bar(taste ? `${m.i + 1}번째 미션` : nameDay(m.i)); B(14, 34, 152, 200, '#fff');
  for (let i = 0; i < 6; i++) brick(m.c[0], i, 52 + Math.sin(now * 4 + i * 0.4) * i * 0.25, 92 - i * 7, 22, 7); T(ITEMS[m.c[0]][0], 52, 103, 10); g.save(); g.translate(126, 86); g.scale(1.25, 1.25); B(-12, -13, 25, 20, te[1]); P(`head/${te[0]}_front`, 0, 1); P('mood/calm', 0, 1); g.restore(); T(TEACHERS[m.c[1]].n, 126, 103, 10);
  let y = 118; R(24, 112, 132, 1, '#dfe5f2'); const L = N.length ? N.slice(0, taste ? 5 : 2).map((q) => [q[1], q[2]]) : [[ITEMS[m.c[0]][0], FEEL[ITEMS[m.c[0]][1]].say]]; if (co && !N.some((q) => q[0] === '조건')) L.push([co.n, co.say]); const z = L.length > 3 ? 17 : 27;
  for (const [a, b] of L) { if (z > 20) { T(a, 90, y + 7, 11.5, '#1f7ae0'); T(b, 90, y + 19, 9); } else T(`${a}: ${b}`, 90, y + 7, 7.6); y += z; } R(24, 208, 132, 1, '#dfe5f2'); star(62, 221, 6, true); T(`${m.goal[0]}층 숨기기`, 72, 221.5, 11, INK, 'left'); big('go', '시작', 8, 164, 270, '#ffe36e');
}
function end() {
  const b = board, a = Math.min(1, (now - b.t) * 3), G = plan.m.goal; bar(taste ? `${lesson + 1}번째 미션 끝` : lesson % 4 === 3 && b.won ? (lesson === WEEK - 1 ? '첫 주 끝!' : `${DAY[Math.floor(lesson / 4)]}요일 끝!`) : `${nameDay(lesson)} 끝`); g.save(); g.translate(0, (1 - a) * 40); g.globalAlpha = a; B(14, 32, 152, 206, '#fff');
  for (let i = 0; i < 3; i++) { const on = b.stars > i, q = Math.max(0, Math.min(1, (now - b.t - 0.35 - i * 0.22) * 5)); star(66 + i * 24, 50 - (i === 1 ? 2 : 0), 10, false); if (on && q) star(66 + i * 24, 50 - (i === 1 ? 2 : 0), 10 * (q < 1 ? 1.8 - 0.8 * q : 1), true); }
  T(`${Math.round(b.v * Math.min(1, (now - b.t) * 1.6))}층`, 90, 77, 22, b.out ? '#e0243c' : INK); T(b.out ? '하트를 다 썼어요' : !b.won ? `${G[0] - b.v}층만 더 쌓으면 성공` : b.stars < 3 ? `별 ${b.stars + 1}개까지 ${G[b.stars] - b.v}층` : '별을 모두 모았어요!', 90, 95, 8.5, '#6b7390');
  if (b.rows.length > 1) { const i = Math.max(0, Math.min(b.rows.length - 3, b.rank - 2)); b.rows.slice(i, i + 3).forEach((r, j) => { const y = 106 + j * 19; if (r.me === 1) R(19, y, 142, 18, '#fff3bf'); T(`${i + j + 1}등`, 26, y + 9.5, 9, INK, 'left'); T(r.n, 54, y + 9.5, 9.5, r.me === 2 ? '#1f7ae0' : INK, 'left'); T(`${r.v}층`, 154, y + 9.5, 9.5, INK, 'right'); }); T('친구들은 연습용 컴퓨터예요', 90, 171, 6.5, '#6b7390'); } else T('다음 교시부터 친구들과 겨뤄요', 90, 138, 9.5, '#1f7ae0');
  const k = landOf(total), nx = LAND[k + 1], p0 = LAND[k][0], q = nx ? (total - p0) / (nx[0] - p0) : 1; R(24, 180, 132, 1, '#dfe5f2'); T(b.open ? `내 탑이 ${LAND[b.open][1]}보다 높아졌어요!` : nx ? `${nx[1]} 높이까지 ${nx[0] - total}층` : '우주까지 쌓았어요', 90, 194, 9, b.open ? '#1f7ae0' : INK); B(30, 204, 120, 9, '#dfe5f2'); R(31, 205, 118 * q, 7, '#ffc83c'); T(`지금까지 쌓은 탑 ${total}층`, 90, 224, 7.5, '#6b7390'); g.restore();
  if (now - b.t > 0.45) { const nxt = taste ? '다른 미션' : lesson === WEEK - 1 ? '첫 주 보기' : `${((lesson + 1) % 4) + 1}교시`; if (b.won || b.skip || taste) { big('again', '다시', 8, 54, 270, b.won ? '#fff' : '#ffe36e'); big('next', b.won || taste ? nxt : '넘어가기', 68, 104, 270, b.won ? '#ffe36e' : '#fff'); } else { big('home', '처음', 8, 44, 270, '#fff'); big('again', '바로 다시', 58, 114, 270, '#ffe36e'); } }
}
// ── 들켰을 때 장면
const bubble = (s, y, c, z = 20) => T(s, 90, y, z, c, 'center', '#fff');
function me(x, y, z, mood, arms) { g.save(); g.translate(x, y); g.scale(z, z); if (arms) { B(-17, -24, 5, 14, KID[4][1]); B(12, -24, 5, 14, KID[4][1]); } B(-10, -13, 20, 17, KID[4][1]); R(-3, -12, 6, 3, '#fff'); P('head/player_m_front', 0, 4 - 4); P('mood/' + mood, 0, 0); g.restore(); }
function sceneDraw(a) {
  const { id, s, h, d } = scene, kk = plan.m.c[0], [who, col] = LOOKS[plan.m.c[1]], e = Math.min(1, a * 4), stack = (n, x, y, w, wob = 0) => { for (let i = 0; i < n; i++) brick(kk, i, x + Math.sin(a * 6 + i * 0.3) * wob * i * 0.12, y - i * 5, w, 5); }, T1 = (y = 60) => bubble(s, y, '#e0243c', 21 * (a < 0.15 ? 0.5 + a * 4 : 1.1 - Math.min(0.1, a - 0.15)));
  const dim = (o) => { g.fillStyle = `rgba(20,20,45,${o * e})`; g.fillRect(-20, 20, 220, 245); };
  if (id !== 'stomp' && id !== 'rain') bits = [];
  if (id === 'seize') { dim(0.35); const q = a < 0.45 ? a / 0.45 : a < 0.75 ? 1 : Math.max(0, 1 - (a - 0.75) / 0.6), y = 250 - 100 * q; if (a < 0.75) stack(h, 119, 150, 15, 1); else stack(h, 119, y, 15, 3); g.save(); B(110, y - 2, 18, 140, col); B(106, y - 12, 26, 13, '#f6c79c'); for (let i = 0; i < 4; i++) B(106 + i * 6.5, y - 19, 6.5, 9, '#f6c79c'); g.restore(); me(80, 150, 1.2, 'panic', a > 0.75); T1(); }
  else if (id === 'poem') { dim(0.55); const b = Math.abs(Math.sin(a * 6)) * 3; g.fillStyle = 'rgba(255,240,170,.35)'; g.beginPath(); g.moveTo(90, 20); g.lineTo(40, 190); g.lineTo(140, 190); g.fill(); me(90, 176 - b, 2, 'found'); B(66, 172 - b, 48, 20, '#fff'); R(90, 172 - b, 1, 20, INK); for (const x of [70, 94]) for (let i = 0; i < 3; i++) R(x, 176 + i * 4 - b, 16, 1.2, '#9fb0cc'); for (let i = 0; i < 4; i++) { const q = (a * 0.8 + i / 4) % 1; T('♪', 48 + i * 28, 130 - q * 40, 13, '#ffe36e', 'center', INK); } T(S.LINES[S.cur(sim).li], 90, 212, 11, '#fff', 'center', INK); T1(); }
  else if (id === 'dust') { const o = a < 0.9 ? 1 : Math.max(0, 1 - (a - 0.9) / 0.8); for (let i = 0; i < 26; i++) { const an = i * 2.4, r = Math.min(1, a * 2.4) * (30 + (i * 37) % 110); g.fillStyle = `rgba(255,255,255,${0.9 * o})`; g.strokeStyle = `rgba(150,160,185,${0.5 * o})`; g.lineWidth = 1; g.beginPath(); g.arc(90 + Math.cos(an) * r, 150 + Math.sin(an) * r * 0.9, 16 + (i % 4) * 7, 0, 7); g.fill(); g.stroke(); } me(90 + Math.sin(a * 50) * 1.5, 158, 1.5, 'panic'); bubble(s, 74, '#e0243c', 20); }
  else if (id === 'join') { dim(0.35); const q = Math.min(1, a / 0.5), fall = a > 0.95; g.save(); g.translate(150 - 6 * q, 215 - 50 * q); g.scale(2, 2); B(-12, -13, 25, 40, col); P(`head/${who}_front`, 0, 1); P('mood/' + (fall ? 'found' : 'happy'), 0, 1); g.restore(); me(46, 176, 1.7, fall ? 'happy' : 'found'); if (!fall) { stack(8, 92, 186, 22, 1.5); brick(kk, 8, 92 + (1 - q) * 30, 146 - (1 - q) * 30, 22, 5); } else for (let i = 0; i < 9; i++) { const t = a - 0.95; g.save(); g.translate(92 + (i - 4) * 38 * t, Math.min(200, 186 - i * 5 + 220 * t * t - 40 * t)); g.rotate(t * (i - 4)); brick(kk, i, 0, 0, 22, 5); g.restore(); } T1(); }
  else if (id === 'spot') { g.save(); g.fillStyle = `rgba(14,14,38,${0.8 * e})`; g.beginPath(); g.rect(-20, 20, 220, 245); g.moveTo(125, 134); g.arc(90, 134, 35, 0, Math.PI * 2, true); g.fill('evenodd'); g.restore(); for (const [i, q] of S.SEATS.entries()) if (q && i !== S.ME) { const x = q[0], y = q[1] - 16, dx = Math.sign(90 - x) * 1.6, dy = Math.sign(134 - y) * 1; for (const o of [-6, 6]) { R(x + o - 3, y - 3, 6, 6, '#fff'); R(x + o - 1 + dx, y - 1 + dy, 2.5, 2.5, INK); } } T1(); }
  else if (id === 'eyes') { dim(0.5); const q = Math.min(1, a * 5), y = 88; g.save(); g.beginPath(); g.moveTo(-10, y); g.lineTo(-10 + 210 * q, y - 14); g.lineTo(-10 + 210 * q, y + 78); g.lineTo(-10, y + 92); g.clip(); R(-10, 60, 220, 130, '#ff4d5e'); for (let i = 0; i < 14; i++) R(((i * 47 + a * 500) % 260) - 40, 76 + i * 8, 46, 2, '#ffb0b8'); g.translate(90 + Math.sin(a * 40) * Math.max(0, 1 - a) * 3, 192); g.scale(4.4, 4.4); P(`head/${who}_front`, 0, 0); P('mood/suspect', 0, 0); g.restore(); if (a < 0.12) R(-10, 20, 220, 245, '#fff'); T1(); }
  else if (id === 'rain') { const t = Math.min(1, a / 0.7); S.SEATS.forEach((q, i) => { if (!q) return; const p = Math.max(0, Math.min(1, t * 1.5 - i * 0.06)), x = 119 + (q[0] - 119) * p, y = 110 + (q[1] - 23 - 110) * p - Math.sin(p * 3.1) * 50 - (p === 1 ? Math.abs(Math.sin(a * 9 + i)) * 3 : 0); g.save(); g.translate(x, y); if (p < 1) g.rotate(p * 9); brick(kk, i, 0, 0, 24, 8); g.restore(); }); T1(50); }
  else if (id === 'stomp') { const q = (a * 1.43) % 1; g.strokeStyle = `rgba(224,36,60,${1 - q})`; g.lineWidth = 5; for (const o of [0, 26]) { g.beginPath(); g.ellipse(90, 236, 20 + q * 150 + o, 10 + q * 90 + o * 0.5, 0, 0, 7); g.stroke(); } bubble(s, 74, '#e0243c', 30 + Math.abs(Math.sin(a * 9)) * 10); laugh = now - 1.2; crash = Math.max(crash, now - 1); }
  else if (id === 'ice') { dim(0.4); const c = a > 1.25; me(90 + (a < 0.25 ? Math.sin(a * 60) * 2 : 0), 178, 2.2, c ? 'happy' : 'found'); if (!c) { const q = Math.min(1, a * 4); g.fillStyle = 'rgba(150,215,255,.62)'; g.strokeStyle = INK; g.lineWidth = 1.5; g.fillRect(52, 190 - 92 * q, 76, 92 * q); g.strokeRect(52, 190 - 92 * q, 76, 92 * q); R(60, 184 - 78 * q, 6, 40 * q, 'rgba(255,255,255,.8)'); R(70, 184 - 78 * q, 3, 24 * q, 'rgba(255,255,255,.8)'); } else for (let i = 0; i < 10; i++) { const t = a - 1.25, an = i * 0.63; B(88 + Math.cos(an) * (30 + 180 * t), 145 + Math.sin(an) * (30 + 180 * t), 8, 8, '#bfe6ff'); } T1(); }
  else if (id === 'run') { dim(0.3); const x = a < 0.4 ? 119 : 119 + (a - 0.4) * 70, b = a < 0.4 ? 0 : Math.abs(Math.sin(a * 18)) * 5, y = 190 - b; for (const [o, f] of [[-4, 0], [4, 1.6]]) { const l = a < 0.4 ? 0 : Math.sin(a * 18 + f) * 5; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x + o, y); g.lineTo(x + o + l, y + 10); g.lineTo(x + o + l + 4, y + 10); g.stroke(); } stack(12, x, y, 22, 3); for (const o of [-5, 5]) { B(x + o - 4, y - 52, 8, 8, '#fff'); R(x + o, y - 49, 3, 3, INK); } me(46 + Math.max(0, a - 0.6) * 42, 196 - (a > 0.6 ? b : 0), 1.7, 'panic', true); T1(); }
  else if (id === 'errand') { dim(0.6); const x = -30 + (a / d) * 240, b = Math.abs(Math.sin(a * 11)) * 4; R(-20, 206, 220, 60, '#c9a36a'); R(-20, 205, 220, 1.5, INK); me(x, 200 - b, 1.9, 'panic', true); stackTop(x, 158 - b, kk, 13, a); bubble(s, 64, '#e0243c', 21); }
  else if (id === 'clean') { dim(0.6); R(-20, 206, 220, 60, '#c9a36a'); R(-20, 205, 220, 1.5, INK); const x = 60 + (a / d) * 60, w = Math.sin(a * 9); for (let i = 0; i < 12; i++) brick(kk, i, x + 38 + (i % 6) * 9 + w * 2, 214 - Math.floor(i / 6) * 5, 9, 5); me(x, 200, 1.9, 'sleepy'); g.save(); g.translate(x + 18, 168); g.rotate(-0.35 + w * 0.35); B(-2, 0, 4, 34, '#c98c4a'); B(-8, 32, 16, 12, '#ffe36e'); g.restore(); bubble(s, 64, '#e0243c', 21); }
  else { dim(0.35); const q = Math.min(1, Math.max(0, a - 0.3) / 1.1), y = 138 + 66 * q + Math.sin(a * 40) * (q < 1 ? 1 : 0); for (let i = 0; i < 5; i++) if (q < 1) R(64 + i * 12, y - 60 - (i % 2) * 8, 2, 26, '#fff'); me(90, y - 4, 1.4, q < 1 ? 'found' : 'panic'); B(62, y, 56, 18, '#eec07a'); R(63, y + 11, 54, 6, '#ffc83c'); bubble(s, 64, '#e0243c', 19); }
  if (scene.fresh && a > 0.5) { B(56, 28, 68, 13, '#ffe36e'); T('새 장면 발견', 90, 35, 8); }
}
function stackTop(x, y, kk, n, a) { for (let i = 0; i < n; i++) brick(kk, i, x + Math.sin(a * 7 + i * 0.35) * i * 0.7, y - i * 5.5, 22, 5.5); }
let last = 0;
function loop(ms) {
  const d = Math.min(0.1, (ms - last) / 1000); last = ms; now += d;
  if (scene) { if (now - scene.t > scene.d) endScene(); } else if (mode === 'play' && !waiting) { if (freeze > 0) freeze -= d; else { const q = danger(), teach = lesson === 0 && q > 0 && sim.h > 0 && (hud.n || 0) < 1; acc += d * (teach ? 0.3 : 1); while (acc >= 1 / S.HZ && mode === 'play' && freeze <= 0 && !scene) { acc -= 1 / S.HZ; tick(); } if (mode === 'play') { const k = S.phase(sim); if (k === 'write' && (chalkT += d) > 0.13) { chalkT = 0; FX.chalk(); } if (k === 'tell' && (beatT -= d) <= 0) { beatT = 0.42 - 0.2 * danger(); FX.beat(); } } } }
  draw(); requestAnimationFrame(loop);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); down = null; inp.hold = false; });
window.__tj = () => ({ mode, sim, plan, board, foes, waiting, lesson, scene, taste, d: danger(), phase: sim && S.phase(sim) });
window.__tj.show = (id) => { const q = [...SCENES, ...FINALS].find((x) => x[0] === id); scene = { id, s: q[1], t: now, d: 2.5, h: 14 }; crash = laugh = now; }; // 장면 확인용
Promise.all([img.decode().catch(() => 0), document.fonts.load('700 12px UI', '몰래딴짓')]).then(() => requestAnimationFrame(loop));
