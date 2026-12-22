/**
 * T-376(REQ-049) 주섬주섬 도전 횟수 k(일차별, 기기 로컬 'mt.craftk.v1' = { "<일차>": 횟수 }).
 * - 인트로 시작(판 씬 생성) 때 +1. 이어하기는 같은 판이라 증가 없음. 일차 선택으로 다시 한 판도 +1
 * - 배치 시드 = 'day-{day}-craft#a{k mod cycle}'(같은 k번째 도전 = 모든 사용자 같은 배치, 확률 없음)
 * - 부팅 때 한 번 읽어 메모리에 두고(판 생성은 동기), 쓰기는 비동기. 실패해도 게임은 계속(메모리 값)
 * - 개발·미리보기 빌드만 ?craftk=N으로 k 고정(QA 재현, 증가 없음). 프로덕션은 debugParam이 항상 null
 * 처리방침 '기기에 저장되는 정보' 추가 대상(컴플라이언스 T-373 §5)
 */
import { debugParam } from '../config/debugQuery';
import type { StorageAdapter } from '../platform';

const KEY = 'mt.craftk.v1';
let counts: Record<string, number> = {};
let store: StorageAdapter | null = null;

export async function loadCraftAttempts(s: StorageAdapter): Promise<void> {
  store = s;
  try {
    const v = await s.getItem(KEY);
    const o = v ? JSON.parse(v) as unknown : null;
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      counts = {};
      for (const [k, n] of Object.entries(o as Record<string, unknown>)) if (typeof n === 'number' && Number.isFinite(n) && n >= 0) counts[k] = Math.floor(n);
    }
  } catch { /* 기본값(0) */ }
}

/** 이번 판의 k(증가 전 값)를 돌려주고 저장값 +1. 디버그 고정이면 그 값(증가 없음) */
export function takeCraftAttempt(day: number): number {
  const q = debugParam('craftk');
  if (q !== null && q !== '' && Number.isFinite(Number(q))) return Math.max(0, Math.floor(Number(q)));
  const key = String(day);
  const k = counts[key] ?? 0;
  counts[key] = k + 1;
  if (store) void store.setItem(KEY, JSON.stringify(counts)).catch(() => undefined);
  return k;
}
