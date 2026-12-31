/**
 * T-443 '한 건만 더' 시험판(?proto=more) 화면: [퇴근 준비]·[한 건 더] 버튼, 쌓인 추가분, 빨리 감기. 규칙은 core/day/moreProto.ts
 * 표시·입력만. 빨리 감기는 판 진행 호출 배율이라 결과가 달라지지 않음(고정 스텝). 출시 빌드에는 등록되지 않아 빠진다.
 */
import type Phaser from 'phaser';
import { audio } from '../audio/audio';
import { LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import { protoHooks } from '../core/day/protoHooks';
import type { DayEvent, DaySim } from '../core';
import { getPlatform } from '../platform';
import { color } from '../render/palette';
import { reduceFxNow, vibrate } from '../state/fxSettings';
import { UiButton } from '../ui/button';
import { addPixelText, fitPanel, placeText, setPixelText, type UIText } from '../ui/pixelText';

export interface MoreFxHost {
  /** 버튼 아랫변(하단 줄·주섬주섬 가방 위) */
  readonly bottomY: number;
  hint(key: string): void;
  toast(text: string): void;
  /** 이동 미리보기 */
  preview(): void;
  topY(): number | null;
}

const H = 28, D = 9985, HINT_KEY = 'mt.more.hint';
const mult = (m: number) => (Number.isInteger(m) ? `${m}.0` : String(m));

export class MoreProtoFx {
  private readonly prep: UiButton;
  private readonly go: UiButton;
  private readonly tag: UIText;
  private readonly tagBg: Phaser.GameObjects.Rectangle;
  private blink = 0;
  private bump = 0;
  /** 빨리 감기를 톡으로 멈춤. 버튼을 다시 누르면 이어짐 */
  private paused = false;
  private texts = ['', ''];

  constructor(s: Phaser.Scene, private readonly sim: DaySim, private readonly h: MoreFxHost) {
    const y = h.bottomY - H;
    this.prep = new UiButton(s, 4, y, 80, H, '', { depth: D, style: 'normal', role: 'label' }).setVisible(false);
    this.go = new UiButton(s, 88, y, 88, H, '', { depth: D, style: 'normal', role: 'label' }).setVisible(false);
    this.tagBg = s.add.rectangle(0, 0, 1, 1, 0xffffff, 0.95).setScrollFactor(0).setDepth(9000).setStrokeStyle(1, color('point2')).setVisible(false);
    this.tag = addPixelText(s, 0, 0, '', { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(9001).setVisible(false);
  }

  /** 버튼이 떠 있으면 그 윗변(상황 버튼이 위로 피함) */
  get top(): number | null { return this.prep.bg.visible || this.go.bg.visible ? this.h.bottomY - H : null; }

  /** 판 진행 배율 */
  get speed(): number { return !this.paused && this.sim.moreFastOk ? this.sim.more!.def.fastForward : 1; }

  onEvent(e: DayEvent): void {
    if (e.type !== 'more') return;
    const str = getStrings();
    switch (e.stage) {
      case 'open': {
        audio.sfx('sfx_pop'); vibrate('tickMedium'); this.blink = 0.9;
        const st = getPlatform().storage;
        void st.getItem(HINT_KEY).then((v) => { if (!v) { this.h.hint('proto.more.hint'); void st.setItem(HINT_KEY, '1'); } }).catch(() => null);
        break;
      }
      case 'target': this.blink = 0.9; audio.sfx('sfx_tap', 0.6); break;
      case 'short': this.h.toast(str.t('proto.more.short')); break;
      case 'done': this.bump = 0.5; audio.sfx('sfx_mission_complete'); break;
      default: break;
    }
  }

  /** true = 버튼이 톡을 받음(이동 정지로 치지 않음) */
  tap(x: number, y: number): boolean {
    const m = this.sim.more!;
    if (this.go.contains(x, y)) { audio.sfx('sfx_tap'); if (this.sim.moreGo()) { vibrate('softMedium'); this.h.preview(); } return true; }
    if (this.prep.contains(x, y)) {
      audio.sfx('sfx_tap');
      if (m.state === 'prep') this.paused = !this.paused;
      else if (m.goPrep()) { this.paused = false; if (!this.sim.playerAtSeat && this.sim.tapChip('seat')) this.h.preview(); }
      return true;
    }
    // 빨리 감는 중 아무 데나 톡 = 1배로(그 톡은 평소대로 처리)
    if (this.speed > 1) this.paused = true;
    return false;
  }

  update(dt: number): void {
    const m = this.sim.more!, str = getStrings(), st = m.state, t = m.target();
    this.blink = Math.max(0, this.blink - dt); this.bump = Math.max(0, this.bump - dt);
    const n = m.pending, nx = m.next;
    const base = this.sim.content.protoSeat?.barSec ?? 0, cut = Math.min(nx.barSub, Math.max(0, base - m.def.minBarSec));
    const a = st === 'prep' ? str.t(this.speed > 1 ? 'proto.more.fast_on' : 'proto.more.fast') : `${str.t('proto.more.prep')}${n > 0 ? `\n${str.t('proto.more.prep_n', { n })}` : ''}`;
    const b = `${str.t('proto.more.more')}\n${str.t(cut > 0 ? 'proto.more.cond' : 'proto.more.cond0', { m: mult(nx.mul), s: cut })}`;
    if (a !== this.texts[0]) { this.prep.setText(a); this.texts[0] = a; }
    if (b !== this.texts[1]) { this.go.setText(b); this.texts[1] = b; }
    this.prep.setVisible(st === 'choose' || st === 'prep').setEnabled(st === 'choose' || st === 'prep');
    this.go.setVisible(t !== null).setEnabled(t !== null);
    const on = this.blink > 0 && (reduceFxNow() || Math.floor(this.blink * 8) % 2 === 0);
    this.go.bg.setFillStyle(on ? color('point2') : 0xffffff, 1);
    const show = n > 0 && this.sim.phase !== 'ended';
    this.tag.setVisible(show); this.tagBg.setVisible(show);
    if (show) {
      setPixelText(this.tag, str.t('proto.more.pending', { n }));
      const y = Math.max(34, Math.ceil(this.h.topY() ?? 0) + 9) - (this.bump > 0 && !reduceFxNow() ? 2 : 0);
      placeText(this.tag, LOGICAL_WIDTH - 24, y, 1, 0.5);
      fitPanel(this.tagBg, this.tag, 3, 2);
    }
  }
}

/** 시험판 등록(main.ts ?proto=more 분기에서만) */
export function enableMoreProtoFx(): void {
  protoHooks.moreFx = ((s: Phaser.Scene, sim: DaySim, h: MoreFxHost) => new MoreProtoFx(s, sim, h)) as unknown as (...a: never[]) => unknown;
}
