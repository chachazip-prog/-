/**
 * T-351 머리 위 코멘트(토스트·순간 캡션) 공용 배치.
 * - 위쪽이 상단 안전선(config/display topSafePx: HUD 아랫선·세이프 에어리어 + 여백)이나 상단 예약 줄(안내 상자·카운트다운 띠 등)에 걸리면
 *   머리 위 대신 발아래로 내려 그린다(HUD 뒤에 숨거나 화면 밖으로 잘리지 않게).
 * - 가로는 카메라 화면 안(좌우 여백)으로 가둔다. 줄바꿈 폭은 호출자가 setWrap으로 정한다(HEAD_COMMENT_WRAP_PX).
 * 표시 전용(판정 무관). 월드 좌표(스크롤 1) 텍스트용
 */
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, deckBottomPx, topSafePx } from '../config/display';
import { placeText, textBox, type UIText } from './pixelText';

/** 머리 위 코멘트 줄바꿈 폭(px): 좌우 12px씩 여백 → 긴 문구는 가운데 정렬 2줄 */
export const HEAD_COMMENT_WRAP_PX = LOGICAL_WIDTH - 24;

export interface CamLike { readonly scrollX: number; readonly scrollY: number }

/**
 * @param x 머리 중심 x(월드)
 * @param aboveY 머리 위에 둘 때 글자 아랫변 y(월드)
 * @param belowY 발아래로 뒤집을 때 글자 윗변 y(월드)
 * @param reservedBottom 상단에 이미 떠 있는 줄(화면 좌표)의 아랫변. 없으면 null
 * @param pad 배경 상자 여백(x, y)
 */
export function placeHeadComment(t: UIText, cam: CamLike, x: number, aboveY: number, belowY: number,
  reservedBottom: number | null = null, pad: { x: number; y: number } = { x: 3, y: 2 }): 'above' | 'below' {
  const b = textBox(t);
  const minTop = cam.scrollY + Math.max(topSafePx(), reservedBottom !== null ? Math.ceil(reservedBottom) + 2 : 0) + pad.y;
  const half = b.w / 2 + pad.x + 2;
  const cx = Math.round(Math.min(cam.scrollX + LOGICAL_WIDTH - half, Math.max(cam.scrollX + half, x)));
  if (Math.round(aboveY) - b.h >= minTop) { placeText(t, cx, Math.round(aboveY), 0.5, 1); return 'above'; }
  const maxTop = cam.scrollY + LOGICAL_HEIGHT - deckBottomPx() - pad.y - 1 - b.h;
  placeText(t, cx, Math.round(Math.max(minTop, Math.min(belowY, maxTop))), 0.5, 0);
  return 'below';
}
