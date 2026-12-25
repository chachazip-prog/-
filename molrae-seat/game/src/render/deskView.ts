import type Phaser from 'phaser';
import type { DeskSim } from '../core/desk';
import type { Params } from '../core/params';
import type { Dir, View } from '../core/types';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';
import { BOSS_FULL_H, BOSS_HEIGHTS, H, HORIZON, LAYERS, W, bossScale, layerX, worldToScreen } from './layout';
import { TEX } from './textures';

/** 하단 조작 영역(3분할, proto-data desk.input.zonesX와 같은 폭) */
export const CONTROL_Y = 286;

/** 거리 단계(gdd §3-2): 0 먼 / 1 중간 / 2 가까이 */
export const distStage = (d: number): 0 | 1 | 2 => (d > 0.66 ? 0 : d > 0.33 ? 1 : 2);

const THREAT = 0xe08a2e, HARMLESS = 0x8fa3c0;
const nearestH = (want: number): number => {
  let hh: number = BOSS_HEIGHTS[0];
  for (const h of BOSS_HEIGHTS) if (Math.abs(h - want) < Math.abs(hh - want)) hh = h;
  return hh;
};

interface Band { dir: Dir; px: number; color: number; caption: string; big: boolean }

/** 자리 시점 렌더(근무 구간). 코어 상태를 읽어 그리기만 한다(판정 없음) */
export class DeskView {
  private readonly far: Phaser.GameObjects.Image;
  private readonly mid: Phaser.GameObjects.Image;
  private readonly near: Phaser.GameObjects.Image;
  private readonly senior: Phaser.GameObjects.Image;
  private readonly lead: Phaser.GameObjects.Image;
  private readonly director: Phaser.GameObjects.Image;
  private readonly buddy: Phaser.GameObjects.Image;
  private readonly dyn: Phaser.GameObjects.Graphics;
  private readonly overlay: Phaser.GameObjects.Graphics;
  private readonly clock: UIText;
  private readonly captions: Record<Dir, UIText>;
  private readonly bubble: UIText;
  private readonly bubbleBg: Phaser.GameObjects.Rectangle;
  private bubbleUntil = -1;
  /** 본부장 헛기침 자막 유지 시각 */
  private coughUntil = -1;
  private readonly all: Phaser.GameObjects.GameObject[] = [];

  constructor(scene: Phaser.Scene, private readonly params: Params) {
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { this.all.push(o); return o; };
    this.far = add(scene.add.image(0, 0, TEX.far).setOrigin(0, 0));
    // 파티션 너머 사람은 mid(파티션 포함)보다 먼저 그려 아랫몸이 가려지게 한다
    this.lead = add(scene.add.image(0, 0, TEX.lead).setOrigin(0, 0));
    this.senior = add(scene.add.image(0, 0, TEX.seniorSide).setOrigin(0, 0));
    this.mid = add(scene.add.image(0, 0, TEX.mid).setOrigin(0, 0));
    this.dyn = add(scene.add.graphics());
    this.buddy = add(scene.add.image(0, 0, TEX.buddy(BOSS_HEIGHTS[0])).setOrigin(0.5, 1));
    this.director = add(scene.add.image(0, 0, TEX.boss(BOSS_HEIGHTS[0])).setOrigin(0.5, 1));
    this.near = add(scene.add.image(0, 0, TEX.near).setOrigin(0, 0));
    this.overlay = add(scene.add.graphics());
    this.clock = add(addPixelText(scene, 3, 4, '17:20', { role: 'num', color: 0x2a2a35 }));
    const s = params.strings;
    [s['hud.work'] ?? '업무', s['hud.pack'] ?? '짐', '의심'].forEach((txt, i) => add(addPixelText(scene, 34 + i * 48, 2, txt, { role: 'label', color: 0x2a2a35 })));
    ['◀ 통로', '모니터', '가방 ▶'].forEach((txt, i) => placeText(add(addPixelText(scene, 0, 0, txt, { role: 'label', color: 0xffffff })), 30 + i * 60, CONTROL_Y + 17, 0.5, 0.5));
    const cap = () => add(addPixelText(scene, 0, 0, '', { role: 'label', color: 0x8a4b1f }));
    this.captions = { left: cap(), right: cap(), front: cap(), back: cap() };
    this.bubbleBg = add(scene.add.rectangle(0, 0, 10, 10, 0xfffdf6).setOrigin(0, 0).setStrokeStyle(1, 0x2a2a35));
    this.bubble = add(setWrap(addPixelText(scene, 0, 0, '', { role: 'label', color: 0x2a2a35, lineSpacing: 2 }), 156));
  }

  setVisible(v: boolean): void { for (const o of this.all) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(v); }

  /** 말풍선(들킴 대사 등). now = 장면 시각(초) */
  say(text: string, now: number, sec = 2.2): void { setPixelText(this.bubble, text); this.bubbleUntil = now + sec; }
  cough(now: number): void { this.coughUntil = now + 0.8; }

  render(d: DeskSim, now: number): void {
    const yaw = d.yaw;
    this.far.x = layerX(LAYERS.far, yaw);
    this.mid.x = layerX(LAYERS.mid, yaw);
    this.near.x = layerX(LAYERS.near, yaw);
    const mx = (wx: number) => worldToScreen(wx, LAYERS.mid, yaw);
    const cap = this.params.captions;
    const bands: Band[] = [];

    // --- 돌아보기형(선배 오른쪽 / 팀장 정면) ---
    this.senior.setVisible(false); this.lead.setVisible(false);
    for (const g of d.glance) {
      const active = g.state === 'tell' || g.state === 'look';
      if (g.p.dir === 'right') {
        const k = g.state === 'tell' ? g.progress : g.state === 'look' ? 1 : 0;
        this.senior.setTexture(g.state === 'look' ? TEX.seniorFront : TEX.seniorSide).setPosition(mx(Math.round(262 - 52 * k)), g.state === 'look' ? 60 : 64).setVisible(true);
      } else if (g.p.dir === 'front') {
        const k = g.state === 'tell' ? g.progress : g.state === 'look' ? 1 : 0;
        this.lead.setPosition(mx(75), Math.round(70 - 30 * k)).setVisible(true);
        if (g.phoneLeft > 0) bands.push({ dir: 'front', px: 0, color: HARMLESS, caption: cap[g.p.phoneCue] ?? '', big: false });
      }
      if (active) bands.push({ dir: g.p.dir, px: g.state === 'look' ? 4 : 3, color: THREAT, caption: g.state === 'tell' ? cap[g.p.tellCue] ?? '' : '', big: g.state === 'look' });
    }

    // --- 접근형(본부장, 통로) ---
    const b = d.director;
    this.director.setVisible(false);
    if (b && b.visible && b.dist <= 1.05) {
      const s = bossScale(b.dist);
      this.director.setTexture(TEX.boss(nearestH(BOSS_FULL_H * s)))
        .setPosition(mx(-90 + 100 * s), Math.round(HORIZON + 10 + 165 * s)).setVisible(true);
    }
    if (b && b.state === 'approach') {
      const st = distStage(b.dist);
      const coughing = now < this.coughUntil;
      bands.push({ dir: 'left', px: this.params.desk.distLevels[st]?.edgePx ?? 2 + st, color: THREAT, caption: coughing ? cap['cough'] ?? '' : (cap[b.p.tellCue] ?? '') + (st === 2 ? '!' : ''), big: st === 2 || coughing });
    } else if (b && (b.state === 'inspect' || b.state === 'scold')) {
      bands.push({ dir: 'back', px: 4, color: THREAT, caption: '', big: true });
    }

    // --- 무해(동기) ---
    this.buddy.setVisible(false);
    for (const n of d.noise) {
      if (!n.walking) continue;
      const s = bossScale(n.dist);
      this.buddy.setTexture(TEX.buddy(nearestH(BOSS_FULL_H * 0.92 * s))).setPosition(mx(-90 + 80 * s), Math.round(HORIZON + 10 + 165 * s)).setVisible(true);
      if (!bands.some((x) => x.dir === 'left')) bands.push({ dir: 'left', px: 2, color: HARMLESS, caption: cap[n.p.tellCue] ?? '', big: false });
    }

    // --- 동적 그림(모니터 업무 줄·가방 짐) ---
    const g = this.dyn;
    g.clear();
    const rows = Math.floor((d.work / 100) * 12);
    for (let i = 0; i < 12; i++) {
      g.fillStyle(i < rows ? 0x7d9db5 : 0xbcd3e0, 1);
      g.fillRect(mx(50), 83 + i * 4, i < rows ? 50 + ((i * 37) % 30) : 80, 2);
    }
    const bx = mx(292), by = 160, bw = 44, bh = 36;
    g.fillStyle(0x465f4a, 1); g.fillRect(bx, by, bw, bh);
    g.fillStyle(0x5f7f63, 1); g.fillRect(bx + 2, by + 2, bw - 4, bh - 4);
    const fill = Math.round((bh - 8) * (d.pack / 100));
    g.fillStyle(0xf6e27a, 1); g.fillRect(bx + 5, by + bh - 4 - fill, bw - 10, fill);
    g.fillStyle(0x2f3f31, 1); g.fillRect(bx + 14, by - 6, 16, 6); g.fillStyle(0x5f7f63, 1); g.fillRect(bx + 17, by - 3, 10, 3);

    // --- 오버레이: HUD ---
    const o = this.overlay;
    o.clear();
    o.fillStyle(0xf2eee6, 1); o.fillRect(0, 0, W, 18);
    o.fillStyle(0xd3cbb9, 1); o.fillRect(0, 17, W, 1);
    const bar = (x: number, v: number, c: number) => {
      o.fillStyle(0xc8c2b4, 1); o.fillRect(x, 13, 40, 3);
      o.fillStyle(c, 1); o.fillRect(x, 13, Math.round(40 * Math.max(0, Math.min(1, v / 100))), 3);
    };
    bar(34, d.work, 0x4a6fa5); bar(82, d.pack, 0x5f7f63); bar(130, d.suspicion, 0xb5534f);
    const mins = Math.min(40, Math.floor((40 * d.t) / d.p.roundSec));
    setPixelText(this.clock, mins >= 40 ? '18:00' : `17:${String(20 + mins).padStart(2, '0')}`);

    // --- 예고 띠 + 의성어 자막(소리 끔에서도 같은 정보, F3). 고정 표시(깜빡임 없음) ---
    for (const c of Object.values(this.captions)) c.setVisible(false);
    for (const band of bands) {
      o.fillStyle(band.color, 1);
      if (band.dir === 'left') o.fillRect(0, 18, band.px, 192);
      else if (band.dir === 'right') o.fillRect(W - band.px, 18, band.px, 192);
      else if (band.dir === 'front') o.fillRect(0, 18, W, band.px);
      else o.fillRect(0, 210 - band.px, W, band.px);
      const t = this.captions[band.dir];
      if (!band.caption) continue;
      setPixelText(t, band.caption);
      t.setScale(band.big ? 2 : 1).setTint(band.color === THREAT ? 0x8a4b1f : 0x4a5a78).setVisible(true);
      if (band.dir === 'left') placeText(t, 8, 44, 0, 0);
      else if (band.dir === 'right') placeText(t, W - 8, 44, 1, 0);
      else if (band.dir === 'front') placeText(t, W / 2, 24, 0.5, 0);
      else placeText(t, W / 2, 192, 0.5, 1);
    }

    // --- 조작 영역 3분할 + 현재 시선 강조 ---
    o.fillStyle(0x2a2a35, 0.72); o.fillRect(0, CONTROL_Y, W, H - CONTROL_Y);
    const idx: Record<View, number> = { left: 0, front: 1, right: 2 };
    o.fillStyle(0x4a6fa5, 1); o.fillRect(idx[d.view] * 60 + 2, CONTROL_Y + 3, 56, H - CONTROL_Y - 6);
    o.fillStyle(0xffffff, 0.25); o.fillRect(60, CONTROL_Y + 6, 1, 24); o.fillRect(120, CONTROL_Y + 6, 1, 24);

    // --- 말풍선(화면 위쪽 고정 패널, 얼굴 클로즈업 없음) ---
    const show = now < this.bubbleUntil;
    this.bubble.setVisible(show); this.bubbleBg.setVisible(show);
    if (show) { placeText(this.bubble, W / 2, 68, 0.5, 0); fitPanel(this.bubbleBg, this.bubble, 5, 4); }
  }
}
