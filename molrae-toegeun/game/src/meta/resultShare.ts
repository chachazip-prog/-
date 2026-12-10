/**
 * T-263(D-204, REQ-012) 보상 없는 일반 결과 공유 문구 — 순수 함수(헤드리스 검사용).
 * 줄: share.result.leave/overtime({n}일차·{stars}·{title}) · (서버 켜짐 + 카운터 값 + 칼퇴 판만) counter.share_line · 링크.
 * 회사 이름(D-136)·성별 값(D-091)·대사 인용은 넣지 않음. 보상·혜택 문구 없음(D-021).
 * [임시] 들킴 결과·칭호가 하나도 없을 때는 전용 키가 없어 결과 제목 + 별 줄(기존 문구 키 조합)로 대체.
 */

type Str = { has(k: string): boolean; t(k: string, v?: Readonly<Record<string, string | number>>): string };

export interface ResultShareInput {
  readonly day: number;
  readonly titleKey: string;
  readonly outcome: string;
  readonly stars: number;
  /** 칭호 이름(오늘 새로 얻은 것, 없으면 가장 최근에 얻은 것, 그것도 없으면 빈 문자열) */
  readonly titleName: string;
  /** 카운터 표시 값(서버 꺼짐·미달·실패면 null) */
  readonly counterN: number | null;
}

export const isKaltoe = (outcome: string): boolean => outcome === 'leave' || outcome === 'leave_short';

/** 칼퇴(leave·leave_short) = share.result.leave, 야근 = share.result.overtime. 들킴·칭호 없음·키 없음 = 결과 제목 + 별 줄(데이터 문구만) */
export function resultShareKey(outcome: string): string | null {
  return isKaltoe(outcome) ? 'share.result.leave' : outcome === 'overtime' ? 'share.result.overtime' : null;
}

export function buildResultShare(str: Str, x: ResultShareInput, link: string | null): string {
  const key = resultShareKey(x.outcome);
  const head = key && x.titleName && str.has(key)
    ? str.t(key, { n: x.day, stars: x.stars, title: x.titleName })
    : `${str.has('ui.title') ? `[${str.t('ui.title')}] ` : ''}${str.t(x.titleKey)} ${str.t('result.stars', { n: x.stars })}`;
  const lines = [
    head,
    x.counterN !== null && isKaltoe(x.outcome) && str.has('counter.share_line') ? str.t('counter.share_line', { n: x.counterN.toLocaleString('ko-KR') }) : '',
    link ?? '',
  ];
  return lines.filter((l) => l !== '').join('\n');
}
