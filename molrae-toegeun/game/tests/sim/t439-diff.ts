/// <reference types="node" />
/** T-439 두 데이터 폴더의 하루 구성 비교: node diff.mjs <일차,…> <폴더 A> <폴더 B> */
import { loadTables } from '../lib/t430';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
const [ds, ...dirs] = process.argv.slice(2) as [string, string, string];
for (const d of ds.split(',').map(Number)) for (const dir of dirs) {
  const c = buildDayContent(loadTables(dir) as Tables, d, [], { playerVariant: 'm' }) as any;
  console.log(d, dir.slice(-8), 'L', c.dayPhaseSec, '할당', c.work.quota, '필수', c.missionsRequired, '미션', c.missions.map((m: any) => `${m.id}@${m.unlockAtSec}`).join(' '), '방해', c.interrupts.map((x: any) => `${x.id}@${x.atSec}`).join(' '), '순회', JSON.stringify((c.bossTours ?? []).map((t: any) => t.atSec)), '걷는 동료', JSON.stringify(c.v5?.walkers?.length ?? c.walkers?.length ?? 0), '팀장', c.floor.level.npcs.some((n: any) => n.actorId === 'team_lead'), 'scripted', JSON.stringify(c.scripted ?? []).slice(0, 160));
}
