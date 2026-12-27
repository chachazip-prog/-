/**
 * T-448 '숨어서 가기' 안내: 맨 아래 줄 빈자리에 '지금 할 일' 한 줄(사무실 화면 밖이라 말풍선과 겹치지 않음). 표시만, 판정 무관
 */
import type Phaser from 'phaser';
import { danger } from '../core/day/hideDanger';
import type { DaySim } from '../core';
import { color } from '../render/palette';
import type { DeckLayout } from '../ui/deckLayout';
import { addPixelText, placeText, setPixelText, type UIText } from '../ui/pixelText';

const DO: Readonly<Record<string, string>> = {
  coffee: '커피 아이콘을 톡!', snack: '과자 아이콘을 톡!', restroom: '변기 아이콘을 톡!', nap: '낮잠 아이콘을 톡!', shopping: '쇼핑 아이콘을 톡!',
  bank: '공과금 아이콘을 톡!', chat: '수다 아이콘을 톡!', parcel: '택배 아이콘을 톡!', print: '프린터 아이콘을 톡!', cafe: '카페 아이콘을 톡!', window: '창가 아이콘을 톡!',
};

export function guideLine(sim: DaySim): string {
  // 가방 싸기·게이트는 이 자리에 원래 조작 안내가 나옴
  if (sim.phase === 'leave') return sim.leaveStage === 'walk' ? '위쪽 출구로!' : '';
  if (sim.phase !== 'day') return '';
  if (!sim.playerAtSeat && !sim.activity) { const d = danger(sim); if (d) return sim.onCoverSpot && sim.floor.playerStill ? '쉿!\n지나갈 때까지 기다려요' : '들키겠어요!\n초록 칸으로 숨어요'; }
  // T-452 숨 돌리기: 초록 칸에서 쉬면 의심이 빨리 내려감
  if (!sim.playerAtSeat && !sim.activity && sim.content.hideRule?.coverRelief) {
    if (sim.catchingBreath && sim.suspicion > 0.1) return '숨 돌리는 중…\n의심이 내려가요';
    if (!sim.onCoverSpot && sim.suspicion >= 0.5) return '의심이 높아요!\n초록 칸에서 쉬어요';
  }
  const v = sim.activityView();
  if (v?.kind === 'shop') { // 대표님 순시(얼음) 중에도 화면은 가려야 함
    const d = danger(sim) || sim.frozen;
    if (v.shopping && d) return '들키겠어요!\n톡! 업무 화면으로';
    if (!v.shopping) return d ? '일하는 척!\n지나갈 때까지 기다려요' : '지금이에요!\n톡! 다시 열기';
  } else if (v?.kind === 'snack' && danger(sim)) return '들키겠어요!\n손 떼고 가만히';
  const n = sim.missions.length, k = sim.missions.filter((m) => m.state === 'done' || m.state === 'failed').length, left = sim.missions[k] && sim.missions.find((m) => m.state !== 'done' && m.state !== 'failed');
  if (left) {
    const head = `할 일 ${k + 1}/${n}\n`;
    if (left.state === 'locked') return `${head}곧 열려요`;
    if (left.state === 'open' && sim.floor.player.mode !== 'moving') return head + (DO[left.def.id] ?? '아이콘을 톡!');
    return `${head}${left.state === 'carry' ? '자리로 돌아가요' : sim.activity ? '돌아보면 톡! 멈춤' : '시야를 피해서 가요'}`;
  }
  if (!sim.playerAtSeat) return '할 일 끝!\n내 자리로 가요';
  return sim.chainRushing ? '할 일 끝!\n퇴근까지 빨리 감기' : '업무 막대를\n마저 채워요';
}

export class HideFx {
  private readonly text: UIText;
  private readonly head: UIText;
  private last = '';
  private hid = false;
  constructor(s: Phaser.Scene, private readonly sim: DaySim, private readonly deck: DeckLayout, private readonly say: (t: string) => void) {
    const mk = (c: string) => addPixelText(s, 0, 0, '', { role: 'label', color: color(c) }).setScrollFactor(0).setDepth(10001);
    this.head = mk('cool_sh'); this.text = mk('outline');
  }
  /** busy = 같은 자리에 조작 안내가 떠 있음 */
  update(busy: boolean): void {
    const t = guideLine(this.sim), { status } = this.deck;
    // 숨어서 시선을 넘겼을 때 한마디
    const sees = this.sim.onCoverSpot && this.sim.floor.playerStill && this.sim.floor.npcs.some((n) => this.sim.floor.npcSees(n));
    if (sees) this.hid = true;
    else if (this.hid) { this.hid = false; if (this.sim.phase !== 'ended') this.say('휴… 안 들켰다!'); }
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
