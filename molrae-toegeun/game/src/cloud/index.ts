/**
 * T-216(D-182) 서버 연동 진입점 — 가볍게 유지(정적 import). 실제 통신은 ./sync를 필요할 때만 동적 import한다.
 * 원칙: 로컬 우선. 기능이 꺼졌거나(기본) 서버가 없거나 느리거나 오류여도 게임은 지금과 똑같이 돈다.
 * - 원격 설정은 '지난번에 받아 둔 것'을 앱 시작 때만 적용(판 도중 바뀌지 않음). 새로 받은 설정은 다음 실행부터
 * - 진행 복원도 이 기기가 새것일 때만 즉시, 아니면 다음 실행 때 적용
 */
import { getDataTables, replaceTables } from '../data/loader';
import { getPlatform } from '../platform';
import { cloudSettings, type CloudFeature, type CloudSettings } from './settings';

export const REMOTE_KEY = 'mt.cloud.remote.v1';
export const STAGED_KEY = 'mt.cloud.staged.v1';

let cached: CloudSettings | null = null;

function urlParam(name: string): string | null {
  try { return new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get(name); } catch { return null; }
}

export function cloud(): CloudSettings {
  if (cached) return cached;
  let mock = true;
  try { mock = getPlatform().name === 'mock'; } catch { /* 초기화 전 */ }
  const override = mock || import.meta.env.DEV ? { cloud: urlParam('cloud'), cloudUrl: urlParam('cloudUrl') } : null;
  cached = cloudSettings(getDataTables(), import.meta.env.VITE_CLOUD_BASE_URL as string | undefined, override);
  return cached;
}

export const cloudOn = (f: CloudFeature): boolean => cloud().features[f];

/**
 * 앱 시작 직후(씬 시작 전) 한 번. 네트워크 없음 — 기기 Storage만 읽는다.
 * ① 받아 둔 원격 설정을 허용 목록으로 걸러 적용 ② 지난 실행에서 미뤄 둔 진행 복원 적용
 */
export async function cloudStartupLocal(): Promise<void> {
  const c = cloud();
  if (!c.on) return;
  const s = getPlatform().storage;
  if (c.features.remoteConfig && c.allow.length > 0) {
    try {
      const raw = await s.getItem(REMOTE_KEY);
      const { applyRemotePatch, parseRemoteConfig } = raw ? await import('./remotePatch') : { applyRemotePatch: null, parseRemoteConfig: null };
      const rc = raw && parseRemoteConfig ? parseRemoteConfig(JSON.parse(raw)) : null;
      if (rc && applyRemotePatch) {
        const r = applyRemotePatch(getDataTables(), rc, c.allow);
        if (r.applied.length) replaceTables(r.tables);
        if (import.meta.env.DEV) console.info(`[cloud] 원격 설정 ${rc.version}: 적용 ${r.applied.length}, 거절 ${r.rejected.length}`);
      }
    } catch { console.warn('[cloud] 원격 설정 적용 실패(번들 데이터로 계속)'); }
  }
  if (c.features.save) {
    try {
      if (await s.getItem(STAGED_KEY)) await (await import('./sync')).applyStaged();
    } catch { console.warn('[cloud] 미룬 복원 실패(로컬로 계속)'); }
  }
}

/** 게임 시작 뒤 백그라운드: 설정 받기·진행 동기화·초대 짝 받아 오기. 기다리지 않는다 */
export function cloudStartBackground(): void {
  if (!cloud().on) return;
  void import('./sync').then((m) => m.startupSync()).catch(() => { /* 서버 없음 = 로컬로 계속 */ });
}

export type CloudEvent =
  | { kind: 'progress' }
  | { kind: 'order'; orderId: string; sku: string }
  | { kind: 'inviteAccept'; token: string; code: { look: number; nick: number } | null };

/** 진행 저장·결제 지급·초대 수락 뒤 알림(기다리지 않음). 꺼져 있으면 아무것도 안 함 */
export function notifyCloud(ev: CloudEvent): void {
  const c = cloud();
  if (!c.on) return;
  const need = ev.kind === 'progress' ? c.features.save : ev.kind === 'order' ? c.features.inventory : c.features.invites;
  if (!need) return;
  void import('./sync').then((m) => m.onEvent(ev)).catch(() => { /* 무시 */ });
}

/** 서버 저장 기능 중 하나라도 켜졌는가(설정 화면 '서버 기록 삭제' 버튼 표시 조건) */
export const cloudAnyOn = (): boolean => { const c = cloud(); return c.on && Object.values(c.features).some(Boolean); };

/**
 * T-219 서버 기록 삭제(설정 화면). 성공하면 이 기기는 이후 서버에 올리지 않는다(사용 안 함). 실패·꺼짐이면 false
 */
export async function cloudDeleteRecords(): Promise<boolean> {
  if (!cloudAnyOn()) return false;
  try { return await (await import('./sync')).deleteServerRecords(); } catch { return false; }
}

/** 초대 링크에 붙일 숫자 토큰(시간 제한 안에 못 받으면 null → 지금처럼 토큰 없는 링크) */
export async function cloudInviteToken(code: { look: number; nick: number }): Promise<string | null> {
  if (!cloudOn('invites')) return null;
  try { return await (await import('./sync')).inviteToken(code); } catch { return null; }
}
