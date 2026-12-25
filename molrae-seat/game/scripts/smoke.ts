/** 스모크: 결정론·공정성(gdd §5 F1·F2·F4·F5·F8)·불변식. 실패 시 exit 1. 인자: 봇별 판수(기본 60) */
import { BOT_KINDS, logHash, playBot } from '../src/core/bots';
import { DEFAULT_PARAMS, validateParams } from '../src/core/params';

const N = Number(process.argv[2] ?? 60);
const P = DEFAULT_PARAMS;
const d = P.desk;
let fail = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { fail++; if (fail <= 20) console.error('  실패: ' + msg); } };

check(validateParams(P).length === 0, 'params 검증: ' + validateParams(P).join(','));
const threats = new Set([...d.glance.map((g) => g.id), ...(d.director ? [d.director.id] : [])]);
let rounds = 0, judged = 0, starts = 0, fakes = 0;
for (const kind of BOT_KINDS) {
  for (let s = 1; s <= N; s++) {
    const a = playBot(s, kind), b = playBot(s, kind);
    rounds++;
    const tag = `${kind} seed=${s}`;
    check(logHash(a.log) === logHash(b.log) && JSON.stringify(a.result) === JSON.stringify(b.result), `결정론 ${tag}`);
    const r = a.result;
    check([r.work, r.pack, r.suspicion].every((v) => v >= 0 && v <= 100), `게이지 범위 ${tag}`);
    let holder: string | null = null, releasedAt = -1e9;
    const consec = new Map<string, number>();
    for (const e of a.log) {
      if (e.type === 'tell' && threats.has(e.actor)) {
        starts++;
        check(holder === null, `F4 예고 겹침 ${tag} t=${e.t.toFixed(2)} ${holder}+${e.actor}`);
        check(e.t - releasedAt >= d.tokenGapSec - 1e-6, `F4 간격 ${(e.t - releasedAt).toFixed(2)} < ${d.tokenGapSec} ${tag}`);
        holder = e.actor;
      }
      if ((e.type === 'leave' || e.type === 'fake') && threats.has(e.actor) && holder === e.actor) {
        holder = null; releasedAt = e.t;
        if (e.type === 'fake') { fakes++; const c = (consec.get(e.actor) ?? 0) + 1; consec.set(e.actor, c); check(c <= d.maxConsecutiveFakes, `F5 연속 페이크 ${c} ${tag}`); }
        else consec.set(e.actor, 0);
      }
      if (e.type === 'caught') {
        judged++;
        check(e.warnLead >= d.minTellSec - 1e-9, `F1 예고 ${e.warnLead.toFixed(3)} < ${d.minTellSec} ${tag}`);
        if (d.director && e.actor === d.director.id) check(e.warnLead >= d.minTellBackSec - 1e-9, `F2 뒤쪽 예고 ${e.warnLead.toFixed(3)} ${tag}`);
        check(e.view !== 'front', `정면(위장)인데 들킴 ${tag}`);
        check(holder === e.actor, `토큰 없는 판정 ${tag}`);
      }
      if (e.type === 'spotted') { judged++; check(e.warnLead >= P.run.minWarnSec - 1e-9, `질주 예고 미달 ${tag}`); }
    }
    const deskEnd = a.log.find((e) => e.type === 'desk_end');
    check(!!deskEnd && deskEnd.t <= d.roundSec + 1e-6, `근무 구간 ${d.roundSec}초 이내 종료 ${tag}`);
    if (kind === 'front' || kind === 'perfect') check(r.caughtCount === 0, `F8 피할 수 없는 들킴(${kind}) ${tag}`);
  }
}
const fr = fakes / Math.max(1, starts);
check(fr <= d.fakeCapGlobal + 1e-9, `F5 판 전체 페이크 비율 ${fr.toFixed(3)} > ${d.fakeCapGlobal}`);
check(new Set([1, 2, 3].map((s) => logHash(playBot(s, 'perfect').log))).size === 3, '다른 시드인데 같은 하루');
console.log(`[smoke] ${rounds}판, 판정 ${judged}건, 위협 예고 ${starts}건(페이크 ${(fr * 100).toFixed(1)}%) 검사 → ${fail === 0 ? '통과' : `실패 ${fail}건`}`);
process.exit(fail === 0 ? 0 : 1);
