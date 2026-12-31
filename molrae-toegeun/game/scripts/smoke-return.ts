/** T-456~458 다시 오게 하는 요소: 내일 예고·오늘의 사무실·사진첩(순수 규칙) */
import { CAMERA_VIEW } from '../src/config/display';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { hidePlanOf, todayDeckOf, todayDef, todayTables } from '../src/content/hideDay';
import { teaserLine, teaserOf } from '../src/content/teaser';
import { mergedStrings } from '../src/content/strings';
import { DaySim } from '../src/core';
import { findPath } from '../src/core/pathfinding';
import { ALBUM, shotOf, type Album, type CaughtFacts } from '../src/meta/album';
import { addTry, todayShare, type TodayLog } from '../src/meta/todayLog';
import { textMeasurer } from './lib/headlessText';
import { readFileSync, readdirSync } from 'node:fs';

let bad = 0;
const check = (n: string, l: readonly string[], info = '') => { if (l.length) bad++; console.log(`${l.length ? 'FAIL' : 'PASS'}  ${n}  — ${l.length ? `${l.length}건 ${l.slice(0, 4).join(' | ')}` : info}`); };
const T = Object.fromEntries(readdirSync('data').filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(`data/${f}`, 'utf8')) as unknown])) as unknown as Tables, S: Record<string, unknown> = {};
Object.assign(S, mergedStrings(T).strings);
const str = { has: (k: string) => typeof S[k] === 'string', t: (k: string, v: Readonly<Record<string, string | number>> = {}) => Object.entries(v).reduce((a, [x, y]) => a.split(`{${x}}`).join(String(y)), String(S[k] ?? `<${k}>`)) };

// 내일 예고
const line = Array.from({ length: 64 }, (_, i) => teaserLine(T, i + 1, str));
check('내일 예고 문구 빠짐·빈 자리 없음', line.flatMap((l, i) => (/[<{]/.test(l) ? [`${i + 1}일 ${l}`] : [])), `64일 중 ${line.filter(Boolean).length}일에 표시`);
const px = textMeasurer(process.cwd(), 'mt-pixel-10');
check('예고가 결과 화면 한 줄에 들어감', line.filter((l) => l && px(l, 0).w > 144), `최대 ${Math.max(...line.map((l) => l.length))}자`);
check('첫 5일은 날마다 새것', [1, 2, 3, 4, 5].filter((d) => !teaserOf(T, d)?.fresh && d !== 5).map(String), line.slice(0, 5).join(' / '));

// 오늘의 사무실
const D = todayDef(T)!, days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)), err: string[] = [], rows = new Map<string, string>();
for (const ymd of days) {
  const { deck } = todayDeckOf(D, ymd), w: string[] = [], t = todayTables(T, D, deck) as Tables;
  if (rows.has(JSON.stringify(deck))) continue;
  const c = buildDayContent(t, D.day, w), c2 = buildDayContent(todayTables(T, D, deck) as Tables, D.day, []), sim = new DaySim(c, { view: CAMERA_VIEW }, `today-${ymd}`);
  rows.set(JSON.stringify(deck), c.floor.level.rows.join('') + c.missions.map((m) => m.id).join());
  if (w.length) err.push(`${ymd} 경고 ${w[0]}`);
  if (JSON.stringify(c.floor.level.rows) !== JSON.stringify(c2.floor.level.rows)) err.push(`${ymd} 다시 만들면 다름`);
  if (c.missions.length !== 3 || c.missions.some((m) => !(m.spot.x === c.playerSeat.x && m.spot.y === c.playerSeat.y) && !findPath(sim.floor.map, c.playerSeat, m.spot))) err.push(`${ymd} 할 일 못 감`);
  if (!findPath(sim.floor.map, c.playerSeat, c.leave.gate.spot)) err.push(`${ymd} 출구 못 감`);
  if (!c.floor.level.npcs.some((n) => n.habit === deck.habit)) err.push(`${ymd} 버릇 없음`);
}
check('오늘의 사무실 60일: 만들기·길·버릇', err, `층 ${rows.size}종`);
check('층이 서로 다름', new Set(rows.values()).size < rows.size * 0.8 ? [`${new Set(rows.values()).size}/${rows.size}`] : [], `${new Set(rows.values()).size}/${rows.size}`);
check('이어지는 날 버릇이 다름', days.filter((d, i) => i > 0 && todayDeckOf(D, d).deck.habit === todayDeckOf(D, days[i - 1]!).deck.habit));
check('본편 층은 그대로', hidePlanOf(T, 14, false)!.twist === undefined ? ['?'] : []);
let l: TodayLog = { ymd: '2027-01-02', marks: '', tries: 0, firstTry: 0, best: 0 };
for (const [o, s] of [[false, 20], [false, 30], [true, 52.34], [true, 61], [true, 48.1]] as const) l = addTry(l, o, s);
check('도전 기록', l.marks === 'xxooo' && l.firstTry === 3 && l.best === 48.1 && l.tries === 5 ? [] : [JSON.stringify(l)]);
const sh = todayShare(str, l, 'grudge', null);
check('공유 글', /[<{]/.test(sh) || !sh.includes('🟥🟥🟩') ? [sh] : [], sh.split('\n').join(' / '));

// 사진첩: 모든 칸이 나올 수 있고, 없는 것부터 채워짐
const F: CaughtFacts = { by: 'team_lead', habit: 'call', leaving: true, busy: false, nearCover: true, sec: 40 };
let a: Album = {}; const got: string[] = [];
for (let i = 0; i < 6; i++) { const id = shotOf(F, a)!; got.push(id); a = { ...a, [id]: { day: 9, boss: 'teamlead_f' } }; }
check('사진: 없는 칸 우선', got.join() === 'call,leave,near,lead,call,call' ? [] : [got.join()], got.join());
check('사진 문구', ALBUM.flatMap((x) => [`album.${x.id}`, `album.${x.id}.tip`]).filter((k) => !str.has(k)), `${ALBUM.length}칸`);
if (bad) { console.error(`실패 ${bad}건`); process.exit(1); }
