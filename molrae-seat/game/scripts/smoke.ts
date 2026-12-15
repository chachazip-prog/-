/** 스모크: 결정론·공정성·불변식. 실패 시 exit 1 */
import { BOT_KINDS, logHash, playBot } from '../src/core/bots';
import { DEFAULT_PARAMS, validateParams } from '../src/core/params';

let fail = 0;
const check = (ok: boolean, msg: string) => { if (!ok) { fail++; console.error('  실패: ' + msg); } };

check(validateParams(DEFAULT_PARAMS).length === 0, 'DEFAULT_PARAMS 검증: ' + validateParams(DEFAULT_PARAMS).join(','));
let rounds = 0, judged = 0;
for (const kind of BOT_KINDS) {
  for (let s = 1; s <= 60; s++) {
    const a = playBot(s, kind), b = playBot(s, kind);
    rounds++;
    check(logHash(a.log) === logHash(b.log) && JSON.stringify(a.result) === JSON.stringify(b.result), `결정론 ${kind} seed=${s}`);
    const r = a.result;
    check(r.work >= 0 && r.work <= 100 && r.pack >= 0 && r.pack <= 100 && r.suspicion >= 0 && r.suspicion <= 100, `게이지 범위 ${kind} ${s}`);
    let lastWarn = -1;
    for (const e of a.log) {
      if (e.type === 'boss_warn') lastWarn = e.t;
      if (e.type === 'caught') { judged++; check(e.warnLead >= 0.4 - 1e-9 && lastWarn >= 0 && e.t - lastWarn >= 0.4 - 1e-9, `예고 0.4초 미만 판정 ${kind} ${s} lead=${e.warnLead}`); check(e.view !== 'front', `정면(위장)인데 들킴 ${kind} ${s}`); }
      if (e.type === 'spotted') { judged++; check(e.warnLead >= 0.4 - 1e-9, `질주 예고 0.4초 미만 ${kind} ${s}`); }
    }
    const deskEnd = a.log.find((e) => e.type === 'desk_end');
    check(!!deskEnd && deskEnd.t <= DEFAULT_PARAMS.desk.roundSec + 1e-6, `자리 단계 roundSec 이내 종료 ${kind} ${s}`);
    if (kind === 'front') check(r.caughtCount === 0, `늘 정면인데 들킴 seed=${s}`);
  }
}
check(new Set([1, 2, 3].map((s) => logHash(playBot(s, 'listener').log))).size === 3, '다른 시드인데 같은 하루');
console.log(`[smoke] ${rounds}판, 판정 ${judged}건 검사 → ${fail === 0 ? '통과' : `실패 ${fail}건`}`);
process.exit(fail === 0 ? 0 : 1);
