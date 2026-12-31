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
/** T-379 동료(같은 편) 표정: 기뻐함 / 놀람 / 걱정. 플레이어가 들켜도 웃지 않음(design/expression-map.md) */
export type CoworkerExpr = 'happy' | 'surprised' | 'worried';
export type Expr = PlayerExpr | WatcherExpr | BaseExpr | CoworkerExpr;

/** 표정 유지 시간 기본값(초, 표시 전용). fun.json expr(data-schema §35)이 없을 때 */
export const EXPR_DEFAULTS = { reliefSec: 1.2, tenseHoldSec: 0.4, nearTiles: 4 } as const;
export interface ExprCfg { readonly reliefSec: number; readonly tenseHoldSec: number; readonly nearTiles: number }

/** T-379 fun.json expr {relief, tense, near} → 설정(없거나 잘못된 값은 기본값) */
export function exprCfgOf(tables: Readonly<Record<string, unknown>>): ExprCfg {
  const fun = tables['fun'];
  const e = fun && typeof fun === 'object' ? (fun as Record<string, unknown>)['expr'] : undefined;
  const o = e && typeof e === 'object' ? e as Record<string, unknown> : {};
  const n = (k: string, d: number, min: number) => (typeof o[k] === 'number' && Number.isFinite(o[k]) && (o[k] as number) >= min ? o[k] as number : d);
  return { reliefSec: n('relief', EXPR_DEFAULTS.reliefSec, 0), tenseHoldSec: n('tense', EXPR_DEFAULTS.tenseHoldSec, 0), nearTiles: n('near', EXPR_DEFAULTS.nearTiles, 0) };
}

/** 동료 표정을 붙이는 그림 키(공범·옆 팀 동기·배경 A~C·도우미, 남녀·옷 변형 포함) */
export function isCoworkerKey(base: string): boolean {
  return /^(accomplice|bg_buddy|bg_[abc]|helper)(_|$)/.test(base);
}

/**
 * T-379 동료 표정 상태(expression-map §2·§3). 표시 전용·결정적(dt만).
 * 신호: happy(미션 성공·도우미) / cough(공범 헛기침 = worried) / safe(놀람 → 기뻐함) / caught(놀람 → 끝까지 걱정) / leave(끝까지 기뻐함).
 * 실시간: 플레이어 긴장(near 안) = worried(최소 tense초). 겹치면 들킴 > 세이프 > worried > happy. 대표님 정지 중이면 worried만
 */
type CoSignal = 'happy' | 'cough' | 'safe' | 'caught' | 'leave';
const CO_PRI: Readonly<Record<CoSignal | 'tense', number>> = { caught: 4, safe: 3, cough: 2, tense: 2, happy: 1, leave: 1 };
export class CoworkerExpression {
  private readonly sig = new Map<string, { s: CoSignal; t: number }>();
  private readonly tense = new Map<string, number>();
  constructor(private readonly cfg: ExprCfg = EXPR_DEFAULTS) {}

  /** 지금 이 신호가 보이는 표정(끝났으면 null) */
  private exprOf(s: CoSignal, t: number): CoworkerExpr | null {
    const { reliefSec: r, tenseHoldSec: k } = this.cfg;
    switch (s) {
      case 'happy': return t < r ? 'happy' : null;
      case 'cough': return t < r ? 'worried' : null;
      case 'safe': return t < k ? 'surprised' : t < k + r ? 'happy' : null;
      case 'caught': return t < k ? 'surprised' : 'worried';
      case 'leave': return 'happy';
    }
  }

  signal(id: string, s: CoSignal): void {
    const cur = this.sig.get(id);
    if (cur && this.exprOf(cur.s, cur.t) !== null && CO_PRI[cur.s] > CO_PRI[s]) return;
    this.sig.set(id, { s, t: 0 });
  }

  /** 플레이어 긴장(near 안) — 이번 프레임 */
  tenseNow(id: string): void { this.tense.set(id, this.cfg.tenseHoldSec); }

  update(dt: number): void {
    for (const v of this.sig.values()) v.t += dt;
    for (const [k, v] of this.tense) this.tense.set(k, Math.max(0, v - dt));
  }

  get(id: string, frozen = false): CoworkerExpr | null {
    const g = this.sig.get(id);
    const e = g ? this.exprOf(g.s, g.t) : null;
    const tense = (this.tense.get(id) ?? 0) > 0;
    let out: CoworkerExpr | null = e;
    if (tense && (!g || e === null || CO_PRI[g.s] < CO_PRI.tense)) out = 'worried';
    if (frozen) return 'worried';
    return out;
  }
}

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
