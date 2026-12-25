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
  // BUG-049: 시설 출입문 = 판 시설 정의의 문 + 가림 문 타일(door_screened)
  const doors: { x: number; y: number }[] = [];
  const fac = c.facility;
  for (const sd of [fac?.restroom.mine, fac?.restroom.other, fac?.locker?.mine, fac?.locker?.other]) if (sd) doors.push({ x: sd.door.x, y: sd.door.y });
  for (let i = 0; i < m.kinds.length; i++) if (m.kinds[i] === 'door_screened') doors.push({ x: i % m.width, y: Math.floor(i / m.width) });
  return {
    width: m.width, height: m.height, kinds: m.kinds, walkable: m.walkable, cover: m.cover, zones: m.zones,
    rects: c.zones.map((z) => ({ id: z.id, rect: z.rect })), start: c.floor.level.playerStart, facilityDoors: doors,
  };
}
