/**
 * T-418 P1 관찰 일지 마커·혼잣말, P3 불금 가방·말풍선·소리, P4 도장(판정 없음). 켜진 날만 GameScene이 만듦.
 * 그림이 시트에 없으면 대체 도형(일지 = cool 점 4×4, 가방 = mid 사각형 4×5, 도장 = point 원). 문구는 키로만
 */
import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { getStrings } from '../content';
import type { DaySim, DayEvent, PatrolNpc } from '../core';
import { getPlatform } from '../platform';
import { animate } from '../render/animate';
import { color } from '../render/palette';
import { ATLAS_KEY } from '../render/sprites';
import { addIds, loadIds, loadProgress } from '../state/progress';
import { chalFor, fx } from '../content/funX';
import { getDataTables } from '../data/loader';
import { condMet, type DayStats, type ResultFacts } from '../core/day/fun';
import { v4 } from '../state/v4';
import { TILE } from '../render/tilemap';

type Img = Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;

export interface FunXHost {
  readonly practice: boolean;
  wx(x: number): number;
  sprite(n: PatrolNpc): Phaser.GameObjects.Sprite | undefined;
  /** NPC 말풍선(기존) */
  say(n: PatrolNpc | undefined, text: string, sec: number): void;
  /** 플레이어 머리 위 줄(기존 플레이어 라벨) */
  me(text: string, sec: number): void;
  hint(key: string): void;
}

/** 처음 N회(기기 로컬 횟수). 반환 = 이번이 N회 안 */
export async function firstN(k: string, n: number): Promise<boolean> {
  const st = getPlatform().storage;
  let c = 0;
  try { c = Number(await st.getItem(k)) || 0; if (c < n) await st.setItem(k, String(c + 1)); } catch { /* 무시 */ }
  return c < n;
}

const sfx = (k: string, v?: number) => { if (audio.knows(k)) audio.sfx(k, v); };
const hintOnce = (H: Record<string, any>, k: string, h: FunXHost) => void firstN(k, H['firstN']).then((ok) => { if (ok) h.hint(H['key']); });
const art = (s: Phaser.Scene, f: string, x: number, y: number, w: number, hh: number, c: string): Img =>
  s.textures.exists(ATLAS_KEY) && s.textures.get(ATLAS_KEY).has(f) ? s.add.image(x, y, ATLAS_KEY, f) : s.add.rectangle(x, y, w, hh, color(c));

export class FunXFx {
  private mk: Img | null = null;
  private bag: Img | null = null;
  private age = 0;
  private seen = false;

  constructor(private readonly s: Phaser.Scene, private readonly sim: DaySim, private readonly h: FunXHost) {
    const J = sim.jr, b = sim.content.jr?.b;
    if (!J || !b || h.practice) return;
    const m = b['marker'];
    this.mk = art(s, m['frame'], h.wx(J.x) + TILE / 2, 0, 4, 4, 'cool').setDepth(-650);
    void loadIds(getPlatform().storage, b['storageKey']).then((ids) => { if (ids.includes(J.id)) this.mk?.setAlpha(m['seenAlpha']); });
  }

  onEvent(e: DayEvent): void {
    if (e.type !== 'fri') return;
    const b = this.sim.content.fri!, n = this.sim.fri!.n ?? undefined, str = getStrings(), T = b['tell'], M = b['meet'];
    if (e.stage === 'tell') {
      sfx(T['sfx']);
      if (n && this.sim.floor.isOnScreen(n)) this.h.say(n, str.t(T['lineKey']), T['sec'] + 1);
      hintOnce(b['hint'], 'mt.fri.hint', this.h);
      this.bag = art(this.s, b['bag']['frame'], 0, 0, 4, 5, 'mid').setOrigin(0, 0.5);
    } else if (e.stage === 'meet') {
      // 변형은 일차 순서로 번갈아(10·20일 [0], 15·25일 [1]). T-420(BUG-102): 엘리베이터 앞 첫 마주침은 fri.elev_lead·fri.elev_player
      const v = Math.floor(this.sim.content.day / 5) % 2, E = b['elevator'], el = e.at === 'elev' && !!E['leadLineKey'];
      sfx(M['sfx']);
      this.h.say(n, el ? str.t(E['leadLineKey']) : str.t(M['leadLineKeys'][0], undefined, v), M['lineSec']);
      const pk = el ? E['playerLineKey'] : null;
      this.s.time.delayedCall(M['playerDelaySec'] * 1000, () => this.h.me(pk ? str.t(pk) : str.t(M['playerLineKeys'][0], undefined, v), M['lineSec']));
    } else if (e.stage === 'elev') { if (n && this.sim.floor.isOnScreen(n)) sfx(b['elevator']['sfx']); }
    else { this.bag?.destroy(); this.bag = null; }
  }

  update(dt: number): void {
    const J = this.sim.jr, b = this.sim.content.jr?.b, mk = this.mk;
    this.age += dt;
    if (J && b && mk) {
      const m = b['marker'];
      mk.y = J.y * TILE + TILE / 2 - m['liftPx'] + Math.round(Math.sin(this.age * Math.PI * 2 * m['bobHz']) * m['bobPx']);
      if (!this.seen && this.s.cameras.main.worldView.contains(mk.x, mk.y)) { this.seen = true; hintOnce(b['hint'], 'mt.jr.hint', this.h); }
      if (J.hit) {
        // 지나감: 마커 0.2초 페이드, 혼잣말 + 작은 소리, 로컬 기록(결과와 무관)
        this.mk = null;
        animate(this.s, mk, 200, (k) => mk.setAlpha(1 - k), () => mk.destroy());
        const B = b['bubble'];
        sfx(B['sfx'], B['sfxVol']);
        this.h.me(getStrings().t(`jr.${J.id}`), B['sec']);
        void addIds(getPlatform().storage, b['storageKey'], [J.id]);
      }
    }
    const n = this.sim.fri?.n, sp = n && this.bag && this.h.sprite(n);
    if (sp) {
      // 가방: 오른쪽 볼 때 (+5, −4), 왼쪽 좌우 반전 (−11, −4), 위·아래 (+4, −3). 기준 = 발 위 6px(칸 중심)
      const c = Math.cos(n.facing), side = Math.abs(c) > 0.7;
      (this.bag as Phaser.GameObjects.Image).setFlipX?.(c < -0.7);
      this.bag!.setPosition(sp.x + (side ? (c > 0 ? 5 : -11) : 4), sp.y - (side ? 10 : 9)).setDepth(sp.depth + 1);
    }
  }
}

/**
 * P4 도장: 기록 제외(noRecordIf: practice·trial·race·continued)가 아니고, 출근부가 열린 뒤이고, 도전을 처음 달성하면 일차를 로컬에 찍고 도전 문구 키를 돌려줌.
 * 판정은 칭호와 같은 condMet. 결과 저장(commitResult)보다 먼저 불러 '결과 전' 진행으로 출근부 열림을 판정 [추측: 저장소가 요청 순서대로 처리]
 */
export async function stampToday(day: number, mode: string, c: Parameters<typeof chalFor>[3], stats: DayStats | undefined, facts: ResultFacts, no: Record<string, boolean | undefined>): Promise<string | null> {
  const T = getDataTables(), b = fx(T, 'challenge'), ch = chalFor(T, day, mode, c), st = getPlatform().storage, sel = v4().stages.selectUnlockAfterDay;
  if (!b || !ch || !stats || (b['noRecordIf'] as string[]).some((k) => no[k])) return null;
  if (day <= sel && (await loadProgress(st)).unlockedDay <= sel) return null;
  return ch.when.every((x) => condMet(stats, facts, x)) && (await addIds(st, b['storageKey'], [day], 'days')).length ? ch.key : null;
}

/** 결과 도장 ×resultScale(패널 오른쪽 위). 목표 체크 뒤 찍힘(×1.3 → ×1, 0.12초) + 소리 */
export function stampFx(s: Phaser.Scene, bg: Phaser.GameObjects.Rectangle, depth: number, keep: (o: Phaser.GameObjects.GameObject) => void): void {
  const S = fx(getDataTables(), 'challenge')!['stamp'], r = bg.getBounds(), k = S['resultScale'];
  s.time.delayedCall(800, () => {
    const im = stampImg(s, r.right - 24 + 5 * k, r.top - 6 + 5 * k, S['frame']).setScrollFactor(0).setDepth(depth).setScale(k * 1.3);
    animate(s, im, 120, (p) => im.setScale(k * (1.3 - 0.3 * p)));
    sfx(S['sfx'], S['sfxVol']);
    keep(im);
  });
}

/** 도장 그림 10×10(없으면 point 원) */
export const stampImg = (s: Phaser.Scene, x: number, y: number, f = 'ui/coupon_stamp'): Img => art(s, f, x, y, 9, 9, 'point');
