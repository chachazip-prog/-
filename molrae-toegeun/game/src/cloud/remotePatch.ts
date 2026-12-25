/**
 * T-216 원격 설정 적용 — 순수 함수. 서버 JSON { v:1, version, set: { '테이블.경로': 값 } }을 허용 목록으로 걸러 데이터 테이블에 덮어쓴다.
 * 규칙: 허용 목록에 있는 경로만, 번들에 이미 있는 값만(새 키 추가 없음), 같은 종류만, 숫자는 min~max 안만, offOnly는 false만.
 * 한 항목이 어긋나면 그 항목만 버린다. 원래 테이블은 바꾸지 않고 바뀐 가지만 복사한 새 객체를 돌려준다.
 */
import type { RemoteAllow } from './settings';

export interface RemoteConfig { readonly v: 1; readonly version: string; readonly set: Readonly<Record<string, number | boolean | string>> }

export function parseRemoteConfig(raw: unknown): RemoteConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r['v'] !== 1 || typeof r['version'] !== 'string' || !r['set'] || typeof r['set'] !== 'object' || Array.isArray(r['set'])) return null;
  const set: Record<string, number | boolean | string> = {};
  for (const [k, v] of Object.entries(r['set'] as Record<string, unknown>)) {
    if (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean' || typeof v === 'string') set[k] = v as number | boolean | string;
  }
  return { v: 1, version: r['version'], set };
}

function getAt(root: unknown, keys: readonly string[]): unknown {
  let cur = root;
  for (const k of keys) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

function setAt(root: unknown, keys: readonly string[], value: unknown): unknown {
  if (keys.length === 0) return value;
  const [k, ...rest] = keys as [string, ...string[]];
  if (Array.isArray(root)) {
    const copy = root.slice();
    copy[Number(k)] = setAt(root[Number(k)], rest, value);
    return copy;
  }
  const o = root as Record<string, unknown>;
  return { ...o, [k]: setAt(o[k], rest, value) };
}

export interface PatchResult { readonly tables: Record<string, unknown>; readonly applied: string[]; readonly rejected: string[] }

export function applyRemotePatch(tables: Readonly<Record<string, unknown>>, cfg: RemoteConfig, allow: readonly RemoteAllow[]): PatchResult {
  let out: Record<string, unknown> = { ...tables };
  const applied: string[] = [], rejected: string[] = [];
  for (const [path, value] of Object.entries(cfg.set)) {
    const rule = allow.find((a) => a.path === path);
    const keys = path.split('.');
    const cur = getAt(out, keys);
    const ok = !!rule && typeof value === rule.kind && typeof cur === rule.kind
      && (rule.kind !== 'number' || ((rule.min === undefined || (value as number) >= rule.min) && (rule.max === undefined || (value as number) <= rule.max)))
      && (!rule.offOnly || value === false);
    if (!ok) { rejected.push(path); continue; }
    out = setAt(out, keys, value) as Record<string, unknown>;
    applied.push(path);
  }
  return { tables: out, applied, rejected };
}
