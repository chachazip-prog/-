/**
 * T-225 ③ 캐릭터 변화 데이터 읽기·적용. 키: ranks.json ranks[].look·perk(없으면 off).
 * 능력은 직급 순서대로 누적. 적용은 판 시작 전 콘텐츠 수치만 바꿈(판 RNG 미사용, 결정적).
 */
import type { DayContent } from '../core/day/types';
import type { GrowthDef, LookDef, PerkDef, PerkEffect } from '../core/day/growth';
import { perkValue } from '../core/day/growth';

type O = Record<string, unknown>;
const obj = (v: unknown): O => (v && typeof v === 'object' && !Array.isArray(v) ? v as O : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string): string => (typeof v === 'string' && v !== '' ? v : d);
interface Warn { push(msg: string): void }

const TYPES = ['minimapMissionIcons', 'packSecDelta', 'disguiseSettleSecDelta', 'closeCallWindowAddSec', 'excuseTimeAddSec', 'firstMissionProgressMul', 'none'] as const;

function perkOf(rankId: string, p: O, warn: Warn): PerkDef | null {
  const e = obj(p['effect']);
  const type = e['type'];
  if (!TYPES.includes(type as typeof TYPES[number])) { warn.push(`ranks.${rankId}.perk.effect.type 알 수 없음 → 무시`); return null; }
  const id = str(p['id'], `perk_${rankId}`);
  const effect = (type === 'minimapMissionIcons' || type === 'none' ? { type } : { type, value: num(e['value'], 0) }) as PerkEffect;
  return { id, rankId, nameKey: str(p['nameKey'], `perk.${id}.name`), descKey: str(p['descKey'], `perk.${id}.desc`), effect };
}

/** 오늘 직급의 외형·능력. 어느 직급에도 look·perk가 없으면 undefined */
export function growthOf(tables: Readonly<Record<string, unknown>>, rankId: string, warn: Warn = { push: () => {} }): GrowthDef | undefined {
  const ranks = arr(obj(tables['ranks'])['ranks']).map(obj).sort((a, b) => num(a['order'], 0) - num(b['order'], 0));
  if (!ranks.some((r) => r['look'] !== undefined || r['perk'] !== undefined)) return undefined;
  const idx = ranks.findIndex((r) => r['id'] === rankId);
  if (idx < 0) return undefined;
  const perks: PerkDef[] = [], newPerks: PerkDef[] = [];
  const desk: string[] = [];
  let look: LookDef | null = null;
  for (let i = 0; i <= idx; i++) {
    const r = ranks[i]!, id = str(r['id'], '');
    const lp = arr(r['perk'] !== undefined && !Array.isArray(r['perk']) ? [r['perk']] : r['perk']).map(obj);
    for (const p of lp) {
      if (p['enabled'] === false) continue;
      const d = perkOf(id, p, warn);
      if (!d) continue;
      perks.push(d);
      if (i === idx) newPerks.push(d);
    }
    const lk = obj(r['look']);
    for (const f of typeof lk['desk'] === 'string' ? [lk['desk']] : arr(lk['desk'])) if (typeof f === 'string') desk.push(f);
    if (Object.keys(lk).length > 0) {
      const pal: Record<string, string> = {};
      for (const [k, v] of Object.entries(obj(lk['palette']))) if (typeof v === 'string' && /^#?[0-9a-fA-F]{6}$/.test(v)) pal[k] = v.startsWith('#') ? v : `#${v}`;
      // 팔레트·소품은 마지막(가장 높은) 정의 직급 것, 책상은 누적
      const prev = look as LookDef | null;
      look = { palette: Object.keys(pal).length ? pal : (prev?.palette ?? {}), prop: typeof lk['prop'] === 'string' ? lk['prop'] : lk['prop'] === null ? null : (prev?.prop ?? null), desk: [], promoKey: i === idx && typeof lk['promoKey'] === 'string' ? lk['promoKey'] : null };
    }
  }
  if (look || desk.length) look = { ...(look ?? { palette: {}, prop: null, promoKey: null }), desk };
  return { perks, newPerks, look };
}

/** 콘텐츠 수치 능력 적용(가방·위장 안착·아슬아슬 창·추궁 시간). 능력이 없으면 그대로 반환 */
export function applyGrowth(c: DayContent, g: GrowthDef | undefined): DayContent {
  if (!g) return c;
  let out: DayContent = { ...c, growth: g };
  const pack = perkValue(g, 'packSecDelta');
  if (pack !== null) out = { ...out, leave: { ...out.leave, packSec: Math.max(0.3, out.leave.packSec + pack) } };
  const settle = perkValue(g, 'disguiseSettleSecDelta');
  const cc = perkValue(g, 'closeCallWindowAddSec');
  if (settle !== null || cc !== null) {
    const r = out.floor.rules;
    const sus = settle !== null ? { ...r.suspicion, disguiseSettleSec: Math.max(0, r.suspicion.disguiseSettleSec + settle) } : r.suspicion;
    const dis = cc !== null && r.disguise ? { ...r.disguise, closeCallWindowSec: [r.disguise.closeCallWindowSec[0], r.disguise.closeCallWindowSec[1] + cc] as const } : r.disguise;
    out = { ...out, floor: { ...out.floor, rules: { ...r, suspicion: sus, ...(dis ? { disguise: dis } : {}) } } };
  }
  const ex = perkValue(g, 'excuseTimeAddSec');
  if (ex !== null && out.fun?.excuse) out = { ...out, fun: { ...out.fun, excuse: { ...out.fun.excuse, timeLimitSec: out.fun.excuse.timeLimitSec + ex } } };
  return out;
}
