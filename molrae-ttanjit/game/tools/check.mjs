// 규칙 점검: 기록을 다시 돌렸을 때 점수가 같은지(서버 확인용)와 조각마다 실제로 다르게 작동하는지
import { readFileSync } from 'node:fs';
import * as S from '../src/sim.js'; import { KINDS, FEEL, ITEMS } from '../src/pieces.js';
const D = JSON.parse(readFileSync(new URL('../../data/missions.json', import.meta.url))), M = D.m.map((m, i) => ({ i, c: m.slice(0, 5), goal: m.slice(5) })); let bad = 0, big = 0, order = 0, notes = 0;
for (const m of M) { const q = S.bot(S.plan(m), m.i + 7, 0.6), a = S.replay(S.plan(m), JSON.parse(JSON.stringify(q.log))); if (a.bank !== q.end.bank || a.n !== q.end.n || a.hearts !== q.end.hearts) bad++; big = Math.max(big, JSON.stringify(q.log).length); if (!(m.goal[0] < m.goal[1] && m.goal[1] <= m.goal[2])) order++; for (const n of S.plan(m).notes) if (S.plan(m).seg.some((s) => s.k === 'look' && s.a < n.b - 0.31 && s.b > n.a)) notes++; }
console.log('미션', M.length, '| 다시 돌리기 불일치', bad, '| 가장 큰 기록', big + 'B', '| 별 순서 오류', order, '| 돌아선 동안 걸친 부탁', notes);
// 같은 시간표에서 조각 하나만 바꿨을 때 결과가 달라지는가
const base = [0, 0, 0, 0, 0], v = (c) => { let o = ''; for (const i of [200, 201, 202]) { const p = S.plan({ i, c, goal: [0] }), e = S.bot(p, 5, 0.6).end; o += `${e.bank},${e.n},${p.seg.map((s) => s.k[0] + s.b.toFixed(2) + s.dark + s.grow).join('')},${p.notes.length},${p.gift},${p.hearts},${p.banks};`; } return o; };
Object.keys(KINDS).forEach((k, a) => { const seen = {}; KINDS[k].forEach((q, j) => { if (a === 0 && j >= Object.keys(FEEL).length) return; const c = base.slice(); c[a] = j; const o = v(c); (seen[o] ??= []).push(q ? q.n || q[0] : '없음'); }); const same = Object.values(seen).filter((x) => x.length > 1); console.log(k, '결과가 똑같은 조각', same.length ? JSON.stringify(same) : '없음'); });
