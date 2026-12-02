/// <reference types="node" />
/**
 * T-189: I-1을 D-161 정의로(이어폰 미션 시간 −15%, 운동화 퇴근 시간 −8%, 망토 퇴근 말걸기 −75% 이상, 같은 시드 짝). 칼퇴 상승은 참고.
 * T-184 아이템 I-1~I-9(features-v4 §4-8). 헤드리스 훅 dayItemsFromArg(제품 경로와 같음), 캐주얼(위장) 봇, 같은 시드 켬/끔 비교.
 *   bash tests/run-t189.sh items [1~10일 시드=60] [11~60일 시드=10] [워커=4]   → $QA_OUT/items-*.jsonl, 집계: items sum
 * 조합: none · mission(미션 스피드업) · move(이동 스피드업=운동화) · cloak(망토, 봇이 퇴근 시작 때 켬) · all(3종)
 * I-7 표본을 늘리려고 직진 봇(반응 없음, 많이 걸음)도 none·move를 같은 시드로 돌림
 */
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BOTS, loadTables, runDay } from '../lib/t189';
import { contentV3 } from '../lib/t141content';
import { dayItemsFromArg } from '../../src/content/items';
const OUT = process.env['QA_OUT'] ?? 'tests/.out/t189';
const a = process.argv.slice(2); const wi = a.indexOf('--worker');
const T = loadTables('data');
const CFG: Record<string, string | null> = { none: null, mission: 'mission', move: 'move', cloak: 'cloak', all: 'mission,move,cloak' };
if (a[0] === 'sum') {
  const rows = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => existsSync(`${OUT}/items-${k}.jsonl`) ? readFileSync(`${OUT}/items-${k}.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  type R = { day: number; seed: string; cfg: string; bot: string; stars: number; outcome: string; timeSec: number; slack: number; ceoStarted: boolean; eye: boolean; missions: { id: string; started: boolean; state: string; reason?: string }[]; cloak: Record<string, number>; noLead: number; lead052: number; noLeadArrow: number; commitNew: number; commitOnsets: number; commitGaze: number; commitTicks: number; talkTotal: number };
  const R_ = rows as R[];
  const pick = (cfg: string, lo: number, hi: number, bot = 'disguise') => R_.filter((r) => r.cfg === cfg && r.bot === bot && r.day >= lo && r.day <= hi);
  const pc = (xs: R[], fn: (r: R) => boolean) => xs.length ? 100 * xs.filter(fn).length / xs.length : NaN;
  const mean = (xs: number[]) => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN;
  const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '-');
  console.log(`판 ${R_.length}`);
  // I-1(D-161): 같은 일차·시드 짝
  type RX = R & { leaveSec: number | null; leaveTalks: number; leaveTalkSec: number; missions: { id: string; state: string; sec?: number }[] };
  const key = (r: R) => `${r.day}|${r.seed}`;
  for (const [lab, lo, hi] of [['1~10', 1, 10], ['6~60', 6, 60], ['1~60', 1, 60]] as [string, number, number][]) {
    const base = new Map(pick('none', lo, hi).map((r) => [key(r), r as RX]));
    const out: string[] = [];
    for (const c of ['mission', 'all']) {
      let a0 = 0, a1 = 0, n = 0;
      for (const r of pick(c, lo, hi) as RX[]) { const b = base.get(key(r)); if (!b) continue; for (const m of r.missions) { const mb = b.missions.find((x) => x.id === m.id); if (m.state === 'done' && mb?.state === 'done' && m.sec !== undefined && mb.sec !== undefined) { a1 += m.sec; a0 += mb.sec; n++; } } }
      out.push(`이어폰(${c}) 미션 시작→완료 ${(a0 / n).toFixed(2)}→${(a1 / n).toFixed(2)}초 ${(100 * (a1 - a0) / a0).toFixed(1)}%(완료 짝 ${n})`);
    }
    for (const c of ['move', 'all']) {
      let a0 = 0, a1 = 0, n = 0;
      for (const r of pick(c, lo, hi) as RX[]) { const b = base.get(key(r)); if (!b || r.leaveSec == null || b.leaveSec == null) continue; a0 += b.leaveSec; a1 += r.leaveSec; n++; }
      out.push(`운동화(${c}) 퇴근 시간 ${(a0 / n).toFixed(2)}→${(a1 / n).toFixed(2)}초 ${(100 * (a1 - a0) / a0).toFixed(1)}%(퇴근 짝 ${n})`);
    }
    for (const c of ['cloak', 'all']) {
      let t0 = 0, t1 = 0, s0 = 0, s1 = 0, n = 0;
      for (const r of pick(c, lo, hi) as RX[]) { const b = base.get(key(r)); if (!b) continue; t0 += b.leaveTalks; t1 += r.leaveTalks; s0 += b.leaveTalkSec; s1 += r.leaveTalkSec; n++; }
      out.push(`망토(${c}) 퇴근 말걸기 ${t0}→${t1}회 ${(100 * (t1 - t0) / Math.max(1, t0)).toFixed(1)}%, 시간 ${s0.toFixed(1)}→${s1.toFixed(1)}초(짝 ${n})`);
    }
    console.log(`I-1 [${lab}] ` + out.join(' | '));
  }
  for (const [lab, lo, hi] of [['1~10', 1, 10], ['6~15(사원)', 6, 15], ['6~60', 6, 60], ['28~60', 28, 60]] as [string, number, number][]) {
    const base = pick('none', lo, hi);
    const bL = pc(base, (r) => r.stars >= 2), bS = mean(base.map((r) => r.slack));
    const line: string[] = [`none ★2+ ${f1(bL)}% 점수 ${f1(bS)} 길이 ${f1(mean(base.map((r) => r.timeSec)))}/${f1(Math.max(...base.map((r) => r.timeSec)))}`];
    for (const c of ['mission', 'move', 'cloak', 'all']) {
      const xs = pick(c, lo, hi);
      const L = pc(xs, (r) => r.stars >= 2), S = mean(xs.map((r) => r.slack));
      const ceo = xs.filter((r) => r.ceoStarted), ceoB = base.filter((r) => r.ceoStarted);
      line.push(`${c} ★2+ ${f1(L)}%(${L - bL >= 0 ? '+' : ''}${f1(L - bL)}%p) 점수 ${f1(S)}(${f1(100 * (S - bS) / bS)}%) 길이 ${f1(mean(xs.map((r) => r.timeSec)))}/${f1(Math.max(...xs.map((r) => r.timeSec)))} 눈도장 ${f1(pc(ceo, (r) => r.eye))}%(n=${ceo.length}, 없음 ${f1(pc(ceoB, (r) => r.eye))}%)`);
    }
    console.log(`[${lab}, n=${base.length}/조합] ` + line.join(' | '));
  }
  // I-9: 미션 판정 실패율(시도 대비 reason fail) — 미션별
  const fails = (xs: R[], id: string) => { const ms = xs.flatMap((r) => r.missions.filter((m) => m.id === id && m.started)); return { n: ms.length, fail: ms.length ? 100 * ms.filter((m) => m.reason === 'fail').length / ms.length : NaN, done: ms.length ? 100 * ms.filter((m) => m.state === 'done').length / ms.length : NaN }; };
  const ids = [...new Set(R_.flatMap((r) => r.missions.map((m) => m.id)))];
  console.log('I-9 판정 실패율(none vs mission, 1~60일): ' + ids.map((id) => { const x = fails(pick('none', 1, 60), id), y = fails(pick('mission', 1, 60), id); return `${id} ${f1(x.fail)}→${f1(y.fail)}%(성공 ${f1(x.done)}→${f1(y.done)}, n=${x.n}/${y.n})`; }).join(' · '));
  // I-6 망토
  const cl = [...pick('cloak', 1, 60), ...pick('all', 1, 60)];
  const sh = pick('none', 1, 60);
  const sumk = (xs: R[], k: string) => xs.reduce((s, r) => s + (r.cloak[k] ?? 0), 0);
  console.log(`I-6 망토: 켠 판 ${cl.filter((r) => (r.cloak['onAt'] ?? -1) >= 0).length}/${cl.length}, 망토 중 말걸기 성립 ${sumk(cl, 'talkDuring')}, 막음(dodge) ${sumk(cl, 'dodges')}; 시선 틱당 의심 상승 망토 중 ${(sumk(cl, 'gazeRiseDuring') / sumk(cl, 'seeTicksDuring') * 1000).toFixed(3)}‰ / 망토 밖 ${(sumk(cl, 'gazeRiseOutside') / sumk(cl, 'seeTicksOutside') * 1000).toFixed(3)}‰ / 아이템 없는 판 같은 구간(퇴근 시작 20초) ${(sumk(sh, 'gazeRiseDuring') / sumk(sh, 'seeTicksDuring') * 1000).toFixed(3)}‰, 같은 구간 말걸기 성립 ${sumk(sh, 'talkDuring')}`);
  // I-7·I-8
  for (const bot of ['disguise', 'straight']) for (const c of ['none', 'move', 'all']) {
    const xs = pick(c, 1, 60, bot); if (!xs.length) continue;
    console.log(`I-7/8 ${bot} ${c}: 판 ${xs.length}, 선행 0.4초 미달 ${xs.reduce((s, r) => s + r.noLead, 0)}(경고 대상 줄 ${xs.reduce((s, r) => s + r.noLeadArrow, 0)}), 0.52초 미만 ${xs.reduce((s, r) => s + r.lead052, 0)}, 첫 칸 보장 중 새 시선 ${xs.reduce((s, r) => s + r.commitNew, 0)}(보장 구간 시선 시작 ${xs.reduce((s, r) => s + r.commitOnsets, 0)}, 시선 틱 ${xs.reduce((s, r) => s + r.commitGaze, 0)}/${xs.reduce((s, r) => s + r.commitTicks, 0)})`);
  }
} else if (wi >= 0) {
  const k = Number(a[wi + 1]), W = Number(a[wi + 2]), nA = Number(a[wi + 3]), nB = Number(a[wi + 4]);
  const jobs: [number, number, string, string][] = [];
  for (let d = 1; d <= 60; d++) for (let s = 0; s < (d <= 10 ? nA : nB); s++) {
    for (const c of Object.keys(CFG)) jobs.push([d, s, c, 'disguise']);
    for (const c of ['none', 'move']) jobs.push([d, s, c, 'straight']);
  }
  let last = -1; let c0 = null as ReturnType<typeof contentV3> | null;
  for (let j = k; j < jobs.length; j += W) {
    const [d, s, cfg, bot] = jobs[j]!;
    if (d !== last) { c0 = contentV3(T, d); last = d; }
    const it = CFG[cfg] ? dayItemsFromArg(T, CFG[cfg]) : undefined;
    const r = runDay(c0!, BOTS[bot]!, `qa184it-${d}-${s}`, { maxSec: 260, ...(it ? { items: it } : { cloakShadowSec: 20 }) });
    appendFileSync(`${OUT}/items-${k}.jsonl`, JSON.stringify({ day: d, seed: r.seed, cfg, bot, stars: r.stars, outcome: r.outcome, timeSec: r.timeSec, slack: r.slack, ceoStarted: r.ceo.started, eye: r.ceo.eyeContact,
      missions: r.missions.map((m) => ({ id: m.id, started: m.started, state: m.state, reason: m.reason, sec: m.sec })), leaveSec: r.leaveSec, leaveTalks: r.leaveTalks, leaveTalkSec: r.leaveTalkSec, cloak: r.pad.cloak, noLead: r.fair.onsetNoLead, lead052: r.fair.onsetLead052, noLeadArrow: r.fair.onsetNoLeadArrowLanyard,
      commitNew: r.pad.commitNew, commitOnsets: r.pad.commitOnsets, commitGaze: r.pad.commitGazeTicks, commitTicks: r.pad.commitTicks, talkTotal: Object.values(r.talk).reduce((x, t) => x + t.talk, 0) }) + '\n');
  }
  process.exit(0);
} else {
  const nA = Number(a[0] ?? 60), nB = Number(a[1] ?? 10), W = Number(a[2] ?? 4);
  for (let k = 0; k < 8; k++) { const f = `${OUT}/items-${k}.jsonl`; if (existsSync(f)) rmSync(f); }
  const self = fileURLToPath(import.meta.url); let left = W; const t0 = Date.now();
  for (let k = 0; k < W; k++) fork(self, ['--worker', String(k), String(W), String(nA), String(nB)], { env: process.env }).on('exit', () => { if (--left === 0) console.log(`완료 ${((Date.now() - t0) / 1000).toFixed(0)}초`); });
}
