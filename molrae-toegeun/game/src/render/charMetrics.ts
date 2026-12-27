/**
 * T-374(REQ-048·D-244): 캐릭터 그림 크기(16×20 → 20×26)에 묶인 표시 오프셋을 한곳에서 계산한다(표시 전용, 판정 무관).
 * - 머리 위 표식·말풍선·아이콘의 기존 오프셋은 16×20(REF) 기준으로 맞춰져 있다 → 실제 캐릭터 높이와의 차(lift)만큼 더 올린다.
 *   16×20 시트에서는 lift = 0이라 화면이 그대로다.
 * - 캐릭터 크기는 시트 메타(프레임별 w·h)에서 읽는다: `<base>/idle_down` 프레임 크기. 포즈마다 높이가 달라도(앉기·숨기) 기준은 서 있는 키.
 * - 발 위치·깊이 정렬(발 y)·시선·이동은 타일 기준 그대로(D-244).
 */

/** 기존 오프셋을 맞춘 기준 캐릭터 크기(16×20 시트). 레이아웃 기준값이지 게임플레이 수치가 아니다 */
export const REF_CHAR_W = 16;
export const REF_CHAR_H = 20;

export interface FrameLike { readonly name: string | number; readonly width: number; readonly height: number }
export interface TextureLike { has(name: string): boolean; get(name: string): FrameLike }

export interface CharSize { readonly w: number; readonly h: number }

const cache = new WeakMap<object, Map<string, CharSize>>();

/** 캐릭터 키(base)의 서 있는 크기. 프레임이 없으면 기준 크기 */
export function charSizeOf(tex: TextureLike, base: string): CharSize {
  let m = cache.get(tex);
  if (!m) { m = new Map(); cache.set(tex, m); }
  let s = m.get(base);
  if (!s) {
    const k = `${base}/idle_down`;
    s = tex.has(k) ? { w: tex.get(k).width, h: tex.get(k).height } : { w: REF_CHAR_W, h: REF_CHAR_H };
    m.set(base, s);
  }
  return s;
}

/** 프레임 이름 `<base>/<anim>`에서 base(마지막 '/' 앞). fx 겹침(fx/cloak/...)도 같은 규칙 */
export function baseOfFrame(name: string): string {
  const i = name.lastIndexOf('/');
  return i < 0 ? name : name.slice(0, i);
}

/** 기준(16×20)보다 키가 큰 만큼(px). 머리 위 오프셋에 더한다(16×20이면 0) */
export function headLift(tex: TextureLike, base: string): number {
  // T-451: 큰 머리가 있으면 그만큼 더(bigHead.BIG_HEAD_LIFT와 같은 값. 여기는 Phaser 무관이라 숫자로 둠)
  return Math.max(0, charSizeOf(tex, base).h - REF_CHAR_H) + (tex.has(`head/${base}_front`) ? 6 : 0);
}

/** 기준보다 넓은 만큼의 절반(px). 좌우 붙는 그림(땀 등) x 보정 */
export function halfWiden(tex: TextureLike, base: string): number {
  return Math.max(0, Math.round((charSizeOf(tex, base).w - REF_CHAR_W) / 2));
}

/** 스프라이트(현재 프레임 이름으로 base 추정)의 lift. 아틀라스 밖 텍스처면 0 */
export interface SpriteLike { readonly frame: { readonly name: string | number; readonly texture: unknown } }
export function spriteLift(sp: SpriteLike): number {
  const tex = sp.frame.texture as TextureLike | null;
  if (!tex || typeof tex.has !== 'function') return 0;
  return headLift(tex, baseOfFrame(String(sp.frame.name)));
}
export function spriteWiden(sp: SpriteLike): number {
  const tex = sp.frame.texture as TextureLike | null;
  if (!tex || typeof tex.has !== 'function') return 0;
  return halfWiden(tex, baseOfFrame(String(sp.frame.name)));
}

/**
 * 머리 위 표식(origin 0.5, 1) y를 상단 안전선(HUD·세이프 에어리어·상단 예약 줄) 아래로 제한한다.
 * 몸(발 y)이 안전선 아래에 보이는 경우에만 누른다(화면 위쪽 밖 인물은 그대로 → 화면 밖 화살표가 담당).
 * @param markY 표식 아랫변(월드)
 * @param markH 표식 높이(px)
 * @param footY 발 y(월드)
 * @param minTopWorld 표식 윗변이 올 수 있는 최소 월드 y(= scrollY + max(안전선, 상단 예약 줄 아래))
 * @param bodyLineWorld 발이 이 선(= scrollY + HUD 안전선) 아래면 '화면에 있는 인물'로 보고 제한. 기본 = minTopWorld
 */
export function clampHeadMarkY(markY: number, markH: number, footY: number, minTopWorld: number, bodyLineWorld = minTopWorld): number {
  if (footY <= bodyLineWorld) return markY;
  // 표식 윗변은 예약 줄 위로 올라가지 않는다. 발이 그 줄 바로 아래·뒤면 표식 아랫변이 발보다 아래일 수 있음(전조가 가려지지 않게, BUG-080)
  return Math.max(markY, minTopWorld + markH);
}
