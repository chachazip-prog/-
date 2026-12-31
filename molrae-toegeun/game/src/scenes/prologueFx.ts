/**
 * T-438(REQ-055) 지도 프롤로그 재생기·판 중 다시 보기. CinePlayer와 같은 자리(씬의 cine)에 끼워 판 진행을 멈춘 채 재생한다.
 * - T-444: 저절로 넘어가지 않음. 쪽마다 톡을 기다리고 마지막 쪽에서 톡 하면 오므라듦(쪽이 바뀐 직후 PAGE_GUARD초 톡은 무시)
 * - 커스텀 Phaser 빌드(컨테이너·트윈 없음) → 매 프레임 직접 계산. 흔들림·확대 없음(오므라듦 = 흰 판 네모 줄이기)
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { deckLiftPx, LOGICAL_HEIGHT, LOGICAL_WIDTH, topLiftPx } from '../config/display';
import { getStrings } from '../content';
import type { DayGoals } from '../content/goals';
import { prologueBeats, prologueLayout, prologuePages, type ProBeat, type ProKind, type ProLayout, type ProMark, type ProPlay, type ProSpot, type ProStep, type PrologueDef } from '../content/prologue';
import type { GridMap, Tile } from '../core/grid';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { addPixelText, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';
import { drawGoalRow, goalIcon } from './goalRow';

const DEPTH = 12500;
const PAGE_GUARD = 0.35;
type Obj = Phaser.GameObjects.GameObject & { setVisible(v: boolean): unknown };
type Img = Phaser.GameObjects.Image;
interface MarkView { readonly spot: ProSpot; readonly objs: Obj[]; readonly icon: Img | null }

const RANK: Readonly<Record<ProStep, number>> = { open: 0, seat: 1, team: 2, exit: 3, habit: 4, need: 5, extra: 6, mats: 7, all: 9, close: 9 };

/** 지도 한 장(벽·길·점·선·기둥 아이콘). 프롤로그와 다시 보기가 같이 씀 */
class MapView {
  readonly lay: ProLayout;
  readonly views: MarkView[] = [];
  private readonly base: Phaser.GameObjects.Graphics;
  private readonly g: Phaser.GameObjects.Graphics;
  private path: readonly Tile[] = [];

  constructor(private readonly s: Phaser.Scene, def: PrologueDef, map: GridMap, marks: readonly ProMark[], box: readonly [number, number, number, number]) {
    this.lay = prologueLayout(def, map, marks, box);
    const { k, x0, y0 } = this.lay;
    this.base = s.add.graphics().setScrollFactor(0).setDepth(DEPTH + 1).setVisible(false);
    this.base.fillStyle(color('mid'), 1).fillRect(x0 - 1, y0 - 1, map.width * k + 2, map.height * k + 2);
    this.base.fillStyle(color('light'), 1);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (map.walkable[y * map.width + x]) this.base.fillRect(x0 + x * k, y0 + y * k, k, k);
    this.g = s.add.graphics().setScrollFactor(0).setDepth(DEPTH + 2).setVisible(false);
    for (const spot of this.lay.spots) this.views.push(this.view(spot));
  }

  setPath(p: readonly Tile[]): void { this.path = p; }
  private has(f: string): boolean { return this.s.textures.exists(ATLAS_KEY) && this.s.textures.get(ATLAS_KEY).has(f); }
  px(t: Tile): { x: number; y: number } { const { k, x0, y0 } = this.lay; return { x: Math.round(x0 + (t.x + 0.5) * k), y: Math.round(y0 + (t.y + 0.5) * k) }; }

  /** 12×12 아이콘(인물 그림이면 머리만), 없으면 null */
  icon(m: ProMark, x: number, y: number, scale: number): Img | null {
    const f = m.icon.find((i) => this.has(i));
    if (!f) return null;
    const im = goalIcon(this.s, x, y, f, DEPTH + 5);
    if (scale !== 1) im.setScale(scale);
    return im;
  }

  private view(spot: ProSpot): MarkView {
    const m = spot.mark, objs: Obj[] = [];
    const icon = this.icon(m, spot.x, spot.y, 1);
    if (icon) objs.push(icon);
    else objs.push(addPixelText(this.s, 0, 0, m.id, { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(DEPTH + 5)), placeText(objs[0] as UIText, spot.x, spot.y, 0.5, 0.5);
    if (m.lock && this.has('ui/lock')) objs.push(this.s.add.image(spot.x + (spot.side === 0 ? -4 : 4), spot.y + 4, ATLAS_KEY, 'ui/lock').setScrollFactor(0).setDepth(DEPTH + 6));
    for (const o of objs) o.setVisible(false);
    return { spot, objs, icon };
  }

  private dot(kind: ProKind, p: { x: number; y: number }, big: boolean): void {
    const g = this.g, r = kind === 'team' ? 1 : big ? 3 : 2, ol = color('outline');
    if (kind === 'me' || kind === 'lead' || kind === 'team') {
      g.fillStyle(ol, 1).fillCircle(p.x, p.y, r + 1);
      g.fillStyle(color(kind === 'me' ? 'cool' : kind === 'lead' ? 'point' : 'wood'), 1).fillCircle(p.x, p.y, r);
    } else if (kind === 'exit') {
      g.fillStyle(ol, 1).fillRect(p.x - r - 1, p.y - r - 1, 2 * r + 3, 2 * r + 3).fillStyle(color('green'), 1).fillRect(p.x - r, p.y - r, 2 * r + 1, 2 * r + 1);
    } else if (kind === 'mat') {
      g.fillStyle(ol, 1).fillRect(p.x - r - 1, p.y - 1, 2 * r + 3, 3).fillRect(p.x - 1, p.y - r - 1, 3, 2 * r + 3);
      g.fillStyle(color('white'), 1).fillRect(p.x - r, p.y, 2 * r + 1, 1).fillRect(p.x, p.y - r, 1, 2 * r + 1);
    } else {
      const dia = (n: number, c: number) => { g.fillStyle(c, 1); for (let i = -n; i <= n; i++) g.fillRect(p.x - (n - Math.abs(i)), p.y + i, 2 * (n - Math.abs(i)) + 1, 1); };
      dia(r + 1, ol); dia(r, color(kind === 'unknown' ? 'light' : 'point2'));
    }
  }

  /** shown = 이 표시가 보이는가, now = 지금 짚는 중(0~1 = 커지는 정도), blink = 재료 깜빡임(잠깐 숨김) */
  draw(shown: (m: ProMark) => boolean, now: (m: ProMark) => number, pathOn: boolean): void {
    const g = this.g.clear();
    this.base.setVisible(true); g.setVisible(true);
    if (pathOn) {
      g.fillStyle(color('green_sh'), 1);
      this.path.forEach((t, i) => { if (i % 2 === 0) { const p = this.px(t); g.fillRect(p.x - 1, p.y, 2, 2); } });
    }
    const vis = this.views.filter((v) => shown(v.spot.mark));
    for (const { spot } of vis) if (!spot.mark.atSeat) {
      const p = this.px(spot.mark.tile);
      g.lineStyle(1, color('outline'), now(spot.mark) > 0 ? 1 : 0.45).lineBetween(spot.x + (spot.side === 0 ? 8 : -8), spot.y, p.x, p.y);
    }
    // 점: 재료·덤 먼저, 나·출구가 맨 위
    const z = (m: ProMark) => (m.kind === 'team' ? 6 : m.kind === 'me' ? 5 : m.kind === 'exit' ? 4 : m.kind === 'need' ? 3 : m.kind === 'mat' ? 1 : 2);
    for (const { spot } of vis.slice().sort((a, b) => z(a.spot.mark) - z(b.spot.mark))) {
      const m = spot.mark;
      if (!m.atSeat) this.dot(m.kind, this.px(m.tile), now(m) > 0 || m.kind === 'me' || m.kind === 'exit');
      if (m.tile2) this.dot(m.kind, this.px(m.tile2), now(m) > 0);
    }
    for (const v of this.views) {
      const on = shown(v.spot.mark), pop = now(v.spot.mark);
      for (const o of v.objs) o.setVisible(on);
      v.icon?.setScale(1 + 0.35 * pop);
    }
  }
  hide(): void { this.base.setVisible(false); this.g.setVisible(false); for (const v of this.views) for (const o of v.objs) o.setVisible(false); }
  destroy(): void { this.base.destroy(); this.g.destroy(); for (const v of this.views) for (const o of v.objs) o.destroy(); this.views.length = 0; }
}

export interface ProHost {
  readonly scene: Phaser.Scene;
  readonly map: GridMap;
  readonly marks: readonly ProMark[];
  readonly play: ProPlay;
  readonly path: readonly Tile[];
  readonly title: string;
  readonly goals: DayGoals | null;
  /** 장면 설명 줄(없으면 문구 키 기본) */
  readonly need: number;
  readonly jacketSec: number | null;
  /** 연습·체험 안내(설명 줄에 대신 띄움) */
  readonly note: string;
  /** 목표 줄 아래 작은 글자(마감 날 팀 분위기) */
  readonly sub?: string;
  /** T-453 오늘의 팀장 버릇 이름(hide.json habits) */
  readonly habit?: string;
  readonly habitWho?: string;
  /** 꼭 할 일 이름(없으면 개수 문구) */
  readonly needNames?: readonly string[];
  /** 할 일이 하나씩 차례로 열리는 판 */
  readonly chain?: boolean;
  /** QA 자동 플레이: 톡 없이 넘김 */
  readonly auto?: boolean;
  /** T-459 3일차부터: 짧은 안내(1~2쪽, 짚는 동안 설명 줄 없음) */
  readonly merge?: boolean;
  readonly reduceFx: boolean;
  /** 오므라드는 곳(화면 px) */
  readonly target: () => { x: number; y: number };
}

export class ProloguePlayer {
  private t = 0;
  private done = false;
  private readonly beats: readonly ProBeat[];
  private closing = -1;
  private pressed = false;
  private readonly pages: readonly number[];
  private page = 0;
  private pageAge = 0;
  private readonly hint: UIText;
  private beat = -1;
  private readonly sheet: Phaser.GameObjects.Graphics;
  private readonly view: MapView;
  private readonly fixed: Obj[] = [];
  private readonly line: UIText;
  private zoom: Obj[] = [];
  private readonly closeSec: number;
  private readonly h: ProHost;
  readonly floorScene = false;

  constructor(private readonly def: PrologueDef, h: ProHost, private readonly onDone: () => void) {
    this.h = h;
    const s = h.scene, top = topLiftPx(), low = deckLiftPx();
    const { beats } = prologueBeats(def, h.play, h.marks);
    this.beats = beats; this.pages = prologuePages(beats, h.merge);
    const cl = beats[beats.length - 1];
    this.closeSec = h.reduceFx ? def.reduceCloseSec : cl?.step === 'close' ? cl.sec : def.skipCloseSec;
    this.sheet = s.add.graphics().setScrollFactor(0).setDepth(DEPTH);
    const b = def.map.box;
    this.view = new MapView(s, def, h.map, h.marks, [b[0], b[1] + top + (h.sub ? 10 : 0), b[2], b[3] - low]);
    this.view.setPath(h.path);
    const text = (t: string, y: number, role: 'label' | 'body', col: string): UIText => {
      const o = addPixelText(s, 0, 0, t, { role, color: color(col), align: 'center' }).setScrollFactor(0).setDepth(DEPTH + 5);
      setWrap(o, LOGICAL_WIDTH - 12);
      placeText(o, LOGICAL_WIDTH / 2, y, 0.5, 0.5);
      this.fixed.push(o as Obj);
      return o;
    };
    text(h.title, 14 + top, 'body', 'outline');
    if (h.goals?.lines.length) this.fixed.push(...(drawGoalRow(s, LOGICAL_WIDTH / 2, 31 + top, h.goals, DEPTH + 4, null) as Obj[]));
    if (h.sub) text(h.sub, 46 + top, 'label', 'dark');
    this.line = text('', 261 - low, 'body', 'outline');
    const H = LOGICAL_HEIGHT - low;
    this.hint = text('', H - 13, 'body', 'outline');
    this.setHint();
    for (const o of this.fixed) o.setVisible(false);
    this.draw();
  }

  get active(): boolean { return !this.done; }

  private setHint(): void {
    const n = this.pages.length, last = this.page >= n - 1;
    setPixelText(this.hint, getStrings().t(last ? 'prol.start' : 'prol.next', { n: this.page + 1, total: n }));
    placeText(this.hint, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT - deckLiftPx() - 13, 0.5, 0.5);
  }
  tap(): boolean { if (this.done) return false; this.pressed = true; return true; }
  /** 뗄 때 다음 쪽(마지막 쪽이면 시작) */
  release(): void {
    if (this.done || !this.pressed) return;
    this.pressed = false;
    if (this.closing < 0 && this.pageAge >= PAGE_GUARD) this.nextPage();
  }
  private nextPage(): void {
    if (this.page >= this.pages.length - 1) { this.startClose(Math.min(this.closeSec, this.def.skipCloseSec)); return; }
    this.t = this.beats[this.pages[this.page]! + 1]!.at;
    this.page++; this.pageAge = 0;
    this.setHint();
  }

  private closeLen = 0;
  private startClose(sec: number): void { this.closing = 0; this.closeLen = Math.max(0.05, sec); this.hideAll(); }

  update(dt: number): void {
    if (this.done) return;
    this.pageAge += dt;
    if (this.closing < 0) {
      // 이 쪽의 마지막 장면 끝에서 톡을 기다림
      const hold = this.beats[this.pages[this.page]!]!, end = hold.at + hold.sec;
      this.t = Math.min(this.t + dt, end - 1e-3);
      if (this.h.auto && this.t >= end - 1e-2) this.nextPage();
    }
    if (this.closing >= 0) { this.closing += dt; if (this.closing >= this.closeLen) { this.finish(); return; } }
    this.draw();
    if (this.closing < 0) this.hint.setAlpha(this.h.reduceFx || Math.floor(this.pageAge / 0.5) % 2 === 0 ? 1 : 0.6);
  }

  private hideAll(): void {
    this.view.hide();
    for (const o of this.fixed) o.setVisible(false);
    for (const o of this.zoom) o.destroy();
    this.zoom = [];
  }

  private draw(): void {
    const W = LOGICAL_WIDTH, H = LOGICAL_HEIGHT, g = this.sheet.clear();
    if (this.closing >= 0) {
      const k = Math.min(1, this.closing / this.closeLen);
      if (this.h.reduceFx) { g.fillStyle(0xffffff, 1 - k).fillRect(0, 0, W, H); return; }
      // 흰 판 네모가 내 캐릭터 쪽으로 줄어듦(테두리 1px)
      const p = this.h.target(), e = k * k * (3 - 2 * k), l = Math.round(p.x * e), t = Math.round(p.y * e), r = Math.round(W + (p.x - W) * e), b = Math.round(H + (p.y - H) * e);
      g.fillStyle(0xffffff, 1).fillRect(l, t, Math.max(1, r - l), Math.max(1, b - t));
      if (e > 0.02) g.lineStyle(1, color('dark'), 1).strokeRect(l + 0.5, t + 0.5, Math.max(1, r - l) - 1, Math.max(1, b - t) - 1);
      return;
    }
    let i = 0;
    this.beats.forEach((b, k) => { if (b.at <= this.t + 1e-9) i = k; });
    const cur = this.beats[i]!, age = this.t - cur.at;
    if (cur.step === 'open' && !this.h.reduceFx) {
      const k = Math.min(1, age / Math.max(0.01, cur.sec)), hh = Math.round(H * (0.1 + 0.9 * k) / 2) * 2;
      g.fillStyle(0xffffff, 1).fillRect(0, (H - hh) / 2, W, hh).lineStyle(1, color('dark'), 1).strokeRect(0.5, (H - hh) / 2 + 0.5, W - 1, hh - 1);
    } else g.fillStyle(0xffffff, 1).fillRect(0, 0, W, H);
    if (i !== this.beat) { this.beat = i; this.enter(cur); }
    const rank = RANK[cur.step], all = cur.step === 'all', open = cur.step === 'open';
    const matN = this.h.marks.filter((m) => m.step === 'mats').length;
    let mi = 0;
    const idx = new Map<ProMark, number>();
    for (const m of this.h.marks) if (m.step === 'mats') idx.set(m, mi++);
    if (open && age < cur.sec * 0.6 && !this.h.reduceFx) { this.view.hide(); return; }
    this.view.draw(
      (m) => {
        if (all) return m.step !== 'mats' || age > 0.45 || Math.floor(age / 0.11) % 2 === 0; // 다시 하기: 재료만 두 번 반짝
        if (RANK[m.step] < rank) return true;
        if (m.step !== cur.step) return false;
        return m.step !== 'mats' || this.h.reduceFx || age >= (idx.get(m)! / Math.max(1, matN)) * cur.sec * 0.6;
      },
      (m) => (m.step === cur.step && m.kind !== 'lead' && !this.h.reduceFx ? 1 - Math.min(1, Math.max(0, age - (m.step === 'mats' ? (idx.get(m)! / Math.max(1, matN)) * cur.sec * 0.6 : 0)) / 0.2) || 0.001 : m.step === cur.step ? 0.001 : 0),
      all || rank >= RANK.exit,
    );
  }

  private lineFor(step: ProStep): string {
    const s = getStrings(), crack = this.h.play === 'crackdown';
    if (this.h.merge && step !== 'habit' && step !== 'need' && step !== 'all') return ['extra', 'mats'].includes(step) ? this.lineFor('need') : '';
    if (this.h.note && (step === 'all' || step === 'seat')) return this.h.note;
    switch (step) {
      case 'seat': return this.h.jacketSec !== null ? s.t('prol.jacket', { n: this.h.jacketSec }) : s.t('prol.seat');
      case 'exit': return s.t(crack ? 'prol.crack_exit' : 'prol.exit');
      case 'habit': return s.t(`habit.${this.h.habit}`, { who: s.t(`habit.who.${this.h.habitWho ?? 'team_lead'}`) });
      case 'team': return s.t('prol.crack_team');
      case 'all': case 'need': if (this.h.chain) return s.t('prol.need_chain', { n: this.h.need }); if (this.h.needNames?.length) return s.t('prol.need_names', { names: this.h.needNames.join(' + ') }); return step === 'all' ? '' : s.t('prol.need', { n: this.h.need });
      case 'extra': return s.t('prol.extra');
      case 'mats': return s.t('prol.mats');
      default: return '';
    }
  }

  private enter(b: ProBeat): void {
    for (const o of this.fixed) o.setVisible(true);
    setPixelText(this.line, this.lineFor(b.step));
    placeText(this.line, LOGICAL_WIDTH / 2, 261 - deckLiftPx(), 0.5, 0.5);
    // 소리: 새 그림 대신 기존 효과음(펴기 = 종이 소리 작게, 짚기 = 톡, 재료 = 뿅)
    if (b.step === 'open' || b.step === 'all') audio.sfx('sfx_papers_drop', 0.35);
    else audio.sfx(b.step === 'mats' ? 'sfx_pop' : 'sfx_tap', b.step === 'need' ? 0.7 : 0.5);
    for (const o of this.zoom) o.destroy();
    this.zoom = [];
    if (b.step === 'habit') { // 버릇 설명 한 줄(확대 아이콘 자리)
      const o = addPixelText(this.h.scene, 0, 0, getStrings().t(`habit.${this.h.habit}.tip`), { role: 'label', color: color('dark'), align: 'center' }).setScrollFactor(0).setDepth(DEPTH + 5);
      setWrap(o, LOGICAL_WIDTH - 12);
      placeText(o, LOGICAL_WIDTH / 2, 281 - deckLiftPx(), 0.5, 0.5);
      this.zoom.push(o as Obj);
      return;
    }
    // 짚은 아이콘 확대 줄(같은 재료는 한 번만)
    const list: ProMark[] = [];
    for (const m of this.h.marks) if (m.step === b.step && m.kind !== 'lead' && m.icon.length && !list.some((x) => x.icon[0] === m.icon[0])) list.push(m);
    if (!list.length) return;
    const sc = list.length <= 6 ? 2 : 1, step = sc === 2 ? 27 : 15, x0 = LOGICAL_WIDTH / 2 - ((list.length - 1) * step) / 2, y = 281 - deckLiftPx();
    list.forEach((m, i) => {
      const x = Math.round(x0 + i * step), im = this.view.icon(m, x, y, sc);
      if (im) this.zoom.push(im);
      if (m.lock && this.h.scene.textures.get(ATLAS_KEY).has('ui/lock')) this.zoom.push(this.h.scene.add.image(x + 6 * sc, y + 4 * sc, ATLAS_KEY, 'ui/lock').setScrollFactor(0).setDepth(DEPTH + 6).setScale(1));
    });
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.hideAll();
    this.view.destroy();
    this.sheet.destroy();
    for (const o of this.fixed) o.destroy();
    this.onDone();
  }
}

/** 판 중 다시 보기(시계는 계속 감). 설명 줄 없음 */
export class MapRecall {
  private left: number;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly view: MapView;
  constructor(s: Phaser.Scene, def: PrologueDef, map: GridMap, marks: readonly ProMark[]) {
    this.left = def.recall?.maxSec ?? 3;
    const b = def.map.box, top = topLiftPx(), low = deckLiftPx();
    this.view = new MapView(s, def, map, marks, [b[0], b[1] + top, b[2], b[3] - low]);
    const y0 = this.view.lay.y0 - 8, y1 = Math.max(this.view.lay.y0 + map.height * this.view.lay.k + 8, ...this.view.lay.spots.map((p) => p.y + 9));
    const yt = Math.min(y0, ...this.view.lay.spots.map((p) => p.y - 9));
    this.bg = s.add.rectangle(2, yt, LOGICAL_WIDTH - 4, y1 - yt, 0xffffff, 0.96).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH).setStrokeStyle(1, color('dark'));
    this.view.draw(() => true, () => 0, false);
    audio.sfx('sfx_papers_drop', 0.35);
  }
  /** false = 시간 끝 */
  update(dt: number): boolean { this.left -= dt; return this.left > 0; }
  destroy(): void { this.view.destroy(); this.bg.destroy(); }
}
