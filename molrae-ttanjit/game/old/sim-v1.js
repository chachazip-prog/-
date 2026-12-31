// 규칙(화면·시계와 무관, 같은 씨앗 + 같은 입력 = 언제나 같은 결과). 서버가 이 파일로 기록을 다시 돌려 점수를 확인한다.
export const HZ = 30, DUR = 50, GOAL = 30;
export const SEATS = [[32, 95], [90, 95], [148, 95], [32, 138], [90, 138], [148, 138], [32, 181], null, [148, 181]];
export const ME = 4;
export const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const QUIZ = [['7 × 8 = 56', '7 × 8 은?', '56', '54'], ['삼각형 세 각의 합 = 180도', '삼각형 세 각의 합은?', '180도', '360도'], ['가장 큰 행성 = 목성', '가장 큰 행성은?', '목성', '토성'], ['훈민정음 = 세종', '훈민정음을 만든 왕은?', '세종', '태조'], ['물 = 100도에서 끓음', '물이 끓는 온도는?', '100도', '80도'], ['지구의 위성 = 달', '지구의 위성은?', '달', '해'], ['12 × 12 = 144', '12 × 12 는?', '144', '124'], ['가장 넓은 바다 = 태평양', '가장 넓은 바다는?', '태평양', '대서양']];
/** 선생님 시간표: 모두에게 똑같다 */
export function plan(seed, level = 0) {
  const r = rng(seed), u = (a, b) => a + (b - a) * r(), seg = [], pass = [], tight = Math.min(1, level / 4);
  let t = 0, n = 0, quizAt = u(21, 27), quiz = null; const passAt = [u(9, 13), u(33, 38)];
  while (t < DUR + 3) {
    const w = n === 0 ? 4.6 : u(2 - 0.3 * tight, 4.6 - 0.8 * tight), a = t; t += w; seg.push({ k: 'write', a, b: t });
    if (passAt.length && a > passAt[0] && (w > 2.4 || a > 38) && a < 44) {
      passAt.shift(); const o = SEATS.map((s, i) => (s && i !== ME ? i : -1)).filter((i) => i >= 0), f = o[Math.floor(r() * 7)], c = o.filter((i) => i !== f);
      pass.push({ a: a + 0.3, b: a + 5.2, from: f, to: c[Math.floor(r() * 6)] });
    }
    const tell = u(0.62, 0.8), ask = !quiz && t > quizAt, fake = !ask && n > 2 && r() < 0.2 + 0.1 * tight;
    seg.push({ k: 'tell', a: t, b: t + tell, fake }); t += tell;
    if (ask) { const q = Math.floor(r() * QUIZ.length); quiz = { a: t, b: t + 5, q, flip: r() < 0.5 }; seg.push({ k: 'ask', a: t, b: t + 5 }); t += 5; }
    else if (!fake) { const l = u(0.9, 1.9); seg.push({ k: 'look', a: t, b: t + l }); t += l; }
    n++;
  }
  return { seed, level, seg, pass, quiz };
}
/** 입력: {hold:boolean, to?:자리, ans?:0|1} */
export function create(p) {
  return { p, n: 0, t: 0, page: 0, risk: 0, giggle: 0, run: 0, hold: false, i: 0, burst: null, pass: null, pi: 0, done: 0, quizOk: null, out: false, over: false, prev: 'write', caught: false, ev: [] };
}
export function phase(s) { if (s.burst && s.t < s.burst.b) return s.t < s.burst.a ? 'tell' : 'look'; return s.p.seg[s.i].k; }
export function step(s, x) {
  s.ev.length = 0; if (s.over) return s;
  const dt = 1 / HZ, p = s.p; s.n++; s.t = s.n * dt; while (s.p.seg[s.i].b <= s.t) s.i++;
  if (s.burst && s.t >= s.burst.b) s.burst = null;
  const k = phase(s); if (k !== s.prev) { s.ev.push(k); if (k === 'look' || k === 'ask') s.caught = false; s.prev = k; }
  const hold = !!x.hold; if (hold && !s.hold) s.ev.push('open'); s.hold = hold;
  // 보는 중에 딴짓
  if ((k === 'look' || k === 'ask') && hold) { if (!s.caught) { s.caught = true; s.risk += 0.34; s.ev.push('caught'); } s.risk += 0.3 * dt; }
  if (hold && k !== 'look' && k !== 'ask') {
    s.run += dt; s.page += dt * mult(s); s.giggle += dt / 3.4;
    if (s.giggle >= 1) { s.giggle = 0.35; s.run = 0; s.risk += 0.16; s.burst = { a: s.t + 0.5, b: s.t + 1.7 }; s.ev.push('burst'); }
  } else { s.run = 0; s.giggle = Math.max(0, s.giggle - dt / 1.5); }
  if (!hold) s.risk = Math.max(0, s.risk - 0.018 * dt);
  // 쪽지
  const q = p.pass[s.pi];
  if (q && s.t >= q.a && !s.pass) { s.pass = q; s.ev.push('note'); }
  if (s.pass) {
    if (x.to !== undefined) {
      if (k === 'look' || k === 'ask') { s.risk += 0.3; s.ev.push('passcaught'); }
      else if (x.to === s.pass.to) { s.page += 4; s.risk = Math.max(0, s.risk - 0.12); s.done++; s.ev.push('passok'); s.pass = null; s.pi++; }
      else { s.risk += 0.06; s.ev.push('passno'); }
    }
    if (s.pass && s.t >= q.b) { s.pass = null; s.pi++; s.ev.push('passlate'); }
  }
  // 발표
  if (k === 'ask' && s.quizOk === null && x.ans !== undefined) { s.quizOk = x.ans === (p.quiz.flip ? 1 : 0); if (s.quizOk) { s.page += 4; s.risk = Math.max(0, s.risk - 0.35); } else s.risk += 0.2; s.ev.push(s.quizOk ? 'quizok' : 'quizno'); }
  if (s.quizOk === null && p.quiz && s.t >= p.quiz.b) { s.quizOk = false; s.risk += 0.2; s.ev.push('quizno'); }
  if (s.risk >= 1) { s.risk = 1; s.out = s.over = true; s.ev.push('out'); }
  else if (s.t >= DUR) { s.over = true; s.ev.push('bell'); }
  return s;
}
/** 오래 이어 볼수록 빨라짐(0.6배 → 3배). 욕심의 이유 */
export const mult = (s) => 0.6 + 2.4 * Math.min(1, s.run / 2.8) ** 1.5;
export const score = (s) => Math.floor(s.page);
/** 기록 = 바뀐 순간만 [틱, 종류, 값]. 한 판 약 100~300바이트 */
export function recorder() { const log = []; let h = false; return { log, put(n, x) { if (!!x.hold !== h) { h = !!x.hold; log.push([n, 0, +h]); } if (x.to !== undefined) log.push([n, 1, x.to]); if (x.ans !== undefined) log.push([n, 2, x.ans]); } }; }
export function player(log) { let i = 0, h = false; return (n) => { const x = {}; while (i < log.length && log[i][0] <= n) { const [, k, v] = log[i++]; if (k === 0) h = !!v; else if (k === 1) x.to = v; else x.ans = v; } x.hold = h; return x; }; }
export function replay(p, log) { const s = create(p), f = player(log); while (!s.over) step(s, f(s.n + 1)); return s; }
/** 연습 친구(컴퓨터). skill 0~1 */
export function bot(p, seed, skill) {
  const r = rng(seed), s = create(p), rec = recorder(); let react = 0, limit = 0, rest = 0, wasTell = false, brave = false, pd = -1, qd = -1;
  const redo = () => { react = 0.62 - 0.34 * skill + r() * 0.3 * (1.3 - skill); limit = Math.min(0.985, 0.42 + 0.5 * skill + (r() - 0.3) * 0.34 * (1.25 - skill)); }; redo();
  while (!s.over) {
    const k = phase(s), x = { hold: false }, dt = 1 / HZ;
    const tell = k !== 'write'; if (tell && !wasTell) redo(); wasTell = tell;
    if (tell) react -= dt; if (rest > 0) rest -= dt;
    if (s.giggle > limit) { rest = 0.5 + 0.7 * skill + r() * 0.5; }
    x.hold = rest <= 0 && (!tell || react > 0); if (!tell && s.hold === false && r() > 0.12 + 0.3 * skill && !x.hold) x.hold = false;
    if (s.pass && pd < 0) pd = 0.9 + r() * 1.6 * (1.4 - skill); if (!s.pass) pd = -1; if (pd > 0 && !tell) { pd -= dt; if (pd <= 0) { x.to = r() < 0.65 + 0.33 * skill ? s.pass.to : (s.pass.from); pd = 0.8; x.hold = false; } }
    if (k === 'ask' && s.quizOk === null) { if (qd < 0) qd = 1.2 + r() * 1.5; qd -= dt; if (qd <= 0) { const ok = p.quiz.flip ? 1 : 0; x.ans = r() < 0.6 + 0.38 * skill ? ok : 1 - ok; } }
    rec.put(s.n + 1, x); step(s, x);
  }
  return { log: rec.log, end: s };
}
