/** 헤드리스 시뮬레이션: npm run sim -- [판수=300]. 봇별 결과 분포·1판 길이·공정성 지표 출력 */
import { BOT_KINDS, playBot } from '../src/core/bots';
import { DEFAULT_PARAMS } from '../src/core/params';

const N = Number(process.argv[2] ?? 300);
const d = DEFAULT_PARAMS.desk;
console.log(`[sim] 봇별 ${N}판 (시드 1..${N}, 고정 dt 1/60) 행위자: ${[...d.glance.map((g) => g.id), d.director?.id, ...d.noise.map((n) => n.id)].filter(Boolean).join(', ')}`);
let minLead = Infinity;
for (const kind of BOT_KINDS) {
  const oc: Record<string, number> = {};
  let work = 0, pack = 0, caught = 0, spotted = 0, stars = 0, len = 0, runT = 0, runN = 0;
  for (let s = 1; s <= N; s++) {
    const { result: r, log } = playBot(s, kind);
    oc[r.outcome] = (oc[r.outcome] ?? 0) + 1;
    work += r.work; pack += r.pack; caught += r.caughtCount; spotted += r.spottedCount; stars += r.stars;
    const deskT = log.find((e) => e.type === 'desk_end')?.t ?? 0;
    // 1판 길이 = 인트로 + 근무 + 질주 + 결과(gdd §2)
    len += 2 + deskT + r.runTime + 3;
    if (r.runTime > 0) { runT += r.runTime; runN++; }
    for (const e of log) if (e.type === 'caught' || e.type === 'spotted') minLead = Math.min(minLead, e.warnLead);
  }
  const pct = (k: string) => `${(((oc[k] ?? 0) / N) * 100).toFixed(0)}%`;
  console.log(`  ${kind.padEnd(8)} 성공 ${pct('escaped')} 근무실패 ${pct('overtime_desk')} 질주들킴 ${pct('caught_run')} 놓침 ${pct('timeout_run')} | 업무 ${(work / N).toFixed(0)} 짐 ${(pack / N).toFixed(0)} 들킴 ${(caught / N).toFixed(2)} 질주발각 ${(spotted / N).toFixed(2)} 별 ${(stars / N).toFixed(2)} | 1판 ${(len / N).toFixed(1)}초 질주 ${(runT / Math.max(1, runN)).toFixed(1)}초`);
}
console.log(`[sim] 판정 시 최소 예고 선행시간 ${minLead === Infinity ? '판정 없음' : minLead.toFixed(3) + '초'} (기준 ≥ ${d.minTellSec}초)`);
