/// <reference types="node" />
/**
 * T-430 QA(REQ-053 ③) R1: 패드 ↔ 탭 자동 이동 비교(같은 봇 정책·같은 시드·같은 반응 시간). 마감 날(CrackdownSim)은 t430-crack.ts.
 *   node r1.mjs <일차 a-b> <시드 수> <팔,…> <출력 jsonl> [봇,…]
 * 팔: A 패드·옛 화면(조작대 72px)·반응 / B 패드·새 화면·반응 / C 탭·새 화면·같은 반응 / D 탭 + 손가락 0.05 + 다음 톡 N(0.45,0.15)(사양 §3-7) / E 패드·반응 0 / F 탭·반응 0
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { BOTS, loadTables, runDay, VIEW } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { scenarioModeOf } from '../../src/content/scenarioRules';

const [range, nS, armS, out, botS] = process.argv.slice(2) as [string, string, string, string, string?];
const [a, b] = range.split('-').map(Number) as [number, number];
const XB: Record<string, (typeof BOTS)[string]> = { disguise: { ...BOTS['disguise']!, waitReact: 'stop' }, novice: { ...BOTS['novice']!, waitReact: 'stop' }, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 } };
const bots = (botS ?? 'disguise,novice,careless').split(',');
const mk = (on: boolean): Tables => { const t = loadTables(process.env['QA_DATA'] ?? 'data') as Record<string, any>; const r = JSON.parse(JSON.stringify(t['rules'])); r.input.tapMove.enabled = on; for (const kv of (process.env['QA_SET'] ?? '').split(';').filter(Boolean)) { const [path, v] = kv.split('=') as [string, string]; const ks = path.split('.'); let o = r; for (const k of ks.slice(0, -1)) o = o[k]; if (!(ks.at(-1)! in o)) throw new Error(`없는 키 ${path}`); o[ks.at(-1)!] = JSON.parse(v); } return { ...t, rules: r } as Tables; };
const T = { pad: mk(false), tap: mk(true) };
const OLD = { ...VIEW, insetBottomTiles: 72 / 16 } as unknown as typeof VIEW;
const ZERO = { reactMu: 0, reactSd: 0 };
const ARM: Record<string, { t: 'pad' | 'tap'; view?: typeof VIEW; bot?: object; tap?: { fingerSec: number; nextMu: number; nextSd: number } }> = {
  A: { t: 'pad', view: OLD }, B: { t: 'pad' }, C: { t: 'tap' }, D: { t: 'tap', tap: { fingerSec: 0.05, nextMu: 0.45, nextSd: 0.15 } }, E: { t: 'pad', bot: ZERO }, F: { t: 'tap', bot: ZERO },
};
const DEC = new Set(['go', 'stop', 'offer', 'act']);
/** 앞뒤(판 시작·끝) 포함, 3초 넘는 무입력 구간 길이 합 */
const gap = (ts: number[], s: number, e: number): number => { let g = 0, p = s; for (const t of [...ts, e]) { if (t - p > 3) g += t - p; p = Math.max(p, t); } return g; };
writeFileSync(out, '');
for (let day = a; day <= b; day++) {
  if (scenarioModeOf(T.tap as never, day) === 'crackdown') continue;
  const C = { pad: buildDayContent(T.pad, day, [], { playerVariant: 'm' }), tap: buildDayContent(T.tap, day, [], { playerVariant: 'm' }) };
  for (let i = 0; i < Number(nS); i++) for (const bn of bots) for (const arm of armS.split(',')) {
    const A = ARM[arm]!;
    try {
      const r = runDay(C[A.t], { ...XB[bn]!, ...(A.bot ?? {}) } as never, `qa430-${day}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, excuseAuto: 'correct', ...(A.view ? { view: A.view } : {}), ...(A.tap ? { tap: A.tap } : {}) });
      const q = r.t430, dur = q.endT - q.startT, k: Record<string, number> = {};
      for (const x of q.inputs) k[x.k] = (k[x.k] ?? 0) + 1;
      const dec = q.inputs.filter((x) => DEC.has(x.k)).map((x) => x.t), all = q.inputs.map((x) => x.t);
      // 패드: 누르고 있는 동안도 '입력 중'으로 친 무입력(누름~뗌 구간 제외)
      let holdGap = 0; { let p = q.startT, held = false; for (const x of [...q.inputs, { t: q.endT, k: 'end' }]) { if (!held && x.t - p > 3) holdGap += x.t - p; p = x.t; if (A.t === 'pad') { if (x.k === 'go') held = true; if (x.k === 'stop') held = false; } } }
      appendFileSync(out, JSON.stringify({ day, i, bot: bn, arm, o: r.outcome, s: r.stars, sec: r.timeSec, leave: r.leaveSec, by: r.caughtBy, cause: r.caughtCause, peak: r.peak, ms: r.missionsDone, req: r.missionsRequired, work: r.work / r.quota, close: r.closeCalls, ceoDay: r.ceoDay, ceo: r.ceo.visit, ceoCaught: r.ceo.caughtDuring,
        dur, k, nDec: dec.length, gapAll: gap(all, q.startT, q.endT), gapDec: gap(dec, q.startT, q.endT), gapHold: holdGap, aud: q.aud, stopRiseBy: q.stopRiseBy, ca: q.caughtAudit, lat: q.stopLat.map((x) => +x.toFixed(3)), tapSt: q.tapSt, ts: q.tapStats,
        fair: { off: r.fair.offscreenGazeTicks, offRise: r.pad.offscreenRiseTicks, camMis: r.fair.cameraMismatchTicks, unexpl: r.fair.unexplainedRiseTicks, unexplBy: r.fair.unexplainedBy, noLead: r.fair.onsetNoLead, noLeadBy: r.fair.onsetNoLeadBy, noLeadArrow: r.fair.onsetNoLeadArrowLanyard, short: r.fair.lookShortTell, noTell: r.fair.lookWithoutTell, onsets: r.fair.onsets, smp: r.fair.onsetNoLeadSamples.slice(0, 2) },
        cv: r.pad.centerViol, talks: r.leaveTalks, hash: r.fair.susHash, dist: r.mv.dist }) + '\n');
    } catch (e) { appendFileSync(out, JSON.stringify({ day, i, bot: bn, arm, err: String((e as Error).stack).slice(0, 400) }) + '\n'); }
  }
}
