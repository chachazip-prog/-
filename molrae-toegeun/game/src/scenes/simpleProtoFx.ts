/**
 * T-445·T-446 '쉬운 판' 시험판: 맨 아래 줄 빈자리에 '지금 할 일' 한 줄을 늘 띄움(사무실 화면 밖이라 말풍선과 겹치지 않음). 긴 설명 상자는 끔.
 * 표시만, 판에 영향 없음. 출시 빌드에는 등록되지 않아 빠진다.
 */
import type Phaser from 'phaser';
import { protoHooks } from '../core/day/protoHooks';
import type { DaySim } from '../core';
import { color } from '../render/palette';
import type { DeckLayout } from '../ui/deckLayout';
import { addPixelText, placeText, setPixelText, type UIText } from '../ui/pixelText';

const DO: Readonly<Record<string, string>> = {
  coffee: '커피 아이콘을 톡!', snack: '과자 아이콘을 톡!', restroom: '변기 아이콘을 톡!', nap: '낮잠 아이콘을 톡!', shopping: '쇼핑 아이콘을 톡!',
};

export function guideLine(sim: DaySim): string {
  // 가방 싸기·게이트는 이 자리에 원래 조작 안내가 나옴
  if (sim.phase === 'leave') return sim.leaveStage === 'walk' ? '위쪽 출구로!' : '';
  if (sim.phase !== 'day') return '';
  const n = sim.missions.length, k = sim.missions.filter((m) => m.state === 'done' || m.state === 'failed').length, left = sim.missions[k] && sim.missions.find((m) => m.state !== 'done' && m.state !== 'failed');
  if (left) {
    const head = `할 일 ${k + 1}/${n}\n`;
    if (left.state === 'locked') return `${head}곧 열려요`;
    if (left.state === 'open' && sim.floor.player.mode !== 'moving') return head + (DO[left.def.id] ?? '아이콘을 톡!');
    return `${head}${left.state === 'carry' ? '자리로 돌아가요' : '돌아보면 톡! 멈춤'}`;
  }
  if (!sim.playerAtSeat) return '할 일 끝!\n내 자리로 가요';
  return sim.chainRushing ? '할 일 끝!\n퇴근까지 빨리 감기' : '업무 막대를\n마저 채워요';
}

export class SimpleProtoFx {
  private readonly text: UIText;
  private readonly head: UIText;
  private last = '';
  constructor(s: Phaser.Scene, private readonly sim: DaySim, private readonly deck: DeckLayout) {
    const mk = (c: string) => addPixelText(s, 0, 0, '', { role: 'label', color: color(c) }).setScrollFactor(0).setDepth(10001);
    this.head = mk('cool_sh'); this.text = mk('outline');
  }
  /** busy = 같은 자리에 조작 안내가 떠 있음 */
  update(busy: boolean): void {
    const t = guideLine(this.sim), { status } = this.deck;
    this.text.setVisible(t !== '' && !busy); this.head.setVisible(t.includes('\n') && !busy);
    if (t === this.last) return;
    this.last = t;
    const two = t.split('\n'), x = this.sim.phase === 'leave' ? 102 : status.x + 3;
    setPixelText(this.text, two[1] ?? two[0]!);
    setPixelText(this.head, two[1] ? two[0]! : '');
    placeText(this.text, x, two[1] ? status.cy + 2 : status.cy, 0, two[1] ? 0 : 0.5);
    if (two[1]) placeText(this.head, x, status.cy, 0, 1);
  }
}

export function enableSimpleProtoFx(): void {
  protoHooks.guideFx = (s: Phaser.Scene, sim: DaySim, deck: DeckLayout) => new SimpleProtoFx(s, sim, deck);
}
