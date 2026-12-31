/**
 * T-175 장착 목록 → DaySim 옵션(DayItems·DayHelper). 순수 함수(tables 인자) — 씬과 QA 헤드리스 봇이 같은 경로를 쓴다.
 *
 * QA 봇 아이템 지정 훅(features-v4 §13-3 ⑩):
 *   const items = dayItemsFromArg(tables, 'mission,move,cloak@12');   // 망토는 sim 시간 12초에 자동으로 켬
 *   new DaySim(content, { view, ...(items ? { items } : {}) }, seed)
 * 브라우저(로컬 mock)에서는 ?items=mission,move,cloak@12 로 출근 준비 장착을 대신한다(재고 소모 없음).
 */
import { parseItemsArg, type DayItems, type ItemBoostOp, type ItemId } from '../core/day/items';
import type { DayHelper } from '../core/day/daySim';
import { V4_DEFAULTS, helperConfig, itemBoostFor, itemsConfig, type HelperEffect } from '../meta/config';

type Tables = Readonly<Record<string, unknown>>;
type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** 미션 id 전체의 itemBoost 표(events.json + missions.json missionPool) */
export function missionBoostTable(tables: Tables): Record<string, ItemBoostOp[]> {
  const out: Record<string, ItemBoostOp[]> = {};
  const add = (id: unknown, raw: O | undefined) => { if (typeof id === 'string' && !(id in out)) { const b = itemBoostFor(tables, id, raw); if (b.length > 0) out[id] = b; } };
  for (const e of arr(obj(tables['events'])['events']).map(obj)) add(e['id'], e);
  const mp = obj(obj(tables['missions'])['missionPool']);
  for (const k of ['existing', 'new']) for (const m of arr(mp[k]).map(obj)) add(m['id'], m);
  for (const id of Object.keys(V4_DEFAULTS.itemBoost)) add(id, undefined);
  return out;
}

/** 화면 밖 화살표 선행(접촉까지 시간) = offscreenWarning.minLeadSecBeforeGaze(0.4) + 유예(0.12) */
export function contactLeadSec(tables: Tables): number {
  const ow = obj(obj(tables['rules'])['offscreenWarning']);
  if (typeof ow['contactLeadSec'] === 'number') return ow['contactLeadSec'];
  const lead = typeof ow['minLeadSecBeforeGaze'] === 'number' ? ow['minLeadSecBeforeGaze'] : 0.4;
  return lead + V4_DEFAULTS.contactLeadGraceSec;
}

export function dayItemsFor(tables: Tables, ids: readonly ItemId[], cloakAutoAtSec?: number): DayItems | undefined {
  if (ids.length === 0) return undefined;
  const cfg = itemsConfig(tables);
  return {
    ...(ids.includes('mission_boost') ? { missionMul: cfg.missionMul, missionBoosts: missionBoostTable(tables) } : {}),
    ...(ids.includes('move_boost') ? { moveMul: cfg.moveMul, contactLeadSec: contactLeadSec(tables) } : {}),
    ...(ids.includes('cloak') ? { cloak: cfg.cloak } : {}),
    ...(cloakAutoAtSec !== undefined && ids.includes('cloak') ? { cloakAutoAtSec } : {}),
  };
}

/** QA 훅: '--items mission,move,cloak@t' 문자열 → DayItems */
export function dayItemsFromArg(tables: Tables, arg: string | null | undefined): DayItems | undefined {
  const p = parseItemsArg(arg);
  return dayItemsFor(tables, p.ids, p.cloakAtSec);
}

/** 동료 효과 → DayHelper(등장 시각 시드 = rules.helper.rngSeedFormat, 기본 'day-{day}-helper') */
export function dayHelperFor(tables: Tables, day: number, effect: HelperEffect): DayHelper {
  const h = helperConfig(tables);
  const fmt = obj(obj(tables['rules'])['helper'])['rngSeedFormat'];
  const seed = (typeof fmt === 'string' ? fmt : 'day-{day}-helper').replace('{day}', String(day));
  return { effect, appearAtRatio: h.appearAtRatio, arriveTellSec: h.arriveTellSec, slackPointsMul: h.slackPointsMul, distractSec: h.distractSec, seed };
}
