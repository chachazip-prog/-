import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runCrackdown } from '/home/user/-/molrae-toegeun/game/src/dev/crackdownRun';
const D = '/home/user/-/molrae-toegeun/game/data'; const T: Record<string, unknown> = {};
for (const f of readdirSync(D)) if (f.endsWith('.json')) T[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(D, f), 'utf8'));
for (const pol of ['active', 'idle'] as const) {
  const cnt: Record<string, number> = {}; let stars = 0; const n = 8; let firstLog = '';
  for (let s = 0; s < n; s++) {
    const r = runCrackdown(T as any, 45, { policy: pol, seed: `rw45-${s}`, playerVariant: 'm' });
    for (const e of r.events) { const k = e.type === 'tell' ? (e.fake ? 'tellFake' : 'tell') : e.type; cnt[k] = (cnt[k] ?? 0) + 1; }
    const res: any = (r.sim as any).result; stars += res?.stars ?? 0;
    if (s === 0 && pol === 'active') firstLog = r.events.filter((e) => !['inspGauge'].includes(e.type)).map((e) => `${e.t.toFixed(1)} ${e.type} ${(e as any).member ?? (e as any).stage ?? (e as any).phase ?? ''}`).join('\n');
  }
  console.log(pol, 'avgStars', (stars / n).toFixed(2), JSON.stringify(Object.fromEntries(Object.entries(cnt).map(([k, v]) => [k, +(v / n).toFixed(1)]))));
  if (firstLog) console.log(firstLog);
}
