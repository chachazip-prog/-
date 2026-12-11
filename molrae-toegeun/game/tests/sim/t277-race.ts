/// <reference types="node" />
/** T-277 QA: 레이스 위조 4종(받는 기기 검사) + 서버(삭제·예산 컷오프). 실행: bash tests/run-t277.sh */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDayContent, type Tables } from '../../src/content/buildDay';
import { createLevelProvider } from '../../src/content/levelProvider';
import { RACE_KEY_RE, checkRaceEntry, raceConfig, raceFloorOf, raceKeyOf, raceSeed, raceVirtualDay, raceYmd, type RaceEntry, type RaceFloor } from '../../src/live/race';
import { socialConfig } from '../../src/social/config';
import { GhostRecorder, toBase64 } from '../../src/social/ghostPath';
import { handle } from '../../../server/src/index';
import type { Env } from '../../../server/src/env';
import { fakeD1, fakeKV } from '../../../server/tests/fakes';

type O = Record<string, unknown>;
const ROOT = process.cwd();
const tables: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) tables[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
let fails = 0, total = 0;
const check = (n: string, ok: boolean, d = ''): void => { total++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  — ${d}` : ''}`); if (!ok) fails++; };

const lv = tables['live'] as O;
const on: Tables = { ...tables, social: { ...(tables['social'] as O), enabled: true }, live: { ...lv, enabled: true, ghostRace: { ...(lv['ghostRace'] as O), enabled: true } } };
const cfg = raceConfig(on, true);
const rec = socialConfig(on, true).ghost.rec;
const gen = ((tables['layout'] as O)['generatorVersion'] as number) ?? 0;
const SCHEMA = join(ROOT, '../server/schema.sql');
const ORIGIN = 'https://mini.example', T0 = 1_800_000_000;
const mkEnv = (over: Partial<Env> = {}): Env => ({ DB: fakeD1(SCHEMA), CONFIG: fakeKV({}), MODE: 'mock', ALLOWED_ORIGINS: ORIGIN, ...over });
async function call(env: Env, path: string, body?: unknown, token?: string, method = 'POST'): Promise<{ status: number; j: O }> {
  const headers: Record<string, string> = { Origin: ORIGIN, 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const init: RequestInit = { method, headers }; if (body !== undefined) init.body = JSON.stringify(body);
  const res = await handle(new Request(`https://api.example${path}`, init), env, T0);
  const t = await res.text(); return { status: res.status, j: (t ? JSON.parse(t) : {}) as O };
}
const sess = async (env: Env, k: string) => (await call(env, '/v1/session', { anonKey: k })).j['token'] as string;
const ymdT0 = new Date((T0 + 9 * 3600) * 1000).toISOString().slice(0, 10).replace(/-/g, '');
const mkPath = (n: number) => btoa(String.fromCharCode(1, 0, 0x88, 10, 10, ...Array(n - 1).fill(0)));

// ── 경로 합성(독립 구현: 4방향 BFS 타일 경로 → 등속 표본)
function bfs(f: RaceFloor): { path: [number, number][]; exits: [number, number][] } | null {
  const W = f.width, H = f.height, prev = new Int32Array(W * H).fill(-2), q: number[] = [];
  const s = f.seat.y * W + f.seat.x; prev[s] = -1; q.push(s);
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!, x = c % W, y = (c - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx; if (prev[n] !== -2 || f.walkable[n] !== 1) continue; prev[n] = c; q.push(n);
    }
  }
  const exits: [number, number][] = [];
  let best = -1;
  for (const c of q) if (f.zones[c] === f.exitZone) { exits.push([c % W, (c - (c % W)) / W]); if (best < 0) best = c; }
  if (best < 0) return null;
  const path: [number, number][] = [];
  for (let c = best; c !== -1; c = prev[c]!) path.push([c % W + 0.5, (c - (c % W)) / W + 0.5]);
  return { path: path.reverse(), exits };
}
const lenOf = (p: [number, number][]) => p.slice(1).reduce((a, b, i) => a + Math.hypot(b[0] - p[i]![0], b[1] - p[i]![1]), 0);
const at = (p: [number, number][], d: number): [number, number] => {
  let rem = d; for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]); if (rem <= l) { const t = l === 0 ? 0 : rem / l; return [p[i - 1]![0] + (p[i]![0] - p[i - 1]![0]) * t, p[i - 1]![1] + (p[i]![1] - p[i - 1]![1]) * t]; } rem -= l; }
  return p[p.length - 1]!;
};
/** 폴리라인을 v칸/초로 걷고 끝에서 대기, 총 sec초. hook으로 순간이동 주입 */
function synth(p: [number, number][], v: number, sec: number, hook?: (t: number, pos: [number, number]) => [number, number]): RaceEntry {
  const r = new GhostRecorder(rec); const n = Math.round(sec / rec.sampleSec);
  for (let i = 0; i < n; i++) { const t = i * rec.sampleSec; let pos = at(p, v * t); if (hook) pos = hook(t, pos); r.feed(t, pos[0], pos[1], 'walk'); }
  return { timeDs: Math.round(sec * 10), look: 1, nick: 1, path: toBase64(r.encode()) };
}

type R = { ok: boolean; reason?: string };
const results: Record<string, R[]> = { control: [], wall: [], too_fast: [], no_exit: [], teleport: [] };
const serverOk: boolean[] = [];
const envF = mkEnv({ DAILY_WRITE_BUDGET: '100000' });
const tokF = await sess(envF, 'qa-forger-0001');
let floors = 0, seq = 0;
for (let k = 0; k < 14; k++) {
  const ymd = raceYmd(Date.parse('2027-02-01T03:00:00Z') + k * 86400_000), d = raceVirtualDay(cfg, ymd);
  const c = buildDayContent(tables as Tables, d, [], { levelProvider: createLevelProvider({ generate: true, seedOverride: raceSeed(cfg, ymd) }), missionsV3: true });
  const f = raceFloorOf(c); const b = bfs(f); if (!b) continue; floors++;
  const key = raceKeyOf(ymd, gen, c.floor.level.rows); if (!RACE_KEY_RE.test(key)) check('층 키 형식', false, key);
  const v = f.speed, L = lenOf(b.path), safe = Math.max(f.minSec * 1.2, 22);
  results['control']!.push(checkRaceEntry(cfg, rec, f, synth(b.path, v * 0.9, Math.max(safe, L / (v * 0.9) + 1))));
  const wallCross = (a: [number, number], z: [number, number]) => { for (let t = 0; t <= 1; t += 0.02) { const x = a[0] + (z[0] - a[0]) * t, y = a[1] + (z[1] - a[1]) * t; if (f.walkable[Math.floor(y) * f.width + Math.floor(x)] !== 1) return true; } return false; };
  const a0: [number, number] = [f.seat.x + 0.5, f.seat.y + 0.5];
  const ex = b.exits.map((e) => [e[0] + 0.5, e[1] + 0.5] as [number, number]).find((e) => wallCross(a0, e));
  const wallE = ex ? synth([a0, ex], v * 0.9, safe) : null;
  if (wallE) results['wall']!.push(checkRaceEntry(cfg, rec, f, wallE));
  const fastSec = L / (v * 1.9) + 0.4;
  const fastE = synth(b.path, v * 1.9, fastSec);
  results['too_fast']!.push(checkRaceEntry(cfg, rec, f, fastE));
  const cut = b.path.slice(0, Math.max(2, Math.floor(b.path.length * 0.6))); const cutEnd = cut[cut.length - 1]!;
  const nearExit = b.exits.some((e) => Math.abs(e[0] + 0.5 - cutEnd[0]) <= 2 && Math.abs(e[1] + 0.5 - cutEnd[1]) <= 2);
  const cutE = synth(cut, v * 0.9, safe);
  if (!nearExit) results['no_exit']!.push(checkRaceEntry(cfg, rec, f, cutE));
  const tpE = synth(b.path, v * 0.9, safe, (t, pos) => (t * v * 0.9 > L / 3 ? b.path[b.path.length - 1]! : pos));
  results['teleport']!.push(checkRaceEntry(cfg, rec, f, tpE));
  for (const e of [wallE, fastE, cutE, tpE]) {
    if (!e) continue;
    const kk = `r${ymdT0}-g${gen}-${(0x10000000 + seq++).toString(16)}`;
    const r = await call(envF, '/v1/race/put', { k: kk, timeDs: e.timeDs, path: e.path }, tokF);
    serverOk.push(r.status === 200 || r.status === 429);
  }
}
const sum = (a: R[]) => ({ n: a.length, rejected: a.filter((x) => !x.ok).length, reasons: Object.fromEntries([...new Set(a.map((x) => (x.ok ? 'OK' : x.reason!)))].map((r) => [r, a.filter((x) => (x.ok ? 'OK' : x.reason) === r).length])) });
const S = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, sum(v)]));
console.log(`floors=${floors}`);
check('대조: 정상 경로(0.9배속·BFS)는 전부 통과', S['control']!.n >= 10 && S['control']!.rejected === 0, JSON.stringify(S['control']));
for (const [k, label] of [['wall', '벽 통과'], ['too_fast', '최단 미만'], ['no_exit', '출구 미도달'], ['teleport', '순간이동']] as const)
  check(`위조 ${label}: 전부 걸러냄`, S[k]!.n >= 8 && S[k]!.rejected === S[k]!.n, JSON.stringify(S[k]));
check('위조 경로는 서버 형식 검사 통과(걸러내기는 받는 기기 책임)', serverOk.length >= 30, `${serverOk.filter(Boolean).length}/${serverOk.length}`);

// ── 서버: 삭제 후 내 행 0
{
  const env = mkEnv({ DAILY_WRITE_BUDGET: '1000' });
  const key = `r${ymdT0}-g3-0123abcd`;
  const a = await sess(env, 'qa-del-user-A001'), b = await sess(env, 'qa-del-user-B001');
  await call(env, '/v1/race/put', { k: key, timeDs: 400, path: mkPath(200) }, a);
  await call(env, '/v1/race/put', { k: key, timeDs: 380, path: mkPath(190) }, a);
  await call(env, '/v1/race/put', { k: key, timeDs: 420, path: mkPath(210) }, b);
  const rows = async () => (await env.DB.prepare('SELECT user_id, ymd FROM race_runs').all<{ user_id: string; ymd: string }>()).results;
  const before = await rows();
  const aId = (await env.DB.prepare('SELECT user_id FROM race_runs WHERE time_ds = 380').first<{ user_id: string }>())?.user_id ?? '';
  await env.DB.prepare('INSERT INTO race_runs(ymd, user_id, floor_key, time_ds, look, nick, path, puts, created_at) VALUES(?1, ?2, ?3, 300, 1, 1, ?4, 1, ?5)').bind('20000101', aId, 'r20000101-g3-0123abcd', mkPath(150), T0 - 86400).run();
  const mid = (await rows()).filter((r) => r.user_id === aId).length;
  const del = await call(env, '/v1/me/delete', {}, a);
  const after = await rows();
  check('삭제: 내 행 2(오늘+어제) → 0, 남의 행 유지', aId !== '' && mid === 2 && del.status === 200 && after.filter((r) => r.user_id === aId).length === 0 && after.length === 1 && before.length === 2, `내 행 ${mid}→${after.filter((r) => r.user_id === aId).length}, 전체 ${before.length + 1}→${after.length}`);
  const topRes = await call(env, `/v1/race/top?k=${key}`, undefined, undefined, 'GET');
  check('삭제 후 top 응답에 내 기록 없음', (topRes.j['runs'] as O[]).length === 1 && (topRes.j['runs'] as O[])[0]!['timeDs'] === 420);
  const env2 = mkEnv({ DAILY_WRITE_BUDGET: '10' });
  const c = await sess(env2, 'qa-del-user-C001');
  await call(env2, '/v1/race/put', { k: key, timeDs: 400, path: mkPath(200) }, c);
  await env2.DB.prepare('UPDATE usage SET writes = 10').run();
  const del2 = await call(env2, '/v1/me/delete', {}, c);
  const left = (await env2.DB.prepare('SELECT COUNT(*) AS n FROM race_runs').first<{ n: number }>())?.n;
  check('삭제: 하루 쓰기 예산 100% 소진 시에도 삭제 가능', del2.status === 200 && left === 0, `status ${del2.status} 남은 행 ${left}`);
}

// ── 서버: 예산 0.5에서 레이스만 멈춤, 소셜은 0.6까지 계속
{
  const env = mkEnv({ DAILY_WRITE_BUDGET: '100' });
  const day = new Date(T0 * 1000).toISOString().slice(0, 10);
  const key = `r${ymdT0}-g3-0123abcd`;
  const tk = await sess(env, 'qa-budget-user-1'), tk2 = await sess(env, 'qa-budget-user-2');
  await env.DB.prepare('INSERT OR REPLACE INTO usage(day, writes) VALUES(?1, 48)').bind(day).run();
  const used = async () => (await env.DB.prepare('SELECT writes FROM usage WHERE day = ?1').bind(day).first<{ writes: number }>())?.writes;
  const p1 = await call(env, '/v1/race/put', { k: key, timeDs: 400, path: mkPath(200) }, tk);
  const w1 = await used();
  await env.DB.prepare('UPDATE usage SET writes = 50 WHERE day = ?1').bind(day).run();
  const cnt = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM race_runs').first<{ n: number }>())?.n;
  const rowsBefore = await cnt();
  const p2 = await call(env, '/v1/race/put', { k: key, timeDs: 390, path: mkPath(195) }, tk2);
  check('예산 50% 미만: 레이스 put 성공', p1.status === 200 && w1 === 49, `status ${p1.status} writes ${w1}`);
  check('예산 50% 도달: 레이스 put 503 race_paused, 행·예산 증가 없음', p2.status === 503 && p2.j['error'] === 'race_paused' && rowsBefore === (await cnt()) && (await used()) === 50, `${p2.status} ${p2.j['error']}`);
  const tp = await call(env, '/v1/race/top?k=' + key, undefined, undefined, 'GET'), fr = await call(env, '/v1/race/friends', { k: key, ghostIds: [] }, tk);
  check('레이스 읽기(top·friends)는 계속', tp.status === 200 && fr.status === 200);
  const gh = await call(env, '/v1/ghost/create', { floorKey: 'd16-g3-0123abcd', day: 16, timeDs: 400, boost: 0, path: mkPath(200) }, tk);
  check('같은 시점(50%) 소셜 쓰기(도전장) 계속', gh.status === 200, String(gh.status));
  await env.DB.prepare('UPDATE usage SET writes = 60 WHERE day = ?1').bind(day).run();
  const gh2 = await call(env, '/v1/ghost/create', { floorKey: 'd17-g3-0123abcd', day: 17, timeDs: 400, boost: 0, path: mkPath(200) }, tk);
  check('60%에서는 소셜도 social_paused(순서: 레이스 → 소셜)', gh2.status === 503 && gh2.j['error'] === 'social_paused', `${gh2.status} ${gh2.j['error']}`);
}
console.log(`\n[t277] ${total - fails}/${total} PASS`);
process.exit(fails ? 1 : 0);
