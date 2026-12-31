// 8명 눈치 대결. 화면·시계와 무관: 같은 씨앗 + 같은 입력 = 같은 결과(서버가 기록을 다시 돌려 확인할 수 있음)
// 8명이 동시에 꾹 → 늦게 뗄수록 높은 점수 → 선생님이 돌아볼 때 누르고 있으면 0점
import { rng } from './sim.js';
export const HZ = 30, N = 8, ROUNDS = 5, ME = 4, RED = 0.5;
// 자리 순서 = 교실 자리 0~8(7은 빈자리). 연습 친구 성격은 말투가 아니라 떼는 방식이 다름
export const SEAT = [0, 1, 2, 3, 4, 5, 6, 8];
export const STYLE = { 0: '조심파', 1: '따라하기파', 2: '강심장', 3: '계산파', 5: '버티기파', 6: '눈치파', 8: '엉뚱파' };
export const LINES = ['오늘은 31일', '지구는 둥글어요', '7 × 8 = 56', '숙제는 24쪽까지', '달은 지구를 돌아요', '삼각형은 180도', '한글은 세종대왕'];
/** 버티는 동안 정해진 순간에 나오는 동작. d = 주어진 시간, from = 몇 번째 대결부터 나오나 */
export const MOVES = { tap: { n: '톡!', d: 1.3, from: 1 }, L: { n: '왼쪽으로 밀기', d: 1.4, from: 1 }, R: { n: '오른쪽으로 밀기', d: 1.4, from: 1 }, U: { n: '위로 밀기', d: 1.4, from: 1 }, tap2: { n: '톡톡!', d: 1.6, from: 1 }, rub: { n: '쓱쓱 문지르기', d: 2, from: 2 }, spin: { n: '빙글 돌리기', d: 2.2, from: 3 } };
/** 교시(장소)마다 번갈아 나오는 선생님 12명. w 쓰는 시간, tell 돌아보는 시간, e 고개 도는 모양(클수록 막판에 휙), fake 속이는 확률 */
export const TEACH = [
  [{ n: '수학 선생님', say: '정직하게 돌아봐요', w: 1, tell: [1.1, 1.5], e: 1, fake: 0 }, { n: '국어 선생님', say: '오래 쓰다가 돌아봐요', w: 1.8, tell: [0.8, 1.2], e: 1, fake: 0.2 }, { n: '담임 선생님', say: '돌아보는 척을 잘해요', w: 0.8, tell: [0.9, 1.3], e: 1, fake: 0.9 }],
  [{ n: '과학 선생님', say: '갑자기 휙 돌아봐요', w: 1, tell: [0.6, 0.85], e: 1.2, fake: 0.2 }, { n: '기술 선생님', say: '천천히 돌다가 휙!', w: 1, tell: [1.4, 1.9], e: 2.2, fake: 0.2 }],
  [{ n: '영양사 선생님', say: '끝난 척하고 더 담아요', w: 0.8, tell: [0.8, 1.3], e: 1, fake: 0.95 }, { n: '조리사 선생님', say: '손이 아주 빨라요', w: 0.4, tell: [0.75, 1.1], e: 1, fake: 0.3 }],
  [{ n: '음악 선생님', say: '한 박자 쉬고 돌아봐요', w: 1, tell: [1, 1.5], e: 1.6, fake: 0.5 }, { n: '미술 선생님', say: '아주 천천히 돌아봐요', w: 1, tell: [2, 2.8], e: 1, fake: 0.1 }],
  [{ n: '경비 아저씨', say: '먼 산을 보다가 휙!', w: 1.7, tell: [0.7, 1.1], e: 1.7, fake: 0.3 }, { n: '체육 선생님', say: '무엇이든 빨라요', w: 0.4, tell: [0.55, 0.8], e: 1, fake: 0.5 }, { n: '교장 선생님', say: '느릿느릿, 자꾸 속여요', w: 1.2, tell: [1.6, 2.4], e: 1.4, fake: 0.95 }],
];
export function plan(seed, r, lv = 1) {
  const q = rng(seed * 31 + r * 977 + 5), seg = [], cues = [], tc = (lv - 1) % TEACH[r].length, T = TEACH[r][tc]; let t = 0; const add = (k, d, o = {}) => { seg.push({ k, a: t, b: t + d, ...o }); t += d; }, u = (a, b) => a + (b - a) * q();
  // 동작 순서: 첫 대결 1교시는 없음 → 2교시 톡 → 3교시 밀기 → 4교시 톡톡 → 5교시 섞기. 그다음 대결부터 모두 섞임
  const swipe = () => ['L', 'R', 'U'][Math.floor(q() * 3)], can = Object.keys(MOVES).filter((k) => MOVES[k].from <= lv), fresh = can.find((k) => MOVES[k].from === lv && lv > 1), any = () => { const k = can[Math.floor(q() * can.length)]; return k === 'L' || k === 'R' || k === 'U' ? swipe() : k; };
  const L = lv === 1 ? [[], ['tap'], [swipe(), swipe()], ['tap2', 'tap'], [swipe(), 'tap2']][r] : [[fresh || any()], [any()], [any(), any()], [fresh || any(), any()], [any(), any(), any()]][r];
  let c = 1; L.forEach((g) => { const d = MOVES[g].d; cues.push({ a: c, b: c + d, g }); c += d + u(0.45, 0.9); });
  add('write', Math.max(c, 2.2) + u(0.6, 2.4) * T.w); for (let i = 0; i < 2; i++) if (q() < T.fake * (i ? 0.45 : 1)) { add('tell', u(0.45, 0.8), { fake: true }); add('write', u(0.9, 2), { more: true }); }
  add('tell', u(...T.tell), { e: T.e }); add('look', 1.2);
  return { seed, r, lv, tc, T, seg, cues, li: Math.floor(q() * LINES.length), look: seg.at(-1).a, mul: r === ROUNDS - 1 ? 2 : 1 };
}
export const cur = (s) => s.p.seg[s.i];
export const turn = (s) => { const c = cur(s); return c.k === 'tell' ? Math.min(1, (s.t - c.a) / (c.b - c.a)) ** (c.e || 1) * (c.fake ? 0.45 : 1) : c.k === 'look' ? 1 : 0; };
const SKILL = { 0: 0.9, 1: 0.75, 2: 0.6, 3: 0.85, 5: 0.5, 6: 0.85, 8: 0.6 };
/** 연습 친구의 이번 판 마음가짐 */
function mind(seat, r) {
  const u = (a, b) => ({ th: a + (b - a) * r() }); // 1을 넘으면 욕심부리다 들킴
  return { 0: { ...u(0.25, 0.95), w: r() < 0.25 ? 0.7 + r() * 0.3 : 1 }, 1: { ...u(0.45, 1.1), copy: 3 + Math.floor(r() * 5), lag: 0.12 + r() * 0.3 }, 2: u(0.5, 1.14), 3: u(0.42, 0.98), 5: u(0.62, 1.32), 6: { ...u(0.3, 1.04), shy: r() < 0.3 }, 8: r() < 0.2 ? { w: r(), th: 0.5 } : u(0.3, 1.3) }[seat];
}
export function create(p) {
  const r = rng(p.seed * 77 + p.r * 13 + 1); return { p, rnd: rng(p.seed * 5 + p.r + 99), n: 0, t: 0, i: 0, over: false, ev: [], solo: 0, k: SEAT.map((seat) => ({ seat, on: true, m: seat === ME ? null : mind(seat, r), out: -1, caught: false, bon: 0, cd: -1 })) };
}
export const left = (s) => s.k.filter((q) => q.on).length;
/** 지금 떼면 몇 등인가 = 아직 누르고 있는 사람 수 */
export const now = (s) => left(s);
export const bonus = (s) => Math.min(5, Math.floor(s.solo / 0.35));
export const height = (s, q) => (q.on ? s.t : q.out / HZ) * 2.2;
/** 지금 해야 하는 동작(없으면 undefined) */
export const cue = (s) => s.p.cues.find((c) => s.t >= c.a && s.t < c.b);
/** 동작 중과 그 뒤 0.6초는 손을 떼도 뗀 것으로 치지 않음 */
export const safe = (s) => s.p.cues.some((c) => s.t >= c.a && s.t < c.b + 0.6);
/** 입력 {hold, act?: 동작 이름} */
export function step(s, x) {
  const hold = !!x.hold;
  s.ev.length = 0; if (s.over) return s; const dt = 1 / HZ, p = s.p; s.n++; s.t = s.n * dt; while (s.i < p.seg.length - 1 && p.seg[s.i].b <= s.t) { s.i++; s.ev.push([cur(s).k]); }
  const c = cur(s), tn = turn(s), gone = N - left(s), first = p.seg[0];
  if (c.k === 'look') { for (const q of s.k) if (q.on) { q.on = false; q.caught = true; s.ev.push(['caught', q.seat]); } s.over = true; return settle(s); }
  const cu = cue(s); if (cu !== s.cu) { if (s.cu) for (const q of s.k) if (q.on && !q.did) s.ev.push(['miss', q.seat]); s.cu = cu; if (cu) { s.ev.push(['cue', cu.g]); for (const q of s.k) { q.did = false; if (q.m) q.when = s.rnd() < SKILL[q.seat] ? cu.a + (0.3 + s.rnd() * 0.6) * (cu.b - cu.a) : 99; } } }
  if (cu) for (const q of s.k) if (q.on && !q.did && (q.m ? s.t >= q.when : x.act === cu.g)) { q.did = true; q.bon++; s.ev.push(['good', q.seat]); }
  const go = []; for (const q of s.k) { if (!q.on) continue; const m = q.m; let off = false;
    if (!m) off = !hold && !safe(s); else {
      if (m.w !== undefined && m.w < 1 && s.t > first.b * m.w && !cu) off = true; if (tn >= m.th || (m.shy && c.k === 'tell' && tn > m.th * 0.7)) off = true;
      if (m.copy && !cu && gone >= m.copy) { if (q.cd < 0) q.cd = m.lag; q.cd -= dt; if (q.cd <= 0) off = true; }
      if (left(s) === 1 && s.solo > 0.25 + (m.th || 0.5) * 0.9 && tn > 0.1) off = true;
    } if (off) go.push(q); }
  const rank = left(s); for (const q of go) { q.on = false; q.out = s.n; q.at = rank; q.plus = rank === 1 ? bonus(s) : 0; s.ev.push(['off', q.seat, rank]); }
  if (left(s) === 1) { const b = bonus(s); s.solo += dt; if (s.solo === dt) s.ev.push(['solo', s.k.find((q) => q.on).seat]); if (bonus(s) > b) s.ev.push(['plus']); }
  if (!left(s)) { s.over = true; settle(s); } return s;
}
/** 마지막 등수: 안 들킨 사람 중 늦게 뗀 순서. 동시에 뗐으면 같은 등수. 들키면 0점 */
function settle(s) { for (const q of s.k) { q.rank = q.caught ? N : 1 + s.k.filter((o) => !o.caught && o.out > q.out).length; q.pt = q.caught ? 0 : (9 - q.rank + (q.plus || 0) + q.bon) * s.p.mul; } s.ev.push(['end']); return s; }
/** 기록 = [[번호, 누름 0/1 또는 동작 이름], …] */
export function recorder() { const log = []; let h = false; return { log, put(n, x) { if (!!x.hold !== h) { h = !!x.hold; log.push([n, +h]); } if (x.act) log.push([n, x.act]); } }; }
export function replay(p, log) { const s = create(p); let i = 0, h = false; while (!s.over) { const x = {}; while (i < log.length && log[i][0] <= s.n + 1) { const v = log[i++][1]; if (typeof v === 'number') h = !!v; else x.act = v; } x.hold = h; step(s, x); } return s; }
