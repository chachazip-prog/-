/**
 * T-242(REQ-039) 서버 소셜 진입점 — 초기 번들에 들어가므로 가볍게 유지. 통신·화면은 ./net, ./fx, ./resultUi를 동적 import한다.
 * 플래그가 꺼져 있으면(기본) 아무것도 하지 않고, 판·결과 화면은 지금과 똑같다.
 */
import { cloud } from '../cloud';
import { getDataTables } from '../data/loader';
import { getPlatform } from '../platform';
import { GHOST_ID_RE, compareChallenge, counterText, socialConfig, type SocialConfig } from './config';
import { debugParam } from '../config/debugQuery';

let cached: SocialConfig | null = null;

/** 로컬 mock·개발 전용: ?social=1 이면 소셜 3기능 플래그를 켠 것으로 봄(서버 주소는 ?cloud=1&cloudUrl=… 로 따로). 토스 환경에서는 무시 */
function devForce(): boolean {
  let mock = false;
  try { mock = getPlatform().name === 'mock'; } catch { /* 초기화 전 */ }
  if (!mock && !import.meta.env.DEV) return false;
  return debugParam('social') === '1'; // T-329: 개발·미리보기 빌드만
}

export function social(): SocialConfig {
  if (cached) return cached;
  let t: Readonly<Record<string, unknown>> = getDataTables();
  if (devForce()) {
    const s = (t['social'] ?? {}) as Record<string, Record<string, unknown>>;
    t = { ...t, social: { ...s, enabled: true, ghost: { ...s['ghost'], enabled: true }, notes: { ...s['notes'], enabled: true }, counter: { ...s['counter'], enabled: true } } };
  }
  cached = socialConfig(t, cloud().on);
  return cached;
}

export const socialAnyOn = (): boolean => { const s = social(); return s.ghost.on || s.notes.on || s.counter.on; };

/** 받은 도전장으로 하는 판 */
export interface GhostRun {
  readonly id: string;
  readonly day: number;
  /** 보낸 사람 판 시간(0.1초) */
  readonly timeDs: number;
  readonly boost: boolean;
  readonly look: number;
  readonly nick: number;
  readonly floorKey: string;
  readonly path: string;
  /** D-198 체험 판(못 연 일차): 진행·별·월급·랭킹·도감·칭호·미션 기록·카운터 반영 없음 */
  readonly practice: boolean;
  /** T-282 보낸 사람이 '고자질 동료로 빌려주기'를 고름(기본 꺼짐) */
  readonly lend?: boolean;
  /** T-282 친구 고자질 동료 판: 고스트 숨김. route = 친구 순찰(null = 들를 곳 부족 → 기본 자리 동료) */
  readonly snitch?: { readonly route: import('../core/patrol').NpcDef | null };
}

let armed: GhostRun | null = null;

/** 도전 시작 직전(출근 준비 또는 판으로 넘어가기 전) 한 번 */
export function armGhostRun(run: GhostRun | null): void { armed = run; }

/** 판 시작 때 꺼냄(같은 일차일 때만). 꺼내면 지움 */
export function takeGhostRun(day: number): GhostRun | null {
  const r = armed;
  armed = null;
  return r && r.day === day ? r : null;
}

/** 진입 링크(?gc=id)의 도전장 id. 형식이 다르면 null(링크에는 무작위 id만, 식별 정보 없음) */
export function ghostIdFromUrl(url: string, param: string): string | null {
  const q = url.indexOf('?');
  if (q < 0) return null;
  try {
    const v = new URLSearchParams(url.slice(q + 1).split('#')[0]).get(param);
    return v && GHOST_ID_RE.test(v) ? v : null;
  } catch { return null; }
}

export type Incoming = { readonly run: Omit<GhostRun, 'practice'>; readonly fromInbox: boolean } | { readonly error: 'expired' | 'unavailable'; readonly id: string };

let incoming: Promise<Incoming | null> | null = null;
let incomingShown = false;

/** 앱 실행당 한 번: 링크로 받은 도전장(없으면 보관함의 가장 최근 것). 기능이 꺼졌으면 null */
export function incomingGhost(): Promise<Incoming | null> {
  if (incomingShown) return Promise.resolve(null);
  if (!incoming) {
    incoming = social().ghost.on
      ? import('./net').then((m) => m.intakeGhost(ghostIdFromUrl(getPlatform().initialUrl(), social().ghost.linkParam))).catch(() => null)
      : Promise.resolve(null);
  }
  return incoming;
}

/** 도전장 창을 이미 띄웠음(같은 실행에서 다시 띄우지 않음) */
export function markIncomingShown(): void { incomingShown = true; }

/** BUG-047: 도전 비교 한 줄(결과 패널 본문에 넣음 — 서버 없이 계산). 도전 판이 아니면 '' */
export function challengeLine(str: { has(k: string): boolean; t(k: string, v?: Readonly<Record<string, string | number>>): string }, run: GhostRun | null, r: { outcome: string; timeSec: number }): string {
  if (!run) return '';
  const o = compareChallenge(r.outcome !== 'caught', r.timeSec, run.timeDs);
  const [key, vars] = o.kind === 'win' ? ['ghost.result_win', { sec: o.diffSec.toFixed(1) }] as const
    : o.kind === 'tie' ? ['ghost.result_tie', {}] as const
    : o.kind === 'lose' ? ['ghost.result_lose', { sec: o.diffSec.toFixed(1) }] as const : ['ghost.result_lose_caught', {}] as const;
  return str.has(key) ? str.t(key, vars) : '';
}

/** T-263 결과 공유 문구용 칼퇴 카운터 값. 카운터 꺼짐(서버 꺼짐 포함)·서버 안 닿음·최소 미만이면 null. 통신 모듈은 켜졌을 때만 동적 import */
export async function counterShareN(): Promise<number | null> {
  const S = social();
  if (!S.counter.on) return null;
  try {
    const net = await import('./net');
    if (!(await net.reachable())) return null;
    return counterText(S.counter, await net.todayCount())?.n ?? null;
  } catch { return null; }
}
