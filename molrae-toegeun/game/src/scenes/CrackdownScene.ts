/**
 * T-312 마감 챙기는 날(내부 id crackdown) 판 씬(M2~M6, design/manager-scenario-spec.md §2). 판정은 CrackdownSim(코어), 씬은 입력 전달과 그리기만.
 * - 같은 층(그날 DayContent) 그림, 플레이어 = 팀장 자리 시작, 그린 콘 = conePolygon(판정 canSee와 같은 함수)
 * - 4방향 패드 + 행동 버튼(헛기침)만. 키보드 입력 없음
 * - 다른 위협·긴장 요소·방해 이벤트·아이템·동료·이어하기 없음(데이터 crackdown.disabled)
 * - 결과: 별·'마감 점수'를 기존 진행(승진 별·커리어 점수·월급)에 그대로 반영. 월급 2배 버튼은 기존 규칙
 * - 인트로·결과 연출(cineFlow)은 일반 판과 같은 흐름
 */
import Phaser from 'phaser';
import { AdFlow } from '../ads/adFlow';
import { audio } from '../audio/audio';
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, cameraViewNow, deckLiftPx, topLinePx, topSafePx } from '../config/display';
import { getStrings, loadDayContent } from '../content';
import type { PlayerVariant } from '../content/gender';
import { buildCrackdown, crackMemberSprites, crackTitlesEarned } from '../content/scenarioRules';
import { conePolygon } from '../core/vision';
import { CrackdownSim, type CrackEvent, type CrackMemberRt } from '../core/scenario/crackdown';
import type { DayContent } from '../core/day/types';
import { getDataTables } from '../data/loader';
import { applyDayResultV2 } from '../meta/career';
import { buildCrackShare, crackShareKey } from '../meta/resultShare';
import { getPlatform } from '../platform';
import { color, overlay } from '../render/palette';
import { ATLAS_KEY, facing4 } from '../render/sprites';
import { TILE, buildTileLayout } from '../render/tilemap';
import { addTitles, loadProgress, saveProgress } from '../state/progress';
import { bumpCrackTally } from '../state/cine';
import { controlHandOr } from '../state/controlHand';
import { removeAdsEntitled, submitCareerIfNeeded } from '../state/services';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { placeHeadComment } from '../ui/headCaption';
import { Deck } from '../ui/dpad';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, textBox, type UIText } from '../ui/pixelText';
import type { CinePlayer, CineHost } from './cinePlayer';
import { cineOn, goalMarks, goalsToday, logGoals, startCine, resultStage } from './cineFlow';
import { drawGoalRow, GOAL_ROW, goalRowInPanel } from './goalRow';
import { STAGE_ROW, stageRowInPanel } from '../ui/stageBar';
import { goalBoardOf, type GoalResult } from '../content/goals';
import { SceneKey } from './keys';
import type { PrepSceneData } from './PrepScene';
import type { StageSelectData } from './StageSelectScene';
import { scenarioDisplay } from './scenarioUi';
import { debugParam } from '../config/debugQuery';
import { spriteLift } from '../render/charMetrics';

export interface CrackdownSceneData { day: number; playerVariant?: PlayerVariant | null }

const FOOT_PX = 6;
const CONE_RAYS = 14;
const OV = 12000;
const D = { ground: -1000, cone: -800 } as const;

/** T-329: 디버그 쿼리(?seed·?qaBot)는 개발 서버·미리보기 전용 빌드만 */
function urlParam(name: string): string | null {
  return debugParam(name);
}

interface MView { sp: Phaser.GameObjects.Sprite; fx: Phaser.GameObjects.Sprite; base: string; body: 'a' | 'b'; bubble: UIText; bubbleBg: Phaser.GameObjects.Rectangle; sayLeft: number }

export class CrackdownScene extends Phaser.Scene {
  private day = 1;
  private variant: PlayerVariant | null = null;
  private content!: DayContent;
  private sim!: CrackdownSim;
  private offsetX = 0;
  private hasAtlas = false;
  private player!: Phaser.GameObjects.Sprite;
  private playerKey = 'player';
  private views: MView[] = [];
  private cones!: Phaser.GameObjects.Graphics;
  private gfx!: Phaser.GameObjects.Graphics;
  private hudG!: Phaser.GameObjects.Graphics;
  private clockT!: UIText;
  private workT!: UIText;
  private banner!: UIText;
  private bannerBg!: Phaser.GameObjects.Rectangle;
  private bannerRow: Phaser.GameObjects.GameObject[] = [];
  private showBannerRow(on: boolean): void { for (const o of this.bannerRow) (o as unknown as { setVisible(v: boolean): void }).setVisible(on); }
  private pBubble!: UIText;
  private pBubbleBg!: Phaser.GameObjects.Rectangle;
  private pSay = 0;
  private arrows: Phaser.GameObjects.Image[] = [];
  private deck!: Deck;
  private padPtr: number | null = null;
  private actPressed = 0;
  private t = 0;
  private cine: CinePlayer | 'wait' | null = null;
  private ended = false;
  private ovObjects: Phaser.GameObjects.GameObject[] = [];
  private buttons: { b: UiButton; act: () => void }[] = [];
  private resultAge = -1;
  private busy = false;
  private salary = 0;
  private salaryDoubled = false;
  private rewarded = false;
  private ads!: AdFlow;
  private qaBot: { beforeStep: () => void } | null = null;
  private qaPending = false;
  private domCleanup: (() => void) | null = null;

  constructor() { super(SceneKey.Crackdown); }

  init(d: CrackdownSceneData): void {
    this.day = Math.max(1, Math.floor(d.day ?? 1));
    this.variant = d.playerVariant ?? null;
  }

  private has(f: string): boolean { return this.hasAtlas && this.textures.get(ATLAS_KEY).has(f); }
  private img(x: number, y: number, f: string): Phaser.GameObjects.Image { return this.has(f) ? this.add.image(x, y, ATLAS_KEY, f) : this.add.image(x, y, '__WHITE'); }

  create(): void {
    const str = getStrings();
    this.hasAtlas = this.textures.exists(ATLAS_KEY);
    this.content = loadDayContent(this.day, this.variant);
    const warn: string[] = [];
    const cc = buildCrackdown(getDataTables(), this.content, warn);
    for (const w of warn) console.warn(`[crackdown] ${w}`);
    if (!cc) { this.scene.start(SceneKey.Game, { day: this.day, playerVariant: this.variant }); return; }
    this.sim = new CrackdownSim(cc, { view: cameraViewNow() }, urlParam('seed') ?? cc.seed);
    this.ads = new AdFlow(getPlatform());
    this.views = []; this.arrows = []; this.ovObjects = []; this.buttons = [];
    this.ended = false; this.resultAge = -1; this.busy = false; this.salaryDoubled = false; this.rewarded = false; this.t = 0; this.padPtr = null; this.actPressed = 0; this.pSay = 0;
    const map = this.sim.map;
    this.offsetX = map.width * TILE > LOGICAL_WIDTH ? 0 : Math.floor((LOGICAL_WIDTH - map.width * TILE) / 2);
    this.cameras.main.setBackgroundColor(color('dark'));
    this.buildMap();
    this.cones = this.add.graphics().setDepth(D.cone);
    this.gfx = this.add.graphics().setDepth(4000);
    // 플레이어(그림만 성별 변형)
    const sk = this.content.skins;
    this.playerKey = sk && this.has(`${sk.player}/idle_down`) ? sk.player : (sk?.playerFallback ?? this.content.playerSpriteKey ?? 'player');
    this.player = this.add.sprite(0, 0, ATLAS_KEY, `${this.playerKey}/idle_down`).setOrigin(0.5, 1);
    const keys = crackMemberSprites(sk, this.sim.members.length);
    this.sim.members.forEach((_m, i) => {
      const k = keys[i]!;
      const base = this.has(`${k}/idle_down`) ? k : 'bg_a';
      const body: 'a' | 'b' = /^(bg_b|buddy|snitch|guard)/.test(base) ? 'b' : 'a';
      const sp = this.add.sprite(0, 0, ATLAS_KEY, `${base}/idle_up`).setOrigin(0.5, 1);
      const fx = this.add.sprite(0, 0, ATLAS_KEY, `${base}/idle_up`).setOrigin(0.5, 1).setVisible(false);
      const bubbleBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setDepth(5001).setStrokeStyle(1, color('dark')).setVisible(false);
      const bubble = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(5002).setVisible(false);
      setWrap(bubble, 110);
      this.views.push({ sp, fx, base, body, bubble, bubbleBg, sayLeft: 0 });
    });
    this.pBubbleBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setDepth(5001).setStrokeStyle(1, color('dark')).setVisible(false);
    this.pBubble = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(5002).setVisible(false);
    for (let i = 0; i < 4; i++) this.arrows.push(this.img(0, 0, 'ui/edge_down').setScrollFactor(0).setDepth(9000).setVisible(false));
    // HUD(시계·팀 업무)
    this.hudG = this.add.graphics().setScrollFactor(0).setDepth(9100);
    this.clockT = addPixelText(this, 4, 4, '', { role: 'num', color: color('outline') }).setScrollFactor(0).setDepth(9101);
    this.workT = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(9101);
    const ctl = this.content.controls;
    this.deck = new Deck(this, { hand: ctl.handSetting ? controlHandOr(ctl.defaultHand) : ctl.defaultHand, lift: deckLiftPx(), chips: 0, deadZonePx: ctl.deadZonePx, axisHysteresisDeg: ctl.axisHysteresisDeg });
    // 인트로 배너: 일차 + 오늘 모드 + 부제(데이터 문구 키)
    this.bannerBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.94).setScrollFactor(0).setDepth(11000).setStrokeStyle(1, color('dark'));
    this.banner = addPixelText(this, 0, 0, '', { role: 'body', color: color('outline'), align: 'center', lineSpacing: 3 }).setScrollFactor(0).setDepth(11001);
    setWrap(this.banner, LOGICAL_WIDTH - 30);
    const lines = [str.t('day.intro', { n: this.day, weekday: str.t(`day.weekday.${this.content.weekday}`) }), scenarioDisplay.modeLine(str, this.day), scenarioDisplay.modeSub(str, this.day)].filter((x): x is string => !!x);
    setPixelText(this.banner, lines.join('\n'));
    placeText(this.banner, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT * 0.42, 0.5, 0.5);
    fitPanel(this.bannerBg, this.banner, 10, 7);
    // T-343 배너 아래 목표 아이콘 줄
    const gl = (goalBoardOf(getDataTables())?.bannerRow ?? false) !== false ? goalsToday(this.content) : null;
    this.bannerRow = gl && gl.lines.length ? drawGoalRow(this, LOGICAL_WIDTH / 2, this.bannerBg.y + this.bannerBg.height + 14, gl, 11000, null, true) : [];

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    const canvas = this.game.canvas;
    const cancel = () => this.release();
    const vis = () => { if (document.visibilityState !== 'visible') cancel(); };
    canvas.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', vis);
    this.domCleanup = () => { canvas.removeEventListener('pointercancel', cancel); window.removeEventListener('blur', cancel); document.removeEventListener('visibilitychange', vis); };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { audio.stopBgm(); this.domCleanup?.(); this.domCleanup = null; this.input.removeAllListeners(); });
    audio.startBgm();
    // QA 훅(개발 서버 + mock 전용, T-327): ?qaBot=crack|idle → 봇이 판 진행. 프로덕션 빌드에서는 분기째 빠져 봇 청크도 없음
    const qb = urlParam('qaBot');
    this.qaBot = null; this.qaPending = false;
    if (import.meta.env.DEV && getPlatform().name === 'mock' && (qb === 'crack' || qb === 'idle')) {
      const sim = this.sim;
      this.qaPending = true;
      void import('../dev/crackdownBot').then(({ CrackdownBot }) => { if (this.sim === sim) { this.qaBot = new CrackdownBot(sim, qb === 'crack' ? 'active' : 'idle'); this.qaPending = false; } }).catch(() => { this.qaPending = false; });
    }
    if (import.meta.env.DEV) (window as unknown as { __mtCrack?: CrackdownSim }).__mtCrack = this.sim;
    this.cine = null;
    if (cineOn()) {
      this.cine = 'wait';
      void startCine('intro', this.day, this.cineHost('intro'), () => { this.cine = null; this.player.setVisible(true); }, undefined, this.content)
        .then((p) => { if (p && p.active) this.cine = p; else if ((this.cine as unknown) === 'wait') this.cine = null; });
    }
    this.sync(0);
  }

  private buildMap(): void {
    const map = this.sim.map;
    const layout = buildTileLayout(this.content, (f) => this.has(f));
    const rt = this.add.renderTexture(this.offsetX, 0, map.width * TILE, map.height * TILE).setOrigin(0, 0).setDepth(D.ground);
    if (this.hasAtlas) layout.ground.forEach((frame, i) => rt.drawFrame(ATLAS_KEY, frame, (i % map.width) * TILE, Math.floor(i / map.width) * TILE));
    for (const o of layout.objects) {
      if (o.memo) continue;
      this.img(this.offsetX + o.x, o.y, o.frame).setOrigin(0.5, 1).setFlipX(o.flipX === true).setDepth(o.y + (o.depthBias ?? 0));
    }
  }

  private cineHost(slot: 'intro' | 'outro'): CineHost {
    const c = this.content, str = getStrings();
    const foot = (t: { x: number; y: number }) => ({ x: this.offsetX + t.x * TILE + TILE / 2, y: t.y * TILE + TILE / 2 + FOOT_PX });
    return {
      scene: this,
      focusPx: (name) => {
        if (name === 'player') return { x: this.player.x, y: this.player.y };
        if (name === 'team') { const m = this.sim.members[0]; return m ? foot(m.seat) : null; }
        const sp = c.spots[name];
        return sp ? foot(sp.tile) : null;
      },
      spriteKey: (name) => {
        if (name === 'player') return this.playerKey;
        const k = name === 'accomplice' ? c.skins?.byActor['accomplice'] : name === 'teamlead' ? c.skins?.byActor['team_lead'] : name;
        return k && this.has(`${k}/idle_down`) ? k : (this.views[0]?.base ?? 'bg_a');
      },
      text: (key) => {
        if (key === 'day.intro') return [str.t('day.intro', { n: this.day, weekday: str.t(`day.weekday.${c.weekday}`) }), scenarioDisplay.modeLine(str, this.day)].filter(Boolean).join('\n');
        return str.has(key) ? str.t(key, { name: str.t('ui.player_default_name') }) : '';
      },
      sky: slot === 'intro' ? 'wall' : 'point2',
    };
  }

  // ── 입력 ──

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.cine) { if (this.cine !== 'wait') this.cine.tap(); return; }
    if (this.ended) {
      if (this.busy || this.resultAge < this.content.resultInputGuardSec) return;
      const hit = this.buttons.find((x) => x.b.enabled && x.b.contains(p.x, p.y));
      if (hit) { audio.sfx('sfx_tap'); hit.act(); }
      return;
    }
    if (this.padPtr === null && this.deck.hitPad(p.x, p.y)) {
      this.padPtr = p.id;
      this.deck.resetJudge();
      this.sim.setPad(this.deck.judge(p.x, p.y));
      return;
    }
    if (this.deck.hitAction(p.x, p.y)) {
      this.actPressed = 0.15;
      const r = this.sim.pressAction();
      if (r === 'cough') audio.sfx('sfx_tap', 0.8);
    }
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (this.padPtr !== p.id || !p.isDown) return;
    this.sim.setPad(this.deck.judge(p.x, p.y));
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (this.padPtr === p.id) { this.padPtr = null; this.deck.resetJudge(); this.sim.setPad(null); }
  }

  /** 입력 끊김 = 손 뗌(정지) */
  private release(): void { this.padPtr = null; this.deck?.resetJudge(); this.sim?.setPad(null); }

  // ── 진행 ──

  override update(_time: number, delta: number): void {
    if (!this.sim) return;
    const dt = Math.min(delta / 1000, 0.1);
    this.t += dt;
    if (this.cine === null && !this.ended) {
      if (this.qaBot) { this.qaBot.beforeStep(); this.sim.step(); }
      else if (!this.qaPending) this.sim.advance(dt);
    }
    for (const e of this.sim.drainEvents()) this.onEvent(e);
    if (this.resultAge >= 0) this.resultAge += dt;
    this.actPressed = Math.max(0, this.actPressed - dt);
    this.sync(dt);
    const cp = this.cine;
    if (cp && cp !== 'wait') { cp.update(dt); this.player.setVisible(cp.active ? !cp.floorScene : true); }
    // 인트로 배너는 연출이 끝난 뒤(판 시작 전)에만
    if (this.sim.phase === 'intro') { const bv = this.cine === null; this.banner.setVisible(bv); this.bannerBg.setVisible(bv); this.showBannerRow(bv); }
  }

  private say(v: { bubble: UIText; bubbleBg: Phaser.GameObjects.Rectangle }, key: string | null, sec: number, setLeft: (s: number) => void): void {
    const str = getStrings();
    if (!key || !str.has(key)) return;
    setPixelText(v.bubble, str.t(key, { name: str.t('ui.player_default_name') }));
    v.bubble.setVisible(true); v.bubbleBg.setVisible(true);
    setLeft(sec);
  }

  private onEvent(e: CrackEvent): void {
    const vOf = (id: string) => this.views[this.sim.members.findIndex((m) => m.id === id)];
    const sfx = (k: string, vol = 1) => { if (audio.knows(k)) audio.sfx(k, vol); };
    switch (e.type) {
      case 'phase': if (e.phase === 'day') { this.banner.setVisible(false); this.bannerBg.setVisible(false); this.showBannerRow(false); } break;
      case 'tell': {
        const v = vOf(e.member); const act = this.sim.content.def.acts.find((a) => a.id === e.act);
        if (v && act) this.say(v, act.tellKey, Math.max(0.6, act.tellSec + 0.3), (s) => { v.sayLeft = s; });
        break;
      }
      case 'caught': { const v = vOf(e.member); if (v) this.say(v, e.lineKey, 1.8, (s) => { v.sayLeft = s; }); sfx('sfx_gasp', 0.6); break; }
      case 'blockReturn': { const v = vOf(e.member); if (v) this.say(v, e.lineKey, 1.6, (s) => { v.sayLeft = s; }); sfx('sfx_chair_push', 0.5); break; }
      case 'arrive': if (e.where === 'lobby') { const v = vOf(e.member); const k = this.sim.content.def.ui['escapedKey']; if (v && typeof k === 'string') this.say(v, k, 1.6, (s) => { v.sayLeft = s; }); } break;
      case 'cough':
        if (e.stage === 'tell') { this.say({ bubble: this.pBubble, bubbleBg: this.pBubbleBg }, this.sim.content.def.cough.lineKey, 1.0, (s) => { this.pSay = s; }); sfx(this.sim.content.def.cough.sfx, 0.6); }
        break;
      case 'end': void this.onEnd(); break;
      default: break;
    }
  }

  private worldOf(x: number, y: number): { x: number; y: number } { return { x: Math.round(this.offsetX + x * TILE), y: Math.round(y * TILE) + FOOT_PX }; }

  private anim(sp: Phaser.GameObjects.Sprite, key: string, fallback: string): void {
    if (this.anims.exists(key)) { if (sp.anims.currentAnim?.key !== key || !sp.anims.isPlaying) sp.play(key, true); }
    else { sp.anims.stop(); const f = this.has(fallback) ? fallback : this.has(`${fallback}_0`) ? `${fallback}_0` : null; if (f) sp.setFrame(f); }
  }

  private sync(dt: number): void {
    const sim = this.sim;
    const cam = sim.camera;
    this.cameras.main.scrollY = Math.round(cam.top * TILE);
    this.cameras.main.scrollX = cam.scrollsHorizontally ? Math.round(cam.left * TILE) : 0;
    // 플레이어
    const p = sim.player, pw = this.worldOf(p.x, p.y);
    const f4 = facing4(sim.facing);
    this.player.setPosition(pw.x, pw.y).setDepth(pw.y);
    this.anim(this.player, p.mode === 'moving' ? `${this.playerKey}/walk_${f4}` : `${this.playerKey}/idle_${f4}`, `${this.playerKey}/idle_${f4}`);
    if (this.pSay > 0) { this.pSay -= dt; this.placeBubble(this.pBubble, pw, pw.y - 30 - spriteLift(this.player)); fitPanel(this.pBubbleBg, this.pBubble, 3, 2); if (this.pSay <= 0) { this.pBubble.setVisible(false); this.pBubbleBg.setVisible(false); } }
    // 플레이어 콘(그리기 = 판정: conePolygon·canSee 같은 함수). 행동 중인 팀원이 보이면 경고색
    this.cones.clear();
    if (sim.phase !== 'ended') {
      const seeing = sim.members.some((m) => m.seen && (m.state === 'out' || m.state === 'stay'));
      const o = overlay(seeing ? 'cone_alert' : 'cone_boss');
      const poly = conePolygon(sim.map, sim.eye, sim.facing, sim.cone, CONE_RAYS).map((q) => new Phaser.Math.Vector2(this.offsetX + q.x * TILE, q.y * TILE));
      this.cones.fillStyle(o.color, o.alpha).fillPoints(poly, true);
      this.cones.lineStyle(1, o.color, o.edgeAlpha).strokePoints(poly, true);
    }
    // 팀원
    this.gfx.clear();
    let ai = 0;
    sim.members.forEach((m, i) => {
      const v = this.views[i]!;
      const w = this.worldOf(m.x, m.y);
      const gone = m.state === 'gone';
      v.sp.setVisible(!gone).setPosition(w.x, w.y).setDepth(w.y);
      v.fx.setVisible(false);
      const mf = facing4(m.facing);
      this.memberPose(m, v, mf, w);
      // 들킴 게이지(머리 위 막대, 코드 드로잉)
      if (m.gauge > 0 && !gone) {
        const gx = w.x - 7, gy = w.y - 27 - spriteLift(v.sp);
        this.gfx.fillStyle(0xffffff, 1).fillRect(gx - 1, gy - 1, 16, 4);
        this.gfx.fillStyle(color(m.gauge > 0.66 ? 'point' : 'point2'), 1).fillRect(gx, gy, Math.round(14 * m.gauge), 2);
      }
      if (v.sayLeft > 0) {
        v.sayLeft -= dt;
        this.placeBubble(v.bubble, w, w.y - 30 - spriteLift(v.sp)); fitPanel(v.bubbleBg, v.bubble, 3, 2);
        if (v.sayLeft <= 0) { v.bubble.setVisible(false); v.bubbleBg.setVisible(false); }
      }
      // 화면 밖 전조 화살표(전조 내내 = ≥ 0.4초 선행)
      if (m.state === 'tell' && !m.onScreen && ai < this.arrows.length) {
        const a = this.arrows[ai++]!;
        const sy = w.y - this.cameras.main.scrollY;
        const top = sy < LOGICAL_HEIGHT / 2;
        a.setVisible(true).setAngle(top ? 180 : 0).setPosition(Math.max(10, Math.min(LOGICAL_WIDTH - 10, w.x - this.cameras.main.scrollX)), top ? HUD_TOP_PX + 9 : this.deck.layout.top - 9);
      }
    });
    for (let k = ai; k < this.arrows.length; k++) this.arrows[k]!.setVisible(false);
    // HUD
    const str = getStrings();
    const g = this.hudG;
    g.clear().fillStyle(0xffffff, 0.94).fillRect(0, 0, LOGICAL_WIDTH, HUD_TOP_PX).fillStyle(color('outline'), 1).fillRect(0, HUD_TOP_PX - 1, LOGICAL_WIDTH, 1);
    const cm = Math.round(sim.clockMin);
    setPixelText(this.clockT, `${String(Math.floor(cm / 60)).padStart(2, '0')}:${String(cm % 60).padStart(2, '0')}`);
    placeText(this.clockT, 6, HUD_TOP_PX / 2, 0, 0.5);
    const wl = this.sim.content.def.work.labelKey;
    setPixelText(this.workT, str.has(wl) ? str.t(wl) : '');
    placeText(this.workT, 52, HUD_TOP_PX / 2, 0, 0.5);
    const bx = 56 + Math.ceil(this.workT.width), bw = LOGICAL_WIDTH - bx - 8;
    g.fillStyle(color('light'), 1).fillRect(bx, 9, bw, 6);
    // T-324(D-226): 막대 최대 = max(1, ★2·★3 업무 기준) × 1.1(★3 눈금 너머가 보이게). 기준선 눈금 = byRank 반영값(표시만, 판정 무관)
    const st = this.sim.content.def.stars;
    const need = (k: string) => (typeof st[k] === 'number' ? st[k] as number : null);
    const n2 = need('s2NeedWork'), n3 = need('s3NeedWork');
    const barMax = Math.max(1, n2 ?? 0, n3 ?? 0) * 1.1;
    g.fillStyle(color(n2 !== null && sim.work >= n2 ? 'green' : 'cool'), 1).fillRect(bx, 9, Math.round(bw * Math.min(1, sim.work / barMax)), 6);
    for (const n of [n2, n3]) if (n !== null && n > 0) g.fillStyle(color('outline'), 1).fillRect(bx + Math.round(bw * n / barMax), 7, 1, 10);
    g.lineStyle(1, color('outline'), 1).strokeRect(bx + 0.5, 9.5, bw - 1, 5);
    // 조작대(행동 버튼 = 헛기침)
    const cg = this.sim.content.def.cough;
    const ready = sim.phase === 'day' && sim.coughCooldown <= 0 && sim.coughTell <= 0;
    this.deck.update(this.t, {
      padInput: null, locked: sim.phase !== 'day', freeze: null,
      action: { kind: 'none', rank: 9, icon: 'cough', labelKey: cg.buttonKey, focus: false, enabled: ready },
      actionPressed: this.actPressed > 0, pulseAction: false, pulsePad: false, handRelease: false,
      padText: '', actionLabel: str.has(cg.buttonKey) ? str.t(cg.buttonKey) : '',
    });
  }

  /** 머리 위 말풍선. 화면에 있는 인물인데 위 자리가 HUD·세이프 에어리어에 가리면 발 아래로(BUG-077, 표시 전용) */
  private placeBubble(t: UIText, foot: { x: number; y: number }, aboveY: number): void {
    const cam = this.cameras.main;
    const hidden = foot.y > cam.scrollY + topLinePx() && Math.round(aboveY) - textBox(t).h < cam.scrollY + topSafePx() + 2;
    if (hidden) placeHeadComment(t, cam, foot.x, aboveY, foot.y + 4);
    else placeText(t, foot.x, aboveY, 0.5, 1);
  }

  /** 팀원 자세(그림 전용). 새 그림이 없으면 기존 그림 */
  private memberPose(m: CrackMemberRt, v: MView, mf: string, w: { x: number; y: number }): void {
    const b = v.base;
    const sitFrame = `${b}/sit_type`;
    switch (m.state) {
      case 'work': this.anim(v.sp, sitFrame, `${b}/idle_${m.seatFacing}`); break;
      case 'tell': {
        const tv = m.act?.act.tellVisual ?? '';
        if (tv === 'stretch') this.anim(v.sp, `${b}/sit_stretch`, `${b}/idle_${m.seatFacing}`);
        else if (tv === 'look_around') { v.sp.anims.stop(); const f = `${b}/idle_${Math.floor(this.t * 4) % 2 === 0 ? 'left' : 'right'}`; if (this.has(f)) v.sp.setFrame(f); }
        else {
          this.anim(v.sp, sitFrame, `${b}/idle_${m.seatFacing}`);
          const k = `fx/${tv}/${v.body}`;
          if (this.anims.exists(k) || this.has(`${k}_0`)) { v.fx.setVisible(true).setPosition(w.x, w.y).setDepth(w.y + 0.1); this.anim(v.fx, k, `${k}_0`); }
        }
        break;
      }
      case 'stay':
        if (m.act?.act.id === 'phone' && this.has(`fx/phone_game/${v.body}`)) { this.anim(v.sp, sitFrame, `${b}/idle_${m.seatFacing}`); v.fx.setVisible(true).setPosition(w.x, w.y).setDepth(w.y + 0.1).anims.stop(); v.fx.setFrame(`fx/phone_game/${v.body}`); }
        else this.anim(v.sp, `${b}/idle_${mf}`, `${b}/idle_${mf}`);
        break;
      case 'out': case 'back':
        if (m.blocked) this.anim(v.sp, `${b}/idle_${mf}`, `${b}/idle_${mf}`);
        else this.anim(v.sp, `${b}/walk_${mf}`, `${b}/idle_${mf}`);
        break;
      default: this.anim(v.sp, `${b}/idle_${mf}`, `${b}/idle_${mf}`); break;
    }
  }

  // ── 결과 ──

  private async onEnd(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.release();
    const r = this.sim.result!;
    if (cineOn()) {
      this.cine = 'wait';
      await new Promise<void>((res) => {
        void startCine('outro', this.day, this.cineHost('outro'), () => { this.cine = null; this.player.setVisible(true); res(); }, { outcome: r.stars >= 1 ? 'leave' : 'overtime', stars: r.stars, caughtBy: null, crackWork: r.work, allTogether: r.allTogether }, this.content, this.goalRes())
          .then((p) => { if (p && p.active) this.cine = p; });
      });
    }
    if (this.scene.isActive()) await this.showResult();
  }

  private panel(text: string, cy: number): { bg: Phaser.GameObjects.Rectangle; bottom: number } {
    const bg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.96).setScrollFactor(0).setDepth(OV).setStrokeStyle(1, color('dark'));
    const t = addPixelText(this, 0, 0, text, { role: 'label', color: color('outline'), align: 'center', lineSpacing: 3 }).setScrollFactor(0).setDepth(OV + 1);
    setWrap(t, LOGICAL_WIDTH - 36);
    placeText(t, LOGICAL_WIDTH / 2, cy, 0.5, 0.5);
    fitPanel(bg, t, 10, 8);
    this.ovObjects.push(bg, t);
    return { bg, bottom: Math.round(t.getBounds().bottom) };
  }

  /** 새 칭호 리본(GameScene·FunFx.titleRibbon과 같은 그림: fun.titles.badgeFrame, 없으면 도형). 패널 위 끝 가운데, 화면 위로 잘리지 않게 */
  private titleRibbon(name: string, panelBg: Phaser.GameObjects.Rectangle): void {
    const frame = this.content.fun?.titles?.badgeFrame ?? 'ui/title_ribbon';
    const fh = this.has(frame) ? this.textures.get(ATLAS_KEY).get(frame).height : 14;
    const minTop = Math.max(0, Math.ceil(fh / 2) - 4) + 1;
    const t0 = panelBg.y;
    if (t0 < minTop) for (const o of this.ovObjects) (o as unknown as { y: number }).y += minTop - t0;
    const cx = LOGICAL_WIDTH / 2, cy = Math.round(panelBg.y) + 4;
    let ty = cy;
    if (this.has(frame)) {
      const im = this.add.image(cx, cy, ATLAS_KEY, frame).setScrollFactor(0).setDepth(OV + 3);
      ty = Math.round(cy - im.height / 2 + 8);
      this.ovObjects.push(im);
    }
    const t = addPixelText(this, 0, 0, name, { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(OV + 4);
    placeText(t, cx, ty, 0.5, 0.5);
    if (!this.has(frame)) {
      const bg = this.add.rectangle(0, 0, 1, 1, color('point2'), 1).setScrollFactor(0).setDepth(OV + 3).setStrokeStyle(1, color('wood_sh'));
      fitPanel(bg, t, 8, 3);
      this.ovObjects.push(bg);
    }
    this.ovObjects.push(t);
  }

  private button(x: number, y: number, w: number, text: string, act: () => void): UiButton {
    const b = new UiButton(this, x, y, w, 26, text, { depth: OV + 2, style: 'normal', role: 'label' });
    this.buttons.push({ b, act });
    return b;
  }

  /** T-343 목표 판정 재료(마감 날: 팀 업무 게이지·함께 마감) */
  private goalRes(): GoalResult {
    const r = this.sim.result!;
    return { outcome: r.stars >= 1 ? 'leave' : 'overtime', work: r.work, quota: 0, missionsDone: 0, missionsRequired: 0, caughtBy: null, crackWork: r.work, allTogether: r.allTogether };
  }

  private async showResult(): Promise<void> {
    const r = this.sim.result!;
    const str = getStrings();
    const V = v4();
    const st = getPlatform().storage;
    this.busy = true;
    // 진행 반영: 별은 승진 별에, 마감 점수는 커리어 점수(날짜별 최고 합)에. 이어하기 없음
    const p0 = await loadProgress(st);
    const res = applyDayResultV2(p0, { ...V.stages, enabled: V.flags.stages }, V.leaderboard, this.day, { stars: r.stars, slackPoints: r.score, continued: false });
    await saveProgress(st, res.progress);
    // T-335: GameScene과 같게 실제로 제출됐을 때만 '랭킹 반영'(오프라인 토스·제출 실패면 커리어 점수만)
    let submitted = false;
    if (V.flags.leaderboard && res.careerDelta >= 0) {
      await submitCareerIfNeeded();
      submitted = (await loadProgress(st)).careerScoreSubmitted >= res.progress.careerScore && res.careerDelta > 0;
    }
    // 칭호(T-335): fun.titles 중 source 'scenario.crackdown.titles.<id>'를 crackdown.titles 기준(★3 횟수·함께 마감 횟수 누적, mt.crack.v1)으로 해금. 게임 안 표시만
    const tl = await bumpCrackTally(st, r.stars, r.allTogether);
    const funList = this.content.fun?.titles?.list ?? Object.keys(this.sim.content.def.titles).map((id) => ({ id, nameKey: `title.${id}.name`, source: `scenario.crackdown.titles.${id}` }));
    const got = crackTitlesEarned(funList, this.sim.content.def.titles, tl);
    const fresh = got.length > 0 ? await addTitles(st, got) : [];
    const freshName = fresh.map((id) => funList.find((t) => t.id === id)?.nameKey).find((k): k is string => !!k && str.has(k));
    const titleName = freshName ? str.t(freshName) : '';
    if (!this.scene.isActive()) return;
    const sc = this.content.scoring;
    this.salary = Math.round(sc.salaryBase * (sc.starMultiplier[r.stars] ?? 1)) + Math.floor(r.score / Math.max(1, sc.slackPointsPerWon));
    const ui = this.sim.content.def.ui;
    const sk = typeof ui['scoreLabelKey'] === 'string' ? ui['scoreLabelKey'] : 'crack.score_label';
    const wl = this.sim.content.def.work.labelKey;
    const g = (goalBoardOf(getDataTables())?.resultRow ?? false) !== false ? goalsToday(this.content) : null;
    const gm = g && g.lines.length ? goalMarks(g, this.goalRes()) : null;
    if (g) logGoals('result', g, this.goalRes());
    const stage = resultStage(this.day, r.stars);
    const lines = [
      // GameScene과 같은 fresh 경로: 리본 자리 한 줄 + '새 칭호!' 줄(이름은 리본에)
      titleName ? ' ' : '', titleName ? str.t('result.new_title') : '',
      str.has(r.titleKey) ? str.t(r.titleKey) : '',
      gm ? GOAL_ROW : '',
      stage ? STAGE_ROW : '',
      str.t('result.stars', { n: r.stars }),
      str.has(sk) ? str.t(sk, { n: r.score }) : '',
      str.has(wl) && !gm ? `${str.t(wl)} ${Math.round(r.work * 100)}%` : '',
      V.flags.leaderboard ? (res.careerDelta > 0 ? (submitted ? str.t('lb.career_up', { n: res.careerDelta }) : str.t('lb.career_score', { n: res.progress.careerScore.toLocaleString('ko-KR') })) : str.t('lb.career_same', { n: res.progress.bestRankedSlack[String(this.day)] ?? 0 })) : '',
      res.promotedTo ? str.t('result.promotion_ready') : res.promoWaitStars ? str.t('result.promotion_short', { n: res.promoWaitStars }) : '',
    ].filter((x) => x !== '');
    const { bg: panelBg, bottom } = this.panel(lines.join('\n'), LOGICAL_HEIGHT * 0.3);
    const body = this.ovObjects[this.ovObjects.length - 1] as UIText;
    if (stage) this.ovObjects.push(...stageRowInPanel(this, body, lines, stage.model, stage.done, OV + 1));
    if (g && gm) {
      // T-343 목표 줄(팀 업무·함께 마감)
      this.ovObjects.push(...goalRowInPanel(this, body, lines, g, OV + 1, { done: gm.done, mark: gm.mark ? str.t(`goal.mark.${gm.mark}`) : null, caught: gm.mark === 'caught' }));
    }
    if (titleName) this.titleRibbon(titleName, panelBg);
    const sal = addPixelText(this, 0, 0, str.t('result.salary', { n: this.salary }), { role: 'body', color: color('outline') }).setScrollFactor(0).setDepth(OV + 1);
    placeText(sal, LOGICAL_WIDTH / 2, bottom + 10, 0.5, 0.5);
    this.ovObjects.push(sal);
    // 버튼은 실제 높이(긴 문구 줄바꿈)대로 쌓는다. 월급 2배(보상형, 결과 연동 토스포인트 없음)는 맨 위
    let y = bottom + 20;
    if (this.salary > 0 && (await this.ads.canOffer('salary_double'))) {
      if (!this.scene.isActive()) return;
      const lbl = str.t(this.ads.placement('salary_double')?.labelKey ?? 'ad.salary_double');
      const b = this.button(22, y, LOGICAL_WIDTH - 44, lbl, () => {
        this.busy = true; b.setEnabled(false);
        void this.ads.showRewarded('salary_double').then((rr) => {
          this.busy = false;
          if (!this.scene.isActive()) return;
          if (rr === 'rewarded') { this.salaryDoubled = true; this.rewarded = true; b.setVisible(false); b.enabled = false; setPixelText(sal, str.t('result.salary', { n: this.salary * 2 })); placeText(sal, LOGICAL_WIDTH / 2, bottom + 10, 0.5, 0.5); }
          else if (rr === 'unavailable') { b.setVisible(false); b.enabled = false; }
          else b.setEnabled(true);
        });
      });
      y += b.h + 5;
    }
    const half = Math.floor((LOGICAL_WIDTH - 44 - 6) / 2);
    const nextOk = !V.flags.stages || res.progress.unlockedDay >= this.day + 1;
    const row: UiButton[] = [];
    if (nextOk) row.push(this.button(22, y, half, str.t('ui.next_day'), () => { void this.finish('next'); }));
    row.push(this.button(22 + row.length * (half + 6), y, half, str.t(V.flags.stages ? 'result.replay' : 'ui.retry'), () => { void this.finish('replay'); }));
    if (V.flags.stages) {
      const sx = 22 + row.length * (half + 6);
      if (sx + half > LOGICAL_WIDTH - 22) { y += Math.max(...row.map((b) => b.h)) + 5; row.length = 0; }
      row.push(this.button(row.length === 0 ? 22 : sx, y, half, str.t('result.to_select'), () => { void this.finish('select'); }));
    }
    // T-318 결과 공유(보상 없음, D-021): 기존 일반 공유 어댑터(shareText·createLink)만. 미지원이면 버튼 없음. 줄에 빈칸이 있으면 같은 줄에
    const share = getPlatform().share;
    const shareKey = crackShareKey(str, ui, r.stars);
    if (share.isSupported() && shareKey) {
      const sx = 22 + row.length * (half + 6);
      const same = sx + half <= LOGICAL_WIDTH - 22;
      if (!same) { y += Math.max(...row.map((b) => b.h)) + 5; row.length = 0; }
      let sending = false;
      const sb = this.button(same ? sx : 22, y, same ? half : LOGICAL_WIDTH - 44, str.t('ui.share'), () => {
        if (sending) return;
        sending = true; sb.setEnabled(false);
        void (async () => {
          const link = await share.createLink('').catch(() => null);
          const ok = await share.shareText(buildCrackShare(str, shareKey, link)).catch(() => false);
          sending = false;
          if (!this.scene.isActive()) return;
          sb.setEnabled(true);
          if (!ok && str.has('share.failed')) void this.toast(str.t('share.failed'), 1.6);
        })();
      });
      row.push(sb);
    }
    y += Math.max(...row.map((b) => b.h));
    const px = Math.min(panelBg.x, 16), pr = Math.max(panelBg.x + panelBg.width, LOGICAL_WIDTH - 16);
    panelBg.setPosition(px, panelBg.y).setSize(pr - px, Math.ceil(y + 8 - panelBg.y));
    this.resultAge = 0;
    this.busy = false;
  }

  /** 화면 위쪽 짧은 안내(광고 예고·공유 실패) */
  private toast(text: string, sec: number): Promise<void> {
    return new Promise<void>((res) => {
      const t = addPixelText(this, 0, 0, text, { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(OV + 11);
      setWrap(t, LOGICAL_WIDTH - 40); placeText(t, LOGICAL_WIDTH / 2, topLinePx() + 14, 0.5, 0);
      const bg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.97).setScrollFactor(0).setDepth(OV + 10).setStrokeStyle(1, color('point2'));
      fitPanel(bg, t, 5, 4);
      this.time.delayedCall(sec * 1000, () => { t.destroy(); bg.destroy(); res(); });
    });
  }

  private async finish(target: 'next' | 'replay' | 'select'): Promise<void> {
    this.busy = true;
    for (const b of this.buttons) b.b.setEnabled(false);
    const platform = getPlatform();
    const prog = await loadProgress(platform.storage);
    await saveProgress(platform.storage, { ...prog, wallet: prog.wallet + this.salary * (this.salaryDoubled ? 2 : 1) });
    this.game.events.emit('mt-day-finished', { day: this.day, result: this.sim.result });
    await this.ads.afterGame(this.rewarded, (key, sec) => this.toast(getStrings().t(key), sec), await removeAdsEntitled(), this.sim.result?.timeSec ?? 0);
    if (!this.scene.isActive()) return;
    const day = target === 'next' ? this.day + 1 : this.day;
    if (target === 'select') this.scene.start(SceneKey.StageSelect, { playerVariant: this.variant, day: this.day } satisfies StageSelectData);
    else this.scene.start(SceneKey.Prep, { day, playerVariant: this.variant } satisfies PrepSceneData);
  }
}
