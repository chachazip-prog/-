/** T-457 오늘의 사무실 기록·공유 글(순수) */
type Str = { t(k: string, v?: Readonly<Record<string, string | number>>): string };
export const MARKS = 12;
/** marks: 도전마다 o = 칼퇴, x = 못 함(최근 것부터 자르지 않고 앞 12개) */
export interface TodayLog { readonly ymd: string; readonly marks: string; readonly tries: number; readonly firstTry: number; readonly best: number }
/** 한 판 반영(순수). sec = 판 시간 */
export function addTry(l: TodayLog, out: boolean, sec: number): TodayLog {
  const t = Math.round(sec * 10) / 10, tries = l.tries + 1;
  return { ymd: l.ymd, tries, marks: (l.marks + (out ? 'o' : 'x')).slice(0, MARKS), firstTry: l.firstTry || (out ? tries : 0), best: out ? (l.best ? Math.min(l.best, t) : t) : l.best };
}
export const mdOf = (ymd: string): string => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일`;
/** 공유 글: 제목 · 결과 한 줄 · 도전 칸 · 링크 */
export function todayShare(str: Str, l: TodayLog, habit: string, link: string | null): string {
  const cells = [...l.marks].map((c) => String.fromCodePoint(c === 'o' ? 0x1f7e9 : 0x1f7e5)) /* 초록·빨강 네모. 게임 글꼴에는 없어서 코드로만 적음(공유 글 전용) */.join('');
  return [
    str.t('today.share.head', { d: mdOf(l.ymd), habit: str.t(`today.habit.${habit}`) }),
    l.best ? str.t('today.share.best', { n: l.firstTry, sec: l.best.toFixed(1) }) : str.t('today.share.none', { n: l.tries }),
    cells + (l.tries > MARKS ? '…' : ''), link ?? '',
  ].filter(Boolean).join('\n');
}
