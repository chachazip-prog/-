/**
 * 하단 줄 배치(T-428, design/req053-spec.md §3-2: 방향 패드 조작대를 없애고 칩 한 줄만 남김). 순수 계산(Phaser 무관).
 * 논리 180×320. 칩은 왼쪽부터 한 줄, 오른쪽은 상태줄(집중 상황 안내 겸용). 상황 버튼(헛기침·미끼·숨기 등)은 줄 바로 위, 버튼 위치 설정 쪽.
 */
import { HUD_BOTTOM_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';

export type Hand = 'right' | 'left';

export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export interface DeckLayout {
  /** 버튼 위치(설정) */
  readonly hand: Hand;
  /** 하단 줄 윗변 y */
  readonly top: number;
  /** 칩 중심 + 판정 영역(왼쪽부터 한 줄) */
  readonly chips: readonly { readonly cx: number; readonly cy: number; readonly hit: Rect }[];
  /** 상태줄(왼쪽 x, 폭, 중심 y) */
  readonly status: { readonly x: number; readonly w: number; readonly cy: number };
  /** 상황 버튼 기본 중심(하단 패널이 뜨면 위로 올림) */
  readonly button: { readonly cx: number; readonly cy: number };
}

const CHIP_W = 24, CHIP_W_MIN = 22;
/** 상황 버튼 중심에서 하단 줄까지(원 반지름 20 + 라벨 줄) */
export const BUTTON_DROP = 32;

export function inRect(r: Rect, x: number, y: number): boolean { return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h; }

/** n = 칩 개수, lift = 세이프 에어리어로 올린 높이 */
export function deckLayout(hand: Hand, lift = 0, n = 4): DeckLayout {
  const top = LOGICAL_HEIGHT - HUD_BOTTOM_PX - lift;
  const w = n > 4 ? CHIP_W_MIN : CHIP_W, cy = top + HUD_BOTTOM_PX / 2;
  const chips = Array.from({ length: Math.max(n, 1) }, (_, i) => ({ cx: 1 + i * w + w / 2, cy, hit: { x: 1 + i * w, y: top, w, h: HUD_BOTTOM_PX } }));
  const sx = n > 0 ? 1 + n * w + 3 : 3;
  return {
    hand, top, chips,
    status: { x: sx, w: LOGICAL_WIDTH - sx - 2, cy },
    button: { cx: hand === 'right' ? LOGICAL_WIDTH - 23 : 23, cy: top - BUTTON_DROP },
  };
}
