/// <reference types="node" />
/** T-441 리듬별 난이도: node x.mjs <일차,…> <시드 수> — 단순 봇(TapBot) + 재도전 시험판 데이터. QA_LIST = 리듬 목록 덮어쓰기 JSON */
import { loadTables } from '../lib/t430';
import { CAMERA_VIEW } from '../../src/config/display';
import { TapBot } from '../../src/dev/tapBot';
import { DaySim } from '../../src/core';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { applyRhythm, protoRetryDef, protoRetryTables } from '../../src/content/protoRetry';
import { enableProtoSeat } from '../../src/content/protoSeat';
enableProtoSeat();
const [ds, n, list] = process.argv.slice(2) as [string, string, string?];
const T = protoRetryTables(loadTables('data')) as Record<string, any>;
if (list) T['proto'].retry.rhythm.list = JSON.parse(list);
const d = protoRetryDef(T)!;
for (const day of ds.split(',').map(Number)) {
  const c0 = buildDayContent(T as Tables, day);
  console.log(day, d.rhythm.list.map((r, j) => {
    const c = applyRhythm(c0, d, j, r); let ok = 0, cg = 0;
    for (let i = 0; i < Number(n); i++) {
      const sim = new DaySim(c, { view: CAMERA_VIEW }, `${c.seed}|q${i}`), bot = new TapBot(sim, { workBeforeMission: 0.5 });
      for (let k = 0; k < 60 * 260 && sim.phase !== 'ended'; k++) { bot.beforeStep(); sim.step(); sim.drainEvents(); sim.drainFloorEvents(); bot.afterStep(k); }
      if ((sim.result?.stars ?? 0) >= 2) ok++; if (sim.result?.outcome === 'caught') cg++;
    }
    return `${r.id} ★2+ ${Math.round(100 * ok / Number(n))} 적발 ${Math.round(100 * cg / Number(n))}`;
  }).join(' | '));
}
