/// <reference types="node" />
/**
 * T-168 η 보정(control-dpad §7-5): 위장 봇(캐주얼)의 패드 노이즈를 바꿔 가며 η(= Σ최단 ÷ Σ실제 이동 시간, DaySim.padMetrics)를 잰다.
 *   bash tests/run-t168.sh eta [일차 끝=40] [시드=6] [노이즈 이름…(none|casual|careful|greedy|casual*k)]
 */
import { BOTS, loadTables, runDay } from '../lib/t168';
import { PAD_NOISE, scaleNoise, type PadNoise } from '../lib/padDriver';
import { contentV3 } from '../lib/t141content';

const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
const to = Number(process.argv[2] ?? 40), nS = Number(process.argv[3] ?? 6);
const names = process.argv.slice(4).length ? process.argv.slice(4) : ['none', 'casual'];
const bot = process.env['QA_BOT'] ?? 'disguise';
function noiseOf(s: string): PadNoise {
  const m = s.match(/^(\w+)\*([\d.]+)$/);
  if (m) return scaleNoise(PAD_NOISE[m[1]!]!, Number(m[2]));
  const n = PAD_NOISE[s]; if (!n) throw new Error(s); return n;
}
const cache = new Map<number, ReturnType<typeof contentV3>>();
for (const nm of names) {
  const P = nm === 'bot' ? BOTS[bot]! : { ...BOTS[bot]!, noise: noiseOf(nm) };
  let sh = 0, mv = 0, trips = 0, turns = 0, over = 0, early = 0, slip = 0, bumps = 0, ca = 0, cav = 0, leave = 0, n = 0, len = 0;
  const etas: number[] = [];
  for (let d = 1; d <= to; d++) {
    let c = cache.get(d); if (!c) { c = contentV3(T, d); cache.set(d, c); }
    for (let s = 0; s < nS; s++) {
      const r = runDay(c, P, `qa168-${d}-${s}`, { maxSec: 260 });
      const p = r.pad;
      sh += p.shortestSec; mv += p.movingSec; trips += p.trips; turns += p.drv.turns; over += p.drv.overshoots; early += p.drv.earlies; slip += p.drv.slips; bumps += p.bumps; ca += p.cornerAssists;
      if (p.eta !== null) etas.push(p.eta);
      if (r.outcome === 'leave' || r.outcome === 'leave_short') leave++;
      if (r.stars >= 2) cav++;
      n++; len += r.timeSec;
    }
  }
  etas.sort((a, b) => a - b);
  const q = (x: number) => etas[Math.floor(x * (etas.length - 1))]!.toFixed(3);
  console.log(`${nm.padEnd(12)} η=${(sh / mv).toFixed(3)} 판별 p10/50/90 ${q(0.1)}/${q(0.5)}/${q(0.9)} 구간 ${trips} 꺾기 ${turns} 넘어가기 ${over} 일찍 ${early} 미끄러짐 ${slip} 범프(코어) ${bumps} 코너보정 ${ca} · ★2+ ${(100 * cav / n).toFixed(1)}% 퇴근 ${(100 * leave / n).toFixed(1)}% 평균 ${(len / n).toFixed(1)}초 (n=${n}) 꺾기당 손실≈${((mv - sh) / Math.max(1, turns)).toFixed(3)}초`);
}
