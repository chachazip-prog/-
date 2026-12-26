/** T-430 사본(t383): 탭 이동(TapDriver)·패드(PadDriver)를 같은 봇 정책으로 비교. 입력 기록(판단 입력·무입력 구간), 전조→정지 지연, 멈춘 뒤 적발 감사 추가. RunOpts.view로 옛 화면(조작대 72px) 재현 */
/** T-303 사본(t298): coWalkBot 전달, 움직이는 가림·어둠 켜진 틱에 그린 콘(conePolygon 14광선)과 판정(canSee) 일치 검사(coneCheck). */
/** T-298 사본(t193): ② 잠깐만 봇 반응(waitReact), ④ hideBot 전달, 원인불명 상승 귀속(unexplainedBy), 의심 시계열 해시(susHash). */
/**
 * T-193 사본: 선행 미달 분류 키에 '직전 1초 안 방향 전환 전조(tell) 여부'(tt1/tt0)를 붙임(D-164 확대 판단). 아래는 T-189 설명.
 * T-189 사본(T-184 + ① 말걸기 취소 때 패드 상태(누름/뗌)·퇴근 단계 기록(D-162 경비 분리 집계) ② 퇴근 단계 말걸기 성립 횟수(I-1 망토)
 * ③ 무반응 봇 옵션 holdThroughBlock: 막혀도 패드를 계속 누름(직진 봇 기본 동작 확인용)). 아래는 T-184 설명.
 * T-184 사본(T-168 하니스 + ① 아이템 훅(RunOpts.items: dayItemsFromArg, 망토는 퇴근 시작 때 켬) ② 화살표·화면 선행 길이 분포(0.4·0.52초)
 * ③ D-154 첫 칸 보장 노출 정의(누른 뒤 새로 시작된 전조·시선만, tellStartedAt·pressedAt 기록) ④ 망토 중 말걸기·시선 상승 계측). 아래는 T-168 설명.
 * T-168 하루 전체 QA 하네스(T-141 사본 + 방향 패드 입력). 봇 입력은 DaySim.setPad(PadDriver, §7-5 노이즈)·pressAction/tapAction·tapChip·
 * acceptOffer(말풍선)뿐이다. 옛 moveTo·tapWorld·tapMission 이동은 쓰지 않는다. 패드 지표(η·범프·코너 보정·정지 좌표·첫 칸 보장 노출·얼음 오출발)를 함께 잰다.
 * 아래는 T-141 원래 설명.
 * T-141 하루 전체 QA 하네스(T-131 하네스 사본 + 갱신). 변경점: ① 미리보기 빌드 조립(생성 맵·미션 v3·성별 시설·순회, lib/t141content)
 * ② 새 미션 행동(fetch·remote_start·grab·queue) 봇 조작 추가 ③ 플레이 시간 보정 제거(결과 timeSec에 인트로 포함됨, BUG-013 수정)
 * ④ 인사팀 우회 측정 없음 ⑤ 순회 자리 비움 중 의심 상승 비율(gdd-v3 §3-4) 계측.
 * 원래 설명: 하루 전체 QA 하네스 (헤드리스). buildDayContent + DaySim을 봇으로 끝까지 돌리고
 * 공정성(화면 밖·전조·페이크)·말걸기·배경 동료·인원·퇴근 방해 지연을 매 틱 관찰한다.
 * 제품 코드(src/)는 읽기만 한다. 봇이 쓰는 입력은 사람과 같은 공개 API(tapWorld·tapMission)뿐이고,
 * 봇이 '보는' 정보는 화면에 그려지는 것(콘·전조 '!'·말풍선·가장자리 화살표·미니게임 게이지)으로 한정한다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DaySim, createRng, canSee, conePolygon, inCone, angleDiff, hasLineOfSight, findPath,
  type PatrolNpc, type Rng, type DayContent, type DayEvent, type SimEvent, type Threat, type NpcMode, type MissionRuntime,
} from '../../src/core';
import { PadDriver, PAD_NOISE, gauss, scaleNoise, type PadNoise, type PadDriverStats } from './padDriver';
import { TapDriver, type TapModel } from './tapDriver';
import { type Tables } from '../../src/content/buildDay';
import { CAMERA_VIEW } from '../../src/config/display';
import { contentV3 } from './t141content';
import type { DayItems } from '../../src/core/day/items';

export const VIEW = CAMERA_VIEW;

export function loadTables(dir: string): Tables {
  const t: Record<string, unknown> = {};
  for (const f of readdirSync(dir)) if (f.endsWith('.json')) t[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  return t;
}

export function contentFor(tables: Tables, day: number): DayContent {
  return contentV3(tables, day);
}

// ── 봇 ─────────────────────────────────────────────────

export interface BotParams {
  readonly name: string;
  /** 위험 신호에 탭 정지(위장)로 반응 */
  readonly disguise: boolean;
  readonly reactMu: number;
  readonly reactSd: number;
  /** 위험 신호를 놓칠 확률(반응 안 함) */
  readonly missRate: number;
  /** 미니게임·게이트 타이밍 오차 σ(초) */
  readonly timingSd: number;
  /** 위험이 사라진 뒤 다시 출발까지(초) */
  readonly resumeDelay: number;
  /** 필수 외 미션 추가 확률 */
  readonly extraMissionProb: number;
  /** 화장실 보너스 욕심(초) */
  readonly restroomBonusSec: number;
  /** 말걸기 말풍선에 반응: none = 무시, stop = 탭(위장), evade = 반대쪽으로 피함 */
  readonly talkReact: 'none' | 'stop' | 'evade';
  /** T-298 ② 잠깐만! 호출: stop = 반응 지연 뒤 멈춤(위장), none = 무시(돌파) */
  readonly waitReact?: 'stop' | 'none';
  /** T-303 ⑦ 하니스 따라가기(시선 멈춤 유지) */
  readonly coFollow?: boolean;
  /** 말걸기 반응 지연을 고정(초). 없으면 reactMu/Sd */
  readonly talkReactSec?: number;
  /** 인사 QTE 반응(단순 반응시간, '!' 표시 후) */
  readonly qteMu: number;
  readonly qteSd: number;
  /** QTE '?' 단계에서 성급히 누를 확률 */
  readonly qteEarly: number;
  /** 공범 제안 수락 확률 */
  readonly acceptOffer: number;
  /** 패드 노이즈(§7-5) */
  readonly noise: PadNoise;
  /** 시작 칸 도착 뒤 행동 버튼까지 N(useMu, useSd)초 */
  readonly useMu: number;
  readonly useSd: number;
  /** 미션 출발 때 칩을 톡해 길 안내를 켤 확률 */
  readonly chipGuideProb: number;
  /** T-430 미션을 자리에 돌아오지 않고 이어서 함(들고 돌아가야 하는 미션 제외, 가까운 것부터) */
  readonly chain?: boolean;
  /** T-438 끝낼 미션 수 목표. 이 수를 끝내면 더 나가지 않음(없으면 기존 동작) */
  readonly maxMissions?: number;
  /** T-438 지도를 보고 고르는 사람: ① 열린 미션 중 예상 시간이 짧은 것부터 ② 근태 점검 카운트다운('자리로 복귀! n초') 숫자 안에 끝내고 앉을 수 있으면 계속(여유 2초) */
  readonly planner?: boolean;
  /** T-439 사람 오차(없으면 이전 동작 그대로): estSd = 미션별 예상 시간 오차(로그 표준편차, 판마다 고정), thinkMu·thinkSd = 자리에서 다음 할 일을 고르는 망설임(초), honestSpot = 장소가 숨은 할 일은 구역 입구까지만 알고 있음, dareSec = 예상보다 이만큼 모자라도 일단 가 봄(초), packPause = 짐 싸는 중 시선이 보이면 톡해서 멈춤(놓칠 확률·반응 시간은 걷기와 같음) */
  readonly human?: { readonly estSd: number; readonly thinkMu: number; readonly thinkSd: number; readonly honestSpot: boolean; readonly dareSec?: number; readonly packPause?: boolean };
}

/**
 * η 보정 결과(T-168): §7-5 표 그대로는 캐주얼 η ≈ 0.89라 목표(0.83~0.87)보다 높아, 모든 노이즈 크기를 PAD_SCALE배 했다.
 * 직진 봇 = 욕심, 위장(캐주얼 기준) = 캐주얼, 초보 = 신중 노이즈. 환경 변수 QA_PAD_SCALE로 바꿀 수 있음
 */
export const PAD_SCALE = Number(process.env['QA_PAD_SCALE'] ?? 1.3);
const PAD_K = (n: string): PadNoise => scaleNoise(PAD_NOISE[n]!, PAD_SCALE, `${n}x${PAD_SCALE}`);

export const BOTS: Record<string, BotParams> = {
  straight: { name: '직진', disguise: false, reactMu: 0, reactSd: 0, missRate: 1, timingSd: 0.10, resumeDelay: 0, extraMissionProb: 1, restroomBonusSec: 2, talkReact: 'none', qteMu: 0.38, qteSd: 0.10, qteEarly: 0.02, acceptOffer: 1, noise: PAD_K('greedy'), useMu: 0.25, useSd: 0.08, chipGuideProb: 0 },
  disguise: { name: '위장(캐주얼 기준)', disguise: true, reactMu: 0.38, reactSd: 0.10, missRate: 0.05, timingSd: 0.10, resumeDelay: 0.2, extraMissionProb: 0.5, restroomBonusSec: 2, talkReact: 'stop', qteMu: 0.38, qteSd: 0.10, qteEarly: 0.02, acceptOffer: 0.6, noise: PAD_K('casual'), useMu: 0.30, useSd: 0.10, chipGuideProb: 0.3 },
  novice: { name: '초보(반응 느림)', disguise: true, reactMu: 0.65, reactSd: 0.15, missRate: 0.2, timingSd: 0.15, resumeDelay: 0.1, extraMissionProb: 0, restroomBonusSec: 0, talkReact: 'stop', qteMu: 0.55, qteSd: 0.15, qteEarly: 0.06, acceptOffer: 0.3, noise: PAD_K('careful'), useMu: 0.35, useSd: 0.10, chipGuideProb: 0.7 },
};

const ACTION_EST: Record<string, number> = { fetch_carry: 2, remote_start_fetch: 3.5, queue_wait_tap: 4, pour_tap_stop: 2.5, trip_safe_zone: 5.5, nap_tap_toggle: 6, screen_swap_tap: 8.5, rhythm_tap: 6 };


/** 화면에 화살표가 그려지는 사원증 줄(GameScene edgeArrowKey와 같은 규칙: boss/guard/snitch/hr) */
export function lanyardOf(sim: DaySim, n: PatrolNpc): string {
  // T-223: 걷는 동료(v5, GameScene lanyard 'walker')는 배경 동료가 아니라 화살표 대상(offscreenArrow일 때)
  if (n.def.role === 'walker' && process.env['QA_NOWALKER'] !== '1') return 'walker';
  const a = n.def.actorId ?? '';
  if (a.startsWith('background:')) return 'background';
  return sim.content.actors[a]?.lanyard ?? 'background';
}
export const ARROW_LANYARDS = new Set(['boss', 'guard', 'snitch', 'hr', ...(process.env['QA_NOWALKER'] === '1' ? [] : ['walker'])]);

/** T-360 이전 봇 동작(단일 난수·막힘 무대응)을 재현: QA_LEGACY_BOT=1 */
export const LEGACY_BOT = process.env['QA_LEGACY_BOT'] === '1';

export class Bot {
  private r: Rng;
  readonly drv: PadDriver | TapDriver;
  /** T-430 입력 기록: go 출발, stop 정지, turn 방향 바꾸기(패드), act 행동·집중 톡, offer 수락, miss 헛톡 */
  readonly inputs: { t: number; k: string }[] = [];
  readonly log = (k: string): void => { if (this.sim.phase !== 'intro') this.inputs.push({ t: this.sim.floor.time, k }); };
  private get tm(): boolean { return this.sim.floor.tm !== null; }
  /** 위험 반응으로 멈출 수 있는 이동인가(패드 = 경로 이동 아님, 탭 = 내가 보낸 이동) */
  private get canStop(): boolean { return this.drv instanceof TapDriver ? this.drv.own : !this.sim.floor.player.onPath; }
  /** 전조를 본(신호 시작) 뒤 실제 정지까지(초). 걷는 중 반응한 것만 */
  readonly stopLat: number[] = [];
  private latFrom: number | null = null;
  private wasDanger = new Map<PatrolNpc, boolean>();
  private reactAt = Infinity;
  private reactTalkAt = Infinity;
  private waitAt = Infinity;
  private waitSeen = false;
  private coT: { x: number; y: number } | null = null;
  private aware = false;
  private clearSince = 0;
  private stoppedAt = -1;
  private ignoreUntil = new Map<PatrolNpc, number>();
  private gateTapAt = Infinity;
  private gateNext = 0;
  private prevMarker = -1;
  private coffeeTarget = -1;
  private napThr = -1;
  private biteTarget = 0;
  private queueTapAt = -1;
  private zoneWaitFrom = -1;
  private pathLen = new Map<string, number>();
  private doExtra: boolean;
  private lastRetarget = -1;
  private evadeTarget: { x: number; y: number } | null = null;
  private freezeAt = Infinity;
  private qteObj: unknown = null;
  private qteAt = Infinity;
  private qteEarlyAt = Infinity;
  private offerSeen: unknown = null;
  private offerAcceptAt = Infinity;
  /** 지금 가려는 미션(원정) */
  private target: string | null = null;
  /** 시작 칸 도착 뒤 버튼 누를 시각 */
  private useAt = Infinity;
  private useKey = '';
  private restroomExitByPad = false;
  /** 말걸기 반응 로그: 전조 시작마다 반응했는가 */
  readonly talkReactions: { npc: string; t: number }[] = [];
  /** 사용 버튼 지연 표본·1칸 보정 사용 수 */
  readonly useStats = { presses: 0, delaySum: 0, assist1: 0, chipStarts: 0, chipGuides: 0, restroomPadExit: 0, restroomButtonExit: 0 };

  constructor(readonly p: BotParams, readonly sim: DaySim, seed: string, tap: TapModel = { fingerSec: 0, nextMu: 0, nextSd: 0 }) {
    this.r = createRng(`bot-${p.name}-${seed}`);
    this.seedStr = seed;
    this.doExtra = this.rs('extra').chance(p.extraMissionProb);
    { // 입력 기록(두 방식 공통)
      const o = sim.tapAction.bind(sim), a = sim.acceptOffer.bind(sim), sp = sim.setPad.bind(sim);
      let last: unknown = null;
      sim.tapAction = ((x?: number) => { this.log('act'); return o(x as number); }) as typeof sim.tapAction;
      sim.acceptOffer = (() => { this.log('offer'); return a(); }) as typeof sim.acceptOffer;
      if (!sim.floor.tm) sim.setPad = ((d: Parameters<typeof sp>[0]) => { if (d !== last) { this.log(d === null ? 'stop' : last === null ? 'go' : 'turn'); last = d; } sp(d); }) as typeof sim.setPad;
    }
    this.drv = sim.floor.tm ? new TapDriver(sim, tap, createRng(`tap-${p.name}-${seed}`), this.log) : new PadDriver(sim, p.noise, createRng(`pad-${p.name}-${seed}`), (n) => createRng(`pad-${p.name}-${seed}-${n}`));
  }

  private seedStr = '';
  private streams = new Map<string, Rng>();
  /** T-360: 용도별 난수 스트림(시드 파생). 한 용도의 소비 횟수가 달라져도 다른 용도의 결정은 그대로다. QA_LEGACY_BOT=1이면 옛 단일 난수 */
  private rs(name: string): Rng {
    if (LEGACY_BOT) return this.r;
    let s = this.streams.get(name);
    if (!s) { s = createRng(`bot-${this.p.name}-${this.seedStr}-${name}`); this.streams.set(name, s); }
    return s;
  }
  private npcKey(n: PatrolNpc): string { return `${n.def.actorId ?? n.def.id}`; }
  private delay(name = 'react'): number { return Math.max(this.p.reactMu === 0 ? 0 : 0.1, this.p.reactMu + this.p.reactSd * gauss(this.rs(name))); }

  /** 화면에 보이는 위험 신호 */
  private dangerOf(n: PatrolNpc, th: Threat): 'gaze' | 'talk' | null {
    const f = this.sim.floor;
    if (n.gazeMultiplier <= 0 || lanyardOf(this.sim, n) === 'background') return null;
    if ((this.ignoreUntil.get(n) ?? -1) > f.time && th !== 'seeing' && th !== 'turning') return null;
    const on = f.isOnScreen(n);
    if (n.mode === 'tell' && n.tellKind === 'talk') return on ? 'talk' : null;
    if (n.ignoresPlayer) return null;
    if (on) {
      if (th === 'seeing' || th === 'turning') return 'gaze';
      if (n.coneActive) {
        const c = n.cone;
        const p = f.player.pos;
        if (inCone(n.pos, n.facing, { range: c.range + 1.5, halfAngleDeg: c.halfAngleDeg + 10 }, p) && hasLineOfSight(f.map, n.pos, p)) return 'gaze';
      }
      return null;
    }
    if (!ARROW_LANYARDS.has(lanyardOf(this.sim, n))) return null;
    if (th === 'turning') return 'gaze';
    if (th === 'approaching' && f.camera) {
      const above = n.y < f.camera.visibleTop;
      const edge = above ? f.camera.visibleTop - n.y : n.y - f.camera.visibleBottom;
      if (edge < 3) return 'gaze';
    }
    return null;
  }

  /** 매 스텝 sim.step() 전에 호출. 입력은 setPad(드라이버)·pressAction·tapChip·acceptOffer(말풍선)뿐 */
  /** 망토 장착 판: 퇴근 시작(짐 싸기) 순간부터 켤 수 있을 때 켬(퇴근 말걸기 방해를 막는 사람의 보통 사용) */
  cloakAtLeave = false;
  craftPolicy: 'ignore' | 'grab' | 'route' | 'late' = 'ignore';
  private matSkip = new Set<string>();
  private matGoal: { key: string; since: number } | null = null;
  /** T-383: 가방 칸 톡(조합 → 사용). 0.3초 간격 */
  private craftNext = 0;
  craftAct(): void {
    const sim = this.sim, cr = sim.craft;
    if (!cr || this.craftPolicy === 'ignore' || sim.floor.time < this.craftNext) return;
    if (sim.phase !== 'day' && sim.phase !== 'leave') return;
    const mk = [...cr.makeable()];
    if (mk.length) {
      const r = sim.craftTap(mk[0]!);
      if (r.kind === 'choose') {
        const order = ['report', 'stamp_set', 'plan', 'coffee', 'clip', 'mirror'];
        sim.craftChoose(r.slot, [...r.options].sort((a, b) => order.indexOf(a) - order.indexOf(b))[0]!);
      }
      this.craftNext = sim.floor.time + 0.3; return;
    }
    for (let i = 0; i < cr.bag.length; i++) {
      const s = cr.bag[i];
      if (!s || s.k !== 'item' || s.active) continue;
      if (sim.craftTap(i).kind === 'use') { this.craftNext = sim.floor.time + 0.3; return; }
    }
  }
  /** 줍기 경유지: dest로 가기 전에 우회가 가장 작은 재료 칸을 들름 */
  private via(dest: { x: number; y: number }): { x: number; y: number } {
    const sim = this.sim, cr = sim.craft, f = sim.floor;
    if (!cr || this.craftPolicy === 'ignore' || (sim.phase !== 'day' && sim.phase !== 'leave') || sim.reportActive || sim.hrCountdown !== null || !cr.bag.includes(null)) return dest;
    const len = (a: { x: number; y: number }, b: { x: number; y: number }): number => {
      if (a.x === b.x && a.y === b.y) return 0;
      const p = findPath(f.map, a, b, f.blockedForPlayer);
      return p && p.length ? p.length : Infinity;
    };
    const from = f.player.tile;
    const direct = len(from, dest);
    let best: { x: number; y: number; id: string } | null = null, bd = Infinity;
    for (const m of cr.floorMats) {
      if (this.matSkip.has(`${m.x},${m.y}`)) continue;
      const a = len(from, m); if (a === Infinity) continue;
      const det = a + len(m, dest) - (direct === Infinity ? 0 : direct);
      if (det < bd) { bd = det; best = m; }
    }
    const free = sim.phase === 'day' && (this.craftPolicy === 'grab' || (this.craftPolicy === 'late' && sim.work >= sim.content.work.quota && (!this.lateEta || (!!best && this.lateRoom(len(from, best) + len(best, sim.content.playerSeat))))));
    if (!best || (!free && bd > 4)) return dest;
    if (!free && this.routeEta && this.craftPolicy === 'route' && !this.routeRoom(bd, len(from, dest))) return dest;
    const key = `${best.x},${best.y}`;
    if (this.matGoal?.key !== key) this.matGoal = { key, since: f.time };
    else if (f.time - this.matGoal.since > 12) this.matSkip.add(key);
    return { x: best.x, y: best.y };
  }
  /**
   * T-392 '할당량 후' 재정의: 할당량을 채운 뒤, 재료 왕복 시간 T(지금 칸 → 재료 → 자리, 타일/속도/η)와
   * 남은 필수 미션 예상 소요 E(끝나지 않은 미션 중 예상 소요가 짧은 남은 필수 수 k개의 합, 미션 1개 예상은 plan()과 같은 식)에 대해
   * (E + T) × 1.3 + 3초 ≤ 남은 근무 시간 R(dayPhaseSec − dayTime)일 때만 우회 상한 없이 줍는다.
   * 못 맞추면 '길 위만'(우회 4칸 이내)과 같게 동작. 퇴근 단계는 늘 '길 위만'.
   * (T를 넣은 이유: 근무 끝 무렵 재료를 주우러 갔다가 퇴근 시작 때 자리에 없어 짐 싸기가 늦어지고 초과근무로 끝나는 판 방지, 62일 진단)
   */
  lateEta = false;
  private lateRoom(tripTiles: number): boolean {
    const sim = this.sim, c = sim.content, f = sim.floor;
    if (!Number.isFinite(tripTiles)) return false;
    const k = Math.max(0, c.missionsRequired - sim.missionsDone());
    const R = c.dayPhaseSec - sim.dayTime;
    const T = tripTiles / f.rules.playerSpeedTilesPerSec / (sim.padEta ?? 0.85);
    let E = 0;
    if (k > 0) {
      const ests = sim.missions.filter((m) => m.state !== 'done' && m.state !== 'failed').map((m) => this.missionEst(m)).sort((a, b) => a - b);
      if (ests.length < k) return false;
      E = ests.slice(0, k).reduce((a, b) => a + b, 0);
    }
    return (E + T) * 1.3 + 3 <= R;
  }
  /**
   * T-396(D-254 B): '길 위만' 시간 점검(옵션 routeEta, 기본 끔). lateRoom과 같은 식 (E + T) × 1.3 + 3초 ≤ R, 못 맞추면 줍지 않음.
   * T = 이번 우회 추가 칸(재료 경유 − 직행) 시간. 근무 단계: E = 남은 필수 미션 예상 합(lateRoom과 같음),
   * R = dayPhaseSec − dayTime. 퇴근 단계: E = 지금 칸 → 게이트 걷기 시간 + 5초(게이트·엘리베이터 여유, 짐 싸기 중이면 + packSec),
   * R = 초과근무 시각까지 남은 초((overtimeAtMin − clockMin) / leaveMinPerSec).
   */
  routeEta = false;
  private routeRoom(detourTiles: number, directTiles: number): boolean {
    const sim = this.sim, c = sim.content, f = sim.floor;
    const spd = f.rules.playerSpeedTilesPerSec * (sim.padEta ?? 0.85);
    const T = Math.max(0, detourTiles) / spd;
    let E = 0, R: number;
    if (sim.phase === 'leave') {
      const ck = c.clock as unknown as { overtimeAtMin: number; leaveMinPerSec: number };
      R = (ck.overtimeAtMin - sim.clockMin) / Math.max(1e-6, ck.leaveMinPerSec);
      const g = c.leave.gate.spot, here = f.player.tile;
      const toGate = findPath(f.map, here, g, f.blockedForPlayer)?.length ?? directTiles;
      E = (Number.isFinite(toGate) ? toGate : 30) / spd + 5 + (sim.leaveStage === 'pack' ? ((c.leave as unknown as { packSec?: number }).packSec ?? 0) : 0);
    } else {
      R = c.dayPhaseSec - sim.dayTime;
      const k = Math.max(0, c.missionsRequired - sim.missionsDone());
      if (k > 0) {
        const ests = sim.missions.filter((m) => m.state !== 'done' && m.state !== 'failed').map((m) => this.missionEst(m)).sort((a, b) => a - b);
        if (ests.length < k) return false;
        E = ests.slice(0, k).reduce((a, b) => a + b, 0);
      }
    }
    return (E + T) * 1.3 + 3 <= R;
  }
  missionEst(m: MissionRuntime): number {
    const sim = this.sim, f = sim.floor, c = sim.content;
    let E = m.def.mechanic === 'trip_safe_zone' ? 3.3 + this.p.restroomBonusSec : (ACTION_EST[m.def.mechanic] ?? 6);
    if (m.def.startsAt === 'arrive_spot') {
      let len = this.pathLen.get(m.def.id);
      if (len === undefined) { len = this.knownLen(m); this.pathLen.set(m.def.id, len); }
      E += (len * 2) / f.rules.playerSpeedTilesPerSec / (sim.padEta ?? 0.85) + 0.5 + this.p.useMu;
    }
    return E * this.estErr(m);
  }
  cloakOnAt = -1;
  /** T-390: 출발 전 전조 확인(모든 봇·정책 공통). 서 있다가 걷기 시작할 때 보이는 시선 전조가 있으면 기다림(놓친 전조 제외, 최대 4초) */
  departHold = false;
  private missedGaze = new Set<PatrolNpc>();
  private holdFrom = -1;
  private holdDepart(): boolean {
    const sim = this.sim, f = sim.floor;
    const starting = this.departHold && this.p.disguise && this.drv.held === null && !!this.drv.goal && !this.drv.paused && !this.drv.arrived && f.player.mode !== 'moving' && sim.hrCountdown === null && !sim.activity;
    if (!starting || !f.npcs.some((n) => !this.missedGaze.has(n) && this.dangerOf(n, f.threatOfNpc(n)) === 'gaze')) { this.holdFrom = -1; return false; }
    if (this.holdFrom < 0) this.holdFrom = f.time;
    return f.time - this.holdFrom <= 4;
  }
  act(): void {
    if (this.cloakAtLeave && this.cloakOnAt < 0 && this.sim.phase === 'leave' && this.sim.activateCloak()) this.cloakOnAt = this.sim.floor.time;
    this.decide();
    if (!this.holdDepart()) this.drv.drive();
  }

  private decide(): void {
    const sim = this.sim, f = sim.floor, p = f.player, now = f.time, P = this.p;
    if (sim.phase === 'intro' || sim.phase === 'ended') return;
    if (this.latFrom !== null && p.mode !== 'moving') { this.stopLat.push(now - this.latFrom); this.latFrom = null; }
    let dangerGaze = false, dangerTalk = false;
    for (const n of f.npcs) {
      const d = this.dangerOf(n, f.threatOfNpc(n));
      const was = this.wasDanger.get(n) === true;
      this.wasDanger.set(n, d !== null);
      if (d === 'gaze') dangerGaze = true;
      if (d === 'talk') dangerTalk = true;
      if (!d) this.missedGaze.delete(n);
      if (d && !was) {
        if (d === 'talk' && P.talkReact !== 'none') {
          const dl = P.talkReactSec ?? this.delay(`react-talk-${this.npcKey(n)}`);
          if (P.talkReactSec !== undefined || !this.rs(`miss-talk-${this.npcKey(n)}`).chance(P.missRate)) this.reactTalkAt = Math.min(this.reactTalkAt, now + dl);
        } else if (d === 'gaze' && P.disguise) {
          if (p.mode === 'moving' && this.canStop && this.latFrom === null) this.latFrom = now;
          if (!this.rs(`miss-gaze-${this.npcKey(n)}`).chance(P.missRate)) this.reactAt = Math.min(this.reactAt, now + this.delay(`react-gaze-${this.npcKey(n)}`));
          else { this.missedGaze.add(n); this.latFrom = null; }
        }
      }
    }
    // T-298 ② 잠깐만!: 화면 말풍선(또는 가장자리 화살표)·힌트가 뜨면 반응 지연 뒤 멈춤
    const wv = (sim as unknown as { localTension?: { waitView: { stage: string } | null } | null }).localTension?.waitView ?? null;
    const waitOn = !!wv && (wv.stage === 'tell' || wv.stage === 'decide' || wv.stage === 'talk') && P.waitReact === 'stop';
    if (waitOn && this.waitAt === Infinity && !this.waitSeen) { this.waitAt = now + this.delay(); this.waitSeen = true; }
    if (!wv) { this.waitSeen = false; this.waitAt = Infinity; }
    if (waitOn && now >= this.waitAt && p.mode === 'moving' && !this.drv.paused) { this.waitAt = Infinity; this.stop(); return; }
    const danger = dangerGaze || (dangerTalk && P.talkReact === 'stop') || (waitOn && this.drv.paused);
    if (!dangerGaze) this.latFrom = null;
    if (!dangerGaze && !dangerTalk) { this.aware = false; this.reactAt = Infinity; this.reactTalkAt = Infinity; }
    if (danger) this.clearSince = now;
    if (now >= this.reactAt) { this.reactAt = Infinity; if (dangerGaze) this.aware = true; }
    const talkFire = now >= this.reactTalkAt;
    if (talkFire) this.reactTalkAt = Infinity;
    const clearFor = now - this.clearSince;

    // 인사 QTE: 행동 버튼(집중 상황)
    if (sim.qteActive && sim.qte) {
      const q = sim.qte;
      if (this.qteObj !== q) {
        this.qteObj = q; this.qteAt = Infinity;
        this.qteEarlyAt = this.rs('qte').chance(P.qteEarly) ? now + this.rs('qte').range(0, q.preCueSec) : Infinity;
      }
      this.drv.pause();
      if (q.phase === 'precue' && now >= this.qteEarlyAt) { sim.tapAction(0.1); this.qteEarlyAt = Infinity; return; }
      if (q.phase === 'window' && this.qteAt === Infinity) this.qteAt = now + Math.max(0.12, P.qteMu + P.qteSd * gauss(this.rs('qte')));
      if (q.phase === 'window' && now >= this.qteAt) sim.tapAction(0.1);
      return;
    }
    // 대표님 얼음: 반응 지연 뒤 손 뗌, 얼음 동안 새 출발 안 함
    if (sim.frozen) { if (this.freezeAt === Infinity) this.freezeAt = now + this.delay(); } else this.freezeAt = Infinity;
    if (sim.frozen && now >= this.freezeAt) {
      if (this.drv.held) this.drv.pause();
      if (sim.activity) this.playActivity(true);
      return;
    }
    if (sim.frozen) { this.plan(); return; }
    if (this.drv.paused && !sim.frozen && sim.ceoState !== 'none' && this.stoppedAt < 0) this.drv.resume();
    // 공범 제안: 반응 지연 뒤 행동 버튼(수락) 또는 말풍선
    if (sim.offer && this.offerSeen !== sim.offer) { this.offerSeen = sim.offer; this.offerAcceptAt = this.rs('offer').chance(P.acceptOffer) ? now + this.delay('offer') : Infinity; }
    if (sim.offer && now >= this.offerAcceptAt) {
      this.offerAcceptAt = Infinity;
      if (sim.actionState().kind === 'accept') sim.tapAction(); else sim.acceptOffer();
    }

    if (sim.phase === 'leave' && sim.leaveStage === 'gate') { this.gate(); return; }
    this.prevMarker = -1; this.gateTapAt = Infinity;

    if (p.mode === 'talked') return;

    // 말걸기 반응(떼기)
    if (talkFire && dangerTalk) {
      this.talkReactions.push({ npc: 'talk', t: now });
      if (P.talkReact === 'stop' && p.mode === 'moving' && !sim.activity) { this.stop(); return; }
      if (P.talkReact === 'evade' && !sim.activity) { this.evade(); return; }
    }
    if (this.evadeTarget) {
      if (!dangerTalk || this.drv.arrived) this.evadeTarget = null; else return;
    }

    if (sim.activity) { this.useAt = Infinity; this.playActivity(this.aware && dangerGaze); return; }

    const inPack = sim.phase === 'leave' && sim.leaveStage === 'pack' && sim.playerAtSeat;
    if (inPack && P.human?.packPause) {
      const paused = sim.actionState().labelKey === 'action.pack_resume';
      if (!paused && this.aware && dangerGaze) { sim.tapAction(0.1); return; }
      if (paused) { if (!dangerGaze && clearFor >= P.resumeDelay) sim.tapAction(0.1); return; }
    }
    if (p.mode === 'moving' && this.canStop && this.aware && dangerGaze && !sim.gateOpen && !inPack) { this.stop(); return; }

    // 위장 중 → 위험이 사라지면 다시 누름(오래 막히면 조바심에 출발)
    if (this.drv.paused) {
      const waited = this.stoppedAt >= 0 ? now - this.stoppedAt : 0;
      if ((!danger && clearFor >= P.resumeDelay) || waited > 4) {
        if (waited > 4) for (const n of f.npcs) this.ignoreUntil.set(n, now + 2);
        this.drv.resume();
        this.stoppedAt = -1;
      }
      return;
    }
    if (danger && P.disguise && p.mode !== 'moving' && this.aware) return;
    // T-303 ⑦ 하니스 따라가기(coFollow): 초대받았으면 동료 바로 뒤 칸으로. 위 시선 멈춤 규칙은 그대로 적용
    if (P.coFollow && sim.phase === 'leave') {
      const lt = (sim as unknown as { localTension?: { coWalkView: { npc: PatrolNpc } | null; stats: { coWalk?: { invited: boolean; over: boolean } } } | null }).localTension;
      const cv = lt?.coWalkView, cs = lt?.stats.coWalk;
      if (cv && cs?.invited && !cs.over && !sim.gateOpen && sim.leaveStage === 'walk') {
        const n = cv.npc; const t = { x: Math.floor(n.x - Math.cos(n.facing)), y: Math.floor(n.y - Math.sin(n.facing)) };
        if (t.x !== p.tile.x || t.y !== p.tile.y) { if (!this.coT || this.coT.x !== t.x || this.coT.y !== t.y) { this.drv.goTo(t); this.coT = t; } }
        return;
      }
    }
    this.plan();
  }

  private stop(): void { this.drv.pause(); this.stoppedAt = this.sim.floor.time; }

  private evade(): void {
    const f = this.sim.floor, p = f.player;
    const n = f.npcs.find((x) => x.mode === 'tell' && x.tellKind === 'talk');
    if (!n) return;
    const dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy) || 1;
    let best: { x: number; y: number } | null = null, bestD = -1;
    const t = p.tile;
    for (let yy = t.y - 3; yy <= t.y + 3; yy++) for (let xx = t.x - 3; xx <= t.x + 3; xx++) {
      const along = ((xx + 0.5 - n.x) * dx + (yy + 0.5 - n.y) * dy) / d;
      const path = findPath(f.map, t, { x: xx, y: yy }, f.blockedForPlayer);
      if (!path || path.length === 0 || path.length > 4) continue;
      if (along > bestD) { bestD = along; best = { x: xx, y: yy }; }
    }
    if (!best) return;
    this.drv.goTo(best);
    this.evadeTarget = best;
  }

  private gate(): void {
    const sim = this.sim, now = sim.floor.time;
    const C = sim.content.leave.gate.markerCycleSec;
    const m = sim.gateMarker;
    this.drv.stop();
    if (this.prevMarker < 0) { this.prevMarker = m; this.gateNext = now + 0.3; return; }
    const up = m >= this.prevMarker;
    this.prevMarker = m;
    if (now < this.gateNext) return;
    if (this.gateTapAt === Infinity) {
      const phase = up ? m / 2 : 1 - m / 2;
      let target = 0.25;
      while ((target - phase) * C < 0.25) target += 0.5;
      this.gateTapAt = now + (target - phase) * C + this.p.timingSd * gauss(this.rs('gate'));
    }
    if (now + 1e-9 >= this.gateTapAt) {
      sim.tapAction(0.1);
      this.gateTapAt = Infinity;
      this.gateNext = now + 0.35;
      this.prevMarker = -1;
    }
  }

  private playActivity(aware: boolean): void {
    const sim = this.sim, v = sim.activityView();
    if (!v) return;
    const P = this.p, now = sim.floor.time;
    const tap = () => sim.tapAction(0.1);
    const hr = sim.hrCountdown !== null;
    switch (v.kind) {
      case 'pour': {
        if (this.coffeeTarget < 0) this.coffeeTarget = (v.band[0] + v.band[1]) / 2 + 0.45 * P.timingSd * gauss(this.rs('coffee'));
        if (v.paused) { if (!aware && now - this.clearSince >= P.resumeDelay) tap(); return; }
        if (aware && v.level < v.band[0] - 0.02) { tap(); return; }
        if (v.level >= this.coffeeTarget) { tap(); this.coffeeTarget = -1; }
        return;
      }
      case 'restroom':
        if (v.restLeft <= 0 && (hr || v.bonusSec >= Math.min(v.bonusMax, P.restroomBonusSec) - 1e-6)) {
          // 화장실 나가기: 패드(나가며 걷기) 또는 버튼
          if (this.restroomExitByPad) {
            this.useStats.restroomPadExit++;
            const seat = sim.content.playerSeat;
            this.drv.goTo(seat); this.drv.drive();
          } else { this.useStats.restroomButtonExit++; tap(); }
        }
        return;
      case 'nap': {
        if (this.napThr < 0) this.napThr = 0.6 + 0.35 * P.timingSd * gauss(this.rs('nap'));
        if (aware) { if (!v.headUp) tap(); return; }
        if (!v.headUp && v.head >= this.napThr) { tap(); this.napThr = -1; }
        else if (v.headUp && v.head <= 0.08 && now - this.clearSince >= P.resumeDelay) tap();
        return;
      }
      case 'shop':
        if (aware && v.shopping) { tap(); return; }
        if (!v.shopping && !aware && now - this.clearSince >= P.resumeDelay) tap();
        return;
      case 'fetch':
        if (aware && !v.paused) { tap(); return; }
        if (v.paused && !aware && now - this.clearSince >= P.resumeDelay) tap();
        return;
      case 'remote_start':
        return;
      case 'grab':
        if (v.done) tap();
        return;
      case 'queue': {
        if (v.stage === 'order') {
          if (aware && !v.paused) { tap(); return; }
          if (v.paused && !aware && now - this.clearSince >= P.resumeDelay) tap();
          return;
        }
        if (v.stage === 'window') {
          if (this.queueTapAt < 0) this.queueTapAt = now + Math.max(0, 0.12 + P.timingSd * gauss(this.rs('queue')));
          if (now >= this.queueTapAt) { tap(); this.queueTapAt = -1; }
          return;
        }
        this.queueTapAt = -1;
        return;
      }
      case 'snack': {
        if (aware || sim.floor.gazeNow > 0) return;
        if (v.bites === 0 || v.sinceLast >= this.biteTarget) {
          tap();
          this.biteTarget = Math.max(0.3, 0.8 + P.timingSd * gauss(this.rs('bite')));
        }
        return;
      }
    }
  }

  /** 미션 하나를 향해: 시작 칸까지 걷고, 서면 N(useMu,useSd)초 뒤 버튼(또는 칩 톡). 화장실 칸은 멈추면 자동 */
  private goMission(m: MissionRuntime): void {
    const sim = this.sim, f = sim.floor, p = f.player, now = f.time;
    const t = sim.missionStartTile(m);
    const here = p.tile;
    if (this.target !== m.def.id) {
      this.target = m.def.id; this.useAt = Infinity; this.useKey = '';
      this.restroomExitByPad = this.rs('restroom').chance(0.5);
      if (this.rs('chip').chance(this.p.chipGuideProb) && !this.tm) { if (sim.tapChip(m.def.id)) this.useStats.chipGuides++; }
    }
    // 1칸 앞에서 멈춰 버렸고 버튼이 '사용'이면 1칸 보정으로 시작(사람이 흔히 하는 행동, 절반)
    const st = sim.actionState();
    if (p.stoppedAtCenter && this.drv.held === null && st.kind === 'use' && st.missionId === m.def.id && !(here.x === t.x && here.y === t.y)) {
      const k = `a${here.x},${here.y}`;
      if (this.useKey !== k) { this.useKey = k; this.useAt = this.rs('use').chance(0.5) ? now + this.useDelay() : -1; }
      if (this.useAt > 0 && now >= this.useAt) { this.useAt = Infinity; this.useStats.assist1++; this.useStats.presses++; sim.tapAction(0.1); this.drv.stop(); return; }
    }
    if (!(here.x === t.x && here.y === t.y) || !p.stoppedAtCenter) { if (this.tm) (this.drv as TapDriver).goTo(t, m.def.id); else this.drv.goTo(this.via(t)); return; }
    // 시작 칸에 섬
    this.drv.goTo(t);
    if (t === m.def.zoneEntry || (m.def.zoneEntry && !(m as MissionRuntime & { revealed?: boolean }).revealed && t.x === m.def.zoneEntry.x && t.y === m.def.zoneEntry.y)) {
      if (this.zoneWaitFrom < 0) this.zoneWaitFrom = now; else if (now - this.zoneWaitFrom > 0.8) this.drv.goTo(m.def.spot);
      return;
    }
    this.zoneWaitFrom = -1;
    const k = `s${t.x},${t.y}`;
    if (this.useKey !== k) { this.useKey = k; this.useAt = now + this.useDelay(); }
    if (now < this.useAt) return;
    this.useAt = Infinity;
    const d = st.kind;
    if ((d === 'use' || d === 'start') && st.missionId === m.def.id) { this.useStats.presses++; this.useStats.delaySum += 0; sim.tapAction(0.1); }
    else { this.log('act'); if (sim.tapChip(m.def.id)) this.useStats.chipStarts++; }
    this.useKey = '';
  }

  private estErrs = new Map<string, number>();
  private estErr(m: MissionRuntime): number {
    const h = this.p.human; if (!h) return 1;
    let e = this.estErrs.get(m.def.id);
    if (e === undefined) { e = Math.exp(h.estSd * gauss(this.rs(`est-${m.def.id}`))); this.estErrs.set(m.def.id, e); }
    return e;
  }
  /** 사람이 아는 목적지: 장소가 숨은 할 일은 구역 입구(+둘러보기 4칸은 호출 쪽에서 더함) */
  private knownLen(m: MissionRuntime): number {
    const f = this.sim.floor, hid = this.p.human?.honestSpot && m.def.zoneEntry && !m.revealed;
    return (findPath(f.map, this.sim.content.playerSeat, hid ? m.def.zoneEntry! : m.def.spot)?.length ?? 15) + (hid ? 4 : 0);
  }
  private thinkKey = -1; private thinkUntil = 0;
  /** 자리에서 다음 할 일을 고를 수 있게 된 뒤 망설임. 한 번 고를 때마다(끝낸 수 + 실패 수가 바뀔 때마다) 새로 */
  private thinking(openN: number): boolean {
    const h = this.p.human; if (!h || !openN) return false;
    const k = this.sim.missions.filter((m) => m.state === 'done' || m.state === 'failed').length;
    if (this.thinkKey !== k) { this.thinkKey = k; this.thinkUntil = this.sim.floor.time + Math.max(0.2, h.thinkMu + h.thinkSd * gauss(this.rs('think'))); }
    return this.sim.floor.time < this.thinkUntil;
  }

  private useDelay(): number { return Math.max(0.05, this.p.useMu + this.p.useSd * gauss(this.rs('use'))); }

  /** T-438 지금 하던 것(가는 중·들고 오는 중)을 마치고 카운트다운 안에 앉을 수 있는가. 자리에 있으면 plan이 미션마다 다시 확인 */
  private fitsCountdown(left: number): boolean {
    const sim = this.sim, f = sim.floor, seat = sim.content.playerSeat, spd = f.rules.playerSpeedTilesPerSec * 0.85;
    if (sim.playerAtSeat) return true;
    const len = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x === b.x && a.y === b.y ? 0 : findPath(f.map, a, b, f.blockedForPlayer)?.length ?? 99);
    const m = this.target ? sim.missions.find((x) => x.def.id === this.target && x.state === 'open' && !x.blocked) : undefined;
    if (!m) return false;
    return (len(f.player.tile, m.def.spot) + len(m.def.spot, seat)) / spd + (m.def.mechanic === 'trip_safe_zone' ? 5.3 : (ACTION_EST[m.def.mechanic] ?? 6)) + 2.8 <= left;
  }

  private plan(): void {
    const sim = this.sim, f = sim.floor, c = sim.content, now = f.time;
    if (sim.reportActive && sim.snackStock > 0 && now - this.lastRetarget > 0.3) { this.interceptReport(); return; }
    if (sim.phase === 'day') {
      if (sim.hrCountdown !== null && !(this.p.planner && this.fitsCountdown(sim.hrCountdown))) { this.target = null; this.drv.goTo(c.playerSeat); return; }
      if (sim.reportActive) { if (sim.snackStock <= 0) this.drv.goTo(c.playerSeat); return; }
      const carry = sim.missions.find((m) => m.state === 'carry');
      if (!sim.playerAtSeat && this.p.chain) {
        const cu = this.target ? sim.missions.find((m) => m.def.id === this.target && m.state === 'open' && !m.blocked) : undefined;
        if (cu) { this.goMission(cu); return; }
        const R0 = c.dayPhaseSec - sim.dayTime, spd = f.rules.playerSpeedTilesPerSec * 0.85;
        let best: MissionRuntime | null = null, bd = Infinity;
        for (const m of sim.missions) {
          if (m.state !== 'open' || m.blocked || m.def.startsAt !== 'arrive_spot') continue;
          const to = findPath(f.map, f.player.tile, m.def.spot, f.blockedForPlayer)?.length ?? 99, back = findPath(f.map, m.def.spot, c.playerSeat)?.length ?? 99;
          const need = (to + back) / spd + (m.def.mechanic === 'trip_safe_zone' ? 5.3 : (ACTION_EST[m.def.mechanic] ?? 6)) + 0.8 + Math.max(0, c.work.quota - sim.work) / c.work.fillPerSec;
          if (need <= R0 && to < bd) { bd = to; best = m; }
        }
        if (best) { this.goMission(best); return; }
      }
      if (carry) { this.target = null; this.drv.goTo(this.via(c.playerSeat)); return; }
      const cur = this.target ? sim.missions.find((m) => m.def.id === this.target && m.state === 'open' && !m.blocked) : undefined;
      if (cur) { this.goMission(cur); return; }
      this.target = null;
      { const v = this.via(c.playerSeat); if (v !== c.playerSeat) { this.drv.goTo(v); return; } }
      if (!sim.playerAtSeat) { this.drv.goTo(c.playerSeat); return; }
      if (this.drv.busy) return;
      const done = sim.missionsDone();
      if (!this.doExtra && done >= c.missionsRequired) return;
      if (this.p.maxMissions !== undefined && done >= this.p.maxMissions) return;
      const open = sim.missions.filter((m) => m.state === 'open' && !m.blocked).sort((a, b) => (this.p.planner ? this.missionEst(a) - this.missionEst(b) : a.def.unlockAtSec - b.def.unlockAtSec));
      const R = c.dayPhaseSec - sim.dayTime;
      if (this.thinking(open.length)) return;
      for (const m of open) {
        const W = Math.max(0, c.work.quota - sim.work) / c.work.fillPerSec + 0.3;
        let E = m.def.mechanic === 'trip_safe_zone' ? 3.3 + this.p.restroomBonusSec : (ACTION_EST[m.def.mechanic] ?? 6);
        if (m.def.startsAt === 'arrive_spot') {
          let len = this.pathLen.get(m.def.id);
          if (len === undefined) { len = this.knownLen(m); this.pathLen.set(m.def.id, len); }
          // 패드 봇: 이동 예상에 η(최근 측정값, 없으면 0.85)를 반영
          E += (len * 2) / f.rules.playerSpeedTilesPerSec / (sim.padEta ?? 0.85) + 0.5 + this.p.useMu;
        }
        E = E * this.estErr(m) - (this.p.human?.dareSec ?? 0);
        if (E > R) continue;
        if (this.p.planner && sim.hrCountdown !== null && m.def.startsAt === 'arrive_spot' && E + 2 > sim.hrCountdown) continue;
        if (sim.work >= c.work.quota || R - E >= W) { this.goMission(m); return; }
      }
      return;
    }
    if (sim.phase === 'leave') {
      this.target = null;
      switch (sim.leaveStage) {
        case 'pack': if (!sim.playerAtSeat) this.drv.goTo(c.playerSeat); else this.drv.stop(); return;
        case 'walk': this.drv.goTo(this.via(c.leave.gate.spot)); return;
        default: return;
      }
    }
  }

  private interceptReport(): void {
    const f = this.sim.floor;
    this.lastRetarget = f.time;
    const run = f.findNpc((n) => n.def.actorId === 'snitch' && !n.def.seated);
    if (!run) return;
    this.drv.goTo({ x: Math.floor(run.x), y: Math.floor(run.y) });
  }
}

// ── 관찰기 ─────────────────────────────────────────────

interface Snap { mode: NpcMode; tellKind: PatrolNpc['tellKind']; tellStart: number; facing: number; x: number; y: number; lastLookFake: boolean | null }

export interface Fairness {
  gazeTicks: number;
  offscreenGazeTicks: number;
  cameraMismatchTicks: number;
  unexplainedRiseTicks: number;
  unexplainedBy: Record<string, number>;
  unexplainedSamples: string[];
  susHash: number;
  /** T-303 그린 콘 vs 판정: 검사 수·불일치(그림에 안 보이는데 판정 / 그림에 보이는데 판정 없음), dyn 켜진 틱과 꺼진 틱 구분 */
  coneCheck: { dynN: number; dynJudgedNotDrawn: number; dynDrawnNotJudged: number; baseN: number; baseJudgedNotDrawn: number; baseDrawnNotJudged: number; samples: string[] };
  onsets: number;
  onsetNoLead: number;
  onsetNoLeadSamples: string[];
  /** 선행 0.4초 미달: 인물·원인·상태별 수 */
  onsetNoLeadBy: Record<string, number>;
  onsetCauses: Record<string, number>;
  looks: number;
  lookShortTell: number;
  lookWithoutTell: number;
  lookSamples: string[];
  fakes: Record<string, { tells: number; fakes: number; consecutive: number }>;
  hudRowGazeTicks: number;
  /** 시선 시작 직전 '화면 안 또는 화살표' 연속 길이: 0.52초 미만 수(I-7), 인물별 0.4초 미만(경고 대상 줄만) */
  onsetLead052: number;
  onsetNoLeadArrowLanyard: number;
  leadHist: Record<string, number>;
  leadRel: Record<string, number>;
  leadRelSamples: string[];
}

export function newFairness(): Fairness {
  return { gazeTicks: 0, offscreenGazeTicks: 0, cameraMismatchTicks: 0, unexplainedRiseTicks: 0, unexplainedBy: {}, unexplainedSamples: [], susHash: 2166136261, coneCheck: { dynN: 0, dynJudgedNotDrawn: 0, dynDrawnNotJudged: 0, baseN: 0, baseJudgedNotDrawn: 0, baseDrawnNotJudged: 0, samples: [] }, onsets: 0, onsetNoLead: 0, onsetNoLeadSamples: [], onsetNoLeadBy: {}, onsetCauses: {}, looks: 0, lookShortTell: 0, lookWithoutTell: 0, lookSamples: [], fakes: {}, hudRowGazeTicks: 0, onsetLead052: 0, onsetNoLeadArrowLanyard: 0, leadHist: {}, leadRel: {}, leadRelSamples: [] };
}

export interface TalkStat { warn: number; armed: number; talk: number; cancel: Record<string, number>; cancelPad: Record<string, number>; talkLeave: number; releaseGainTicks: number; postHoldViol: number; talkSec: number }

/** QA 독립 카메라(maps.camera + display 값으로 다시 계산) — 코어 CameraModel과 비교용 */
let QV: typeof VIEW = VIEW;
class QaCamera {
  focusY: number; top: number; look = 0; private vSec = 0; private vDir = 0;
  constructor(private c: DayContent, private mapH: number, py: number) { this.focusY = py; this.top = this.target(); }
  private target(): number {
    let t = this.focusY + this.look - this.c.camera.visibleAboveTiles;
    if (this.c.camera.clampToMap) {
      const min = -QV.insetTopTiles;
      const max = Math.max(min, this.mapH - QV.viewHeightTiles + QV.insetBottomTiles);
      t = Math.min(Math.max(min, t), max);
    }
    return t;
  }
  step(py: number, vd: number = 0): void {
    const cr = this.c.camera as unknown as { lookAheadTiles?: number; lookAheadAfterSec?: number; lookAheadLerpPerFrame?: number };
    const ahead = cr.lookAheadTiles ?? 0;
    if (ahead > 0) {
      if (vd !== 0 && vd === this.vDir) this.vSec += 1 / 60; else this.vSec = 0;
      this.vDir = vd;
      const want = vd !== 0 && this.vSec > (cr.lookAheadAfterSec ?? 0.3) ? vd * ahead : 0;
      this.look += (want - this.look) * (cr.lookAheadLerpPerFrame ?? 0.06);
      if (Math.abs(want - this.look) < 1e-3) this.look = want;
    }
    const dz = this.c.camera.deadZoneTiles;
    if (py > this.focusY + dz) this.focusY = py - dz; else if (py < this.focusY - dz) this.focusY = py + dz;
    const t = this.target();
    this.top += (t - this.top) * this.c.camera.lerpPerFrame;
    if (Math.abs(t - this.top) < 1e-3) this.top = t;
  }
  on(y: number): boolean { return y >= this.top + QV.insetTopTiles && y <= this.top + QV.viewHeightTiles - QV.insetBottomTiles; }
  inHudRows(y: number): boolean { return (y >= this.top && y < this.top + QV.insetTopTiles) || (y > this.top + QV.viewHeightTiles - QV.insetBottomTiles && y <= this.top + QV.viewHeightTiles); }
  full(y: number): boolean { return y >= this.top && y <= this.top + QV.viewHeightTiles; }
}

export interface RunResult {
  day: number; bot: string; seed: string; rank: string;
  extraWork?: number; outcome: string; stars: number; timeSec: number; peak: number; work: number; quota: number;
  missionsDone: number; missionsTotal: number; missionsRequired: number;
  missions: { id: string; started: boolean; state: string; reason?: string; sec?: number; goSec?: number | undefined; backSec?: number | undefined }[];
  /** 업무 할당량·필수 미션을 처음 다 채운 근무 시각(초). 근무 여유 = dayPhaseSec − readyAt */
  readyAt: number | null; dayPhaseSec: number;
  caughtBy: string | null; caughtCause: string | null;
  leaveStart: number; leaveSec: number | null; leaveTalks: number; facilitySeen: boolean; leaveIntsStarted: string[]; leaveTalkSec: number; leaveBlockedSec: number;
  gateAttempts: number; gateFails: number; earlyBonus: boolean; slack: number;
  closeCalls: number;
  maxOnScreen: number; maxOnScreenFull: number; maxOnFloor: number;
  bgGaze: number; bgArrow: number; bgBlocked: number; bgWaitTicks: number;
  gateStageRise: number; gateStageNonStaleRise: number; gateStageSec: number;
  int08TellRise: number; int08TellTicks: number;
  int04BlockWaitSec: number | null;
  ceo: { visit: string; started: boolean; eyeContact: boolean; qte: string | null; caughtDuring: boolean; gainDuring: number; freezeOtherGazeTicks: number; clockViol: number; missionClockViol: number; resumeNoTell: number; resumeOnsets: number };
  elevCeo: { started: boolean; qte: string | null; caughtAfter: boolean };
  acc: { joined: number; doneWithAcc: number; pointsWithAcc: number; basePointsWithAcc: number };
  continued: boolean;
  tourGain: number; toursPlanned: number; ceoDay: boolean;
  suspGain: Record<string, number>;
  talk: Record<string, TalkStat>;
  fair: Fairness;
  pad: PadRun;
  t430: { inputs: { t: number; k: string }[]; aud: Record<string, number>; stopRiseBy: string[]; caughtAudit: object | null; stopLat: number[]; tapSt: object | null; tapStats: object; startT: number; endT: number };
  /** T-360 이동 실측: 위치 변화 기준(모드 'moving' 아님) */
  mv: MoveStat;
}

export interface MoveStat { dist: number; heldSec: number; stuckSec: number; maxStuckSec: number; modeMovingNoDispSec: number; unstuckCount: number }

export interface PadRun {
  eta: number | null; trips: number; shortestSec: number; movingSec: number; bumps: number; cornerAssists: number;
  drv: PadDriverStats; use: Bot['useStats'];
  centerViol: number; centerViolSamples: string[]; stillChecks: number;
  commitTicks: number; commitGazeTicks: number; commitOnsets: number; commitOnsetSamples: string[];
  freezePressEpisodes: number; freezeBlocked: number; freezeMoveViol: number; freezeStartsOk: number;
  arrowOnsets: number; playSec: number;
  guide: Record<string, number>; guideTimeoutSecs: number[];
  offers: { dayTime: number; missionId: string; forced: boolean; atSeat: boolean }[];
  useAssistStarts: number; useAssistPend: number;
  commitOnsetBy: Record<string, number>; offscreenRiseTicks: number; camMaxDiff: number; freezeViolSamples: string[];
  /** D-154: 보장 구간 시선 시작 중 '누른 뒤 새로 시작된' 것(전조 시작 ≥ 누른 시각, 또는 누를 때 안 보이던 인물·무전조 회전) */
  commitNew: number; commitNewSamples: { day: number; seed: string; npc: string; cause: string; pressedAt: number; tellStartedAt: number | null; onsetAt: number; visibleAtPress: boolean }[];
  commitOld: number; presses: number;
  cloak: { onAt: number; talkDuring: number; dodges: number; gazeRiseDuring: number; secDuring: number; gazeRiseOutside: number; secOutside: number; seeTicksDuring: number; seeTicksOutside: number };
}

export interface RunOpts {
  /** 퇴근 방해(INT-01 제외)를 뺀 변형(퇴근 방해 지연 비교용) */
  stripLeaveInterrupts?: boolean;
  maxSec?: number;
  /** T-184: 아이템(dayItemsFromArg 결과). 망토가 있으면 봇이 퇴근 시작 때 켬 */
  items?: DayItems;
  /** 아이템 없는 판에서 '망토를 켰다면' 구간(퇴근 시작부터 이 초)을 같은 방식으로 계측(I-6 비교용) */
  cloakShadowSec?: number;
  /** T-292: 판 끝에 DaySim을 넘겨 줌(로컬 긴장 통계 수집용) */
  onSim?: (sim: DaySim) => void;
  /** T-298 ④ 숨기 봇 정책(DaySimOptions.hideBot) */
  hideBot?: 'disguise' | 'none';
  /** T-303 ⑦ 같이 퇴근 봇 */
  coWalkBot?: boolean;
  /** T-383 주섬주섬: 도전 횟수 k, 봇 정책(ignore = 가방 안 건드림, grab = 다 줍고 바로 조합·사용, route = 우회 4칸 이내만, smart = grab + 믹스커피는 의심 0.2 이상) */
  craftK?: number;
  craftPolicy?: 'ignore' | 'grab' | 'route' | 'late';
  /** T-390 출발 전 전조 확인 */
  departHold?: boolean;
  /** T-392 추궁(F8)에 봇이 답함(DaySimOptions.excuseAuto). 없으면 무응답(시간 초과 = 적발) */
  excuseAuto?: 'correct' | 'wrong';
  /** T-392 '할당량 후' 정책 재정의(남은 필수 미션 시간 여유가 있을 때만 상한 없이 줍기) */
  lateEta?: boolean;
  /** T-396 '길 위만' 시간 점검(시간 여유가 없으면 우회하지 않음) */
  routeEta?: boolean;
  onEnd?: (sim: DaySim) => void;
  /** T-430 화면 배치(없으면 지금 화면) */
  view?: typeof VIEW;
  onStep?: (sim: DaySim, d: DayEvent[], fe: SimEvent[]) => void;
  tap?: TapModel;
}

const INSTANT_DAY_EVENTS = new Set(['missionFail', 'hrAbsent', 'gate']);

export function runDay(content0: DayContent, botP: BotParams, seed: string, opts: RunOpts = {}): RunResult {
  const content: DayContent = opts.stripLeaveInterrupts
    ? { ...content0, interrupts: content0.interrupts.filter((i) => i.phase !== 'leave' || i.id === 'INT-01') }
    : content0;
  const sim = new DaySim(content, { view: opts.view ?? VIEW, ...(opts.items ? { items: opts.items } : {}), ...(opts.hideBot ? { hideBot: opts.hideBot } : {}), ...(opts.coWalkBot ? { coWalkBot: true } : {}), ...(opts.craftK !== undefined ? { craftK: opts.craftK } : {}), ...(opts.excuseAuto ? { excuseAuto: opts.excuseAuto } : {}) }, seed);

  const f = sim.floor;
  const bot = new Bot(botP, sim, seed, opts.tap);
  QV = opts.view ?? VIEW;
  const aud = { blocked: 0, blockWaitSec: 0, threatSec: 0, exposedSec: 0, moveSec: 0, stillSec: 0, seatSec: 0, actSec: 0, talkedSec: 0, stopRise: 0, stopRiseTicks: 0, seeFrom: -1, stillFrom: -1, lastStop: -9 };
  const stopRiseBy: string[] = [];
  let caughtAudit: object | null = null;
  bot.craftPolicy = opts.craftPolicy ?? 'ignore';
  bot.departHold = opts.departHold ?? false;
  bot.lateEta = opts.lateEta ?? false;
  bot.routeEta = opts.routeEta ?? false;
  if (opts.items?.cloak && opts.items.cloakAutoAtSec === undefined) bot.cloakAtLeave = true;
  const H = content.floor.rules.fixedStepSec;
  const qcam = new QaCamera(content, f.map.height, f.player.y);
  const fair = newFairness();
  const snaps = new Map<PatrolNpc, Snap>();
  const hist = new Map<PatrolNpc, boolean[]>(); // NPC 객체 → 최근 틱 '화면 안 또는 화살표'. 교체(replaceNpc)된 객체는 같은 액터의 사라진 객체 이력을 이어받음
  let prevNpcs: PatrolNpc[] = [];
  const LEAD = Math.round(0.4 / H);
  const LEAD52 = Math.ceil(0.52 / H - 1e-9);
  const talk: Record<string, TalkStat> = {};
  const ts = (a: string): TalkStat => (talk[a] ??= { warn: 0, armed: 0, talk: 0, cancel: {}, cancelPad: {}, talkLeave: 0, releaseGainTicks: 0, postHoldViol: 0, talkSec: 0 });
  const suspGain: Record<string, number> = {};
  const missionStart = new Map<string, number>();
  const mres = new Map<string, { state: string; reason?: string; sec?: number }>();
  const leaveInts = new Set<string>();
  let leaveStart = -1, leaveTalkSec = 0, leaveBlockedSec = 0, gateFails = 0, earlyBonus = false, closeCalls = 0;
  let maxOn = 0, maxFull = 0, maxFloor = 0, bgGaze = 0, bgArrow = 0, bgBlocked = 0, bgWait = 0;
  let gateRise = 0, gateNonStale = 0, gateSec = 0, int08Rise = 0, int08Ticks = 0;
  let int04Wait: number | null = null; let int04Active = false;
  let caughtCause: string | null = null;
  let tourGain = 0;
  let leaveTalks = 0;
  const lastTellAt = new Map<PatrolNpc, number>();
  let facilitySeen = false;
  const ceo = { visit: 'none', started: false, eyeContact: false, qte: null as string | null, caughtDuring: false, gainDuring: 0, freezeOtherGazeTicks: 0, clockViol: 0, missionClockViol: 0, resumeNoTell: 0, resumeOnsets: 0 };
  const elevCeo = { started: false, qte: null as string | null, caughtAfter: false };
  const acc = { joined: 0, doneWithAcc: 0, pointsWithAcc: 0, basePointsWithAcc: 0 };
  let freezeEndAt = -1, wasFrozen = false;
  let accJoinedMission: string | null = null;
  const talkWarnAt = new Map<PatrolNpc, { t: number; armed: boolean }>();
  let postTalkUntil = -1;
  const keyOf = (n: PatrolNpc) => `${n.def.actorId ?? n.def.id}`;
  const pad: PadRun = { eta: null, trips: 0, shortestSec: 0, movingSec: 0, bumps: 0, cornerAssists: 0, drv: bot.drv.st, use: bot.useStats,
    centerViol: 0, centerViolSamples: [], stillChecks: 0, commitTicks: 0, commitGazeTicks: 0, commitOnsets: 0, commitOnsetSamples: [],
    freezePressEpisodes: 0, freezeBlocked: 0, freezeMoveViol: 0, freezeStartsOk: 0, arrowOnsets: 0, playSec: 0, guide: {}, guideTimeoutSecs: [], offers: [],
    useAssistStarts: 0, useAssistPend: 0, commitOnsetBy: {}, offscreenRiseTicks: 0, camMaxDiff: 0, freezeViolSamples: [],
    commitNew: 0, commitNewSamples: [], commitOld: 0, presses: 0,
    cloak: { onAt: -1, talkDuring: 0, dodges: 0, gazeRiseDuring: 0, secDuring: 0, gazeRiseOutside: 0, secOutside: 0, seeTicksDuring: 0, seeTicksOutside: 0 } };
  let pressedAt = -1; let wasCommitted = false; const visibleAtPress = new Set<PatrolNpc>();
  let padHeldFor = 0;
  const snapMax = (f.player.manual?.releaseSnapMaxSec ?? 0.15);
  let stillFor = 0; let freezeEp: { held: number; moved: boolean } | null = null;
  const guideOnAt = new Map<string, number>();
  const arrowWas = new WeakMap<PatrolNpc, boolean>();
  let assistPendAt = -1;
  let readyAt: number | null = null; let leftSeatT = -1; let wasSeat = true;
  const goSec = new Map<string, number>(); const backSec = new Map<string, number>(); let backFor: { id: string; t: number } | null = null;
  const maxSteps = Math.round((opts.maxSec ?? 200) / H);
  const mv: MoveStat = { dist: 0, heldSec: 0, stuckSec: 0, maxStuckSec: 0, modeMovingNoDispSec: 0, unstuckCount: 0 };
  let mvRun = 0;

  for (let i = 0; i < maxSteps && sim.phase !== 'ended'; i++) {
    bot.act();
    bot.craftAct();
    const before = f.suspicion.value;
    const stageBefore = sim.leaveStage, phaseBefore = sim.phase;
    const clockPausedBefore = sim.clockPaused, dayTimeBefore = sim.dayTime;
    const mElapsed = sim.missions.map((m) => (m.startedAt !== null ? f.time - m.startedAt : null));
    const ceoActiveBefore = !['none', 'pending', 'skipped', 'done', 'cancelled'].includes(sim.ceoState);
    const pl = f.player;
    const movingBefore = pl.mode === 'moving';
    // 얼음 중 오출발: 멈춘 채 패드를 누른 구간(에피소드)마다 0.3초 꾹 전에 움직였는가
    padHeldFor = sim.padInput ? padHeldFor + H : 0;
    if (sim.padFreezeGuard && sim.padInput && !movingBefore) {
      if (!freezeEp) { freezeEp = { held: padHeldFor - H, moved: false }; pad.freezePressEpisodes++; }
      freezeEp.held += H;
    }
    const px0 = pl.x, py0 = pl.y, held0 = bot.drv.held !== null && !bot.drv.paused;
    const assistOn = pl.onPath && sim.phase === 'day' && !!(sim as unknown as { pendingMission: unknown }).pendingMission;
    sim.step();
    {
      const dd = Math.hypot(f.player.x - px0, f.player.y - py0);
      mv.dist += dd;
      if (movingBefore && dd < 1e-6) mv.modeMovingNoDispSec += H;
      if (held0 && !sim.activity && !sim.frozen && f.player.mode !== 'talked' && !f.player.onPath) {
        mv.heldSec += H;
        if (dd < 1e-6) { mv.stuckSec += H; mvRun += H; if (mvRun > mv.maxStuckSec) mv.maxStuckSec = mvRun; } else mvRun = 0;
      } else mvRun = 0;
    }
    if (freezeEp) {
      if (f.player.mode === 'moving' && !movingBefore) {
        if (freezeEp.held + 1e-9 < sim.controls.freezeStartHoldSec) { pad.freezeMoveViol++; if (pad.freezeViolSamples.length < 3) pad.freezeViolSamples.push(`${content.day}일 ${seed} t=${f.time.toFixed(2)} ceo=${sim.ceoState} 누름 ${freezeEp.held.toFixed(3)}초 mode=${f.player.mode}`); } else pad.freezeStartsOk++;
        freezeEp = null;
      } else if (!sim.padInput || !sim.padFreezeGuard) { pad.freezeBlocked++; freezeEp = null; }
    }
    if (assistOn && assistPendAt < 0) { assistPendAt = f.time; pad.useAssistPend++; }
    if (clockPausedBefore && sim.clockPaused && sim.phase === 'day') {
      if (Math.abs(sim.dayTime - dayTimeBefore) > 1e-12) ceo.clockViol++;
      sim.missions.forEach((m, k) => { const e0 = mElapsed[k]; if (e0 !== null && e0 !== undefined && m.startedAt !== null && Math.abs((f.time - m.startedAt) - e0) > 1e-9) ceo.missionClockViol++; });
    }
    if (ceoActiveBefore && f.suspicion.value > before) ceo.gainDuring += f.suspicion.value - before;
    if (ceoActiveBefore && (sim.phase as string) === 'ended' && sim.result?.outcome === 'caught') ceo.caughtDuring = true;
    if (sim.frozen) f.npcs.forEach((n, k) => { if (f.seeing[k] && n.def.actorId !== 'ceo') ceo.freezeOtherGazeTicks++; });
    if (wasFrozen && !sim.frozen) freezeEndAt = f.time;
    wasFrozen = sim.frozen;
    qcam.step(f.player.y, f.player.moveDy);
    if (f.camera) pad.camMaxDiff = Math.max(pad.camMaxDiff, Math.abs(f.camera.top - qcam.top));
    if (assistPendAt >= 0 && !f.player.onPath && now0(f) - assistPendAt > 1) assistPendAt = -1;
    {
      const pp = f.player;
      if ((pp.mode === 'idle' || pp.mode === 'disguised') && !pp.onPath) {
        stillFor += H;
        if (stillFor > snapMax + 2 * H + 1e-9) {
          pad.stillChecks++;
          if (!pp.centered && pp.remainingPath().length === 0) { pad.centerViol++; if (pad.centerViolSamples.length < 5) pad.centerViolSamples.push(`${content.day}일 ${seed} t=${f.time.toFixed(2)} (${pp.x.toFixed(3)},${pp.y.toFixed(3)}) ${pp.mode}`); }
        }
      } else stillFor = 0;
      if (pp.firstTileCommitted) { pad.commitTicks++; if (f.seeing.some(Boolean)) pad.commitGazeTicks++; }
      if (pp.firstTileCommitted && !wasCommitted) { pressedAt = f.time - H; pad.presses++; visibleAtPress.clear(); for (const n of f.npcs) if ((hist.get(n) ?? []).slice(-1)[0] === true) visibleAtPress.add(n); }
      wasCommitted = pp.firstTileCommitted;
    }
    if (sim.phase !== 'intro') pad.playSec += H;
    if (readyAt === null && sim.phase === 'day' && sim.work >= content.work.quota && sim.missionsDone() >= content.missionsRequired) readyAt = sim.dayTime;
    {
      const at = sim.playerAtSeat;
      if (wasSeat && !at) leftSeatT = f.time;
      if (!wasSeat && at && backFor) { if (!backSec.has(backFor.id)) backSec.set(backFor.id, f.time - backFor.t); backFor = null; }
      wasSeat = at;
    }
    const cloakOn = opts.cloakShadowSec !== undefined ? (leaveStart >= 0 && f.time - leaveStart < opts.cloakShadowSec) : (sim.cloak?.left ?? 0) > 0;
    const dayEv: DayEvent[] = sim.drainEvents();
    const flEv: SimEvent[] = sim.drainFloorEvents();
    const now = f.time;
    const delta = f.suspicion.value - before;
    fair.susHash = Math.imul(fair.susHash ^ Math.round(f.suspicion.value * 1e6), 16777619) >>> 0;
    opts.onStep?.(sim, dayEv, flEv);
    let instant = '';
    if (sim.phase !== 'intro') {
      const pl2 = f.player;
      for (const e of flEv) if (e.type === 'blockedStop' || (!f.tm && e.type === 'bump')) aud.blocked++;
      if (f.blockWaiting) aud.blockWaitSec += H;
      let thr = false; for (const n of f.npcs) { if (!f.isOnScreen(n) || lanyardOf(sim, n) === 'background') continue; const th = f.threatOfNpc(n); if (th === 'seeing' || th === 'turning') { thr = true; break; } }
      if (sim.activity) aud.actSec += H; else if (pl2.mode === 'talked') aud.talkedSec += H; else if (pl2.mode === 'moving') aud.moveSec += H; else if (sim.seatedWorking) aud.seatSec += H; else aud.stillSec += H;
      if (thr) { aud.threatSec += H; if (!sim.seatedWorking) aud.exposedSec += H; }
      const last = bot.inputs[bot.inputs.length - 1]; if (last && last.k === 'stop' && last.t >= now - H - 1e-9) aud.lastStop = last.t;
      const see = f.seeing.some(Boolean); if (!see) aud.seeFrom = -1; else if (aud.seeFrom < 0) aud.seeFrom = now;
      if (pl2.mode === 'moving') aud.stillFrom = -1; else if (aud.stillFrom < 0) aud.stillFrom = now;
      // 멈춤 입력 뒤(다시 출발 전) 이동 자세로 오른 의심: 0이어야 함
      if (delta > 1e-12 && see && aud.stillFrom >= 0 && aud.lastStop >= aud.stillFrom - H - 1e-9 && sim.posture === 'moving') { aud.stopRise += delta; aud.stopRiseTicks++; if (stopRiseBy.length < 3) stopRiseBy.push(`${content.day}|${seed}|t${now.toFixed(2)}|${pl2.mode}|${sim.leaveStage ?? sim.phase}|d${delta.toFixed(4)}`); }
      if ((sim.phase as string) === 'ended' && sim.result?.outcome === 'caught') caughtAudit = { posture: sim.posture, mode: pl2.mode, act: sim.activityView()?.kind ?? null, stillSec: aud.stillFrom < 0 ? -1 : now - aud.stillFrom, sinceStop: now - aud.lastStop, seeSec: aud.seeFrom < 0 ? -1 : now - aud.seeFrom, delta, by: f.npcs.filter((_, k) => f.seeing[k]).map((n) => `${n.def.id}${f.isOnScreen(n) ? '' : '(off)'}`), phase: phaseBefore, stage: stageBefore, clock: sim.clockMin, blockWait: f.blockWaiting };
    }
    for (const e of dayEv) {
      if (e.type === 'missionSuccess' && content.missions.find((m) => m.id === e.id)?.awayFromDesk && !sim.playerAtSeat) backFor = { id: e.id, t: now };
      if (e.type === 'missionStart' && leftSeatT >= 0 && !sim.playerAtSeat && !goSec.has(e.id)) goSec.set(e.id, now - leftSeatT);
      if (e.type === 'missionStart') { missionStart.set(e.id, now); if (assistPendAt >= 0) { pad.useAssistStarts++; assistPendAt = -1; } }
      if (e.type === 'guide') {
        const k = `${e.on ? 'on' : 'off'}:${e.reason}`; pad.guide[k] = (pad.guide[k] ?? 0) + 1;
        if (e.on) guideOnAt.set(e.id, now); else { const a = guideOnAt.get(e.id); if (a !== undefined && e.reason === 'timeout') pad.guideTimeoutSecs.push(now - a); guideOnAt.delete(e.id); }
      }
      if (e.type === 'offer') pad.offers.push({ dayTime: sim.dayTime, missionId: e.missionId, forced: e.forced, atSeat: sim.playerAtSeat });
      if (e.type === 'missionDone') mres.set(e.id, { state: 'done', sec: now - (missionStart.get(e.id) ?? now) });
      if (e.type === 'missionFail') mres.set(e.id, { state: 'failed', reason: e.reason });
      if (e.type === 'gate' && e.result === 'fail') { gateFails++; instant = 'gate_beep'; }
      if (e.type === 'missionFail') instant = `mission_${e.reason}:${e.id}`;
      if (e.type === 'hrAbsent') instant = 'hr_absent';
      if (e.type === 'report' && e.result === 'arrive') instant = 'report_arrive';
      if (e.type === 'phase' && e.phase === 'leave') leaveStart = now;
      if (e.type === 'interrupt' && sim.phase === 'leave') leaveInts.add(e.id);
      if (e.type === 'interrupt' && e.id === 'INT-04' && sim.phase === 'leave') int04Active = true;
      if (e.type === 'toast' && e.key === 'event.leave.early_bonus') earlyBonus = true;
      if (e.type === 'closeCall') closeCalls++;
      if (e.type === 'ceo' && e.stage === 'tell') ceo.started = true;
      if (e.type === 'qte' && e.stage === 'result') { if (e.source === 'ceo') ceo.qte = e.result ?? null; else elevCeo.qte = e.result ?? null; }
      if (e.type === 'interrupt' && e.id === 'INT-11') elevCeo.started = true;
      if (e.type === 'offerEnd' && e.accepted) accJoinedMission = e.missionId;
      if (e.type === 'accomplice' && e.action === 'join') acc.joined++;
      if (e.type === 'accomplice' && e.action === 'leave') accJoinedMission = null;
      if (e.type === 'missionDone' && accJoinedMission === e.id) { acc.doneWithAcc++; acc.pointsWithAcc += e.points; acc.basePointsWithAcc += content.missions.find((m) => m.id === e.id)?.reward.slackPoints ?? 0; }
      if (e.type === 'facility' && (e as { stage?: string }).stage === 'seen') facilitySeen = true;
      if (e.type === 'cloak' && e.stage === 'on') pad.cloak.onAt = now;
      if (e.type === 'cloak' && e.stage === 'dodge') pad.cloak.dodges++;
      void INSTANT_DAY_EVENTS;
    }
    if (activitySnackNoise(flEv, dayEv)) instant ||= 'snack_noise';
    for (const e of flEv) {
      const n = f.findNpc((x) => x.def.id === (e as { npc?: string }).npc);
      const a = n?.def.actorId ?? (e as { npc?: string }).npc ?? '?';
      if (e.type === 'talkWarn') { ts(a).warn++; if (n) talkWarnAt.set(n, { t: now, armed: false }); }
      if (e.type === 'talk') {
        ts(a).talk++;
        if (sim.phase === 'leave') { ts(a).talkLeave++; leaveTalks++; }
        if (cloakOn) pad.cloak.talkDuring++;
        if (sim.phase === 'leave') {
          const id = n?.def.actorId ? content.actors[n.def.actorId]?.talkEnabledBy : undefined;
          if (id && id !== 'INT-01') leaveInts.add(id);
        }
      }
      if (e.type === 'talkCancel') { const s = ts(a); s.cancel[e.reason] = (s.cancel[e.reason] ?? 0) + 1; const pk = `${e.reason}:${sim.padInput ? 'held' : 'released'}:${sim.phase}`; s.cancelPad[pk] = (s.cancelPad[pk] ?? 0) + 1; }
      if (e.type === 'talkEnd') postTalkUntil = now + (content.floor.rules.movement?.postTalkHoldSec ?? 0);
      if (e.type === 'blocked') {
        const nx = f.player.remainingPath()[0];
        if (nx) {
          const tx = Math.floor(nx.x), ty = Math.floor(nx.y);
          const blocker = f.npcs.find((m) => Math.floor(m.x) === tx && Math.floor(m.y) === ty && m.mode !== 'walk' && m.mode !== 'spawn' && !m.def.passable);
          if (blocker && lanyardOf(sim, blocker) === 'background') bgBlocked++;
        }
      }
    }
    // 말걸기 전조 중 radius 진입 기록
    for (const [n, w] of talkWarnAt) {
      if (n.mode === 'tell' && n.tellKind === 'talk' && n.def.talk && Math.hypot(f.player.x - n.x, f.player.y - n.y) <= n.def.talk.radius) w.armed = true;
      if (!(n.mode === 'tell' && n.tellKind === 'talk')) { if (w.armed) ts(n.def.actorId ?? '?').armed++; talkWarnAt.delete(n); }
    }
    if (f.player.mode === 'talked' && f.talkingNpc) { ts(f.talkingNpc.def.actorId ?? '?').talkSec += H; if (sim.phase === 'leave') leaveTalkSec += H; }
    if (sim.phase === 'leave' && f.player.paused) leaveBlockedSec += H;
    if (int04Active && int04Wait === null) int04Wait = 0;
    if (int04Active && sim.phase === 'leave' && f.player.paused && zoneTileNear(f.player.tile, 5, 23, 2)) int04Wait = (int04Wait ?? 0) + H;

    // 인원
    let on = 1, full = 1;
    for (const n of f.npcs) { if (f.isOnScreen(n)) on++; if (qcam.full(n.y)) full++; }
    maxOn = Math.max(maxOn, on); maxFull = Math.max(maxFull, full); maxFloor = Math.max(maxFloor, f.npcs.length + 1);

    // T-303 그린 콘 vs 판정
    {
      const dyn = (f.map as unknown as { dyn?: { block: number; dark: Uint8Array | null } | null }).dyn;
      const dynOn = !!dyn && (dyn.block >= 0 || !!dyn.dark);
      const pp = f.player.pos; const cc = fair.coneCheck;
      for (const n of f.npcs) {
        if (!n.coneActive || !f.isOnScreen(n) || Math.hypot(n.x - pp.x, n.y - pp.y) > n.cone.range + 0.5) continue;
        const judged = canSee(f.map, n.pos, n.facing, n.cone, pp);
        const poly = conePolygon(f.map, n.pos, n.facing, n.cone, 14);
        let inside = false;
        for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const A = poly[a]!, B = poly[b]!; if ((A.y > pp.y) !== (B.y > pp.y) && pp.x < ((B.x - A.x) * (pp.y - A.y)) / (B.y - A.y) + A.x) inside = !inside; }
        if (dynOn) { cc.dynN++; if (judged && !inside) cc.dynJudgedNotDrawn++; if (!judged && inside) { cc.dynDrawnNotJudged++; if (cc.samples.length < 4) cc.samples.push(`${content.day}일 ${seed} t=${f.time.toFixed(2)} ${n.def.id} block=${dyn!.block} dark=${dyn!.dark ? 1 : 0} p=(${pp.x.toFixed(2)},${pp.y.toFixed(2)})`); } }
        else { cc.baseN++; if (judged && !inside) cc.baseJudgedNotDrawn++; if (!judged && inside) cc.baseDrawnNotJudged++; }
      }
    }
    // 시선·공정성
    const prevSee = f.npcs.filter((n) => snapsSeeing.get(n) === true).map((n) => n.def.role === 'returnee' ? 'RETURNEE' : (n.def.actorId ?? n.def.id)).join('+') || 'none';
    let anySee = false;
    const gone = prevNpcs.filter((n) => !f.npcs.includes(n));
    for (const n of f.npcs) if (!hist.has(n)) {
      const pre = gone.find((g) => g.def.actorId === n.def.actorId && Math.hypot(g.x - n.x, g.y - n.y) < 1.01);
      hist.set(n, pre ? (hist.get(pre) ?? []).slice() : []);
    }
    prevNpcs = f.npcs.slice();
    f.npcs.forEach((n, k) => {
      const s = snaps.get(n) ?? { mode: n.mode, tellKind: n.tellKind, tellStart: n.mode === 'tell' ? now : -1, facing: n.facing, x: n.x, y: n.y, lastLookFake: null };
      const key = keyOf(n);
      const coreOn = f.isOnScreen(n), qaOn = qcam.on(n.y);
      if (f.seeing[k]) {
        anySee = true;
        fair.gazeTicks++;
        if (!coreOn || !qaOn) fair.offscreenGazeTicks++;
        if (qcam.inHudRows(n.y)) fair.hudRowGazeTicks++;
        if (lanyardOf(sim, n) === 'background') bgGaze++;
      }
      if (coreOn !== qaOn) fair.cameraMismatchTicks++;
      const th = f.threatOfNpc(n);
      const lan = lanyardOf(sim, n);
      const arrow = !coreOn && ARROW_LANYARDS.has(lan) && (th === 'turning' || th === 'approaching');
      if (arrow && !arrowWas.get(n)) pad.arrowOnsets++;
      arrowWas.set(n, arrow);
      if (lan === 'background' && !coreOn && (th === 'turning' || th === 'approaching')) bgArrow++;
      const h = hist.get(n) ?? [];
      // 시선 시작(onset)
      const wasSeeing = snapsSeeing.get(n) === true;
      if (f.seeing[k] && !wasSeeing) {
        fair.onsets++;
        let cause: string;
        if (n.mode === 'look' && s.mode === 'tell') cause = 'tellLook';
        else if (angleDiff(n.facing, s.facing) > 1e-6 && !canSee(f.map, n.pos, s.facing, n.cone, f.player.pos)) cause = `turnNoTell(${s.mode}->${n.mode})`;
        else if (canSee(f.map, { x: s.x, y: s.y }, s.facing, n.cone, f.player.pos)) cause = 'playerEnter';
        else cause = 'npcAdvance';
        fair.onsetCauses[cause] = (fair.onsetCauses[cause] ?? 0) + 1;
        if (f.player.firstTileCommitted) { pad.commitOnsetBy[cause] = (pad.commitOnsetBy[cause] ?? 0) + 1; pad.commitOnsets++; if (pad.commitOnsetSamples.length < 5) pad.commitOnsetSamples.push(`${content.day}일 ${seed} t=${now.toFixed(2)} ${key} ${cause}`); }
        if (freezeEndAt >= 0 && now - freezeEndAt <= 3) { ceo.resumeOnsets++; if (cause !== 'tellLook' && cause !== 'playerEnter') ceo.resumeNoTell++; }
        const window = h.slice(-LEAD);
        const ok = window.length >= LEAD && window.every(Boolean);
        let run = 0; for (let q = h.length - 1; q >= 0 && h[q]; q--) run++;
        const bk = run >= LEAD52 ? '>=0.52' : run >= LEAD ? '0.40~0.52' : '<0.40';
        fair.leadHist[bk] = (fair.leadHist[bk] ?? 0) + 1;
        if (run < LEAD52 && h.length >= LEAD52) fair.onsetLead052++;
        if (!ok && ARROW_LANYARDS.has(lan)) fair.onsetNoLeadArrowLanyard++;
        if (!ok) { const tt = (lastTellAt.get(n) ?? -9) >= now - 1.0 ? 'tt1' : 'tt0'; const rel = `${lan}:${n.y < f.player.y ? 'above' : 'below'}:${f.isOnScreen(n) ? 'on' : 'off'}:pdy${f.player.moveDy}:${sim.phase}:${tt}`; fair.leadRel[rel] = (fair.leadRel[rel] ?? 0) + 1; if (fair.leadRelSamples.length < 4) fair.leadRelSamples.push(`${content.day}일 ${seed} t=${now.toFixed(2)} ${key} 인물 y ${n.y.toFixed(2)} 플레이어 y ${f.player.y.toFixed(2)} 화면 [${f.camera?.visibleTop.toFixed(2)},${f.camera?.visibleBottom.toFixed(2)}] 원인 ${cause} 연속 ${run}틱`); }
        if (f.player.firstTileCommitted) {
          const tellStartedAt = cause === 'tellLook' ? s.tellStart : null;
          const vis = visibleAtPress.has(n);
          const isNew = (tellStartedAt !== null && tellStartedAt >= pressedAt - 1e-9) || !vis || cause.startsWith('turnNoTell');
          if (isNew) { pad.commitNew++; if (pad.commitNewSamples.length < 6) pad.commitNewSamples.push({ day: content.day, seed, npc: key, cause, pressedAt, tellStartedAt, onsetAt: now, visibleAtPress: vis }); } else pad.commitOld++;
        }
        if (!ok) {
          fair.onsetNoLead++;
          { const k = `${key}|${cause}|${s.mode}->${n.mode}|${n.stopId ?? '-'}|${sim.phase}`; fair.onsetNoLeadBy[k] = (fair.onsetNoLeadBy[k] ?? 0) + 1; }
          if (fair.onsetNoLeadSamples.length < 8) fair.onsetNoLeadSamples.push(`${content.day}일 ${seed} t=${now.toFixed(2)} ${key} 창 ${window.filter(Boolean).length}/${LEAD}틱 ${cause}`);
        }
      }
      if (n.mode === 'tell' && n.tellKind !== 'talk') lastTellAt.set(n, now);
      h.push(coreOn || arrow);
      if (h.length > LEAD52 + 4) h.shift();
      // 전조·페이크
      if (n.mode === 'tell' && s.mode !== 'tell') { s.tellStart = now - H; s.tellKind = n.tellKind; }
      if (n.mode === 'look' && s.mode !== 'look') {
        fair.looks++;
        if (s.mode !== 'tell') { fair.lookWithoutTell++; if (fair.lookSamples.length < 8) fair.lookSamples.push(`${key} ${s.mode}->look t=${now.toFixed(2)}`); }
        else {
          const dur = now - s.tellStart;
          const req = s.tellKind === 'talk' ? 0.5 : 0.4;
          if (dur < req - 1e-6) { fair.lookShortTell++; if (fair.lookSamples.length < 8) fair.lookSamples.push(`${key} tell(${s.tellKind}) ${dur.toFixed(3)}s`); }
        }
      }
      if (s.mode === 'tell' && s.tellKind === 'look' && n.mode !== 'tell') {
        const fk = (fair.fakes[key] ??= { tells: 0, fakes: 0, consecutive: 0 });
        const isFake = n.mode === 'fake';
        fk.tells++;
        if (isFake) { fk.fakes++; if (s.lastLookFake === true) fk.consecutive++; }
        s.lastLookFake = isFake;
      }
      // releaseSec: 보내 준 직후 그 NPC로 인한 상승 없음(ignoresPlayer면 seeing false여야 함)
      if (n.releaseLeft > 0 && f.seeing[k]) ts(n.def.actorId ?? '?').releaseGainTicks++;
      // INT-08 퇴근 전조(회의 끝 '수고하셨습니다~' 대기) 중 상승
      if (sim.phase === 'leave' && n.def.patrolId && /meeting/.test(n.def.patrolId) && n.stopId === 'stop_in_meeting' && (n.mode === 'wait' || n.mode === 'hold')) {
        int08Ticks++;
        if (delta > 1e-12 && f.seeing[k]) int08Rise += delta;
      }
      s.mode = n.mode; s.facing = n.facing; s.x = n.x; s.y = n.y; if (n.mode !== 'tell') s.tellKind = n.tellKind;
      snaps.set(n, s);
      snapsSeeing.set(n, f.seeing[k] === true);
    });
    if (postTalkUntil >= now && delta > 1e-12 && !instant) {
      const tn = [...talkWarnAt.keys()][0]; void tn;
      ts('postTalk').postHoldViol++;
    }
    if (pad.cloak.onAt >= 0 || opts.items?.cloak || opts.cloakShadowSec !== undefined) {
      const g = delta > 1e-12 && anySee ? delta : 0;
      if (cloakOn) { pad.cloak.secDuring += H; pad.cloak.gazeRiseDuring += g; if (anySee) pad.cloak.seeTicksDuring++; } else if (sim.phase === 'leave' || sim.phase === 'day') { pad.cloak.secOutside += H; pad.cloak.gazeRiseOutside += g; if (anySee) pad.cloak.seeTicksOutside++; }
    }
    if (delta > 1e-12) {
      if (!instant && !anySee) {
        if (ceoActiveBefore || sim.frozen) instant = 'ceo_freeze_rule';
        else if (sim.follower) instant = 'accomplice_seen';
        else if (dayEv.some((e) => e.type === 'qte' && e.stage === 'result')) instant = 'qte_penalty';
      }
      if (!anySee && !instant) {
        fair.unexplainedRiseTicks++;
        const lt = (sim as unknown as { localTension?: { hideView: { state: string } | null; waitView: { stage: string } | null; checkView: unknown } | null }).localTension ?? null;
        const ltk = lt ? `hide=${lt.hideView?.state ?? '-'}:wait=${lt.waitView?.stage ?? '-'}:chk=${lt.checkView ? 1 : 0}` : 'nolt';
        const ret = f.npcs.some((n) => n.def.role === 'returnee');
        const ev = [...new Set([...dayEv.map((e) => e.type + ((e as { stage?: string }).stage ? '.' + (e as { stage?: string }).stage : '') + (e.type === 'excuse' ? '@' + (e as { actor?: string }).actor + ((e as { npc?: string | null }).npc ? '#' + ((e as { npc?: string | null }).npc ?? '').replace(/[0-9]+$/, '') : '') : '')), ...flEv.map((e) => e.type)])].sort().join(',');
        const k = `prev=${prevSee}/${sim.phase}/${sim.leaveStage ?? '-'}/${f.player.mode}/${ltk}/ret${ret ? 1 : 0}/d${delta >= 0.05 ? 'big' : 'small'}/ev[${ev}]`;
        fair.unexplainedBy[k] = (fair.unexplainedBy[k] ?? 0) + 1;
        if (fair.unexplainedSamples.length < 3) fair.unexplainedSamples.push(`${content.day}일 ${seed} t=${now.toFixed(2)} Δ${delta.toFixed(4)} ${k}`);
      }
      if (anySee && !instant && f.npcs.every((n, k) => !f.seeing[k] || !f.isOnScreen(n))) pad.offscreenRiseTicks++;
      const cat = instant ? instant.split(':')[0]! : `gaze_${sim.posture}`;
      if (!instant && f.npcs.some((n, k) => f.seeing[k] && /_tour/.test(n.def.id))) tourGain += delta;
      suspGain[cat] = (suspGain[cat] ?? 0) + delta;
    }
    if (phaseBefore === 'leave' && stageBefore === 'gate' && sim.leaveStage === 'gate') {
      gateSec += H;
      if (delta > 1e-12 && instant !== 'gate_beep') gateRise += delta;
      if (delta > 1e-12 && instant !== 'gate_beep' && delta / H > (content.floor.rules.suspicion.disguiseStalePerSec ?? 0) * 2.0 + 1e-9) gateNonStale += delta;
    }
    if ((sim.phase as string) === 'ended' && sim.result?.outcome === 'caught') caughtCause = instant || `gaze:${sim.result.caughtBy ?? '?'}:${lastPostureSee(sim)}`;
  }
  Object.assign(pad, { eta: sim.padEta, trips: sim.padMetrics.trips, shortestSec: sim.padMetrics.shortestSec, movingSec: sim.padMetrics.movingSec, bumps: f.padStats.bumps, cornerAssists: f.padStats.cornerAssists });
  opts.onSim?.(sim);
  const r = sim.result;
  const snapsMissions = sim.missions.map((m) => ({ id: m.def.id, started: missionStart.has(m.def.id), ...(mres.get(m.def.id) ?? { state: m.state }), ...(goSec.has(m.def.id) ? { goSec: goSec.get(m.def.id) } : {}), ...(backSec.has(m.def.id) ? { backSec: backSec.get(m.def.id) } : {}) }));
  const leaveEnd = r && (r.outcome === 'leave' || r.outcome === 'leave_short') ? r.timeSec : null;
  // 게이트 단계 상승 중 정체 규칙 외(위장 정체 0.03×배율이 아닌 상승) — 단계 내 상승률로 판정
  opts.onEnd?.(sim);
  return {
    day: content.day, bot: botP.name, seed, rank: content.rankId,
    extraWork: r?.extraWork ?? 0, outcome: r?.outcome ?? 'timeout', stars: r?.stars ?? -1, timeSec: r?.timeSec ?? (f.time + content.introSec), peak: f.suspicion.peak,
    work: sim.work, quota: content.work.quota, missionsDone: sim.missionsDone(), missionsTotal: sim.missions.length, missionsRequired: content.missionsRequired,
    missions: snapsMissions, caughtBy: r?.caughtBy ?? null, caughtCause,
    leaveStart, leaveTalks, facilitySeen, leaveSec: leaveEnd !== null && leaveStart >= 0 ? leaveEnd - leaveStart : null,
    leaveIntsStarted: [...leaveInts].filter((x) => x !== 'INT-01'), leaveTalkSec, leaveBlockedSec,
    gateAttempts: sim.gateAttempts, gateFails, earlyBonus, slack: r?.slackPoints ?? 0, closeCalls,
    maxOnScreen: maxOn, maxOnScreenFull: maxFull, maxOnFloor: maxFloor,
    bgGaze, bgArrow, bgBlocked, bgWaitTicks: bgWait,
    gateStageRise: gateRise, gateStageNonStaleRise: gateNonStale, gateStageSec: gateSec,
    int08TellRise: int08Rise, int08TellTicks: int08Ticks, int04BlockWaitSec: int04Wait,
    t430: { inputs: bot.inputs, aud, stopRiseBy, caughtAudit, stopLat: bot.stopLat, tapSt: bot.drv instanceof TapDriver ? bot.drv.tapSt : null, tapStats: f.tapStats, startT: f.time - pad.playSec, endT: f.time },
    suspGain, talk, fair, pad, mv: { ...mv, unstuckCount: bot.drv.unstuckCount }, readyAt, dayPhaseSec: content.dayPhaseSec,
    ceo: { ...ceo, visit: r?.ceoVisit ?? 'none', eyeContact: r?.eyeContact ?? false },
    elevCeo: { ...elevCeo, caughtAfter: elevCeo.started && r?.outcome === 'caught' },
    acc, continued: r?.continued ?? false, tourGain, toursPlanned: content.bossTours?.[0]?.atSec.length ?? 0, ceoDay: !!(content as unknown as { ceoVisit?: unknown }).ceoVisit,
  };
}

const snapsSeeing = new WeakMap<PatrolNpc, boolean>();

function activitySnackNoise(_f: SimEvent[], d: DayEvent[]): boolean {
  return d.some((e) => e.type === 'toast' && e.key === 'event.snack.noise');
}
function zoneTileNear(t: { x: number; y: number }, x: number, y: number, r: number): boolean {
  return Math.abs(t.x - x) <= r && Math.abs(t.y - y) <= r;
}
function now0(f: { time: number }): number { return f.time; }
function lastPostureSee(sim: DaySim): string { return sim.posture; }
