/**
 * T-225 v5 3단계 ③ 캐릭터 변화(design/v5-spec.md §3) — 렌더링 무관 정의.
 * 데이터: ranks.json 각 직급의 look(외형)·perk(가벼운 성장). 없으면 off = 기존 판과 같음.
 * 성장은 직급(= 일차) 기준이라 같은 일차 모든 사용자가 같음(랭킹 공정성·결과 보상 무관). 공정성 장치(전조·유예·화면 밖·멈춤 0/초·페이크 상한) 불변.
 */
export type PerkEffect =
  /** 정보형: 미니맵에 미션 목적지를 아이콘 모양(테두리 있는 칸)으로 */
  | { readonly type: 'minimapMissionIcons' }
  /** 가방 챙기기 시간 가감(초, 최소 0.3초) */
  | { readonly type: 'packSecDelta'; readonly value: number }
  /** 위장 안착 시간 가감(초, 최소 0) */
  | { readonly type: 'disguiseSettleSecDelta'; readonly value: number }
  /** '아슬아슬' 판정 창 늦은 쪽 가산(초, 점수·통계만) */
  | { readonly type: 'closeCallWindowAddSec'; readonly value: number }
  /** 추궁 타임 제한 시간 가산(초) */
  | { readonly type: 'excuseTimeAddSec'; readonly value: number }
  /** 그날 첫 미션 진행 수치 배율(유료 스피드업·커피 선물과 같은 종류 → 큰 값 하나만) */
  | { readonly type: 'firstMissionProgressMul'; readonly value: number }
  /** 연출만(칭호·승진 연출) */
  | { readonly type: 'none' };

export interface PerkDef {
  readonly id: string;
  /** 이 능력을 얻는 직급 */
  readonly rankId: string;
  readonly nameKey: string;
  readonly descKey: string;
  readonly effect: PerkEffect;
}

export interface LookDef {
  /** 팔레트 역할 이름(shirt·shirt_sh 등) → 바꿀 색(#rrggbb). 플레이어 그림의 그 색만 바꿈 */
  readonly palette: Readonly<Record<string, string>>;
  /** 직급 소품 프레임 접두(예: fx/rank_gear/pen). 프레임 = `${prop}_down|right`, 없으면 생략 */
  readonly prop: string | null;
  /** 내 자리 책상 장식 프레임(이 직급까지 누적, 예: fx/desk_deco/mug). 프레임이 없으면 생략 */
  readonly desk: readonly string[];
  /** 승진 결과 화면 '새 옷 지급' 문구 키 */
  readonly promoKey: string | null;
}

export interface GrowthDef {
  /** 오늘 적용되는 능력(이 직급까지 누적) */
  readonly perks: readonly PerkDef[];
  /** 이 직급에서 새로 얻는 능력(승진 안내용) */
  readonly newPerks: readonly PerkDef[];
  readonly look: LookDef | null;
}

export function perkValue(g: GrowthDef | undefined, type: PerkEffect['type']): number | null {
  if (!g) return null;
  let v: number | null = null;
  // 가감형은 합, 배율형(…Mul)은 큰 값 하나
  for (const p of g.perks) if (p.effect.type === type) {
    const x = 'value' in p.effect ? p.effect.value : 1;
    v = type.endsWith('Mul') ? Math.max(v ?? 1, x) : (v ?? 0) + x;
  }
  return v;
}
