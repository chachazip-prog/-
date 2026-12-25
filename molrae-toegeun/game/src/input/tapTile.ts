/**
 * T-428 화면 좌표(논리 px, 캔버스 180×320) → 지도 칸. 순수 계산(스모크에서 검사).
 * 배율(CSS px → 논리 px)은 Phaser 스케일 매니저가 이미 나눠 준 값을 받는다. 스크롤은 카메라가 실제로 그린 정수 px.
 */
import { HUD_TOP_PX, TILE_PX, deckBottomPx, LOGICAL_HEIGHT } from '../config/display';

export interface TapView { readonly scrollX: number; readonly scrollY: number; readonly offsetX: number }

export function tapTile(x: number, y: number, v: TapView): { x: number; y: number } {
  return { x: Math.floor((x + v.scrollX - v.offsetX) / TILE_PX), y: Math.floor((y + v.scrollY) / TILE_PX) };
}

/** 지도로 치는 화면 영역인가(위 HUD·하단 줄 제외) */
export function onPlayfield(y: number): boolean { return y >= HUD_TOP_PX && y < LOGICAL_HEIGHT - deckBottomPx(); }
