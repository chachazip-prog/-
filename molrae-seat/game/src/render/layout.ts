/** 화면·의사 3D 상수(렌더 전용). 게임 판정 수치는 core/params.ts */
export const W = 180;
export const H = 320;
/** 자리 시점 지평선(눈높이) y */
export const HORIZON = 140;

/** 시차 레이어. f = 패널 1칸(180px) 이동할 때 이 레이어가 움직이는 배율(멀수록 작음) */
export const LAYERS = { far: 0.7, mid: 1, near: 1.35 } as const;
export type LayerName = keyof typeof LAYERS;

/** 레이어 텍스처 폭(왼·정면·오른 3패널 + 시차 여유) */
export const layerWidth = (f: number): number => Math.round(W + 2 * W * f);
/** yaw(-1~1)일 때 레이어 이미지 x(정수) */
export const layerX = (f: number, yaw: number): number => Math.round(-W * f * (1 + yaw));
/** 월드 x(mid 기준 패널 좌표) → 화면 x */
export const worldToScreen = (wx: number, f: number, yaw: number): number => Math.round(wx - yaw * W * f);

/** 상사 원근: 거리 d(0 옆자리 ~ 1 통로 끝) → 배율 */
export const bossScale = (d: number): number => 1 / (1 + 5 * Math.max(0, d));
/** 상사 높이 단계(px). 도트 유지를 위해 연속 배율 대신 미리 그린 단계 중 가장 가까운 것 */
export const BOSS_HEIGHTS = [18, 22, 26, 31, 37, 44, 52, 62, 74, 88, 104, 120] as const;
export const BOSS_FULL_H = 120;
