/**
 * T-263(D-204, REQ-012) 보상 없는 일반 결과 공유 문구 — 순수 함수(헤드리스 검사용).
 * 줄: 결과(칼퇴/야근/들킴 제목) · 별 · (있으면) 오늘 얻은 칭호 · (서버 켜짐 + 카운터 값 + 칼퇴 판만) counter.share_line · CTA.
 * 회사 이름(D-136)·성별 값(D-091)·대사 인용은 넣지 않음. 보상·혜택 문구 없음(D-021).
 * [임시] share.result_* 키가 아직 없어 대체 문구 사용(키가 생기면 데이터 문구 우선).
 */

type Str = { has(k: string): boolean; t(k: string, v?: Readonly<Record<string, string | number>>): string };

export interface ResultShareInput {
  readonly titleKey: string;
  readonly outcome: string;
  readonly stars: number;
  /** 오늘 새로 얻은 칭호 이름(없으면 빈 문자열) */
  readonly titleName: string;
  /** 카운터 표시 값(서버 꺼짐·미달·실패면 null) */
  readonly counterN: number | null;
}

export const isKaltoe = (outcome: string): boolean => outcome === 'leave' || outcome === 'leave_short';

export function buildResultShare(str: Str, x: ResultShareInput, link: string | null): string {
  const result = str.t(x.titleKey);
  const game = str.has('ui.title') ? str.t('ui.title') : '';
  const lines = [
    str.has('share.result_head') ? str.t('share.result_head', { result }) : game ? `[${game}] ${result}` : result,
    str.t('result.stars', { n: x.stars }),
    x.titleName ? (str.has('share.result_title') ? str.t('share.result_title', { title: x.titleName }) : `오늘의 칭호: ${x.titleName}`) : '',
    x.counterN !== null && isKaltoe(x.outcome) && str.has('counter.share_line') ? str.t('counter.share_line', { n: x.counterN.toLocaleString('ko-KR') }) : '',
    str.has('share.result_cta') ? str.t('share.result_cta') : '너도 오늘 칼퇴 각 재 볼래?',
    link ?? '',
  ];
  return lines.filter((l) => l !== '').join('\n');
}
