// 미션 3,000개 생성·측정: node design/tools/gen_missions.mjs → data/missions.json, design/missions-3000.csv
// 난이도는 어림 가중치가 아니라 가상 플레이로 잰다. 목표 층수도 그 결과로 정한다.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import * as S from '../../game/src/sim.js';
import { KINDS, ITEMS, TEACHERS, EVENTS, ASKS, CONDS } from '../../game/src/pieces.js';
const N = 3000, K = Object.keys(KINDS), ROOT = new URL('../../', import.meta.url).pathname, V = 60;
const nameOf = (k, j) => { const q = KINDS[k][j]; return q ? q.n || q[0] : '없음'; };
/** 보통 실력(진도에 따라 조금씩 느는 것으로 봄)과 그 미션에서 노리는 성공률 */
export const skillOf = (i) => 0.25 + 0.4 * Math.pow(i / N, 0.5);
export const aim = (i) => { const d = Math.floor(i / 4) % 5; return Math.max(0.55, Math.min(0.97, 0.94 - 0.2 * Math.pow(i / N, 0.6) - [-0.05, 0, 0.02, 0.04, 0.09][d] - (i % 100 === 99 ? 0.06 : 0) + (i < 20 ? 0.04 : 0))); };
if (!isMainThread) {
  parentPort.postMessage(workerData.map(({ i, c }) => {
    const p = S.plan({ i, c, goal: [0] }), run = (sk, o, n) => Array.from({ length: n }, (_, k) => { const e = S.bot(p, i * 131 + k * 7 + o, sk).end; return e.out ? -1 : e.bank; }).sort((a, b) => a - b);
    const a = run(skillOf(i), 1, V), top = run(0.95, 5000, 20), q = (v, x) => v[Math.min(v.length - 1, Math.max(0, Math.floor(v.length * x)))];
    let g1 = Math.floor(Math.max(5, q(a, 1 - aim(i))) / 5) * 5; if (i === 0) g1 = 25;
    const g3 = Math.max(g1 + 10, Math.floor(q(top, 0.4) / 5) * 5), g2 = Math.round((g1 + g3) / 10) * 5, rate = (v, g) => v.filter((x) => x >= g).length / v.length, nw = run(0.05, 9000, 30), idle = S.create(p); while (!idle.over) S.step(idle, { hold: false }); const all = S.create(p); while (!all.over) S.step(all, { hold: true });
    return { i, g: [g1, g2, g3], ok: rate(a, g1), out: a.filter((x) => x < 0).length / V, nov: rate(nw, g1), top: rate(top, g1), t3: rate(top, g3), sec: p.end, tell: Math.min(...p.seg.filter((s) => s.k === 'tell' && !s.fake).map((s) => s.b - s.a)), lazy: idle.bank >= g1 || (!all.out && all.bank >= g1) };
  }));
} else {
  const fits = (i, k, j) => k !== '사건' || !EVENTS[j]?.months || EVENTS[j].months.includes(Math.floor(i / 100) % 10);
  // 첫 주는 손으로 순서를 정함(한 교시에 새것 하나씩)
  const W1 = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [1, 0, 0, 0, 0], [0, 0, 1, 0, 0], [1, 0, 0, 1, 0], [2, 0, 0, 0, 0], [2, 1, 0, 0, 0], [1, 0, 3, 0, 0], [3, 1, 0, 0, 0], [0, 1, 2, 1, 0], [2, 0, 4, 0, 0], [4, 0, 0, 0, 0], [3, 2, 0, 0, 0], [1, 2, 0, 2, 0], [4, 1, 0, 0, 1], [5, 2, 0, 0, 0], [3, 0, 5, 0, 0], [0, 3, 0, 0, 0], [5, 1, 3, 1, 0]];
  const from = {}; K.forEach((k) => { from[k] = KINDS[k].map(() => null); }); W1.forEach((c, i) => c.forEach((j, a) => { from[K[a]][j] ??= i; }));
  const left = K.flatMap((k) => from[k].map((v, j) => [k, j, j / KINDS[k].length]).filter(([, j]) => from[k][j] === null)).sort((a, b) => a[2] - b[2]), taken = new Set();
  left.forEach(([k, j], n) => { let i = Math.round(24 + 2650 * Math.pow((n + 1) / left.length, 1.7) + n * 2); while (taken.has(i) || !fits(i, k, j)) i++; taken.add(i); from[k][j] = i; });
  const debut = {}; K.forEach((k, a) => from[k].forEach((i, j) => { if (i >= 20) debut[i] = [a, j]; }));
  const r = S.rng(20261231), used = new Set(W1.slice(2).map(String)), C = W1.slice();
  for (let i = 20; i < N; i++) {
    const av = K.map((k) => KINDS[k].map((_, j) => j).filter((j) => from[k][j] <= i && fits(i, k, j))), day = Math.floor(i / 4) % 5, spice = Math.min(3, 1 + i / 900 + (day - 2) * 0.35); let best = null;
    for (let n = 0; n < 400; n++) {
      const c = av.map((v, a) => (a < 2 ? v[Math.floor(r() * v.length)] : r() < spice / 3 * 0.75 ? v[Math.floor(r() * v.length)] : 0)); if (debut[i]) c[debut[i][0]] = debut[i][1];
      if (used.has(String(c))) continue; let s = Math.abs(c.slice(2).filter(Boolean).length - spice) * 3;
      // 함께 쓰면 안 되는 조합: 안 보이는 글씨 겹침, 숨기는 횟수 제한 + 혼자 쓰러지는 물건
      const E = EVENTS[c[2]] || {}, D = CONDS[c[4]] || {}, T = TEACHERS[c[1]], F = ITEMS[c[0]][1];
      if ((E.dark && D.dark) || (D.banks && (F === '한계' || F === '연속')) || (D.hearts === 1 && (T.snap || E.snap)) || (D.dark && (T.snap || E.snap)) || (E.dark && T.snap)) continue;
      for (let b = 1; b <= 20; b++) { const p = C[i - b]; if (p[0] === c[0]) s += b === 1 ? 40 : 5 / b; if (ITEMS[p[0]][1] === F) s += b === 1 ? 20 : 2 / b; if (p[1] === c[1]) s += b === 1 ? 14 : 2 / b; if (p[0] === c[0] && p[1] === c[1]) s += 8; for (const a of [2, 3, 4]) if (c[a] && p[a] === c[a]) s += b === 1 ? 14 : 4 / b; }
      if (!best || s < best[0]) best = [s, c];
    }
    C.push(best[1]); used.add(String(best[1]));
  }
  const ms = C.map((c, i) => ({ i, c })), parts = [0, 1, 2].map((q) => ms.filter((m) => m.i % 3 === q));
  const res = (await Promise.all(parts.map((d) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: d }).on('message', ok).on('error', no))))).flat().sort((a, b) => a.i - b.i);
  const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length, pc = (v) => (v * 100).toFixed(0) + '%', band = (f) => [0, 20, 100, 300, 1000, 2000].map((a, q, z) => pc(avg(res.slice(a, z[q + 1] || N).map(f)))).join(' ');
  const dup = (f) => C.slice(1).filter((c, i) => f(c) === f(C[i])).length, combos = K.reduce((a, k) => a * KINDS[k].length, 1), hard = [...res].sort((a, b) => a.ok - b.ok);
  console.log('조각', K.map((k) => `${k} ${KINDS[k].length}`).join(', '), '합', K.reduce((a, k) => a + KINDS[k].length, 0), '조합', combos);
  console.log('같은 미션', N - 2 - new Set(C.slice(2).map(String)).size, '| 바로 앞과 같은 물건', C.slice(20).filter((c, i) => c[0] === C[i + 19][0]).length, '느낌', C.slice(20).filter((c, i) => ITEMS[c[0]][1] === ITEMS[C[i + 19][0]][1]).length, '선생님', C.slice(20).filter((c, i) => c[1] === C[i + 19][1]).length, '(첫 주 제외)');
  console.log('구간(1~20, ~100, ~300, ~1000, ~2000, ~3000)'); console.log(' 보통 성공', band((x) => x.ok), '\n 처음 하는 사람 성공', band((x) => x.nov), '\n 잘하는 사람 성공', band((x) => x.top), '\n 잘하는 사람 별 3개', band((x) => x.t3), '\n 보통 탈락', band((x) => x.out));
  console.log('보통 성공이 45% 아래인 미션', res.filter((x) => x.ok < 0.45).length, '| 잘해도 80% 아래', res.filter((x) => x.top < 0.8).length, '| 가만히/계속 눌러 성공', res.filter((x) => x.lazy).length, '| 가장 짧은 예고', Math.min(...res.map((x) => x.tell)).toFixed(2), '| 길이', Math.min(...res.map((x) => x.sec)).toFixed(0) + '~' + Math.max(...res.map((x) => x.sec)).toFixed(0) + '초, 평균', avg(res.map((x) => x.sec)).toFixed(0));
  console.log('가장 어려운 5개', hard.slice(0, 5).map((x) => `${x.i + 1}(${C[x.i].map((j, a) => nameOf(K[a], j)).join('/')}) ${pc(x.ok)} 목표 ${x.g[0]}`).join(' | '));
  const news = Object.values(from).flat().sort((a, b) => a - b); console.log('새것 최대 간격', Math.max(...news.slice(1).map((v, i) => v - news[i])), '| 첫 100개 안의 새것', news.filter((v) => v < 100).length, '| 계절 안 맞음', C.filter((c, i) => !fits(i, '사건', c[2])).length);
  for (const [a, k] of K.entries()) console.log(` ${k}별 보통 성공:`, KINDS[k].map((_, j) => { const v = res.filter((x) => C[x.i][a] === j); return `${nameOf(k, j)} ${v.length}개 ${pc(avg(v.map((x) => x.ok)))}`; }).join(', '));
  writeFileSync(ROOT + 'data/missions.json', JSON.stringify({ from, m: res.map((x) => [...C[x.i], ...x.g]) }));
  const MO = ['3월 새 학기', '4월 벚꽃', '5월 체육대회', '6월 장마', '7월 방학 전', '9월 개학', '10월 축제', '11월 첫 추위', '12월 첫눈', '2월 마지막 수업'], rows = [['번호', '학년', '달', '주', '요일', '교시', ...K, '쌓는 느낌', '별1 층', '별2 층', '별3 층', '보통 성공률', '처음 하는 사람 성공률', '길이(초)', '처음 나오는 것', '특별']];
  res.forEach((x) => { const i = x.i, c = C[i]; rows.push([i + 1, Math.floor(i / 1000) + 1, MO[Math.floor(i / 100) % 10], Math.floor(i / 20) % 5 + 1, '월화수목금'[Math.floor(i / 4) % 5], i % 4 + 1, ...c.map((j, a) => nameOf(K[a], j)), ITEMS[c[0]][1], ...x.g, pc(x.ok), pc(x.nov), x.sec.toFixed(0), K.flatMap((k, a) => (from[k][c[a]] === i && nameOf(k, c[a]) !== '없음' ? [nameOf(k, c[a])] : [])).join(' '), i % 100 === 99 ? '월말 특별 교시' : '']); });
  writeFileSync(ROOT + 'design/missions-3000.csv', '\ufeff' + rows.map((q) => q.join(',')).join('\r\n') + '\r\n');
}
