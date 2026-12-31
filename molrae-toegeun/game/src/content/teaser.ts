/**
 * T-456(D-296) 결과 화면의 '내일' 한 줄. 다음 날에 새로 나오는 것 하나(없으면 그날의 버릇·변수). 표시 전용, 순수.
 * 우선순위: 새 직급 → 마감 챙기는 날 → 처음 나오는 버릇·변수 → 새 할 일 → 버릇 → 변수
 */
import { hideDef, hideHabitOf, hidePlanOf } from './hideDay';
import { scenarioModeOf } from './scenarioRules';

type T = Readonly<Record<string, unknown>>;
type O = Record<string, any>;
export interface Teaser { readonly key: string; readonly fresh: boolean; readonly vars?: Readonly<Record<string, string>> }

export function teaserOf(t: T, today: number): Teaser | null {
  const h = hideDef(t), day = today + 1;
  if (!h) return null;
  const rank = ((t['ranks'] as O)['ranks'] as O[]).find((r) => r['dayRange']?.[0] === day);
  if (rank) return { key: 'teaser.rank', fresh: false, vars: { rankKey: rank['nameKey'] as string } };
  if (scenarioModeOf(t as never, day) === 'crackdown') return { key: 'teaser.crackdown', fresh: scenarioModeOf(t as never, day - 1) !== 'crackdown' };
  const hf = (h['habitFirst'] as Record<string, string>)?.[String(day)], tf = (h['first'] as Record<string, string>)?.[String(day)];
  if (hf) return { key: `teaser.habit.${hf}`, fresh: true };
  if (tf) return { key: `teaser.twist.${tf}`, fresh: true };
  const un = Object.entries(h['unlock'] as Record<string, number>).find(([, d]) => d === day);
  // 첫 며칠은 할 일이 정해져 있음(todo): 처음 나오는 것
  const td = h['todo'] as Record<string, string[]>, nw = td[day]?.find((id) => !Array.from({ length: day - 1 }, (_, i) => td[i + 1] ?? []).flat().includes(id));
  if (nw) return { key: 'teaser.todo', fresh: true, vars: { nameKey: `event.${nw}.name` } };
  if (un) return { key: 'teaser.todo', fresh: true, vars: { nameKey: `event.${un[0]}.name` } };
  const hb = hideHabitOf(t, day), tw = hidePlanOf(t, day, false)?.twist ?? 'none';
  if (tw !== 'none' && day % 2 === 0) return { key: `teaser.twist.${tw}`, fresh: false };
  return hb ? { key: `teaser.habit.${hb['id'] as string}`, fresh: false } : tw !== 'none' ? { key: `teaser.twist.${tw}`, fresh: false } : null;
}

type Str = { has(k: string): boolean; t(k: string, v?: Readonly<Record<string, string | number>>): string };
/** 결과 화면 한 줄(없으면 빈 글) */
export function teaserLine(t: T, today: number, str: Str): string {
  const x = teaserOf(t, today);
  if (!x) return '';
  const v: Record<string, string> = {};
  if (x.vars?.['rankKey']) v['rank'] = str.t(x.vars['rankKey']);
  if (x.vars?.['nameKey']) v['name'] = str.t(x.vars['nameKey']);
  return str.has(x.key) ? str.t(x.fresh ? 'teaser.fresh' : 'teaser.line', { text: str.t(x.key, v) }) : '';
}
