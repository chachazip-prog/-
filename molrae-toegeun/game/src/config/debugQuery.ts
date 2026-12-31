/**
 * T-329 디버그·QA용 URL 쿼리 허용 여부.
 * - 개발 서버(import.meta.env.DEV) 또는 미리보기 전용 빌드(VITE_DEBUG_QUERY=1 vite build)에서만 true.
 * - 기본 프로덕션 빌드에서는 상수 false로 접혀 해당 분기가 번들에서 빠진다. URL(딥링크 포함)로 플랫폼·일차·시드·강제 플래그를 바꿀 수 없다.
 * - 토스 밖 웹 미리보기에서 mock으로 자동 대체되는 동작(platform/index.ts)은 이 값과 무관하게 그대로다.
 */
export const DEBUG_QUERY: boolean = import.meta.env.DEV || import.meta.env['VITE_DEBUG_QUERY'] === '1';

/** 디버그 쿼리 값(허용되지 않으면 항상 null) */
export function debugParam(name: string): string | null {
  if (!DEBUG_QUERY) return null;
  try { return new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get(name); } catch { return null; }
}
