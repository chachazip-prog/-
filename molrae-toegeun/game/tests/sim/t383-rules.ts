/// <reference types="node" />
/** T-383 주섬주섬 규칙·결정론·배치 검사(헤드리스). esbuild 번들 후 game/에서 실행 */
import { loadTables } from '../lib/t141content';
import { buildDayContent, type BuildOptions } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { scenarioModeOf } from '../../src/content/scenarioRules';
import { dayItemsFor } from '../../src/content/items';
import { DaySim } from '../../src/core';
import { distanceField } from '../../src/core/pathfinding';
import { CAMERA_VIEW } from '../../src/config/display';

const TD = loadTables('data');
let pass = 0, fail = 0;
const check = (n: string, ok: boolean, d = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' - ' + d : ''}`); };
const B = (pv: 'm' | 'f' = 'm', craft: boolean | undefined = true): BuildOptions => ({ levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: pv, tours: 'auto', craft });
const mk = (day: number, o: Record<string, unknown> = {}, pv: 'm' | 'f' = 'm') => new DaySim(buildDayContent(TD, day, [], B(pv)), { view: CAMERA_VIEW, ...o } as never);
const place = (s: DaySim) => JSON.stringify(s.craft?.placement.mats ?? null);
const any = (s: unknown) => s as any;

// 1. 켜짐/꺼짐
{
  const off: number[] = [], crack: number[] = [], bad: string[] = [];
  for (let d = 1; d <= 64; d++) {
    const c = buildDayContent(TD, d, [], B()), mode = scenarioModeOf(TD, d);
    if (mode === 'crackdown') { crack.push(d); if (c.craft) bad.push('crack' + d); }
    else if (!c.craft) off.push(d);
  }
  check('1~4·6일 꺼짐, 그 밖(마감 챙기는 날 제외) 켜짐', off.join() === '1,2,3,4,6' && !bad.length, `off=${off} 마감 ${crack.length}일 중 켜짐 ${bad.length}`);
  check('데이터 enabled=false 기본 꺼짐', !buildDayContent(TD, 7, [], { ...B(), craft: undefined }).craft);
}
// 2. 5일 튜토리얼
{
  const s = mk(5, { craftK: 0 }), m = s.craft!.placement.mats;
  const all = new Set<string>(); for (let k = 0; k < 12; k++) all.add(place(mk(5, { craftK: k })));
  const c = s.content;
  const f = distanceField(s.floor.map, c.playerSeat, s.floor.blockedForPlayer);
  check('5일 튜토리얼: 머그+믹스 2개, k 무관 고정', m.map((x) => x.id).join() === 'mug,mix' && all.size === 1, `${m.map((x) => `${x.id}@${x.x},${x.y} 자리거리${f[x.y * s.floor.map.width + x.x]}`).join(' ')} 폴백 ${JSON.stringify(s.craft!.placement.fallbacks)}`);
}
// 3. 배치 전수(7~200일, k 0..11): 폴백·금지 칸·거리·결정론
{
  let n = 0, fb = 0, viol = 0, nondet = 0, short = 0; const spread: number[] = []; const variety: number[] = [];
  const far: Record<string, number[]> = {};
  for (let d = 7; d <= 200; d++) {
    const c = buildDayContent(TD, d, [], B());
    if (!c.craft) continue;
    const sets = new Set<string>(); const sums: number[] = [];
    for (let k = 0; k < 12; k++) {
      const s = new DaySim(c, { view: CAMERA_VIEW, craftK: k } as never), p = s.craft!.placement, W = s.floor.map.width;
      n++; fb += p.fallbacks.length; if (p.mats.length !== c.craft.kit.length) short++;
      for (const m of p.mats) if (p.debug!.forbid[m.y * W + m.x]) viol++;
      sets.add(place(s)); sums.push(p.mats.reduce((a, m) => a + m.det, 0));
      if (k === 0 && d <= 64) { const f = distanceField(s.floor.map, c.playerSeat, s.floor.blockedForPlayer); for (const m of p.mats) (far[m.cls] ??= []).push(f[m.y * W + m.x]!); }
      if (k === 3 && place(new DaySim(c, { view: CAMERA_VIEW, craftK: 15 } as never)) !== place(s)) nondet++;
    }
    variety.push(sets.size); spread.push(Math.max(...sums) - Math.min(...sums));
  }
  check('배치 금지 칸 위반 0', viol === 0, `${n}배치 위반 ${viol}`);
  check('배치 폴백 ≤ 1%, 누락 0', fb / n <= 0.01 && short === 0, `폴백 ${fb} 누락 ${short}`);
  check('k mod 12 결정론(k=3 = k=15)', nondet === 0);
  check('k가 바뀌면 배치 바뀜', Math.min(...variety) > 1, `일차당 서로 다른 배치 최소 ${Math.min(...variety)} 최대 ${Math.max(...variety)}`);
  check('같은 일차 k간 우회 합 편차 ≤ 4', Math.max(...spread) <= 4, `최대 ${Math.max(...spread)}`);
  for (const [cls, a] of Object.entries(far)) { a.sort((x, y) => x - y); console.log(`  참고: ${cls}등급 재료의 자리→재료 걷기 칸수(7~64일 k0) 중앙 ${a[a.length >> 1]} p90 ${a[Math.floor(a.length * 0.9)]} 최대 ${a[a.length - 1]} (근무 ${buildDayContent(TD, 12).dayPhaseSec}초, 3칸/초)`); }
}
// 4. 성별·유료 아이템·레이스·결정론
{
  let g = 0, it = 0, race = 0, det = 0, t = 0;
  const items = dayItemsFor(TD, ['mission_boost', 'move_boost', 'cloak']);
  for (const d of [5, 7, 12, 20, 30, 44, 63]) for (let k = 0; k < 12; k++) {
    const a = place(mk(d, { craftK: k })); t++;
    if (place(mk(d, { craftK: k }, 'f')) !== a) g++;
    if (place(mk(d, { craftK: k, items })) !== a) it++;
    if (place(mk(d, { craftK: k })) !== a) det++;
    if (place(mk(d, { craftK: k, craftRaceSeed: 'race-x' })) !== place(mk(d, { craftK: 0, craftRaceSeed: 'race-x' }))) race++;
  }
  check('성별 짝 배치 차이 0', g === 0, `${g}/${t}`);
  check('유료 3종 장착 여부와 배치 무관', it === 0 && !!items?.cloak && !!items.moveMul, `${it}/${t}`);
  check('같은 입력 같은 배치', det === 0);
  check('레이스 판 a0 고정(k 무관)', race === 0 && mk(12, { craftK: 7, craftRaceSeed: 'race-x' }).craft!.seed === 'race-x-craft#a0');
}
// 5. 대표님 순시 중 믹스커피 막힘
{
  const days: number[] = []; for (let d = 28; d <= 120 && days.length < 4; d++) { const c = buildDayContent(TD, d, [], B()); if (c.ceoVisit && c.craft) days.push(d); }
  for (const d of days) {
    const s = mk(d, { craftK: 1 });
    const stages: Record<string, string> = {}; let prev = '';
    const give = () => { s.craft!.bag[0] = { k: 'item', id: 'coffee', left: 0, total: 0, active: false }; };
    for (let i = 0; i < 60 * 120 && s.phase !== 'ended'; i++) {
      // 착석 상태로 순시를 유도
      s.step(); s.drainEvents(); s.drainFloorEvents();
      const st = any(s).ceoState as string;
      if (st !== prev && s.phase === 'day') { prev = st; { give(); any(s).floor.suspicion.value = 0.5; const r = s.craftTap(0); stages[st] = r.kind === 'blocked' ? 'X' + r.reason : r.kind; s.craft!.bag[0] = null; any(s).floor.suspicion.value = 0; } }
      if (s.qteActive) s.tapAction(0.1);
    }
    const inVisit = ['tell', 'freeze', 'qte', 'talk', 'exit', 'resume'].filter((k) => stages[k]);
    check(`${d}일 순시 중 믹스커피 막힘`, inVisit.length >= 2 && inVisit.every((k) => stages[k]![0] === 'X') && Object.entries(stages).some(([k, v]) => !inVisit.includes(k) && v === 'use'), JSON.stringify(stages));
  }
}
// 6. 백미러·클립보드 대표님 제외, 포스트잇 겹침 큰 값 하나, 이어하기
{
  const s = mk(30, { craftK: 0 }), cr = s.craft!;
  while (s.phase === 'intro') s.step();
  const act = (id: string) => { cr.bag[0] = { k: 'item', id, left: 0, total: 0, active: false }; return s.craftTap(0).kind; };
  check('백미러 사용 → 전조 +0.2, 대표님 0', act('mirror') === 'use' && cr.tellAdd('team_lead') === 0.2 && cr.tellAdd('ceo') === 0);
  cr.bag[0] = null;
  check('클립보드 유예 0.4', act('clip') === 'use' && any(s).craftGrace() === 0.4);
  const f = s.floor;
  const ceoIds = Object.keys(s.content.actors).filter((k) => /ceo/.test(k));
  const n0 = f.npcs[0]!;
  any(s).ceoNpc = n0; any(f).seeing[0] = true;
  check('클립보드: 대표님 순시 NPC가 보면 기본 유예', any(s).craftGrace() === null, `actor ${ceoIds}`);
  any(s).ceoNpc = null; any(s).elevNpc = n0;
  check('클립보드: 엘리베이터 대표님이 보면 기본 유예', any(s).craftGrace() === null);
  any(s).elevNpc = null;
  check('클립보드: 다른 인물이 보면 0.4 유지', any(s).craftGrace() === 0.4);
}
{
  // 전조 연장 값: floor 'tell' 이벤트 처리에 직접 주입
  for (const [label, gift, mirror, who, want] of [['선물만', 0.2, false, 'team_lead', [0.2]], ['거울만', 0, true, 'team_lead', [0.2]], ['겹침 팀장', 0.2, true, 'team_lead', [0.2]], ['겹침(선물 0.3>거울)', 0.3, true, 'team_lead', [0.3]], ['겹침 다른 상사', 0.2, true, 'other', [0.2]], ['대표님 순시 NPC', 0.2, true, 'ceoNpc', []]] as const) {
    const s = mk(12, { craftK: 0 });
    const f = s.floor;
    while (s.phase === 'intro') s.step();
    const n = f.npcs.find((x) => (who === 'team_lead') === (x.def.actorId === 'team_lead'))!;
    if (who === 'ceoNpc') any(s).ceoNpc = n;
    if (mirror) { s.craft!.bag[0] = { k: 'item', id: 'mirror', left: 0, total: 0, active: false }; s.craftTap(0); }
    if (gift) any(s).giftMemo = { left: 2, sec: gift };
    const got: number[] = []; any(n).extendTell = (v: number) => { got.push(v); return true; };
    // 실제 DaySim의 floor 이벤트 처리 경로를 통과시킴
    for (let i = 0; i < 60 * 3; i++) s.step();
    got.length = 0; any(s).giftMemo = gift ? { left: 2, sec: gift } : null;
    const q = any(f).events; const orig = f.drainEvents.bind(f); void orig;
    (q as any[]).push({ type: 'tell', npc: n.def.id, t: f.time });
    any(s).floorStep ? null : null;
    s.step();
    check(`전조 가산 ${label}`, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
  }
}
{
  // 이어하기: 가방·바닥·결재판 유지, 배치 동일
  const s = mk(8, { craftK: 2 }), cr = s.craft!;
  for (let i = 0; i < 200; i++) s.step();
  cr.bag[0] = { k: 'item', id: 'report', left: 0, total: 0, active: false }; s.craftTap(0);
  cr.bag[1] = { k: 'mat', id: 'mug' };
  const before = JSON.stringify(cr.snapshot()), pts = any(s).points;
  f: for (let i = 0; i < 60 * 200; i++) { if (s.phase === 'ended') break f; s.floor.suspicion.value = 1; s.step(); }
  const ok = s.canContinue && s.continueFromCheckpoint();
  check('적발 후 이어하기: 가방·바닥·결재판·점수 유지', ok && JSON.stringify(s.craft!.snapshot()) === before && any(s).points >= pts, `이어하기 ${ok} 점수 ${pts}->${any(s).points}`);
  cr.bag[2] = { k: 'item', id: 'report', left: 0, total: 0, active: false };
  check('결재판 판당 1회(이어하기 뒤에도)', s.craftTap(2).kind === 'blocked');
  const r = mk(8, { craftK: 2, craftRestore: JSON.parse(before) });
  check('스냅샷 복원 = 같은 상태·재배치 없음', JSON.stringify(r.craft!.snapshot()) === before);
}
console.log(`\n${pass} PASS / ${fail} FAIL`);
