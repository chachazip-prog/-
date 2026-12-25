/// <reference types="node" />
/**
 * T-223 형태 날(L·U_atrium·wide) 점검: 가로 스크롤·미니맵 폭·ㄷ자 난간 노출(자리→게이트 0-1 BFS, glass 칸 좌우 접촉)·선물/부탁 결정성(콘텐츠 2회 빌드 비교).
 *   QA_LIVE=1 bash tests/run-t196.sh v5shape [끝 일=60]
 */
import { buildDayContent } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { parseShapes, shapeForDay } from '../../src/content/layoutGen/v4shape';
import { loadTables } from '../lib/t141content';
import { CAMERA_VIEW, LOGICAL_WIDTH } from '../../src/config/display';
import { DaySim } from '../../src/core/day/daySim';

const T = loadTables(process.env['QA_DATA_DIR'] ?? 'data');
const TO = Number(process.argv[2] ?? 60);
const cfg = parseShapes(T['layout'] as any);
const mk = (d: number) => buildDayContent(T as any, d, [], { levelProvider: createLevelProvider({ generate: true }), missionsV3: true, genderFacilities: true, playerVariant: 'm', tours: 'auto' });
const rows: any[] = [];
let detDiff = 0, fallback = 0;
for (let d = 1; d <= TO; d++) {
  const c = mk(d), c2 = mk(d);
  const strip = (x: any) => JSON.stringify(x.v5 ?? null);
  if (strip(c) !== strip(c2) || c.floor.level.rows.join() !== c2.floor.level.rows.join()) detDiff++;
  if (c.layout?.source !== 'generated' && d > 2) fallback++;
  const prev = d > 1 ? mk(d - 1).rankId : c.rankId;
  const want = cfg && d > 2 ? shapeForDay(cfg, d, c.rankId, prev) : 'tall';
  const sim = new DaySim(c, { view: CAMERA_VIEW }, `qa223-shape-${d}`);
  const map = sim.floor.map, W = map.width, H = map.height;
  const scrolls = !!sim.floor.camera?.scrollsHorizontally;
  const seat = c.spots['player_seat']?.tile ?? c.playerSeat, gate = c.leave.gate.spot;
  const nearRail = (x: number, y: number) => map.kinds[y * W + x - 1] === 'glass' || map.kinds[y * W + x + 1] === 'glass';
  const cost = new Int32Array(W * H).fill(1 << 30); const dq = [seat.y * W + seat.x]; const front: number[] = []; cost[dq[0]!] = 0; let hd = 0;
  while (hd < dq.length || front.length) {
    const i = front.length ? front.pop()! : dq[hd++]!; const x = i % W, y = (i - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H || !map.walkable[ny * W + nx]) continue;
      const j = ny * W + nx, w = nx > 0 && nx < W - 1 && nearRail(nx, ny) ? 1 : 0;
      if (cost[i]! + w < cost[j]!) { cost[j] = cost[i]! + w; (w === 0 ? front : dq).push(j); }
    }
  }
  const glass = map.kinds.filter((k) => k === 'glass').length;
  const shape = scrolls ? (want === 'tall' ? 'wide?' : want) : 'tall';
  rows.push({ d, rank: c.rankId, want, shape, scrolls, W, H, miniFits: W + 4 <= LOGICAL_WIDTH, exp: cost[gate.y * W + gate.x]! >= 1 << 30 ? 'noPath' : cost[gate.y * W + gate.x], glass, gifts: (c as any).v5?.gifts?.offers.length ?? 0, walker: (c as any).v5?.walker?.ids.length ?? 0, ll: (c as any).v5?.longLook?.atSec.length ?? 0 });
}
console.log(`일 ${TO}, 결정성 불일치 ${detDiff}, 폴백(생성 아님, 3일~) ${fallback}`);
const by: Record<string, any[]> = {};
for (const r of rows) (by[r.shape] ??= []).push(r);
for (const [k, v] of Object.entries(by)) console.log(`${k}: ${v.length}일 [${v.map((r) => r.d).join(',')}] 폭 최대 ${Math.max(...v.map((r) => r.W))} 높이 최대 ${Math.max(...v.map((r) => r.H))} 스크롤 ${v.filter((r) => r.scrolls).length} 미니맵폭OK ${v.filter((r) => r.miniFits).length} 난간노출 ${v.map((r) => r.exp).join(',')}`);
const mism = rows.filter((r) => r.want !== 'tall' && !r.scrolls).map((r) => `${r.d}(${r.want}->tall 폴백)`);
console.log('추첨 형태가 tall로 폴백한 날:', mism.join(' ') || '없음', '| 추첨 tall인데 스크롤:', rows.filter((r) => r.want === 'tall' && r.scrolls).map((r) => r.d).join(',') || '없음');
console.log('U 노출 >4:', rows.filter((r) => r.want === 'U_atrium' && r.scrolls && (r.exp === 'noPath' || r.exp > 4)).map((r) => r.d).join(',') || '없음');
