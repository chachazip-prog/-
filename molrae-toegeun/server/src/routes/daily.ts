/**
 * T-271(REQ-040 1단계, D-206·D-207) ②감사 주간 + ⑤오늘의 상사 성격 — 오늘의 변형 id 계산(KST 0시 cron)·조회.
 * - 서버는 id만 정한다. 수치(손잡이)는 클라이언트 데이터(game/data/live.json). 규칙 값도 같은 파일에서 읽는다(서버 하드코딩 없음).
 * - 감사(D-207 고무줄): 어제 전국 적발 비율 = caught ÷ (칼퇴 + caught)를 최근 7일 중앙값과 비교.
 *   중앙값 −lowCatchDelta 이하(잘 빠져나감) → lowCatchMeans(audit_week, 어려움) / +highCatchDelta 이상(많이 걸림) → highCatchMeans(on_time_campaign, 쉬움).
 *   어제 표본 minSamples 미만·기준 날 부족이면 none. 같은 결과 maxConsecutiveDays 연속까지, 감사·캠페인 합 7일 중 maxDaysPer7일까지.
 * - 상사 성격: 날짜 해시로 pool에서 weight 비율대로 1개(전날과 같은 id 제외, 감사가 어려운 날엔 hard 성격 제외).
 * - 저장: KV 1키 `daily:current` = {date, audit, bossMood, hist[최근 7일]}. 하루 쓰기 1회(이미 오늘 값이면 안 씀). D1 쓰기 0.
 */
import liveData from '../../../game/data/live.json';
import type { Env } from '../env';
import { kstDay } from './social';

export const DAILY_KEY = 'daily:current';

type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const fin = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v ? v : d);

export interface MoodDef { id: string; kind: string; weight: number }
export interface DailyRules {
  minSamples: number;
  lowCatchDelta: number;
  highCatchDelta: number;
  lowCatchMeans: string;
  highCatchMeans: string;
  maxConsecutiveDays: number;
  maxDaysPer7: number;
  /** 감사 id → kind(hard/easy/normal) */
  auditKinds: Record<string, string>;
  pool: MoodDef[];
  avoidHardOnAuditHard: boolean;
}

/** live.json dailyVariants에서 규칙 읽기(값이 없으면 사양서 값과 같은 안전값) */
export function dailyRules(live: unknown = liveData): DailyRules {
  const dv = obj(obj(live)['dailyVariants']);
  const a = obj(dv['audit']), m = obj(dv['bossMood']);
  const auditKinds: Record<string, string> = {};
  for (const v of arr(a['variants']).map(obj)) if (typeof v['id'] === 'string') auditKinds[v['id']] = str(v['kind'], 'normal');
  return {
    minSamples: fin(a['minSamples'], 300),
    lowCatchDelta: fin(a['lowCatchDelta'], 0.03),
    highCatchDelta: fin(a['highCatchDelta'], 0.03),
    lowCatchMeans: str(a['lowCatchMeans'], 'audit_week'),
    highCatchMeans: str(a['highCatchMeans'], 'on_time_campaign'),
    maxConsecutiveDays: fin(a['maxConsecutiveDays'], 2),
    maxDaysPer7: fin(a['maxDaysPer7'], 3),
    auditKinds,
    pool: arr(m['pool']).map(obj).filter((p) => typeof p['id'] === 'string')
      .map((p) => ({ id: p['id'] as string, kind: str(p['kind'], 'normal'), weight: Math.max(0, fin(p['weight'], 1)) })),
    avoidHardOnAuditHard: m['avoidHardOnAuditHard'] !== false,
  };
}

export interface DayCount { day: string; count: number; caught: number }
export interface DailyRecord { date: string; audit: string; bossMood: string }
export interface DailyState extends DailyRecord { hist: DailyRecord[] }

export function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) >> 1]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
};

/** 기준 중앙값에 필요한 최소 날 수 [추정: 사양에 없음. 서비스 첫 주 잡음 방지] */
export const MIN_BASELINE_DAYS = 3;

/**
 * 감사 결정. counts = 날짜별 합계(어제 포함 최근 8일 이상), hist = 최근 기록(새 것이 앞).
 * 기준선 = 어제를 뺀 앞 7일 중 표본이 minSamples 이상인 날의 비율 중앙값.
 */
export function pickAudit(rules: DailyRules, today: string, counts: readonly DayCount[], hist: readonly DailyRecord[]): string {
  const dayStr = (back: number) => new Date(Date.parse(today) - back * 86400_000).toISOString().slice(0, 10);
  const by = new Map(counts.map((c) => [c.day, c]));
  const y = by.get(dayStr(1));
  const total = (c: DayCount | undefined) => (c ? c.count + c.caught : 0);
  if (!y || total(y) < rules.minSamples) return 'none';
  const base: number[] = [];
  for (let b = 2; b <= 8; b++) { const c = by.get(dayStr(b)); if (c && total(c) >= rules.minSamples) base.push(c.caught / total(c)); }
  if (base.length < MIN_BASELINE_DAYS) return 'none';
  const delta = y.caught / total(y) - median(base);
  const cand = delta <= -rules.lowCatchDelta ? rules.lowCatchMeans : delta >= rules.highCatchDelta ? rules.highCatchMeans : 'none';
  if (cand === 'none') return 'none';
  // 상한: 같은 결과 연속 maxConsecutiveDays까지 / 감사·캠페인 합 7일 중 maxDaysPer7일까지(오늘 포함)
  const recent = hist.filter((h) => h.date < today && h.date >= dayStr(6));
  const prev = (b: number) => recent.find((h) => h.date === dayStr(b))?.audit ?? 'none';
  let run = 0;
  while (run < rules.maxConsecutiveDays && prev(run + 1) === cand) run++;
  if (run >= rules.maxConsecutiveDays) return 'none';
  if (recent.filter((h) => h.audit !== 'none').length + 1 > rules.maxDaysPer7) return 'none';
  return cand;
}

/** 상사 성격: 날짜 해시 × weight 비율. 전날 같은 id 제외, 감사 hard 날엔 hard 제외. 후보가 없으면 pool 첫 normal */
export function pickMood(rules: DailyRules, today: string, audit: string, prevMood: string | null): string {
  const hardDay = rules.avoidHardOnAuditHard && rules.auditKinds[audit] === 'hard';
  const cands = rules.pool.filter((p) => p.weight > 0 && p.id !== prevMood && !(hardDay && p.kind === 'hard'));
  if (cands.length === 0) return rules.pool.find((p) => p.kind === 'normal')?.id ?? 'plain';
  const total = cands.reduce((s, p) => s + p.weight, 0);
  let x = (fnv1a32(`mood-${today}`) / 0x100000000) * total;
  for (const p of cands) { if (x < p.weight) return p.id; x -= p.weight; }
  return cands[cands.length - 1]!.id;
}

export function computeDaily(rules: DailyRules, today: string, counts: readonly DayCount[], prev: DailyState | null): DailyState {
  const hist = (prev?.hist ?? []).filter((h) => h.date < today);
  const yesterday = new Date(Date.parse(today) - 86400_000).toISOString().slice(0, 10);
  const audit = pickAudit(rules, today, counts, hist);
  const prevMood = hist.find((h) => h.date === yesterday)?.bossMood ?? null;
  const bossMood = pickMood(rules, today, audit, prevMood);
  const rec = { date: today, audit, bossMood };
  return { ...rec, hist: [rec, ...hist].slice(0, 7) };
}

export function parseState(raw: string | null): DailyState | null {
  if (!raw) return null;
  try {
    const o = obj(JSON.parse(raw));
    if (typeof o['date'] !== 'string' || typeof o['audit'] !== 'string' || typeof o['bossMood'] !== 'string') return null;
    const hist = arr(o['hist']).map(obj).filter((h) => typeof h['date'] === 'string' && typeof h['audit'] === 'string' && typeof h['bossMood'] === 'string') as unknown as DailyRecord[];
    return { date: o['date'], audit: o['audit'], bossMood: o['bossMood'], hist };
  } catch { return null; }
}

/** cron(KST 0시): 오늘 값 계산 → KV 1회 쓰기. 이미 오늘 값이 있으면 쓰지 않음(재시도·중복 실행 안전) */
export async function runDailyCron(env: Env, nowSec: number): Promise<DailyState | null> {
  const today = kstDay(nowSec);
  const prev = parseState(await env.CONFIG.get(DAILY_KEY));
  if (prev?.date === today) return prev;
  const from = new Date(Date.parse(today) - 8 * 86400_000).toISOString().slice(0, 10);
  const rows = await env.DB.prepare('SELECT day, count, caught FROM kaltoe_daily WHERE day >= ?1 AND day < ?2').bind(from, today).all<DayCount>();
  const next = computeDaily(dailyRules(), today, rows.results, prev);
  await env.CONFIG.put(DAILY_KEY, JSON.stringify(next));
  return next;
}

/** /v1/config에 붙일 daily 블록. 오늘(KST) 값이 아니면 null(클라이언트 = 기본 난이도) */
export async function readDaily(env: Env, nowSec: number): Promise<DailyRecord | null> {
  const st = parseState(await env.CONFIG.get(DAILY_KEY));
  return st && st.date === kstDay(nowSec) ? { date: st.date, audit: st.audit, bossMood: st.bossMood } : null;
}
