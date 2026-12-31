/// <reference types="node" />
/**
 * T-420(BUG-096) 출근 준비 화면 레이아웃 스모크(개발자용). `npm run smoke:craft`의 smoke-funx 뒤에서 돎.
 * prepV4가 쓰는 순수 배치(src/scenes/prepLayout.ts)를 1~64일 × (재미 4종 켬/끔) × 동료 칸 본문(버튼 / 안내 문구 4종) × 대표님 패스 유무로 계산하고,
 * 글자 높이는 실제 폰트(public/fonts) + Phaser GetBitmapTextSize로 잰다.
 * 기준: 모든 요소 아래 끝 ≤ [출근!] 위 − 4(동료 칸 본문·제목 포함, 뺀 줄 제외), 모든 요소 위 끝 ≥ 4(화면 테두리 안), 동료 버튼은 항상 들어감,
 *       기능 끔 = 기존 배치(T-418 전 계산식)와 같은 좌표
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../src/config/display';
import { buildDayContent, type Tables } from '../src/content/buildDay';
import { Strings, dataPlaceholderVars, mergedStrings } from '../src/content/strings';
import { computeV4Flags } from '../src/meta/flags';
import { helperConfig, itemsConfig, leaderboardConfig } from '../src/meta/config';
import { itemsUnlocked } from '../src/meta/inventory';
import { PREP, helperBodyFits, planPrep, prepRows, scenarioUiKeys, type PrepPlan, type PrepRow } from '../src/scenes/prepLayout';
import { textMeasurer } from './lib/headlessText';

function findRoot(start: string): string {
  let d = start;
  for (let i = 0; i < 6; i++) { try { readdirSync(join(d, 'data')); readFileSync(join(d, 'package.json')); return d; } catch { d = resolve(d, '..'); } }
  throw new Error('game 루트를 찾지 못함');
}
const ROOT = findRoot(dirname(fileURLToPath(import.meta.url)));
const base: Record<string, unknown> = {};
for (const f of readdirSync(join(ROOT, 'data'))) if (f.endsWith('.json')) base[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'));
delete base['hide']; // T-448: 이 점검은 '숨어서 가기' 이전 규칙(마감 챙기는 날·끔 상태의 바탕)을 봄. 새 규칙은 smoke-hide.ts
const withFun = (on: boolean): Tables => {
  const fun = JSON.parse(JSON.stringify(base['fun'])) as Record<string, Record<string, unknown>>;
  for (const k of ['journal', 'rumor', 'fridayLead', 'challenge']) fun[k]!['enabled'] = on;
  return { ...base, fun } as Tables;
};
let failures = 0;
function check(name: string, ok: boolean, detail = ''): void { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); if (!ok) failures++; }

const label = textMeasurer(ROOT, 'mt-pixel-10');
const H = (s: string) => (s ? label(s, LOGICAL_WIDTH - 24, 2).h : 0);
const H0 = (s: string) => (s ? label(s, LOGICAL_WIDTH - 24, 0).h : 0); // 줄 간격 0(랭킹 고지·동료 안내 문구)
const titleH = (s: string) => label(s, 0, 0).h; // 동료 칸 제목(label 한 줄)

/** T-418 전 prepV4 계산식(정보 줄 → 아이템 → 동료 고정). 기능 끔 비교용 */
function legacy(rows: readonly PrepRow[], ceoPass: boolean, items: boolean, itemsOn: boolean, locked: string, lb: string | null, helper: boolean): number[] {
  const goY0 = LOGICAL_HEIGHT - 34, below = (items ? 12 + 56 + 3 + 32 : 0) + (helper ? 12 + 34 : 0), ys: number[] = [];
  let y = 38;
  for (const r of rows) {
    let h = H(r.text);
    if (r.alt !== undefined && h > 14) h = H(r.alt);
    if (r.id === 'newsDetail' && Math.max(y + h + 4 + 2, 100) + below > goY0 - 2) continue;
    ys.push(y); y += h + 4;
  }
  if (ceoPass) { ys.push(y); y += 30; }
  y = Math.max(y + 2, 100);
  ys.push(y);
  if (items) {
    if (lb !== null && y + below + 26 <= goY0 - 2) { ys.push(y + 12); y += H0(lb) + 4; }
    y += 14;
    if (!itemsOn) { ys.push(y); y += H(locked) + 4; } else { ys.push(y); y += 59; ys.push(y); y += 32; }
  }
  ys.push(Math.max(y + 2, goY0 - 4 - 32 - 13));
  return ys;
}
const flat = (p: PrepPlan, ceoPass: boolean, items: boolean, itemsOn: boolean): number[] => [
  ...p.rows.map((r) => r.y), ...(ceoPass ? [p.ceoPassY!] : []), p.itemsY, ...(p.lbNoteY !== null ? [p.lbNoteY] : []),
  ...(items ? (itemsOn ? [p.slotY, p.descY] : [p.lockedY!]) : []), p.helperY,
];

const news = { head: '오늘의 사무실', names: '깐깐한 감사 · 바쁜 팀장님', detail: '오늘은 팀장님이 자리를 자주 비워요. 그래도 방심은 금물이에요' };
const overlapDays = new Set<number>(), offTop = new Set<number>(), btnMiss = new Set<number>(), descOn = new Set<number>(), descOff = new Set<number>(), compactOn = new Set<number>(), compactOff = new Set<number>();
const dropCount: Record<string, number> = {};
let cases = 0, offSame = 0, offN = 0, plans = 0, worst = { day: 0, gap: 999 };
for (const on of [true, false]) {
  const T = withFun(on);
  const str = new Strings(mergedStrings(T), undefined, dataPlaceholderVars(T));
  const f = computeV4Flags(T, null), itemsCfg = itemsConfig(T), hc = helperConfig(T), lbc = leaderboardConfig(T);
  const lockedTut = str.t('item.locked_tutorial'), lockedCrack = str.has('crack.locked') ? str.t('crack.locked') : lockedTut;
  const tH = titleH(str.t('helper.section_title'));
  for (let day = 1; day <= 64; day++) {
    const c = buildDayContent(T, day), crack = scenarioUiKeys(T, day).mode === 'crackdown';
    // 씬의 helperBlockKey 순서 그대로. null = 버튼
    const fixedBlock = crack ? 'crack.locked' : day < hc.unlockDay ? 'helper.locked_tutorial' : hc.blockedOnCeoDay && c.ceoVisit ? 'helper.ceo_day' : null;
    const bodies: (string | null)[] = !f.helper ? [null] : fixedBlock ? [fixedBlock] : [null, 'helper.empty_hint', 'helper.daily_done'];
    for (const nw of [null, news]) {
      if (nw && (c.ceoVisit || crack)) continue;
      const rows = prepRows(T, str, day, c, nw);
      for (const ceoPass of c.prep?.ceoPassAvailable && !crack ? [false, true] : [false]) {
        const itemsOn = f.items && itemsUnlocked(itemsCfg, day) && !crack;
        const lb = f.leaderboard && str.has(lbc.noticeKey) ? str.t(lbc.noticeKey) : null;
        const lockedText = crack ? lockedCrack : lockedTut;
        const p = planPrep({ H: LOGICAL_HEIGHT, rows, h: H, ceoPass, items: f.items, itemsOn, lockedText, lbNoteH: lb === null ? null : H0(lb), helper: f.helper, helperButtons: f.helper && !fixedBlock, helperTitleH: tH });
        plans++;
        const compact = !p.helperTitle || p.dropped.some((d) => d !== 'newsDetail');
        if (compact) (on ? compactOn : compactOff).add(day);
        for (const d of p.dropped) if (d !== 'newsDetail') dropCount[d] = (dropCount[d] ?? 0) + 1;
        if (!on && !compact) { offN++; if (JSON.stringify(flat(p, ceoPass, f.items, itemsOn)) === JSON.stringify(legacy(rows, ceoPass, f.items, itemsOn, lockedText, lb, f.helper))) offSame++; }
        const lim = p.bodyMax;
        // 정보 줄·대표님 패스(버튼 24)·아이템 칸 아래 끝
        const bottoms = [...p.rows.map((r) => r.y + r.h), ...(p.ceoPassY !== null ? [p.ceoPassY + 24] : []), p.aboveHelper];
        const tops = [...p.rows.map((r) => r.y), p.itemsY];
        for (const body of bodies) {
          cases++;
          const b = [...bottoms];
          if (f.helper) {
            if (body === null) { if (!helperBodyFits(p, PREP.helperBtnH)) btnMiss.add(day); b.push(p.bodyY + PREP.helperBtnH); if (p.helperTitle) b.push(p.helperY + tH); }
            else if (p.helperTitle && helperBodyFits(p, H0(str.t(body)))) { b.push(p.bodyY + H0(str.t(body)), p.helperY + tH); }
            else (on ? descOn : descOff).add(day); // 설명 줄(+ 제목) 뺌
          }
          const m = Math.max(...b);
          if (m > lim) overlapDays.add(day);
          if (lim - m < worst.gap) worst = { day, gap: lim - m };
          if (Math.min(...tops) < 4) offTop.add(day);
        }
      }
    }
  }
}
const list = (s: Set<number>) => [...s].sort((a, b) => a - b).join(',') || '없음';
check('출근 준비 1~64일 [출근!]과 겹침 0(재미 켬/끔 × 소식 × 대표님 패스 × 동료 본문)', overlapDays.size === 0, `겹친 날 ${list(overlapDays)} · ${cases}경우 · 최소 여유 ${worst.gap}px(${worst.day}일)`);
check('출근 준비 1~64일 제목·정보 줄 화면 안(위 끝 ≥ 4)', offTop.size === 0, list(offTop));
check('출근 준비 동료 버튼(32px)은 늘 들어감', btnMiss.size === 0, list(btnMiss));
check('넘치지 않는 배치 = 기존 계산식 좌표 그대로(재미 4종 끔)', offSame === offN && offN > 0, `${offSame}/${offN}`);
console.log(`[smoke-prep] 배치 ${plans}개. 동료 설명 줄을 뺀 날(켬): ${list(descOn)} / (끔): ${list(descOff)}`);
console.log(`[smoke-prep] 줄을 줄인 날(켬): ${list(compactOn)} / (끔, 기존부터 넘치던 날): ${list(compactOff)} · 뺀 줄 ${JSON.stringify(dropCount)}`);
console.log(failures === 0 ? '\n[smoke-prep] 전부 통과' : `\n[smoke-prep] 실패 ${failures}건`);
if (failures) process.exit(1);
