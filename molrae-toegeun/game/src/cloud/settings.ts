/**
 * T-216(D-182) 서버 연동 설정 — 순수 함수. 데이터 테이블 `server`(game/data/server.json, 기획 소유 — 아직 없음) + 빌드 환경 변수.
 * 테이블이 없으면 전부 꺼짐(지금 동작 그대로). 아래 기본값은 테이블에 값이 없을 때만 쓰는 안전값이다.
 */

export type CloudFeature = 'save' | 'inventory' | 'remoteConfig' | 'invites';
export const CLOUD_FEATURES: readonly CloudFeature[] = ['save', 'inventory', 'remoteConfig', 'invites'];

export interface RemoteAllow {
  /** '테이블.키.키'(배열은 숫자 키) */
  readonly path: string;
  readonly kind: 'number' | 'boolean' | 'string';
  readonly min?: number;
  readonly max?: number;
  /** boolean: 끄기(false)만 허용 — 원격으로 기능을 켜지 못하게 */
  readonly offOnly?: boolean;
}

export interface CloudSettings {
  /** 전체 스위치 && 주소가 있어야 true */
  readonly on: boolean;
  readonly baseUrl: string;
  readonly features: Readonly<Record<CloudFeature, boolean>>;
  readonly timeoutMs: number;
  readonly uploadMinIntervalSec: number;
  readonly configRefreshHours: number;
  readonly pauseHoursOnLimit: number;
  readonly inviteTokenParam: string;
  readonly allow: readonly RemoteAllow[];
}

const D = { timeoutMs: 3000, uploadMinIntervalSec: 60, configRefreshHours: 6, pauseHoursOnLimit: 24, inviteTokenParam: 'ir' };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const pos = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : d);

function parseAllow(v: unknown): RemoteAllow[] {
  if (!Array.isArray(v)) return [];
  const out: RemoteAllow[] = [];
  for (const x of v) {
    const a = obj(x);
    const path = a['path'], kind = a['kind'];
    if (typeof path !== 'string' || !/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/.test(path)) continue;
    if (kind !== 'number' && kind !== 'boolean' && kind !== 'string') continue;
    out.push({
      path, kind,
      ...(typeof a['min'] === 'number' ? { min: a['min'] } : {}),
      ...(typeof a['max'] === 'number' ? { max: a['max'] } : {}),
      ...(a['offOnly'] === true ? { offOnly: true } : {}),
    });
  }
  return out;
}

/**
 * override: 로컬 mock 전용 강제(?cloud=1 → 전부 켬, ?cloud=save,invites, ?cloudUrl=http://127.0.0.1:8787). 토스 환경에서는 null을 넘긴다
 */
export function cloudSettings(tables: Readonly<Record<string, unknown>>, envBaseUrl: string | undefined, override: { cloud?: string | null; cloudUrl?: string | null } | null): CloudSettings {
  const t = obj(tables['server']);
  const f = obj(t['features']);
  const rc = obj(t['remoteConfig']);
  let enabled = t['enabled'] === true;
  let baseUrl = (envBaseUrl || (typeof t['baseUrl'] === 'string' ? t['baseUrl'] : '')).replace(/\/+$/, '');
  const features: Record<CloudFeature, boolean> = { save: f['save'] === true, inventory: f['inventory'] === true, remoteConfig: f['remoteConfig'] === true, invites: f['invites'] === true };
  const o = (override?.cloud ?? '').trim();
  if (override && o) {
    if (o === '0') enabled = false;
    else {
      enabled = true;
      const list = new Set(o.split(',').map((x) => x.trim()));
      for (const k of CLOUD_FEATURES) features[k] = o === '1' || o === 'all' || list.has(k);
    }
    if (override.cloudUrl) baseUrl = override.cloudUrl.replace(/\/+$/, '');
  }
  const on = enabled && /^https?:\/\//.test(baseUrl);
  return {
    on, baseUrl,
    features: on ? features : { save: false, inventory: false, remoteConfig: false, invites: false },
    timeoutMs: pos(t['timeoutMs'], D.timeoutMs),
    uploadMinIntervalSec: pos(t['uploadMinIntervalSec'], D.uploadMinIntervalSec),
    configRefreshHours: pos(t['configRefreshHours'], D.configRefreshHours),
    pauseHoursOnLimit: pos(t['pauseHoursOnLimit'], D.pauseHoursOnLimit),
    inviteTokenParam: typeof t['inviteTokenParam'] === 'string' && /^[a-z]{1,8}$/.test(t['inviteTokenParam']) ? t['inviteTokenParam'] : D.inviteTokenParam,
    allow: parseAllow(rc['allow']),
  };
}
