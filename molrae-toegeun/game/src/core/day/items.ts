/**
 * T-175 아이템 효과(features-v4 §4, D-135·D-144·D-146) — 렌더링 무관 순수 TS. DaySim이 판 시작 때 한 번 적용한다.
 * - 미션 스피드업: 미션의 '진행형' 수치만 바꾼다(itemBoost 목록). 판정 창은 건드리지 않음. 퇴근(leave_sequence)은 제외
 * - 이동 스피드업: 플레이어 이동 속도 × moveMul
 * - 투명 망토: 판 중 버튼으로 켜면 durationSec 동안 말걸기 발동 0(시선·의심은 그대로, D-146 Q3 A)
 * 아이템을 하나도 안 쓴 판(DaySimOptions.items 없음)은 기존과 완전히 같다(결정성 유지).
 */

export type ItemId = 'mission_boost' | 'move_boost' | 'cloak';
export const ITEM_IDS: readonly ItemId[] = ['mission_boost', 'move_boost', 'cloak'];

export function isItemId(v: unknown): v is ItemId {
  return v === 'mission_boost' || v === 'move_boost' || v === 'cloak';
}

/** 미션 itemBoost 한 항목(data-schema §13-3) */
export interface ItemBoostOp {
  readonly param: string;
  readonly op: 'mul' | 'div' | 'ceilDiv';
  /** 커피·창가: 목표 띠 아래 구간에서만 빨라짐 */
  readonly belowBandOnly?: boolean;
}

/** 망토 규칙(items.json cloak.effect, 없으면 기획 기본값) */
export interface CloakRules {
  readonly durationSec: number;
  /** 막은 말걸기를 그 방해의 하루 횟수 1회로 치고 쿨다운 시작 */
  readonly consumeTriggerCount: boolean;
  /** 켜는 순간 진행 중인 말걸기 전조를 조용히 취소 */
  readonly cancelPendingTell: boolean;
  /** 끝나기 전 깜빡임 시작(초) — 표시 전용 */
  readonly endWarnSec: number;
}

/** 이번 판 장착 아이템(판 시작 시 확정). QA 봇은 cloakAutoAtSec로 망토 켜는 시각을 지정한다 */
export interface DayItems {
  /** 미션 스피드업 배율(없으면 미장착) */
  readonly missionMul?: number;
  /** 미션 id → itemBoost(데이터 events·missions). 없으면 MissionDef.itemBoost */
  readonly missionBoosts?: Readonly<Record<string, readonly ItemBoostOp[]>>;
  /** 이동 스피드업 배율(없으면 미장착) */
  readonly moveMul?: number;
  /** 망토 장착(예약). 켜야 소모 */
  readonly cloak?: CloakRules;
  /** 이동 스피드업 판의 화면 밖 화살표 선행 조건: 접촉까지 남은 시간(초) ≤ 이 값이면 approaching(전조 0.4 + 유예 0.12) */
  readonly contactLeadSec?: number;
  /** QA 훅: 근무·퇴근 경과와 무관한 sim 시간(초)에 망토 자동 켬(--items cloak@t) */
  readonly cloakAutoAtSec?: number;
}

/** 진행 수치에서 판정 창으로 분류되는 필드(검사 대상, data-schema §13-3) */
export const JUDGE_WINDOW_PARAMS: readonly string[] = ['targetBand', 'perfectWindowSec', 'pickupWindowSec', 'checkoutHoldSec', 'minIntervalSec', 'maxPressSec'];

/** PourActivity가 읽는 내부 파라미터: 띠 아래 구간 속도 배율 */
export const BELOW_BAND_MUL_PARAM = '__itemBelowBandMul';

/**
 * 미션 params에 itemBoost를 적용한 새 params. 판정 창 필드는 목록에 있어도 무시한다.
 * mul: 값 × k / div: 값 ÷ k / ceilDiv: ⌈값 ÷ k⌉ (정수 횟수) / belowBandOnly: 원래 값 유지 + 띠 아래 배율 파라미터 추가
 */
export function applyItemBoost(params: Readonly<Record<string, unknown>>, ops: readonly ItemBoostOp[], k: number): Readonly<Record<string, unknown>> {
  if (!(k > 0) || k === 1 || ops.length === 0) return params;
  const out: Record<string, unknown> = { ...params };
  for (const o of ops) {
    if (JUDGE_WINDOW_PARAMS.includes(o.param)) continue;
    const v = params[o.param];
    if (typeof v !== 'number') continue;
    if (o.belowBandOnly) { out[BELOW_BAND_MUL_PARAM] = o.op === 'mul' ? k : 1 / k; continue; }
    out[o.param] = o.op === 'mul' ? v * k : o.op === 'div' ? v / k : Math.max(1, Math.ceil(v / k - 1e-9));
  }
  return out;
}

/** itemBoost 원본(JSON) 해석. 잘못된 항목은 건너뜀 */
export function parseItemBoost(raw: unknown): ItemBoostOp[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ItemBoostOp[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const op = o['op'];
    if (typeof o['param'] !== 'string' || (op !== 'mul' && op !== 'div' && op !== 'ceilDiv')) continue;
    out.push({ param: o['param'], op, ...(o['belowBandOnly'] === true ? { belowBandOnly: true } : {}) });
  }
  return out;
}

/**
 * QA 훅 인자 해석: 'mission,move,cloak@12' → 장착 id 목록 + 망토 자동 켬 시각.
 * 별칭: mission = mission_boost, move = move_boost. 알 수 없는 이름은 무시
 */
export function parseItemsArg(arg: string | null | undefined): { ids: ItemId[]; cloakAtSec?: number } {
  const ids: ItemId[] = [];
  let cloakAtSec: number | undefined;
  for (const raw of (arg ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const [name, at] = raw.split('@');
    const id = name === 'mission' ? 'mission_boost' : name === 'move' ? 'move_boost' : name;
    if (!isItemId(id) || ids.includes(id)) continue;
    ids.push(id);
    if (id === 'cloak' && at !== undefined && Number.isFinite(Number(at))) cloakAtSec = Math.max(0, Number(at));
  }
  return cloakAtSec !== undefined ? { ids, cloakAtSec } : { ids };
}

/** 망토 런타임 상태(DaySim 소유) */
export interface CloakView {
  /** 장착했는가(버튼 표시) */
  readonly equipped: boolean;
  /** 이미 켰는가(판당 1회) */
  readonly used: boolean;
  /** 남은 시간(초). 0 = 꺼짐 */
  readonly left: number;
  readonly durationSec: number;
  /** 지금 켤 수 있는가 */
  readonly canActivate: boolean;
  /** 끝나기 직전 깜빡임 구간 */
  readonly ending: boolean;
}
