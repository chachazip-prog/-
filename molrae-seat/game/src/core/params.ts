/**
 * 자리표시 튜닝 수치(S-T-002 기술 시제품). 일부는 design/gdd.md §13 요청값으로 맞춤(행위자 여러 명·일차 곡선은 미반영). design/gdd.md·game/data/ 스키마가 나오면 JSON으로 옮기고
 * 이 파일은 타입 + 검증만 남긴다(코어는 이미 Params를 인자로 받으므로 로더만 바꾸면 됨).
 * 단위: 초, 게이지는 0~100.
 */
export interface DeskParams {
  readonly roundSec: number;
  /** 고개 돌리기 전환 시간(초). 짧게 + 이징만(멀미 방지) */
  readonly turnSec: number;
  /** 정면(모니터)일 때 업무 게이지 증가/초 */
  readonly workPerSec: number;
  /** 오른쪽(파티션 너머)일 때 짐 싸기 증가/초 */
  readonly packPerSec: number;
  /** 들켰을 때 의심 증가(이 시제품의 상사 = gdd §4-3 본부장 50) */
  readonly caughtSuspicion: number;
  /** 왼쪽(통로) 보다 들킨 경우 배율(gdd §2-1 '두리번' 절반) */
  readonly leftLookMul: number;
  /** 의심 자연 감소/초(정면일 때만) */
  readonly suspicionDecayPerSec: number;
  /** 의심 이 값 이상이면 즉시 야근 확정(실패) */
  readonly suspicionMax: number;
  /** ★2 기준 업무 게이지(퇴근 가능 여부와 무관, gdd §13) */
  readonly workQuota: number;
  readonly boss: BossParams;
}

export interface BossParams {
  /** 다음 등장까지 대기(초) 범위 */
  readonly idleMin: number;
  readonly idleMax: number;
  /** 첫 등장 최소 대기 */
  readonly firstIdleMin: number;
  /** 통로 끝(거리 1)→자리(거리 0)까지 걸리는 시간 범위 */
  readonly approachMin: number;
  readonly approachMax: number;
  /** 자리 옆에서 확인하는 시간 */
  readonly inspectSec: number;
  /** 들킨 뒤 잔소리 시간 */
  readonly scoldSec: number;
  /** 떠나는 시간 */
  readonly leaveSec: number;
  /** 지나가기만 하는(멈추지 않는) 확률 */
  readonly passChance: number;
  /** 공정성: 첫 예고(소리·가장자리) 후 이 시간이 지나야 판정 가능(CLAUDE.md: 0.4초 이상) */
  readonly minWarnSec: number;
  /** 발소리 간격(거리 1일 때 / 0일 때) */
  readonly stepIntervalFar: number;
  readonly stepIntervalNear: number;
  /** 도착 직전 헛기침 예고를 낼 거리(0~1) */
  readonly coughAtDist: number;
}

export interface RunParams {
  /** 레일 길이(미터 단위 가상) */
  readonly length: number;
  /** 기본 달리기 속도(m/s) */
  readonly speed: number;
  /** 짐 싸기 0%일 때 속도 배율(100%면 1) */
  readonly unpackedSpeedMul: number;
  readonly timeLimitSec: number;
  /** ★3 기준: 의심 이 값 미만으로 퇴근 */
  readonly star3SuspicionBelow: number;
  /** 감시 동료 수 범위 */
  readonly watchersMin: number;
  readonly watchersMax: number;
  /** 고개 돌리기 예고(초) — minWarnSec 이상이어야 함 */
  readonly turnWarnSec: number;
  readonly lookSecMin: number;
  readonly lookSecMax: number;
  /** 다음 돌아보기까지 대기 범위 */
  readonly calmSecMin: number;
  readonly calmSecMax: number;
  /** 동료 앞 이 거리 안(m)에서 달리면 들킴 */
  readonly sightRange: number;
  /** 들킴 1회 의심 증가 */
  readonly spottedSuspicion: number;
  readonly minWarnSec: number;
}

export interface Params { readonly desk: DeskParams; readonly run: RunParams }

export const DEFAULT_PARAMS: Params = {
  desk: {
    // gdd §13 반영(2026-12-15): 근무 34초 + 질주 약 10초 + 연출 = 약 50초
    roundSec: 34, turnSec: 0.16, workPerSec: 5.0, packPerSec: 12.5, caughtSuspicion: 50, leftLookMul: 0.5,
    suspicionDecayPerSec: 1.0, suspicionMax: 100, workQuota: 100,
    boss: {
      idleMin: 3.5, idleMax: 8, firstIdleMin: 4, approachMin: 2.2, approachMax: 3.6, inspectSec: 1.4,
      scoldSec: 1.6, leaveSec: 1.8, passChance: 0.3, minWarnSec: 0.4, stepIntervalFar: 0.55, stepIntervalNear: 0.32,
      coughAtDist: 0.25,
    },
  },
  run: {
    length: 60, speed: 6.5, unpackedSpeedMul: 0.7, timeLimitSec: 16, star3SuspicionBelow: 30, watchersMin: 2, watchersMax: 3,
    turnWarnSec: 0.6, lookSecMin: 0.7, lookSecMax: 1.1, calmSecMin: 1.8, calmSecMax: 3.4, sightRange: 9,
    spottedSuspicion: 34, minWarnSec: 0.4,
  },
};

/** 공정성·범위 검증. 위반 목록(빈 배열이면 통과) */
export function validateParams(p: Params): string[] {
  const e: string[] = [];
  const b = p.desk.boss;
  if (b.minWarnSec < 0.4) e.push('boss.minWarnSec < 0.4');
  if (b.approachMin < b.minWarnSec) e.push('boss.approachMin < minWarnSec (예고 없이 도착 가능)');
  if (b.idleMin > b.idleMax || b.approachMin > b.approachMax) e.push('boss 범위 역전');
  if (p.run.minWarnSec < 0.4) e.push('run.minWarnSec < 0.4');
  if (p.run.turnWarnSec < p.run.minWarnSec) e.push('run.turnWarnSec < minWarnSec');
  if (p.desk.turnSec <= 0 || p.desk.turnSec > 0.3) e.push('desk.turnSec 범위(0~0.3)');
  return e;
}
