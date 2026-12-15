/**
 * T-288 로컬 긴장 요소(REQ-041, D-211, design/local-tension-spec.md) — 렌더링 무관 순수 TS.
 * 1단계: ① 조여오는 퇴근 시간(overtimeReturn) ② 막판 '잠깐만!'(waitCall). ③④는 다음 단계(정의 없음).
 * 데이터(tension.json)는 content/tensionRules.ts가 읽어 DayContent.localTension으로 넘긴다. 없으면 이 모듈은 아무것도 하지 않음.
 *
 * 결정론: 판 RNG(FloorSim.rng)를 쓰지 않는다. 회차별 입구·도착지 추첨값은 빌드 때 시드 'day-{day}-overtime'으로 확정되고,
 * 복귀자 NPC 갱신은 복귀자 전용 RNG('{판 시드}|overtime-{k}')로 돈다 → 끈 판과 켠 판의 기존 인물 동작 난수열이 같음.
 *
 * 공정성 가드(tension.fairness, 로더가 하한·상한을 강제)
 *  - 전조 ≥ minTellSec: 도착 힐끔·모퉁이 회전 전조, '잠깐만!' 예고 ≥ minNoticeSec
 *  - 화면 밖 판정 금지: 복귀자는 화면 밖 여유 칸 밖에서만 생성. 돌파의 대가는 의심이 아니라 게이트 칸 ×0.75(부르는 사람이 화면 밖이어도 의심 0)
 *  - 정지 = 위장: '잠깐만!' 위장은 멈춤으로만 고름(새 버튼 없음)
 *  - 페이크 상한: 복귀자는 페이크 0(fake chance 0)
 */
import type { Tile } from '../grid';
import type { FloorSim } from '../floorSim';
import type { ConeState, NpcDef, PatrolNpc } from '../patrol';
import { createRng, type Rng } from '../rng';
import { findPath } from '../pathfinding';

// ── 정의(로더 출력) ─────────────────────────────────────

export interface TensionFairness {
  readonly minTellSec: number;
  readonly minNoticeSec: number;
  readonly offscreenNoJudgement: boolean;
  readonly stopIsDisguise: boolean;
  readonly fakeCap: number;
  readonly maxSfxVolume: number;
}

/** ① 회차 하나(빌드 때 확정) */
export interface OvertimeSlot {
  /** 지체 L(초) = 퇴근 시계(분) − startClock. 이 값에 생성 */
  readonly lateSec: number;
  /** 입구 고르기 시드 값(0~1) */
  readonly entryPick: number;
  /** 도착지 고르기 시드 값(0~1) */
  readonly destPick: number;
}

export interface OvertimeReturnDef {
  readonly startClockMin: number;
  readonly slots: readonly OvertimeSlot[];
  readonly announceSec: number;
  /** 이 층에 있는 입구(데이터 순서, 금지 구역 제외) */
  readonly entries: readonly { readonly id: string; readonly tile: Tile }[];
  readonly offscreenMarginTiles: number;
  readonly forbidZones: readonly string[];
  readonly retrySec: number;
  readonly maxDelaySec: number;
  /** 이 층에 있는 도착지(데이터 순서) */
  readonly destinations: readonly { readonly id: string; readonly tile: Tile }[];
  readonly walker: {
    readonly speedTilesPerSec: number;
    readonly range: number;
    readonly halfAngleDeg: number;
    readonly gazeMultiplier: number;
    readonly coneActiveIn: readonly ConeState[];
    readonly turnTellSec: number;
    readonly returnSec: number;
    readonly glanceTellSec: number;
    readonly glanceLookSec: number;
  };
  readonly maxOnFloor: number;
  readonly maxOnScreen: number;
  readonly stopAfterGate: boolean;
  readonly arrowMinLeadSec: number;
  readonly footSfx: string;
  readonly footVolume: number;
  readonly footPan: boolean;
  readonly toastKey: string | null;
  readonly toastOnlyFirst: boolean;
  readonly clockTint: string | null;
  readonly lineKeys: readonly string[];
  readonly tutorialKey: string | null;
}

export interface WaitCallDef {
  readonly pathTilesToGate: readonly [number, number];
  readonly requirePlayerMoving: boolean;
  readonly requireNoActiveTalkOrInterrupt: boolean;
  readonly requireNoTurningThreat: boolean;
  readonly callers: readonly string[];
  readonly tellSec: number;
  readonly tellSfx: string;
  readonly decideSec: number;
  readonly stoppedForSec: number;
  readonly inputDuringTellCounts: boolean;
  readonly talkSec: number;
  /** 오늘 위장 대사(일차 순서) */
  readonly turnLineKey: string | null;
  readonly dashSpeedMul: number;
  readonly dashSpeedSec: number;
  readonly gateWindowMul: number;
  readonly gateWindowAttempts: number;
  readonly dashLineKey: string | null;
  readonly dashCallerLineKey: string | null;
  readonly hintKey: string | null;
  readonly callKey: string | null;
}

export interface LocalTensionDef {
  readonly fairness: TensionFairness;
  readonly overtimeReturn?: OvertimeReturnDef;
  readonly waitCall?: WaitCallDef;
}

// ── 이벤트·통계(QA) ─────────────────────────────────────

export type LtEvent =
  | { t: number; type: 'overtime'; stage: 'announce'; slot: number; entry: string; x: number; y: number }
  | { t: number; type: 'overtime'; stage: 'spawn'; slot: number; npc: string; entry: string; dest: string; x: number; y: number }
  | { t: number; type: 'overtime'; stage: 'skip'; slot: number; reason: 'cap_floor' | 'cap_screen' | 'onscreen' | 'nodest' | 'gate' }
  | { t: number; type: 'overtime'; stage: 'onscreen'; slot: number; npc: string; leadSec: number }
  | { t: number; type: 'overtime'; stage: 'arrive' | 'seated'; slot: number; npc: string }
  | { t: number; type: 'waitCall'; stage: 'call'; npc: string; actor: string; offscreen: boolean }
  | { t: number; type: 'waitCall'; stage: 'decide'; npc: string; sinceCallSec: number }
  | { t: number; type: 'waitCall'; stage: 'disguise' | 'dash' | 'done'; npc: string }
  | { t: number; type: 'waitCall'; stage: 'cancel'; reason: 'band' | 'nocaller' | 'gate' };

export interface LtStats {
  overtime?: {
    /** 오늘 계획 회차 */
    planned: number;
    announced: number;
    spawned: number;
    skipCapFloor: number;
    skipCapScreen: number;
    skipOnscreen: number;
    skipNoDest: number;
    skipGate: number;
    /** 화면 안(여유 칸 안) 생성 — 0이어야 함 */
    spawnInsideMargin: number;
    /** 생성 직후 층·화면 인원이 상한을 넘은 횟수 — 0이어야 함 */
    capViolations: number;
    /** 복귀자별 화살표 시작 → 처음 화면 안(초) */
    leads: number[];
    arrived: number;
    /** 복귀자 시선이 판정에 들어간 시간(초) / 그중 복귀자가 가장 큰 배율이었던 시간 */
    gazeSec: number;
    gazeTopSec: number;
  };
  waitCall?: {
    triggered: boolean;
    choice: 'disguise' | 'dash' | null;
    /** 예고 시작 → 선택 창 시작(초). 선택 창 없이 게이트에 닿으면 null */
    tellToDecideSec: number | null;
    cancel: 'band' | 'nocaller' | 'gate' | null;
    callerOffscreen: boolean | null;
    /** 돌파 뒤 첫 게이트 시도 결과 */
    gateFirstAfterDash: 'pass' | 'fail' | null;
  };
}

/** DaySim이 넘기는 좁은 창(런타임이 DaySim 내부를 직접 만지지 않게) */
export interface LtHost {
  readonly floor: FloorSim;
  readonly day: number;
  readonly seed: string;
  readonly zones: readonly { readonly id: string; readonly rect: readonly [number, number, number, number] }[];
  readonly gate: Tile;
  time(): number;
  inLeave(): boolean;
  /** 퇴근 단계가 '게이트까지 걷기'인가(가방 챙김 끝, 게이트 통과 전) */
  walkingToGate(): boolean;
  gateOpen(): boolean;
  clockMin(): number;
  pathStepsToGate(): number | null;
  /** 멈춤 = 위장(손 뗀 정지). 패드를 누른 채 막힌 정지는 아님 */
  playerStopped(): boolean;
  /** 다른 말걸기·방해·얼음 중 */
  busy(): boolean;
  /** 화면 안 인물 중 '돌아보기 직전(turning)'이 있음 */
  turningThreat(): boolean;
  /** 호출에 쓸 수 없는 인물(회의·응대·말걸기·순시 대본 중) */
  unavailable(npc: PatrolNpc): boolean;
  push(e: LtEvent | { t: number; type: 'say'; npc: string; key: string; sec: number } | { t: number; type: 'toast'; key: string }): void;
  hint(key: string): void;
}

const ROLE = 'returnee';
const SAY_SEC = 1.6;

export function isReturnee(npc: PatrolNpc): boolean { return npc.def.role === ROLE; }

interface Returnee {
  npc: PatrolNpc;
  slot: number;
  stage: 'walk' | 'glance' | 'seated';
  arrowFrom: number;
  seen: boolean;
  rng: Rng;
}

type WcStage = 'idle' | 'armed' | 'tell' | 'decide' | 'talk' | 'dash' | 'done' | 'off';

/**
 * 하루 런타임. DaySim이 퇴근 구간 매 고정 스텝 끝에 step()을 부른다(FloorSim.step 뒤).
 */
export class LocalTensionRuntime {
  readonly stats: LtStats = {};
  // ① 상태
  private otNext = 0;
  private otPend: { slot: number; entry: number | null; arrowAt: number; firstAt: number; retryAt: number } | null = null;
  private returnees: Returnee[] = [];
  private otToasted = false;
  // ② 상태
  private wc: WcStage = 'idle';
  private wcNpc: PatrolNpc | null = null;
  private wcLeft = 0;
  private wcStopped = 0;
  private wcCallAt = 0;
  private wcGateHit = false;
  private wcEnteredBand = false;
  private gateMulLeft = 0;

  constructor(readonly def: LocalTensionDef, private readonly host: LtHost) {
    if (def.overtimeReturn) {
      this.stats.overtime = {
        planned: def.overtimeReturn.slots.length, announced: 0, spawned: 0, skipCapFloor: 0, skipCapScreen: 0, skipOnscreen: 0, skipNoDest: 0, skipGate: 0,
        spawnInsideMargin: 0, capViolations: 0, leads: [], arrived: 0, gazeSec: 0, gazeTopSec: 0,
      };
    }
    if (def.waitCall) this.stats.waitCall = { triggered: false, choice: null, tellToDecideSec: null, cancel: null, callerOffscreen: null, gateFirstAfterDash: null };
  }

  // ── DaySim 훅 ─────────────────────────────────────────

  /** ② 위장 대화 중: 패드 잠금 */
  get padLocked(): boolean { return this.wc === 'talk'; }
  /** ② 위장 대화 중: 의심 상승 0(disguise.suspicionPerSec 0, D-043과 같음) */
  get muteSuspicion(): boolean { return this.wc === 'talk'; }
  /** ② 돌파 뒤 다음 게이트 시도 칸 배율(1 = 없음) */
  get gateWindowMul(): number { return this.gateMulLeft > 0 ? this.def.waitCall!.gateWindowMul : 1; }

  /** 게이트 시도 1회 소모(DaySim.gateTap) */
  onGateAttempt(hit: boolean): void {
    if (this.gateMulLeft <= 0) return;
    this.gateMulLeft--;
    const w = this.stats.waitCall;
    if (w && w.gateFirstAfterDash === null) w.gateFirstAfterDash = hit ? 'pass' : 'fail';
  }

  /** 이어하기: 진행 중이던 호출 정리(복귀자는 그대로) */
  onContinue(): void {
    if (this.wc === 'tell' || this.wc === 'decide' || this.wc === 'talk' || this.wc === 'dash') this.finishWait();
  }

  /** 퇴근 구간 시작 1회 */
  onLeaveStart(): void {
    const ot = this.def.overtimeReturn;
    if (ot && ot.slots.length > 0 && ot.tutorialKey) this.host.hint(ot.tutorialKey);
  }

  ownsNpc(npc: PatrolNpc): boolean { return isReturnee(npc); }

  // ── 표시용(씬·QA) ─────────────────────────────────────

  /** ① 화면 가장자리 화살표: 예고 중 입구 + 화면 밖에서 걷는 복귀자 */
  arrows(): { x: number; y: number; npc: PatrolNpc | null }[] {
    const out: { x: number; y: number; npc: PatrolNpc | null }[] = [];
    const ot = this.def.overtimeReturn;
    if (!ot) return out;
    const p = this.otPend;
    if (p && p.entry !== null) { const t = ot.entries[p.entry]!.tile; out.push({ x: t.x + 0.5, y: t.y + 0.5, npc: null }); }
    for (const r of this.returnees) if (r.stage === 'walk' && !this.host.floor.isOnScreen(r.npc)) out.push({ x: r.npc.x, y: r.npc.y, npc: r.npc });
    return out;
  }

  /** ② 지금 호출 상태(표시용). null = 없음 */
  get waitView(): { stage: 'tell' | 'decide' | 'talk' | 'dash'; npc: PatrolNpc; left: number } | null {
    if (!this.wcNpc || (this.wc !== 'tell' && this.wc !== 'decide' && this.wc !== 'talk' && this.wc !== 'dash')) return null;
    return { stage: this.wc, npc: this.wcNpc, left: this.wcLeft };
  }

  returneeIndex(npc: PatrolNpc): number { return this.returnees.find((r) => r.npc === npc)?.slot ?? -1; }

  // ── 진행 ─────────────────────────────────────────────

  step(dt: number): void {
    if (!this.host.inLeave()) return;
    if (this.def.overtimeReturn) this.overtimeStep(dt);
    if (this.def.waitCall) this.waitStep(dt);
  }

  // ── ① 조여오는 퇴근 시간 ─────────────────────────────

  private late(): number { return this.host.clockMin() - this.def.overtimeReturn!.startClockMin; }

  private inZone(t: Tile, ids: readonly string[]): boolean {
    for (const z of this.host.zones) {
      if (!ids.includes(z.id)) continue;
      const [x, y, w, h] = z.rect;
      if (t.x >= x && t.x < x + w && t.y >= y && t.y < y + h) return true;
    }
    return false;
  }

  /** 칸 중심이 화면 밖 + 여유 칸 밖인가(카메라 없으면 화면 밖 없음 = false) */
  private offscreenBy(t: Tile, margin: number): boolean {
    const cam = this.host.floor.camera;
    if (!cam) return false;
    const cx = t.x + 0.5, cy = t.y + 0.5;
    if (cy < cam.visibleTop - margin || cy > cam.visibleBottom + margin) return true;
    return cam.scrollsHorizontally && (cx < cam.visibleLeft - margin || cx > cam.visibleRight + margin);
  }

  private onScreenCount(): number {
    const f = this.host.floor;
    let n = 1; // 플레이어
    for (const x of f.npcs) if (x.mode !== 'spawn' && f.isOnScreen(x)) n++;
    return n;
  }

  /** 상한 검사: 생성하면 층·화면 인원이 상한 안인가. 화면 = 보수적으로 '지금 화면 인원 + 1'(곧 화면에 들어올 수 있음) */
  private capFull(): 'cap_floor' | 'cap_screen' | null {
    const ot = this.def.overtimeReturn!;
    if (this.host.floor.npcs.length + 1 + 1 > ot.maxOnFloor) return 'cap_floor';
    if (this.onScreenCount() + 1 > ot.maxOnScreen) return 'cap_screen';
    return null;
  }

  /** 시드 값으로 회전 시작해 조건 맞는 첫 후보 */
  private pickFrom<T>(list: readonly T[], pick: number, ok: (x: T, i: number) => boolean): number | null {
    const n = list.length;
    if (n === 0) return null;
    const s = Math.min(n - 1, Math.floor(pick * n));
    for (let k = 0; k < n; k++) { const i = (s + k) % n; if (ok(list[i]!, i)) return i; }
    return null;
  }

  private skip(slot: number, reason: 'cap_floor' | 'cap_screen' | 'onscreen' | 'nodest' | 'gate'): void {
    const s = this.stats.overtime!;
    if (reason === 'cap_floor') s.skipCapFloor++; else if (reason === 'cap_screen') s.skipCapScreen++;
    else if (reason === 'onscreen') s.skipOnscreen++; else if (reason === 'nodest') s.skipNoDest++; else s.skipGate++;
    this.host.push({ t: this.host.time(), type: 'overtime', stage: 'skip', slot, reason });
    this.otPend = null;
    this.otNext = Math.max(this.otNext, slot + 1);
  }

  private overtimeStep(dt: number): void {
    const ot = this.def.overtimeReturn!;
    const now = this.host.time();
    // 기존 복귀자: 화면 진입 기록·도착 힐끔·착석·시선 기여 집계
    this.returneeStep(dt);
    if (ot.stopAfterGate && this.host.gateOpen()) {
      if (this.otPend) this.skip(this.otPend.slot, 'gate');
      while (this.otNext < ot.slots.length) this.skip(this.otNext, 'gate');
      return;
    }
    // 새 회차 예고 시작
    if (!this.otPend && this.otNext < ot.slots.length) {
      const k = this.otNext;
      const slot = ot.slots[k]!;
      if (this.late() + 1e-9 >= slot.lateSec - ot.announceSec) {
        this.otNext = k + 1;
        const cap = this.capFull();
        if (cap) { this.skip(k, cap); return; }
        this.otPend = { slot: k, entry: null, arrowAt: now, firstAt: now, retryAt: now };
      }
    }
    const p = this.otPend;
    if (!p) return;
    const slot = ot.slots[p.slot]!;
    // 입구 고르기(화면 밖 + 여유 칸). 없으면 retrySec마다 다시, 처음부터 maxDelaySec 넘게 밀리면 생략
    if (p.entry === null) {
      if (now + 1e-9 < p.retryAt) return;
      const e = this.pickFrom(ot.entries, slot.entryPick, (x) => this.offscreenBy(x.tile, ot.offscreenMarginTiles));
      if (e === null) {
        if (now - p.firstAt + ot.retrySec > ot.maxDelaySec + 1e-9) { this.skip(p.slot, 'onscreen'); return; }
        p.retryAt = now + ot.retrySec;
        return;
      }
      p.entry = e; p.arrowAt = now;
      this.stats.overtime!.announced++;
      const t = ot.entries[e]!;
      this.host.push({ t: now, type: 'overtime', stage: 'announce', slot: p.slot, entry: t.id, x: t.tile.x, y: t.tile.y });
      if (ot.toastKey && (!ot.toastOnlyFirst || !this.otToasted)) { this.otToasted = true; this.host.push({ t: now, type: 'toast', key: ot.toastKey }); }
      return;
    }
    // 생성: 화살표가 announceSec 이상 먼저 떠 있었고, 지체 시각에 닿았을 때
    if (now - p.arrowAt + 1e-9 < ot.announceSec || this.late() + 1e-9 < slot.lateSec) return;
    if (!this.offscreenBy(ot.entries[p.entry]!.tile, ot.offscreenMarginTiles)) {
      // 그 사이 화면이 입구 쪽으로 옴 → 다른 화면 밖 입구로 다시 예고(화살표 선행 보장), 없으면 재시도
      p.entry = null; p.retryAt = now;
      if (now - p.firstAt > ot.maxDelaySec + 1e-9) this.skip(p.slot, 'onscreen');
      return;
    }
    const cap = this.capFull();
    if (cap) { this.skip(p.slot, cap); return; }
    const entry = ot.entries[p.entry]!;
    const map = this.host.floor.map;
    let path: Tile[] | null = null;
    const d = this.pickFrom(ot.destinations, slot.destPick, (x) => {
      if (x.tile.x === entry.tile.x && x.tile.y === entry.tile.y) return false;
      const pt = findPath(map, entry.tile, x.tile);
      if (!pt || pt.length === 0 || pt.some((q) => this.inZone(q, ot.forbidZones))) return false;
      path = pt;
      return true;
    });
    if (d === null || !path) { this.skip(p.slot, 'nodest'); return; }
    this.spawn(p.slot, entry, ot.destinations[d]!, p.arrowAt);
    this.otPend = null;
  }

  private spawn(slot: number, entry: { id: string; tile: Tile }, dest: { id: string; tile: Tile }, arrowFrom: number): void {
    const ot = this.def.overtimeReturn!, w = ot.walker, f = this.host.floor;
    const id = `ot_returnee_${slot}`;
    const def: NpcDef = {
      id, name: '', role: ROLE, patrolId: id,
      cone: { range: w.range, halfAngleDeg: w.halfAngleDeg }, coneActiveIn: w.coneActiveIn,
      speedTilesPerSec: w.speedTilesPerSec, gazeMultiplier: w.gazeMultiplier,
      tellSec: w.glanceTellSec, stopLookTellSec: w.glanceTellSec, turnTellSec: w.turnTellSec, returnSec: w.returnSec,
      lookSec: w.glanceLookSec, lookChance: 0, glanceBackChancePerTile: 0,
      waypoints: [{ x: entry.tile.x, y: entry.tile.y, waitSec: 0, lookChance: 0 }, { x: dest.tile.x, y: dest.tile.y, waitSec: 1e6, lookChance: 0 }],
      loop: false, seated: false, passable: true,
      fake: { chance: 0, capChance: 0 },
    };
    const rng = createRng(`${this.host.seed}|overtime-${slot}`);
    const npc = f.addNpc(def, rng);
    const s = this.stats.overtime!;
    s.spawned++;
    if (!this.offscreenBy(entry.tile, this.def.overtimeReturn!.offscreenMarginTiles)) s.spawnInsideMargin++;
    if (f.npcs.length + 1 > ot.maxOnFloor || this.onScreenCount() > ot.maxOnScreen) s.capViolations++;
    this.returnees.push({ npc, slot, stage: 'walk', arrowFrom, seen: f.isOnScreen(npc), rng });
    this.host.push({ t: this.host.time(), type: 'overtime', stage: 'spawn', slot, npc: id, entry: entry.id, dest: dest.id, x: entry.tile.x, y: entry.tile.y });
  }

  private returneeStep(dt: number): void {
    const f = this.host.floor, ot = this.def.overtimeReturn!, s = this.stats.overtime!;
    const now = this.host.time();
    let top = 0, any = false;
    for (let i = 0; i < f.npcs.length; i++) {
      if (!f.seeing[i]) continue;
      const n = f.npcs[i]!;
      if (isReturnee(n)) any = true; else top = Math.max(top, n.gazeMultiplier);
    }
    if (any) {
      s.gazeSec += dt;
      const rMax = Math.max(...this.returnees.filter((r) => f.seeing[f.npcs.indexOf(r.npc)]).map((r) => r.npc.gazeMultiplier));
      if (rMax >= top) s.gazeTopSec += dt;
    }
    for (const r of this.returnees) {
      if (!f.npcs.includes(r.npc)) continue;
      if (!r.seen && f.isOnScreen(r.npc)) {
        r.seen = true;
        const lead = now - r.arrowFrom;
        s.leads.push(lead);
        this.host.push({ t: now, type: 'overtime', stage: 'onscreen', slot: r.slot, npc: r.npc.def.id, leadSec: lead });
      }
      const last = r.npc.def.waypoints.length - 1;
      if (r.stage === 'walk' && r.npc.waypointIndex === last && r.npc.mode === 'wait') {
        s.arrived++;
        this.host.push({ t: now, type: 'overtime', stage: 'arrive', slot: r.slot, npc: r.npc.def.id });
        const lk = ot.lineKeys.length ? ot.lineKeys[r.slot % ot.lineKeys.length]! : null;
        if (lk) this.host.push({ t: now, type: 'say', npc: r.npc.def.id, key: lk, sec: SAY_SEC });
        // 도착 힐끔 1회: 플레이어 쪽(전조 glanceTellSec ≥ minTellSec, 페이크 없음)
        const p = f.player.pos;
        const ok = r.npc.forceLook(Math.atan2(p.y - r.npc.y, p.x - r.npc.x), r.rng, { tellSec: ot.walker.glanceTellSec, lookSec: ot.walker.glanceLookSec });
        r.stage = ok ? 'glance' : 'seated';
        if (!ok) this.seat(r);
      } else if (r.stage === 'glance' && r.npc.mode === 'wait') this.seat(r);
    }
  }

  private seat(r: Returnee): void {
    r.stage = 'seated';
    r.npc.suppressed = true; // 야근 모드: 콘 꺼짐(afterArrive seated_no_cone)
    this.host.push({ t: this.host.time(), type: 'overtime', stage: 'seated', slot: r.slot, npc: r.npc.def.id });
  }

  // ── ② 막판 '잠깐만!' ─────────────────────────────────

  private cancelWait(reason: 'band' | 'nocaller' | 'gate'): void {
    this.wc = 'off';
    this.stats.waitCall!.cancel = reason;
    this.host.push({ t: this.host.time(), type: 'waitCall', stage: 'cancel', reason });
  }

  private finishWait(): void {
    if (this.wc === 'dash') this.host.floor.extraSpeedMul = 1;
    if (this.wcNpc) this.host.push({ t: this.host.time(), type: 'waitCall', stage: 'done', npc: this.wcNpc.def.id });
    this.wc = 'done';
  }

  private pickCaller(): PatrolNpc | null {
    const wc = this.def.waitCall!, f = this.host.floor;
    for (const actor of wc.callers) {
      // 팀장은 내 팀장만. 옆 팀 팀장(p_tl2_*, instance 2)은 부르지 않음
      const n = f.npcs.find((x) => x.def.actorId === actor && !(x.def.patrolId ?? '').startsWith('p_tl2') && !this.host.unavailable(x));
      if (n) return n;
    }
    return null;
  }

  private waitStep(dt: number): void {
    const wc = this.def.waitCall!, h = this.host, f = h.floor;
    const now = h.time();
    switch (this.wc) {
      case 'idle':
      case 'armed': {
        if (h.gateOpen()) { this.cancelWait('gate'); return; }
        if (!h.walkingToGate()) return;
        const n = h.pathStepsToGate();
        if (n === null) return;
        const [lo, hi] = wc.pathTilesToGate;
        const inBand = n >= lo && n <= hi;
        if (!inBand) {
          // 띠를 지나쳤거나(가까워짐) 띠에 들어왔다가 나가면 그날은 없음(보충 없음)
          if (n < lo || this.wcEnteredBand) this.cancelWait('band');
          return;
        }
        this.wcEnteredBand = true;
        this.wc = 'armed';
        if (wc.requirePlayerMoving && f.player.mode !== 'moving') return;
        if (wc.requireNoActiveTalkOrInterrupt && h.busy()) return;
        if (wc.requireNoTurningThreat && h.turningThreat()) return;
        const npc = this.pickCaller();
        if (!npc) { this.cancelWait('nocaller'); return; }
        this.wcNpc = npc; this.wc = 'tell'; this.wcLeft = wc.tellSec; this.wcStopped = 0; this.wcCallAt = now; this.wcGateHit = false;
        const off = !f.isOnScreen(npc);
        const st = this.stats.waitCall!;
        st.triggered = true; st.callerOffscreen = off;
        h.push({ t: now, type: 'waitCall', stage: 'call', npc: npc.def.id, actor: npc.def.actorId ?? '', offscreen: off });
        if (wc.callKey) h.push({ t: now, type: 'say', npc: npc.def.id, key: wc.callKey, sec: wc.tellSec + wc.decideSec });
        return;
      }
      case 'tell':
      case 'decide': {
        const stopped = h.playerStopped();
        if (stopped && (this.wc === 'decide' || wc.inputDuringTellCounts)) this.wcStopped += dt; else if (!stopped) this.wcStopped = 0;
        const g = h.gate, t = f.player.tile;
        if ((t.x === g.x && t.y === g.y) || !h.walkingToGate()) this.wcGateHit = true;
        if (this.wcGateHit) { this.dash(); return; }
        this.wcLeft -= dt;
        if (this.wc === 'tell') {
          if (this.wcLeft > 1e-9) return;
          this.wc = 'decide'; this.wcLeft = wc.decideSec;
          this.stats.waitCall!.tellToDecideSec = now - this.wcCallAt;
          h.push({ t: now, type: 'waitCall', stage: 'decide', npc: this.wcNpc!.def.id, sinceCallSec: now - this.wcCallAt });
          if (wc.hintKey) h.push({ t: now, type: 'toast', key: wc.hintKey });
        }
        if (this.wcStopped + 1e-9 >= wc.stoppedForSec) { this.disguise(); return; }
        if (this.wc === 'decide' && this.wcLeft <= 1e-9) { if (stopped) this.disguise(); else this.dash(); }
        return;
      }
      case 'talk':
        this.wcLeft -= dt;
        if (this.wcLeft <= 1e-9) this.finishWait();
        return;
      case 'dash':
        this.wcLeft -= dt;
        if (this.wcLeft <= 1e-9) this.finishWait();
        return;
      default:
        return;
    }
  }

  private disguise(): void {
    const wc = this.def.waitCall!, h = this.host, npc = this.wcNpc!;
    this.wc = 'talk'; this.wcLeft = wc.talkSec;
    this.stats.waitCall!.choice = 'disguise';
    // 돌아서기(표시 전용, 판정은 플레이어 방향을 쓰지 않음)
    const p = h.floor.player;
    p.facing = Math.atan2(npc.y - p.y, npc.x - p.x);
    h.push({ t: h.time(), type: 'waitCall', stage: 'disguise', npc: npc.def.id });
    if (wc.turnLineKey) h.push({ t: h.time(), type: 'say', npc: npc.def.id, key: wc.turnLineKey, sec: wc.talkSec });
  }

  private dash(): void {
    const wc = this.def.waitCall!, h = this.host, npc = this.wcNpc!;
    this.wc = 'dash'; this.wcLeft = wc.dashSpeedSec;
    this.stats.waitCall!.choice = 'dash';
    // 대가 = 다음 게이트 시도 칸 ×gateWindowMul(의심 0: 부르는 사람이 화면 밖일 수 있음)
    this.gateMulLeft = wc.gateWindowAttempts;
    h.floor.extraSpeedMul = wc.dashSpeedMul;
    h.push({ t: h.time(), type: 'waitCall', stage: 'dash', npc: npc.def.id });
    if (wc.dashLineKey) h.push({ t: h.time(), type: 'toast', key: wc.dashLineKey });
    if (wc.dashCallerLineKey) h.push({ t: h.time(), type: 'say', npc: npc.def.id, key: wc.dashCallerLineKey, sec: SAY_SEC });
  }
}
