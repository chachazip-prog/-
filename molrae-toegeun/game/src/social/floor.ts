/**
 * T-242 판 내용 → 층 키·쪽지 판정용 층 정보(순수). 렌더링과 무관.
 */
import type { DayContent } from '../core/day/types';
import { buildGridMap } from '../core/grid';
import { floorKeyOf } from './config';
import type { NoteFloor } from './notes';

/** layout.generatorVersion(없으면 0) */
export function generatorVersion(tables: Readonly<Record<string, unknown>>): number {
  const l = tables['layout'];
  const v = l && typeof l === 'object' ? (l as Record<string, unknown>)['generatorVersion'] : undefined;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0;
}

export function floorKeyForContent(c: DayContent, tables: Readonly<Record<string, unknown>>): string {
  return floorKeyOf(c.day, generatorVersion(tables), c.floor.level.rows);
}

export function noteFloorOf(c: DayContent): NoteFloor {
  const m = buildGridMap(c.floor.level.rows, c.floor.level.legend);
  return {
    width: m.width, height: m.height, kinds: m.kinds, walkable: m.walkable, cover: m.cover, zones: m.zones,
    rects: c.zones.map((z) => ({ id: z.id, rect: z.rect })), start: c.floor.level.playerStart,
  };
}
