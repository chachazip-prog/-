/// <reference types="node" />
/** T-443 '한 건만 더' 봇 비교: node x.mjs <일차,…> <시드 수> <한 건 더 횟수,…> — 바로 퇴근(0)·1건(1)·가능한 만큼(9). 리듬 4종별. QA_MORE = more 블록 덮어쓰기 JSON */
import { loadTables } from '../lib/t430';
import { CAMERA_VIEW } from '../../src/config/display';
import { TapBot } from '../../src/dev/tapBot';
import { DaySim } from '../../src/core';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { applyRhythm, protoRetryDef } from '../../src/content/protoRetry';
import { enableProtoSeat } from '../../src/content/protoSeat';
import { enableProtoMore, protoMoreTables } from '../../src/content/protoMore';
enableProtoSeat(); enableProtoMore();
const [ds, n, ks] = process.argv.slice(2) as [string, string, string], N = Number(n);
const T = protoMoreTables(loadTables('data')) as Record<string, any>;
if (process.env['QA_MORE']) Object.assign(T['proto'].more, JSON.parse(process.env['QA_MORE']!));
const d = protoRetryDef(T)!;
for (const day of ds.split(',').map(Number)) {
  const c0 = buildDayContent(T as Tables, day);
  d.rhythm.list.forEach((r, j) => {
    const c = applyRhythm(c0, d, j, r);
    for (const k of ks.split(',').map(Number)) {
      let pts = 0, cg = 0, ot = 0, picks = 0, dn = 0, late = 0, opened = 0; const st = [0, 0, 0, 0];
      for (let i = 0; i < N; i++) {
        const sim = new DaySim(c, { view: CAMERA_VIEW }, `${c.seed}|q${i}`), bot = new TapBot(sim, { workBeforeMission: 0 });
        for (let q = 0; q < 60 * 260 && sim.phase !== 'ended'; q++) {
          bot.beforeStep(); sim.step();
          for (const e of sim.drainEvents()) if (e.type === 'more') { if (e.stage === 'open') opened++; if (e.stage === 'pick' && sim.phase !== 'day') late++; }
          sim.drainFloorEvents();
          const m = sim.more!;
          // 자리에 돌아와 막대를 채운 뒤 고름(사람처럼)
          if (m.state === 'choose' && sim.playerAtSeat && sim.floor.playerStill && sim.seatProto!.view.ratio >= 1) { if (m.picked < k) sim.moreGo(); else m.goPrep(); }
          bot.afterStep(q);
        }
        const R = sim.result; if (!R) continue;
        pts += R.slackPoints; st[R.stars]!++; if (R.outcome === 'caught') cg++; if (R.outcome === 'overtime') ot++; picks += sim.more!.picked; dn += sim.more!.done;
      }
      console.log(`${day}일 ${r.id.padEnd(5)} 추가${k} 점수 ${Math.round(pts / N)} 들킴 ${Math.round(100 * cg / N)}% 야근 ${Math.round(100 * ot / N)}% ★ ${st.map((x) => Math.round(100 * x / N)).join('/')} 열림 ${Math.round(100 * opened / N)}% 고름 ${(picks / N).toFixed(1)} 완료 ${(dn / N).toFixed(1)} 17:48뒤 ${late}`);
    }
  });
}
