/// <reference types="node" />
/**
 * T-223 v5 1·2단계(D-180~D-188) 축소 측정: 1~30일 × 봇(위장·대충·초보) × 시드. 하니스 lib/t193(걷는 동료를 ARROW_LANYARDS에 추가) 재사용.
 *   QA_LIVE=1 bash tests/run-t196.sh v5bal [날당 시드=6] [워커=4] [재실행 시드(결정성)=2]
 * 추가 계측: 전조 길이(길게 보기·걷는 동료 힐끔·선물 손짓)·선물/부탁 이벤트·피하기 봇(avoid)·판 서명(sig)
 * 원자료 tests/.out/t196/t258-*.jsonl, 집계 python3 -I tests/sim/t196-v5.py tests/.out/t196
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t193';
import { contentV3, fnv } from '../lib/t141content';
import { DaySim } from '../../src/core/day/daySim';
import type { DayContent } from '../../src/core/day/types';

const XB = { ...BOTS, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 }, avoid: { ...BOTS['disguise']!, name: '위장+부탁 피하기' } };
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t196');
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');
interface Job { day: number; bot: string; seed: string; rep: boolean }

let AVOID = false;
let GEV: { t: number; stage: string; id: string; kind: string; npc: string }[] = [];
let TELLS: Record<string, number[]> = {};
let LLEV = 0, CRUSH = 0, PEEKW = 0;
let TEV: { t: number; k: string }[] = [];
let LAST: DaySim | null = null;
const tellStart = new Map<unknown, number>();
const lastMode = new Map<unknown, string>();
const origPush = (DaySim.prototype as any).push;
(DaySim.prototype as any).push = function (this: any, e: any) {
  if (e.type === 'gift') GEV.push({ t: +e.t.toFixed(3), stage: e.stage, id: e.id, kind: e.kind, npc: e.npc });
  if (e.type === 'tattle') TEV.push({ t: +e.t.toFixed(3), k: 'tattle:' + e.stage });
  else if (e.type === 'report') TEV.push({ t: +e.t.toFixed(3), k: 'report:' + e.result });
  else if (e.type === 'marked') TEV.push({ t: +e.t.toFixed(3), k: 'marked:' + e.stage });
  else if (e.type === 'rush') TEV.push({ t: +e.t.toFixed(3), k: 'rush:' + e.stage });
  if (e.type === 'v5') { if (e.kind === 'longLook') LLEV++; else if (e.kind === 'clockRush') CRUSH++; else if (e.kind === 'peekWarn') PEEKW++; }
  return origPush.call(this, e);
};
const origStep = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  const me = this as any;
  if (AVOID && (this.phase === 'day') && me.giftRun) {
    // 부탁 말풍선이 떠 있는 동안(offer) 주는 사람과 3.2칸 안이면 반대 방향으로(길을 고르는 사람의 최소 행동)
    const asks = (me.giftRun as { stage: string; plan: { giverId: string; item: { kind: string } } }[]).filter((g) => g.plan.item.kind === 'ask' && (g.stage === 'offer' || g.stage === 'hand'));
    for (const g of asks) {
      const n = this.floor.findNpc((q) => q.def.id === g.plan.giverId);
      if (!n) continue;
      const dx = this.floor.player.x - n.x, dy = this.floor.player.y - n.y;
      if (Math.hypot(dx, dy) <= 3.2) { this.setPad(Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up')); break; }
    }
  }
  origStep.call(this);
  LAST = this;
  const now = this.floor.time;
  for (const n of this.floor.npcs) {
    const m = n.mode as string, pm = lastMode.get(n);
    if (m === 'tell' && pm !== 'tell') tellStart.set(n, now);
    if (pm === 'tell' && m !== 'tell') {
      const s = tellStart.get(n) ?? now;
      const cat = n.def.role === 'walker' ? 'walker' : (n as any).longLookOn || ((n as any).def.actorId === 'team_lead' && (n as any).longLookWas) ? 'longLook' : null;
      if (cat && n.tellKind === 'look') (TELLS[cat] ??= []).push(+(now - s).toFixed(3));
      else if (cat && m === 'look') (TELLS[cat] ??= []).push(+(now - s).toFixed(3));
    }
    lastMode.set(n, m);
  }
};

function jobs(nS: number, nRep: number): Job[] {
  const o: Job[] = [];
  for (let d = 1; d <= 40; d++) {
    const bots = ['disguise', 'careless', 'novice'];
    for (let i = 0; i < nS; i++) for (const b of bots) {
      const seed = `${process.env["QA_SEEDP"] ?? "qa168"}-${d}-${i}`;
      o.push({ day: d, bot: b, seed, rep: false });
      if (i < nRep && b === 'disguise') o.push({ day: d, bot: b, seed, rep: true });
    }
  }
  return o;
}

if (wi >= 0) {
  const [k, of, nS, nRep] = args.slice(wi + 1).map(Number) as [number, number, number, number];
  const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
  const all = jobs(nS, nRep);
  const cache = new Map<number, DayContent>();
  const file = join(OUT, `t258-${k}.jsonl`);
  let buf: string[] = [];
  for (let j = k; j < all.length; j += of) {
    const jb = all[j]!;
    let c = cache.get(jb.day); if (!c) { c = contentV3(T, jb.day, 'm'); cache.set(jb.day, c); }
    AVOID = jb.bot === 'avoid'; GEV = []; TEV = []; TELLS = {}; LLEV = 0; CRUSH = 0; PEEKW = 0; LAST = null; tellStart.clear(); lastMode.clear();
    let row: object;
    try {
      const r = runDay(c, XB[jb.bot as keyof typeof XB]!, jb.seed, { maxSec: 260 });
      const res = (LAST as any)?.result;
      const v5 = (c as any).v5;
      const f = r.fair;
      const sig = fnv(JSON.stringify([r.outcome, r.stars, r.timeSec, r.peak, r.work, GEV, r.caughtCause]));
      row = { day: jb.day, bot: jb.bot, seed: jb.seed, rep: jb.rep, outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, peak: r.peak, caughtBy: r.caughtBy, caughtCause: r.caughtCause, rank: r.rank,
        onsets: f.onsets, onsetNoLead: f.onsetNoLead, onsetNoLeadArrow: f.onsetNoLeadArrowLanyard, onsetNoLeadBy: f.onsetNoLeadBy, onsetNoLeadSamples: f.onsetNoLeadSamples.slice(0, 2), unexplained: f.unexplainedRiseTicks, offGaze: f.offscreenGazeTicks, looks: f.looks, lookWithoutTell: f.lookWithoutTell, lookShortTell: f.lookShortTell, leadHist: f.leadHist,
        arrows: (r.pad as any).arrowOnsets ?? null, playSec: (r.pad as any).playSec ?? null, offscreenRise: (r.pad as any).offscreenRiseTicks ?? null, bgGaze: r.bgGaze,
        gev: GEV, tev: TEV, sus: ((c as any).fun?.tattle?.enabled) ?? null, tells: TELLS, ll: LLEV, rush: CRUSH, peekWarn: PEEKW, sig,
        v5: { ll: v5?.longLook ? { n: v5.longLook.atSec.length, tell: v5.longLook.tellSec } : null, rush: !!v5?.clockRush, walker: v5?.walker ? v5.walker.ids.length : 0, offers: v5?.gifts ? v5.gifts.offers.map((o: any) => `${o.item.kind}:${o.item.id}:${o.giverId}`) : [], handTell: v5?.gifts?.handTellSec ?? null },
        stats: { giftsGot: res?.stats?.giftsGot ?? null, asksGot: res?.stats?.asksGot ?? null, asksDone: res?.stats?.asksDone ?? null, asksFailed: res?.stats?.asksFailed ?? null },
        mapW: (LAST as any)?.floor.map.width, mapH: (LAST as any)?.floor.map.height, scrolls: !!(LAST as any)?.floor.camera?.scrollsHorizontally, leaveSec: r.leaveSec, missionsDone: r.missionsDone };
    } catch (e) { row = { error: String((e as Error).stack ?? e), day: jb.day, bot: jb.bot, seed: jb.seed }; }
    buf.push(JSON.stringify(row));
    if (buf.length >= 40) { appendFileSync(file, buf.join('\n') + '\n'); buf = []; }
  }
  if (buf.length) appendFileSync(file, buf.join('\n') + '\n');
  process.exit(0);
} else {
  const [nS, W, nRep] = [Number(args[0] ?? 6), Number(args[1] ?? 4), Number(args[2] ?? 2)];
  mkdirSync(OUT, { recursive: true });
  for (let k = 0; k < 64; k++) { const f = join(OUT, `t258-${k}.jsonl`); if (existsSync(f)) rmSync(f); }
  const t0 = Date.now(); let left = W; const self = fileURLToPath(import.meta.url);
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nS), String(nRep)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
