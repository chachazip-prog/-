/**
 * T-260(R-02·R-03, D-203) 등급 표시(브릿지 뷰) 설정 — 순수 함수(렌더링 없음, 헤드리스 검사용).
 * 데이터: rules.json `rating` {enabled, grade, number, contentInfo[], showSec, (선택) iconKey}.
 * 블록이 없거나 enabled !== true면 off(화면 변화 없음).
 * [추정] R-03 표시 형식(아이콘·번호·내용정보·표시 시간)은 원문 대조 전 — 값은 모두 데이터에서 받음.
 */

export interface RatingConfig {
  readonly on: boolean;
  /** 예: 'all' | '12' | '15' | '19' (기획 값 그대로) */
  readonly grade: string;
  /** 등급분류번호(없으면 빈 문자열 → 번호 줄 생략) */
  readonly number: string;
  /** 내용정보(문구 키 또는 글자) */
  readonly contentInfo: readonly string[];
  /** 표시 시간(초). 0 이하 = 기본 2초 */
  readonly showSec: number;
  /** 공식 등급 아이콘 이미지 후보 키(오너가 넣기 전에는 없음 → 글자 대체) */
  readonly iconKeys: readonly string[];
}

const DEFAULT_SEC = 2;

export function ratingConfig(tables: Readonly<Record<string, unknown>>): RatingConfig {
  const rules = (tables['rules'] ?? {}) as Record<string, unknown>;
  const r = (rules['rating'] ?? {}) as Record<string, unknown>;
  const grade = typeof r['grade'] === 'string' || typeof r['grade'] === 'number' ? String(r['grade']).trim() : '';
  const number = typeof r['number'] === 'string' || typeof r['number'] === 'number' ? String(r['number']).trim() : '';
  const contentInfo = Array.isArray(r['contentInfo']) ? r['contentInfo'].filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [];
  const sec = typeof r['showSec'] === 'number' && Number.isFinite(r['showSec']) && r['showSec'] > 0 ? Math.min(10, r['showSec']) : DEFAULT_SEC;
  const custom = typeof r['iconKey'] === 'string' && r['iconKey'] ? [r['iconKey']] : [];
  return {
    on: r['enabled'] === true && grade !== '',
    grade, number, contentInfo, showSec: sec,
    iconKeys: [...custom, `rating_${grade}`, `ui/rating_${grade}`],
  };
}

/** 문구 키가 없을 때 쓰는 등급 이름 대체(공식 표기). 키 `rating.grade.{grade}`가 있으면 그쪽 우선 */
export const GRADE_FALLBACK: Readonly<Record<string, string>> = {
  all: '전체이용가', '0': '전체이용가', '12': '12세이용가', '15': '15세이용가', '18': '청소년이용불가', '19': '청소년이용불가', adult: '청소년이용불가',
};

/** 내용정보 대체 표기(데이터가 영문 id로 올 때). 키 `rating.content.{id}`가 있으면 그쪽 우선 */
export const CONTENT_FALLBACK: Readonly<Record<string, string>> = {
  sexual: '선정성', violence: '폭력성', fear: '공포', language: '언어의 부적절성', drug: '약물', crime: '범죄', gambling: '사행성',
};

export interface RatingLines { readonly grade: string; readonly number: string; readonly content: string }

/** 화면에 쓸 글줄(문구 함수 주입: 키가 있으면 데이터 문구 우선) */
export function ratingLines(c: RatingConfig, str: { has(k: string): boolean; t(k: string, v?: Readonly<Record<string, string | number>>): string }): RatingLines {
  const gk = `rating.grade.${c.grade}`;
  const grade = str.has(gk) ? str.t(gk) : GRADE_FALLBACK[c.grade] ?? c.grade;
  const number = !c.number ? '' : str.has('rating.number') ? str.t('rating.number', { n: c.number }) : `등급분류번호 ${c.number}`;
  const items = c.contentInfo.map((x) => (str.has(x) ? str.t(x) : str.has(`rating.content.${x}`) ? str.t(`rating.content.${x}`) : CONTENT_FALLBACK[x] ?? x));
  const content = items.length === 0 ? '' : str.has('rating.content') ? str.t('rating.content', { list: items.join(' · ') }) : `내용정보: ${items.join(' · ')}`;
  return { grade, number, content };
}

let shownThisLaunch = false;
/** 앱 실행당 한 번(게임 접속 화면). 표시를 끝까지 마친 뒤 true */
export const ratingShown = (): boolean => shownThisLaunch;
export const markRatingShown = (): void => { shownThisLaunch = true; };
