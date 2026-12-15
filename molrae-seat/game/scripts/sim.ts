/** 헤드리스 시뮬레이션: npm run sim -- [판수=200]. 봇별 결과 분포·공정성 지표 출력 */
import { BOT_KINDS, playBot } from '../src/core/bots';

const N = Number(process.argv[2] ?? 200);
console.log(`[sim] 봇별 ${N}판 (시드 1..${N}, 고정 dt 1/60)`);
let minLead = Infinity;
for (const kind of BOT_KINDS) {
  const oc: Record<string, number> = {};
  let work = 0, pack = 0, score = 0, caught = 0, spotted = 0;
  for (let s = 1; s <= N; s++) {
    const { result: r, log } = playBot(s, kind);
    oc[r.outcome] = (oc[r.outcome] ?? 0) + 1;
    work += r.work; pack += r.pack; score += r.score; caught += r.caughtCount; spotted += r.spottedCount;
    for (const e of log) if (e.type === 'caught' || e.type === 'spotted') minLead = Math.min(minLead, e.warnLead);
  }
  const pct = (k: string) => `${(((oc[k] ?? 0) / N) * 100).toFixed(0)}%`;
  console.log(`  ${kind.padEnd(9)} 탈출 ${pct('escaped')} 자리실패 ${pct('overtime_desk')} 질주들킴 ${pct('caught_run')} 시간초과 ${pct('timeout_run')} | 평균 업무 ${(work / N).toFixed(0)} 짐 ${(pack / N).toFixed(0)} 들킴 ${(caught / N).toFixed(2)} 질주발각 ${(spotted / N).toFixed(2)} 점수 ${(score / N).toFixed(0)}`);
}
console.log(`[sim] 판정 시 최소 예고 선행시간 ${minLead === Infinity ? '판정 없음' : minLead.toFixed(3) + '초'} (기준 ≥ 0.4초)`);
