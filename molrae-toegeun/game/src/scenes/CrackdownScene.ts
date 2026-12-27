/**
 * T-312 마감 챙기는 날(내부 id crackdown) 판 씬(M2~M6, design/manager-scenario-spec.md §2). 판정은 CrackdownSim(코어), 씬은 입력 전달과 그리기만.
 * - 같은 층(그날 DayContent) 그림, 플레이어 = 팀장 자리 시작, 그린 콘 = conePolygon(판정 canSee와 같은 함수)
 * - 4방향 패드 + 행동 버튼(헛기침)만. 키보드 입력 없음
 * - 다른 위협·긴장 요소·방해 이벤트·아이템·동료·이어하기 없음(데이터 crackdown.disabled)
 * - 결과: 별·'마감 점수'를 기존 진행(승진 별·커리어 점수·월급)에 그대로 반영. 월급 2배 버튼은 기존 규칙
 * - 인트로·결과 연출(cineFlow)은 일반 판과 같은 흐름
 */
import Phaser from 'phaser';
import { teaserLine } from '../content/teaser';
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
import { bakeFloorLight } from '../render/floorLight';
import { addTitles, loadProgress, saveProgress } from '../state/progress';
import { firstN, stampFx, stampToday } from './funXFx';
import { freshStats } from '../core/day/fun';
import { bumpCrackTally } from '../state/cine';
import { controlHandOr } from '../state/controlHand';
import { removeAdsEntitled, submitCareerIfNeeded } from '../state/services';
import { v4 } from '../state/v4';
import { UiButton } from '../ui/button';
import { placeHeadComment } from '../ui/headCaption';
import { deckLayout, type DeckLayout } from '../ui/deckLayout';
import { TapBar } from '../ui/tapBar';
import { onPlayfield, tapTile } from '../input/tapTile';
import { addPixelText, fitPanel, placeText, setPixelText, setWrap, textBox, type UIText } from '../ui/pixelText';
import type { CinePlayer, CineHost } from './cinePlayer';
import { cineOn, goalMarks, goalsToday, logGoals, startCine, startIntro, resultStage } from './cineFlow';
import { drawGoalRow, GOAL_ROW, goalRowInPanel } from './goalRow';
import { applyPlayerPalette } from '../render/playerPalette';
import { EvoOverlay, evoNow } from '../render/evoSprite';
import { BigHead, type Mood } from '../render/bigHead';
import { crackdownMarks, exitPath, prologueOf } from '../content/prologue';
import { stageBarModel } from '../meta/stageBar';
import { ProloguePlayer } from './prologueFx';
import { STAGE_ROW, stageRowInPanel } from '../ui/stageBar';
import { goalBoardOf, type GoalResult } from '../content/goals';
import { SceneKey } from './keys';
import type { PrepSceneData } from './PrepScene';
import type { StageSelectData } from './StageSelectScene';
import { scenarioDisplay } from './scenarioUi';
import { debugParam } from '../config/debugQuery';
import { spriteLift } from '../render/charMetrics';
import { reduceFxNow, vibrate } from '../state/fxSettings';

export interface CrackdownSceneData { day: number; playerVariant?: PlayerVariant | null }

const FOOT_PX = 6;
const CONE_RAYS = 14;
const OV = 12000;
const D = { ground: -1000, cone: -800 } as const;

/** T-329: 디버그 쿼리(?seed·?qaBot)는 개발 서버·미리보기 전용 빌드만 */
function urlParam(name: string): string | null {
  return debugParam(name);
}

interface MView { sp: Phaser.GameObjects.Sprite; head: BigHead | null; fx: Phaser.GameObjects.Sprite; base: string; body: 'a' | 'b'; bubble: UIText; bubbleBg: Phaser.GameObjects.Rectangle; sayLeft: number; ic?: Phaser.GameObjects.Image | null; ret?: Phaser.GameObjects.Image | null; tv?: string; hop?: number; brinked?: boolean }
type Bub = { bubble: UIText; bubbleBg: Phaser.GameObjects.Rectangle };
const tint = (t: UIText, c: number) => { if (t instanceof Phaser.GameObjects.BitmapText) t.setTint(c); else (t as Phaser.GameObjects.Text).setColor(`#${c.toString(16).padStart(6, '0')}`); };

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
  private deck!: DeckLayout;
  private bar!: TapBar;
  /** T-428 경로 미리보기 남은 시간 */
  private previewLeft = 0;
  private destMark: Phaser.GameObjects.Sprite | null = null;
  private actPressed = 0;
  private t = 0;
  private cine: CinePlayer | ProloguePlayer | 'wait' | null = null;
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
  /** T-406 A·B·C 그리기 상태(판정은 CrackdownSim) */
  private dirSp: Phaser.GameObjects.Sprite | null = null;
  private dirKey = 'exec_m';
  private dBub: Bub & { left: number } | null = null;
  private strip: { bg: Phaser.GameObjects.Rectangle; t: UIText; left: number } | null = null;
  private rateT = -1;
  private freeze = 0;
  private pHop = 0;
  private cut: (() => void) | null = null;
  private snack: Phaser.GameObjects.Image | null = null;
  private snackArrow = 0;
  /** T-409 말풍선 시작 순서(겹치면 나중 것을 비켜 놓음, 표시 전용) */
  private sayAt = new Map<UIText, number>();
  private saySeq = 0;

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
    // T-438 지도 프롤로그: 근무 시작까지 introAfterSec만
    const pdef = prologueOf(getDataTables());
    this.content = loadDayContent(this.day, this.variant);
    if (pdef) this.content = { ...this.content, introSec: pdef.introAfterSec };
    const warn: string[] = [];
    const cc = buildCrackdown(getDataTables(), this.content, warn);
    for (const w of warn) console.warn(`[crackdown] ${w}`);
    if (!cc) { this.scene.start(SceneKey.Game, { day: this.day, playerVariant: this.variant }); return; }
    this.sim = new CrackdownSim(cc, { view: cameraViewNow() }, urlParam('seed') ?? cc.seed);
    this.ads = new AdFlow(getPlatform());
    this.views = []; this.arrows = []; this.ovObjects = []; this.buttons = [];
    this.ended = false; this.resultAge = -1; this.busy = false; this.salaryDoubled = false; this.rewarded = false; this.t = 0; this.actPressed = 0; this.pSay = 0;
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
    // T-429 진화 외형(최고 직급). 꺼짐 = 기존 그대로
    const evo = evoNow();
    if (evo) { applyPlayerPalette(this, this.playerKey, evo.look.palette); new EvoOverlay(this, this.player, this.playerKey, evo); }
    const big = this.hasAtlas && BigHead.available(this);
    if (big) new BigHead(this, this.player, evo?.look.hair ?? 0);
    const keys = crackMemberSprites(sk, this.sim.members.length);
    this.sim.members.forEach((_m, i) => {
      const k = keys[i]!;
      const base = this.has(`${k}/idle_down`) ? k : 'bg_a';
      const body: 'a' | 'b' = /^(bg_b|buddy|snitch|guard)/.test(base) ? 'b' : 'a';
      const sp = this.add.sprite(0, 0, ATLAS_KEY, `${base}/idle_up`).setOrigin(0.5, 1);
      const head = big ? new BigHead(this, sp) : null;
      const fx = this.add.sprite(0, 0, ATLAS_KEY, `${base}/idle_up`).setOrigin(0.5, 1).setVisible(false);
      const bubbleBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setDepth(5001).setStrokeStyle(1, color('dark')).setVisible(false);
      const bubble = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(5002).setVisible(false);
      setWrap(bubble, 110);
      // T-406 업무 스타일 아이콘(머리 오른쪽)·돌아오는 중 아이콘(머리 왼쪽). 그림이 없으면 숨김/대체
      const tk = this.sim.content.mood?.traitRaw?.list?.[this.sim.members[i]!.trait ?? '']?.icon;
      const rr = this.sim.content.fin?.raw.ui?.returning ?? {};
      const rk = this.has(rr.icon) ? rr.icon : rr.iconFallback;
      this.views.push({ sp, head, fx, base, body, bubble, bubbleBg, sayLeft: 0, ic: tk && this.has(tk) ? this.add.image(0, 0, ATLAS_KEY, tk).setDepth(5000) : null, ret: this.sim.content.fin && this.has(rk) ? this.add.image(0, 0, ATLAS_KEY, rk).setDepth(5000).setVisible(false) : null });
    });
    const ins = this.sim.content.insp;
    if (ins) {
      const k = this.content.skins?.byActor['director'];
      this.dirKey = k && this.has(`${k}/idle_down`) ? k : 'exec_m';
      this.dirSp = this.add.sprite(0, 0, ATLAS_KEY, `${this.dirKey}/idle_down`).setOrigin(0.5, 1).setVisible(false);
      if (big) new BigHead(this, this.dirSp);
      const bubbleBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setDepth(5001).setStrokeStyle(1, color('dark')).setVisible(false);
      const bubble = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(5002).setVisible(false);
      setWrap(bubble, 120);
      this.dBub = { bubble, bubbleBg, left: 0 };
    }
    const sb = this.sim.content.mood?.raw.event?.prop, cf = this.sim.content.coffee;
    if (sb && cf && this.has(sb)) { const w = this.worldOf(cf.x + 0.5, cf.y + 0.5); this.snack = this.add.image(w.x, w.y - 8, ATLAS_KEY, sb).setOrigin(0.5, 1).setDepth(w.y - 1).setVisible(false); }
    this.pBubbleBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.92).setDepth(5001).setStrokeStyle(1, color('dark')).setVisible(false);
    this.pBubble = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setDepth(5002).setVisible(false);
    for (let i = 0; i < 4; i++) this.arrows.push(this.img(0, 0, 'ui/edge_down').setScrollFactor(0).setDepth(9000).setVisible(false));
    // HUD(시계·팀 업무)
    this.hudG = this.add.graphics().setScrollFactor(0).setDepth(9100);
    this.clockT = addPixelText(this, 4, 4, '', { role: 'num', color: color('outline') }).setScrollFactor(0).setDepth(9101);
    this.workT = addPixelText(this, 0, 0, '', { role: 'label', color: color('outline') }).setScrollFactor(0).setDepth(9101);
    const ctl = this.content.controls;
    this.deck = deckLayout(ctl.handSetting ? controlHandOr(ctl.defaultHand) : ctl.defaultHand, deckLiftPx(), 0);
    this.bar = new TapBar(this, this.deck, this.sim.content.tap?.contextSizePx ?? 36);
    this.previewLeft = 0;
    this.destMark = this.has('fx/dest_0') ? this.add.sprite(0, 0, ATLAS_KEY, 'fx/dest_0').setVisible(false) : null;
    if (this.anims.exists('fx/dest')) this.destMark?.play('fx/dest');
    // 인트로 배너: 일차 + 오늘 모드 + 부제(데이터 문구 키)
    this.bannerBg = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0.94).setScrollFactor(0).setDepth(11000).setStrokeStyle(1, color('dark'));
    this.banner = addPixelText(this, 0, 0, '', { role: 'body', color: color('outline'), align: 'center', lineSpacing: 3 }).setScrollFactor(0).setDepth(11001);
    setWrap(this.banner, LOGICAL_WIDTH - 30);
    // T-406 C: 인트로 카드 아래 '오늘의 팀 분위기 · 이름' + 설명 1줄(판 중에는 표시 없음)
    const mo = this.sim.content.mood, mk = (k: unknown) => (typeof k === 'string' && str.has(k) ? str.t(k, { mood: str.has(mo?.raw.nameKey) ? str.t(mo!.raw.nameKey) : '' }) : '');
    const lines = [str.t('day.intro', { n: this.day, weekday: str.t(`day.weekday.${this.content.weekday}`) }), scenarioDisplay.modeLine(str, this.day), scenarioDisplay.modeSub(str, this.day), mo?.raw.nameKey ? mk(mo.label) : '', mk(mo?.raw.descKey)].filter((x): x is string => !!x);
    setPixelText(this.banner, this.balanceLines(lines, LOGICAL_WIDTH - 30).join('\n'));
    placeText(this.banner, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT * 0.42, 0.5, 0.5);
    fitPanel(this.bannerBg, this.banner, 10, 7);
    // T-343 배너 아래 목표 아이콘 줄
    const gl = !pdef && (goalBoardOf(getDataTables())?.bannerRow ?? false) !== false ? goalsToday(this.content) : null;
    this.bannerRow = gl && gl.lines.length ? drawGoalRow(this, LOGICAL_WIDTH / 2, this.bannerBg.y + this.bannerBg.height + 14, gl, 11000, null, true) : [];

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { audio.stopBgm(); this.input.removeAllListeners(); });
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
    this.cine = null; this.cut = null; this.strip = null; this.rateT = -1; this.freeze = 0; this.pHop = 0; this.snackArrow = 0;
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    if (pdef) {
      this.cine = 'wait';
      const sim0 = this.sim, V = v4(), m = V.flags.stages ? stageBarModel(V.stages, this.day) : null;
      const title = str.t('prol.title', { n: this.day, weekday: str.t(`day.weekday.${this.content.weekday}`) });
      void startIntro(this.day, this.cineHost('intro'), pdef, (play, done) => new ProloguePlayer(pdef, {
        scene: this, map: sim0.map, marks: crackdownMarks(this.content, sim0.members.map((x) => x.seat), this.playerKey), play, path: exitPath({ floor: { map: sim0.map } }, this.content.playerSeat, this.content.leave.gate.spot),
        title: m && !m.endless ? `${title} · ${m.day}/${m.total}` : title, goals: goalsToday(this.content), need: 0, jacketSec: null, note: '', sub: mo?.raw.nameKey ? mk(mo.label) : scenarioDisplay.modeLine(str, this.day) ?? '', reduceFx: reduceFxNow(),
        target: () => ({ x: this.player.x - this.cameras.main.scrollX, y: this.player.y - this.cameras.main.scrollY - 10 }),
      }, done), (p) => { if (this.sim !== sim0) return; this.cine = p; if (!p) this.player.setVisible(true); }, { crackdown: true });
    } else if (cineOn()) {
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
    if (this.hasAtlas) bakeFloorLight(this, rt, map, layout.ground);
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

  private onUp(): void { if (this.cine instanceof ProloguePlayer) this.cine.release(); }
  private onDown(p: Phaser.Input.Pointer): void {
    if (this.cine) { if (this.cine !== 'wait') this.cine.tap(); return; }
    if (this.cut) { this.cut(); return; }
    if (this.ended) {
      if (this.busy || this.resultAge < this.content.resultInputGuardSec) return;
      const hit = this.buttons.find((x) => x.b.enabled && x.b.contains(p.x, p.y));
      if (hit) { audio.sfx('sfx_tap'); hit.act(); }
      return;
    }
    if (this.bar.hitButton(p.x, p.y)) {
      this.actPressed = 0.15;
      if (this.sim.pressAction() === 'cough') audio.sfx('sfx_tap', 0.8);
      return;
    }
    // 위 HUD·하단 줄은 지도로 새지 않음(본부장 말걸기 중에는 하단 줄도 '네네')
    if (!onPlayfield(p.y) && !(this.sim.ins?.talk && this.bar.inBar(p.y))) return;
    const c = this.cameras.main, tt = tapTile(p.x, p.y, { scrollX: c.scrollX, scrollY: c.scrollY, offsetX: this.offsetX });
    switch (this.sim.tapWorld(tt.x, tt.y)) {
      case 'moving': case 'member': audio.sfx('sfx_tap', 0.6); this.previewLeft = this.sim.content.tap?.preview.sec ?? 0; break;
      case 'stopped': audio.sfx('sfx_pop', 0.7); this.previewLeft = 0; break;
      case 'turn': audio.sfx('sfx_tap', 0.4); break;
      case 'nod': audio.sfx('sfx_tap', 0.8); break;
      case 'unreachable': this.showStrip('tap.unreachable', 0.8); break;
      default: break;
    }
  }

  // ── 진행 ──

  override update(_time: number, delta: number): void {
    if (!this.sim) return;
    const dt = Math.min(delta / 1000, 0.1);
    this.t += dt;
    this.freeze = Math.max(0, this.freeze - dt);
    if (this.cine === null && !this.ended && this.freeze <= 0) {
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
    if (this.sim.phase === 'intro') { const bv = this.cine === null && !prologueOf(getDataTables()); this.banner.setVisible(bv); this.bannerBg.setVisible(bv); this.showBannerRow(bv); }
  }

  private say(v: Bub, key: string | null, sec: number, setLeft: (s: number) => void, variant = 0): void {
    const str = getStrings();
    if (!key || !str.has(key)) return;
    setPixelText(v.bubble, str.t(key, { name: str.t('ui.player_default_name') }, variant));
    v.bubble.setVisible(true); v.bubbleBg.setVisible(true);
    this.sayAt.set(v.bubble, ++this.saySeq);
    setLeft(sec);
  }

  private onEvent(e: CrackEvent): void {
    const vOf = (id: string) => this.views[this.sim.members.findIndex((m) => m.id === id)];
    const sfx = (k: string, vol = 1) => { if (audio.knows(k)) audio.sfx(k, vol); };
    switch (e.type) {
      case 'phase': if (e.phase === 'day') { this.banner.setVisible(false); this.bannerBg.setVisible(false); this.showBannerRow(false); this.onFun(e); this.tapTips(); } break;
      case 'blockedStop': { const k = this.sim.content.tap?.blocked.hintKey; if (k) this.showStrip(k, 1.2); break; }
      case 'tell': {
        this.onFun(e);
        const v = vOf(e.member); const act = this.sim.content.def.acts.find((a) => a.id === e.act);
        if (v && act) this.say(v, act.tellKey, Math.max(0.6, act.tellSec + 0.3), (s) => { v.sayLeft = s; });
        break;
      }
      case 'caught': { this.onFun(e); const v = vOf(e.member); if (v) this.say(v, e.lineKey, 1.8, (s) => { v.sayLeft = s; }); sfx('sfx_gasp', 0.6); break; }
      case 'blockReturn': { const v = vOf(e.member); if (v) this.say(v, e.lineKey, 1.6, (s) => { v.sayLeft = s; }); sfx('sfx_chair_push', 0.5); break; }
      case 'arrive': if (e.where === 'lobby') { const v = vOf(e.member); const k = this.sim.content.def.ui['escapedKey']; if (v && typeof k === 'string') this.say(v, k, 1.6, (s) => { v.sayLeft = s; }); } break;
      case 'cough':
        if (e.stage === 'tell') { this.say({ bubble: this.pBubble, bubbleBg: this.pBubbleBg }, this.sim.content.def.cough.lineKey, 1.0, (s) => { this.pSay = s; }); sfx(this.sim.content.def.cough.sfx, 0.6); }
        break;
      case 'end': void this.onEnd(); break;
      default: this.onFun(e); break;
    }
  }


  /** T-428 첫 마감 날 탭 안내 2줄(각 1회). 근무 시작 때 뜨는 띠(업무 스타일 안내 1.5초) 다음 차례 */
  private tapTips(): void {
    if (!this.sim.content.tap) return;
    void firstN('mt.crack.tapHint', 1).then((ok) => {
      if (!ok) return;
      ['tap.crack_member', 'tap.crack_turn'].forEach((k, i) => this.time.delayedCall(1800 + i * 2700, () => { if (this.sim.phase === 'day') this.showStrip(k, 2.5); }));
    });
  }

  /** 위 띠(HUD 바로 아래 12px). 막판 배너·판 끝 컷인 문구 */
  private showStrip(key: string, sec: number): void {
    const str = getStrings();
    if (!str.has(key)) return;
    this.strip?.bg.destroy(); this.strip?.t.destroy();
    const y = Math.max(HUD_TOP_PX, topLinePx());
    const bg = this.add.rectangle(0, y, LOGICAL_WIDTH, 12, 0xffffff, 0.94).setOrigin(0, 0).setScrollFactor(0).setDepth(9050).setStrokeStyle(1, color('outline'));
    const t = addPixelText(this, 0, 0, str.t(key), { role: 'label', color: color('outline'), align: 'center' }).setScrollFactor(0).setDepth(9051);
    placeText(t, LOGICAL_WIDTH / 2, y + 6, 0.5, 0.5);
    this.strip = { bg, t, left: sec };
  }

  /** T-406 A·B·C 이벤트 그리기·소리(판정 없음) */
  private onFun(e: CrackEvent): void {
    const sim = this.sim, c = sim.content;
    const vOf = (id: string) => this.views[sim.members.findIndex((m) => m.id === id)];
    const sayM = (id: string, key: string | null | undefined, sec: number, variant = 0) => { const v = vOf(id); if (v) this.say(v, key ?? null, sec, (x) => { v.sayLeft = x; }, variant); };
    const sayD = (key: string | null | undefined, sec: number) => { const d = this.dBub; if (d) this.say(d, key ?? null, sec, (x) => { d.left = x; }); };
    const sfx = (k: string | undefined, vol = 1) => { if (k && audio.knows(k)) audio.sfx(k, vol); };
    const fb = c.fin?.raw.feedback, I = c.insp?.raw, near = (t: { x: number; y: number }, seated: boolean) => sim.members.filter((m) => !seated || m.state === 'work').sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
    switch (e.type) {
      case 'tell': { const v = vOf(e.member); if (v) { v.tv = c.def.acts.find((a) => a.id === e.act)?.tellVisual ?? ''; v.brinked = false; } break; }
      case 'deterred': if (fb) { const i = sim.members.findIndex((m) => m.id === e.member); sayM(e.member, fb.deterred?.lineKey, fb.deterred?.sec ?? 0.9, i); } break;
      // 컴플라이언스(T-404): '(그냥 기지개구나)'는 기지개 전조(stretch) 페이크에만
      case 'fakeEnd': if (fb && e.ignored && vOf(e.member)?.tv === 'stretch') this.say({ bubble: this.pBubble, bubbleBg: this.pBubbleBg }, fb.fakeIgnored?.lineKey, fb.fakeIgnored?.sec ?? 0.8, (x) => { this.pSay = x; }); break;
      case 'disguise': if (fb) sayM(e.member, fb.disguise?.lineKey, fb.disguise?.sec ?? 0.6); break;
      case 'caught': if (fb) this.freeze = fb.caughtFreezeSec ?? 0.1; break;
      case 'finale': {
        const u = c.fin!.raw.ui ?? {};
        this.showStrip(u.bannerKey, u.bannerSec ?? 1.5);
        this.rateT = 0;
        break;
      }
      case 'insp':
        if (e.stage === 'tell') {
          sfx(I.tell?.sfx); vibrate('tickWeak');
          audio.duckMain('insp', I.bgmDuck?.mainVol ?? 0.6, I.bgmDuck?.inSec ?? 0.3);
          const m = near(this.sim.ins!.door, true); if (m) sayM(m.id, I.tell?.lineKey, c.insp!.tellSec);
          const P = I.player ?? {};
          void firstN('mt.crack.inspHint', P.hintFirstN ?? 2).then((ok) => { if (ok && this.scene.isActive()) this.showStrip(P.hintKey, 1.5); });
        } else if (e.stage === 'enter') { const m = near(this.sim.ins!.door, true); if (m) sayM(m.id, I.team?.busyLineKey, 1.5); }
        else if (e.stage === 'lookTell') { if (this.sim.ins!.on) sfx(I.stopLook?.sfx, 0.7); }
        else if (e.stage === 'cutoff') sayD(I.cutoff?.lineKey, 1.5);
        else if (e.stage === 'exit') audio.unduckMain('insp', I.bgmDuck?.outSec ?? 0.4);
        break;
      case 'inspGauge': this.pHop = 0.25; vibrate('tickWeak'); break;
      case 'inspTalk':
        if (e.stage === 'start') { sfx('sfx_hey', 0.8); sayD(e.lineKey, I.player?.talkSec ?? 2); }
        else if (e.stage === 'end') sayD(e.lineKey, 1.4);
        break;
      case 'rush': for (const id of e.members) sayM(id, I?.rush?.reliefLineKey, 1.0); sfx(I?.rush?.sfx, 0.6); break;
      case 'mood': {
        const ev = c.mood!.raw.event;
        if (!ev?.lineKey) break;
        // 간식 도착: 새 소리(sfxNew)가 있으면 그것, 없으면 대체음(음높이 변화 없음 [임시])
        sfx(audio.pick(ev.sfxNew, ev.sfx) ?? undefined, 0.7);
        this.snack?.setVisible(true);
        this.snackArrow = ev.tellSec ?? 1;
        const m = c.coffee ? near(c.coffee, true) : null; if (m) sayM(m.id, ev.lineKey, ev.tellSec ?? 1);
        break;
      }
      case 'buddy': if (e.stage === 'tell') { const ev = c.mood!.raw.event; sayM(e.members[0], ev.leadLineKey, 0.9); sayM(e.members[1], ev.followLineKey, 0.9); } break;
      case 'phase':
        // 근무 시작: 업무 스타일 이름 말풍선을 한 명씩 차례로(이웃 자리 말풍선 겹침 0) + 처음 2회 안내는 위 띠
        // T-409: 이름당 max(showSec ÷ 인원, nameMinSec) — 4명 팀 0.375초는 누구 이름인지 연결이 어려움(QA T-407). nameMinSec 데이터 없으면 0.6 [임시]
        if (e.phase === 'day' && c.mood?.traitRaw) {
          const T = c.mood.traitRaw, gap = Math.max(typeof T.nameMinSec === 'number' ? T.nameMinSec : 0.6, (T.showSec ?? 1.5) / sim.members.length);
          sim.members.forEach((m, i) => this.time.delayedCall(i * gap * 1000, () => sayM(m.id, T.list?.[m.trait ?? '']?.nameKey, gap)));
          void firstN('mt.crack.traitHint', T.hintFirstN ?? 2).then((ok) => { if (ok && this.scene.isActive()) this.showStrip(T.hintKey, 1.5); });
        }
        break;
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
    this.pHop = Math.max(0, this.pHop - dt);
    this.player.setPosition(pw.x, pw.y - (this.pHop > 0.12 ? 2 : this.pHop > 0 ? 1 : 0)).setDepth(pw.y);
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
    // 화면 끝 화살표(우선순위: 본부장 전조 > 팀원 전조 > 돌아오는 중). 막판 띠가 보이면 위쪽 화살표 +12px
    const vc = this.cameras.main;
    const arrow = (wx: number, wy: number, tnt: number | null) => {
      if (ai >= this.arrows.length) return;
      const a = this.arrows[ai++]!, top = wy - vc.scrollY < LOGICAL_HEIGHT / 2;
      a.setVisible(true).setAngle(top ? 180 : 0).setPosition(Math.max(10, Math.min(LOGICAL_WIDTH - 10, wx - vc.scrollX)), top ? HUD_TOP_PX + 9 + (this.strip ? 12 : 0) : this.deck.top - 9);
      if (tnt === null) a.clearTint(); else a.setTint(tnt);
    };
    const ins = sim.ins, I = sim.content.insp;
    if (ins && I && this.dirSp) {
      // T-409(BUG-091): 층 위 + 층 밖 접근로·퇴장로(ins.vis)에서 걸어 들어오고 나감. 화면 밖 칸·출입구에서 시작/끝
      const onF = ins.st === 'in' || ins.st === 'lookTell' || ins.st === 'look' || ins.st === 'out' || ins.vis;
      const dw = this.worldOf(ins.x, ins.y), df = facing4(ins.facing);
      this.dirSp.setVisible(onF).setPosition(dw.x, dw.y).setDepth(dw.y);
      if (onF) this.anim(this.dirSp, ins.moving || ins.st === 'in' || ins.st === 'out' ? `${this.dirKey}/walk_${df}` : `${this.dirKey}/idle_${df}`, `${this.dirKey}/idle_${df}`);
      // 전조 화살표 = 본부장이 오는 쪽(화면 밖이면 그 방향 끝, 이미 보이면 화살표 없음)
      if (ins.st === 'tell') { const at = ins.vis ? ins : { x: ins.door.x + 0.5, y: ins.door.y + 0.5 }; if (!sim.camera.isOnScreen(at.y, at.x)) { const d = this.worldOf(at.x, at.y); arrow(d.x, d.y, color('point')); } }
      if (ins.cone && ins.on) {
        const o = overlay(ins.gauge > 0 ? 'cone_alert' : 'cone_boss');
        const poly = conePolygon(sim.map, ins, ins.facing, I.cone, CONE_RAYS).map((q) => new Phaser.Math.Vector2(this.offsetX + q.x * TILE, q.y * TILE));
        this.cones.fillStyle(o.color, o.alpha).fillPoints(poly, true).lineStyle(1, o.color, o.edgeAlpha).strokePoints(poly, true);
      }
      const d = this.dBub!;
      if (d.left > 0) { d.left -= dt; this.placeBubble(d.bubble, dw, dw.y - 30 - spriteLift(this.dirSp)); fitPanel(d.bubbleBg, d.bubble, 3, 2); if (d.left <= 0 || !onF) { d.left = 0; d.bubble.setVisible(false); d.bubbleBg.setVisible(false); } }
      // 플레이어 '눈에 띔' 막대(점검 중만)
      if (ins.gauge > 0) { const gx = pw.x - 7, gy = pw.y - 27 - spriteLift(this.player); this.gfx.fillStyle(0xffffff, 1).fillRect(gx - 1, gy - 1, 16, 4).fillStyle(color('point'), 1).fillRect(gx, gy, Math.round(14 * ins.gauge), 2); }
    }
    if (this.snackArrow > 0 && sim.content.coffee) { this.snackArrow -= dt; const cw = this.worldOf(sim.content.coffee.x + 0.5, sim.content.coffee.y + 0.5); if (!sim.camera.isOnScreen(sim.content.coffee.y + 0.5, sim.content.coffee.x + 0.5)) arrow(cw.x, cw.y, null); }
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
      if (m.state === 'tell' && !m.onScreen) arrow(w.x, w.y, null);
      // T-406 머리 아이콘·흠칫(표시 전용)
      const lift = spriteLift(v.sp), hy = w.y - 18 - lift;
      v.ic?.setVisible(!gone && sim.phase !== 'ended').setPosition(w.x + 10, hy);
      const ret = m.state === 'back' && m.backReason === 'act';
      v.ret?.setVisible(ret && m.onScreen && Math.floor(this.t * 4) % 2 === 0).setPosition(w.x - 10, hy);
      const fb = sim.content.fin?.raw.feedback?.brink;
      if (fb && !v.brinked && m.gauge >= (fb.memberGaugeAt ?? 0.6)) { v.brinked = true; v.hop = 0.25; }
      if (v.hop && v.hop > 0) { v.hop -= dt; v.sp.y -= v.hop > 0.12 ? 2 : 1; }
    });
    sim.members.forEach((m, i) => { if (this.views[i]!.ret && m.state === 'back' && m.backReason === 'act' && !m.onScreen) { const w = this.worldOf(m.x, m.y); arrow(w.x, w.y, color('cool')); } });
    for (let k = ai; k < this.arrows.length; k++) this.arrows[k]!.setVisible(false);
    this.unstackBubbles();
    // HUD
    const str = getStrings();
    const g = this.hudG;
    g.clear().fillStyle(0xffffff, 0.94).fillRect(0, 0, LOGICAL_WIDTH, HUD_TOP_PX).fillStyle(color('outline'), 1).fillRect(0, HUD_TOP_PX - 1, LOGICAL_WIDTH, 1);
    const cm = Math.round(sim.clockMin);
    setPixelText(this.clockT, `${String(Math.floor(cm / 60)).padStart(2, '0')}:${String(cm % 60).padStart(2, '0')}`);
    placeText(this.clockT, 6, HUD_TOP_PX / 2, 0, 0.5);
    // T-406 A 막판: 시계 색·함께 마감 점(★3 함께 마감과 같은 함수 sim.atSeat)·위 띠·BGM 속도
    const fu = sim.content.fin?.raw;
    tint(this.clockT, color(sim.finale && sim.phase === 'day' ? fu.ui?.clockColor ?? 'point2' : 'outline'));
    if (sim.finale && fu.ui?.dots) {
      const dd = fu.ui.dots, sz = dd.sizePx ?? 3, gp = dd.gapPx ?? 2, n = sim.members.length;
      sim.members.forEach((m, i) => g.fillStyle(color(sim.atSeat(m) ? dd.on ?? 'green' : dd.off ?? 'light'), 1).fillRect(172 - n * (sz + gp) + gp + i * (sz + gp), 18, sz, sz));
    }
    if (this.strip) { this.strip.left -= dt; if (this.strip.left <= 0) { this.strip.bg.destroy(); this.strip.t.destroy(); this.strip = null; } }
    if (this.rateT >= 0 && fu) { this.rateT += dt; const b = fu.bgm ?? {}, k = Math.min(1, this.rateT / (b.rampSec ?? 0.5)); audio.setRateMul(1 + ((b.rate ?? 1.08) - 1) * k); if (k >= 1) this.rateT = -1; }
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
    // T-428 헛기침 = 상황 버튼, 본부장 말걸기 = 하단 줄 안내(화면 아무 데나 톡)
    const cg = this.sim.content.def.cough;
    const talk = !!sim.ins?.talk, nk = sim.content.insp?.raw.player?.nodBtnKey, day = sim.phase === 'day';
    const lab = (k: unknown) => (typeof k === 'string' && str.has(k) ? str.t(k) : '');
    this.bar.update(this.t, {
      button: day && !talk ? { icon: 'cough', label: lab(cg.buttonKey), enabled: sim.coughCooldown <= 0 && sim.coughTell <= 0 } : null,
      pressed: this.actPressed > 0,
      prompt: day && talk ? { icon: 'nod', label: lab(nk), enabled: !sim.ins!.nodded } : null,
      pulseHz: 0, panelTop: null,
    });
    // 목적지 표시·경로 미리보기
    this.previewLeft = Math.max(0, this.previewLeft - dt);
    const path = day ? p.remainingPath() : [], end = path[path.length - 1];
    this.destMark?.setVisible(!!end);
    if (end) { const w = this.worldOf(end.x, end.y); this.destMark?.setPosition(w.x, w.y - FOOT_PX); }
    if (this.previewLeft > 0) for (const q of path.slice(0, -1)) { const w = this.worldOf(q.x, q.y); this.gfx.fillStyle(0xffffff, 1).fillRect(w.x - 2, w.y - FOOT_PX - 2, 4, 4).fillStyle(color('cool'), 1).fillRect(w.x - 1, w.y - FOOT_PX - 1, 2, 2); }
  }

  /** T-409(BUG-092): 보이는 말풍선끼리 겹치면 나중에 뜬 것을 가장 가까운 빈 자리(다른 말풍선 바로 위·아래)로 비켜 놓음. 매 프레임 머리 기준 자리에서 다시 계산(누적 없음) */
  private unstackBubbles(): void {
    const all: Bub[] = [...this.views, { bubble: this.pBubble, bubbleBg: this.pBubbleBg }, ...(this.dBub ? [this.dBub] : [])];
    const list = all.filter((b) => b.bubble.visible && b.bubbleBg.visible).sort((a, b) => (this.sayAt.get(a.bubble) ?? 0) - (this.sayAt.get(b.bubble) ?? 0));
    const top = this.cameras.main.scrollY + topSafePx() + 2;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const hit = (r: { x: number; y: number; w: number; h: number }) => placed.find((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
    for (const b of list) {
      const g = b.bubbleBg, r = { x: g.x, y: g.y, w: g.width, h: g.height };
      if (hit(r)) {
        // 후보 = 이미 놓인 말풍선 바로 위·아래. 겹치지 않고 화면 위 경계 아래인 것 중 원래 자리와 가장 가까운 곳
        let best: number | null = null;
        for (const o of placed) for (const y of [o.y - 1 - r.h, o.y + o.h + 1]) {
          if (y < top || hit({ ...r, y })) continue;
          if (best === null || Math.abs(y - r.y) < Math.abs(best - r.y)) best = y;
        }
        if (best !== null) { const dy = best - r.y; r.y = best; b.bubble.y += dy; g.y += dy; }
      }
      placed.push(r);
    }
  }

  /** T-409(BUG-093): 배너 한 줄이 폭을 넘으면 '·' > ',' > 공백 순으로, 두 줄이 다 들어가는 가장 고른 자리에서 나눔(이름 중간 끊김 방지) */
  private balanceLines(lines: readonly string[], maxW: number): string[] {
    const m = addPixelText(this, -1000, -1000, '', { role: 'body' }).setVisible(false);
    const w = (x: string) => { setPixelText(m, x); return textBox(m).w; };
    const out: string[] = [];
    for (const ln of lines) {
      if (w(ln) <= maxW) { out.push(ln); continue; }
      let best: [string, string] | null = null, bestScore = Infinity;
      for (let i = 1; i < ln.length - 1; i++) {
        if (ln[i] !== ' ') continue;
        let a = ln.slice(0, i), b = ln.slice(i + 1), rank = 2;
        if (b.startsWith('· ')) { b = b.slice(2); rank = 0; } else if (a.endsWith(' ·')) { a = a.slice(0, -2); rank = 0; } else if (a.endsWith(',')) rank = 1;
        const wa = w(a), wb = w(b);
        if (wa > maxW || wb > maxW) continue;
        const score = rank * 1000 + Math.abs(wa - wb);
        if (score < bestScore) { bestScore = score; best = [a, b]; }
      }
      if (best) out.push(...best); else out.push(ln);
    }
    m.destroy();
    return out;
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
    const cut = !!this.cut;
    // T-451 표정으로 상황 읽기: 딴짓 준비 = 두리번, 딴짓 중 = 신남, 들켜서 막힘 = 화들짝
    const mood: Mood | null = m.blocked ? 'panic' : m.state === 'tell' ? 'look' : m.state === 'stay' ? 'yum' : m.state === 'out' ? 'smug' : m.state === 'back' ? 'tense' : null;
    v.head?.setMood(cut ? 'happy' : mood);
    if (cut && m.state !== 'work') { this.anim(v.sp, `${b}/walk_${mf}`, `${b}/idle_${mf}`); return; }
    switch (m.state) {
      case 'work': this.anim(v.sp, cut ? `${b}/sit_stretch` : sitFrame, `${b}/idle_${m.seatFacing}`); break;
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
    const r = this.sim.result!;
    audio.setRateMul(1); audio.unduckMain('insp', 0.2);
    // T-406 A 판 끝 컷인(결과 확정 뒤 연출, 탭으로 건너뜀): 모두 자리 = 기지개, 아니면 자리 팀원만 기지개 + 비운 팀원 자리로(이름 지목 없음)
    const ec = this.sim.content.fin?.raw.endCut;
    if (ec) {
      this.showStrip(r.allAtSeat ? ec.allKey : ec.partKey, ec.sec ?? 0.8);
      if (audio.knows(ec.sfx)) audio.sfx(ec.sfx, 0.7);
      await new Promise<void>((res) => { const ev = this.time.delayedCall((ec.sec ?? 0.8) * 1000, () => { this.cut = null; res(); }); this.cut = () => { ev.remove(false); this.cut = null; res(); }; });
      this.strip?.bg.destroy(); this.strip?.t.destroy(); this.strip = null;
    }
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
    // T-418 P4 도장(마감 날 = crackdown 템플릿). talked = 점검 말걸기 수 [추측: 마감 날의 '말 걸림']
    const stamp = await stampToday(this.day, 'crackdown', { missions: [] }, { ...freshStats(), talked: r.stats?.inspTalks ?? 0 }, { outcome: '', stars: r.stars, peakSuspicion: 0, clockMin: r.clockMin, slackPoints: r.score, timeSec: r.timeSec, eyeContact: false, day: this.day }, {});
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
    // T-428 첫 마감 날 결과에 '버튼 위치' 설정 안내 1줄(첫 1번)
    const side = this.sim.content.tap && (await firstN('mt.tut.buttonSide', 1)) ? str.t('tutorial.tut_hand_setting') : '';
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
      stamp ? str.t('chal.done', { text: str.t(stamp) }) : '', side,
      teaserLine(getDataTables(), this.day, str),
    ].filter((x) => x !== '');
    const { bg: panelBg, bottom } = this.panel(lines.join('\n'), LOGICAL_HEIGHT * 0.3);
    const body = this.ovObjects[this.ovObjects.length - 1] as UIText;
    if (stage) this.ovObjects.push(...stageRowInPanel(this, body, lines, stage.model, stage.done, OV + 1));
    if (g && gm) {
      // T-343 목표 줄(팀 업무·함께 마감)
      this.ovObjects.push(...goalRowInPanel(this, body, lines, g, OV + 1, { done: gm.done, mark: gm.mark ? str.t(`goal.mark.${gm.mark}`) : null, caught: gm.mark === 'caught' }));
    }
    if (titleName) this.titleRibbon(titleName, panelBg);
    if (stamp) stampFx(this, panelBg, OV + 4, (o) => this.ovObjects.push(o));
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
    await this.ads.afterGame(this.rewarded, (key, sec) => this.toast(getStrings().t(key), sec), await removeAdsEntitled(), this.sim.result?.timeSec ?? 0, target === 'replay' && (this.sim.result?.stars ?? 0) < 2); // D-276·D-277: 실패 뒤 다시 할 때만
    if (!this.scene.isActive()) return;
    const day = target === 'next' ? this.day + 1 : this.day;
    if (target === 'select') this.scene.start(SceneKey.StageSelect, { playerVariant: this.variant, day: this.day } satisfies StageSelectData);
    else this.scene.start(SceneKey.Prep, { day, playerVariant: this.variant } satisfies PrepSceneData);
  }
}
