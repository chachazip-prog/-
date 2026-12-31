/**
 * T-242 판 화면 소셜 표시(동적 import 청크): 고스트 재생, 경로 기록(쪽지 후보·도전장), 바닥 쪽지 아이콘·HUD 띠 글.
 * 모두 판 상태를 읽기만 한다 — 판정·소리·충돌·NPC 시야·미니맵 영향 0. 기능이 꺼져 있으면 GameScene이 이 모듈을 부르지 않는다.
 */
import Phaser from 'phaser';
import { LOGICAL_WIDTH } from '../config/display';
import { getStrings } from '../content';
import type { DaySim } from '../core/day/daySim';
import { getDataTables } from '../data/loader';
import { color } from '../render/palette';
import { ATLAS_KEY, facing4 } from '../render/sprites';
import { helperNickKey } from '../meta/invite';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, type UIText } from '../ui/pixelText';
import { tk } from '../ui/v4ui';
import { social, type GhostRun } from './index';
import { floorKeyForContent, noteFloorOf } from './floor';
import { GhostRecorder, decodeTrack, fromBase64, trackAt, type GhostTrack } from './ghostPath';
import { pickNotes, type NoteFloor, type ServerNote } from './notes';
import { headLift, spriteLift } from '../render/charMetrics';

const FOOT_PX = 6;
/** 고스트 옅은 파랑(위험색 빨강·주황과 겹치지 않음). 렌더 전용 값 */
const GHOST_TINT = 0xa8c8ff;
/** 바닥 쪽지 깊이(바닥 위·인물 아래) */
const NOTE_DEPTH = -690;
const GHOST_DEPTH = -600;

export interface FxHost {
  readonly scene: Phaser.Scene;
  readonly sim: DaySim;
  toWorld(x: number, y: number): { x: number; y: number };
  /** HUD 아래 띠 글 위치(조작대 위) */
  readonly textY: number;
  /** 컷인·추궁 등 오버레이 중 */
  overlayBusy(): boolean;
  toast(text: string, sec?: number): void;
}

/** T-274 레이스 고스트 1명(표시 전용) */
export interface ExtraGhost { readonly track: GhostTrack; readonly look: number; readonly nick: number; readonly tag: string }

interface GhostView {
  readonly track: GhostTrack;
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly tag: UIText | null;
  readonly base: string;
  doneLeft: number;
  /** 도착 토스트(도전장 1명일 때만) */
  readonly arriveToast: boolean;
}

export interface SocialFxOpts {
  /** T-274 레이스: 경로 기록 강제(올리기용), 쪽지 끔, 고스트 여럿 */
  readonly race?: { readonly ghosts: readonly ExtraGhost[] };
}

export class SocialFx {
  readonly floorKey: string;
  readonly floor: NoteFloor;
  readonly recorder: GhostRecorder | null;
  readonly run: GhostRun | null;
  private ghosts: GhostView[] = [];
  private ghostHidden = false;
  private snitchTag: UIText | null = null;
  private toggle: UiButton | null = null;
  private notes: { n: ServerNote; icon: Phaser.GameObjects.GameObject; text: string; inside: boolean }[] = [];
  /** 이번 판에 글이 뜬 쪽지(결과 화면 '오늘 본 쪽지', 최대 3) */
  readonly seen: ServerNote[] = [];
  private textBg: Phaser.GameObjects.Rectangle | null = null;
  private text: UIText | null = null;
  private textLeft = 0;
  private dead = false;

  constructor(private readonly h: FxHost, run: GhostRun | null, opts: SocialFxOpts = {}) {
    const S = social();
    const c = h.sim.content;
    this.floorKey = floorKeyForContent(c, getDataTables());
    this.floor = noteFloorOf(c);
    this.run = run && run.floorKey === this.floorKey ? run : null;
    // 경로 기록: 도전장(평소 판) 또는 쪽지 후보용. 체험 판은 둘 다 못 하므로 기록하지 않음
    this.recorder = opts.race || ((S.ghost.on || S.notes.on) && !run?.practice) ? new GhostRecorder(S.ghost.rec) : null;
    // T-282 친구 고자질 동료 판: 고스트는 숨기고, 친구 순찰을 도는 동료 머리 위에 '{별명}의 동료'(중립 표현). 기본 동료로 대체된 판은 이름표 없음
    if (this.run?.snitch) { if (this.run.snitch.route) this.snitchTag = addPixelText(h.scene, 0, 0, getStrings().t('live.snitch.tag', { helper: SocialFx.nickText(this.run.look, this.run.nick) }), { role: 'label', color: color('cool') }).setAlpha(0.85).setDepth(GHOST_DEPTH + 1); }
    else if (this.run) this.setupGhost(this.run);
    if (opts.race) {
      for (const g of opts.race.ghosts) this.addGhost(g.track, g.look, g.nick, g.tag, false);
      if (this.ghosts.length > 0) this.addToggle();
    }
    if (S.notes.on && !run?.practice && !opts.race && c.day >= S.notes.minDay) {
      void import('./net').then((m) => m.loadNotes(this.floorKey)).then((list) => {
        // 판 시작(인트로 끝)까지 못 받으면 쪽지 없이 진행. 판 도중에는 새로 그리지 않음
        if (!list || this.dead || h.sim.phase !== 'intro') return;
        this.placeNotes(pickNotes(S.notes, this.floor, list));
      }).catch(() => {});
    }
  }

  private has(f: string): boolean { return this.h.scene.textures.exists(ATLAS_KEY) && this.h.scene.textures.get(ATLAS_KEY).has(f); }

  private setupGhost(run: GhostRun): void {
    const S = social();
    const bin = fromBase64(run.path);
    const track = bin ? decodeTrack(S.ghost.rec, bin) : null;
    if (!track) return;
    const str = getStrings();
    const nk = helperNickKey(v4().helper, { look: run.look, nick: run.nick });
    this.addGhost(track, run.look, run.nick, str.has(nk) ? str.t(nk) : '', true);
    this.addToggle();
  }

  /** 프리셋 별명 문구(레이스 이름표용) */
  static nickText(look: number, nick: number): string {
    const str = getStrings();
    const nk = helperNickKey(v4().helper, { look, nick });
    return str.has(nk) ? str.t(nk) : '';
  }

  private addGhost(track: GhostTrack, lookId: number, _nick: number, tagText: string, arriveToast: boolean): void {
    const S = social();
    const V = v4();
    const look = V.helper.looks.find((l) => l.id === lookId);
    const key = look ? (look.outfit ? `${look.spriteKey}_${look.outfit}` : look.spriteKey) : '';
    const base = key && this.has(`${key}/idle_down`) ? key : this.has('helper_f/idle_down') ? 'helper_f' : this.has('player/idle_down') ? 'player' : '';
    const sc = this.h.scene;
    const sprite = base
      ? sc.add.sprite(0, 0, ATLAS_KEY, `${base}/idle_down`).setOrigin(0.5, 1)
      : sc.add.sprite(0, 0, '__WHITE').setDisplaySize(8, 12).setOrigin(0.5, 1);
    sprite.setAlpha(S.ghost.alpha).setTint(GHOST_TINT).setDepth(GHOST_DEPTH);
    const tag = tagText ? addPixelText(sc, 0, 0, tagText, { role: 'label', color: color('cool') }).setAlpha(0.8).setDepth(GHOST_DEPTH + 1) : null;
    this.ghosts.push({ track, sprite, tag, base, doneLeft: -1, arriveToast });
  }

  private addToggle(): void {
    if (this.toggle || !social().ghost.toggleInPause) return;
    // [임시] 멈춤 메뉴가 없어 HUD 아래 작은 토글 버튼으로 숨기기·보기(사양 §1-3 '멈춤 메뉴')
    this.toggle = new UiButton(this.h.scene, 2, 26, 58, 14, tk(getStrings(), 'ghost.hide'), { depth: 9100, style: 'normal', role: 'label' });
  }

  private placeNotes(list: readonly ServerNote[]): void {
    const S = social(), str = getStrings();
    for (const n of list) {
      const p = S.notes.phrases.find((q) => q.id === n.phrase);
      if (!p) continue;
      const w = this.h.toWorld(n.x + 0.5, n.y + 0.5);
      const icon: Phaser.GameObjects.GameObject = this.has(S.notes.icon)
        ? this.h.scene.add.image(Math.round(w.x), Math.round(w.y), ATLAS_KEY, S.notes.icon).setDepth(NOTE_DEPTH)
        : this.h.scene.add.rectangle(Math.round(w.x), Math.round(w.y), 6, 6, 0xfff4c8, 1).setStrokeStyle(1, color('dark')).setDepth(NOTE_DEPTH); // 아이콘 없으면 대체
      this.notes.push({ n, icon, text: str.has(p.textKey) ? str.t(p.textKey) : '', inside: false });
    }
  }

  /** 지금 글을 띄우면 안 되는 상태(퇴근 단계·컷인·QTE·말걸기·추궁·대표 방문) */
  private textBlocked(): boolean {
    const s = this.h.sim;
    const ceo = s.ceoState !== 'none' && s.ceoState !== 'skipped' && s.ceoState !== 'done' && s.ceoState !== 'cancelled';
    return s.phase === 'leave' || s.phase === 'ended' || this.h.overlayBusy() || s.qteActive || s.floor.player.mode === 'talked' || !!s.excuse || ceo;
  }

  private codeNow(): string {
    const s = this.h.sim;
    if (s.phase === 'leave' && (s.leaveStage === 'elevator' || s.leaveStage === 'lobby')) return 'elevator';
    if (s.phase === 'leave' && s.leaveStage === 'gate') return 'gate';
    if (s.activity) return 'mission';
    const p = s.floor.player;
    if (s.posture === 'seated') return 'sit';
    return p.mode === 'disguised' ? 'disguise' : p.mode === 'moving' ? 'walk' : 'idle';
  }

  update(dt: number): void {
    const s = this.h.sim;
    const playing = s.phase === 'day' || s.phase === 'leave';
    if (this.recorder && playing) this.recorder.feed(s.time, s.floor.player.x, s.floor.player.y, this.codeNow());
    this.updateGhost(dt, playing);
    if (this.snitchTag) {
      const n = s.floor.findNpc((q) => q.def.actorId === 'snitch');
      if (n) { const w = this.h.toWorld(n.x, n.y), tex = this.h.scene.textures; placeText(this.snitchTag, Math.round(w.x), Math.round(w.y) + FOOT_PX - 24 - (tex.exists(ATLAS_KEY) ? headLift(tex.get(ATLAS_KEY), 'snitch') : 0), 0.5, 1); }
      this.snitchTag.setVisible(!!n && s.phase !== 'ended');
    }
    this.updateNotes(dt);
  }

  private updateGhost(dt: number, playing: boolean): void {
    for (const gv of this.ghosts) this.updateOne(gv, dt, playing);
  }

  private updateOne(gv: GhostView, dt: number, playing: boolean): void {
    const g = gv.sprite, tr = gv.track;
    if (gv.doneLeft >= 0) {
      gv.doneLeft -= dt;
      g.setVisible(!this.ghostHidden && gv.doneLeft > 0 && Math.floor(gv.doneLeft * 6) % 2 === 0);
      gv.tag?.setVisible(false);
      return;
    }
    const at = trackAt(tr, playing ? this.h.sim.time : 0);
    if (at.done) {
      gv.doneLeft = social().ghost.exitMarkerSec;
      if (gv.arriveToast && this.h.sim.phase !== 'ended') this.h.toast(tk(getStrings(), 'ghost.arrived'));
      return;
    }
    const w = this.h.toWorld(at.x, at.y);
    const x = Math.round(w.x), y = Math.round(w.y) + FOOT_PX;
    const moving = playing && at.dir !== 0;
    if (gv.base) {
      const f = facing4(at.dir);
      const walk = `${gv.base}/walk_${f}`;
      if (moving && this.h.scene.anims.exists(walk)) { if (g.anims.currentAnim?.key !== walk) g.play(walk); }
      else if (!moving || !this.h.scene.anims.exists(walk)) { g.anims.stop(); if (this.has(`${gv.base}/idle_${f}`)) g.setFrame(`${gv.base}/idle_${f}`); }
    }
    g.setPosition(x, y).setVisible(!this.ghostHidden);
    if (gv.tag) { placeText(gv.tag, x, y - 22 - spriteLift(g), 0.5, 1); gv.tag.setVisible(!this.ghostHidden); }
  }

  private updateNotes(dt: number): void {
    if (this.notes.length === 0) return;
    const S = social().notes;
    const p = this.h.sim.floor.player;
    const px = Math.floor(p.x), py = Math.floor(p.y);
    const blocked = this.textBlocked();
    if (this.textLeft > 0) { this.textLeft -= dt; if (this.textLeft <= 0 || blocked) this.hideText(); }
    for (const e of this.notes) {
      const inside = Math.max(Math.abs(e.n.x - px), Math.abs(e.n.y - py)) <= S.textRadius;
      if (inside && !e.inside && !blocked && this.textLeft <= 0 && e.text) {
        this.showText(e.text, S.textSec);
        if (!this.seen.includes(e.n) && this.seen.length < S.seenMax) this.seen.push(e.n);
      }
      e.inside = inside;
    }
  }

  private showText(t: string, sec: number): void {
    const sc = this.h.scene;
    if (!this.text) {
      this.textBg = sc.add.rectangle(0, 0, 1, 1, 0xfffbea, 0.95).setScrollFactor(0).setDepth(9050).setStrokeStyle(1, color('dark'));
      this.text = addPixelText(sc, 0, 0, '', { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(9051);
      setWrap(this.text, LOGICAL_WIDTH - 32);
    }
    setPixelText(this.text, t);
    placeText(this.text, LOGICAL_WIDTH / 2, this.h.textY, 0.5, 1);
    fitPanel(this.textBg!, this.text, 4, 3);
    this.text.setVisible(true); this.textBg!.setVisible(true);
    this.textLeft = sec;
  }

  private hideText(): void { this.textLeft = 0; this.text?.setVisible(false); this.textBg?.setVisible(false); }

  /** 고스트 숨기기 버튼. 처리했으면 true */
  hit(x: number, y: number): boolean {
    if (!this.toggle || !this.toggle.contains(x, y)) return false;
    this.ghostHidden = !this.ghostHidden;
    this.toggle.setText(tk(getStrings(), this.ghostHidden ? 'ghost.show' : 'ghost.hide'));
    return true;
  }

  /** 결과 화면에서 토글·띠 글 숨김 */
  endRun(): void { this.toggle?.bg.setVisible(false); this.toggle?.label.setVisible(false); this.hideText(); }

  destroy(): void { this.dead = true; }
}
