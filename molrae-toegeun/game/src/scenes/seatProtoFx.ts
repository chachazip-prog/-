/**
 * T-423(REQ-052·D-273) 시험판 '빈자리 들키기' 표시·소리. ?proto=seat 판(content.protoSeat)만 GameScene이 만든다(판정은 core/day/seatProto.ts).
 * 그림(T-424, art/style-guide.md §28): ui/jacket_on_chair_0·_1(16×16, 원점 0.5·1, 의자 자리), anim ui/jacket_on_chair_low(3fps, 30% 이하),
 * ui/seat_bar_frame(20×4, 채움 (x+1, y+1) 너비 round(18×비율) 높이 2, 평소 cool·30% 이하 point2), ui/jacket_icon(8×8), ui/monitor_sheet(8×4, 책상 왼쪽 위 +4,+2).
 * '?'는 fx/huh anim(12×12, 원점 0.5·1). 시트에 키가 없으면 단색 사각형으로 대체하고, 키가 생기면 자동으로 그림을 쓴다. 새 소리 파일 없음(기존 키만).
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import type { DaySim, DayEvent, PatrolNpc } from '../core';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { spriteLift } from '../render/charMetrics';
import { TILE } from '../render/tilemap';
import { HUD_TOP_PX, LOGICAL_WIDTH, LOGICAL_HEIGHT, deckBottomPx } from '../config/display';
import { addPixelText, fitPanel, placeText, setPixelText, type UIText } from '../ui/pixelText';
import { prologueOf } from '../content/prologue';
import { getDataTables } from '../data/loader';
import { protoHooks } from '../core/day/protoHooks';

export interface SeatFxHost {
  readonly offsetX: number;
  sprite(n: PatrolNpc): Phaser.GameObjects.Sprite | undefined;
  say(n: PatrolNpc | undefined, text: string, sec: number): void;
  me(text: string, sec: number): void;
  toast(text: string): void;
  hint(key: string): void;
  /** 상단에 떠 있는 안내 상자 등의 아래 변(화면 px). 없으면 null */
  topY(): number | null;
}

const OVERHEAD = 5000;
const HEAD_DY = 21;
const BAR_W = 20, BAR_H = 4;

const sfx = (k: string | undefined, v?: number) => { if (k && audio.knows(k)) audio.sfx(k, v); };

export class SeatProtoFx {
  private readonly has: (f: string) => boolean;
  private jacket: Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle;
  private barFrame: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  private barFill: Phaser.GameObjects.Rectangle;
  private icon: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  private monitor: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  private huh: Phaser.GameObjects.Sprite | null = null;
  private bannerBg: Phaser.GameObjects.Rectangle;
  private banner: UIText;
  private seatArrow: Phaser.GameObjects.Image;
  private seatArrowIcon: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  private age = 0;
  private jacketLow = false;
  private hintShown = false;
  /** T-441 손맛 1단계가 켜진 판: 재킷·막대 깜빡임, 저음 경고, 들킴 소리·흔들림을 retryProtoFx가 대신함 */
  feel = false;
  hideJacket(): void { this.jacket.setVisible(false); }

  constructor(private readonly s: Phaser.Scene, private readonly sim: DaySim, private readonly h: SeatFxHost) {
    const tex = s.textures.exists(ATLAS_KEY) ? s.textures.get(ATLAS_KEY) : null;
    this.has = (f) => !!tex && tex.has(f);
    const seat = sim.content.playerSeat;
    const cx = h.offsetX + seat.x * TILE + TILE / 2, bottom = (seat.y + 1) * TILE;
    // 의자 위 재킷(자리를 비운 동안만). 깊이 = 의자(바닥 y) + 0.01
    this.jacket = this.has('ui/jacket_on_chair_0')
      ? s.add.sprite(cx, bottom, ATLAS_KEY, 'ui/jacket_on_chair_0').setOrigin(0.5, 1)
      : s.add.rectangle(cx, bottom - 5, 10, 7, color('cool')).setOrigin(0.5, 1).setStrokeStyle(1, color('outline'));
    this.jacket.setDepth(bottom + 0.01).setVisible(false);
    // 자리 위 막대 + 재킷 아이콘(머리 위 높이, 표식보다 아래)
    const by = bottom - 34, bx = cx - BAR_W / 2 + 4;
    this.barFrame = this.has('ui/seat_bar_frame')
      ? s.add.image(bx, by, ATLAS_KEY, 'ui/seat_bar_frame').setOrigin(0, 0)
      : s.add.rectangle(bx, by, BAR_W, BAR_H, 0xffffff).setOrigin(0, 0).setStrokeStyle(1, color('outline'));
    this.barFrame.setDepth(OVERHEAD - 3);
    this.barFill = s.add.rectangle(bx + 1, by + 1, 18, 2, color('cool')).setOrigin(0, 0).setDepth(OVERHEAD - 2);
    this.icon = this.has('ui/jacket_icon')
      ? s.add.image(bx - 6, by + 2, ATLAS_KEY, 'ui/jacket_icon')
      : s.add.rectangle(bx - 6, by + 2, 6, 6, color('cool')).setStrokeStyle(1, color('outline'));
    this.icon.setDepth(OVERHEAD - 2);
    // 미끼(모니터 표 화면): 내 책상(자리 위 칸) 왼쪽 위 (+4, +2), 깊이 = 책상 + 0.01
    const dx = h.offsetX + seat.x * TILE, dy = (seat.y - 1) * TILE;
    this.monitor = this.has('ui/monitor_sheet')
      ? s.add.image(dx + 4, dy + 2, ATLAS_KEY, 'ui/monitor_sheet').setOrigin(0, 0)
      : s.add.rectangle(dx + 4, dy + 2, 8, 4, color('green_sh')).setOrigin(0, 0);
    this.monitor.setDepth(seat.y * TILE + 0.01).setVisible(false);
    // 상단 경고 배너(자리 확인 중) + 내 자리 방향 화살표(자리가 화면 밖일 때)
    this.bannerBg = s.add.rectangle(0, 0, 1, 1, 0xffffff, 0.95).setScrollFactor(0).setDepth(11002).setStrokeStyle(1, color('point')).setVisible(false);
    this.banner = addPixelText(s, 0, 0, '', { role: 'label', color: color('point'), align: 'center' }).setScrollFactor(0).setDepth(11003).setVisible(false);
    this.seatArrow = s.add.image(0, 0, ATLAS_KEY, this.has('ui/edge_down') ? 'ui/edge_down' : '__WHITE').setScrollFactor(0).setDepth(9001).setTint(color('cool')).setVisible(false);
    // 미션 화살표(흰·빨강)와 구별: 내 자리 화살표는 cool 색 + 재킷 아이콘
    this.seatArrowIcon = (this.has('ui/jacket_icon') ? s.add.image(0, 0, ATLAS_KEY, 'ui/jacket_icon') : s.add.rectangle(0, 0, 6, 6, color('cool')).setStrokeStyle(1, color('outline')))
      .setScrollFactor(0).setDepth(9001).setVisible(false);
  }

  onEvent(e: DayEvent): void {
    if (e.type === 'phase' && e.phase === 'day' && !this.hintShown) {
      this.hintShown = true;
      // T-438: 재킷 설명은 지도 프롤로그 설명 줄(prol.jacket)이 대신함
      if (!prologueOf(getDataTables()) && getStrings().has('proto.seat.intro')) this.h.hint('proto.seat.intro');
      // T-428 '내 자리' 칩 안내
      if (this.sim.floor.tm?.seatChip) this.h.hint('tap.seat_chip');
      return;
    }
    if (e.type !== 'seat') return;
    const d = this.sim.content.protoSeat!, str = getStrings();
    const npc = e.npc ? this.sim.floor.findNpc((n) => n.def.id === e.npc) : undefined;
    switch (e.stage) {
      case 'low':
        // 기존 경고음(데이터 lowSfx) 2틱
        if (!this.feel) {
          sfx(d.lowSfx, 0.7);
          this.s.time.delayedCall(180, () => sfx(d.lowSfx, 0.7));
        }
        this.h.toast(str.t('proto.seat.low'));
        break;
      case 'empty': break;
      case 'refill': sfx('sfx_pop', 0.5); break;
      case 'lure':
        sfx('sfx_tap');
        this.h.toast(str.t('proto.seat.lure_on', { n: d.lure.addSec }));
        break;
      case 'notice':
        sfx(d.check.noticeSfx);
        this.huhOn(npc);
        if (npc) this.h.say(npc, str.t('proto.seat.huh'), d.check.noticeSec + 0.6);
        break;
      case 'stand': sfx(d.check.standSfx); break;
      case 'recall':
        sfx(d.check.safeSfx);
        this.huh?.destroy(); this.huh = null;
        if (npc) this.h.say(npc, str.t('proto.seat.recall_lead'), 1.6);
        this.h.me(str.t('proto.seat.recall'), 1.6);
        break;
      case 'safe':
        sfx(d.check.safeSfx);
        if (npc) this.h.say(npc, str.t('proto.seat.safe_lead'), 1.6);
        this.s.time.delayedCall(350, () => this.h.me(str.t('proto.seat.safe'), 1.4));
        break;
      case 'caught':
        if (!this.feel) sfx(d.check.emptySfx);
        if (npc) this.h.say(npc, str.t('proto.seat.empty_lead'), 1.8);
        this.h.toast(str.t('proto.seat.empty', { n: Math.round((e.gain ?? 0) * 100) }));
        if (!this.feel) this.s.cameras.main.shake(180, 0.004);
        break;
      case 'cancel': case 'seated': break;
    }
  }

  private huhOn(npc: PatrolNpc | undefined): void {
    this.huh?.destroy(); this.huh = null;
    if (!npc) return;
    const frame = this.has('fx/huh_1') ? 'fx/huh_1' : this.has('fx/huh_0') ? 'fx/huh_0' : 'ui/suspect';
    this.huh = this.s.add.sprite(0, 0, ATLAS_KEY, frame).setOrigin(0.5, 1).setDepth(OVERHEAD + 4.5);
    if (this.s.anims.exists('fx/huh')) this.huh.play({ key: 'fx/huh', repeat: -1 });
  }

  /** BGM·테두리 단계 입력: 자리 확인 중 = danger(추격), 자리 비움 + 막대 30% 이하 = alert(긴장 스템) */
  get stageBoost(): { chase: boolean; alert: boolean } {
    const v = this.sim.seatProto?.view;
    if (!v || this.sim.phase !== 'day') return { chase: false, alert: false };
    return { chase: v.check !== null && v.check.stage !== 'back', alert: v.away && v.low };
  }

  update(dt: number): void {
    const sp = this.sim.seatProto;
    if (!sp) return;
    this.age += dt;
    const v = sp.view, day = this.sim.phase === 'day', str = getStrings();
    const blinkNow = Math.floor(this.age * 6) % 2 === 0, blinkOn = blinkNow || this.feel;
    // 의자 위 재킷: 자리를 비운 근무 구간에만. 30% 이하 = low 애니(없으면 깜빡임), 0 = 반투명
    const showJ = day && v.away;
    this.jacket.setVisible(showJ);
    if (showJ) {
      if (this.jacket instanceof Phaser.GameObjects.Sprite) {
        const lowAnim = v.low && this.s.anims.exists('ui/jacket_on_chair_low');
        if (lowAnim && !this.jacketLow) this.jacket.play('ui/jacket_on_chair_low');
        if (!lowAnim && this.jacketLow) { this.jacket.stop(); this.jacket.setFrame('ui/jacket_on_chair_0'); }
        this.jacketLow = lowAnim;
        if (v.low && !lowAnim) this.jacket.setFrame(blinkOn && this.has('ui/jacket_on_chair_1') ? 'ui/jacket_on_chair_1' : 'ui/jacket_on_chair_0');
      } else (this.jacket as Phaser.GameObjects.Rectangle).setFillStyle(v.low ? color('point2') : color('cool'));
      this.jacket.setAlpha(v.bar <= 0 ? (blinkOn ? 0.35 : 0.7) : v.low && !(this.jacket instanceof Phaser.GameObjects.Sprite) ? (blinkOn ? 1 : 0.4) : 1);
    }
    // 자리 위 막대(근무 구간)
    const showBar = day;
    const low = v.low;
    this.barFrame.setVisible(showBar); this.icon.setVisible(showBar);
    this.barFill.setVisible(showBar && v.bar > 0 && !(low && v.away && !blinkOn));
    if (showBar) {
      this.barFill.width = Math.max(0, Math.round(18 * Math.min(1, v.ratio)));
      this.barFill.setFillStyle(v.lureActive ? color('green_sh') : low ? color('point2') : color('cool'));
      this.icon.setAlpha(low && v.away && !blinkOn ? 0.4 : 1);
    }
    this.monitor.setVisible(day && v.lureActive);
    // '?' 위치(팀장 머리 위). 예고가 끝나면 제거
    const ck = v.check;
    if (this.huh) {
      const s = ck && ck.stage === 'notice' ? this.h.sprite(ck.npc) : undefined;
      if (!s) { this.huh.destroy(); this.huh = null; }
      else this.huh.setPosition(s.x + 9, Math.round(s.y - HEAD_DY - spriteLift(s) + 4));
    }
    // 상단 배너: 자리 확인(예고·걷기) 중
    const coming = day && ck !== null && ck.stage !== 'back';
    this.bannerBg.setVisible(coming); this.banner.setVisible(coming);
    if (coming) {
      setPixelText(this.banner, str.t('proto.seat.coming'));
      // 화면 아래(조작대 바로 위): 위쪽은 안내 상자·팀장 머리 위 '?'와 겹침
      placeText(this.banner, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT - deckBottomPx() - 10, 0.5, 0.5);
      fitPanel(this.bannerBg, this.banner, 4, 2);
      this.bannerBg.setStrokeStyle(1, blinkOn ? color('point') : color('dark'));
    }
    // 내 자리가 화면 밖이면(자리 비움 + 막대 30% 이하 또는 확인 중) 자리 방향 화살표
    const cam = this.s.cameras.main, fc = this.sim.floor.camera;
    const seat = this.sim.content.playerSeat;
    const cy = seat.y + 0.5, sx = this.h.offsetX + (seat.x + 0.5) * TILE;
    const above = !!fc && cy < fc.visibleTop, below = !!fc && cy > fc.visibleBottom;
    const wantArrow = day && v.away && (above || below) && (low || coming);
    this.seatArrow.setVisible(wantArrow && (!coming || blinkOn)); this.seatArrowIcon.setVisible(wantArrow);
    if (wantArrow) {
      const ax = Math.round(Phaser.Math.Clamp(sx - cam.scrollX, 12, LOGICAL_WIDTH - 22));
      const ay = above ? Math.max(HUD_TOP_PX, this.h.topY() ?? 0) + 10 : LOGICAL_HEIGHT - deckBottomPx() - (coming ? 30 : 12);
      this.seatArrow.setAngle(above ? 180 : 0).setPosition(ax, ay);
      this.seatArrowIcon.setPosition(ax + 10, ay);
    }
  }

  destroy(): void {
    for (const o of [this.jacket, this.barFrame, this.barFill, this.icon, this.monitor, this.bannerBg, this.banner, this.seatArrow, this.seatArrowIcon, this.huh]) o?.destroy();
  }
}

/** 시험판 표시 등록(main.ts ?proto=seat 분기에서만) */
export function enableSeatProtoFx(): void {
  protoHooks.seatFx = ((s: Phaser.Scene, sim: DaySim, h: SeatFxHost) => new SeatProtoFx(s, sim, h)) as unknown as (...a: never[]) => unknown;
}
