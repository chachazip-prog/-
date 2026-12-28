/**
 * T-464(D-299) 첫날 조작 연습: 읽지 않고 해 보면서 배움(이동 → 숨기 → 할 일 → 자리). 한 번에 한 가지, 손가락이 누를 곳을 가리킴.
 * 연습 중에는 들키거나 폭발하지 않고(DaySim.lesson) 할 일이 열려 있는 동안 시계가 멈춤. 언제든 건너뛰기. 한 번 끝내면 다시 안 나옴
 */
import Phaser from 'phaser';
import { HUD_TOP_PX, LOGICAL_WIDTH } from '../config/display';
import type { DaySim } from '../core';
import { danger } from '../core/day/hideDanger';
import { getPlatform, type StorageAdapter } from '../platform';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { addPixelText, fitPanel, placeText, setPixelText, type UIText } from '../ui/pixelText';
import { thumbViews, type RageMeter, type Thumb, type ThumbBar } from './thumbFx';

const KEY = 'mt.lesson.v1';
let done = true;
export async function loadLesson(s: StorageAdapter): Promise<void> { try { done = (await s.getItem(KEY)) === '1'; } catch { done = true; } }
export function lessonWanted(day: number): boolean { return day === 1 && !done; }

type Step = 'move' | 'safe' | 'task' | 'seat' | 'end' | 'off';

export class LessonFx {
  private step: Step = 'move';
  private t = 0;
  private hold = 0;
  private readonly text: UIText;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly skipT: UIText;
  private readonly skipB: Phaser.GameObjects.Rectangle;
  private readonly finger: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Graphics;

  constructor(s: Phaser.Scene, private readonly sim: DaySim, private readonly bar: ThumbBar, private readonly rage: RageMeter,
    private readonly bottom: number, private readonly toScreen: (tx: number, ty: number) => { x: number; y: number }) {
    sim.lesson = true;
    const fix = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, d: number): T => { o.setScrollFactor(0); o.setDepth(10050 + d); return o; };
    this.ring = fix(s.add.graphics(), 0);
    this.bg = fix(s.add.rectangle(0, 0, 1, 1, color('outline'), 0.92), 1);
    this.text = fix(addPixelText(s, 0, 0, '', { role: 'body', color: 0xffffff, align: 'center' }), 2);
    this.skipB = fix(s.add.rectangle(0, 0, 1, 1, 0xffffff, 0.9).setStrokeStyle(1, color('mid')), 1);
    this.skipT = fix(addPixelText(s, 0, 0, '건너뛰기', { role: 'label', color: color('dark') }), 2);
    placeText(this.skipT, LOGICAL_WIDTH - 8, HUD_TOP_PX + 9, 1, 0);
    fitPanel(this.skipB, this.skipT, 4, 4);
    this.finger = fix(s.add.image(0, 0, ATLAS_KEY, 'ui/finger').setOrigin(0.3, 0), 3);
  }

  get active(): boolean { return this.step !== 'off'; }
  /** 이 단계에서 빛나게 할 버튼(null = 평소대로) */
  get only(): Thumb | 'none' | null {
    if (this.step === 'move' || this.step === 'safe') return 'none';
    if (this.step === 'task') return this.risk ? 'hide' : this.sim.floor.player.mode === 'moving' ? null : 'task';
    return this.step === 'seat' ? 'seat' : null;
  }
  private get risk(): boolean { const s = this.sim; return !s.playerAtSeat && danger(s) && !(s.onCoverSpot && s.floor.playerStill); }

  /** 건너뛰기를 눌렀나 */
  tap(x: number, y: number): boolean {
    if (!this.active || !this.skipB.getBounds().contains(x, y)) return false;
    this.finish();
    return true;
  }

  private go(s: Step): void { this.step = s; this.hold = 0; }
  private finish(): void {
    this.go('off');
    this.sim.lesson = false;
    done = true;
    void getPlatform().storage.setItem(KEY, '1').catch(() => null);
    for (const o of [this.text, this.bg, this.skipT, this.skipB, this.finger, this.ring]) o.setVisible(false);
  }

  update(dt: number, ready: boolean): void {
    if (!this.active) return;
    const s = this.sim, all = [this.text, this.bg, this.skipT, this.skipB, this.finger, this.ring];
    if (!ready || s.phase === 'intro') { for (const o of all) o.setVisible(false); return; }
    if (s.phase !== 'day') { this.finish(); return; }
    this.t += dt; this.hold += dt;
    const first = s.missions[0], hidden = s.onCoverSpot && s.floor.playerStill;
    let line = '', at: { x: number; y: number } | null = null;
    switch (this.step) {
      case 'move': {
        const p = s.floor.player.tile, c = [...s.content.coverSpots].sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]!;
        line = s.floor.player.mode === 'moving' ? '걸어가요' : '초록 칸을 톡!';
        at = this.toScreen(c.x, c.y);
        if (hidden) this.go('safe');
        break;
      }
      case 'safe':
        line = '초록 칸은 안전해요';
        if (this.hold > 1.8 && !danger(s)) this.go('task');
        break;
      case 'task':
        if (!first || first.state === 'done' || first.state === 'failed') { this.go('seat'); break; }
        if (first.state === 'carry') { this.go('seat'); break; }
        if (s.activity) line = '';
        else if (this.risk) { line = '빨간 시야다! 숨어요'; at = this.bar.center('hide'); }
        else if (hidden && danger(s)) line = '지나갈 때까지 쉿!';
        else if (s.floor.player.mode === 'moving') line = '빨간 시야만 피해요';
        else if (first.state === 'open') { line = `이제 ${thumbViews(s).task.label}!`; at = this.bar.center('task'); }
        break;
      case 'seat':
        line = s.playerAtSeat ? '' : `오래 비우면 ${s.rageBoss === 'senior' ? '선배가' : '팀장님이'} 화나요`;
        at = s.floor.player.mode === 'moving' ? null : this.bar.center('seat');
        if (s.playerAtSeat && s.floor.playerStill) this.go('end');
        break;
      case 'end':
        line = '잘했어요! 이제 혼자서!';
        if (this.hold > 2) this.finish();
        break;
      default:
    }
    if (!this.active) return;
    setPixelText(this.text, line);
    this.text.setVisible(line !== ''); this.skipT.setVisible(true); this.skipB.setVisible(true);
    placeText(this.text, LOGICAL_WIDTH / 2, this.bottom - 42, 0.5, 1);
    fitPanel(this.bg, this.text, 7, 6);
    this.finger.setVisible(!!at);
    const g = this.ring.clear().setVisible(true), k = (this.t * 1.6) % 1;
    if (at) {
      const push = Math.round(Math.abs(Math.sin(this.t * 5)) * 4);
      this.finger.setPosition(Math.round(at.x), Math.round(at.y) + push + 5);
      g.lineStyle(2, color('point2'), 1 - k).strokeCircle(at.x, at.y, 5 + k * 13);
    }
    if (this.step === 'seat') { const c = this.rage.center; g.lineStyle(2, color('point2'), Math.floor(this.t * 5) % 2 ? 1 : 0.3).strokeRect(c.x - 18, c.y - 18, 36, 45); }
  }
}
