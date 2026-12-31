import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import type { DaySim, PatrolNpc } from '../core';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, deckBottomPx, topSafePx } from '../config/display';
import { MomentTracker, pickByDay, priorityOf, type Edge, type MomentId, type MomentsDef } from '../content/momentsRules';
import { color } from '../render/palette';
import { reduceFxNow, vibrate } from '../state/fxSettings';
import { addPixelText, placeText, setWrap, textBox, type UIText } from '../ui/pixelText';
import { HEAD_COMMENT_WRAP_PX, placeHeadComment } from '../ui/headCaption';
import { clampHeadMarkY, spriteLift } from '../render/charMetrics';

/**
 * T-339(REQ-045, D-231) 긴장 순간 연출 ①~⑤(design/tension-moments-spec.md). 그리기·소리·진동만, 판정·입력은 건드리지 않는다.
 * - 커스텀 Phaser 빌드(D-114): 카메라 효과·preFX·postFX·Light2D·트윈·컨테이너 없음 → 매 프레임 직접 보간(그래픽스 칠, 스프라이트 scale·alpha·anims.timeScale)
 * - 깊이: 화면 덮개(비네트·띠·어둡게·테두리)는 가장자리 화살표(9000)·HUD(10000) 아래(8900). 캡션은 머리 위 표식 층(5000대)
 * - 정지 프레임·슬로는 결과 확정 뒤(②③)만. ①④⑤는 시간 왜곡 없음
 * - 화면 효과 줄이기: 크기 변화·들썩·띠·슬로·맥동 끔, 덮개 절반, 글자는 페이드만, 정지 프레임 절반
 * - 공정성 상한(fairness: 볼륨·덮개 진하기·인물 배율·띠 두께·맥동 Hz)은 여기서 자름
 */

type View = { sprite: Phaser.GameObjects.Sprite; mark: Phaser.GameObjects.Sprite; bubble: UIText; bubbleBg: Phaser.GameObjects.Rectangle };
export interface MomentHost {
  readonly scene: Phaser.Scene;
  readonly sim: DaySim;
  readonly day: number;
  readonly player: Phaser.GameObjects.Sprite;
  view(npc: PatrolNpc): View | undefined;
  /** 인물 그림(플레이어 제외) */
  npcSprites(): Phaser.GameObjects.Sprite[];
  /** ① 도장 자리(날짜 배너 가운데 화면 y). 배너가 층 안내도 아래로 내려가 있으면 그 자리 */
  stampY(): number;
  /** T-351: 상단에 떠 있는 줄(안내 상자·상단 띠 등)의 아랫변(화면 px). 없으면 null. 머리 위 캡션이 피해 감 */
  topReservedBottom?(): number | null;
}

export interface FrameCtx {
  t: number;
  /** 판 진행 중(오버레이 없음·추궁) */
  overlayNone: boolean;
  cine: boolean;
  /** 위협 중(시선 > 0 또는 돌아보는 중) */
  threat: boolean;
  skipSpotted: boolean;
  /** 연습·레이스 판 */
  skipStart: boolean;
}

const DEPTH_COVER = 8900;
const DEPTH_TITLE = 8950;
const DEPTH_HEAD = 5007;
/** ① 도장 = 날짜 배너(11000) 자리를 대신함(근무 시작 전, 위협 정보 없음) */
const DEPTH_STAMP = 11002;
const CUE_GAP_SEC = 0.5;
const HEAD_DY = 30;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ramp = (a: number, from: number, sec: number) => clamp01((a - from) / Math.max(0.01, sec));

type Typo = { t: UIText; bx: number; by: number; cx: number; cy: number; at: number; mode: string; from: number; sec: number; drop: number };
type Win = { age: number; full: boolean; total: number; hit: number; fan: boolean; hap: boolean; cap: boolean; ttl: boolean; done: boolean; stars: number; outcome: string; onFan: () => void; onDone: () => void };
type Caught = { age: number; full: boolean; catcher: PatrolNpc | null; title: string; titleAt: number; reactAt: number; react: UIText | null; pt: UIText; titled: boolean; own: (o: Phaser.GameObjects.GameObject) => void };

export class MomentFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly tr: MomentTracker;
  private now = 0;
  private lastCue = { p: 99, t: -1e9 };
  private safeAt = -1e9;
  private start: { full: boolean; at: number; stamp: { bg: Phaser.GameObjects.Rectangle; text: UIText; at: number; x: number; y: number; cx: number; cy: number } | null; dayAt: number } | null = null;
  private startDecided = false;
  private win: Win | null = null;
  private caught: Caught | null = null;
  private rb: { col: number; px: number; a: number; inSec: number; hold: number; out: number; age: number } | null = null;
  private anim = 1;
  private markLeft = 0;
  private mark: UIText | null = null;
  private hop = { left: 0, px: 0, sec: 1 };
  private brinkThreat = false;
  /** T-441 시험판: 안도 글자·소리를 대신 처리하면 true */
  onRelief: ((peak: number) => boolean) | null = null;
  private brinkFade = 0;
  private pop: { npc: PatrolNpc; age: number } | null = null;
  private hold: { npc: PatrolNpc; total: number; band: boolean } | null = null;
  private holdBand = 0;
  private bands = 0;
  private squash = 0;
  private dodgeAt = -1e9;
  private cap: { text: UIText; bg: Phaser.GameObjects.Rectangle; left: number } | null = null;
  private typos: Typo[] = [];
  private plate: Phaser.GameObjects.Rectangle | null = null;
  /** 이번 프레임에 배율을 바꾼 말풍선(다음 프레임 씬 배치 전에 원래대로) */
  private scaled = new Set<View>();
  /** 시작 전체/짧은 판 결정 + 피로 카운터(씬이 주입) */
  decideStart: () => boolean = () => true;

  constructor(private readonly host: MomentHost, readonly def: MomentsDef) {
    this.g = host.scene.add.graphics().setScrollFactor(0).setDepth(DEPTH_COVER);
    this.tr = new MomentTracker(def);
    host.scene.events.on(Phaser.Scenes.Events.PRE_UPDATE, this.unscale, this);
  }

  private get rd(): boolean { return reduceFxNow(); }
  private get wo() { return this.def.settings.reduceFx.whenOn; }
  /** 화면 효과 줄이기에서 이 효과가 꺼지는가 */
  private off(k: 'spriteScale' | 'hop' | 'letterbox' | 'slowMo' | 'pulse'): boolean { return this.rd && !this.wo[k]; }
  private aMul(): number { return this.rd ? this.wo.overlayAlphaMul : 1; }
  private typoFade(): boolean { return this.rd && this.wo.typo === 'fade'; }

  /** 우선순위 낮은 순간의 소리·진동은 0.5초 안에 더 높은 순간이 있었으면 버린다(밀어 두지 않음) */
  private cue(id: MomentId): boolean {
    const p = priorityOf(this.def, id);
    if (p > this.lastCue.p && this.now - this.lastCue.t < CUE_GAP_SEC) return false;
    this.lastCue = { p, t: this.now };
    return true;
  }

  private sound(key: string | null, vol: number, fade: number): void {
    if (key) audio.sfxFade(key, Math.min(this.def.fairness.maxSfxVolume, vol), fade);
  }

  onSafe(): void { this.safeAt = this.now; }
  /** 벼랑 끝 비네트가 danger 테두리를 대신하는가 */
  get replacesDanger(): boolean { return this.tr.brinkOn; }
  /** 행동 버튼 맥동 Hz(붙잡힘 중 '네네'), 아니면 null */
  get nodPulseHz(): number | null { return this.hold && this.def.talk && !this.off('pulse') ? Math.min(this.def.fairness.maxPulseHz, this.def.talk.hold.nodButtonPulseHz) : null; }
  /** 시계 깜빡임 [색, Hz] */
  get clockAlert(): [number, number] | null { const c = this.def.talk?.hold.clockPulse; return this.hold && c ? [color(c.color), Math.min(this.def.fairness.maxPulseHz, c.pulseHz)] : null; }
  /** ① 도장이 날짜 배너를 대신하는가 */
  get stampShown(): boolean { return !!this.start?.stamp; }

  // ── ② 성공 ──

  /** 성공 연출 시작. false = 대상 아님(기존 흐름) */
  startWin(o: { outcome: string; stars: number; full: boolean; onFanfare: () => void; onDone: () => void }): boolean {
    const w = this.def.win;
    if (!w || !w.outcomes.includes(o.outcome)) return false;
    const full = o.full;
    this.win = { age: 0, full, total: Math.min(1.2, full ? w.totalSec : w.condensed.totalSec), hit: full ? w.hitstopSec * (this.rd ? this.wo.hitstopMul : 1) : w.condensed.hitstopSec, fan: false, hap: false, cap: false, ttl: false, done: false, stars: o.stars, outcome: o.outcome, onFan: o.onFanfare, onDone: o.onDone };
    this.clearPlay();
    audio.fadeOutBgm(w.bgmFadeOutSec);
    this.cue('win');
    if (full) { const b = w.spotlight.border; this.rb = { col: color(b.color), px: b.px, a: b.alpha, inSec: b.inSec, hold: 99, out: b.outSec, age: 0 }; }
    return true;
  }

  /** 탭 건너뛰기(0.2초 뒤) */
  skipWin(): void {
    const w = this.win;
    if (!w || w.done || w.age < 0.2) return;
    if (!w.fan) { w.fan = true; w.onFan(); }
    this.finishWin();
  }

  private finishWin(): void {
    const w = this.win!;
    w.done = true;
    this.restore();
    this.clearTypos();
    this.hideCap();
    if (this.rb) this.rb.hold = Math.min(this.rb.hold, this.rb.age);
    w.onDone();
  }

  private stepWin(dt: number): void {
    const w = this.win, d = this.def.win;
    if (!w || w.done || !d) return;
    const a = (w.age += dt), str = getStrings();
    if (w.full) {
      const sl = d.slowMo;
      this.anim = a < w.hit ? 0 : sl && !this.off('slowMo') && a >= sl.fromSec && a < sl.fromSec + sl.sec ? sl.animScale : 1;
      const sp = d.spotlight;
      const to = Math.min(this.def.fairness.maxSpriteScale, w.stars >= 3 ? sp.playerScaleStar3 : sp.playerScale);
      this.host.player.setScale(this.off('spriteScale') ? 1 : 1 + (to - 1) * ramp(a, w.hit, sp.scaleInSec));
      for (const s of this.host.npcSprites()) s.setAlpha(1 - (1 - sp.othersAlpha) * ramp(a, 0, 0.15));
    }
    this.applyAnim();
    const ex = d.exhale;
    if (!w.cap && a >= ex.atSec) {
      w.cap = true;
      const k = pickByDay(w.stars <= 1 && ex.shortCaptionKeys?.length ? ex.shortCaptionKeys : ex.captionKeys, ex.seedFormat, this.host.day);
      if (k && str.has(k) && !this.host.sim.content.hideRule) this.showCap(str.t(k), ex.captionSec);
      this.sound(audio.pick(ex.sfxNew, ex.sfx), ex.volume, ex.fadeInSec);
    }
    const ti = d.title;
    if (!w.ttl && a >= (w.full ? ti.atSec : d.condensed.titleAtSec)) {
      w.ttl = true;
      const key = w.stars >= 3 ? ti.wordPerfectKey : w.stars <= 1 || w.outcome === 'leave_short' ? ti.wordShortKey : ti.wordKey;
      // 플레이어(머리 위 캡션)와 겹치지 않게 화면 위/아래 중 먼 쪽
      const py = this.host.player.y - this.host.scene.cameras.main.scrollY;
      if (str.has(key)) this.typoLine(Array.from(str.t(key)).slice(0, ti.maxChars).join(''), Math.round(LOGICAL_HEIGHT * (py < LOGICAL_HEIGHT * 0.5 ? 0.58 : 0.2)), 'body', 2, color('green_sh'),
        (!w.full && d.condensed.typo === 'fade') || this.typoFade() ? 'fade' : 'pop', ti.charPopFromScale, ti.charPopSec, ti.charStaggerSec, 0, DEPTH_TITLE, true);
    }
    if (!w.fan && a >= (w.full ? d.fanfareAtSec : d.condensed.fanfareAtSec)) { w.fan = true; w.onFan(); }
    if (!w.hap && a >= (w.full ? d.hapticAtSec : d.condensed.hapticAtSec)) { w.hap = true; vibrate(d.haptic); }
    if (a >= w.total) this.finishWin();
  }

  // ── ③ 들킴 ──

  /**
   * 들킴 컷인 타임라인. pt = 이미 배치된 컷인 글자(제목 + 빈 줄 + 리액션): 숨기고 제목은 한 글자씩, 리액션은 지연 페이드로 다시 그림.
   * own = 컷인 정리 때 함께 지울 객체 등록. 컷인 길이(rules.caughtCutin)는 그대로
   */
  startCaught(o: { full: boolean; pt: UIText; title: string; react: string; catcher: PatrolNpc | null; own: (obj: Phaser.GameObjects.GameObject) => void }): void {
    const c = this.def.caught;
    if (!c) return;
    this.clearPlay();
    audio.fadeOutBgm(c.bgmFadeOutSec);
    this.cue('caught');
    this.sound(audio.pick(c.sfx, 'sfx_caught'), c.volume, c.fadeInSec);
    vibrate(c.haptic);
    o.pt.setAlpha(0);
    let react: UIText | null = null;
    if (o.react) {
      const b = textBox(o.pt);
      react = addPixelText(this.host.scene, 0, 0, o.react, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 3 }).setScrollFactor(0).setDepth(o.pt.depth + 1);
      setWrap(react, LOGICAL_WIDTH - 36);
      placeText(react, LOGICAL_WIDTH / 2, b.y + b.h, 0.5, 1).setAlpha(0);
      o.own(react);
    }
    this.caught = { age: 0, full: o.full, catcher: o.catcher, title: o.title, titleAt: o.full ? c.panel.titleAtSec : c.condensed.titleAtSec, reactAt: o.full ? c.panel.reactionAtSec : c.condensed.reactionAtSec, react, pt: o.pt, titled: false, own: o.own };
    const b = c.border;
    this.rb = { col: color(b.color), px: b.px, a: b.alpha, inSec: 0, hold: b.holdSec, out: b.outSec, age: 0 };
    if (!this.off('hop')) this.hop = { left: c.hop.sec, px: c.hop.px, sec: c.hop.sec };
  }

  /** 컷인 끝(이어하기 제안·결과로 넘어감) */
  endCaught(): void {
    const c = this.caught;
    if (!c) return;
    this.restore();
    this.clearTypos();
    if (c.catcher) this.host.view(c.catcher)?.mark.setScale(1);
    this.caught = null;
  }

  private stepCaught(dt: number): void {
    const c = this.caught, d = this.def.caught;
    if (!c || !d) return;
    const a = (c.age += dt);
    const hit = (c.full ? d.hitstopSec : d.condensed.hitstopSec) * (this.rd ? this.wo.hitstopMul : 1);
    const sl = d.slowMo;
    this.anim = a < hit ? 0 : c.full && sl && !this.off('slowMo') && a >= sl.fromSec && a < sl.fromSec + sl.sec ? sl.animScale : 1;
    this.applyAnim();
    // 잡은 사람 머리 표시 1.3배(0.15초, 아이콘이라 인물 배율 상한과 별개)
    if (c.catcher) this.host.view(c.catcher)?.mark.setScale(a < d.catcherMarkSec && !this.off('spriteScale') ? d.catcherMarkScale : 1);
    if (!c.titled && a >= c.titleAt) {
      c.titled = true;
      this.typoLine(c.title, textBox(c.pt).y, 'label', 1, color('outline'), this.typoFade() ? 'fade' : 'drop', 1, 0.08, d.panel.charStaggerSec, d.panel.dropPx, c.pt.depth + 1, false, c.own);
    }
    c.react?.setAlpha(ramp(a, c.reactAt, d.panel.reactionFadeSec));
    if (!c.full) return;
    // 두 사람만 남기기(묶음 바깥 4장 어둡게) + 위아래 띠
    const g = this.g, top = HUD_TOP_PX, bot = LOGICAL_HEIGHT - deckBottomPx(), cam = this.host.scene.cameras.main, sp = d.spotlight;
    const ks = ramp(a, sp.fromSec, sp.inSec);
    if (ks > 0) {
      const pts: { x: number; y: number }[] = [this.host.player];
      const cv = c.catcher ? this.host.view(c.catcher) : undefined;
      if (cv?.sprite.visible) pts.push(cv.sprite);
      let l = 1e9, r = -1e9, t = 1e9, b = -1e9;
      for (const p of pts) { const x = p.x - cam.scrollX, y = p.y - cam.scrollY; l = Math.min(l, x - 8); r = Math.max(r, x + 8); t = Math.min(t, y - 22); b = Math.max(b, y); }
      l = Math.max(0, Math.round(l - sp.padPx)); r = Math.min(LOGICAL_WIDTH, Math.round(r + sp.padPx)); t = Math.max(top, Math.round(t - sp.padPx)); b = Math.min(bot, Math.round(b + sp.padPx));
      g.fillStyle(color(sp.dimColor), Math.min(this.def.fairness.maxOverlayAlpha, sp.dimAlpha) * ks * this.aMul());
      g.fillRect(0, top, LOGICAL_WIDTH, Math.max(0, t - top)).fillRect(0, b, LOGICAL_WIDTH, Math.max(0, bot - b)).fillRect(0, t, l, Math.max(0, b - t)).fillRect(r, t, Math.max(0, LOGICAL_WIDTH - r), Math.max(0, b - t));
    }
    if (!this.off('letterbox')) this.band(d.letterbox.px * ramp(a, d.letterbox.fromSec, d.letterbox.inSec), d.letterbox.color, d.letterbox.alpha);
  }

  // ── 그리기 도우미 ──

  private band(px: number, col: string, alpha: number): void {
    const h = Math.round(Math.min(this.def.fairness.maxLetterboxPx, px));
    if (h <= 0) return;
    const bot = LOGICAL_HEIGHT - deckBottomPx();
    this.g.fillStyle(color(col), alpha).fillRect(0, HUD_TOP_PX, LOGICAL_WIDTH, h).fillRect(0, bot - h, LOGICAL_WIDTH, h);
  }

  /** 가장자리 테두리(steps단이면 바깥이 진한 비네트) */
  private edge(col: number, px: number, steps: number, alpha: number): void {
    const a0 = Math.min(this.def.fairness.maxOverlayAlpha, alpha);
    if (a0 <= 0 || px <= 0) return;
    const g = this.g, top = HUD_TOP_PX, bot = LOGICAL_HEIGHT - deckBottomPx(), st = Math.max(1, Math.round(px / steps)), W = LOGICAL_WIDTH;
    for (let i = 0; i < steps; i++) {
      const o = i * st, h = bot - top - (o + st) * 2;
      g.fillStyle(col, a0 * (steps - i) / steps);
      g.fillRect(o, top + o, W - o * 2, st).fillRect(o, bot - o - st, W - o * 2, st).fillRect(o, top + o + st, st, h).fillRect(W - o - st, top + o + st, st, h);
    }
  }
  private vig(e: Edge, alpha: number): void { this.edge(color(e.color), e.edgePx, Math.max(1, e.steps), alpha); }

  private showCap(text: string, sec: number): void {
    this.cap ??= { bg: this.host.scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.9).setOrigin(0, 0).setDepth(DEPTH_HEAD - 1), text: setWrap(addPixelText(this.host.scene, 0, 0, '', { role: 'label', color: color('outline'), align: 'center' }), HEAD_COMMENT_WRAP_PX).setDepth(DEPTH_HEAD), left: 0 };
    this.cap.text.setText(text);
    this.cap.left = sec;
  }
  private hideCap(): void { if (this.cap) { this.cap.left = 0; this.cap.text.setVisible(false); this.cap.bg.setVisible(false); } }

  /** 한 줄 글자를 한 자씩(팝·떨어짐·페이드), 화면 가운데 정렬 */
  private typoLine(text: string, y: number, role: 'body' | 'label', scale: number, col: number, mode: string, from: number, sec: number, stagger: number, drop: number, depth: number, plate: boolean, own?: (o: Phaser.GameObjects.GameObject) => void): void {
    const sc = this.host.scene, chars = Array.from(text);
    const mk = (s: string) => addPixelText(sc, 0, 0, s, { role, color: col, scale }).setScrollFactor(0).setDepth(depth);
    const probe = mk(text), full = textBox(probe), x0 = Math.round(LOGICAL_WIDTH / 2 - full.w / 2);
    if (plate) {
      this.plate ??= sc.add.rectangle(0, 0, 1, 1, 0xffffff, 0.85).setOrigin(0, 0).setScrollFactor(0).setDepth(depth - 1).setStrokeStyle(1, color('green_sh'));
      this.plate.setPosition(x0 - 8, y - 5).setSize(Math.ceil(full.w) + 16, Math.ceil(full.h) + 10).setVisible(true);
    }
    chars.forEach((ch, i) => {
      if (ch === ' ') return;
      probe.setText(chars.slice(0, i + 1).join(''));
      const t = mk(ch);
      base(t);
      placeText(t, x0 + textBox(probe).w - textBox(t).w, y, 0, 0).setAlpha(0);
      const b = textBox(t);
      own?.(t);
      this.typos.push({ t, bx: t.x, by: t.y, cx: b.x + b.w / 2, cy: b.y + b.h / 2, at: this.now + i * stagger, mode, from, sec: Math.max(0.01, sec), drop });
    });
    probe.destroy();
  }

  private stepTypos(): void {
    for (const p of this.typos) {
      if (!p.t.active) continue;
      const k = ramp(this.now, p.at, p.sec);
      if (this.now < p.at || p.mode === 'fade') { p.t.setAlpha(this.now < p.at ? 0 : k); continue; }
      p.t.setAlpha(1);
      if (p.mode === 'pop') scaleAbout(p.t, p.from + (1 - p.from) * k, p.bx, p.by, p.cx, p.cy);
      else p.t.setPosition(p.bx, Math.round(p.by - p.drop * (1 - k)));
    }
  }

  private clearTypos(): void {
    for (const p of this.typos) if (p.t.active) p.t.destroy();
    this.typos = [];
    this.plate?.setVisible(false);
  }

  private applyAnim(): void {
    this.host.player.anims.timeScale = this.anim;
    for (const s of this.host.npcSprites()) s.anims.timeScale = this.anim;
  }

  private restore(): void {
    this.anim = 1;
    this.applyAnim();
    this.host.player.setScale(1);
    for (const s of this.host.npcSprites()) s.setAlpha(1);
  }

  /** 판 중 연출 정리(결과로 넘어갈 때) */
  private clearPlay(): void {
    audio.clearDucks();
    this.hold = null; this.pop = null; this.brinkThreat = false; this.holdBand = 0; this.markLeft = 0;
    this.mark?.setVisible(false);
    this.hideCap();
    const s = this.start?.stamp;
    if (s) { s.bg.destroy(); s.text.destroy(); this.start!.stamp = null; }
    if (this.start) this.start.dayAt = -2;
  }

  // ── ① 근무 시작(introSec 안, 추가 시간 0) ──

  private stepStart(ctx: FrameCtx): void {
    const d = this.def.start, sim = this.host.sim;
    if (!d || ctx.skipStart) return;
    if (!this.startDecided) {
      if (sim.phase !== 'intro' || ctx.cine) return;
      this.startDecided = true;
      this.start = { full: this.decideStart(), at: Math.max(0, sim.content.introSec - d.beatFromEndSec), stamp: null, dayAt: -1 };
      if (this.start.full) audio.duckMain('start', d.bgmDuck.mainVol, d.bgmDuck.inSec);
    }
    const s = this.start;
    if (!s || s.dayAt === -2) return;
    const intro = sim.phase === 'intro';
    if (intro && !s.stamp && sim.phaseTime >= s.at) {
      const str = getStrings(), k = pickByDay(d.stamp.lineKeys, d.stamp.seedFormat, this.host.day);
      if (k && str.has(k)) {
        const sc = this.host.scene;
        const t = addPixelText(sc, 0, 0, str.t(k), { role: 'body', color: color('point'), align: 'center' }).setScrollFactor(0).setDepth(DEPTH_STAMP + 1);
        base(t);
        placeText(t, LOGICAL_WIDTH / 2, Math.round(this.host.stampY()), 0.5, 0.5);
        const b = textBox(t), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        const bg = sc.add.rectangle(cx, cy, Math.ceil(b.w) + 16, Math.ceil(b.h) + 10, 0xffffff, 0.96).setScrollFactor(0).setDepth(DEPTH_STAMP).setStrokeStyle(2, color('point'));
        s.stamp = { bg, text: t, at: this.now, x: t.x, y: t.y, cx, cy };
      }
      if (this.cue('start')) {
        this.sound(audio.pick(d.sfxNew, d.sfx), s.full ? d.volume : d.condensed.volume, d.fadeInSec);
        vibrate(s.full ? d.haptic : d.condensed.haptic);
      }
    }
    if (!intro && s.dayAt < 0) { s.dayAt = this.now; audio.unduckMain('start', d.bgmDuck.restoreSec ?? 0.4); }
    if (s.full || d.condensed.vignette) {
      const k = s.dayAt < 0 ? ramp(sim.phaseTime, 0, 0.2) : 1 - ramp(this.now, s.dayAt, d.focusVignette.fadeOutSec);
      this.vig(d.focusVignette, d.focusVignette.alpha * k * this.aMul());
    }
    const st = s.stamp;
    if (st) {
      const pop = s.full ? d.stamp.popFromScale : d.condensed.popFromScale;
      const sc = this.off('spriteScale') ? 1 : pop + (1 - pop) * ramp(this.now, st.at, d.stamp.popSec);
      scaleAbout(st.text, sc, st.x, st.y, st.cx, st.cy);
      st.bg.setScale(sc);
      const fade = s.dayAt < 0 ? 1 : 1 - ramp(this.now, s.dayAt, Math.min(0.4, d.stamp.fadeOutSec));
      const al = this.typoFade() && s.dayAt < 0 ? ramp(this.now, st.at, 0.15) : fade;
      st.text.setAlpha(al); st.bg.setAlpha(al);
      if (fade <= 0) { st.text.destroy(); st.bg.destroy(); s.stamp = null; }
    }
  }

  // ── ⑤ 말걸기 ──

  onTalkWarn(npc: PatrolNpc): void {
    const d = this.def.talk?.warn;
    if (!d) return;
    this.pop = { npc, age: 0 };
    audio.duckMain('talkWarn', d.bgmDuck.mainVol, d.bgmDuck.inSec);
    if (this.cue('talk')) vibrate(d.haptic);
  }

  onTalk(npc: PatrolNpc): void {
    const d = this.def.talk;
    if (!d) return;
    const band = this.bands < d.letterboxFirstPerDay && !this.off('letterbox');
    if (band) this.bands++;
    this.hold = { npc, total: Math.max(0.01, this.host.sim.floor.player.talkRemaining), band };
    audio.unduckMain('talkWarn', 0.05);
    audio.duckMain('talk', d.hold.bgmDuck.mainVol, d.hold.bgmDuck.inSec);
  }

  onTalkCancel(): void {
    const d = this.def.talk;
    if (!d) return;
    audio.unduckMain('talkWarn', d.release.bgmRestoreSec);
    if (this.now - this.dodgeAt < d.dodged.cooldownSec) return;
    this.dodgeAt = this.now;
    const str = getStrings(), k = pickByDay(d.dodged.captionKeys, 'moment-dodge-{day}', this.host.day * 31 + Math.floor(this.now));
    if (k && str.has(k)) this.showCap(str.t(k), d.dodged.captionSec);
  }

  onNod(): void {
    const d = this.def.talk;
    if (!d || !this.hold) return;
    this.squash = d.hold.nodFeedback.bubbleSquashSec;
    vibrate(d.hold.nodFeedback.haptic);
  }

  /** '네네' 안내 키(처음 N번, 씬이 카운터를 올림) */
  wantsNodHint(count: number): string | null {
    const h = this.def.talk?.hold;
    return h && this.hold && count < h.hintFirstN ? h.hintKey : null;
  }

  private stepTalk(dt: number): void {
    const d = this.def.talk, sim = this.host.sim;
    if (!d) return;
    const p = this.pop;
    if (p) {
      p.age += dt;
      const v = this.host.view(p.npc), done = p.age >= d.warn.bubblePopSec || p.npc.mode !== 'tell';
      if (!done && v?.bubbleBg.visible && !this.off('spriteScale')) this.scaleBubble(v, d.warn.bubblePopFromScale + (1 - d.warn.bubblePopFromScale) * (p.age / d.warn.bubblePopSec), 1);
      if (done || !v) this.pop = null;
    }
    const h = this.hold;
    if (h) {
      const v = this.host.view(h.npc);
      if (sim.floor.player.mode !== 'talked' || sim.phase === 'ended') {
        this.hold = null;
        this.squash = 0;
        audio.unduckMain('talk', d.release.bgmRestoreSec);
        audio.unduckMain('talkWarn', d.release.bgmRestoreSec);
      } else if (v?.bubbleBg.visible) {
        if (this.squash > 0) { this.squash -= dt; if (this.squash > 0) this.scaleBubble(v, 1, 0.85); }
        const tb = d.hold.timerBar, cam = this.host.scene.cameras.main;
        const x = Math.round(v.bubbleBg.x + (v.bubbleBg.width * v.bubbleBg.scaleX) / 2 - tb.widthPx / 2 - cam.scrollX), y = Math.round(v.bubbleBg.y + v.bubbleBg.height * v.bubbleBg.scaleY + 1 - cam.scrollY);
        this.g.fillStyle(color('dark'), 0.8).fillRect(x, y, tb.widthPx, tb.heightPx);
        this.g.fillStyle(color(tb.color), 1).fillRect(x, y, Math.round(tb.widthPx * clamp01(sim.floor.player.talkRemaining / h.total)), tb.heightPx);
      }
    }
    // 띠(그날 첫 붙잡힘만): 들어옴·빠짐 보간
    const lb = d.hold.letterbox;
    this.holdBand = this.hold?.band ? Math.min(1, this.holdBand + dt / Math.max(0.01, lb.inSec)) : Math.max(0, this.holdBand - dt / Math.max(0.01, lb.outSec));
    if (this.holdBand > 0) this.band(lb.px * this.holdBand, lb.color, lb.alpha);
  }

  /** 말풍선(바탕 + 글자)을 아래 가운데 기준으로 sx·sy배. 씬이 이번 프레임에 배율 1로 배치한 뒤에만 호출 */
  private scaleBubble(v: View, sx: number, sy: number): void {
    const bg = v.bubbleBg, t = v.bubble, b = base(t);
    const cx = bg.x + bg.width / 2, cy = bg.y + bg.height;
    bg.setScale(sx, sy).setPosition(Math.round(cx - (bg.width * sx) / 2), Math.round(cy - bg.height * sy));
    t.setScale(b * sx, b * sy).setPosition(Math.round(cx - (cx - t.x) * sx), Math.round(cy - (cy - t.y) * sy));
    this.scaled.add(v);
  }

  /** 씬 update 전: 바꾼 말풍선 배율을 원래대로(씬이 배율 1 기준으로 다시 배치) */
  private unscale(): void {
    for (const v of this.scaled) { if (v.bubble.active) v.bubble.setScale(base(v.bubble)); if (v.bubbleBg.active) v.bubbleBg.setScale(1); }
    this.scaled.clear();
  }

  // ── ④ 시야(흠칫·벼랑 끝·안도) ──

  private stepPlay(ctx: FrameCtx, dt: number): void {
    const sim = this.host.sim, floor = sim.floor, sp = this.def.spotted, fair = this.def.fairness;
    const playing = (sim.phase === 'day' || sim.phase === 'leave') && ctx.overlayNone && !ctx.cine;
    let seeing = false;
    if (sp && playing) {
      seeing = floor.npcs.some((n, i) => floor.seeing[i] === true && n.gazeMultiplier > 0 && (sp.sources.includes(n.def.actorId ?? '') || sp.sources.includes(n.def.role ?? '')) && (!sp.onScreenOnly || floor.isOnScreen(n)));
    }
    const out = this.tr.step({ t: this.now, suspicion: sim.suspicion, sourceSeeing: seeing, threat: playing && ctx.threat, skip: ctx.skipSpotted || !playing, safeAt: this.safeAt, ended: !playing });
    if (out.spotted && sp) {
      this.markLeft = sp.mark.sec;
      if (!this.off('hop')) this.hop = { left: sp.hop.sec, px: sp.hop.px, sec: sp.hop.sec };
      if (out.spotted === 'full' && this.cue('spotted')) { this.sound(audio.pick(sp.sfxNew, sp.sfx), sp.volume, sp.fadeInSec); vibrate(sp.haptic); }
    }
    if (this.markLeft > 0 && sp) {
      this.markLeft -= dt;
      const str = getStrings();
      this.mark ??= addPixelText(this.host.scene, 0, 0, str.has(sp.mark.textKey) ? str.t(sp.mark.textKey) : '!', { role: 'body', color: color(sp.mark.color), scale: 2 }).setDepth(DEPTH_HEAD + 1);
      // T-374: 키 큰 그림만큼 위로, 몸이 보이면 상단 안전선 아래로
      const pl = this.host.player, my = pl.y - HEAD_DY - spriteLift(pl) - 2;
      placeText(this.mark.setVisible(this.markLeft > 0), pl.x, clampHeadMarkY(my, textBox(this.mark).h, pl.y, this.host.scene.cameras.main.scrollY + topSafePx()), 0.5, 1);
    } else this.mark?.setVisible(false);
    const bk = this.def.brink;
    if (bk) {
      if (out.brinkEnter && this.cue('brink')) vibrate(bk.haptic);
      const th = out.brinkOn && playing && ctx.threat;
      if (th !== this.brinkThreat) {
        this.brinkThreat = th;
        if (th) audio.duckMain('brink', bk.bgmDuck.mainVol, bk.bgmDuck.inSec); else audio.unduckMain('brink', bk.bgmDuck.outSec ?? 0.5);
      }
      this.brinkFade = out.brinkOn && playing ? Math.min(1, this.brinkFade + dt / 0.2) : Math.max(0, this.brinkFade - dt / 0.3);
      if (this.brinkFade > 0) {
        let a = th ? bk.vignette.alpha : bk.vignette.alphaIdle;
        if (th && bk.vignette.pulseWithHeartbeat && !this.off('pulse')) {
          // 기존 심장 박자(의심 단계 bpm)에 맞춰 맥동, 상한 maxPulseHz
          const hb = sim.content.fun?.tensionAudio?.heartbeat, v = sim.suspicion;
          const bpm = (hb ? [...hb.stages].reverse().find((s) => v >= s.min)?.bpm : undefined) ?? 130;
          a *= 0.55 + 0.45 * Math.cos(2 * Math.PI * Math.min(fair.maxPulseHz, bpm / 60) * this.now);
        }
        this.vig(bk.vignette, a * this.brinkFade * this.aMul());
      }
    }
    const rl = this.def.relief;
    if (out.relief && rl && !this.onRelief?.(sim.suspicion)) {
      const str = getStrings(), k = pickByDay(rl.captionKeys, 'moment-relief-{day}', this.host.day * 7 + this.tr.reliefN);
      if (k && str.has(k)) this.showCap(str.t(k), rl.captionSec);
      const key = rl.sfxNew && audio.knows(rl.sfxNew) ? rl.sfxNew : rl.sfx;
      if (key && this.cue('relief')) this.sound(key, rl.volume, rl.fadeInSec);
    }
  }

  /** 매 프레임(씬 syncView 뒤). 그리기만 */
  update(dt: number, ctx: FrameCtx): void {
    this.now = ctx.t;
    this.g.clear();
    this.stepStart(ctx);
    if (!this.win && !this.caught) this.stepPlay(ctx, dt);
    this.stepTalk(dt);
    this.stepWin(dt);
    this.stepCaught(dt);
    // 결과 테두리(②초록·③빨강, 맥동 없음)
    const rb = this.rb;
    if (rb) {
      rb.age += dt;
      const k = rb.age > rb.hold ? 1 - ramp(rb.age, rb.hold, rb.out) : rb.inSec > 0 ? ramp(rb.age, 0, rb.inSec) : 1;
      this.edge(rb.col, Math.min(this.def.fairness.maxLetterboxPx, rb.px), 1, rb.a * k * this.aMul());
      if (rb.age > rb.hold && k <= 0) this.rb = null;
    }
    // 들썩(플레이어 2px, 씬이 매 프레임 위치를 다시 잡으므로 덧셈만)
    const hp = this.hop;
    if (hp.left > 0) {
      hp.left -= dt;
      this.host.player.y -= Math.round(hp.px * Math.sin(Math.PI * (1 - clamp01(hp.left / hp.sec))));
    }
    this.stepTypos();
    const cp = this.cap;
    if (cp && cp.left > 0) {
      cp.left -= dt;
      const on = cp.left > 0, cam = this.host.scene.cameras.main;
      // T-351: 상단 안전선·상단 줄에 걸리면 발아래로, 가로는 글자 폭만큼 화면 안으로(긴 캡션은 2줄)
      placeHeadComment(cp.text.setVisible(on), cam, this.host.player.x, this.host.player.y - HEAD_DY - spriteLift(this.host.player) - 14, this.host.player.y + 10, this.host.topReservedBottom?.() ?? null);
      const b = textBox(cp.text);
      cp.bg.setPosition(Math.round(b.x) - 3, Math.round(b.y) - 2).setSize(Math.ceil(b.w) + 6, Math.ceil(b.h) + 4).setVisible(on);
    }
  }

  destroy(): void {
    this.host.scene.events.off(Phaser.Scenes.Events.PRE_UPDATE, this.unscale, this);
    audio.clearDucks();
    this.g.destroy();
    this.mark?.destroy();
    this.cap?.text.destroy(); this.cap?.bg.destroy();
    this.clearTypos();
    this.plate?.destroy();
    this.start?.stamp?.text.destroy(); this.start?.stamp?.bg.destroy();
  }
}

/** 글자 기본 배율(정수 배율 글꼴은 생성 때 setScale(n)) — 처음 본 값을 기억 */
const BASE = new WeakMap<object, number>();
function base(t: UIText): number {
  let b = BASE.get(t);
  if (b === undefined) BASE.set(t, (b = t.scaleY));
  return b;
}

/** 글자를 잉크 중심(cx, cy) 기준으로 s배(배치 기준 좌표 bx, by) */
function scaleAbout(t: UIText, s: number, bx: number, by: number, cx: number, cy: number): void {
  t.setScale(base(t) * s).setPosition(Math.round(cx - (cx - bx) * s), Math.round(cy - (cy - by) * s));
}
