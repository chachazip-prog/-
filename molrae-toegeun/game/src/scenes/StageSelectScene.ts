/**
 * T-175 출근부(스테이지 선택, features-v4 §2). 64일(승진 구간) + 65일부터 임원 엔드리스(15칸 페이지).
 * 칸 상태: 잠김·NEW·도전 중(★0)·통과(★1)·성공(★2 이상, successMinStars)·완벽(★3). 칸을 누르면 상세, [n일차 출근]으로 출근 준비(두 단계).
 * 재플레이: 별은 최고 기록만, 결과 직후 승진 재심사(meta/career.applyDayResultV2).
 */
import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../config/display';
import { getStrings, loadDayContent } from '../content';
import type { PlayerVariant } from '../content/gender';
import { cellState, rankPromoView, stageTabs, tabIndexOfDay, totalStars, type CellState, type ProgressV2, type StageTab } from '../meta/career';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { loadIds, loadProgress, loadTitles } from '../state/progress';
import { buildFun } from '../content/funRules';
import { getDataTables } from '../data/loader';
import { openTitleCodex } from '../ui/titleCodex';
import { chalFor, fx, jrCodex } from '../content/funX';
import { stampImg } from './funXFx';
import { scenarioDisplay } from './scenarioUi';
import { openPicker } from '../ui/v4ui';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';
import { ART, Toast, addArt, drawStars, frameOf, tk } from '../ui/v4ui';
import { SceneKey } from './keys';
import { liveLeague, liveRace } from '../live';
import { raceUnlocked } from '../live/raceConfig';
import type { PrepSceneData } from './PrepScene';

export interface StageSelectData { playerVariant?: PlayerVariant | null; day?: number }

const CELL_W = 28, CELL_H = 36, GAP = 6, LEFT = 8, TOP = 60;

export class StageSelectScene extends Phaser.Scene {
  private p!: ProgressV2;
  private tabs: StageTab[] = [];
  private tab = 0;
  private selected = 1;
  private variant: PlayerVariant | null = null;
  private pageObjs: Phaser.GameObjects.GameObject[] = [];
  private cellHits: { day: number; x: number; y: number }[] = [];
  private g!: Phaser.GameObjects.Graphics;
  private tabLabel!: UIText;
  private promo!: UIText;
  private detail!: UIText;
  private goBtn!: UiButton;
  private back!: UiButton;
  private prev!: UiButton;
  private next!: UiButton;
  private toast!: Toast;
  private ready = false;
  private downX: number | null = null;
  private shake: { day: number; left: number } | null = null;
  private wantDay = 0;
  /** T-204 도감 칭호 칸(데이터 fun.titles가 있을 때만 버튼) */
  private codexBtn: UiButton | null = null;
  private modal: { hit: (x: number, y: number) => boolean; destroy: () => void } | null = null;
  /** T-274 [오늘의 사무실] 버튼(레이스 켜짐 + 16일차 연 사람만) */
  private raceBtn: UiButton | null = null;
  private leagueBtn: UiButton | null = null;
  private raceBusy = false;
  private stamps: (string | number)[] | null = null;

  constructor() { super(SceneKey.StageSelect); }

  init(data: StageSelectData): void {
    this.variant = data?.playerVariant ?? null;
    this.wantDay = data?.day ?? 0;
    this.ready = false;
    this.pageObjs = [];
  }

  create(): void {
    const str = getStrings();
    const ink = color('outline');
    const cx = LOGICAL_WIDTH / 2;
    this.cameras.main.setBackgroundColor(color('wall'));
    this.add.rectangle(0, 0, LOGICAL_WIDTH, 24, 0xffffff, 1).setOrigin(0, 0);
    placeText(addPixelText(this, 0, 0, str.t('stage.select_title'), { role: 'body', color: ink }), cx, 12, 0.5, 0.5);
    this.back = new UiButton(this, 3, 3, 24, 18, tk(str, 'stage.back'), { depth: 10, style: 'normal', role: 'label' });
    this.g = this.add.graphics().setDepth(1);
    this.prev = new UiButton(this, 6, 27, 22, 18, '◀', { depth: 10, style: 'normal', role: 'label' });
    this.next = new UiButton(this, LOGICAL_WIDTH - 28, 27, 22, 18, '▶', { depth: 10, style: 'normal', role: 'label' });
    this.tabLabel = addPixelText(this, 0, 0, '', { role: 'label', color: ink });
    this.promo = addPixelText(this, 0, 0, '', { role: 'label', color: color('dark') });
    this.add.rectangle(8, 186, LOGICAL_WIDTH - 16, 48, 0xffffff, 0.96).setOrigin(0, 0).setStrokeStyle(1, color('mid'));
    this.detail = addPixelText(this, 0, 0, '', { role: 'label', color: ink, lineSpacing: 3 });
    setWrap(this.detail, LOGICAL_WIDTH - 28);
    this.goBtn = new UiButton(this, 10, 240, LOGICAL_WIDTH - 20, 34, '', { depth: 10, style: 'primary' });
    this.toast = new Toast(this, LOGICAL_HEIGHT - 50);
    const CB = fx(getDataTables(), 'challenge');
    void Promise.all([loadProgress(getPlatform().storage), CB ? loadIds(getPlatform().storage, CB['storageKey'], 'days') : null]).then(([p, sd]) => {
      if (!this.scene.isActive()) return;
      this.p = p;
      // T-418 P4 도장: 머리·칸·상세. 꺼지면 null
      // T-420(BUG-099): 머리 도장은 제목('출근부' x 72~108)과 '★ n/192'(x ≥ 126) 사이 x 112~122, 달성 수는 도장 아래(y 13~21, 머리 띠 24 안)
      this.stamps = sd;
      if (sd) { stampImg(this, 117, 6); placeText(addPixelText(this, 0, 0, String(sd.length), { role: 'num', color: ink }), 117, 17, 0.5, 0.5); }
      const cfg = v4().stages;
      this.tabs = stageTabs(p, cfg);
      this.selected = Math.min(p.unlockedDay, Math.max(1, this.wantDay || p.unlockedDay));
      this.tab = tabIndexOfDay(this.tabs, this.selected);
      const ts = totalStars(p, cfg);
      const starTxt = addPixelText(this, 0, 0, str.t('stage.total_stars', { have: ts.have, max: ts.max }), { role: 'label', color: ink });
      placeText(starTxt, LOGICAL_WIDTH - 4, 12, 1, 0.5);
      const foot = this.p.unlockedDay >= cfg.endlessFromDay
        ? str.t('stage.footer_endless', { total: cfg.careerTotalDays, n: this.p.unlockedDay - cfg.endlessFromDay + 1 })
        : str.t('stage.footer', { total: cfg.careerTotalDays, n: this.p.unlockedDay });
      placeText(addPixelText(this, 0, 0, foot, { role: 'label', color: color('dark') }), cx, 296, 0.5, 0.5);
      this.drawPage();
      this.addRaceButton();
      this.ready = true;
    });
    this.codexBtn = null;
    this.raceBtn = null;
    this.leagueBtn = null;
    this.raceBusy = false;
    this.modal = null;
    const titles = buildFun(getDataTables(), 1)?.titles;
    if (titles?.list.length || jrCodex(getDataTables()).length) {
      this.codexBtn = new UiButton(this, Math.round(LOGICAL_WIDTH / 2 - 30), 303, 60, 15, tk(str, this.codexKey()), { depth: 10, style: 'normal', role: 'label' });
    }
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (ptr: Phaser.Input.Pointer) => { this.downX = ptr.x; });
    this.input.on(Phaser.Input.Events.POINTER_UP, (ptr: Phaser.Input.Pointer) => this.onUp(ptr));
  }

  /**
   * T-274·T-278: 아래 줄 [칭호][오늘의 사무실][주간 리그]. 꺼짐(기본)·해금 전이면 해당 버튼 없음(꺼짐이면 지금과 같은 배치).
   * 리그는 해금 뒤 처음 한 번 참가를 물음(동의한 사람만)
   */
  private addRaceButton(): void {
    const R = liveRace(), L = liveLeague(), str = getStrings();
    const race = R.on && raceUnlocked(R, this.p.unlockedDay), league = L.on && this.p.unlockedDay > L.unlockAfterDay;
    if (!race && !league) return;
    const items: [string, number][] = [];
    if (this.codexBtn) { this.codexBtn.destroy(); items.push(['codex.titles', race && league ? 40 : 48]); }
    if (race) items.push(['live.race.button', race && league ? 76 : 84]);
    if (league) items.push(['live.league.button', 52]);
    let x = Math.round(LOGICAL_WIDTH / 2 - (items.reduce((a, [, w]) => a + w + 4, 0) - 4) / 2);
    for (const [k, w] of items) {
      const b = new UiButton(this, x, 303, w, 15, tk(str, k === 'codex.titles' ? this.codexKey() : k), { depth: 10, style: 'normal', role: 'label' });
      if (k === 'codex.titles') this.codexBtn = b; else if (k === 'live.race.button') this.raceBtn = b; else this.leagueBtn = b;
      x += w + 4;
    }
    if (league) void import('../live/leagueEntry').then(async (m) => { if (!this.modal && this.scene.isActive() && await m.needsAsk()) this.openLeague(); }).catch(() => {});
  }

  /** T-278: 참가 전이면 동의 창 → 참가하면 리그 표. 실패하면 '불러올 수 없어요' */
  private openLeague(): void {
    if (this.raceBusy) return;
    this.raceBusy = true;
    void import('../live/leagueEntry').then(async (m) => {
      if (!this.scene.isActive()) return;
      const show = () => { this.modal = m.openLeague(this, () => { this.modal = null; }); };
      if (await m.optedIn()) show();
      else this.modal = m.openJoin(this, (ok) => { this.modal = null; if (ok && this.scene.isActive()) show(); });
    }).catch(() => this.toast.show(tk(getStrings(), 'live.league.unavailable'))).finally(() => { this.raceBusy = false; });
  }

  private async openRace(): Promise<void> {
    if (this.raceBusy) return;
    this.raceBusy = true;
    try {
      const m = await import('../live/raceEntry');
      if (!this.scene.isActive()) return;
      const go = async () => { await m.startRace(this, this.variant); };
      if (await m.needsNotice()) {
        this.modal = m.openRaceNotice(this, (ok) => {
          this.modal = null;
          if (ok) void go().finally(() => { this.raceBusy = false; });
          else this.raceBusy = false;
        });
        return;
      }
      await go();
      this.raceBusy = false;
    } catch { this.raceBusy = false; this.toast.show(tk(getStrings(), 'live.race.unavailable')); }
  }

  private onUp(ptr: Phaser.Input.Pointer): void {
    if (!this.ready) return;
    if (this.modal) { this.modal.hit(ptr.x, ptr.y); return; }
    if (this.codexBtn?.contains(ptr.x, ptr.y)) { void this.openCodex(); return; }
    if (this.raceBtn?.contains(ptr.x, ptr.y)) { void this.openRace(); return; }
    if (this.leagueBtn?.contains(ptr.x, ptr.y)) { this.openLeague(); return; }
    const dx = this.downX !== null ? ptr.x - this.downX : 0;
    this.downX = null;
    // 직급 탭 스와이프
    if (Math.abs(dx) > 36 && ptr.y > 24 && ptr.y < 186) { this.turn(dx < 0 ? 1 : -1); return; }
    const x = ptr.x, y = ptr.y;
    if (this.back.contains(x, y)) { this.scene.start(SceneKey.Title, {}); return; }
    if (this.prev.contains(x, y)) { this.turn(-1); return; }
    if (this.next.contains(x, y)) { this.turn(1); return; }
    if (this.goBtn.contains(x, y)) {
      this.scene.start(SceneKey.Prep, { day: this.selected, playerVariant: this.variant } satisfies PrepSceneData);
      return;
    }
    const c = this.cellHits.find((h) => x >= h.x - 2 && x < h.x + CELL_W + 2 && y >= h.y - 2 && y < h.y + CELL_H + 2);
    if (!c) return;
    if (c.day > this.p.unlockedDay) {
      this.shake = { day: c.day, left: 0.3 };
      this.toast.show(getStrings().t('stage.locked_toast'));
      return;
    }
    this.selected = c.day;
    this.drawPage();
  }

  /** T-418 도감: 관찰 일지가 켜지면 [칭호][관찰 일지] 선택 창(기존 openPicker), 아니면 칭호 바로 */
  private codexKey(): string { return jrCodex(getDataTables()).length ? 'ui.codex' : 'codex.titles'; }

  private async openCodex(kind?: string): Promise<void> {
    const st = getPlatform().storage, str = getStrings(), T = getDataTables(), J = jrCodex(T), close = { depth: 20000, onClose: () => { this.modal = null; } };
    if (this.modal && !kind) return;
    if (!kind && J.length) {
      this.modal = openPicker(this, str.t('ui.codex'), ['titles', 'journal'].map((k) => ({ id: k, label: str.t(`codex.${k}`), enabled: true })), (k) => { this.modal = null; void this.openCodex(k); }, { ...close, closeLabel: str.t('shop.close') });
      return;
    }
    if (kind === 'journal') {
      const owned = await loadIds(st, fx(T, 'journal')!['storageKey']) as string[];
      if (this.scene.isActive() && !this.modal) this.modal = openTitleCodex(this, { list: J, maxShown: 1, badgeFrame: '' }, owned, str, { ...close, titleKey: 'codex.journal' });
      return;
    }
    const titles = buildFun(T, 1)?.titles;
    if (!titles) return;
    const owned = await loadTitles(st);
    if (!this.scene.isActive() || this.modal) return;
    this.modal = openTitleCodex(this, titles, owned, str, close);
  }

  private turn(d: number): void {
    const n = Phaser.Math.Clamp(this.tab + d, 0, this.tabs.length - 1);
    if (n === this.tab) return;
    this.tab = n;
    this.drawPage();
  }

  private drawPage(): void {
    const str = getStrings();
    const cfg = v4().stages;
    for (const o of this.pageObjs) o.destroy();
    this.pageObjs = [];
    this.cellHits = [];
    const g = this.g;
    g.clear();
    const t = this.tabs[this.tab]!;
    const r = t.rank;
    setPixelText(this.tabLabel, t.endless ? str.t('stage.rank_tab_endless', { from: t.from, to: t.to }) : str.t('stage.rank_tab', { rank: str.t(r.nameKey), from: t.from, to: t.to }));
    placeText(this.tabLabel, LOGICAL_WIDTH / 2, 36, 0.5, 0.5);
    this.prev.setEnabled(this.tab > 0);
    this.next.setEnabled(this.tab < this.tabs.length - 1);
    const rankLocked = this.p.unlockedDay < t.from;
    const pv = rankPromoView(this.p, r);
    let promo = '';
    if (rankLocked) promo = str.t('stage.rank_locked');
    else if (!t.endless && pv.need !== null) {
      promo = pv.done ? str.t('stage.promo_done')
        : pv.waiting ? str.t('stage.promo_wait', { n: Math.max(0, pv.need - pv.have) })
          : str.t('stage.promo_need', { n: Math.max(0, pv.need - pv.have), have: pv.have, need: pv.need });
    } else if (t.endless) promo = str.t('stage.endless_label');
    setPixelText(this.promo, promo);
    placeText(this.promo, LOGICAL_WIDTH / 2, 51, 0.5, 0.5);
    // 칸(엔드리스 마지막 페이지는 frontier까지만)
    const last = t.endless ? Math.min(t.to, Math.max(t.from, this.p.unlockedDay)) : t.to;
    let i = 0;
    for (let d = t.from; d <= last; d++, i++) {
      const col = i % 5, row = Math.floor(i / 5);
      let x = LEFT + col * (CELL_W + GAP);
      const y = TOP + row * (CELL_H + GAP);
      if (this.shake?.day === d) x += Math.round(Math.sin(this.shake.left * 60) * 2);
      this.cellHits.push({ day: d, x, y });
      this.drawCell(g, x, y, d, cellState(this.p, cfg, d), d === this.selected, pv.waiting && (this.p.bestStars[String(d)] ?? 0) < 2);
    }
    // 상세
    const d = this.selected;
    const st = cellState(this.p, cfg, d);
    let det = '';
    try {
      const c = loadDayContent(d, this.variant);
      const rk = cfg.ranks.find((x) => d >= x.from && (x.to === null || d <= x.to));
      det = str.t('stage.detail_title', { n: d, rank: rk ? str.t(rk.nameKey) : '', weekday: str.t(`day.weekday.${c.weekday}`) });
      const best = this.p.bestStars[String(d)];
      if (best === undefined) det += `\n${str.t('stage.detail_none')}`;
      else {
        const label = str.t(best >= 3 ? 'stage.label_perfect' : best >= 2 ? 'stage.label_leave' : best >= 1 ? 'stage.label_overtime' : 'stage.label_caught');
        det += `\n${str.t('stage.detail_best', { stars: best, label, points: this.p.bestSlackAny[String(d)] ?? 0 })}`;
      }
      det += `\n${str.t('stage.detail_missions', { n: c.missions.length, req: c.missionsRequired })}`;
      const ch = this.stamps && chalFor(getDataTables(), d, scenarioDisplay.mode(d), c);
      if (ch) { det += `\n${str.t('chal.detail', { text: str.t(ch.key) })}`; if (this.stamps!.includes(d)) this.pageObjs.push(stampImg(this, 164, 228)); }
    } catch { det = str.t('stage.detail_none'); }
    void st;
    setPixelText(this.detail, det);
    placeText(this.detail, 14, this.stamps ? 188 : 191, 0, 0);
    this.goBtn.setText(str.t('stage.go', { n: d }));
  }

  private drawCell(g: Phaser.GameObjects.Graphics, x: number, y: number, day: number, st: CellState, sel: boolean, needStars: boolean): void {
    const artKey = st === 'locked' ? 'locked' : st === 'new' ? 'new_0' : st === 'trying' ? 'try' : st === 'perfect' ? 'perfect' : 'clear';
    const cellArt = frameOf(this, ART.cell(artKey));
    if (cellArt) {
      const sp = this.add.sprite(x + CELL_W / 2, y + CELL_H / 2, ATLAS_KEY, cellArt).setDepth(2);
      // 새 날 테두리 깜빡임(2fps ≤ 3Hz, visualCues)
      if (st === 'new' && this.anims.exists('ui/stage_cell_new')) sp.play('ui/stage_cell_new');
      this.pageObjs.push(sp);
    }
    else {
      g.fillStyle(st === 'locked' ? color('light') : 0xffffff, 1).fillRect(x, y, CELL_W, CELL_H);
      g.lineStyle(st === 'perfect' ? 2 : 1, st === 'perfect' ? color('point2') : color('mid'), 1).strokeRect(x + 0.5, y + 0.5, CELL_W - 1, CELL_H - 1);
    }
    if (needStars) {
      const sh = frameOf(this, ART.cell('short'));
      if (sh) this.pageObjs.push(this.add.image(x + CELL_W / 2, y + CELL_H / 2, ATLAS_KEY, sh).setDepth(3));
      else g.lineStyle(1, color('cool'), 1).strokeRect(x - 1.5, y - 1.5, CELL_W + 3, CELL_H + 3);
    }
    if (sel) {
      const sa = frameOf(this, ART.cell('select'));
      if (sa) this.pageObjs.push(this.add.image(x + CELL_W / 2, y + CELL_H / 2, ATLAS_KEY, sa).setDepth(4));
      else g.lineStyle(2, color('cool'), 1).strokeRect(x - 1, y - 1, CELL_W + 2, CELL_H + 2);
    }
    const num = addPixelText(this, 0, 0, String(day), { role: 'num', color: st === 'locked' ? color('mid') : color('outline') }).setDepth(5);
    placeText(num, x + CELL_W / 2, y + 8, 0.5, 0.5); // 아트 §19: 숫자 8px (14, 4~11)
    this.pageObjs.push(num);
    const iy = y + 25;
    if (st === 'locked') {
      const lk = addArt(this, x + 14, y + 27, ART.lock, 5); // 자물쇠 (10, 23) 8×8
      if (lk) this.pageObjs.push(lk);
      else { g.fillStyle(color('mid'), 1).fillRect(x + CELL_W / 2 - 3, iy - 1, 6, 5); g.lineStyle(1, color('mid'), 1).strokeRect(x + CELL_W / 2 - 2.5, iy - 4.5, 5, 4); }
    } else if (st === 'new') {
      const t = addPixelText(this, 0, 0, getStrings().t('stage.cell_new'), { role: 'num', color: color('cool') }).setDepth(5);
      placeText(t, x + CELL_W / 2, iy, 0.5, 0.5);
      this.pageObjs.push(t);
    } else drawStars(this, g, x + CELL_W / 2, iy, this.p.bestStars[String(day)] ?? 0, 5, this.pageObjs);
    if (this.stamps && st !== 'locked') {
      if (this.stamps.includes(day)) this.pageObjs.push(stampImg(this, x + 25, y + 4).setDepth(6));
      // T-420(BUG-099): 미달성 = 지름 8 점선 원(1px 점 8개), 칸 테두리·벽과 구분되게 mid
      else { g.fillStyle(color('mid'), 1); for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; g.fillRect(Math.round(x + 25 + Math.cos(a) * 4 - 0.5), Math.round(y + 4 + Math.sin(a) * 4 - 0.5), 1, 1); } }
    }
  }

  override update(_t: number, delta: number): void {
    if (this.shake) {
      this.shake.left -= delta / 1000;
      if (this.shake.left <= 0) this.shake = null;
      if (this.ready) this.drawPage();
    }
  }
}
