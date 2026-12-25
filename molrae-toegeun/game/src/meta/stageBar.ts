/**
 * T-353(REQ-047, D-237) 스테이지 진행 막대 계산(렌더링 무관 순수 TS).
 * 데이터: days.stages.progressUi(기본 꺼짐) + ranks[].dayRange(구간) + ranks[].look.prop(구간 경계 아이콘).
 * 사양 design/stage-progress-pacing-spec.md §5.
 */
import { evoLookOfRank, evoOf } from '../content/evoRules';
import { arr, num, obj, type RankSpan, type StageConfig } from './config';

type Tables = Readonly<Record<string, unknown>>;

export interface ProgressUiDef {
  readonly hud: { readonly widthPx: number; readonly heightPx: number; readonly showNumber: boolean };
  readonly title: { readonly showNextRank: boolean; readonly showMilestoneIcons: boolean };
  readonly introCard: boolean;
  readonly result: { readonly advanceAnim: boolean; readonly advanceSec: number; readonly startSec: number; readonly fillSec: number; readonly holdSec: number; readonly maxCutSec: number; readonly stampSfx: string; readonly onlyIfUnlockNext: boolean };
  /** 직급 id → 소품 그림 키(ranks[].look.prop, 없으면 없음) */
  readonly props: Readonly<Record<string, string>>;
}

/** 켜짐이면 정의, 아니면 null. stages.enabled가 꺼져 있으면 항상 null(사양: stages가 켜졌을 때만 의미) */
export function progressUiOf(tables: Tables): ProgressUiDef | null {
  const st = obj(obj(tables['days'])['stages']);
  const pu = obj(st['progressUi']);
  if (st['enabled'] !== true || Object.keys(pu).length === 0) return null;
  if (pu['enabled'] !== true) return null;
  const h = obj(pu['hud']), t = obj(pu['title']), ic = obj(pu['introCard']), r = obj(pu['result']);
  const props: Record<string, string> = {}, evo = evoOf(tables);
  for (const rk of arr(obj(tables['ranks'])['ranks']).map(obj)) {
    // T-429 진화가 켜지면 새 소품(손, 없으면 목)
    const l = evo ? evoLookOfRank(evo, String(rk['id'])) : null, id = l?.hand ?? l?.neck;
    const p = evo ? (id ? evo.propFrame.replace('{id}', id).replace('_{dir}', '') : null) : obj(rk['look'])['prop'];
    if (typeof rk['id'] === 'string' && typeof p === 'string') props[rk['id']] = p;
  }
  return {
    hud: { widthPx: Math.max(8, num(h['widthPx'], 44)), heightPx: Math.max(1, Math.min(4, num(h['heightPx'], 3))), showNumber: h['showNumber'] !== false },
    title: { showNextRank: t['showNextRank'] !== false, showMilestoneIcons: t['showMilestoneIcons'] !== false },
    introCard: ic['show'] !== false,
    result: {
      advanceAnim: r['advanceAnim'] !== false, advanceSec: Math.max(0, Math.min(1, num(r['advanceSec'], 0.6))),
      // T-367 BUG-075(D-240): 차오름 시작·길이 상한·완료 유지·성공 카드 컷 최대 길이. [임시] 데이터 키가 아직 없어 기본값(키가 생기면 그 값)
      startSec: Math.max(0, num(r['startSec'], 0.15)), fillSec: Math.max(0, Math.min(num(r['advanceSec'], 0.6), num(r['fillMaxSec'], 0.35))),
      holdSec: Math.max(0, num(r['holdSec'], 0.7)), maxCutSec: Math.max(0, num(r['maxCutSec'], 1.4)),
      stampSfx: typeof r['stampSfx'] === 'string' ? r['stampSfx'] : 'sfx_stamp', onlyIfUnlockNext: r['onlyIfUnlockNext'] !== false,
    },
    props,
  };
}

export interface StageBarSeg { readonly id: string; readonly from: number; readonly to: number }

export interface StageBarModel {
  /** 오늘 일차 */
  readonly day: number;
  readonly total: number;
  readonly endless: boolean;
  /** 막대 구간(끝이 있는 직급만, 일차 순) */
  readonly segs: readonly StageBarSeg[];
  readonly rank: RankSpan | undefined;
  /** 다음 직급(엔드리스·마지막 구간 다음이 없으면 undefined) */
  readonly next: RankSpan | undefined;
  /** 다음 직급 첫날까지 남은 일수(오늘 포함 안 함: 과장 29일 → 차장 41일 = 12일). 다음 직급 없으면 null */
  readonly daysToNext: number | null;
  /** 오늘이 지금 직급 마지막 날 */
  readonly lastDayOfRank: boolean;
  /** 엔드리스: 임원 n일째, 이번 분기 k/size */
  readonly endlessDay: number;
  readonly lapK: number;
  readonly lapSize: number;
}

export function stageBarModel(cfg: StageConfig, day: number): StageBarModel {
  const total = cfg.careerTotalDays;
  const segs = cfg.ranks.filter((r) => r.to !== null && r.from <= total).map((r) => ({ id: r.id, from: r.from, to: Math.min(total, r.to as number) }));
  const rank = cfg.ranks.find((r) => day >= r.from && (r.to === null || day <= r.to)) ?? cfg.ranks[cfg.ranks.length - 1];
  const next = rank ? cfg.ranks.find((r) => r.from > rank.from) : undefined;
  const endless = day >= cfg.endlessFromDay;
  const endlessDay = endless ? day - cfg.endlessFromDay + 1 : 0;
  const size = Math.max(1, cfg.endlessPageSize);
  return {
    day, total, endless, segs, rank, next,
    daysToNext: next ? next.from - day : null,
    lastDayOfRank: !!rank && rank.to !== null && day === rank.to,
    endlessDay, lapK: endless ? ((endlessDay - 1) % size) + 1 : 0, lapSize: size,
  };
}

/** 막대 x 위치(일차 d칸의 왼쪽 끝, d = 1..total+1). 칸 폭 = 일수 비례 */
export function cellX(x: number, w: number, total: number, d: number): number {
  return x + Math.round(w * (Math.max(1, Math.min(total + 1, d)) - 1) / Math.max(1, total));
}
