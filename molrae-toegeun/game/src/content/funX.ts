/**
 * T-418(REQ-051·D-269) 재미 4종 규칙(순수 함수, 확률 없음). 데이터: fun.json journal·rumor·fridayLead·challenge.
 * 블록이 없거나 enabled:false면 null(= 지금 판과 같음). 문구는 키만 돌려줌
 */
import type { TitleDef } from '../core/day/fun';
import { condsOf, funSource } from './funRules';
import { scenarioModeOf } from './scenarioRules';

type O = Record<string, any>;
type T = Readonly<Record<string, unknown>>;

/** 켜진 블록(raw). 없으면 null */
export function fx(t: T, k: string): O | null {
  const b = funSource(t)?.[k] as O | undefined;
  return b && typeof b === 'object' && b['enabled'] !== false ? b : null;
}

const jrOn = (t: T, b: O, d: number, mode: string = scenarioModeOf(t, d)) => d >= (b['fromDay'] ?? 3) && !(b['offModes'] ?? []).includes(mode);

/** P1 그날 일지 칸 id(j01~). 대상 날 아님·꺼짐 = null */
export function jrDay(t: T, day: number, mode?: string): string | null {
  const b = fx(t, 'journal');
  if (!b || !jrOn(t, b, day, mode)) return null;
  let n = 0;
  for (let d = b['fromDay'] ?? 3; d < day; d++) if (jrOn(t, b, d)) n++;
  return `j${String(n % (b['entryCount'] ?? 32) + 1).padStart(2, '0')}`;
}

/** P2 그날 소문(편 s·화 n). 없으면 null */
export function rumorDay(t: T, day: number): { key: string } | null {
  for (const [s, v] of Object.entries((fx(t, 'rumor')?.['stories'] ?? {}) as O)) {
    const n = (v['days'] as number[]).indexOf(day) + 1;
    if (n) return { key: `rumor.${s}.${n}` };
  }
  return null;
}

/** P3 그날 불금 규칙(raw). 대상 날 아님 = null */
export function friDay(t: T, day: number, mode: string): O | null {
  const b = fx(t, 'fridayLead'), r = b?.['dayRange'] as number[] | undefined;
  return b && r && day >= r[0]! && day <= r[1]! && (day - 1) % 5 === b['weekday'] && (b['modes'] ?? ['normal']).includes(mode) ? b : null;
}

/** P4 그날 도전(확률 없음: 일차 순환 + requires 첫 만족). missions = 그날 미션 id, on = 그날 켜진 fun 블록 */
export function chalDay(t: T, day: number, mode: string, missions: readonly string[], on: (k: string) => boolean): { id: string; key: string; when: ReturnType<typeof condsOf> } | null {
  const b = fx(t, 'challenge');
  if (!b || day < (b['fromDay'] ?? 1) || day > (b['toDay'] ?? 64)) return null;
  const L = (b['templates'] as O[]).filter((x) => x['mode'] === (mode === 'crackdown' ? 'crackdown' : 'sneak'));
  for (let i = 0; i < L.length; i++) {
    const x = L[((day - 1) % L.length + i) % L.length]!, q = (x['requires'] ?? {}) as O;
    if ((q['mission'] && !missions.includes(q['mission'])) || (q['block'] && !on(q['block'])) || missions.length < (q['minMissions'] ?? 0)) continue;
    return { id: x['id'], key: x['textKey'] ?? `chal.${x['id']}`, when: condsOf(x['when']) };
  }
  return null;
}

/** P4 그날 콘텐츠로 도전 고르기(미션 id·켜진 fun 블록) */
export const chalFor = (t: T, day: number, mode: string, c: { readonly missions: readonly { readonly id: string }[]; readonly fun?: object }) =>
  chalDay(t, day, mode, c.missions.map((m) => m.id), (k) => !!(c.fun as O | undefined)?.[k]);

/** P1 도감 목록(일지 32칸, 이름 jr.card {n}). P2 소문 도감 탭은 용량 줄이기 목록 ②로 뺌(보드·준비 화면 표시만) */
export function jrCodex(t: T): TitleDef[] {
  const b = fx(t, 'journal');
  return b ? Array.from({ length: b['entryCount'] }, (_, i) => { const id = `j${String(i + 1).padStart(2, '0')}`; return { id, nameKey: b['codex']['cardKey'], nv: { n: i + 1 }, descKey: `jr.${id}`, priority: 0, when: [] }; }) : [];
}
