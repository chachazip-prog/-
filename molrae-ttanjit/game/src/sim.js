import { FEEL, ITEMS, TEACHERS, EVENTS, ASKS, CONDS } from './pieces.js';
// 규칙 v2(탑 쌓기). 화면·시계와 무관: 같은 씨앗 + 같은 입력 = 같은 결과. 서버가 이 파일로 기록을 다시 돌려 점수를 확인한다.
// 꾹 = 탑이 점점 빨리 높아짐 / 떼기 = 책상에 숨겨 내 점수 / 쌓는 중에 선생님이 돌아보면 무너짐(하트 -1)
export const HZ = 30, HEARTS = 3;
export const SEATS = [[32, 95], [90, 95], [148, 95], [32, 138], [90, 138], [148, 138], [32, 181], null, [148, 181]];
export const ME = 4;
export const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const LINES = ['오늘은 31일', '물은 100도에서 끓어요', '지구는 둥글어요', '7 × 8 = 56', '숙제는 24쪽까지', '가장 큰 행성은 목성', '봄 여름 가을 겨울', '12 × 12 = 144', '달은 지구를 돌아요', '내일 준비물은 색종이', '삼각형은 180도', '바람이 불면 시원해요', '급식은 카레', '한글은 세종대왕'];
/** 미션 m = {i:번호, c:[물건,선생님,사건,부탁,조건], goal:[별1,별2,별3]}. 번호가 씨앗이자 난이도 */
export const hardOf = (i) => Math.min(1, 0.15 + 0.85 * Math.pow(i / 3000, 0.45)) * (i < 20 ? 0.4 + i * 0.03 : 1);
export function plan(m) {
  const { i, c } = m, r = rng(9000 + i * 17), u = (a, b) => a + (b - a) * r(), hard = hardOf(i), solo = i === 0;
  const item = FEEL[ITEMS[c[0]][1]], te = TEACHERS[c[1]], ev = EVENTS[c[2]] || {}, ask = ASKS[c[3]] || { k: 0 }, co = CONDS[c[4]] || {};
  const N = solo ? 4 : Math.max(3, (co.N || 6) + (te.more || 0)), seg = [], notes = []; let t = 0, last = -1;
  const at = ev.last ? N - 1 : 1 + Math.floor(r() * Math.max(1, N - 2)), hit = (n) => ev.all || (n >= at && n < at + (ev.span || 1));
  const slots = [...Array(N - 1).keys()].map((n) => n + 1).filter((n) => n !== at || N < 5); while (slots.length > ask.k) slots.splice(Math.floor(r() * slots.length), 1);
  const add = (k, d, o = {}) => { seg.push({ k, a: t, b: t + d, ...o }); t += d; };
  const who = SEATS.map((s, q) => (s && q !== ME ? q : -1)).filter((q) => q >= 0);
  for (let n = 0; n < N; n++) {
    let li; do li = Math.floor(r() * LINES.length); while (li === last); last = li; const e = hit(n) ? ev : {}, o = { li, n, ev: n === at && !!ev.n && !ev.all, dim: !!(e.dark && ev.span), dark: !!(e.dark || co.dark), grow: e.grow || 1 };
    const full = solo ? 3.6 : (te.same ? 3.6 : u(2.7, 4.8 - 0.7 * hard)) * (te.w || 1) * (e.w || 1);
    const tell = () => solo ? 1.15 : Math.max(0.5, (u(0.78, 1.2) - 0.2 * hard) * (te.tell || 1) * (e.tell || 1) * (co.tell || 1)), look = () => u(0.8, 1.2) * (te.look || 1) * (e.look || 1);
    const snap = !!e.snap || (n > 0 && r() < (te.snap || 0)), fake = !snap && (!!e.fake || (n > 0 && r() < (te.fake || 0))), cut = snap ? u(0.45, 0.75) : 1;
    if (slots.includes(n)) notes.push({ a: t + 0.4, b: t + 0.4 + Math.max(1.1, (full * cut - 0.1) * (ask.win || 1)), to: who[Math.floor(r() * 7)] });
    add('write', full * cut, { ...o, p0: 0, p1: cut });
    if (fake) { add('tell', u(0.45, 0.7), { ...o, fake: true, p1: 1 }); add('write', u(1.1, 1.8), { ...o, p0: 1, p1: 1, more: true }); }
    add('tell', tell(), { ...o, p1: cut, snap }); add('look', look(), o);
    if (e.twice || (n > 0 && r() < (te.twice || 0))) { add('write', u(0.7, 1), { ...o, p0: 1, p1: 1, more: true }); add('tell', 0.75, { ...o, p1: 1 }); add('look', 0.8, o); }
  }
  if (ask.relay && notes[0]) { const q = notes[0], o = who.filter((w) => w !== q.to); q.b += 0.4; q.next = o[Math.floor(r() * o.length)]; }
  return { m, seg, notes, N, end: t + 0.3, item, ease: te.ease || 1, gift: ask.gift || 8, floors: !!ask.floors, hearts: co.hearts || HEARTS, banks: co.banks || 0 };
}
export const create = (p) => ({ p, n: 0, t: 0, i: 0, h: 0, up: 0, hold: false, block: false, bank: 0, hearts: p.hearts, streak: 0, best: 0, near: 0, hides: 0, chain: 0, note: null, q: p.notes.slice(), over: false, out: false, ev: [], last: 0 });
/** 고개를 얼마나 돌렸나 0~1. 속임수는 절반까지만 돌린다(자세히 보면 구별됨) */
export const RED = 0.5;
export const turn = (s) => { const c = cur(s); return c.k === 'tell' ? Math.pow(Math.min(1, (s.t - c.a) / (c.b - c.a)), s.p.ease) * (c.fake ? 0.45 : 1) : 0; };
/** 실제로 붙은 층(덩어리 물건은 5층 단위) */
export const floors = (s) => { const l = s.p.item.lump || 1; return Math.floor(s.h / l) * l; };
/** 지금 떼면 받는 층 */
export const worth = (s) => { const d = turn(s), g = s.p.item.greed; return Math.ceil(floors(s) * (d > 0.84 ? 2 : d > 0.6 ? 1.5 : g ? 0.5 : 1)); };
export const cur = (s) => s.p.seg[Math.min(s.i, s.p.seg.length - 1)];
export const phase = (s) => cur(s).k;
/** 입력 {hold, to?} */
export function step(s, x) {
  s.ev.length = 0; if (s.over) return s; const dt = 1 / HZ, p = s.p; s.n++; s.t = s.n * dt;
  while (s.i < p.seg.length - 1 && p.seg[s.i].b <= s.t) s.i++;
  const c = cur(s), k = c.k; if (c !== s.pc) { s.pc = c; s.ev.push(k); }
  let hold = !!x.hold; if (!hold) s.block = false; if (s.block) hold = false;
  const it = p.item; if (p.banks && s.hides >= p.banks) hold = false;
  if (hold && k !== 'look') {
    if (!s.hold) s.ev.push('open'); s.up += dt; const o = floors(s);
    s.h += dt * (it.base + it.acc * s.up) * (k === 'tell' ? 1.9 : 1) * c.grow * (it.combo ? 1 + Math.min(1.2, s.chain * it.combo) : 1); if (floors(s) !== o) s.ev.push('floor');
    if (it.cap && s.h >= it.cap) { s.last = Math.floor(s.h); s.h = s.up = 0; s.block = true; hold = false; s.chain = s.streak = 0; s.ev.push('topple'); }
  } else if (hold) { // 들킴: 쌓던 탑이 무너짐
    if (s.h > 0 || !s.hold) { const f = floors(s); s.kept = Math.floor(f * (it.keep || 0)); s.bank += s.kept; s.last = f - s.kept; s.h = s.up = 0; s.hearts--; s.streak = s.chain = 0; s.block = true; s.ev.push('crash'); } hold = false;
  } else if (s.hold && s.h > 0) { // 숨기기 성공
    const d = turn(s), near = d > 0.6; s.last = worth(s); s.max = d > 0.84; // 간발의 차 1.5배, 마지막 순간 2배
    if (s.last) { s.bank += s.last; s.hides++; s.chain++; if (near) { s.near++; s.streak++; } else if (k !== 'tell') s.streak = 0; s.best = Math.max(s.best, s.last); s.ev.push(near ? 'near' : 'hide'); }
    s.h = s.up = 0;
  }
  s.hold = hold;
  const q = s.q[0]; if (q && s.t >= q.a && !s.note) { s.note = q; s.ev.push('note'); }
  if (s.note) {
    if (x.to !== undefined && k !== 'look') {
      if (x.to === q.to) {
        if (!p.floors && s.hearts < p.hearts) { s.hearts++; s.ev.push('heart'); } else { s.bank += p.gift; s.ev.push('gift'); }
        s.gave = q.to; s.note = null; s.q.shift(); if (q.next !== undefined) s.q.unshift({ a: s.t, b: s.t + 3.2, to: q.next });
      } else s.ev.push('wrong');
    }
    if (s.note && s.t >= q.b) { s.note = null; s.q.shift(); }
  }
  if (s.hearts <= 0) { s.over = s.out = true; s.ev.push('out'); } else if (s.t >= p.end) { s.over = true; s.ev.push('bell'); }
  return s;
}
export const stars = (s) => (s.out ? 0 : s.p.m.goal.filter((g) => s.bank >= g).length);
export const won = (s) => !s.out && s.bank >= s.p.m.goal[0];
export function recorder() { const log = []; let h = false; return { log, put(n, x) { if (!!x.hold !== h) { h = !!x.hold; log.push([n, 0, +h]); } if (x.to !== undefined) log.push([n, 1, x.to]); } }; }
export function player(log) { let i = 0, h = false; return (n) => { const x = {}; while (i < log.length && log[i][0] <= n) { const [, k, v] = log[i++]; if (k === 0) h = !!v; else x.to = v; } x.hold = h; return x; }; }
export function replay(p, log) { const s = create(p), f = player(log); while (!s.over) step(s, f(s.n + 1)); return s; }
/** 연습 친구(컴퓨터). skill 0~1: 반응 속도와 욕심 */
export function bot(p, seed, skill) {
  const r = rng(seed), s = create(p), rec = recorder(); let seg = null, wait = 0, rel = 0, nd = 0, lim = p.item.cap ? p.item.cap - 3 : 0;
  while (!s.over) {
    const nx = s.p.seg[Math.min(s.i, p.seg.length - 1)], x = { hold: false };
    if (nx !== seg) { seg = nx; if (nx.k === 'write') wait = 0.15 + r() * (0.7 - 0.5 * skill); if (nx.k === 'tell') rel = (nx.b - nx.a) * (0.42 + 0.33 * skill) + (r() - 0.4) * (0.75 - 0.62 * skill); lim = p.item.cap ? p.item.cap - 0.6 - r() * (5 - 3.6 * skill) : 0; }
    if (nx.k === 'write') { wait -= 1 / HZ; x.hold = wait <= 0; } else if (nx.k === 'tell') { rel -= 1 / HZ; x.hold = s.hold && rel > 0; } else x.hold = s.hold && rel > 0 && (rel -= 1 / HZ) > 0;
    if (s.note && nx.k === 'write') { if (!nd) nd = 1 + r() * (2 - skill); nd -= 1 / HZ; if (nd < 0.2) x.hold = false; if (nd <= 0) { x.to = s.note.to; nd = 0; } } else nd = 0;
    if (lim && s.h >= lim) { x.hold = false; wait = 0.2 + r() * 0.35 * (1.3 - skill); if (nx.k === 'tell') rel = 0; }
    if (p.banks && nx.k === 'write' && p.N - nx.n > p.banks - s.hides && nx.b - nx.a < 3.3 - skill * 0.4) x.hold = false;
    rec.put(s.n + 1, x); step(s, x);
  }
  return { log: rec.log, end: s };
}
