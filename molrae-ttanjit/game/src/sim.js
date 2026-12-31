// 규칙 v2(탑 쌓기). 화면·시계와 무관: 같은 씨앗 + 같은 입력 = 같은 결과. 서버가 이 파일로 기록을 다시 돌려 점수를 확인한다.
// 꾹 = 탑이 점점 빨리 높아짐 / 떼기 = 책상에 숨겨 내 점수 / 쌓는 중에 선생님이 돌아보면 무너짐(하트 -1)
export const HZ = 30, HEARTS = 3;
export const SEATS = [[32, 95], [90, 95], [148, 95], [32, 138], [90, 138], [148, 138], [32, 181], null, [148, 181]];
export const ME = 4;
export const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const LINES = ['오늘은 31일', '물은 100도에서 끓어요', '지구는 둥글어요', '7 × 8 = 56', '숙제는 24쪽까지', '가장 큰 행성은 목성', '봄 여름 가을 겨울', '12 × 12 = 144', '달은 지구를 돌아요', '내일 준비물은 색종이', '삼각형은 180도', '바람이 불면 시원해요', '급식은 카레', '한글은 세종대왕'];
/** 교시마다 새 규칙은 하나씩만 */
export const RULES = { fake: 4, snap: 5, note: 6, twice: 7 };
export const goal = (l) => (l === 1 ? 25 : Math.min(100, 50 + l * 5));
export function plan(seed, l = 1) {
  const r = rng(seed), u = (a, b) => a + (b - a) * r(), hard = Math.min(1, (l - 1) / 9), N = l === 1 ? 4 : 6, seg = [], notes = [];
  const forced = l >= RULES.fake && l <= RULES.twice ? 1 + Math.floor(r() * 2) : -1; let t = 0, last = -1;
  const add = (k, d, o = {}) => { seg.push({ k, a: t, b: t + d, ...o }); t += d; };
  for (let n = 0; n < N; n++) {
    let li; do li = Math.floor(r() * LINES.length); while (li === last); last = li;
    const full = l === 1 ? 3.6 : u(2.6, 4.8 - 0.8 * hard), tell = () => l === 1 ? 1.15 : u(0.74, 1.2) - 0.2 * hard, f = n === forced;
    const snap = (l === RULES.snap && f) || (l > RULES.snap && n > 0 && r() < 0.25), fake = !snap && ((l === RULES.fake && f) || (l > RULES.fake && n > 0 && r() < 0.28)), cut = snap ? u(0.45, 0.75) : 1;
    if ((l === RULES.note && f) || (l > RULES.note && n > 0 && !notes.length && r() < 0.35)) { const o = SEATS.map((s, i) => (s && i !== ME ? i : -1)).filter((i) => i >= 0); notes.push({ a: t + 0.4, b: t + full * cut + 0.3, to: o[Math.floor(r() * 7)] }); }
    add('write', full * cut, { li, n, p0: 0, p1: cut });
    if (fake) { add('tell', u(0.45, 0.7), { fake: true, li, p1: 1 }); add('write', u(1.1, 1.8), { li, n, p0: 1, p1: 1, more: true }); }
    add('tell', tell(), { li, p1: cut, snap }); add('look', u(0.8, 1.25), { li });
    if ((l === RULES.twice && f) || (l > RULES.twice && r() < 0.2)) { add('write', u(0.7, 1), { li, n, p0: 1, p1: 1, more: true }); add('tell', 0.75, { li, p1: 1 }); add('look', 0.8, { li }); }
  }
  return { seed, l, seg, notes, N, end: t + 0.3 };
}
export const create = (p) => ({ p, n: 0, t: 0, i: 0, h: 0, up: 0, hold: false, block: false, bank: 0, hearts: HEARTS, streak: 0, best: 0, near: 0, ni: 0, note: null, over: false, out: false, prev: 'write', ev: [], last: 0 });
/** 고개를 얼마나 돌렸나 0~1. 속임수는 절반까지만 돌린다(자세히 보면 구별됨) */
export const RED = 0.5;
export const turn = (s) => { const c = cur(s); return c.k === 'tell' ? Math.min(1, (s.t - c.a) / (c.b - c.a)) * (c.fake ? 0.45 : 1) : 0; };
export const cur = (s) => s.p.seg[Math.min(s.i, s.p.seg.length - 1)];
export const phase = (s) => cur(s).k;
/** 입력 {hold, to?} */
export function step(s, x) {
  s.ev.length = 0; if (s.over) return s; const dt = 1 / HZ, p = s.p; s.n++; s.t = s.n * dt;
  while (s.i < p.seg.length - 1 && p.seg[s.i].b <= s.t) s.i++;
  const c = cur(s), k = c.k; if (c !== s.pc) { s.pc = c; s.ev.push(k); }
  let hold = !!x.hold; if (!hold) s.block = false; if (s.block) hold = false;
  if (hold && k !== 'look') {
    if (!s.hold) s.ev.push('open'); s.up += dt; const o = Math.floor(s.h);
    s.h += dt * (1.6 + 1.05 * s.up) * (k === 'tell' ? 1.9 : 1); if (Math.floor(s.h) !== o) s.ev.push('floor');
  } else if (hold) { // 들킴: 쌓던 탑이 무너짐
    if (s.h > 0 || !s.hold) { s.last = Math.floor(s.h); s.h = s.up = 0; s.hearts--; s.streak = 0; s.block = true; s.ev.push('crash'); } hold = false;
  } else if (s.hold && s.h > 0) { // 숨기기 성공
    const d = turn(s), near = d > 0.6, max = d > 0.84; s.last = Math.ceil(Math.floor(s.h) * (max ? 2 : near ? 1.5 : 1)); s.max = max; // 간발의 차 1.5배, 마지막 순간 2배
    s.bank += s.last; if (near) { s.near++; s.streak++; } else if (k !== 'tell') s.streak = 0;
    s.best = Math.max(s.best, s.last); s.h = s.up = 0; s.ev.push(near ? 'near' : 'hide');
  }
  s.hold = hold;
  const q = p.notes[s.ni]; if (q && s.t >= q.a && !s.note) { s.note = q; s.ev.push('note'); }
  if (s.note) {
    if (x.to !== undefined && k !== 'look') { if (x.to === q.to) { if (s.hearts < HEARTS) { s.hearts++; s.ev.push('heart'); } else { s.bank += 8; s.ev.push('gift'); } s.note = null; s.ni++; } else s.ev.push('wrong'); }
    if (s.note && s.t >= q.b) { s.note = null; s.ni++; }
  }
  if (s.hearts <= 0) { s.over = s.out = true; s.ev.push('out'); } else if (s.t >= p.end) { s.over = true; s.ev.push('bell'); }
  return s;
}
export const score = (s) => s.bank;
export const won = (s) => !s.out && s.bank >= goal(s.p.l);
export function recorder() { const log = []; let h = false; return { log, put(n, x) { if (!!x.hold !== h) { h = !!x.hold; log.push([n, 0, +h]); } if (x.to !== undefined) log.push([n, 1, x.to]); } }; }
export function player(log) { let i = 0, h = false; return (n) => { const x = {}; while (i < log.length && log[i][0] <= n) { const [, k, v] = log[i++]; if (k === 0) h = !!v; else x.to = v; } x.hold = h; return x; }; }
export function replay(p, log) { const s = create(p), f = player(log); while (!s.over) step(s, f(s.n + 1)); return s; }
/** 연습 친구(컴퓨터). skill 0~1: 반응 속도와 욕심 */
export function bot(p, seed, skill) {
  const r = rng(seed), s = create(p), rec = recorder(); let seg = null, wait = 0, rel = 0, nd = 0;
  while (!s.over) {
    const nx = s.p.seg[Math.min(s.i, p.seg.length - 1)], x = { hold: false };
    if (nx !== seg) { seg = nx; if (nx.k === 'write') wait = 0.15 + r() * (0.7 - 0.5 * skill); if (nx.k === 'tell') rel = (nx.b - nx.a) * (0.42 + 0.33 * skill) + (r() - 0.4) * (0.75 - 0.62 * skill); }
    if (nx.k === 'write') { wait -= 1 / HZ; x.hold = wait <= 0; } else if (nx.k === 'tell') { rel -= 1 / HZ; x.hold = s.hold && rel > 0; } else x.hold = s.hold && rel > 0 && (rel -= 1 / HZ) > 0;
    if (s.note && nx.k === 'write') { if (!nd) nd = 1 + r() * (2 - skill); nd -= 1 / HZ; if (nd < 0.2) x.hold = false; if (nd <= 0) { x.to = s.note.to; nd = 0; } } else nd = 0;
    rec.put(s.n + 1, x); step(s, x);
  }
  return { log: rec.log, end: s };
}
