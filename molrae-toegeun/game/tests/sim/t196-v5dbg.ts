/// <reference types="node" />
/** T-223 원인불명 상승 분류: QA_LIVE=1 bash tests/run-t196.sh v5dbg <시작일> <끝일> <시드수> */
import { BOTS, loadTables, runDay } from '../lib/t193';
import { contentV3 } from '../lib/t141content';
import { DaySim } from '../../src/core/day/daySim';
const [a, b, n] = process.argv.slice(2).map(Number) as [number, number, number];
const T = loadTables('data');
let EV: string[] = []; let prev = 0; const found: Record<string, number> = {}; let runs = 0, runsFlag = 0; let flagged = false; const samples: string[] = [];
const op = (DaySim.prototype as any).push; (DaySim.prototype as any).push = function (this: any, e: any) { EV.push(`${e.type}${e.kind ? ':' + e.kind : ''}${e.stage ? ':' + e.stage : ''}`); return op.call(this, e); };
const os = DaySim.prototype.step;
DaySim.prototype.step = function (this: DaySim) {
  EV = []; const before = this.floor.suspicion.value; os.call(this);
  const d = this.floor.suspicion.value - before;
  if (d > 1e-12 && !this.floor.seeing.some(Boolean)) {
    const me = this as any; const tag = (me.peekGaze?.() > 0 ? 'PEEK' : '') + (me.followerGaze?.() > 0 ? 'FOLLOW' : ''); const ctx = ([...new Set(EV)].join('|') || 'none') + (tag ? '|' + tag : '');
    const k = `${this.phase}/${this.posture}/${ctx}`; found[k] = (found[k] ?? 0) + 1; flagged = true;
    if (samples.length < 6 && !/gift|qte|gate|mission/.test(ctx)) samples.push(`${(this as any).content.day}일 t=${this.floor.time.toFixed(2)} d=${d.toFixed(4)} ${k}`);
  }
};
for (let d = a; d <= b; d++) { const c = contentV3(T, d, 'm'); for (let i = 0; i < n; i++) { flagged = false; runDay(c, BOTS['disguise']!, `qa223-${d}-${i}`, { maxSec: 260 }); runs++; if (flagged) runsFlag++; } }
console.log(runs, runsFlag); console.log(Object.entries(found).sort((x, y) => y[1] - x[1]).slice(0, 14)); console.log(samples.join('\n'));
