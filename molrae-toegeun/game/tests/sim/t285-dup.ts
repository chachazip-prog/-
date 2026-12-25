/// <reference types="node" />
/** T-285: 11·28일차 위장 봇 40시드 — 같은 액터 NPC 중복(두 명) 여부와 판 서명. QA_LIVE=1 bash tests/run-t196.sh dup (t285-dup은 t196 접두 없어 직접 번들) */
import { BOTS, loadTables, runDay } from '../lib/t283';
import { contentV3, fnv } from '../lib/t141content';
const T = loadTables('data');
const days = (process.argv[2] ?? '11,28').split(',').map(Number);
const out: object[] = [];
for (const day of days) {
  const c = contentV3(T, day, 'm');
  for (let i = 0; i < 40; i++) {
    const seed = `qa168-${day}-${i}`;
    let dupTicks = 0; const dupActors = new Set<string>(); let int04 = 0;
    const r = runDay(c, BOTS['disguise']!, seed, { maxSec: 260, onStep: (sim, ev) => {
      const cnt = new Map<string, number>();
      for (const n of sim.floor.npcs) { const a = n.def.actorId; if (a) cnt.set(a, (cnt.get(a) ?? 0) + 1); }
      let d = false; for (const [a, k] of cnt) if (k > 1) { d = true; dupActors.add(a); }
      if (d) dupTicks++;
      for (const e of ev) if (e.type === 'interrupt' && e.id === 'INT-04') int04++;
    } });
    out.push({ day, seed, outcome: r.outcome, stars: r.stars, t: r.timeSec, dupTicks, dup: [...dupActors], int04, sig: fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, r.caughtCause])) });
  }
}
console.log(JSON.stringify(out));
