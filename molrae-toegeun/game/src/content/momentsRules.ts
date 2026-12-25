/**
 * T-339(REQ-045, D-231) 긴장 순간 연출 moments.json 로더 + 순수 판단(design/tension-moments-spec.md, data-schema §31).
 * - 판정·전조·시간 수치는 읽지도 바꾸지도 않는다. 그리기·소리·진동 계획만 만든다(렌더링 없음 → QA 헤드리스 검사 가능)
 * - 타입은 데이터 모양 그대로(용량, T-281). 공정성 상한(fairness)은 쓰는 쪽(momentFx)에서 자름
 * - 문구 회전: fmix32(fnv1a32(seedFormat{day})) % 개수(모든 사용자 같은 날 같은 줄, 확률형 보상 무관)
 */
import { fmix32, fnv1a32 } from './gender';

type Tables = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export type HapticKind = 'tickWeak' | 'tap' | 'tickMedium' | 'softMedium' | 'basicWeak' | 'basicMedium' | 'success';
export type MomentId = 'caught' | 'win' | 'brink' | 'spotted' | 'talk' | 'relief' | 'start';

interface Duck { mainVol: number; inSec: number; outSec?: number; restoreSec?: number }
export interface Edge { color: string; alpha: number; edgePx: number; steps: number }
interface Slow { animScale: number; fromSec: number; sec: number }
interface Band { px: number; color: string; alpha: number; inSec: number; outSec?: number; fromSec?: number }
type H = HapticKind | null;

export interface MomentsDef {
  enabled: boolean;
  fairness: { maxSfxVolume: number; maxPulseHz: number; maxOverlayAlpha: number; maxSpriteScale: number; maxLetterboxPx: number };
  settings: {
    haptic: { storageKey: string; default: string; labelKey: string; onKey: string; offKey: string; minIntervalSec: number };
    reduceFx: { storageKey: string; default: string; labelKey: string; onKey: string; offKey: string; whenOn: { spriteScale: boolean; hop: boolean; letterbox: boolean; slowMo: boolean; hitstopMul: number; overlayAlphaMul: number; pulse: boolean; typo: string } };
    cineOffCondenses: string[];
  };
  fatigue: { storageKey: string; sameDayRetryCondensed: string[] };
  priority: MomentId[];
  start: null | {
    enabled: boolean; skipFor: string[]; beatFromEndSec: number; focusVignette: Edge & { fadeOutSec: number }; bgmDuck: Duck;
    stamp: { lineKeys: string[]; seedFormat: string; popFromScale: number; popSec: number; fadeOutSec: number };
    sfx: string; sfxNew: string | null; volume: number; fadeInSec: number; haptic: H;
    condensed: { vignette: boolean; bgmDuck: boolean; popFromScale: number; volume: number; haptic: H }; fullFirstN: number;
  };
  win: null | {
    enabled: boolean; outcomes: string[]; hitstopSec: number; bgmFadeOutSec: number; slowMo: Slow | null;
    exhale: { atSec: number; sfx: string | null; sfxNew: string | null; volume: number; fadeInSec: number; captionKeys: string[]; shortCaptionKeys: string[]; captionSec: number; seedFormat: string };
    spotlight: { playerScale: number; playerScaleStar3: number; scaleInSec: number; othersAlpha: number; border: Band & { outSec: number } };
    fanfareAtSec: number; haptic: H; hapticAtSec: number;
    title: { atSec: number; wordKey: string; wordPerfectKey: string; wordShortKey: string; charStaggerSec: number; charPopFromScale: number; charPopSec: number; maxChars: number };
    totalSec: number; condensed: { totalSec: number; hitstopSec: number; fanfareAtSec: number; hapticAtSec: number; titleAtSec: number; typo: string };
    fullFirstN: number; fullAgainOn: string[];
  };
  caught: null | {
    enabled: boolean; hitstopSec: number; bgmFadeOutSec: number; sfx: string; volume: number; fadeInSec: number; haptic: H;
    hop: { px: number; sec: number }; catcherMarkScale: number; catcherMarkSec: number; slowMo: Slow | null; letterbox: Band & { fromSec: number };
    spotlight: { dimColor: string; dimAlpha: number; padPx: number; fromSec: number; inSec: number };
    border: { color: string; px: number; alpha: number; holdSec: number; outSec: number };
    panel: { titleAtSec: number; charStaggerSec: number; dropPx: number; reactionAtSec: number; reactionFadeSec: number };
    condensed: { hitstopSec: number; titleAtSec: number; reactionAtSec: number }; fullFirstN: number;
  };
  spotted: null | {
    enabled: boolean; sources: string[]; onScreenOnly: boolean; mark: { textKey: string; color: string; sec: number }; hop: { px: number; sec: number };
    sfx: string; sfxNew: string | null; volume: number; fadeInSec: number; haptic: H; cooldownSec: number; maxFullPerDay: number; skipIfFunSafeWithinSec: number;
  };
  brink: null | { enabled: boolean; enterAt: number; exitAt: number; vignette: Edge & { alphaIdle: number; pulseWithHeartbeat: boolean }; bgmDuck: Duck; haptic: H };
  relief: null | { enabled: boolean; peakMin: number; withinSec: number; sfx: string | null; sfxNew: string | null; volume: number; fadeInSec: number; captionKeys: string[]; captionSec: number; cooldownSec: number; maxPerDay: number; skipIfFunSafeWithinSec: number };
  talk: null | {
    enabled: boolean;
    warn: { bubblePopFromScale: number; bubblePopSec: number; bgmDuck: Duck; haptic: H };
    hold: { letterbox: Band & { outSec: number }; bgmDuck: Duck; timerBar: { widthPx: number; heightPx: number; color: string }; clockPulse: { color: string; pulseHz: number }; nodButtonPulseHz: number; nodFeedback: { bubbleSquashSec: number; haptic: H }; hintKey: string; hintFirstN: number };
    release: { bgmRestoreSec: number }; dodged: { captionKeys: string[]; captionSec: number; cooldownSec: number }; letterboxFirstPerDay: number;
  };
}

let forced: boolean | null = null;
/** 개발·QA 강제(?moments=1|0). null = 데이터 그대로 */
export function forceMoments(v: boolean | null): void { forced = v; }

const BLOCKS = ['start', 'win', 'caught', 'spotted', 'brink', 'relief', 'talk'] as const;
const cache = new WeakMap<object, MomentsDef>();

/** 테이블 전체(enabled와 무관, 설정 화면·진동 설정용). 꺼진 블록(enabled false)은 null */
export function momentsTableOf(tables: Tables): MomentsDef | null {
  const m = tables['moments'];
  if (!isObj(m) || !isObj(m['settings']) || !isObj(m['fairness'])) return null;
  let d = cache.get(m);
  if (!d) {
    const o: Record<string, unknown> = { ...m };
    for (const k of BLOCKS) if (!isObj(o[k]) || (o[k] as { enabled?: unknown }).enabled === false) o[k] = null;
    if (!Array.isArray(o['priority'])) o['priority'] = ['caught', 'win', 'brink', 'spotted', 'talk', 'relief', 'start'];
    d = o as unknown as MomentsDef;
    cache.set(m, d);
  }
  return d;
}

/** 연출이 켜져 있으면 정의(enabled 또는 개발 강제), 아니면 null */
export function momentsOf(tables: Tables): MomentsDef | null {
  const d = momentsTableOf(tables);
  return d && (forced ?? d.enabled === true) ? d : null;
}

/** 날짜 해시로 문구 하나(모든 사용자 같은 날 같은 줄) */
export function pickByDay(keys: readonly string[] | undefined, seedFormat: string, day: number): string | null {
  if (!keys?.length) return null;
  return keys[fmix32(fnv1a32(seedFormat.replace('{day}', String(day)))) % keys.length] ?? null;
}

export function priorityOf(def: MomentsDef, id: MomentId): number {
  const i = def.priority.indexOf(id);
  return i < 0 ? 99 : i;
}

// ── 전체/짧은 판 판단(순수) ──

export interface FatigueRec { v: 1; start: number; win: number; caught: number; hint: number; lastStartDay: number; caughtDay: number; caughtToday: number; star3: boolean; endlessSeen: boolean }
export const EMPTY_FATIGUE: FatigueRec = { v: 1, start: 0, win: 0, caught: 0, hint: 0, lastStartDay: 0, caughtDay: 0, caughtToday: 0, star3: false, endlessSeen: false };

export function startFull(def: MomentsDef, f: FatigueRec, o: { cineOff: boolean; rankFirstDay: boolean; sameDayRetry: boolean }): boolean {
  if (!def.start || (o.cineOff && def.settings.cineOffCondenses.includes('start'))) return false;
  if (o.sameDayRetry && def.fatigue.sameDayRetryCondensed.includes('start')) return false;
  return o.rankFirstDay || f.start < def.start.fullFirstN;
}

export function winFull(def: MomentsDef, f: FatigueRec, o: { stars: number; cineOff: boolean; rankFirstDay: boolean; firstEndlessResult: boolean }): boolean {
  const d = def.win;
  if (!d || (o.cineOff && def.settings.cineOffCondenses.includes('win'))) return false;
  const again = d.fullAgainOn ?? [];
  if (again.includes('firstStar3') && o.stars >= 3 && !f.star3) return true;
  if (again.includes('rankFirstDay') && o.rankFirstDay) return true;
  if (again.includes('firstEndlessResult') && o.firstEndlessResult) return true;
  return f.win < d.fullFirstN;
}

export function caughtFull(def: MomentsDef, f: FatigueRec, day: number): boolean {
  if (!def.caught) return false;
  if (def.fatigue.sameDayRetryCondensed.includes('caught') && f.caughtDay === day && f.caughtToday >= 1) return false;
  return f.caught < def.caught.fullFirstN;
}

// ── 판 중 순간 감지(순수, 매 프레임 상태를 읽기만) ──

export interface TrackInput {
  /** 표시 시각(초) */
  t: number;
  suspicion: number;
  /** 화면 안 콘 주인(sources)이 지금 보고 있는가 */
  sourceSeeing: boolean;
  /** 위협 중(시선 > 0 또는 돌아보는 중) */
  threat: boolean;
  /** 흠칫을 건너뛰는 상태(컷인·추궁·말걸기·숨기·연출·대표님 인사) */
  skip: boolean;
  /** 마지막 세이프 시각(없으면 -Infinity) */
  safeAt: number;
  ended: boolean;
}
export interface TrackOut { spotted: 'full' | 'mark' | null; brinkEnter: boolean; brinkOn: boolean; relief: boolean }

/** 흠칫(의심 상승 시작 틱)·벼랑 끝(히스테리시스)·안도(노출 최고 의심) 감지. 판정 상태는 읽기만 한다 */
export class MomentTracker {
  private prev = 0;
  private rising = false;
  private spotAt = -1e9;
  spotFull = 0;
  brinkOn = false;
  private exposed = false;
  private peak = 0;
  private reliefAt = -1e9;
  reliefN = 0;
  constructor(private readonly def: MomentsDef) {}

  step(i: TrackInput): TrackOut {
    const out: TrackOut = { spotted: null, brinkEnter: false, brinkOn: false, relief: false };
    const { spotted: sp, brink: bk, relief: r } = this.def;
    const up = i.suspicion > this.prev + 1e-9;
    this.prev = i.suspicion;
    // 흠칫: 화면 안 주인의 시선 안에서 상승 0 → > 0 첫 틱
    if (sp && !i.ended && up && i.sourceSeeing && !this.rising && !i.skip && i.t - this.spotAt >= sp.cooldownSec && i.t - i.safeAt > sp.skipIfFunSafeWithinSec) {
      this.spotAt = i.t;
      out.spotted = this.spotFull < sp.maxFullPerDay ? (this.spotFull++, 'full') : 'mark';
    }
    this.rising = up && i.sourceSeeing;
    // 벼랑 끝(히스테리시스)
    if (bk && !i.ended) {
      if (!this.brinkOn && i.suspicion >= bk.enterAt) out.brinkEnter = this.brinkOn = true;
      else if (this.brinkOn && i.suspicion < bk.exitAt) this.brinkOn = false;
    } else this.brinkOn = false;
    out.brinkOn = this.brinkOn;
    // 안도: 노출(위협) 동안 최고 의심 → 위협이 끝난 프레임에 표시(withinSec 안)
    if (r && !i.ended) {
      if (i.threat) { this.peak = this.exposed ? Math.max(this.peak, i.suspicion) : i.suspicion; this.exposed = true; }
      else if (this.exposed) {
        this.exposed = false;
        if (this.peak >= r.peakMin && i.t - this.reliefAt >= r.cooldownSec && this.reliefN < r.maxPerDay && i.t - i.safeAt > r.skipIfFunSafeWithinSec) {
          this.reliefAt = i.t; this.reliefN++; out.relief = true;
        }
      }
    }
    return out;
  }
}
