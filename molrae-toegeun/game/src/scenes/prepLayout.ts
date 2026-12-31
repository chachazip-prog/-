/**
 * T-420(BUG-096) 출근 준비 화면 세로 배치(순수 함수, Phaser·데이터 로더 의존 없음). 씬 `prepV4`와 smoke(`scripts/smoke-prep.ts`)가 같은 계산을 쓴다.
 * - 정보 줄(모드·제목·미션·대표님·시설·도전·소문·소식) → (대표님 패스) → 아이템 칸 → 동료 부르기 칸 → [출근!]
 * - 줄 높이는 호출 측이 잰다(씬 = BitmapText 경계, smoke = Phaser GetBitmapTextSize + 같은 폰트)
 * - 넘침 규칙(D-271): 모든 요소는 [출근!]과 2px 이상 떨어진다. 넘치면 ① 소식 설명 줄(기존 규칙) ② 동료 부르기 설명 줄(안내 문구, 제목과 함께)을 뺀다.
 *   동료 버튼이 나올 수 있는 날은 버튼을 뺄 수 없으므로 ③ 동료 칸 제목(버튼 이름이 대신함) ④ PREP_DROP_ORDER 정보 줄을 차례로 뺀다.
 *   넘치지 않는 배치(기능 끈 날 대부분)는 기존 계산식과 좌표가 같다
 */
import type { Strings } from '../content/strings';
import type { DayContent } from '../core/day/types';
import { chalFor, rumorDay } from '../content/funX';
import { scenarioModeOf, scenarioTable, type ScenarioMode } from '../content/scenarioRules';

type T = Readonly<Record<string, unknown>>;
type O = Record<string, unknown>;

export const PREP = {
  top: 38, gap: 4, minItemsY: 100, ceoPassH: 30,
  slotH: 56, slotGap: 3, descH: 32, itemsHead: 14,
  helperHead: 13, helperBtnH: 32, goFromBottom: 34, goH: 26,
  /** 동료 칸 고정 자리(버튼 아래 끝 ~ [출근!]) 간격 */
  goGap: 4,
  /** 겹침 판정: 모든 요소 아래 끝 ~ [출근!] 최소 간격(기존 소식 줄 규칙과 같음) */
  minGap: 2,
} as const;

export type PrepCol = 'ink' | 'point' | 'dark';
export type PrepRowId = 'mode' | 'title' | 'sub' | 'coffee' | 'quota' | 'missions' | 'ceo' | 'mine' | 'chal' | 'rumor' | 'newsName' | 'newsDetail';
export interface PrepRow { readonly id: PrepRowId; readonly text: string; readonly col: PrepCol; /** 한 줄(14px)을 넘으면 대신 쓸 짧은 문구 */ readonly alt?: string }

/** 시나리오 모드 줄·마감 날 부제 키(scenario.json). 없으면 null */
export function scenarioUiKeys(t: T, day: number): { mode: ScenarioMode; modeKey: string | null; subKey: string | null } {
  const mode = scenarioModeOf(t, day), s = scenarioTable(t);
  if (!s || mode === 'normal') return { mode, modeKey: null, subKey: null };
  const blk = s[mode === 'crackdown' ? 'crackdown' : 'leadSneak'] as O | undefined;
  const ui = mode === 'crackdown' ? (blk?.['ui'] as O | undefined) : blk;
  const k = ui?.['modeKey'], sk = mode === 'crackdown' ? ((blk?.['ui'] ?? {}) as O)['modeSubKey'] : null;
  return { mode, modeKey: typeof k === 'string' ? k : null, subKey: typeof sk === 'string' ? sk : null };
}

/** 정보 줄 목록(그리는 순서). news = 오늘의 사무실 소식(대표님 날·마감 날은 호출 측이 null) */
export function prepRows(t: T, str: Strings, day: number, c: DayContent, news: { head: string; names: string; detail: string } | null): PrepRow[] {
  const out: PrepRow[] = [];
  const add = (id: PrepRowId, text: string, col: PrepCol = 'ink', alt?: string) => { out.push(alt === undefined ? { id, text, col } : { id, text, col, alt }); };
  const sk = scenarioUiKeys(t, day), crack = sk.mode === 'crackdown';
  if (sk.modeKey && str.has(sk.modeKey)) add('mode', str.t(sk.modeKey), 'point');
  add('title', str.variants(c.titleKey) > 1 ? str.t(c.titleKey, undefined, c.day) : str.t(c.titleKey));
  if (crack) { if (sk.subKey && str.has(sk.subKey)) add('sub', str.t(sk.subKey), 'dark'); }
  // T-353: 필수 0(pacing 1일차)이면 '칼퇴하려면 0개' 대신 '커피는 덤' 안내
  else if (c.missionsRequired === 0 && str.has('pace.tut.coffee_optional')) { add('coffee', str.t('pace.tut.coffee_optional'), 'dark'); add('quota', str.t('prep.quota', { n: Math.round(c.work.quota * 100) }), 'dark'); }
  else add('missions', `${str.t('prep.missions', { n: c.missions.length, total: c.missionsRequired })} · ${str.t('prep.quota', { n: Math.round(c.work.quota * 100) })}`, 'dark');
  // 마감 날은 대표님 줄 없음(T-418 전 빈 줄 line('')은 BitmapText 빈 경계(±MAX)로 뒤 줄을 화면 밖에 보내던 자리표시 → 뺌)
  if (!crack) add('ceo', str.t(c.ceoVisit ? 'prep.ceo_forecast' : 'prep.ceo_none'), c.ceoVisit ? 'point' : 'dark');
  if (!crack && c.facility?.mineHintKey && c.missions.some((m) => m.facilityMission) && str.has(c.facility.mineHintKey)) add('mine', str.t(c.facility.mineHintKey), 'dark');
  // T-418 P4 오늘의 도전(1·2일차 첫 판은 씬이 숨김, 자리는 그대로)·P2 오늘의 소문(일차 고정, 결과 무관)
  const ch = chalFor(t, day, sk.mode, crack ? { missions: [] } : c), ru = rumorDay(t, day);
  if (ch) add('chal', str.t('chal.detail', { text: str.t(ch.key) }), 'dark');
  if (ru) add('rumor', `${str.t('rumor.label')}: ${str.t(ru.key)}`, 'dark');
  // T-271 오늘의 사무실 소식: 이름 줄은 항상(두 줄이면 이름만), 설명 줄은 아래 칸을 밀어내지 않을 때만
  if (news) {
    add('newsName', news.head ? `${news.head} · ${news.names}` : news.names, 'point', news.names);
    if (news.detail) add('newsDetail', news.detail, 'dark');
  }
  return out;
}

export interface PrepPlanIn {
  readonly H: number;
  readonly rows: readonly PrepRow[];
  /** label 10px·줄 간격 2·폭(LOGICAL_WIDTH − 24) 줄바꿈 높이(px). 빈 문자열은 0 */
  readonly h: (text: string) => number;
  readonly ceoPass: boolean;
  readonly items: boolean;
  readonly itemsOn: boolean;
  /** 아이템 잠김 안내 문구(itemsOn이 false일 때) */
  readonly lockedText: string;
  /** 랭킹 고지 높이(줄 간격 0. 랭킹 켜짐 + 지원일 때만, 아니면 null) */
  readonly lbNoteH: number | null;
  readonly helper: boolean;
  /** 동료 버튼이 나올 수 있는 날(해금·마감 날 아님·대표님 날 막힘 아님). 이때는 버튼 32px 자리를 늘 확보 */
  readonly helperButtons: boolean;
  /** 동료 칸 제목 높이(body 12px 한 줄) */
  readonly helperTitleH: number;
}

export interface PrepPlan {
  readonly rows: readonly { readonly row: PrepRow; readonly text: string; readonly y: number; readonly h: number }[];
  /** 넘쳐서 뺀 정보 줄 id(빼는 순서) */
  readonly dropped: readonly PrepRowId[];
  readonly ceoPassY: number | null;
  readonly itemsY: number;
  readonly lbNoteY: number | null;
  readonly lockedY: number | null;
  readonly slotY: number;
  readonly descY: number;
  readonly helperY: number;
  /** 동료 칸 제목을 그리는지(버튼 날 넘치면 빼고 버튼만, 버튼 이름이 '동료 부르기'를 대신함) */
  readonly helperTitle: boolean;
  /** 동료 칸 본문(설명 줄·버튼) 위 끝 */
  readonly bodyY: number;
  readonly goY: number;
  /** 동료 칸·위 칸 아래 끝 상한(= [출근!] − minGap) */
  readonly bodyMax: number;
  /** 정보 줄·아이템 칸 아래 끝(동료 칸 위) */
  readonly aboveHelper: number;
}

/**
 * 넘칠 때 빼는 정보 줄 순서(소식 설명 줄은 기존 규칙으로 먼저 빠짐). 'ceo'는 '대표님 순시 없음' 줄만(순시 예고는 빼지 않음).
 * 도전은 출근부 상세 패널에도 나오므로 소문(출근 준비 화면에만 나옴)보다 먼저 뺀다
 */
export const PREP_DROP_ORDER: readonly PrepRowId[] = ['ceo', 'mine', 'newsName', 'chal', 'rumor'];

function layout(p: PrepPlanIn, skip: ReadonlySet<PrepRowId>, title: boolean): PrepPlan {
  const goY = p.H - PREP.goFromBottom;
  const itemsNeed = p.items ? 12 + PREP.slotH + PREP.slotGap + 32 : 0, helperNeed = p.helper ? 12 + 34 : 0;
  const rows: { row: PrepRow; text: string; y: number; h: number }[] = [];
  const dropped: PrepRowId[] = [];
  let y: number = PREP.top;
  for (const row of p.rows) {
    let text = row.text, h = p.h(text);
    if (row.alt !== undefined && h > 14) { text = row.alt; h = p.h(text); }
    if ((row.id === 'newsDetail' && Math.max(y + h + PREP.gap + 2, PREP.minItemsY) + itemsNeed + helperNeed > goY - 2) || skip.has(row.id)) { dropped.push(row.id); continue; }
    rows.push({ row, text, y, h });
    y += h + PREP.gap;
  }
  let ceoPassY: number | null = null;
  if (p.ceoPass) { ceoPassY = y; y += PREP.ceoPassH; }
  y = Math.max(y + 2, PREP.minItemsY);
  const itemsY = y;
  const showLb = p.lbNoteH !== null && y + itemsNeed + helperNeed + 26 <= goY - 2;
  let lbNoteY: number | null = null, lockedY: number | null = null, slotY = 0, descY = 0;
  if (p.items) {
    if (showLb) { lbNoteY = y + 12; y += p.lbNoteH! + PREP.gap; }
    y += PREP.itemsHead;
    if (!p.itemsOn) { lockedY = y; y += p.h(p.lockedText) + PREP.gap; }
    else { slotY = y; y += PREP.slotH + PREP.slotGap; descY = y; y += PREP.descH; }
  }
  const aboveHelper = y;
  // 동료 칸: [출근!] 바로 위 고정(제목 13 + 버튼 32). 위 칸이 길면 그 아래로 밀림
  const helperY = Math.max(y + 2, goY - PREP.goGap - PREP.helperBtnH - PREP.helperHead);
  return { rows, dropped, ceoPassY, itemsY, lbNoteY, lockedY, slotY, descY, helperY, helperTitle: title, bodyY: title ? helperY + PREP.helperHead : helperY, goY, bodyMax: goY - PREP.minGap, aboveHelper };
}

/**
 * 배치 계산. 기능이 꺼진 날처럼 넘치지 않으면 기존 계산식 그대로.
 * 동료 버튼 날: 버튼(32px)이 [출근!] 위에 들어갈 때까지 ① 동료 칸 제목 ② PREP_DROP_ORDER 정보 줄을 차례로 뺀다.
 * 안내 문구 날: 정보 줄은 그대로 두고, 씬이 helperBodyFits로 설명 줄(+ 제목)을 뺀다(D-271). 위 칸(아이템)까지 넘치면 같은 순서로 정보 줄을 뺀다
 */
export function planPrep(p: PrepPlanIn): PrepPlan {
  const skip = new Set<PrepRowId>();
  const btn = p.helper && p.helperButtons;
  let title = true, plan = layout(p, skip, title);
  const fits = (q: PrepPlan) => q.aboveHelper <= q.bodyMax && (!btn || q.bodyY + PREP.helperBtnH <= q.bodyMax);
  if (fits(plan)) return plan;
  if (btn) { title = false; plan = layout(p, skip, title); }
  for (const id of PREP_DROP_ORDER) {
    if (fits(plan)) break;
    if (!p.rows.some((r) => r.id === id && !(id === 'ceo' && r.col === 'point'))) continue;
    skip.add(id); plan = layout(p, skip, title);
  }
  return plan;
}

/** 동료 칸 본문(높이 h)이 [출근!]과 겹치지 않고 들어가는지. 안내 문구가 false면 설명 줄을 빼고(D-271), 이때 제목도 함께 뺀다(본문 없는 제목만 남지 않게) */
export function helperBodyFits(plan: PrepPlan, h: number): boolean { return plan.bodyY + h <= plan.bodyMax; }
