/**
 * T-445 '쉬운 판' 시험판: 화면 위에 '지금 할 일' 한 줄을 늘 띄움. 긴 설명 상자는 끔(표시만, 판에 영향 없음). 출시 빌드에는 등록되지 않아 빠진다.
 */
import type Phaser from 'phaser';
import { protoHooks } from '../core/day/protoHooks';
import type { DaySim } from '../core';
import { color } from '../render/palette';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';

const DO: Readonly<Record<string, string>> = {
  coffee: '커피 아이콘을 톡!\n탕비실로 걸어가요', snack: '과자 아이콘을 톡!\n자리에서 몰래 먹어요', restroom: '변기 아이콘을 톡!\n화장실로 걸어가요',
  nap: '낮잠 아이콘을 톡!\n회의실로 걸어가요', shopping: '쇼핑 아이콘을 톡!\n자리에서 몰래 사요',
};

export function guideLine(sim: DaySim): string {
  if (sim.phase === 'leave') {
    if (sim.leaveStage === 'pack') return sim.playerAtSeat ? '퇴근 시간!\n가방 싸는 중' : '퇴근 시간! 자리에서\n가방을 챙겨요';
    if (sim.leaveStage === 'walk') return '위쪽 출구로 가요!';
    return sim.leaveStage === 'gate' ? '초록 칸에서 톡!' : '칼퇴까지 조금만!';
  }
  if (sim.phase !== 'day') return '';
  if (sim.floor.npcs.some((n) => n.gazeMultiplier > 0 && ['seeing', 'turning'].includes(sim.floor.threatOfNpc(n) as string)) && !sim.playerAtSeat) return '돌아본다!\n톡 해서 멈춰요';
  const left = sim.missions.find((m) => m.state !== 'done' && m.state !== 'failed');
  if (left) {
    if (left.state === 'locked') return '곧 할 일이 열려요';
    if (left.state === 'open' && sim.floor.player.mode !== 'moving') return DO[left.def.id] ?? '할 일 아이콘을 톡!';
    return '들키지 않게 끝내요';
  }
  if (!sim.playerAtSeat) return '잘했어요!\n이제 내 자리로 돌아가요';
  return '자리에서 일하며\n퇴근 시간을 기다려요';
}

export class SimpleProtoFx {
  private readonly text: UIText;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private last = '';
  constructor(s: Phaser.Scene, private readonly sim: DaySim, private readonly y: number) {
    this.text = addPixelText(s, 0, 0, '', { role: 'body', color: color('outline') }).setScrollFactor(0).setDepth(9986);
    this.bg = s.add.rectangle(0, 0, 1, 1, 0xffffff, 0.96).setScrollFactor(0).setDepth(9985).setStrokeStyle(1, color('cool')).setVisible(false);
    setWrap(this.text, 138);
  }
  update(): void {
    const t = guideLine(this.sim);
    if (t === this.last) return;
    this.last = t;
    setPixelText(this.text, t);
    this.text.setVisible(t !== '');
    placeText(this.text, 10, this.y + 3, 0, 0);
    fitPanel(this.bg, this.text, 5, 3);
  }
}

export function enableSimpleProtoFx(): void {
  protoHooks.guideFx = (s: Phaser.Scene, sim: DaySim, y: number) => new SimpleProtoFx(s, sim, y);
}
