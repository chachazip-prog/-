/**
 * T-212 v5 1단계(D-180, design/v5-spec.md §1) — 렌더링 무관 정의.
 * - ⑥ 팀장 길게 보기(longLook)·시계 보기 가속(clockRush): bosses.team_lead.sim.*
 * - ② 걷는 동료(walkerV5): npcs.walkerV5 → 배경 동료 일부를 약한 콘의 걷는 동료로(인원 불변)
 * 데이터 블록이 없거나 enabled:false면 undefined = 기존 판과 완전히 같음.
 * 시각·경로 추첨은 판 RNG(FloorSim.rng)와 분리된 시드(day-{day}-longlook, day-{day}-walker)만 쓴다.
 */
import type { Tile } from '../grid';

export interface LongLookDef {
  /** 오늘 길게 보기 시각(근무 구간 초, 오름차순, 시드로 확정) */
  readonly atSec: readonly number[];
  readonly tellSec: number;
  /** 회차별 보기 시간(시드로 확정) */
  readonly lookSec: readonly number[];
  readonly halfAngleDegAdd: number;
  /** 순회 출발 예정·복귀 ±이 초 안이면 다음 기회로 미룸 */
  readonly notWithinSecOfTour: number;
  readonly tellVisual: string;
  readonly tellSfx: string;
  /** 회차별 볼 방향 고르기용 시드 값(0~1) */
  readonly dirPick: readonly number[];
}

export interface ClockRushDef {
  /** 퇴근 구간 시작 이 초 전부터 */
  readonly startBeforeLeaveSec: number;
  /** 팀장 idle 추첨값 배율 */
  readonly idleMul: number;
  readonly tellVisual: string;
  readonly tellSfx: string;
}

export interface WalkerPeekDef {
  readonly radiusTiles: number;
  /** 엿보기 전 예고(발소리·그림자) 최소 시간 */
  readonly warnSec: number;
  readonly onlyWhileSlackMission: boolean;
  readonly gazeMultiplier: number;
}

export interface WalkerDef {
  /** 걷는 동료로 바뀐 배경 동료 id */
  readonly ids: readonly string[];
  readonly peek: WalkerPeekDef | null;
  readonly offscreenArrow: boolean;
  readonly tutorialKey: string | null;
  readonly glanceSfx: string;
  /** 엿보기 판정 기준 칸(내 자리) */
  readonly seat: Tile;
}

export interface V5Def {
  readonly longLook?: LongLookDef;
  readonly clockRush?: ClockRushDef;
  readonly walker?: WalkerDef;
  /** T-214 ⑦ 동료 선물·부탁 */
  readonly gifts?: GiftsDef;
}

/** 시드 문자열 → [0,1) 수열(FNV-1a + xorshift). 판 RNG와 분리 */
export function seededSeq(seed: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  let s = h || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// ── T-214 v5 2단계 ⑦ 동료 선물·부탁(npcGifts) ──

export type GiftEffect =
  | { readonly type: 'missionProgressMul'; readonly value: number; readonly missions: number }
  | { readonly type: 'leadTellAdd'; readonly sec: number; readonly count: number }
  | { readonly type: 'moveSuspicionMul'; readonly value: number; readonly sec: number }
  | { readonly type: 'moveSpeedMul'; readonly value: number; readonly dropWithinPathTiles: number }
  | { readonly type: 'deliverToLead'; readonly sec: number; readonly radiusTiles: number; readonly failSuspicion: number };

export interface GiftItemDef {
  readonly id: string;
  readonly kind: 'good' | 'ask';
  readonly effect: GiftEffect;
  /** 말풍선 아이콘(아틀라스 프레임, 없으면 도형) */
  readonly icon: string;
  readonly nameKey: string;
  readonly lineKey: string | null;
  readonly doneKey: string | null;
  /** T-221 부탁 실패(시간 초과) 문구 키 */
  readonly failKey: string | null;
}

/** 오늘 계획된 선물·부탁 하나(시드로 확정) */
export interface GiftOfferPlan {
  readonly item: GiftItemDef;
  /** 주는 사람 NPC id(배경 동료·공범·걷는 동료) */
  readonly giverId: string;
  /** 근무 구간 시각(초) */
  readonly atSec: number;
}

export interface GiftsDef {
  readonly offers: readonly GiftOfferPlan[];
  readonly receiveRadiusTiles: number;
  /** 건네기 손짓 전조(초, ≥ 0.4) */
  readonly handTellSec: number;
  /** 제안 유지 시간(초). 지나면 사라짐 */
  readonly offerSec: number;
  readonly sfxHand: string;
  readonly sfxGot: string;
  /** T-221 첫 선물·부탁이 뜰 때 1회 튜토리얼(없으면 tutorial.tut_gift) */
  readonly tutorialKey: string | null;
}
