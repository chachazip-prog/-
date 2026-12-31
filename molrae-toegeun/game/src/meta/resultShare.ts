/**
 * T-263(D-204, REQ-012) 보상 없는 일반 결과 공유 문구 — 순수 함수(헤드리스 검사용).
 * 줄: share.result.leave/overtime({n}일차·{stars}·{title}) · (서버 켜짐 + 카운터 값 + 칼퇴 판만) counter.share_line · 링크.
 * 회사 이름(D-136)·성별 값(D-091)·대사 인용은 넣지 않음. 보상·혜택 문구 없음(D-021).
 * 들킴 = share.result.caught, 칭호 없는 판 = share.result.no_title 줄 + 결과 줄(T-268).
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

/** 칼퇴(leave·leave_short) = share.result.leave, 야근 = share.result.overtime, 들킴 = share.result.caught(칭호 없음) */
export function resultShareKey(outcome: string): string {
  return isKaltoe(outcome) ? 'share.result.leave' : outcome === 'overtime' ? 'share.result.overtime' : 'share.result.caught';
}

/** 앞머리 줄. T-268: 칭호가 하나도 없는 칼퇴·야근 판은 {title} 문장 대신 share.result.no_title 줄 + 결과 줄(결과 제목 + 별) */
function headLines(str: Str, x: ResultShareInput): string[] {
  const key = resultShareKey(x.outcome);
  const plain = `${str.t(x.titleKey)} ${str.t('result.stars', { n: x.stars })}`;
  const vars = { n: x.day, stars: x.stars, title: x.titleName };
  if (key === 'share.result.caught') return [str.has(key) ? str.t(key, vars) : plain];
  if (x.titleName && str.has(key)) return [str.t(key, vars)];
  return [str.has('share.result.no_title') ? str.t('share.result.no_title') : '', plain];
}

export function buildResultShare(str: Str, x: ResultShareInput, link: string | null): string {
  const lines = [
    ...headLines(str, x),
    x.counterN !== null && isKaltoe(x.outcome) && str.has('counter.share_line') ? str.t('counter.share_line', { n: x.counterN.toLocaleString('ko-KR') }) : '',
    link ?? '',
  ];
  return lines.filter((l) => l !== '').join('\n');
}

/**
 * T-322(BUG-070) 마감 챙기는 날 공유 문구 키: crackdown.ui.shareKeys[별](배열 끝을 넘으면 마지막 = '★2+' 같은 묶음)가
 * strings에 있으면 그것, 없으면 crackdown.ui.shareKey(기존 한 줄). 둘 다 없으면 null(공유 버튼 없음)
 */
export function crackShareKey(str: Str, ui: Readonly<Record<string, unknown>>, stars: number): string | null {
  const list = Array.isArray(ui['shareKeys']) ? (ui['shareKeys'] as unknown[]) : [];
  if (list.length > 0) {
    const k = list[Math.max(0, Math.min(list.length - 1, Math.floor(stars)))];
    if (typeof k === 'string' && str.has(k)) return k;
  }
  const base = ui['shareKey'];
  return typeof base === 'string' && str.has(base) ? base : null;
}

/** 마감 챙기는 날 공유: 문구 키 한 줄 + 링크(인원·이름·성별 변수 없음, manager-scenario-spec §2 공유 카드) */
export function buildCrackShare(str: Str, shareKey: string, link: string | null): string {
  return [str.has(shareKey) ? str.t(shareKey) : '', link ?? ''].filter((l) => l !== '').join('\n');
}
