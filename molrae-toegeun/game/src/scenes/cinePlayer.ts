/**
 * T-312 연출 컷 재생기(C2, design/stage-cinematics-spec.md §0·§2·§3). 판 씬 위 오버레이로 그린다(동영상 없음).
 * - 커스텀 Phaser 빌드(D-114)에 컨테이너·트윈이 없으므로 매 프레임 직접 계산. preFX/postFX/조명 없음
 * - floor_* = 그날 층을 그대로 보여 줌(카메라만 이동·확대 ≤ 1.1), street·transit = 화면 고정 배경(하늘색은 코드), card = 반투명 흰 판 + 제목·결과 글자
 * - 1탭 건너뛰기: 시작 ignoreFirstSec 안의 탭은 무시, 그 뒤 탭 = 바로 마지막 card 컷. card 컷에서 탭 = 끝
 * - 새 그림이 없으면 기존 그림으로(스프라이트 키 → idle_down → player/idle_down), 새 소리가 없으면 재생 안 함
 * - 흔들림·번쩍임 없음, 볼륨 ≤ 0.6(데이터 로더가 이미 자름)
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, deckBottomPx } from '../config/display';
import type { CineCut, CineScene } from '../content/cinematics';
import { MAX_VOLUME, MAX_ZOOM } from '../content/cinematics';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { addPixelText, fitPanel, placeText, setWrap, type UIText } from '../ui/pixelText';

const TILE = 16;
const DEPTH = 12500;

export interface CineHost {
  readonly scene: Phaser.Scene;
  /** 초점 이름(스팟·'player'·'debut_boss'·'team'·'building') → 월드 px(발밑). floor 장면에서만 */
  focusPx(name: string): { x: number; y: number } | null;
  /** 인물 키('player'·'{caughtBy}'·'accomplice' 등) → 아틀라스 그림 키 */
  spriteKey(name: string): string;
  /** 대사·카드 문구(키 → 글자, 없는 키는 빈 문자열) */
  text(key: string, card: boolean): string;
  /** 거리·교통 장면 하늘 색 역할(팔레트) */
  readonly sky: string;
}

interface Live {
  objs: Phaser.GameObjects.GameObject[];
  actors: { sp: Phaser.GameObjects.Sprite; from: [number, number]; to: [number, number] | null; base: { x: number; y: number }; screen: boolean }[];
  cut: CineCut;
}

export class CinePlayer {
  private t = 0;
  private idx = -1;
  private live: Live | null = null;
  private done = false;
  private camFrom: { x: number; y: number } | null = null;
  private camTo: { x: number; y: number } | null = null;
  private camAt = 0;
  private camPan = 0;
  private zoom = 1;
  private readonly bars: Phaser.GameObjects.Graphics;
  private readonly cardIdx: number;

  constructor(private readonly host: CineHost, private readonly cuts: readonly CineCut[], private readonly total: number,
    private readonly ignoreFirstSec: number, private readonly onDone: () => void) {
    const s = host.scene;
    this.bars = s.add.graphics().setScrollFactor(0).setDepth(DEPTH - 2);
    let ci = cuts.length - 1;
    for (let i = cuts.length - 1; i >= 0; i--) if (cuts[i]!.scene === 'card') { ci = i; break; }
    this.cardIdx = Math.max(0, ci);
    if (cuts.length === 0 || total <= 0) this.finish();
  }

  get active(): boolean { return !this.done; }
  /** floor 장면(층 위 인물을 연출이 그림 → 씬은 실제 플레이어를 숨김) */
  get floorScene(): boolean { const sc = this.live?.cut.scene; return sc === 'floor_lobby' || sc === 'floor_seat'; }

  /** 화면 탭. 반환: 연출이 이 탭을 먹었는가(연출 중이면 항상 true) */
  tap(): boolean {
    if (this.done) return false;
    if (this.t < this.ignoreFirstSec) return true;
    if (this.idx >= this.cardIdx) { this.finish(); return true; }
    this.t = this.cuts[this.cardIdx]!.atSec;
    this.sync();
    return true;
  }

  update(dt: number): void {
    if (this.done) return;
    this.t += dt;
    if (this.t >= this.total - 1e-9) { this.finish(); return; }
    this.sync();
  }

  private sync(): void {
    let i = 0;
    for (let k = 0; k < this.cuts.length; k++) if (this.cuts[k]!.atSec <= this.t + 1e-9) i = k;
    if (i !== this.idx) { this.idx = i; this.build(this.cuts[i]!); }
    this.frame();
  }

  private has(f: string): boolean { return this.host.scene.textures.exists(ATLAS_KEY) && this.host.scene.textures.get(ATLAS_KEY).has(f); }

  private clear(): void {
    for (const o of this.live?.objs ?? []) o.destroy();
    for (const a of this.live?.actors ?? []) a.sp.destroy();
    this.live = null;
  }

  private build(cut: CineCut): void {
    const s = this.host.scene;
    this.clear();
    const live: Live = { objs: [], actors: [], cut };
    this.live = live;
    const W = LOGICAL_WIDTH, H = LOGICAL_HEIGHT;
    const floor = cut.scene === 'floor_lobby' || cut.scene === 'floor_seat';
    const groundY = Math.round(H * 0.5);
    if (cut.scene === 'street' || cut.scene === 'transit') {
      const g = s.add.graphics().setScrollFactor(0).setDepth(DEPTH);
      g.fillStyle(color(this.host.sky), 1).fillRect(0, 0, W, H);
      g.fillStyle(color(cut.scene === 'street' ? 'wall_sh' : 'floor'), 1).fillRect(0, groundY - 4, W, H - groundY + 4);
      live.objs.push(g);
      if (cut.scene === 'street' && this.has('cine/bg_street')) live.objs.push(s.add.image(W / 2, groundY + 6, ATLAS_KEY, 'cine/bg_street').setOrigin(0.5, 78 / 96).setScrollFactor(0).setDepth(DEPTH + 1));
      if (cut.prop) {
        const k = this.has(`cine/bg_transit/${cut.prop}`) ? `cine/bg_transit/${cut.prop}` : this.has(`cine/prop/${cut.prop}`) ? `cine/prop/${cut.prop}` : null;
        if (k) live.objs.push(s.add.image(W / 2 + TILE, groundY, ATLAS_KEY, k).setOrigin(0.5, 1).setScrollFactor(0).setDepth(DEPTH + 2));
      }
    } else if (floor && cut.prop) {
      const k = this.has(`cine/prop/${cut.prop}`) ? `cine/prop/${cut.prop}` : null;
      const f = this.host.focusPx(cut.camera?.focus ?? 'player');
      if (k && f) live.objs.push(s.add.image(f.x, f.y - 4, ATLAS_KEY, k).setOrigin(0.5, 1).setDepth(f.y + 1));
    }
    // 카메라(floor만): 초점·확대, panSec이면 이전 위치에서 천천히
    if (floor) {
      const f = cut.camera ? this.host.focusPx(cut.camera.focus) : null;
      if (f) {
        const cam = s.cameras.main;
        const cur = { x: cam.scrollX + W / 2, y: cam.scrollY + H / 2 };
        this.camFrom = this.camTo ?? cur;
        this.camTo = { x: f.x, y: f.y - TILE };
        this.camAt = this.t;
        this.camPan = cut.camera?.panSec ?? 0;
        this.zoom = Math.min(MAX_ZOOM, Math.max(1, cut.camera?.zoom ?? 1));
      }
    } else this.zoom = 1;
    // 인물
    for (const a of cut.actors) {
      const key = this.host.spriteKey(a.sprite);
      const sp = s.add.sprite(0, 0, ATLAS_KEY, this.frameFor(key, a.anim)).setOrigin(0.5, 1);
      const anim = `${key}/${a.anim}`;
      if (s.anims.exists(anim)) sp.play(anim);
      let base: { x: number; y: number };
      if (floor) base = this.host.focusPx(cut.camera?.focus ?? 'player') ?? this.host.focusPx('player') ?? { x: W / 2, y: H / 2 };
      else { base = { x: W / 2, y: groundY }; sp.setScrollFactor(0); }
      live.actors.push({ sp, from: [a.from[0], a.from[1]], to: a.to ? [a.to[0], a.to[1]] : null, base, screen: !floor });
    }
    // 대사(화면 아래) / 카드(가운데)
    const card = cut.scene === 'card';
    const text = cut.lineKey ? this.host.text(cut.lineKey, card) : '';
    if (card) {
      const veil = s.add.rectangle(0, 0, W, H, 0xffffff, 0.7).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH + 5);
      live.objs.push(veil);
    }
    if (text) {
      const bg = s.add.rectangle(0, 0, 1, 1, 0xffffff, 0.95).setScrollFactor(0).setDepth(DEPTH + 6).setStrokeStyle(1, color('dark'));
      const t: UIText = addPixelText(s, 0, 0, text, { role: card ? 'body' : 'label', color: color('outline'), align: 'center', lineSpacing: 3 }).setScrollFactor(0).setDepth(DEPTH + 7);
      setWrap(t, W - 36);
      placeText(t, W / 2, card ? H * 0.42 : H - deckBottomPx() - 22, 0.5, 0.5);
      fitPanel(bg, t, 8, 6);
      live.objs.push(bg, t);
    }
    if (cut.sfx && audio.knows(cut.sfx)) audio.sfx(cut.sfx, Math.min(MAX_VOLUME, cut.volume ?? 0.5));
  }

  /** 그림 키 + 애니 → 첫 프레임(없으면 같은 인물 idle_down → player/idle_down) */
  private frameFor(key: string, anim: string): string {
    for (const f of [`${key}/${anim}`, `${key}/${anim}_0`, `${key}/idle_down`, 'player/idle_down']) if (this.has(f)) return f;
    return '__DEFAULT';
  }

  private frame(): void {
    const live = this.live;
    if (!live) return;
    const s = this.host.scene, cam = s.cameras.main;
    const W = LOGICAL_WIDTH, H = LOGICAL_HEIGHT;
    const cut = live.cut;
    const floor = cut.scene === 'floor_lobby' || cut.scene === 'floor_seat';
    // 판 화면 HUD·조작대 가림(연출 중 입력·판정 없음)
    this.bars.clear();
    if (floor || cut.scene === 'card') {
      this.bars.fillStyle(color('wall'), 1).fillRect(0, 0, W, HUD_TOP_PX).fillRect(0, H - deckBottomPx(), W, deckBottomPx());
    }
    if (floor && this.camTo) {
      const k = this.camPan > 0 ? Math.min(1, (this.t - this.camAt) / this.camPan) : 1;
      const from = this.camFrom ?? this.camTo;
      const x = from.x + (this.camTo.x - from.x) * k, y = from.y + (this.camTo.y - from.y) * k;
      cam.setZoom(this.zoom);
      cam.scrollX = Math.round(x - W / 2);
      cam.scrollY = Math.round(y - H / 2);
    } else if (!floor) cam.setZoom(1);
    const k = cut.durSec > 0 ? Math.min(1, Math.max(0, (this.t - cut.atSec) / cut.durSec)) : 1;
    for (const a of live.actors) {
      const tx = a.to ? a.from[0] + (a.to[0] - a.from[0]) * k : a.from[0];
      const ty = a.to ? a.from[1] + (a.to[1] - a.from[1]) * k : a.from[1];
      const x = Math.round(a.base.x + tx * TILE), y = Math.round(a.base.y + ty * TILE);
      a.sp.setPosition(x, y).setDepth(a.screen ? DEPTH + 3 + y / 1000 : y + 0.5);
    }
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.clear();
    this.bars.destroy();
    this.host.scene.cameras.main.setZoom(1);
    this.onDone();
  }

  destroy(): void { if (!this.done) { this.done = true; this.clear(); this.bars.destroy(); this.host.scene.cameras.main.setZoom(1); } }
}

/** 장면 종류(호스트가 실제 플레이어를 숨길지) */
export function isFloorScene(s: CineScene | undefined): boolean { return s === 'floor_lobby' || s === 'floor_seat'; }
