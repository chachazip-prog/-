/**
 * T-242 결과 화면 소셜 묶음(동적 import 청크): 도전 비교·한마디 회신, 도전장 만들기·공유, 쪽지 붙이기(미니맵), 오늘 본 쪽지 '도움됐어요',
 * 받은 답장, 전국 칼퇴 카운터 줄. 서버가 꺼졌거나 실패하면 해당 버튼·줄만 숨긴다. 보상 없음(D-021·D-197).
 */
import { liveDaily, liveLeague, liveSnitch } from '../live';
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import type { DayResult } from '../core/day/types';
import { helperNickKey } from '../meta/invite';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { v4 } from '../state/v4';
import type { UiButton } from '../ui/button';
import { addPixelText, placeText, setWrap, textBox, type UIText } from '../ui/pixelText';
import { addArt, modalPanel, tk } from '../ui/v4ui';
import { counterText } from './config';
import type { SocialFx } from './fx';
import { challengeSuccess, compareChallenge, toBase64, type ChallengeOutcome } from './ghostPath';

/** 소셜 버튼 줄 높이(두 줄 글 포함) */
const ROW_H = 30;
import { social, type GhostRun } from './index';
import * as net from './net';
import { noteSpots, phrasesFor } from './notes';

export interface Modal { hit: (x: number, y: number) => boolean; destroy: () => void }

export interface ResultHost {
  readonly scene: Phaser.Scene;
  readonly day: number;
  readonly result: DayResult;
  readonly practice: boolean;
  readonly run: GhostRun | null;
  readonly fx: SocialFx | null;
  readonly depth: number;
  addButtonAt(x: number, y: number, w: number, text: string, act: () => void): UiButton;
  addObject(o: Phaser.GameObjects.GameObject): void;
  /** 지금 결과 화면 버튼들의 가장 아래 y */
  bottomY(): number;
  /** 결과 패널 배경(소셜 줄을 넣을 만큼 아래로 늘림, BUG-047) */
  panel(): Phaser.GameObjects.Rectangle | null;
  toast(text: string): void;
  setModal(m: Modal | null): void;
  /** 씬이 살아 있고 결과 화면 상태인가 */
  active(): boolean;
}

type Action = { readonly key: string; readonly label: string; readonly run: () => void };

const escapedOf = (r: DayResult): boolean => r.outcome !== 'caught';


export class ResultSocial {
  private buttons: UiButton[] = [];
  private lines: UIText | null = null;
  private outcome: ChallengeOutcome | null;
  private done = new Set<string>();
  private counterLine = '';
  /** T-260 공유 문구용 카운터 값(서버 꺼짐·미달·실패면 null → 공유 문구에 줄 없음) */
  private counterN: number | null = null;

  constructor(private readonly h: ResultHost) {
    this.outcome = h.run ? compareChallenge(escapedOf(h.result), h.result.timeSec, h.run.timeDs) : null;
  }

  /** 결과 화면이 뜬 뒤 한 번 */
  async mount(countRun: boolean): Promise<void> {
    const S = social(), r = this.h.result;
    // 칼퇴 카운터: 퇴근 성공 판(야근·체험 판 제외)만 기기에 쌓아 묶어 보냄
    // BUG-052: 동기화(답장 조회)는 기다리지 않고 먼저 그린 뒤, 응답이 오면 버튼 목록을 다시 계산
    // T-271 ②감사: 적발 판도 셈(감사 기능이 켜졌을 때만 — 꺼져 있으면 지금과 같음)
    const caughtCount = countRun && S.counter.on && !this.h.practice && r.outcome === 'caught' && liveDaily().auditOn;
    // T-278 ④리그: 기록 판 칼퇴 별을 먼저 기기에 쌓아 이번 동기화에 실음(체험·레이스 판 제외, 참가 중일 때만). 꺼짐이면 청크도 안 받음
    const league = countRun && !this.h.practice && r.stars >= 1 && liveLeague().on
      ? import('../live/leagueNet').then((m) => m.recordRun(r.stars)).catch(() => {}) : null;
    if (league) await league;
    const synced = (countRun && S.counter.on && !this.h.practice && (r.outcome === 'leave' || r.outcome === 'leave_short') ? net.countRun() : caughtCount ? net.countCaught() : net.trySync()).catch(() => {});
    if (S.counter.on && !this.h.practice && (await net.reachable())) {
      const ct = counterText(S.counter, await net.todayCount().catch(() => null));
      if (ct) { this.counterLine = getStrings().t(ct.key, { n: ct.n.toLocaleString('ko-KR') }); this.counterN = ct.n; }
    }
    await this.render();
    await synced;
    if (this.h.active()) await this.render();
  }

  private async actions(): Promise<Action[]> {
    const S = social(), h = this.h, r = h.result;
    const str = getStrings();
    const out: Action[] = [];
    // BUG-048: 삭제·쉼이 아니어도 서버에 실제로 닿지 않으면 소셜 버튼을 모두 숨김
    if (!(await net.usable()) || !(await net.reachable())) return out;
    if (h.run && S.ghost.on && !this.done.has('react') && !(await net.hasReacted(h.run.id))) out.push({ key: 'react', label: tk(str, 'ghost.react_prompt'), run: () => this.openReact() });
    const rep = await net.replies();
    if (S.ghost.on && rep.unseen > 0 && !this.done.has('inbox')) out.push({ key: 'inbox', label: tk(str, 'ghost.inbox_title'), run: () => void this.openReplies() });
    const rec = h.fx?.recorder;
    const ghostOk = S.ghost.on && !h.practice && h.day >= S.ghost.minDay && escapedOf(r) && !(S.ghost.excludeOvertime && r.outcome === 'overtime')
      && !(S.ghost.excludeContinued && r.continued) && !!rec && rec.sampleCount > 1;
    if (ghostOk && !this.done.has('create')) out.push({ key: 'create', label: tk(str, 'ghost.button'), run: () => this.askLend() });
    if (S.notes.on && !h.practice && h.day >= S.notes.minDay && rec && rec.sampleCount > 0 && !this.done.has('note')) out.push({ key: 'note', label: tk(str, 'note.button'), run: () => void this.openNoteMap() });
    if (S.notes.on && !h.practice && (h.fx?.seen.length ?? 0) > 0 && !this.done.has('seen')) out.push({ key: 'seen', label: tk(str, 'note.seen_title'), run: () => void this.openSeen() });
    return out;
  }

  private renderSeq = 0;

  private async render(): Promise<void> {
    const h = this.h;
    const seq = ++this.renderSeq;
    const acts = await this.actions();
    // BUG-052: 동기화 뒤 다시 그리기와 겹치면 마지막 호출만 반영
    if (!h.active() || seq !== this.renderSeq) return;
    for (const b of this.buttons) { b.bg.setVisible(false); b.label.setVisible(false); b.enabled = false; }
    this.buttons = [];
    this.lines?.destroy(); this.lines = null;
    // BUG-047: 패널 안에 넣고 버튼 높이를 맞춤. 화면 아래로 넘치면 카운터 줄부터 뺌(도전 비교는 결과 패널 본문에 있음)
    const shown = acts.slice(0, 2); // 한 줄에 두 개까지. 하나를 끝내면 다음 것이 올라옴
    const rowH = shown.length ? ROW_H : 0;
    const maxBottom = LOGICAL_HEIGHT - 4;
    const y0 = h.bottomY() + 4;
    let text = this.counterLine;
    if (text && y0 + 12 + rowH > maxBottom) text = '';
    const lineH = text ? 12 : 0;
    if (lineH + rowH === 0) return;
    const top = Math.min(y0, maxBottom - lineH - rowH);
    if (text) {
      const t = addPixelText(h.scene, 0, 0, text, { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(h.depth + 1);
      placeText(t, LOGICAL_WIDTH / 2, top, 0.5, 0);
      h.addObject(t);
      this.lines = t;
    }
    const w = shown.length === 1 ? LOGICAL_WIDTH - 44 : Math.floor((LOGICAL_WIDTH - 44 - 6) / 2);
    shown.forEach((a, i) => {
      const b = h.addButtonAt(22 + i * (w + 6), top + lineH, w, a.label, a.run);
      // 같은 높이(두 줄 글도 들어가는 ROW_H 고정)
      b.h = ROW_H - 2; b.bg.setSize(b.w, b.h); b.setText(a.label);
      this.buttons.push(b);
    });
    // setText가 두 줄 글이면 높이를 키우므로, 마지막에 가장 큰 높이로 모두 통일(30/28 차이 방지)
    const maxH = Math.max(...this.buttons.map((b) => b.h));
    this.buttons.forEach((b, i) => { if (b.h !== maxH) { b.h = maxH; b.bg.setSize(b.w, b.h); b.setText(shown[i]!.label); } });
    const bg = h.panel();
    const bottom = top + lineH + rowH + 2;
    if (bg && bottom > bg.y + bg.height) bg.setSize(bg.width, bottom - bg.y);
  }

  private finish(key: string): void { this.done.add(key); void this.render(); }

  // ── 한마디 회신(결과에 따라 고를 수 있는 목록만 다름, 1회) ──
  private openReact(): void {
    const S = social(), run = this.h.run, o = this.outcome;
    if (!run || !o) return;
    const ok = challengeSuccess(o);
    const str = getStrings();
    const rows = S.ghost.reactions.filter((x) => x.when === 'any' || (x.when === 'success') === ok).map((x) => ({ id: x.id, label: str.has(x.textKey) ? str.t(x.textKey) : x.id, icon: x.icon, enabled: true }));
    this.h.setModal(listModal(this.h.scene, tk(str, 'ghost.react_prompt'), rows, (id) => {
      this.h.setModal(null);
      void net.sendReact(run.id, id, ok).then((res) => {
        if (!this.h.active()) return;
        if (res === 'failed') { this.h.toast(tk(str, 'ghost.unavailable')); return; }
        this.h.toast(tk(str, res === 'sent' ? 'ghost.react_sent' : 'ghost.react_done'));
        this.finish('react');
      });
    }, tk(str, 'settings.back'), () => this.h.setModal(null), this.h.depth + 20));
  }

  // ── 받은 답장(별명·성공/실패·한마디) ──
  private async openReplies(): Promise<void> {
    const str = getStrings(), S = social(), V = v4();
    const rep = await net.replies();
    const rows = rep.list.slice(-Math.max(1, rep.unseen)).slice(-8).reverse().map((x, i) => {
      const nk = helperNickKey(V.helper, { look: x.look, nick: x.nick });
      const react = S.ghost.reactions.find((q) => q.id === x.react);
      // BUG-050: 창 제목이 이미 '답장'이라 행은 '별명 · 성공/실패'(한 줄) + 한마디로 축약
      const nick = str.has(nk) ? str.t(nk) : '';
      const head = tk(str, x.success ? 'ghost.inbox_win' : 'ghost.inbox_lose');
      const said = react && str.has(react.textKey) ? str.t(react.textKey) : '';
      const line = `${nick ? `${nick} · ${head}` : head}${said ? `\n${said}` : ''}`;
      return { id: String(i), label: line, icon: react?.icon ?? '', enabled: false };
    });
    if (rep.more > 0) rows.push({ id: 'more', label: tk(str, 'ghost.inbox_more', { n: rep.more }), icon: '', enabled: false });
    if (rep.helped > 0) rows.push({ id: 'helped', label: tk(str, 'note.helped_count', { n: rep.helped }), icon: '', enabled: false });
    await net.markRepliesSeen();
    if (!this.h.active()) return;
    this.h.setModal(listModal(this.h.scene, tk(str, 'ghost.inbox_title'), rows, () => {}, tk(str, 'settings.back'), () => { this.h.setModal(null); this.finish('inbox'); }, this.h.depth + 20));
  }

  // ── 도전장 만들기 + 일반 공유(링크에는 무작위 id만) ──
  /**
   * T-282 ③보낸 사람 동의(D-208 원칙: 명시적 버튼). 무엇이 쓰이는지·누가 보는지(lend_note)와 철회(lend_revoke)를 보여 주고
   * [빌려주고 보내기]/[빌려주지 않고 보내기] 중 고름. 돌아가기 = 보내지 않음. 꺼짐·8일 전이면 묻지 않고 빌려주지 않음
   */
  private askLend(): void {
    const L = liveSnitch(), str = getStrings();
    if (!L.on || this.h.day < L.minDay) { void this.createAndShare(false); return; }
    const rows = [
      { id: 'note', label: `${tk(str, 'live.snitch.lend_note')}\n${tk(str, 'live.snitch.lend_revoke')}`, icon: '', enabled: false },
      { id: 'yes', label: tk(str, 'live.snitch.lend_yes'), icon: '', enabled: true },
      { id: 'no', label: tk(str, 'live.snitch.lend_no'), icon: '', enabled: true },
    ];
    this.h.setModal(listModal(this.h.scene, tk(str, 'live.snitch.lend'), rows, (id) => {
      this.h.setModal(null);
      void this.createAndShare(id === 'yes');
    }, tk(str, 'settings.back'), () => this.h.setModal(null), this.h.depth + 20));
  }

  private async createAndShare(lend: boolean): Promise<void> {
    const h = this.h, S = social(), str = getStrings(), r = h.result, fx = h.fx;
    if (!fx?.recorder) return;
    const failed = () => { if (h.active()) h.toast(tk(str, 'ghost.share_failed')); };
    const share = getPlatform().share;
    if (!share.isSupported()) { failed(); return; }
    const boost = (r.itemsUsed?.length ?? 0) > 0 || r.helperUsed === true;
    const res = await net.createGhost({ floorKey: fx.floorKey, day: h.day, timeDs: Math.round(r.timeSec * 10), boost, path: toBase64(fx.recorder.encode()), ...(lend ? { lend } : {}) });
    if (typeof res !== 'object') { failed(); return; }
    const link = await share.createLink(`?${S.ghost.linkParam}=${res.id}`);
    if (!link) { failed(); return; }
    const text = tk(str, S.ghost.shareTextKey, { n: h.day, sec: r.timeSec.toFixed(1) });
    // T-260: 칼퇴 카운터 줄('오늘 전국 칼퇴 {n}번 중 하나') — 카운터 값이 있고 이번 판이 칼퇴(야근 제외)일 때만. 키 없으면 줄 생략
    const kaltoe = r.outcome === 'leave' || r.outcome === 'leave_short';
    const cline = this.counterN !== null && kaltoe && str.has('counter.share_line') ? `\n${str.t('counter.share_line', { n: this.counterN.toLocaleString('ko-KR') })}` : '';
    const ok = await share.shareText(`${text}${cline}\n${link}`);
    if (!h.active()) return;
    if (!ok) { failed(); return; }
    h.toast(tk(str, 'ghost.note', { max: S.ghost.retentionDays }));
    this.finish('create');
  }

  // ── 쪽지 붙이기: 미니맵에서 이번 판에 지나간 칸 고르기 → 그 칸 조건에 맞는 문구 ──
  private async openNoteMap(): Promise<void> {
    const h = this.h, S = social(), str = getStrings(), fx = h.fx;
    if (!fx?.recorder) return;
    if ((await net.notesLeft()) <= 0) { h.toast(tk(str, 'note.limit')); return; }
    const f = fx.floor;
    const visited = fx.recorder.visited(f.width);
    const spots = noteSpots(S.notes, f, visited);
    if (spots.allowed.length === 0) { h.toast(tk(str, 'note.no_spot')); return; }
    if (!h.active()) return;
    const left = await net.notesLeft();
    h.setModal(mapModal(h.scene, `${tk(str, 'note.pick_spot')}\n${tk(str, 'note.left_today', { left })}`, f, visited, spots, (k) => {
      const x = k % f.width, y = Math.floor(k / f.width);
      const ps = phrasesFor(S.notes, f, x, y);
      if (ps.length === 0) { h.toast(tk(str, 'note.not_here')); return false; }
      h.setModal(listModal(h.scene, tk(str, 'note.pick_title'), ps.map((p) => ({ id: p.id, label: str.has(p.textKey) ? str.t(p.textKey) : p.id, icon: '', enabled: true })), (id) => {
        h.setModal(null);
        void net.putNote(fx.floorKey, x, y, id).then((res) => {
          if (!h.active()) return;
          const key = res === 'left' ? 'note.left' : res === 'replaced' ? 'note.replaced' : res === 'limit' ? 'note.limit' : res === 'crowded' ? 'note.crowded' : 'note.failed';
          h.toast(tk(str, key));
          if (res === 'left' || res === 'replaced' || res === 'limit') this.finish('note');
        });
      }, tk(str, 'settings.back'), () => h.setModal(null), h.depth + 20));
      return true;
    }, tk(str, 'settings.back'), () => h.setModal(null), h.depth + 20));
  }

  // ── 오늘 본 쪽지 '도움됐어요'(쪽지당 1회, 내 쪽지 제외) ──
  private async openSeen(): Promise<void> {
    const h = this.h, S = social(), str = getStrings();
    const seen = h.fx?.seen ?? [];
    const mine = await net.myNoteIds(), voted = await net.votedIds();
    const rows = seen.map((n) => {
      const p = S.notes.phrases.find((q) => q.id === n.phrase);
      const can = !mine.includes(n.id) && !voted.includes(n.id);
      return { id: String(n.id), label: `${p && str.has(p.textKey) ? str.t(p.textKey) : ''}\n${tk(str, can ? 'note.helpful' : 'note.helpful_done')}`, icon: S.notes.icon, enabled: can };
    });
    if (!h.active()) return;
    h.setModal(listModal(h.scene, tk(str, 'note.seen_title'), rows, (id) => {
      h.setModal(null);
      void net.voteHelpful(Number(id)).then((ok) => { if (ok && h.active()) h.toast(tk(str, 'note.helpful_done')); });
    }, tk(str, 'settings.back'), () => { h.setModal(null); this.finish('seen'); }, h.depth + 20));
  }
}

// ── 작은 모달(정해진 선택지만, 자유 입력 없음) ──────────────────

interface Row { readonly id: string; readonly label: string; readonly icon: string; readonly enabled: boolean }

/**
 * 글줄 목록 창. 아이콘 스프라이트가 아직 없으면 글만 보임(대체 표시).
 * BUG-050: 행 높이는 줄바꿈된 글 높이로 잼(겹침 방지). 180×320에 다 안 들어가면 쪽 넘김 줄(< 1/2 >)로 나눠 보여 줌.
 */
function listModal(scene: Phaser.Scene, title: string, rows: readonly Row[], onPick: (id: string) => void, closeLabel: string, onClose: () => void, depth: number): Modal {
  const W = LOGICAL_WIDTH - 32, GAP = 3, BTN = 16, HEAD = 28, FOOT = BTN + 6;
  const mkText = (r: Row): UIText => {
    const t = addPixelText(scene, 0, 0, r.label, { role: 'label', color: color(r.enabled ? 'outline' : 'dark'), lineSpacing: 2 }).setScrollFactor(0).setDepth(depth + 3);
    setWrap(t, LOGICAL_WIDTH - (r.icon ? 56 : 44));
    return t;
  };
  // 행 높이 미리 재기(글 높이 + 위아래 여백 4)
  const heights = rows.map((r) => { const t = mkText(r); const h = Math.max(BTN, Math.ceil(textBox(t).h) + 8); t.destroy(); return h; });
  const maxBody = LOGICAL_HEIGHT - 8 - HEAD - FOOT - 4;
  const fitsAll = heights.reduce((a, h) => a + h + GAP, 0) <= maxBody;
  // 쪽 나누기(쪽 넘김 줄 BTN+GAP 자리를 뺀 높이로 욕심껏 채움)
  const pages: number[][] = [];
  const room = fitsAll ? maxBody : maxBody - BTN - GAP;
  let cur: number[] = [], used = 0;
  heights.forEach((h, i) => {
    if (cur.length > 0 && used + h + GAP > room) { pages.push(cur); cur = []; used = 0; }
    cur.push(i); used += h + GAP;
  });
  if (cur.length > 0 || pages.length === 0) pages.push(cur);
  let page = 0;
  let objs: Phaser.GameObjects.GameObject[] = [];
  let hits: { x: number; y: number; w: number; h: number; id: string | null | number }[] = [];
  const destroy = () => { for (const o of objs) o.destroy(); objs = []; hits = []; };
  const draw = () => {
    destroy();
    const idx = pages[page] ?? [];
    const multi = pages.length > 1;
    const body = idx.reduce((a, i) => a + heights[i]! + GAP, 0) + (multi ? BTN + GAP : 0);
    const height = Math.min(HEAD + body + FOOT, LOGICAL_HEIGHT - 8);
    const top = Math.max(4, Math.round((LOGICAL_HEIGHT - height) / 2));
    objs.push(...modalPanel(scene, top, height, depth));
    const tt = addPixelText(scene, 0, 0, title, { role: 'label', color: color('outline'), align: 'center' }).setDepth(depth + 2).setScrollFactor(0);
    setWrap(tt, LOGICAL_WIDTH - 32); placeText(tt, LOGICAL_WIDTH / 2, top + 6, 0.5, 0); objs.push(tt);
    let y = top + HEAD;
    for (const i of idx) {
      const r = rows[i]!, hh = heights[i]!;
      const bg = scene.add.rectangle(16, y, W, hh, 0xffffff, 1).setOrigin(0, 0).setScrollFactor(0).setDepth(depth + 2).setStrokeStyle(1, color(r.enabled ? 'outline' : 'mid'));
      objs.push(bg);
      const ic = r.icon ? addArt(scene, 24, y + hh / 2, [r.icon, `ui/${r.icon}`], depth + 3) : null;
      if (ic) objs.push(ic);
      const t = mkText(r);
      placeText(t, r.icon ? 34 : 22, y + hh / 2, 0, 0.5);
      objs.push(t);
      if (r.enabled) hits.push({ x: 16, y, w: W, h: hh, id: r.id });
      y += hh + GAP;
    }
    if (multi) {
      const half = Math.floor(W / 3);
      const mk = (x: number, w: number, label: string, on: boolean) => {
        const bg = scene.add.rectangle(x, y, w, BTN, 0xffffff, 1).setOrigin(0, 0).setScrollFactor(0).setDepth(depth + 2).setStrokeStyle(1, color(on ? 'outline' : 'mid'));
        const t = addPixelText(scene, 0, 0, label, { role: 'label', color: color(on ? 'outline' : 'mid') }).setScrollFactor(0).setDepth(depth + 3);
        placeText(t, x + w / 2, y + BTN / 2, 0.5, 0.5);
        objs.push(bg, t);
      };
      mk(16, half, '<', page > 0);
      const pt = addPixelText(scene, 0, 0, `${page + 1}/${pages.length}`, { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(depth + 3);
      placeText(pt, LOGICAL_WIDTH / 2, y + BTN / 2, 0.5, 0.5); objs.push(pt);
      mk(16 + W - half, half, '>', page < pages.length - 1);
      if (page > 0) hits.push({ x: 16, y, w: half, h: BTN, id: -1 });
      if (page < pages.length - 1) hits.push({ x: 16 + W - half, y, w: half, h: BTN, id: 1 });
      y += BTN + GAP;
    }
    const cb = scene.add.rectangle(16, y + 2, W, BTN, 0xffffff, 1).setOrigin(0, 0).setScrollFactor(0).setDepth(depth + 2).setStrokeStyle(1, color('outline'));
    const ct = addPixelText(scene, 0, 0, closeLabel, { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(depth + 3);
    placeText(ct, LOGICAL_WIDTH / 2, y + 2 + BTN / 2, 0.5, 0.5);
    objs.push(cb, ct);
    hits.push({ x: 16, y: y + 2, w: W, h: BTN, id: null });
  };
  draw();
  return {
    hit: (px, py) => {
      const hh = hits.find((b) => px >= b.x && px < b.x + b.w && py >= b.y && py < b.y + b.h);
      if (!hh) return true;
      if (typeof hh.id === 'number') { page = Math.max(0, Math.min(pages.length - 1, page + hh.id)); draw(); return true; }
      destroy();
      if (hh.id === null) onClose(); else onPick(hh.id);
      return true;
    },
    destroy,
  };
}

/** 층 미니맵: 이번 판에 지나간 칸만 밝게, 후보(머문 시간 긴 곳)는 테두리. 칸 톡 → onTile(false면 창 유지) */
function mapModal(scene: Phaser.Scene, title: string, f: { width: number; height: number; walkable: Uint8Array }, visited: ReadonlyMap<number, number>,
  spots: { allowed: readonly number[]; candidates: readonly number[] }, onTile: (k: number) => boolean, closeLabel: string, onClose: () => void, depth: number): Modal {
  const objs: Phaser.GameObjects.GameObject[] = [];
  // T-469: 제목이 두세 줄이 돼도 지도와 겹치지 않게 제목 높이를 먼저 잼
  const tt = addPixelText(scene, 0, 0, title, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 2 }).setDepth(depth + 2).setScrollFactor(0);
  setWrap(tt, LOGICAL_WIDTH - 32);
  const head = Math.max(28, Math.ceil(textBox(tt).h) + 10);
  const s = Math.max(2, Math.min(6, Math.floor((LOGICAL_WIDTH - 24) / f.width), Math.floor((LOGICAL_HEIGHT - 52 - head) / f.height)));
  const mw = f.width * s, mh = f.height * s;
  const height = mh + head + 36;
  const top = Math.max(4, Math.round((LOGICAL_HEIGHT - height) / 2));
  objs.push(...modalPanel(scene, top, height, depth));
  placeText(tt, LOGICAL_WIDTH / 2, top + 4, 0.5, 0); objs.push(tt);
  const ox = Math.round((LOGICAL_WIDTH - mw) / 2), oy = top + head;
  const g = scene.add.graphics().setScrollFactor(0).setDepth(depth + 2);
  objs.push(g);
  const allowed = new Set(spots.allowed), cands = new Set(spots.candidates);
  for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) {
    const k = y * f.width + x;
    const c = allowed.has(k) ? color('green') : visited.has(k) ? color('mid') : f.walkable[k] ? 0xe4e4e4 : 0x9a9aa4;
    g.fillStyle(c, 1).fillRect(ox + x * s, oy + y * s, s, s);
    if (cands.has(k)) g.lineStyle(1, color('outline'), 1).strokeRect(ox + x * s + 0.5, oy + y * s + 0.5, s - 1, s - 1);
  }
  const by = oy + mh + 6;
  const cb = scene.add.rectangle(16, by, LOGICAL_WIDTH - 32, 16, 0xffffff, 1).setOrigin(0, 0).setScrollFactor(0).setDepth(depth + 2).setStrokeStyle(1, color('outline'));
  const ct = addPixelText(scene, 0, 0, closeLabel, { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(depth + 3);
  placeText(ct, LOGICAL_WIDTH / 2, by + 8, 0.5, 0.5);
  objs.push(cb, ct);
  const destroy = () => { for (const o of objs) o.destroy(); };
  return {
    hit: (px, py) => {
      if (px >= 16 && px < LOGICAL_WIDTH - 16 && py >= by && py < by + 16) { destroy(); onClose(); return true; }
      const tx = Math.floor((px - ox) / s), ty = Math.floor((py - oy) / s);
      if (tx < 0 || ty < 0 || tx >= f.width || ty >= f.height) return true;
      // 손가락 오차: 누른 칸이 안 되면 주변 1칸 안 가장 가까운 '붙일 수 있는 칸'
      let k = ty * f.width + tx;
      if (!allowed.has(k)) {
        const near = [...allowed].filter((a) => Math.abs((a % f.width) - tx) <= 1 && Math.abs(Math.floor(a / f.width) - ty) <= 1);
        if (near.length === 0) return true;
        k = near[0]!;
      }
      destroy();
      if (!onTile(k)) onClose();
      return true;
    },
    destroy,
  };
}
