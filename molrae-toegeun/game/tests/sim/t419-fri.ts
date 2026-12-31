/// <reference types="node" />
/**
 * T-419 QA(REQ-051·D-269/270): P3 불금 ★ 재측정(spec fun-expansion-spec §4-8).
 * 데이터 파일은 그대로, 하니스 메모리에서만 fun.fridayLead.enabled를 켬. 하니스 lib/t383(봇 위장·초보 + 대충 = 위장 missRate 0.5).
 *   npx esbuild tests/sim/t419-fri.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/qa419/fri.mjs
 *   node fri.mjs [시드=30] [워커=4]    (QA_DAYS=10,15,20,25 QA_START=4.0 QA_OUT=…)
 * 행: day,i,bot,cfg(off|on),outcome,stars,leaveSec,fri{st,meet,cancel,skip,tellClock,tellLeaveT,leadSees,leadTalk,why}
 */
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { BOTS, loadTables, runDay } from '../lib/t383';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { DaySim } from '../../src/core/day/daySim';

const XB: Record<string, object> = {
  disguise: BOTS['disguise']!,
  novice: BOTS['novice']!,
  careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 },
};
const OUT = resolve(process.env['QA_OUT'] ?? 'tests/.out/t419');
const DAYS = (process.env['QA_DAYS'] ?? '10,15,20,25').split(',').map(Number);
const START = process.env['QA_START'] ? Number(process.env['QA_START']) : null;
const args = process.argv.slice(2);
const wi = args.indexOf('--worker');

// 판별 계측: tell 뒤 팀장 시선·말걸기, 시작 못 한 이유
let M: { tellClock: number; tellLeaveT: number; leadSees: number; leadTalk: number; leadGain: number; why: string; leaveMaxT: number; leaveClockStart: number; events: string[]; excuse: string[] } | null = null;
const origStep = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  const me = this as any;
  const susBefore = this.floor.suspicion.value;
  origStep.call(this);
  if (!M || !me.fri) return;
  const F = me.fri;
  if (this.phase === 'leave') {
    if (M.leaveClockStart < 0) M.leaveClockStart = this.clockMin;
    M.leaveMaxT = me.leaveTime;
    if (F.st === 'wait') {
      const L = this.floor.findNpc((x) => x.def.actorId === 'team_lead');
      const c = me.content;
      M.why = me.leaveTime < c.fri.startAfterSec ? 'leaveTime<start' : this.clockMin < c.clock.leaveStartMin ? `clock<${c.clock.leaveStartMin}` : !L ? 'noLead' : !L.def.seated ? `notSeated` : `busy:${L.mode}${this.floor.talkingNpc === L ? ':talking' : ''}${me.lt?.holdsNpc(L) ? ':ltHold' : ''}${me.frozenAll ? ':frozenAll' : ''}`;
    }
  }
  if (F.n && F.st !== 'wait' && F.st !== 'off') {
    if (M.tellClock < 0) { M.tellClock = this.clockMin; M.tellLeaveT = me.leaveTime; }
    const n = F.n;
    if (this.floor.npcs.includes(n)) {
      const sees = this.floor.npcSees(n);
      if (sees) M.leadSees++;
      if (this.floor.talkingNpc === n || n.mode === 'talk') M.leadTalk++;
      const d = this.floor.suspicion.value - susBefore;
      const others = this.floor.npcs.some((x, k) => x !== n && this.floor.seeing[k]);
      if (sees && !others && d > 1e-12) M.leadGain += d;
    }
  }
};
const origPush = (DaySim.prototype as any).push;
(DaySim.prototype as any).push = function (this: any, e: any) {
  if (M && e.type === 'fri') M.events.push(e.stage);
  if (M && e.type === 'excuse' && e.stage === 'ask') M.excuse.push(`${e.npc}|${e.actor}|fri=${this.fri?.st ?? '-'}|lead=${this.fri?.n && e.npc === this.fri.n.def.id ? 1 : 0}|${this.phase}`);
  return origPush.call(this, e);
};

function tables(on: boolean): Tables {
  const TD = loadTables('data') as Record<string, unknown>;
  const fun = JSON.parse(JSON.stringify(TD['fun']));
  fun.fridayLead.enabled = on;
  if (on && START !== null) fun.fridayLead.startAfterSec = START;
  return { ...TD, fun } as Tables;
}

if (wi >= 0) {
  const [k, of, nS] = args.slice(wi + 1).map(Number) as [number, number, number];
  const TT = { off: tables(false), on: tables(true) };
  const file = join(OUT, `fri-${k}.jsonl`);
  const units: [number, number][] = [];
  for (const d of DAYS) for (let i = 0; i < nS; i++) units.push([d, i]);
  for (let j = k; j < units.length; j += of) {
    const [day, i] = units[j]!; const seed = `qa419-${day}-${i}`;
    for (const cfg of ['off', 'on'] as const) {
      const c = buildDayContent(TT[cfg], day, [], { playerVariant: 'm' });
      for (const bn of Object.keys(XB)) {
        let row: object;
        try {
          M = { tellClock: -1, tellLeaveT: -1, leadSees: 0, leadTalk: 0, leadGain: 0, why: '', leaveMaxT: 0, leaveClockStart: -1, events: [], excuse: [] };
          let fri: any = null, meet = 0, leaveStartMin = 0;
          const r = runDay(c, XB[bn] as never, seed, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true,
            onEnd: (sim) => { fri = (sim as any).fri; meet = sim.stats.friMeet ?? 0; leaveStartMin = sim.content.clock.leaveStartMin; } });
          row = { day, i, cfg, bot: bn, hasFri: !!c.fri, outcome: r.outcome, stars: r.stars, timeSec: r.timeSec, leaveSec: r.leaveSec, caughtBy: r.caughtBy, cause: r.caughtCause, continued: r.continued,
            unexplained: r.fair.unexplainedRiseTicks, susHash: r.fair.susHash,
            fri: fri ? { st: fri.st, skip: fri.skip, meet, ...M, leaveStartMin } : null };
        } catch (e) { row = { error: String((e as Error).stack ?? e).slice(0, 500), day, i, cfg, bot: bn }; }
        appendFileSync(file, JSON.stringify(row) + '\n');
      }
    }
  }
  process.exit(0);
} else {
  const [nS, W] = [Number(args[0] ?? 30), Number(args[1] ?? 4)];
  mkdirSync(OUT, { recursive: true });
  for (let k = 0; k < W; k++) rmSync(join(OUT, `fri-${k}.jsonl`), { force: true });
  const me = fileURLToPath(import.meta.url);
  let left = W;
  for (let k = 0; k < W; k++) fork(me, ['--worker', String(k), String(W), String(nS)], { env: process.env }).on('exit', () => {
    if (--left === 0) {
      let n = 0; for (let q = 0; q < W; q++) n += readFileSync(join(OUT, `fri-${q}.jsonl`), 'utf8').trim().split('\n').length;
      console.log(`done ${n} rows → ${OUT}`);
    }
  });
}
