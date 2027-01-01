/**
 * T-278 ④주간 리그 화면(동적 import 청크): 참가 동의 창(T-272 compliance T3: 별명·점수 노출·2주 보관 고지) → 리그 표.
 * 화면에 광고·결제·상점 버튼과 '다시 도전' 재촉 문구 없음(screenRules). 칭호는 내 줄에만 표시(보상 없음).
 * 서버 실패: 10분 안 캐시 → 없으면 live.league.unavailable 한 줄.
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { helperNickKey } from '../meta/invite';
import { color } from '../render/palette';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setWrap, textBox } from '../ui/pixelText';
import { addArt, modalPanel, tk } from '../ui/v4ui';
import { dayScore, standings, titleFor, visibleRows } from './league';
import { join, leagueCfg, loadOptIn, loadView, saveOptIn } from './leagueNet';

export interface Modal { hit: (x: number, y: number) => boolean; destroy: () => void }

const MAX_ROWS = 12, ROW_H = 12;

/** 처음 한 번 묻기가 필요한가(참가 전·아직 안 물음) */
export async function needsAsk(): Promise<boolean> { return !(await loadOptIn()).asked; }
export async function optedIn(): Promise<boolean> { return (await loadOptIn()).on; }

/** 참가 동의 창: 제목·본문·노출/보관 고지 + [참가하기]/[다음에]. 어느 쪽이든 닫으면 '물어봄' */
export function openJoin(scene: Phaser.Scene, onDone: (joined: boolean) => void, depth = 30000): Modal {
  const str = getStrings();
  const C = leagueCfg();
  // [미구현] 처리방침 링크: 앱 안에 처리방침 URL·외부 링크 열기 어댑터가 아직 없음(PM 확인 필요)
  const body = [tk(str, 'live.league.join_body'), tk(str, C.joinPrivacyKey)].join('\n\n');
  const top = Math.round(LOGICAL_HEIGHT / 2 - 90), height = 180;
  const objs: Phaser.GameObjects.GameObject[] = modalPanel(scene, top, height, depth);
  const tt = addPixelText(scene, 0, 0, tk(str, 'live.league.join_title'), { role: 'body', color: color('outline'), align: 'center' }).setDepth(depth + 2).setScrollFactor(0);
  placeText(tt, LOGICAL_WIDTH / 2, top + 14, 0.5, 0.5); objs.push(tt);
  const bt = addPixelText(scene, 0, 0, body, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 3 }).setDepth(depth + 2).setScrollFactor(0);
  setWrap(bt, LOGICAL_WIDTH - 36); placeText(bt, LOGICAL_WIDTH / 2, top + 28, 0.5, 0); objs.push(bt);
  const yes = new UiButton(scene, 20, top + height - 66, LOGICAL_WIDTH - 40, 26, tk(str, 'live.league.join_yes'), { depth: depth + 2, style: 'primary', role: 'label' });
  const no = new UiButton(scene, 20, top + height - 34, LOGICAL_WIDTH - 40, 26, tk(str, 'live.league.join_no'), { depth: depth + 2, style: 'normal', role: 'label' });
  const destroy = () => { for (const o of objs) o.destroy(); yes.destroy(); no.destroy(); };
  return {
    hit: (x, y) => {
      const g = yes.contains(x, y), n = no.contains(x, y);
      if (!g && !n) return true;
      destroy();
      const done = g ? join().then(() => true) : loadOptIn().then((o) => saveOptIn({ ...o, asked: true })).then(() => false);
      void done.catch(() => g).then((ok) => onDone(ok));
      return true;
    },
    destroy,
  };
}

/** 리그 표 창. 불러오는 동안 제목·닫기만 보이고, 받은 뒤 줄을 채움 */
export function openLeague(scene: Phaser.Scene, onClose: () => void, depth = 30000): Modal {
  const str = getStrings();
  const C = leagueCfg();
  const top = 14, height = LOGICAL_HEIGHT - 28, cx = LOGICAL_WIDTH / 2;
  const objs: Phaser.GameObjects.GameObject[] = modalPanel(scene, top, height, depth);
  const text = (s: string, x: number, y: number, ox: number, role: 'body' | 'label' = 'label', col = color('outline')) => {
    const t = addPixelText(scene, 0, 0, s, { role, color: col, align: ox === 0.5 ? 'center' : 'left' }).setDepth(depth + 3).setScrollFactor(0);
    placeText(t, x, y, ox, 0.5); objs.push(t);
    return t;
  };
  text(tk(str, 'live.league.button'), cx, top + 12, 0.5, 'body');
  const close = new UiButton(scene, 20, top + height - 30, LOGICAL_WIDTH - 40, 24, tk(str, 'settings.back'), { depth: depth + 2, style: 'normal', role: 'label' });
  let alive = true;
  const destroy = () => { alive = false; for (const o of objs) o.destroy(); close.destroy(); };

  void loadView().then((v) => {
    if (!alive || !scene.scene.isActive()) return;
    let y = top + 30;
    const line = (s: string, col = color('outline')) => { if (s) { const t = text(s, cx, y, 0.5, 'label', col); setWrap(t, LOGICAL_WIDTH - 36); placeText(t, cx, y - 6, 0.5, 0); y += Math.max(12, Math.ceil(textBox(t).h) + 1); } }; // T-469: 두 줄이 되는 글도 겹치지 않게 실제 높이만큼 내림
    const mySlot = v.state.cur?.s ?? null;
    const cur = v.cur ? standings(C, v.cur) : null;
    const mine = cur?.find((r) => r.s === mySlot) ?? null;
    line(tk(str, 'live.league.score', { n: mine?.score ?? 0 }));
    if (dayScore(C, v.state.stars) >= C.dailyMax) line(tk(str, 'live.league.daily_cap'), color('dark'));
    line(tk(str, C.itemsNoteKey), color('dark'));
    // 지난주(마감): 내 칭호(있으면 아이콘 + 이름) 또는 지난주 등수
    if (v.prev && v.state.prev) {
      const t = titleFor(C, v.prev, v.state.prev.s, v.state.prev.days);
      const pr = standings(C, v.prev).find((r) => r.s === v.state.prev!.s);
      line(tk(str, 'live.league.week_end'));
      if (t) line(tk(str, t.nameKey));
      else if (pr?.rank) line(tk(str, 'live.league.last_rank', { n: pr.rank }), color('dark'));
    }
    y += 4;
    if (cur === null) { line(tk(str, 'live.league.unavailable'), color('dark')); return; }
    if (mySlot === null || cur.length === 0) { line(tk(str, 'live.league.pending'), color('dark')); return; }
    if (cur.length < C.minMembersForTop) line(tk(str, 'live.league.small_group'), color('dark'));
    // 이번 주에 보일 내 칭호 = 지난주 결과(다음 한 주 동안 내 줄에만)
    const myTitle = v.prev && v.state.prev ? titleFor(C, v.prev, v.state.prev.s, v.state.prev.days) : null;
    const { rows, gapBeforeLast } = visibleRows(cur, mySlot, Math.max(3, Math.min(MAX_ROWS, Math.floor((top + height - 36 - y) / ROW_H))));
    const V = v4();
    rows.forEach((r, i) => {
      if (gapBeforeLast && i === rows.length - 1) { text('…', cx, y, 0.5); y += ROW_H - 4; }
      const me = r.s === mySlot;
      if (me) { const bg = scene.add.rectangle(14, y - ROW_H / 2, LOGICAL_WIDTH - 28, ROW_H, color('cool'), 0.25).setOrigin(0, 0).setDepth(depth + 2).setScrollFactor(0); objs.push(bg); }
      const rank = r.rank !== null ? tk(str, 'live.league.rank', { n: r.rank }) : '-';
      const name = me ? tk(str, 'live.league.me') : tk(str, helperNickKey(V.helper, { look: r.look, nick: r.nick }));
      let x = 18;
      if (me && myTitle) {
        const ic = addArt(scene, x + 5, y, [myTitle.icon], depth + 3);
        if (ic) { objs.push(ic); x += 12; }
      }
      text(`${rank} ${name}${me && myTitle ? ` · ${tk(str, myTitle.nameKey)}` : ''}`, x, y, 0);
      text(String(r.score), LOGICAL_WIDTH - 18, y, 1);
      y += ROW_H;
    });
  }).catch(() => { if (alive && scene.scene.isActive()) text(tk(str, 'live.league.unavailable'), cx, top + 60, 0.5, 'label', color('dark')); });

  return {
    hit: (x, y) => {
      if (!close.contains(x, y)) return true;
      destroy();
      onClose();
      return true;
    },
    destroy,
  };
}
