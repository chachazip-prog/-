/**
 * T-374(REQ-048·D-244): 캐릭터 표정 상태(순수 함수, Phaser 무관 → 헤드리스 확인 가능). 판정·점수에는 쓰지 않는다(표시 전용).
 * 표정 그림은 얼굴 오버레이 `face/<캐릭터키>_<표정>`(render/faceOverlay.ts). 키가 아틀라스에 없으면 표시하지 않는다.
 *  - 플레이어: normal(평상시) / tense(의심 상승·시선 근접) / relief(위기 통과 직후) / caught(들킴)
 *  - 상사·시선 인물: look(두리번) / suspect(의심 전조 '!') / found(발견 = 지금 보는 중)
 */
export type PlayerExpr = 'tense' | 'relief' | 'caught';
/** 평상시 얼굴(T-375 아트: 플레이어 normal). 상태기 결과가 null일 때 씀 */
export type BaseExpr = 'normal';
export type WatcherExpr = 'look' | 'suspect' | 'found';
export type Expr = PlayerExpr | WatcherExpr | BaseExpr;

/** 표정 유지 시간 기본값(초, 표시 전용). [임시] 데이터 키가 생기면 그 값으로(PM 요청 예정) */
export const EXPR_DEFAULTS = { reliefSec: 1.2, tenseHoldSec: 0.4 } as const;

export interface PlayerExprInput {
  readonly caught: boolean;
  /** 이번 프레임에 의심 게이지가 올랐는가 */
  readonly suspicionRising: boolean;
  /** 시선이 가까움(누군가 보는 중·돌아보기 전조·다가옴) */
  readonly gazeNear: boolean;
}

/** 플레이어 표정 상태기(유지 시간 포함). update는 dt와 입력만 받는 결정적 함수 */
export class PlayerExpression {
  private reliefLeft = 0;
  private tenseLeft = 0;
  constructor(private readonly cfg: { readonly reliefSec: number; readonly tenseHoldSec: number } = EXPR_DEFAULTS) {}

  /** 위기 통과(아슬아슬·세이프·스침) 이벤트 */
  onRelief(): void { this.reliefLeft = this.cfg.reliefSec; this.tenseLeft = 0; }

  update(dt: number, i: PlayerExprInput): PlayerExpr | null {
    this.reliefLeft = Math.max(0, this.reliefLeft - dt);
    this.tenseLeft = Math.max(0, this.tenseLeft - dt);
    if (i.caught) return 'caught';
    if (i.suspicionRising) { this.reliefLeft = 0; this.tenseLeft = this.cfg.tenseHoldSec; return 'tense'; }
    if (this.reliefLeft > 0) return 'relief';
    if (i.gazeNear) this.tenseLeft = this.cfg.tenseHoldSec;
    return this.tenseLeft > 0 ? 'tense' : null;
  }
}

export interface WatcherExprInput {
  /** 지금 플레이어를 보고 있음(판정상 seeing) */
  readonly seeing: boolean;
  /** NPC 모드(core/patrol NpcMode) */
  readonly mode: string;
  /** 확인하러 오는 중(로컬 긴장 ④) */
  readonly checking?: boolean;
}

export function watcherExpression(i: WatcherExprInput): WatcherExpr | null {
  if (i.seeing) return 'found';
  if (i.mode === 'tell' || i.checking) return 'suspect';
  if (i.mode === 'look' || i.mode === 'wait') return 'look';
  return null;
}

/** 얼굴 오버레이 프레임 키 */
export function faceKey(charKey: string, expr: Expr): string { return `face/${charKey}_${expr}`; }

/** 얼굴을 붙이는 몸 프레임: 정면(idle_down·walk_down_n)만. 옆·뒤·앉기·포즈는 붙이지 않음 */
export function isFrontFrame(frameName: string): boolean {
  return /\/(idle_down|walk_down_\d+)$/.test(frameName);
}
