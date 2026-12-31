/// <reference types="node" />
/** T-430 한 판 추적: 적발 직전·원인불명 상승 구간의 자세·행동·의심. node trace.mjs <일> <시드> <봇> <팔 C|D|B> */
import { BOTS, loadTables, runDay } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
const [d, i, bn, arm] = process.argv.slice(2) as [string, string, string, string];
const t = loadTables('data') as Record<string, any>; const r = JSON.parse(JSON.stringify(t['rules'])); r.input.tapMove.enabled = arm !== 'B';
const c = buildDayContent({ ...t, rules: r } as Tables, Number(d), [], { playerVariant: 'm' });
const XB: Record<string, object> = { disguise: { ...BOTS['disguise']!, waitReact: 'stop' }, novice: { ...BOTS['novice']!, waitReact: 'stop' }, careless: { ...BOTS['disguise']!, name: '대충(위협 50% 무시)', missRate: 0.5 } };
const L: string[] = []; let last = 0, prev = '';
const res = runDay(c, XB[bn!] as never, `qa430-${d}-${i}`, { maxSec: 260, hideBot: 'disguise', coWalkBot: bn !== 'novice', departHold: true, excuseAuto: 'correct', ...(arm === 'D' ? { tap: { fingerSec: 0.05, nextMu: 0.45, nextSd: 0.15 } } : {}),
  onStep: (s, de) => { const f = s.floor, v = f.suspicion.value, dv = v - last; last = v; const by = f.npcs.filter((_, k) => f.seeing[k]).map((n) => n.def.id).join('+');
    const q = `${s.phase} ${f.player.mode} ${s.posture} act=${s.activityView()?.kind ?? '-'} seat=${s.playerAtSeat} by=[${by}] rate=${(dv * 60).toFixed(2)} pose=${(f as any).playerStill}`;
    const ev = de.filter((e) => !['guide'].includes(e.type)).map((e) => e.type + ':' + ((e as any).id ?? (e as any).stage ?? (e as any).key ?? '')).join(',');
    if (dv > 1e-9 || ev || q !== prev) { if (q !== prev || ev) L.push(`${f.time.toFixed(2)} sus=${v.toFixed(3)} ${q} ${ev}`); prev = q; } } });
console.log(res.outcome, res.caughtBy, res.caughtCause); console.log(L.slice(-(Number(process.argv[6] ?? 25))).join('\n'));
