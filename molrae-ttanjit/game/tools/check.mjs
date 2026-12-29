import * as S from '../src/sim.js';
let bad = 0; const row = [];
for (const [name, sk] of [['처음 하는 사람', 0.1], ['보통', 0.5], ['잘하는 사람', 0.95]]) for (const lv of [0, 3]) {
  let pass = 0, out = 0, sum = 0, bytes = 0, burst = 0; const N = 400, all = [];
  for (let i = 0; i < N; i++) {
    const p = S.plan(1000 + i, lv), b = S.bot(p, i * 7 + 1, sk), again = S.replay(S.plan(1000 + i, lv), b.log);
    if (again.page !== b.end.page || again.risk !== b.end.risk || again.n !== b.end.n) bad++;
    const v = S.score(b.end); all.push(v); sum += v; out += b.end.out; pass += v >= S.GOAL && !b.end.out; bytes += JSON.stringify(b.log).length;
  }
  all.sort((a, b) => a - b); row.push(`${name} 단계${lv}: 성공 ${(pass / 4).toFixed(0)}% 들킴 ${(out / 4).toFixed(0)}% 쪽수 ${all[40]}~${all[200]}~${all[360]} 기록 ${(bytes / N).toFixed(0)}B`);
}
// 꾹 누르기만 / 아무것도 안 함
for (const [n, f] of [['계속 누르기', () => ({ hold: true })], ['가만히', () => ({ hold: false })]]) { let ok = 0, sum = 0; for (let i = 0; i < 200; i++) { const s = S.create(S.plan(i)); while (!s.over) S.step(s, f()); sum += s.page; ok += !s.out && s.page >= S.GOAL; } row.push(`${n}: 성공 ${ok / 2}% 평균 ${(sum / 200).toFixed(1)}쪽`); }
let noq = 0, np = 0; for (let i = 0; i < 1000; i++) { const p = S.plan(i, i % 5); if (!p.quiz || p.quiz.b > S.DUR) noq++; if (p.pass.length !== 2) np++; }
console.log(row.join('\n')); console.log('다시 돌리기 불일치', bad, '| 발표 없는 판', noq, '| 쪽지 2번 아닌 판', np, '/1000');
const t0 = performance.now(), p = S.plan(5), b = S.bot(p, 3, .5); for (let i = 0; i < 200; i++) S.replay(p, b.log); console.log('서버 확인 1판', ((performance.now() - t0) / 200).toFixed(2), 'ms');
