/**
 * 게임 HUD (카메라 고정, 라이트 모드). 상단: 시계·의심·업무(할당량 눈금)·간식 / 하단 조작대 안: 미션 칩 2×2·상태줄(T-170 control-dpad §2-2).
 * 조작대 배경·패드·행동 버튼은 ui/dpad.ts(Deck)가 그린다.
 * 미션 칩·HUD 영역 탭은 '화면 탭'으로 치지 않는다(rules.input.hudTapDoesNotStop) → 씬이 hitTest로 먼저 걸러 냄.
 * 색·맥동은 art/palette.json overlay(gauge_danger, border_*), 칩 상태 규격은 style-guide §11-4.
 */
import Phaser from 'phaser';
import { drawStageBar } from './stageBar';
import type { StageBarModel } from '../meta/stageBar';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, deckBottomPx, topLinePx } from '../config/display';
import { inRect, type DeckLayout } from './deckLayout';
import type { Strings } from '../content/strings';
import type { DaySim } from '../core/day/daySim';
import type { MissionDef } from '../core/day/types';
import { color, overlay, pulseAlpha } from '../render/palette';
import { ATLAS_KEY, iconFallback } from '../render/sprites';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, textBox, type UIText } from './pixelText';

const DEPTH = 10000;
/** 칩 그림 20×20(판정은 deckLayout 22×22) */
const CHIP = 20;
const BAR_X = 52;

export type BorderStage = 'calm' | 'alert' | 'finale' | 'danger';

/** T-175 HUD 추가 표시(기능이 꺼져 있으면 없음 = 기존 HUD 그대로) */
export interface HudV4 {
  /** 시계 아래 '12/64'(8px 숫자, 직급 라벨 자리). 엔드리스는 숫자 + ui_endless */
  readonly dayCounter?: { readonly n: number; readonly total: number; readonly endless: boolean; readonly bar?: { readonly model: StageBarModel; readonly widthPx: number; readonly heightPx: number; readonly showNumber: boolean } };
  /** 망토 장착 판: 오른쪽 끝 24×24 버튼(판정 28×28) */
  readonly cloak?: boolean;
}

/** 망토 버튼 판정 영역(HUD 오른쪽 끝 28×24, 화면 위쪽 끝까지) */
export const CLOAK_HIT = { x: LOGICAL_WIDTH - 28, y: 0, w: 28, h: HUD_TOP_PX } as const;

export class Hud {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly border: Phaser.GameObjects.Graphics;
  private readonly clock: UIText;
  private readonly rank: UIText;
  private readonly pct: UIText;
  private readonly snack: UIText;
  private readonly chipIcons: Phaser.GameObjects.Image[] = [];
  private readonly chipBgs: Phaser.GameObjects.Image[] = [];
  private readonly leaveBg: Phaser.GameObjects.Image | null;
  private currentHint: string | null = null;
  private readonly chipDone: Phaser.GameObjects.Image[] = [];
  /** 변형 배지 대체 점(아트 mod/* 전) */
  private readonly modDots: { x: number; y: number }[] = [];
  private readonly stageText: UIText;
  /** 글자 폭 재기 전용(보이지 않음) */
  private readonly measure: UIText;
  private readonly leaveIcon: Phaser.GameObjects.Image | null;
  private readonly panelText: UIText;
  private readonly hintText: UIText;
  private readonly hintBg: Phaser.GameObjects.Rectangle;
  private readonly hasAtlas: boolean;
  private readonly offerText: UIText;
  private readonly offerIcon: Phaser.GameObjects.Image | null;
  private offerBox: { x: number; y: number; w: number; h: number } | null = null;
  private hintQueue: string[] = [];
  private hintLeft = 0;
  private flash: { color: number; alpha: number; left: number; on: number; off: number } | null = null;

  private readonly cloakImg: Phaser.GameObjects.Image | null = null;
  private readonly endlessImg: Phaser.GameObjects.Image | null = null;
  /** 망토가 있을 때 오른쪽 HUD를 좁힘(px) */
  private readonly rightShift: number = 0;

  constructor(scene: Phaser.Scene, private readonly sim: DaySim, private readonly str: Strings, private readonly deck: DeckLayout, private readonly v4: HudV4 = {}) {
    this.hasAtlas = scene.textures.exists(ATLAS_KEY);
    const tex0 = this.hasAtlas ? scene.textures.get(ATLAS_KEY) : null;
    this.chipFrames = !!tex0 && tex0.has('ui/chip_small');
    const ink = color('outline');
    this.border = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH - 1);
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH);
    const fixed = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T): T => { o.setScrollFactor(0); o.setDepth(DEPTH + 1); return o; };
    const fixedAt = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, d: number): T => { o.setScrollFactor(0); o.setDepth(d); return o; };
    this.clock = fixed(addPixelText(scene, 0, 0, fmtClock(sim.clockMin), { role: 'num', color: ink })); // 데이터 시계(rules.day.clockStart)
    const dc = v4.dayCounter;
    this.rank = dc
      ? fixed(addPixelText(scene, 0, 0, dc.endless ? String(dc.n) : str.t('hud.day_counter', { n: dc.n, total: dc.total }), { role: 'num', color: color('dark') }))
      : fixed(addPixelText(scene, 0, 0, str.t(`rank.${sim.content.rankId}.name`), { role: 'label', color: color('dark') }));
    if (dc?.endless && this.hasAtlas && scene.textures.get(ATLAS_KEY).has('ui_endless')) this.endlessImg = fixed(scene.add.image(0, 18, ATLAS_KEY, 'ui_endless'));
    if (v4.cloak) {
      this.rightShift = 22;
      const tex = this.hasAtlas ? scene.textures.get(ATLAS_KEY) : null;
      if (tex?.has('ui/cloak_btn')) this.cloakImg = fixedAt(scene.add.image(LOGICAL_WIDTH - 12, 12, ATLAS_KEY, 'ui/cloak_btn'), DEPTH + 2);
    }
    placeText(fixed(addPixelText(scene, 0, 0, str.t('hud.suspicion'), { role: 'label', color: ink })), 30, 6, 0, 0.5);
    // T-423 시험판: 업무 게이지 자리에 재킷 막대(라벨 '재킷')
    placeText(fixed(addPixelText(scene, 0, 0, str.t(sim.seatProto && str.has('proto.seat.label') ? 'proto.seat.label' : 'hud.work'), { role: 'label', color: ink })), 30, 18, 0, 0.5);
    this.pct = fixed(addPixelText(scene, 0, 0, '0%', { role: 'num', color: ink }));
    this.snack = fixed(addPixelText(scene, 0, 0, '1', { role: 'num', color: ink }));
    if (this.hasAtlas) fixed(scene.add.image(150 - (v4.cloak ? 22 : 0), 18, ATLAS_KEY, 'icon_snack'));
    sim.missions.forEach((m, i) => {
      const c = deck.chips[i];
      if (!c) return;
      const x = c.cx, y = c.cy;
      if (this.hasAtlas) {
        if (this.chipFrames) this.chipBgs.push(fixedAt(scene.add.image(x, y, ATLAS_KEY, 'ui/chip_small'), DEPTH - 1));
        // 새 미션 아이콘(T-146 작업 중)이 아직 없으면 기존 아이콘으로 대체
        const tex = scene.textures.get(ATLAS_KEY);
        this.chipIcons.push(fixed(scene.add.image(x, y, ATLAS_KEY, tex.has(m.def.iconSprite) ? m.def.iconSprite : iconFallback(m.def.iconSprite))));
        // 변형 배지(mod/<type>, 8×8): 아트가 없으면 칩 오른쪽 위 작은 점
        const mt = m.def.modifierTypes?.[0];
        if (mt && tex.has(`mod/${mt}`)) fixed(scene.add.image(x + CHIP / 2 - 4, y - CHIP / 2 + 4, ATLAS_KEY, `mod/${mt}`));
        else if (mt) this.modDots.push({ x: x + CHIP / 2 - 4, y: y - CHIP / 2 + 3 });
        this.chipDone.push(fixed(scene.add.image(x + CHIP / 2 - 3, y - CHIP / 2 + 3, ATLAS_KEY, 'icon_done')).setVisible(false));
      }
    });
    const c0 = deck.chips[0]!;
    this.leaveBg = this.chipFrames ? fixedAt(scene.add.image(c0.cx, c0.cy, ATLAS_KEY, 'ui/chip_small_guide'), DEPTH - 1).setVisible(false) : null;
    this.leaveIcon = this.hasAtlas ? fixed(scene.add.image(c0.cx, c0.cy, ATLAS_KEY, 'icon_leave')).setVisible(false) : null;
    this.stageText = fixed(addPixelText(scene, 0, 0, '', { role: 'label', color: ink }));
    this.measure = addPixelText(scene, -1000, -1000, '', { role: 'label', color: ink }).setVisible(false);
    this.panelText = fixed(addPixelText(scene, 0, 0, '', { role: 'label', color: ink }));
    this.hintBg = fixed(scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.94)).setStrokeStyle(1, color('dark'));
    this.hintText = fixed(addPixelText(scene, 0, 0, '', { role: 'label', color: ink, lineSpacing: 2 }));
    setWrap(this.hintText, LOGICAL_WIDTH - 20);
    this.hintBg.setDepth(DEPTH + 1); this.hintText.setDepth(DEPTH + 2);
    this.offerText = fixed(addPixelText(scene, 0, 0, '', { role: 'label', color: ink }));
    setWrap(this.offerText, LOGICAL_WIDTH - 40);
    this.offerIcon = this.hasAtlas ? fixed(scene.add.image(0, 0, ATLAS_KEY, 'hud/offer')).setVisible(false) : null;
    // T-151 C4: 청소 남은 초(missions.genderModifiers facility.cleaning showCountdownOnChip)
    this.cleanText = fixed(addPixelText(scene, 0, 0, '', { role: 'num', color: color('outline') })).setDepth(DEPTH + 3).setVisible(false);
  }

  private readonly cleanText: UIText;

  /** 망토 버튼: 켜기 전 = 버튼(쓸 수 없으면 흐림), 켠 뒤 = 남은 초 원형 게이지(ui/cloak_gauge_n, n = 남은 초 올림), 마지막 endWarnSec는 2Hz로 gauge_off와 교대 */
  /**
   * T-423 시험판 재킷 막대(업무 게이지 자리). 평소 cool, 30% 이하 point2 + 4Hz 깜빡, 미끼로 가득보다 많으면 green_sh.
   * 팀장이 자리 확인 중이면 테두리가 point로 깜빡임
   */
  private drawSeatBar(g: Phaser.GameObjects.Graphics, t: number, ww: number, v: import('../core/day/seatProto').SeatView): void {
    g.fillStyle(color('light'), 1).fillRect(BAR_X, 15, ww, 6);
    const blink = v.low && v.away && Math.floor(t * 8) % 2 === 0;
    const col = v.lureActive ? color('green_sh') : v.low ? color('point2') : color('cool');
    const fw = Math.round(ww * Math.min(1, v.ratio));
    if (!blink) g.fillStyle(col, 1).fillRect(BAR_X, 15, fw, 6);
    else g.fillStyle(col, 0.45).fillRect(BAR_X, 15, fw, 6);
    // 30% 눈금
    g.fillStyle(color('outline'), 1).fillRect(BAR_X + Math.round(ww * this.sim.content.protoSeat!.lowRatio), 13, 1, 10);
    const alarm = v.check !== null && Math.floor(t * 6) % 2 === 0;
    g.lineStyle(1, alarm ? color('point') : color('mid'), 1).strokeRect(BAR_X - 0.5, 14.5, ww + 1, 7);
  }

  private drawCloak(g: Phaser.GameObjects.Graphics, t: number): void {
    const cv = this.sim.cloak;
    const cx = LOGICAL_WIDTH - 12, cy = 12;
    const img = this.cloakImg;
    if (cv.left > 0) {
      const n = Math.ceil(cv.left);
      const blinkOff = cv.ending && Math.floor(t * 4) % 2 === 1;
      const key = blinkOff ? 'ui/cloak_gauge_off' : `ui/cloak_gauge_${Math.min(15, n)}`;
      if (img && img.scene.textures.get(ATLAS_KEY).has(key)) { img.setFrame(key).setVisible(true).setAlpha(1); return; }
      img?.setVisible(false);
      if (blinkOff) return;
      const frac = cv.left / Math.max(0.001, cv.durationSec);
      g.lineStyle(3, cv.ending ? color('point2') : color('cool'), 1);
      g.beginPath(); g.arc(cx, cy, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false); g.strokePath();
      return;
    }
    const can = cv.canActivate;
    if (img) {
      const tex = img.scene.textures.get(ATLAS_KEY);
      img.setVisible(true).setAlpha(cv.used ? 0.4 : 1).setFrame(!can && tex.has('ui/cloak_btn_dim') ? 'ui/cloak_btn_dim' : 'ui/cloak_btn');
      return;
    }
    g.fillStyle(0xffffff, 1).fillRect(cx - 11, cy - 11, 22, 22);
    g.lineStyle(1, can ? color('outline') : color('mid'), 1).strokeRect(cx - 10.5, cy - 10.5, 21, 21);
    g.fillStyle(can ? color('cool') : color('light'), 1).fillTriangle(cx, cy - 7, cx - 6, cy + 7, cx + 6, cy + 7);
  }
  private readonly chipFrames: boolean;

  /** 지금 떠 있는 안내 문구 키(튜토리얼 연출 동기화용) */
  get hintKey(): string | null { return this.hintLeft > 0 ? this.currentHint : null; }

  /** 안내 상자가 떠 있으면 그 아래 끝(px), 없으면 null. 같은 줄에 놓이는 배지('자리 비움')가 피해 가는 데 씀(T-155) */
  hintBottomPx(): number | null {
    if (!(this.hintLeft > 0 && this.hintBg.visible)) return null;
    const b = this.hintBg.getBounds();
    return b.bottom;
  }

  /** 지금 떠 있는 안내를 닫음(모든 안내는 건너뛸 수 있음, GDD §13) */
  dismissHint(): void { this.hintLeft = 0; }

  /** HUD가 가로챌 탭인가(칩 id, 'hud', null = 지도 탭) */
  hitTest(x: number, y: number): string | null {
    if (y < HUD_TOP_PX) return 'hud';
    const ob = this.offerBox;
    if (ob && x >= ob.x && x < ob.x + ob.w && y >= ob.y && y < ob.y + ob.h) return 'offer';
    if (this.hintLeft > 0 && this.hintBg.visible) {
      const hb = this.hintBg.getBounds();
      if (hb.contains(x, y)) return 'hint';
    }
    if (y >= this.deck.top) {
      if (this.sim.phase === 'leave' && this.deck.chips[0] && inRect(this.deck.chips[0].hit, x, y)) return 'chip:leave';
      if (this.sim.phase === 'day') {
        const i = this.deck.chips.findIndex((c) => inRect(c.hit, x, y));
        const m = i >= 0 ? this.sim.missions[i] : undefined;
        if (m) return `chip:${m.def.id}`;
      }
      return 'hud';
    }
    return null;
  }

  hint(key: string): void {
    if (this.hintQueue.includes(key)) return;
    this.hintQueue.push(key);
  }

  /** 게이트 등 짧은 화면 깜빡임(무음 대응 visualCues) */
  flashScreen(cueKey: string, flashes: number, onSec: number, offSec: number): void {
    const o = overlay(cueKey);
    this.flash = { color: o.color, alpha: o.alpha, left: flashes * (onSec + offSec), on: onSec, off: offSec };
  }

  /** T-339 ⑤ 시계 깜빡임 [색, Hz] 또는 null */
  clockAlert: [number, number] | null = null;
  /** T-339 ④ 벼랑 끝 비네트가 danger 테두리를 대신 그리는 중 */
  suppressDangerBorder = false;

  update(dt: number, t: number, stage: BorderStage): void {
    const sim = this.sim, g = this.g;
    g.clear();
    // 상단
    g.fillStyle(0xffffff, 1).fillRect(0, 0, LOGICAL_WIDTH, HUD_TOP_PX);
    g.fillStyle(color('light'), 1).fillRect(0, HUD_TOP_PX - 1, LOGICAL_WIDTH, 1);
    setPixelText(this.clock, fmtClock(sim.clockMin));
    placeText(this.clock, 3, 6, 0, 0.5);
    // T-293 ① 18:00(startClock) 이후 시계 뒤 색 띠(hud.clockTintAfterStart, 켜진 판만)
    const ot = sim.content.localTension?.overtimeReturn;
    if (ot?.clockTint && sim.phase === 'leave' && sim.clockMin >= ot.startClockMin) {
      const b = this.clock.getBounds();
      g.fillStyle(color(ot.clockTint), 0.35).fillRect(Math.floor(b.left) - 2, Math.floor(b.top) - 1, Math.ceil(b.width) + 4, Math.ceil(b.height) + 2);
    }
    // T-339 ⑤ 붙잡힌 동안 시계 뒤 붉은 깜빡임(clockAlert = [색, Hz], 1Hz)
    const ca = this.clockAlert;
    if (ca && Math.floor(t * ca[1] * 2) % 2 === 0) {
      const b = this.clock.getBounds();
      g.fillStyle(ca[0], 0.35).fillRect(Math.floor(b.left) - 2, Math.floor(b.top) - 1, Math.ceil(b.width) + 4, Math.ceil(b.height) + 2);
    }
    // T-353 진행 미니 막대(progressUi): 글자를 위로 올리고 HUD 아랫선 위에 정적 막대(깜빡임·움직임 없음). '업무' 라벨(x=30) 앞까지만
    const bar = this.v4.dayCounter?.bar;
    if (bar && !bar.model.endless) {
      const h = bar.heightPx, w = Math.min(bar.widthPx, 30 - 2 - 3), by = HUD_TOP_PX - 1 - h;
      this.rank.setVisible(bar.showNumber);
      placeText(this.rank, 3, by - 5, 0, 0.5);
      drawStageBar(g, 3, by, w, h, bar.model, bar.model.day - 1, { today: true });
    } else placeText(this.rank, 3, 18, 0, 0.5);
    if (this.endlessImg) this.endlessImg.setPosition(Math.round(this.rank.getBounds().right) + 6, 18);
    // 의심 게이지 (visualCues.suspicionHigh: 임계 이상이면 빨강 맥동, 아래는 노랑)
    const sv = sim.suspicion;
    const cue = (sim.content.visualCues['suspicionHigh'] ?? {}) as Record<string, unknown>;
    const thr = typeof cue['threshold'] === 'number' ? cue['threshold'] as number : 0.7;
    const bw = 92 - this.rightShift;
    g.fillStyle(color('light'), 1).fillRect(BAR_X, 3, bw, 6);
    const danger = sv >= thr;
    const gd = overlay('gauge_danger');
    g.fillStyle(danger ? gd.color : color('point2'), danger ? pulseAlpha(gd, t) + 0.25 : 1).fillRect(BAR_X, 3, Math.round(bw * sv), 6);
    const edgeOn = danger && Math.floor(t / ((gd.periodSec ?? 0.5) / 2)) % 2 === 0;
    g.lineStyle(1, danger ? (edgeOn ? 0xffffff : gd.color) : color('mid'), 1).strokeRect(BAR_X - 0.5, 2.5, bw + 1, 7);
    setPixelText(this.pct, `${Math.round(sv * 100)}%`);
    placeText(this.pct, BAR_X + bw + 4, 6, 0, 0.5);
    // 업무 게이지 + 할당량 눈금
    const ww = 80 - this.rightShift;
    const sp = sim.seatProto;
    if (sp) this.drawSeatBar(g, t, ww, sp.view);
    else {
    g.fillStyle(color('light'), 1).fillRect(BAR_X, 15, ww, 6);
    const met = sim.work >= sim.content.work.quota;
    g.fillStyle(met ? color('green_sh') : color('shirt'), 1).fillRect(BAR_X, 15, Math.round(ww * sim.work), 6);
    g.lineStyle(1, color('mid'), 1).strokeRect(BAR_X - 0.5, 14.5, ww + 1, 7);
    const qx = BAR_X + Math.round(ww * sim.content.work.quota);
    g.fillStyle(color('outline'), 1).fillRect(qx, 13, 1, 10);
    if (sim.seatedWorking && Math.floor(t * 2) % 2 === 0) g.fillStyle(0xffffff, 0.5).fillRect(BAR_X, 15, Math.round(ww * sim.work), 2);
    }
    setPixelText(this.snack, String(sim.snackStock));
    placeText(this.snack, 158 - this.rightShift, 18, 0, 0.5);
    if (this.v4.cloak) this.drawCloak(g, t);

    // 하단 미션 칩(조작대 안 2×2, 배경은 Deck)
    const leaving = sim.phase === 'leave' || (sim.phase === 'ended' && sim.result?.outcome !== 'caught' && sim.leaveTime > 0);
    this.leaveIcon?.setVisible(leaving);
    this.leaveBg?.setVisible(leaving);
    const gid = sim.guide?.id ?? '';
    const cl = sim.content.facility?.cleaning;
    const ci = cl && sim.cleaningActive && !leaving && cl.missionId ? sim.missions.findIndex((m) => m.def.id === cl.missionId) : -1;
    this.cleanText.setVisible(ci >= 0);
    const cc = ci >= 0 ? this.deck.chips[ci] : undefined;
    if (cc) { setPixelText(this.cleanText, String(Math.ceil(sim.cleaningLeftSec))); placeText(this.cleanText, cc.cx - CHIP / 2 + 2, cc.cy - CHIP / 2 + 2, 0, 0); }
    if (!leaving) for (const d of this.modDots) g.fillStyle(color('point'), 1).fillRect(d.x - 1, d.y - 1, 3, 3);
    sim.missions.forEach((m, i) => {
      const c = this.deck.chips[i];
      this.chipIcons[i]?.setVisible(!leaving && !!c);
      this.chipBgs[i]?.setVisible(!leaving && !!c);
      if (leaving || !c) { this.chipDone[i]?.setVisible(false); return; }
      const x = c.cx - CHIP / 2, y = c.cy - CHIP / 2;
      const st = m.state;
      const locked = st === 'locked' || m.blocked || sim.phase !== 'day' && st !== 'done';
      const guided = gid === m.def.id || gid === `carry:${m.def.id}`;
      const bgi = this.chipBgs[i];
      if (bgi) {
        // 아트 칩(T-169): 기본 / 잠김 / 완료 / 안내 중(하늘색 테두리). 진행 중·들고 복귀는 하늘색 2px 테두리 덧그림
        bgi.setFrame(st === 'done' ? 'ui/chip_small_done' : guided ? 'ui/chip_small_guide' : locked || st === 'failed' ? 'ui/chip_small_locked' : 'ui/chip_small');
        if ((st === 'active' || st === 'carry') && !guided) g.lineStyle(1, color('cool'), 1).strokeRect(x + 0.5, y + 0.5, CHIP - 1, CHIP - 1);
      } else {
        const border = st === 'done' ? color('green_sh') : st === 'active' || st === 'carry' || guided ? color('cool') : locked ? color('light') : color('outline');
        g.fillStyle(0xffffff, 1).fillRect(x, y, CHIP, CHIP);
        g.lineStyle(st === 'active' || st === 'carry' || st === 'done' || guided ? 2 : 1, border, 1).strokeRect(x + 0.5, y + 0.5, CHIP - 1, CHIP - 1);
      }
      this.chipDone[i]?.setVisible(st === 'done');
      this.chipIcons[i]?.setAlpha(st === 'failed' ? 0.35 : 1);
      if (locked && st !== 'failed') g.fillStyle(color('light'), 0.5).fillRect(x + 1, y + 1, CHIP - 2, CHIP - 2);
      if (st === 'failed') g.lineStyle(1, color('mid'), 1).lineBetween(x + 4, y + CHIP - 4, x + CHIP - 4, y + 4);
      if (m.startedAt !== null && (st === 'active' || st === 'carry' || st === 'open')) {
        const left = Math.max(0, 1 - (sim.time - m.startedAt) / m.def.timeLimitSec);
        g.fillStyle(left < 0.3 ? color('point2') : color('cool'), 1).fillRect(x + 2, y + CHIP - 3, Math.round((CHIP - 4) * left), 1);
      }
    });
    if (leaving && !this.leaveBg && this.deck.chips[0]) {
      const c0 = this.deck.chips[0];
      g.fillStyle(0xffffff, 1).fillRect(c0.cx - CHIP / 2, c0.cy - CHIP / 2, CHIP, CHIP);
      g.lineStyle(2, gid.startsWith('leave') ? color('cool') : color('green_sh'), 1).strokeRect(c0.cx - CHIP / 2 + 0.5, c0.cy - CHIP / 2 + 0.5, CHIP - 1, CHIP - 1);
    }
    // 상태줄(칩 아래, control-dpad §2-2): 퇴근 단계·근태 점검·얼음·회의 중·길 안내
    let stageKey = '';
    if (sim.phase === 'leave') stageKey = sim.leaveStage === 'pack' ? 'event.leave.pack' : sim.leaveStage === 'gate' ? 'event.leave.gate' : sim.leaveStage === 'elevator' ? 'event.leave.elevator' : 'event.leave.name';
    else if (sim.hrCountdown !== null) stageKey = 'hud.seat_countdown';
    else if (sim.ceoState === 'tell' || sim.ceoState === 'freeze') stageKey = 'hud.ceo_freeze';
    else if (sim.guide && this.str.has('hud.guide_on')) stageKey = 'hud.guide_on';
    const stageStr = stageKey ? this.str.t(stageKey, { n: Math.ceil(sim.hrCountdown ?? 0) }) : '';
    setWrap(this.stageText, 0);
    setPixelText(this.stageText, stageStr);
    let stw = this.stageText.width;
    // T-204: 상태줄이 칸(46px)보다 길면 행동 버튼 라벨(같은 줄) 앞까지만 쓰고, 그래도 길면 두 줄로 접음('가방 챙기는 중'·'멈춤' 겹침)
    const right = this.deck.hand === 'right';
    if (stw > this.deck.status.w) {
      const act = sim.actionState();
      const al = act.labelKey && this.str.has(act.labelKey) ? this.str.t(act.labelKey) : '';
      setPixelText(this.measure, al);
      const half = al ? this.measure.width / 2 + 3 : -12;
      const avail = Math.max(this.deck.status.w, Math.floor(right ? this.deck.action.cx - half - 2 : LOGICAL_WIDTH - 2 - (this.deck.action.cx + half)));
      // 가방 챙기기는 바로 위 진행 패널에 같은 문구가 있으므로 넘치면 상태줄을 비움. 그 밖은 두 줄로 접음
      if (stw > avail && stageKey === 'event.leave.pack') { setPixelText(this.stageText, ''); stw = 0; }
      else if (stw > avail) { setWrap(this.stageText, avail); stw = this.stageText.width; }
    }
    const sx = stw > this.deck.status.w ? (right ? 2 : LOGICAL_WIDTH - 2 - stw) : this.deck.status.cx - stw / 2;
    placeText(this.stageText, Math.round(sx), Math.min(this.deck.status.y + 8, LOGICAL_HEIGHT - 1 - textBox(this.stageText).h / 2), 0, 0.5);

    if (sim.phase !== 'ended') this.drawPanel(t); else setPixelText(this.panelText, '');
    this.drawOffer();
    this.drawHint(dt);
    this.drawBorder(t, stage, dt);
  }

  /** 하단 진행 패널(미션 행동·가방 챙기기·게이트)이 보이는 상태인지(drawPanel의 show와 같은 조건) */
  private panelShown(): boolean {
    const sim = this.sim;
    if (sim.phase === 'ended') return false;
    if (sim.activityView()) return true;
    return sim.phase === 'leave' && (sim.leaveStage === 'pack' || sim.leaveStage === 'gate');
  }

  /**
   * T-385(BUG-081) 지금 보이는 하단 패널(진행 패널·공범 제안)의 윗변 y. 없으면 null.
   * 현재 sim 상태로 계산하므로 그리기 순서와 무관(가방 HUD가 이 값 위로 피함)
   */
  bottomPanelsTop(): number | null {
    // 공범 제안만 보일 때는 가방(조작대 바로 위)과 높이가 달라 겹치지 않음. 진행 패널과 함께면 제안까지 피함
    if (!this.panelShown()) return null;
    const top = LOGICAL_HEIGHT - deckBottomPx() - 22;
    return this.sim.offer && this.sim.phase === 'day' ? top - 26 : top;
  }

  /** 미션 행동·가방·게이트 진행 패널(하단 칩 바로 위) */
  private drawPanel(t: number): void {
    const sim = this.sim, g = this.g;
    const y0 = LOGICAL_HEIGHT - deckBottomPx() - 22, x0 = 6, w = LOGICAL_WIDTH - 12;
    let label = '';
    const bar = (v: number, col: number, band?: readonly [number, number], mark?: number) => {
      const bx = x0 + 4, bwid = w - 8, bY = y0 + 14;
      g.fillStyle(color('light'), 1).fillRect(bx, bY, bwid, 5);
      if (band) g.fillStyle(color('green'), 1).fillRect(bx + Math.round(bwid * band[0]), bY - 1, Math.max(1, Math.round(bwid * (band[1] - band[0]))), 7);
      g.fillStyle(col, 1).fillRect(bx, bY, Math.round(bwid * Math.min(1, Math.max(0, v))), 5);
      if (mark !== undefined) g.fillStyle(color('outline'), 1).fillRect(bx + Math.round(bwid * mark) - 1, bY - 2, 2, 9);
    };
    const v = sim.activityView();
    let show = true;
    if (v) {
      switch (v.kind) {
        case 'pour': label = this.str.t(v.paused ? 'event.coffee.paused' : 'event.coffee.name'); break;
        case 'restroom': label = this.str.t(v.restLeft > 0 ? 'event.restroom.inside' : 'event.restroom.leave_hint'); break;
        case 'nap': label = this.str.t(v.head > 0.7 && !v.headUp ? 'event.nap.head_warning' : v.headUp ? 'event.nap.head_up' : 'event.nap.name'); break;
        case 'shop': label = v.items >= v.itemsRequired ? this.str.t('event.shopping.checkout') : this.str.t('event.shopping.cart', { n: v.items, total: v.itemsRequired }); break;
        case 'snack': label = `${this.str.t(sim.activeMissionDef?.nameKey ?? 'event.snack.name')} ${v.bites}/${v.required}`; break;
        // T-145 새 방식
        case 'fetch': label = this.str.t(sim.activeMissionDef?.nameKey ?? 'event.parcel.name'); break;
        case 'remote_start': label = this.str.t(sim.activeMissionDef?.nameKey ?? 'event.print.name'); break;
        case 'grab': label = `${this.str.t(sim.activeMissionDef?.nameKey ?? 'event.print.name')} ${v.pages}/${v.pagesRequired}`; break;
        case 'queue': label = this.str.t(sim.activeMissionDef?.nameKey ?? 'event.cafe.name'); break;
      }
      if (v.kind === 'pour' && sim.activeMissionDef && sim.activeMissionDef.id !== 'coffee') label = this.str.t(sim.activeMissionDef.nameKey);
    } else if (sim.phase === 'leave' && sim.leaveStage === 'pack') label = this.str.t('event.leave.pack');
    else if (sim.phase === 'leave' && sim.leaveStage === 'gate') {
      const left = sim.content.leave.gate.maxAttempts - sim.gateAttempts;
      label = this.str.t('hud.gate_attempts_left', { n: left });
    } else show = false;
    setPixelText(this.panelText, show ? label : '');
    if (!show) return;
    g.fillStyle(0xffffff, 0.94).fillRect(x0, y0, w, 21);
    g.lineStyle(1, color('dark'), 1).strokeRect(x0 + 0.5, y0 + 0.5, w - 1, 20);
    placeText(this.panelText, x0 + 4, y0 + 6, 0, 0.5);
    if (v) {
      switch (v.kind) {
        case 'pour': bar(v.level / v.overflow, color('wood_sh'), [v.band[0] / v.overflow, v.band[1] / v.overflow]); break;
        case 'restroom': bar(v.restLeft > 0 ? 1 - v.restLeft / Math.max(1e-6, v.restSec) : v.bonusSec / v.bonusMax, v.restLeft > 0 ? color('cool') : color('point2')); break;
        case 'nap': bar(v.head, v.head >= v.threshold ? color('point2') : color('suit'), undefined, 1 - v.fatigue); break;
        case 'shop': bar(v.items >= v.itemsRequired ? v.checkout / v.checkoutSec : (v.items + v.cart) / v.itemsRequired, v.shopping ? color('suit') : color('green_sh')); break;
        case 'snack': bar(Math.min(1, v.sinceLast / (v.window[1] * 1.2)), v.sinceLast >= v.window[0] && v.sinceLast <= v.window[1] ? color('green') : color('mid'),
          [v.window[0] / (v.window[1] * 1.2), v.window[1] / (v.window[1] * 1.2)]); break;
        case 'fetch': bar(v.progress / v.total, v.paused ? color('green_sh') : color('suit')); break;
        case 'remote_start': bar(v.progress / v.total, color('suit')); break;
        case 'grab': bar(v.pages / v.pagesRequired, v.done ? color('green') : v.paused ? color('mid') : color('cool')); break;
        case 'queue': bar(v.progress / Math.max(0.01, v.total), v.stage === 'window' ? color('green') : v.stage === 'tell' ? color('point2') : v.paused ? color('green_sh') : color('suit')); break;
      }
    } else if (sim.leaveStage === 'pack') bar(sim.packProgress / sim.content.leave.packSec, color('green_sh'));
    else if (sim.leaveStage === 'gate') {
      const wnd = sim.gateWindow;
      const wc = sim.content.leave.gate.windowCenter ?? 0.5;
      bar(0, color('mid'), [wc - wnd / 2, wc + wnd / 2], sim.gateMarker);
      void t;
    }
  }

  /** 공범 제안 말풍선(INT-12): 칩 위에 고정 패널로 띄우고, 패널 탭 = 수락(HUD 입력) */
  private drawOffer(): void {
    const o = this.sim.offer;
    const show = !!o && this.sim.phase === 'day';
    this.offerText.setVisible(show);
    this.offerIcon?.setVisible(show);
    if (!show || !o) { this.offerBox = null; return; }
    setPixelText(this.offerText, this.str.t(o.textKey));
    const x0 = 6, w = LOGICAL_WIDTH - 12;
    const y0 = LOGICAL_HEIGHT - deckBottomPx() - 22 - 26;
    const g = this.g;
    g.fillStyle(0xffffff, 0.96).fillRect(x0, y0, w, 22);
    g.lineStyle(2, color('green_sh'), 1).strokeRect(x0 + 1, y0 + 1, w - 2, 20);
    this.offerIcon?.setPosition(x0 + 12, y0 + 11);
    placeText(this.offerText, x0 + 24, y0 + 11, 0, 0.5);
    // 남은 시간 막대(강제 제안이면 없음)
    if (Number.isFinite(o.left)) {
      const k = Math.max(0, o.left / (this.sim.content.accomplice?.offerSec ?? 2.5));
      g.fillStyle(color('green'), 1).fillRect(x0 + 3, y0 + 18, Math.round((w - 6) * k), 1);
    }
    this.offerBox = { x: x0, y: y0, w, h: 22 };
  }

  private drawHint(dt: number): void {
    if (this.hintLeft <= 0 && this.hintQueue.length > 0) {
      const key = this.hintQueue.shift()!;
      this.currentHint = key;
      setPixelText(this.hintText, this.str.t(key));
      this.hintLeft = 4.0;
    }
    // T-423 시험판: 자리 확인 중에는 안내 상자를 숨김(팀장 머리 위 '?'가 가려지지 않게). 숨긴 동안 남은 시간은 멈춤
    const hide = this.sim.seatProto?.view.check != null;
    if (this.hintLeft > 0 && !hide) this.hintLeft -= dt;
    const vis = this.hintLeft > 0 && this.sim.phase !== 'ended' && !hide;
    this.hintText.setVisible(vis);
    if (vis) {
      placeText(this.hintText, 10, topLinePx() + 6, 0, 0);
      fitPanel(this.hintBg, this.hintText, 4, 3);
    } else this.hintBg.setVisible(false);
  }

  private drawBorder(t: number, stage: BorderStage, dt: number): void {
    const b = this.border;
    b.clear();
    const key = `border_${stage}`;
    const o = overlay(key);
    const wpx = o.widthPx ?? 0;
    if (stage !== 'calm' && wpx > 0 && !(stage === 'danger' && this.suppressDangerBorder)) {
      const a = pulseAlpha(o, t);
      b.fillStyle(o.color, a);
      const top = HUD_TOP_PX, bot = LOGICAL_HEIGHT - deckBottomPx();
      b.fillRect(0, top, LOGICAL_WIDTH, wpx).fillRect(0, bot - wpx, LOGICAL_WIDTH, wpx);
      b.fillRect(0, top + wpx, wpx, bot - top - wpx * 2).fillRect(LOGICAL_WIDTH - wpx, top + wpx, wpx, bot - top - wpx * 2);
    }
    if (this.flash) {
      const f = this.flash;
      const cyc = f.on + f.off;
      const on = cyc <= 0 || (f.left % cyc) > f.off;
      if (on) b.fillStyle(f.color, f.alpha).fillRect(0, HUD_TOP_PX, LOGICAL_WIDTH, LOGICAL_HEIGHT - HUD_TOP_PX - deckBottomPx());
      f.left -= dt;
      if (f.left <= 0) this.flash = null;
    }
  }
}

function fmtClock(clockMin: number): string {
  const min = Math.floor(clockMin);
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/**
 * 미션 칩 한 줄 문구 '미션 이름 · 변형 라벨'(T-152 S-04): 시설 미션(화장실 피신·시설 목적지 relocate)은 facilityLabelKey를 먼저 쓴다.
 * 판정·비용·보상은 같고 문구만 다름
 */
export function missionChipLabel(str: Strings, def: MissionDef): string {
  // BUG-079: 마감 시각 변형 라벨 '{time}까지' = 생성기가 조건 args에 채운 시각(before_clock)
  const time = def.modifiers?.find((m) => m.condition?.id === 'before_clock')?.condition?.args?.['time'];
  const vars = typeof time === 'string' ? { time } : undefined;
  const labels = (def.modifierLabels ?? [])
    .map((l) => (def.facilityMission && l.facilityLabelKey ? l.facilityLabelKey : l.labelKey))
    .filter((k): k is string => !!k && str.has(k)).map((k) => str.t(k, vars));
  return [str.t(def.nameKey), ...labels].join(' · ');
}
