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
import { HUD_TOP_PX, LOGICAL_HEIGHT, LOGICAL_WIDTH, deckBottomPx, topLinePx } from '../config/display';
import type { CineCut, CineScene } from '../content/cinematics';
import { MAX_VOLUME, MAX_ZOOM } from '../content/cinematics';
import { color } from '../render/palette';
import { EvoOverlay, evoNow } from '../render/evoSprite';
import { BigHead } from '../render/bigHead';
import { ATLAS_KEY } from '../render/sprites';
import { reduceFxNow } from '../state/fxSettings';
import { goalIcon } from './goalRow';
import type { StageBarModel } from '../meta/stageBar';
import { drawStageBar } from '../ui/stageBar';
import { addPixelText, fitPanel, placeText, setWrap, textBox, type UIText } from '../ui/pixelText';
import { REF_CHAR_H, spriteLift } from '../render/charMetrics';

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
  /** T-343 목표 보드(없으면 card = 글자 카드) */
  readonly board?: BoardView | null;
  /** T-438: 컷만 재생(카드 없음, 뒤에 지도 프롤로그). 톡 = 바로 끝 */
  readonly cutsOnly?: boolean;
}

/** T-343 보드 내용(cineFlow가 목표 모듈 결과로 만듦). done null = 인트로(체크 없음) */
export interface BoardView {
  readonly title: string;
  readonly lines: readonly { readonly icons: readonly string[]; readonly text: string; readonly done: boolean | null }[];
  readonly stamp: { readonly sprite: string; readonly text: string; readonly mark: string | null; readonly caught: boolean } | null;
  readonly popStepSec: number;
  readonly stampStepSec: number;
  /** T-347 결과 보드 진입 징글(1회) + 시각 신호(무음 대응: 칼퇴 = 반짝, 들킴 = 땀방울) */
  readonly jingle?: 'win' | 'caught';
  /** T-353 진행 표시(days.stages.progressUi 켜짐일 때만). 인트로 = 위쪽 칩 + 미니 막대, 결과 = 아래 막대 + '한 칸 전진' 도장 */
  readonly progress?: BoardProgress;
}

export interface BoardProgress {
  readonly model: StageBarModel;
  /** 인트로 칩 글자('29/64일차' 또는 엔드리스 '임원 n일째 · 이번 분기 k/15') */
  readonly chip: string;
  /** 결과: 한 칸 전진 연출(★1 이상 + 처음 찍는 칸) */
  readonly advance: boolean;
  /** 결과: 이미 찍힌 칸(같은 날 다시 하기) = 채운 상태로 정지, 소리 없음 */
  readonly already: boolean;
  /** 결과 줄 글자(advance = '출근 도장 쾅! n/64', 들킴 = '도장은 내일로…', 이미 = 'n/64일차') */
  readonly text: string;
  readonly advanceSec: number;
  /** 컷 시작 뒤 차오름 시작 · 완료 상태 유지 · 유지를 위해 늘릴 수 있는 컷 길이 상한 */
  readonly startSec: number;
  readonly holdSec: number;
  readonly maxCutSec: number;
  readonly sfx: string;
}

type Obj = Phaser.GameObjects.GameObject & { x: number; y: number; visible: boolean; setScale(s: number): unknown; setAlpha(a: number): unknown; setVisible(v: boolean): unknown };
interface BoardRow { objs: { o: Obj; x: number; y: number }[]; cx: number; cy: number; text: UIText | null; boxX: number; boxY: number; done: boolean | null; stamped: boolean; check?: Phaser.GameObjects.Image }
interface BoardLive { rows: BoardRow[]; stampRow: BoardRow | null; mark: UIText | null; result: boolean; instant: boolean; g: Phaser.GameObjects.Graphics; sounded: number; jingle: string | null; jingleAt: number; prog: ProgLive | null }
/** T-353 보드 진행 막대(그때그때 다시 그림) */
interface ProgLive { p: BoardProgress; g: Phaser.GameObjects.Graphics; x: number; y: number; w: number; h: number; text: UIText | null; at: number; stamped: boolean; result: boolean; snd?: number | undefined }

interface Live {
  objs: Phaser.GameObjects.GameObject[];
  actors: { sp: Phaser.GameObjects.Sprite; from: [number, number]; to: [number, number] | null; base: { x: number; y: number }; screen: boolean }[];
  cut: CineCut;
  prop?: { o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite; x: number; y: number };
  marks: { o: Phaser.GameObjects.Sprite; on: number; at: number; hz: number; big: boolean }[];
  board?: BoardLive;
}

/** 색조: 거리·교통 하늘 / 층 덮개(사양 §4-1, 밤 ≤ 0.3) */
const SKY: Readonly<Record<string, string>> = { day: 'cool', sunset: 'point2', night: 'dark' };
const SETCOL = (t: UIText, c: number): void => { if (t instanceof Phaser.GameObjects.BitmapText) t.setTint(c); else t.setColor(`#${c.toString(16).padStart(6, '0')}`); };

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

  constructor(private readonly host: CineHost, private readonly cuts: readonly CineCut[], private total: number,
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
    if (this.host.cutsOnly || this.idx >= this.cardIdx) { this.finish(); return true; }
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
    const live: Live = { objs: [], actors: [], cut, marks: [] };
    const rd = reduceFxNow();
    this.live = live;
    const W = LOGICAL_WIDTH, H = LOGICAL_HEIGHT;
    const floor = cut.scene === 'floor_lobby' || cut.scene === 'floor_seat';
    const groundY = Math.round(H * 0.5);
    if (cut.scene === 'street' || cut.scene === 'transit') {
      const g = s.add.graphics().setScrollFactor(0).setDepth(DEPTH);
      g.fillStyle(color(cut.tone ? SKY[cut.tone]! : this.host.sky), 1).fillRect(0, 0, W, H);
      g.fillStyle(color(cut.scene === 'street' ? 'wall_sh' : 'floor'), 1).fillRect(0, groundY - 4, W, H - groundY + 4);
      live.objs.push(g);
      // 배경 그림: 거리 = cine/bg_street(밤이면 창 불빛 cine/bg_street_lights 겹침), prop이 cine/bg_{prop}(T-347 집 현관 home)이면 그 그림이 배경
      const bg = (f: string, d: number) => { if (this.has(f)) live.objs.push(s.add.image(W / 2, groundY + 6, ATLAS_KEY, f).setOrigin(0.5, 78 / 96).setScrollFactor(0).setDepth(DEPTH + d)); };
      if (cut.scene === 'street') { bg('cine/bg_street', 1); if (cut.tone === 'night') bg('cine/bg_street_lights', 1.5); }
      if (cut.prop && this.has(`cine/bg_${cut.prop}`)) bg(`cine/bg_${cut.prop}`, 1);
      else if (cut.prop) {
        // 애니 소품(T-347 버스 출발 bus_go): 프레임 '{k}_0' + 같은 이름 애니
        const k = [`cine/bg_transit/${cut.prop}`, `cine/prop/${cut.prop}`].find((x) => this.has(x) || this.has(`${x}_0`));
        if (k) {
          const o = s.add.sprite(W / 2 + TILE, groundY, ATLAS_KEY, this.has(k) ? k : `${k}_0`).setOrigin(0.5, 1).setScrollFactor(0).setDepth(DEPTH + 2);
          if (!rd && s.anims.exists(k)) o.play(k);
          live.objs.push(o); live.prop = { o, x: o.x, y: o.y };
        }
      }
    } else if (floor && cut.prop) {
      const k = [`cine/prop/${cut.prop}`, `prop/${cut.prop}`].find((x) => this.has(x));
      const f = this.host.focusPx(cut.camera?.focus ?? 'player');
      if (k && f) { const o = s.add.image(f.x, f.y - 4, ATLAS_KEY, k).setOrigin(0.5, 1).setDepth(f.y + 1); live.objs.push(o); live.prop = { o, x: o.x, y: o.y }; }
    }
    // 층 색조 덮개(노을 주황 0.15, 밤 남색 0.3 · 효과 줄이기 0.15)
    if (floor && cut.tone && cut.tone !== 'day') {
      const night = cut.tone === 'night';
      live.objs.push(s.add.rectangle(0, 0, W, H, color(night ? 'outline' : 'wood'), night ? (rd ? 0.15 : 0.3) : 0.15).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH - 3));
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
        this.zoom = rd ? 1 : Math.min(MAX_ZOOM, Math.max(1, cut.camera?.zoom ?? 1));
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
      // T-429 진화 외형(머리·소품). 옷 색은 판 씬이 아틀라스에 이미 적용
      const evo = a.sprite === 'player' ? evoNow() : null;
      if (evo) new EvoOverlay(s, sp, key, evo, floor ? 1 : 0.001);
      if (BigHead.available(s)) {
        // T-451 영상에서도 같은 얼굴: 자세 이름으로 표정을 고름
        const h = new BigHead(s, sp, evo?.look.hair ?? 0, floor ? 1 : 0.001);
        h.setMood(/^(caught|slump)/.test(a.anim) ? 'panic' : /^(hop|high5|stretch|proud|clap|wave)/.test(a.anim) ? 'happy' : /^found/.test(a.anim) ? 'found' : null);
      }
      live.actors.push({ sp, from: [a.from[0], a.from[1]], to: a.to ? [a.to[0], a.to[1]] : null, base, screen: !floor });
    }
    // 머리 위 표시(기존 프레임·애니). 깜빡임 ≤ 2Hz, 효과 줄이기 = 고정
    for (const m of cut.marks ?? []) {
      const a = live.actors[m.on];
      const fr = [m.f, `${m.f}_0`].find((x) => this.has(x));
      if (!a || !fr) continue;
      const o = s.add.sprite(0, 0, ATLAS_KEY, fr).setVisible(false);
      if (a.screen) o.setScrollFactor(0);
      if (!rd && s.anims.exists(m.f)) o.play(m.f);
      // T-374: 인물 크기 겹침(16×20·20×26 공통)은 머리 위가 아니라 몸에 겹침 → 인물 키 + 4px보다 큰 것만 'big'(16×20이면 기존 24 그대로)
      const big = o.height > REF_CHAR_H + spriteLift(a.sp) + 4;
      // 손에 든 소품(cine/prop/*, T-347 경비 손전등 flash_beam 원점 0,0.5): 인물 손 높이, 왼쪽 걷기면 좌우 반전
      const held = m.f.startsWith('cine/prop/');
      o.setOrigin(held ? 0 : 0.5, big || held ? 0.5 : 1);
      if (held && /left/.test(cut.actors[m.on]?.anim ?? '')) o.setFlipX(true).setOrigin(1, 0.5);
      live.marks.push({ o, on: m.on, at: m.at, hz: rd ? 0 : m.hz, big: big || held });
      live.objs.push(o);
    }
    // 대사(화면 아래) / 카드(가운데)
    const card = cut.scene === 'card';
    if (cut.board) {
      if (cut.board !== 'over') live.objs.push(s.add.rectangle(0, 0, W, H, 0xffffff, 0.7).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH + 5));
      this.buildBoard(live, cut.lineKey ? this.host.text(cut.lineKey, true) : '', cut.board === 'over' ? H * 0.7 : H * 0.42, cut.board === 'off');
      if (cut.sfx && audio.knows(cut.sfx)) audio.sfx(cut.sfx, Math.min(MAX_VOLUME, cut.volume ?? 0.5));
      return;
    }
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
    const tc = this.t - cut.atSec, rd = reduceFxNow();
    const pr = live.prop;
    if (pr && cut.propFx) {
      let dx = 0, dy = 0;
      if (!rd) {
        if (cut.propFx === 'drop') dy = -Math.round(6 * (1 - Math.min(1, tc / 0.15)));
        else if (cut.propFx === 'bob') dy = Math.floor(tc * 4) % 2 ? -1 : 0;
        else dx = Math.round((W / 2 + TILE) * (1 - Math.min(1, tc / 0.4)));
      }
      pr.o.setPosition(pr.x + dx, pr.y + dy);
    }
    for (const m of live.marks) {
      const a = live.actors[m.on]!.sp;
      const on = tc >= m.at && (m.hz <= 0 || Math.floor((tc - m.at) * m.hz * 2) % 2 === 0);
      m.o.setVisible(on).setPosition(a.x + (m.o.originX === 0 ? 4 : m.o.originX === 1 ? -4 : 0), m.big ? a.y - Math.round(10 * (REF_CHAR_H + spriteLift(a)) / REF_CHAR_H) : a.y - a.height - 1).setDepth(a.depth + 0.01);
    }
    if (live.board) this.boardFrame(live.board, tc);
  }

  // ── T-343 목표 보드(사양 §3-3): 흰 판 + 집게, 머리 글자, 아이콘 줄, 체크 칸, 도장 ──

  private buildBoard(live: Live, head: string, cy0: number, instant: boolean): void {
    const s = this.host.scene, W = LOGICAL_WIDTH, D = DEPTH + 8, bv = this.host.board, lines = bv?.lines ?? [], st = bv?.stamp;
    const txt = (t: string, role: 'body' | 'label' = 'label', c = 'outline'): UIText => {
      const o = addPixelText(s, 0, 0, t || ' ', { role, color: color(c), align: 'center', lineSpacing: 3 }).setScrollFactor(0).setDepth(D + 1);
      live.objs.push(o);
      return o;
    };
    const hd = txt(head, 'body');
    setWrap(hd, W - 28);
    const tt = bv?.title && lines.length ? txt(bv.title, 'label', 'dark') : null;
    const rt = lines.map((l) => txt(l.text));
    const stT = st ? txt(st.text) : null;
    const box = (t: UIText | null) => (t ? textBox(t) : { w: 0, h: -5 });
    // T-353 진행: 인트로 = 위 칩 줄(12px), 결과 = 아래 막대 + 글자 줄(길면 줄바꿈)
    const pg = bv?.progress ?? null, pgResult = !!pg && lines.some((l) => l.done !== null);
    const pgT = pg ? txt(pgResult ? pg.text : pg.chip, 'label', pgResult ? 'dark' : 'outline') : null;
    if (pgT && pgResult) setWrap(pgT, W - 28);
    const bw = Math.min(W - 12, Math.max(120, box(hd).w + 16, ...rt.map((t) => box(t).w + 46), box(stT).w + 40, pgT && pgResult ? box(pgT).w + 16 : 0));
    const pgTop = pg && !pgResult ? 13 : 0, pgBot = pg && pgResult ? 6 + (pg.model.endless ? 0 : 7) + box(pgT).h : 0;
    const n = lines.length, bh = 14 + pgTop + box(hd).h + box(tt).h + 5 + (n ? n * 15 + 1 : 0) + (st ? 25 : 0) + pgBot;
    const x0 = Math.round((W - bw) / 2), y0 = Math.round(Math.min(LOGICAL_HEIGHT - 2 - bh, Math.max(topLinePx() + 4, cy0 - bh / 2)));
    const g = s.add.graphics().setScrollFactor(0).setDepth(D), g2 = s.add.graphics().setScrollFactor(0).setDepth(D + 2);
    g.fillStyle(0xffffff, 1).fillRect(x0, y0, bw, bh).lineStyle(1, color('outline'), 1).strokeRect(x0 + 0.5, y0 + 0.5, bw - 1, bh - 1)
      .fillStyle(color('dark'), 1).fillRect(W / 2 - 3, y0 - 2, 6, 3);
    live.objs.push(g, g2);
    let prog: ProgLive | null = null;
    if (pg && pgT && !pgResult) {
      // 칩: 글자 + 연한 바탕, 오른쪽 남은 폭에 미니 막대(오늘 칸 강조). 엔드리스 = 칩만(+ ui_endless)
      const pgG = s.add.graphics().setScrollFactor(0).setDepth(D);
      live.objs.push(pgG);
      const ex = pg.model.endless && this.has('ui_endless') ? 10 : 0;
      placeText(pgT, x0 + 10 + ex, y0 + 9, 0, 0.5);
      const tb = textBox(pgT);
      pgG.fillStyle(color('wall'), 1).fillRect(x0 + 6, y0 + 4, tb.w + 8 + ex, 11);
      if (ex) live.objs.push(s.add.image(x0 + 14, y0 + 9, ATLAS_KEY, 'ui_endless').setScrollFactor(0).setDepth(D + 1));
      const bx = x0 + 6 + tb.w + 8 + ex + 6, bwid = x0 + bw - 8 - bx;
      if (!pg.model.endless && bwid >= 16) {
        const barG = s.add.graphics().setScrollFactor(0).setDepth(D + 1);
        live.objs.push(barG);
        prog = { p: pg, g: barG, x: bx, y: y0 + 8, w: bwid, h: 3, text: null, at: 0, stamped: true, result: false };
      }
    }
    placeText(hd, W / 2, y0 + 7 + pgTop, 0.5, 0);
    let y = y0 + 7 + pgTop + box(hd).h + 5;
    if (tt) { placeText(tt, x0 + 8, y, 0, 0); y += box(tt).h + 4; }
    const row = (objs: Obj[], cy: number, done: boolean | null, text: UIText | null): BoardRow => ({ objs: objs.map((o) => ({ o, x: o.x, y: o.y })), cx: W / 2, cy, text, boxX: x0 + bw - 16, boxY: cy - 4, done, stamped: false });
    const rows = lines.map((l, i) => {
      const cy = y + 6, ic = l.icons.find((f) => this.has(f)), t = rt[i]!;
      y += 15;
      placeText(t, x0 + 24, cy, 0, 0.5);
      const r = row([...(ic ? [goalIcon(s, x0 + 14, cy, ic, D + 1)] : []), t] as Obj[], cy, l.done, t);
      live.objs.push(...r.objs.map((e) => e.o));
      if (l.done && this.has('ui/item_check')) live.objs.push(r.check = s.add.image(r.boxX, r.boxY, ATLAS_KEY, 'ui/item_check').setOrigin(0, 0).setScrollFactor(0).setDepth(D + 3).setVisible(false));
      return r;
    });
    let stampRow: BoardRow | null = null, mark: UIText | null = null;
    if (st && stT) {
      // 오늘의 변수 도장: 지름 20px 원 + 인물 첫 프레임(머리 쪽) + 문구, 결과 = 무사 통과/딱 걸림(빨강 없음)
      const cx = x0 + 18, cy = y + 12;
      const c = s.add.graphics().setScrollFactor(0).setDepth(D + 1).setPosition(cx, cy);
      c.fillStyle(color('light'), 1).fillCircle(0, 0, 10).lineStyle(1, color('outline'), 1).strokeCircle(0, 0, 9.5);
      const sp = s.add.sprite(cx, cy + 9, ATLAS_KEY, this.frameFor(this.host.spriteKey(st.sprite), 'idle_down')).setOrigin(0.5, 1).setScrollFactor(0).setDepth(D + 2);
      // T-374: 원 안에 머리 쪽만(윗변 = 원 중심 − 11, 높이 17, 폭 최대 18 가운데). 16×20이면 기존과 같음
      const cw = Math.min(sp.width, 18);
      sp.setY(cy - 11 + sp.height).setCrop(Math.floor((sp.width - cw) / 2), 0, cw, 17);
      placeText(stT, cx + 14, cy, 0, 0.5);
      live.objs.push(c, sp);
      stampRow = row([c, sp, stT] as Obj[], cy, null, null);
      if (st.mark) { mark = txt(st.mark, 'label', st.caught ? 'dark' : 'green_sh'); placeText(mark, x0 + bw - 8, cy, 1, 0.5); }
    }
    if (pg && pgT && pgResult) {
      const yb = y0 + bh - pgBot - 1, pgG = s.add.graphics().setScrollFactor(0).setDepth(D);
      live.objs.push(pgG);
      if (!pg.model.endless) prog = { p: pg, g: pgG, x: x0 + 8, y: yb + 2, w: bw - 16, h: 4, text: pgT, at: 0, stamped: !pg.advance, result: true };
      else if (this.has('ui_endless')) live.objs.push(s.add.image(W / 2 - textBox(pgT).w / 2 - 7, yb + 4 + textBox(pgT).h / 2, ATLAS_KEY, 'ui_endless').setScrollFactor(0).setDepth(D + 1));
      placeText(pgT, W / 2, yb + (pg.model.endless ? 3 : 9), 0.5, 0);
    }
    const jg = bv?.jingle;
    if (jg) {
      const f = jg === 'win' ? 'fx/safe_burst' : 'fx/sweat/drop', fr = [f, `${f}_0`].find((x) => this.has(x));
      if (fr) {
        const o = s.add.sprite(jg === 'win' ? W / 2 : x0 + bw - 4, jg === 'win' ? y0 + 4 : y0 + 14, ATLAS_KEY, fr).setScrollFactor(0).setDepth(jg === 'win' ? D - 0.5 : D + 3);
        if (!reduceFxNow() && s.anims.exists(f)) o.play(f);
        live.objs.push(o);
      }
    }
    // BUG-071: 징글은 마지막 체크음 +0.15초 뒤(체크음과 겹치지 않게). 보드 길이는 그대로(징글은 보드 뒤로 이어 울림)
    const result = lines.some((l) => l.done !== null);
    let jAt = instant || !result ? 0 : 0.3 + (reduceFxNow() ? 0 : Math.max(0, lines.length - 1) * (bv?.stampStepSec ?? 0.12)) + 0.15;
    // T-367 BUG-075: 한 칸 전진 = 컷 시작 직후 차오르고 '출근 도장' 글자·소리, 완료 상태가 holdSec 남도록 컷을 늘림(상한 maxCutSec)
    if (prog?.result) {
      const p = prog.p;
      prog.at = p.startSec;
      if (p.advance && !instant) {
        const stampAt = p.startSec + (reduceFxNow() ? 0 : p.advanceSec);
        prog.snd = stampAt;
        prog.text?.setVisible(false);
        // 도장 소리와 징글이 겹쳐 시작하지 않게 징글은 도장 0.15초 뒤 이후(BUG-071)
        if (jg) jAt = Math.max(jAt, stampAt + 0.15);
        const need = Math.min(p.maxCutSec, p.startSec + p.advanceSec + p.holdSec);
        this.total = Math.max(this.total, live.cut.atSec + need);
      } else prog.stamped = true;
    }
    live.board = { rows, stampRow, mark, result, instant, g: g2, sounded: 0, jingle: jg ? `jingle_result_${jg}` : null, jingleAt: jAt, prog };
    this.boardFrame(live.board, 0);
  }

  /** 인트로 = 줄마다 팝(1.3→1.0배 0.1초, 효과 줄이기 = 0.1초 페이드) + 마지막 줄 sfx_pop. 결과 = 0.3초부터 체크 찍기(효과 줄이기 = 한꺼번에) */
  private boardFrame(b: BoardLive, tb: number): void {
    const rd = reduceFxNow(), bv = this.host.board, step = bv?.popStepSec ?? 0.1, ss = rd ? 0 : bv?.stampStepSec ?? 0.12;
    const pop = (r: BoardRow | null, at: number): void => {
      if (!r) return;
      const k = b.instant || b.result ? 1 : Math.min(1, Math.max(0, (tb - at) / 0.1)), sc = rd ? 1 : 1.3 - 0.3 * k;
      for (const e of r.objs) {
        e.o.setVisible(b.instant || b.result || tb >= at);
        e.o.setScale(sc);
        e.o.setAlpha(rd ? k : 1);
        e.o.x = Math.round(r.cx + (e.x - r.cx) * sc); e.o.y = Math.round(r.cy + (e.y - r.cy) * sc);
      }
    };
    b.rows.forEach((r, i) => pop(r, step * (i + 1)));
    pop(b.stampRow, step * (b.rows.length + 1));
    if (!b.result && !b.instant && !b.sounded && b.rows.length && tb >= step * b.rows.length) { b.sounded = 1; this.sfx('sfx_pop', 0.5); }
    const g = b.g.clear();
    let popped = false;
    b.rows.forEach((r, i) => {
      const on = b.result && (b.instant || tb >= 0.3 + i * ss);
      if (on && !r.stamped) {
        r.stamped = true;
        // BUG-071: 같은 프레임에 찍힌 체크(효과 줄이기 = 한꺼번에)는 소리 1회
        if (!b.instant && !popped) { popped = true; this.sfx('sfx_pop', 0.3); }
        if (r.text && !r.done) SETCOL(r.text, color('dark'));
      }
      if (r.stamped && !r.done) r.text?.setAlpha(0.6);
      r.check?.setVisible(on);
      if (!r.objs[0]!.o.visible || (on && r.check)) return;
      g.fillStyle(color(on ? (r.done ? 'green' : 'light') : 'white'), 1).fillRect(r.boxX, r.boxY, 8, 8).lineStyle(1, color('mid'), 1).strokeRect(r.boxX + 0.5, r.boxY + 0.5, 7, 7);
    });
    b.mark?.setVisible(b.instant || tb >= 0.3 + b.rows.length * ss);
    if (b.jingle && tb >= b.jingleAt) { this.sfx(b.jingle, 0.5); b.jingle = null; }
    if (b.prog) this.progFrame(b.prog, tb, b.instant, rd);
  }

  /** T-353 진행 막대 한 프레임. 결과 전진 = n−1 → n칸(advanceSec, 효과 줄이기 = 한 번에), 끝에 도장 소리 1회 + 글자. 연출 끄기(instant) = 채운 상태·소리 없음 */
  private progFrame(pl: ProgLive, tb: number, instant: boolean, rd: boolean): void {
    const p = pl.p, n = p.model.day;
    let done = n - 1;
    if (pl.result && (p.advance || p.already)) {
      if (instant || p.already || pl.stamped) done = n;
      else {
        const k = tb < pl.at ? 0 : rd || p.advanceSec <= 0 ? 1 : Math.min(1, (tb - pl.at) / p.advanceSec);
        done = n - 1 + k;
        if (k >= 1 && !pl.stamped) { pl.stamped = true; pl.text?.setVisible(true); }
      }
      if (pl.snd !== undefined && !instant && !p.already && tb >= pl.snd) { this.sfx(p.sfx, 0.5); pl.snd = undefined; }
    }
    drawStageBar(pl.g.clear(), pl.x, pl.y, pl.w, pl.h, p.model, done, { today: true, frame: pl.result });
  }

  private sfx(k: string, v: number): void { if (audio.knows(k)) audio.sfx(k, Math.min(MAX_VOLUME, v)); }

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
