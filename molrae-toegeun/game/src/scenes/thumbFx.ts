/**
 * T-463(D-299) 엄지 조작 줄: 큰 버튼 3개 = 지금 할 일 / 숨기(가장 가까운 초록 칸) / 자리. 지금 눌러야 할 버튼이 빛나므로 설명 글이 필요 없음.
 * T-462(D-300) 팀장 분노 게이지: 왼쪽 위 팀장 얼굴 + 온도 막대. 가득 차면 폭발(boomScenes.ts). 표시·입력 중계만, 판정은 DaySim
 */
import Phaser from 'phaser';
import { HUD_BOTTOM_PX, HUD_TOP_PX, LOGICAL_WIDTH } from '../config/display';
import type { DaySim } from '../core';
import { danger } from '../core/day/hideDanger';
import type { Mood } from '../render/bigHead';
import { FaceWindow } from '../render/faceWindow';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import type { DeckLayout } from '../ui/deckLayout';
import { addPixelText, placeText, setPixelText, type UIText } from '../ui/pixelText';

export type Thumb = 'task' | 'hide' | 'seat';
const NAME: Readonly<Record<string, string>> = {
  coffee: '커피', snack: '간식', restroom: '화장실', nap: '낮잠', shopping: '쇼핑', bank: '공과금', chat: '수다', parcel: '택배', print: '프린트', cafe: '카페', window: '창가',
};
const IDS: readonly Thumb[] = ['task', 'hide', 'seat'];
const GAP = 3, H = 31, W = (LOGICAL_WIDTH - GAP * 4) / 3, DEPTH = 9992, FACE = 32;

interface View { readonly label: string; readonly icon: string; readonly on: boolean; readonly hot: '' | 'go' | 'alarm' }

/** 지금 어떤 버튼이 답인가(순수 계산) */
export function thumbViews(sim: DaySim): Record<Thumb, View> {
  const leaving = sim.phase === 'leave', walk = leaving && sim.leaveStage === 'walk';
  const left = sim.missions.find((m) => m.state !== 'done' && m.state !== 'failed'), seated = sim.playerAtSeat, still = sim.floor.playerStill;
  const risk = !seated && danger(sim) && !(sim.onCoverSpot && still), tired = !seated && !sim.onCoverSpot && sim.suspicion >= 0.5;
  const mad = sim.rage >= (sim.content.hideRule?.rage?.warnAt ?? 9), carry = left?.state === 'carry', going = sim.floor.player.mode === 'moving';
  const home = !seated && (mad || carry || (!left && !leaving) || (leaving && sim.leaveStage === 'pack'));
  const task: View = leaving ? { label: walk ? '출구로' : '퇴근', icon: 'icon_leave', on: true, hot: walk && !going && !risk ? 'go' : '' }
    : !left ? { label: '끝!', icon: 'icon_done', on: false, hot: '' }
      : { label: NAME[left.def.id] ?? '할 일', icon: left.def.iconSprite, on: left.state === 'open', hot: left.state === 'open' && !going && !risk && !tired && !home ? 'go' : '' };
  return {
    task,
    hide: { label: risk ? '숨어!' : '숨기', icon: 'ui/ic_hide', on: !seated || leaving, hot: risk ? 'alarm' : tired && !going && !sim.catchingBreath ? 'go' : '' },
    seat: { label: mad ? '자리로!' : '내 자리', icon: 'ui/ic_seat', on: !seated && !walk, hot: home && !risk ? (mad ? 'alarm' : 'go') : '' },
  };
}

export class ThumbBar {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly icons: Phaser.GameObjects.Image[];
  private readonly labels: UIText[];
  private readonly count: UIText;
  private readonly top: number;
  private down = 0;
  private downId: Thumb | null = null;
  private hid = false;

  constructor(private readonly s: Phaser.Scene, private readonly sim: DaySim, deck: DeckLayout, private readonly say: (t: string) => void) {
    this.top = deck.top;
    const fix = <T extends Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(o: T, d: number): T => { o.setScrollFactor(0); o.setDepth(DEPTH + d); return o; };
    this.g = fix(s.add.graphics(), 0);
    this.icons = ['icon_coffee', 'ui/ic_hide', 'ui/ic_seat'].map((f) => fix(s.add.image(0, 0, ATLAS_KEY, f), 1));
    this.labels = IDS.map(() => fix(addPixelText(s, 0, 0, '', { role: 'label', color: color('outline') }), 1));
    this.count = fix(addPixelText(s, 0, 0, '', { role: 'num', color: color('dark') }), 1);
  }

  private rect(i: number): { x: number; y: number } { return { x: GAP + i * (W + GAP), y: this.top + 4 }; }
  /** 버튼 가운데(손가락 안내용) */
  center(id: Thumb): { x: number; y: number } { const r = this.rect(IDS.indexOf(id)); return { x: r.x + W / 2, y: r.y + H / 2 }; }

  /** 손가락이 조금 벗어나도 잡히게 줄 전체를 3등분 */
  hit(x: number, y: number): Thumb | null {
    if (y < this.top - 4 || !this.g.visible) return null;
    const id = IDS[Math.max(0, Math.min(2, Math.floor((x / LOGICAL_WIDTH) * 3)))]!;
    this.down = 0.12; this.downId = id;
    return id;
  }

  /** busy = 같은 줄에 행동 안내(화면 아무 데나 톡)가 떠 있음 */
  update(dt: number, t: number, busy: boolean, only: Thumb | 'none' | null): void {
    const { sim, g } = this, show = !busy && sim.phase !== 'ended';
    const sees = sim.onCoverSpot && sim.floor.playerStill && sim.floor.npcs.some((n) => sim.floor.npcSees(n));
    if (sees) this.hid = true;
    else if (this.hid) { this.hid = false; if (sim.phase !== 'ended') this.say('휴…'); }
    this.down = Math.max(0, this.down - dt);
    g.clear().setVisible(show);
    for (const o of [...this.icons, ...this.labels, this.count]) o.setVisible(show);
    if (!show) return;
    const v = thumbViews(sim), tex = this.s.textures.get(ATLAS_KEY);
    IDS.forEach((id, i) => {
      const b = v[id], { x, y: y0 } = this.rect(i), dn = this.down > 0 && this.downId === id ? 2 : 0, y = y0 + dn, on = b.on && (!only || only === id);
      const hot = only ? (only === id ? 'go' : '') : b.hot, beat = Math.floor(t * (hot === 'alarm' ? 6 : 2.5)) % 2 === 0;
      const face = hot === 'alarm' ? (beat ? color('point') : 0xffe1dc) : hot === 'go' ? (beat ? 0xfff0a8 : 0xfff8d8) : on ? 0xffffff : 0xdfe4f0;
      const ink = hot === 'alarm' && beat ? 0xffffff : on || hot ? color('outline') : color('mid');
      g.fillStyle(on || hot ? color('outline') : 0xaab2c8, 1).fillRect(x + 1, y0, W - 2, H).fillRect(x, y0 + 1, W, H - 2); // 테두리 + 두께
      g.fillStyle(on || hot ? 0x8b93b5 : 0xc3cade, 1).fillRect(x + 1, y + H - 4, W - 2, 3 - dn);
      g.fillStyle(face, 1).fillRect(x + 1, y + 1, W - 2, H - 5);
      const icon = this.icons[i]!, f = tex.has(b.icon) ? b.icon : 'icon_unknown', tx = this.labels[i]!;
      setPixelText(tx, b.label);
      const lw = tx.displayWidth - 2, iw = tex.get(f).width, all = iw + 3 + lw, x0 = Math.round(x + (W - all) / 2);
      icon.setFrame(f).setPosition(x0 + Math.floor(iw / 2), y + 14).setAlpha(on || hot ? 1 : 0.45);
      tx.setTint(ink); placeText(tx, x0 + iw + 3, y + 14, 0, 0.5);
    });
    // 할 일 남은 개수 점(글자 없이)
    const n = sim.missions.length, k = sim.missions.filter((m) => m.state === 'done').length, r = this.rect(0);
    this.count.setVisible(false);
    if (sim.phase === 'day') for (let i = 0; i < n; i++) g.fillStyle(i < k ? color('green_sh') : 0xc3cade, 1).fillRect(r.x + W / 2 - n * 3 + i * 6 + 1, r.y + H - 7, 4, 2);
  }
}

/** 팀장 얼굴 창 + 분노 막대 */
export class RageMeter {
  private readonly face: FaceWindow;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly x = 2;
  private readonly y = HUD_TOP_PX + 2;
  private shown = 0;
  constructor(s: Phaser.Scene, private readonly sim: DaySim, bossKey: string) {
    this.face = new FaceWindow(s, bossKey, 0, this.x + FACE, this.y + FACE);
    this.g = s.add.graphics().setScrollFactor(0).setDepth(9403);
  }
  get center(): { x: number; y: number } { return { x: this.x + FACE / 2, y: this.y + FACE / 2 }; }
  update(dt: number, t: number, visible: boolean, covered: boolean): void {
    const r = this.sim.rage, warn = this.sim.content.hideRule?.rage?.warnAt ?? 0.65, g = this.g.clear();
    this.shown += (r - this.shown) * Math.min(1, dt * 8);
    const mood: Mood = r >= warn ? 'found' : r > 0.35 ? 'stern' : r > 0.1 ? 'suspect' : 'calm', on = visible && this.sim.phase === 'day';
    this.face.update(mood, r >= warn ? 'danger' : 'calm', on, covered);
    if (!on) return;
    const x = this.x, y = this.y + FACE + 1, w = Math.round((FACE - 2) * Math.min(1, this.shown)), blink = r >= warn && Math.floor(t * 6) % 2 === 0;
    g.setAlpha(covered ? 0.5 : 1);
    g.fillStyle(color('outline'), 1).fillRect(x, y, FACE, 7).fillStyle(0xe3e9f5, 1).fillRect(x + 1, y + 1, FACE - 2, 5);
    g.fillStyle(blink ? 0xffffff : r >= warn ? color('point') : r > 0.35 ? 0xffa83e : color('point2'), 1).fillRect(x + 1, y + 1, w, 5);
  }
  hides(x: number, y: number): boolean { return x < this.x + FACE + 8 && y > this.y - 4 && y < this.y + FACE + 28; }
}

/** 숨어서 가기 날의 하단 줄 배치: 칩 없음(버튼 3개가 대신), 행동 안내는 줄 전체 */
export function thumbDeck(d: DeckLayout): DeckLayout { return { ...d, chips: [], status: { x: 4, w: LOGICAL_WIDTH - 8, cy: d.top + HUD_BOTTOM_PX / 2 } }; }
