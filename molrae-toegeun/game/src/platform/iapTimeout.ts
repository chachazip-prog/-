/**
 * T-175 processProductGrant 30초 규칙(D-142): 지급 함수가 30초 안에 끝나지 않으면 false로 응답한다.
 * (토스는 false·시간 초과 시 사용자에게 환불 요청 안내를 띄운다 — 앱인토스 IAP 문서 [확인: features-v4-review F3·F4 검색 발췌])
 * 지급 자체는 Storage 쓰기 한 번이라 보통 수십 ms. 여유를 두어 25초에 끊는다.
 */
export const GRANT_TIMEOUT_MS = 25_000;

export function withTimeout(p: Promise<boolean>, ms: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const t = setTimeout(() => resolve(false), ms);
    p.then((v) => { clearTimeout(t); resolve(v === true); }, () => { clearTimeout(t); resolve(false); });
  });
}
