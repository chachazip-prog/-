/**
 * T-423(REQ-052·D-273) 핵심 루프 A안 '빈자리 들키기(재킷 걸어두기)' 시험판 규칙. 렌더링과 무관한 순수 TS(QA 헤드리스 재사용).
 * DaySim이 content.protoSeat가 있을 때만 만든다(없으면 기존 판과 비트 단위로 같음). 난수 미사용(결정적).
 *
 * 규칙(design/core-loop-rework.md §3 안 A·§4-2)
 * - 재킷 막대 barSec: 근무 구간에 자리 칸을 벗어나 있으면 1초에 1씩 줄어듦(대표님 순시 시계 정지·얼음 중 멈춤). 자리에 refillSitSec 멈춰 있으면 가득.
 * - 막대 0 + 빈자리 + 앉은 팀장이 돌아보기(look) 중이고 콘이 내 자리 칸을 덮음 → 자리 확인:
 *   '?' 예고 noticeSec(콘 꺼짐) → 일어나 내 자리 옆 칸으로 걸어옴(콘 꺼짐·길막 없음) → 도착 순간 판정
 *   (자리 칸에 있으면 세이프, 없으면 의심 + emptySeatSuspicion) → arriveHoldSec 뒤 자리로 돌아가 앉음 → cooldownSec 동안 다음 확인 없음.
 * - 미끼 소품(lure): 하루 perDay회, 막대 = max(막대, 가득) + addSec.
 * 공정성: 의심은 '팀장이 내 자리에 도착'에서만 오르고(시선 판정·입력 유예·페이크 상한은 기존 그대로), 예고 ≥ 0.4초, 근무 구간에만(퇴근 단계 없음).
 */
import type { FloorSim } from '../floorSim';
import { tileCenter, isWalkable, type Tile } from '../grid';
import { canSee, type Dir } from '../vision';
import { findPath } from '../pathfinding';
import type { NpcDef, PatrolNpc } from '../patrol';
import { addSuspicion } from '../suspicion';
import type { DayContent } from './types';

export interface SeatProtoDef {
  readonly barSec: number;
  readonly refillSitSec: number;
  readonly lowRatio: number;
  readonly lowSfx: string;
  readonly check: {
    readonly leadActorId: string;
    readonly seatPatrolId: string;
    /** bar_empty = 막대 0 즉시(팀장이 움직일 수 있을 때), look_sees_seat = 팀장 돌아보기 콘이 내 자리를 덮을 때 */
    readonly trigger: 'bar_empty' | 'look_sees_seat';
    readonly noticeSec: number;
    readonly speedTilesPerSec: number;
    readonly arriveHoldSec: number;
    readonly emptySeatSuspicion: number;
    readonly cooldownSec: number;
    readonly minDayLeftMarginSec: number;
    readonly noticeSfx: string;
    readonly standSfx: string;
    readonly safeSfx: string;
    readonly emptySfx: string;
  };
  readonly lure: { readonly addSec: number; readonly perDay: number; readonly atSeatOnly: boolean };
  /** ★ 판정에서 업무 할당량 조건 제외 */
  readonly ignoreQuota: boolean;
  /** 팀장 순회 끔(buildDay가 bossTours를 뺌) */
  readonly noBossTours: boolean;
}

export type SeatStage = 'low' | 'empty' | 'refill' | 'lure' | 'recall' | 'notice' | 'stand' | 'safe' | 'caught' | 'seated' | 'cancel';
export interface SeatEvent { readonly stage: SeatStage; readonly npc?: string; readonly gain?: number }

export interface SeatHost {
  readonly floor: FloorSim;
  readonly content: DayContent;
  readonly phase: string;
  readonly dayTime: number;
  readonly playerAtSeat: boolean;
  /** 시계 정지(대표님 순시)·얼음 등 막대가 멈추는 상태 */
  readonly barPaused: boolean;
  /** 이 NPC가 다른 규칙에 붙잡혀 움직일 수 없는가(대표님 얼음·숨기 확인·회의 등) */
  npcHeld(npc: PatrolNpc): boolean;
  push(e: SeatEvent): void;
  /** 자리 확인으로 의심이 올랐을 때 적발 주체 기록 */
  blame(actorId: string): void;
}

/** 표시·QA용 상태 */
export interface SeatView {
  readonly bar: number;
  readonly barSec: number;
  /** 0~1(미끼로 가득보다 많으면 1 초과) */
  readonly ratio: number;
  readonly low: boolean;
  readonly away: boolean;
  readonly lureActive: boolean;
  readonly lureLeft: number;
  /** 자리 확인 진행: null = 없음 */
  readonly check: { readonly stage: 'notice' | 'walk' | 'back'; readonly npc: PatrolNpc; readonly left: number } | null;
}

export interface SeatStats { checks: number; safes: number; caught: number; lures: number; recalls: number; lows: number; empties: number; minBar: number }

const STOP_ID = 'stop_seat_check';

export class SeatProto {
  bar: number;
  /** 지금 최대값(T-443 '한 건 더'를 고르면 짧아짐) */
  barSec: number;
  private sitT = 0;
  private lowWarned = false;
  private emptyWarned = false;
  private luresUsed = 0;
  private cooldown = 0;
  private chk: { stage: 'notice' | 'walk' | 'back'; t: number; npc: PatrolNpc; judged: boolean; cancelled: boolean } | null = null;
  readonly stats: SeatStats = { checks: 0, safes: 0, caught: 0, lures: 0, recalls: 0, lows: 0, empties: 0, minBar: Infinity };

  constructor(readonly def: SeatProtoDef, private readonly h: SeatHost) { this.barSec = def.barSec; this.bar = def.barSec; }

  get view(): SeatView {
    const d = this.def, c = this.chk;
    const away = !this.h.playerAtSeat;
    return {
      bar: this.bar, barSec: this.barSec, ratio: this.bar / this.barSec, low: this.bar <= d.lowRatio * this.barSec + 1e-9, away,
      lureActive: this.bar > this.barSec + 1e-9, lureLeft: Math.max(0, d.lure.perDay - this.luresUsed),
      check: c ? { stage: c.stage, npc: c.npc, left: c.stage === 'notice' ? Math.max(0, d.check.noticeSec - c.t) : 0 } : null,
    };
  }

  /** 지금 행동 버튼으로 미끼를 쓸 수 있는가 */
  lureReady(): boolean {
    const d = this.def.lure;
    if (this.h.phase !== 'day' || this.luresUsed >= d.perDay || d.addSec <= 0) return false;
    if (d.atSeatOnly && !(this.h.playerAtSeat && this.h.floor.player.stoppedAtCenter)) return false;
    return true;
  }

  useLure(): boolean {
    if (!this.lureReady()) return false;
    this.luresUsed++;
    this.stats.lures++;
    // 자리에서 = 가득 + addSec, 자리 밖(비상) = 남은 막대 + addSec
    this.bar = (this.h.playerAtSeat ? Math.max(this.bar, this.barSec) : this.bar) + this.def.lure.addSec;
    this.lowWarned = this.bar <= this.def.lowRatio * this.barSec; this.emptyWarned = false;
    const k = this.chk;
    // 자리 확인 중(도착 전)이면 팀장을 되돌려 보냄 = 확인 취소
    if (k && !k.judged && !k.cancelled && k.stage !== 'back') {
      const npc = k.npc;
      if (k.stage === 'notice') this.restore(npc, false);
      else this.sendBack(k);
      this.stats.recalls++;
      const cur = this.chk?.npc ?? this.findSeatedLead() ?? npc;
      this.h.push({ stage: 'recall', npc: cur.def.id });
    }
    this.h.push({ stage: 'lure' });
    return true;
  }

  /** 걷는 중인 확인을 지금 칸에서 자리로 되돌림(콘 꺼짐·길막 없음 그대로, 판정 없음) */
  private sendBack(k: NonNullable<SeatProto['chk']>): void {
    const npc = k.npc, sw = this.h.content.patrols[this.def.check.seatPatrolId]?.waypoints[0] ?? npc.def.waypoints[0]!;
    const here = { x: Math.floor(npc.x), y: Math.floor(npc.y) };
    k.judged = true; k.cancelled = true; k.stage = 'back'; k.t = 0;
    if (!findPath(this.h.floor.map, here, sw)) return;
    const def: NpcDef = { ...npc.def, id: `${npc.def.id}_recall`, waypoints: [{ x: here.x, y: here.y, waitSec: 0, lookChance: 0, coneOff: true }, { x: sw.x, y: sw.y, waitSec: 0, lookChance: 0, coneOff: true }] };
    try { k.npc = this.h.floor.replaceNpc(npc, def); k.npc.noGlance = true; } catch { /* 그대로 걸어감(판정 없음) */ }
  }

  private findSeatedLead(): PatrolNpc | undefined {
    const c = this.def.check;
    return this.h.floor.findNpc((n) => n.def.actorId === c.leadActorId && !!n.def.seated && n.def.patrolId === c.seatPatrolId);
  }

  /** 팀장이 설 칸: 내 자리 4방향 이웃 중 팀장 자리에서 가장 가까운 통행 칸 */
  private checkTile(from: Tile): { tile: Tile; facing: Dir; len: number } | null {
    const seat = this.h.content.playerSeat, map = this.h.floor.map;
    const cands: [Tile, Dir][] = [[{ x: seat.x, y: seat.y - 1 }, 'down'], [{ x: seat.x, y: seat.y + 1 }, 'up'], [{ x: seat.x - 1, y: seat.y }, 'right'], [{ x: seat.x + 1, y: seat.y }, 'left']];
    let best: { tile: Tile; facing: Dir; len: number } | null = null;
    for (const [t, f] of cands) {
      if (!isWalkable(map, t.x, t.y)) continue;
      const p = findPath(map, from, t);
      if (!p) continue;
      if (!best || p.length < best.len) best = { tile: t, facing: f, len: p.length };
    }
    return best;
  }

  step(dt: number): void {
    const h = this.h, d = this.def;
    if (this.chk) this.checkStep(dt);
    if (h.phase !== 'day') return;
    const at = h.playerAtSeat;
    if (at) {
      if (h.floor.playerStill) this.sitT += dt; else this.sitT = 0;
      if (this.sitT >= d.refillSitSec - 1e-9 && this.bar < this.barSec - 1e-9) {
        this.bar = this.barSec;
        this.lowWarned = false; this.emptyWarned = false;
        h.push({ stage: 'refill' });
      }
    } else {
      this.sitT = 0;
      if (!h.barPaused) this.bar = Math.max(0, this.bar - dt);
      if (this.bar < this.stats.minBar) this.stats.minBar = this.bar;
      if (!this.lowWarned && this.bar <= d.lowRatio * this.barSec + 1e-9) { this.lowWarned = true; this.stats.lows++; h.push({ stage: 'low' }); }
      if (!this.emptyWarned && this.bar <= 0) { this.emptyWarned = true; this.stats.empties++; h.push({ stage: 'empty' }); }
    }
    if (this.cooldown > 0 && !this.chk) this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.chk && this.cooldown <= 0 && this.bar <= 0 && !at && !h.barPaused) this.tryStartCheck();
  }

  private tryStartCheck(): void {
    const h = this.h, c = this.def.check;
    const lead = this.findSeatedLead();
    if (!lead || lead.suppressed || h.npcHeld(lead)) return;
    if (c.trigger === 'look_sees_seat') {
      if (lead.mode !== 'look' || !lead.coneActive) return;
      if (!canSee(h.floor.map, lead.pos, lead.facing, lead.cone, tileCenter(h.content.playerSeat))) return;
    } else {
      // 막대 0 즉시: 자리에 앉아 평소 상태(대기·돌아보기·전조·페이크·복귀)일 때만. 말걸기·통화·회의·붙잡힘 중이면 끝날 때까지 기다림
      const ok = lead.mode === 'wait' || lead.mode === 'look' || lead.mode === 'fake' || lead.mode === 'return' || (lead.mode === 'tell' && lead.tellKind !== 'talk');
      if (!ok) return;
    }
    const sw = lead.def.waypoints[0]!;
    const ct = this.checkTile(sw);
    if (!ct) return;
    const walk = ct.len / c.speedTilesPerSec;
    const need = c.noticeSec + walk + c.minDayLeftMarginSec;
    if (h.content.dayPhaseSec - h.dayTime < need) return;
    // 돌아보기를 '확인'으로 바꿈: 콘 끄고 자리에서 '?' 예고(걸어서 인사 greetSeat와 같은 처리)
    lead.suppressed = true;
    lead.mode = 'hold';
    this.chk = { stage: 'notice', t: 0, npc: lead, judged: false, cancelled: false };
    this.stats.checks++;
    h.push({ stage: 'notice', npc: lead.def.id });
  }

  private checkStep(dt: number): void {
    const h = this.h, c = this.def.check, k = this.chk!;
    k.t += dt;
    if (!h.floor.npcs.includes(k.npc)) {
      // 걷기 순찰이 끝나 앉은 순찰로 교체됨(또는 다른 규칙이 바꿈)
      if (k.stage !== 'notice') { const back = this.findSeatedLead(); h.push({ stage: 'seated', ...(back ? { npc: back.def.id } : {}) }); }
      this.chk = null; this.cooldown = c.cooldownSec;
      return;
    }
    if (k.stage === 'notice') {
      if (h.phase !== 'day') { this.restore(k.npc); return; }
      if (k.t < c.noticeSec) return;
      const lead = k.npc, sw = lead.def.waypoints[0]!;
      const ct = this.checkTile(sw);
      if (!ct) { this.restore(lead); return; }
      const { talk: _t, phone: _p, fake: _f, doubleLook: _d, idleSecRange: _i, coneActiveIn: _c, ...base } = lead.def;
      const def: NpcDef = {
        ...base, id: `${lead.def.id}_seatcheck`, patrolId: `${c.seatPatrolId}_seatcheck`, seated: false, loop: false, coneOff: true, passable: true,
        speedTilesPerSec: c.speedTilesPerSec, thenPatrol: c.seatPatrolId,
        waypoints: [
          { x: sw.x, y: sw.y, waitSec: 0, lookChance: 0, coneOff: true },
          { x: ct.tile.x, y: ct.tile.y, waitSec: c.arriveHoldSec, lookChance: 0, coneOff: true, stopId: STOP_ID, facing: ct.facing },
          { x: sw.x, y: sw.y, waitSec: 0, lookChance: 0, coneOff: true },
        ],
      };
      try { k.npc = h.floor.replaceNpc(lead, def); } catch { this.restore(lead); return; }
      k.npc.noGlance = true;
      k.stage = 'walk'; k.t = 0;
      h.push({ stage: 'stand', npc: k.npc.def.id });
      return;
    }
    if (k.stage === 'walk' && k.npc.waypointIndex === 1 && k.npc.mode !== 'walk') {
      k.stage = 'back'; k.t = 0;
      if (k.judged || k.cancelled || h.phase !== 'day') return;
      k.judged = true;
      if (h.playerAtSeat) { this.stats.safes++; h.push({ stage: 'safe', npc: k.npc.def.id }); }
      else {
        this.stats.caught++;
        const f = h.floor;
        addSuspicion(f.suspicion, h.content.floor.rules.suspicion, c.emptySeatSuspicion);
        h.blame(c.leadActorId);
        h.push({ stage: 'caught', npc: k.npc.def.id, gain: c.emptySeatSuspicion });
      }
    }
  }

  /** 예고 중 취소: 앉은 순찰로 되돌림(콘·돌아보기 복구) */
  private restore(lead: PatrolNpc, emit = true): void {
    const c = this.def.check;
    lead.suppressed = false;
    const def = this.h.content.patrols[c.seatPatrolId] ?? lead.def;
    try { this.h.floor.replaceNpc(lead, def); } catch { lead.mode = 'wait'; }
    this.chk = null;
    this.cooldown = c.cooldownSec;
    if (emit) this.h.push({ stage: 'cancel', npc: lead.def.id });
  }

  /** T-443: 최대값을 바꾸고 남은 막대가 더 길면 잘라 냄 */
  setBarSec(sec: number): void { this.barSec = sec; this.bar = Math.min(this.bar, sec); }

  /** 퇴근 시작: 막대 끝. 예고 중이면 취소, 걷는 중이면 판정 없이 돌아감 */
  onLeave(): void {
    const k = this.chk;
    if (!k) return;
    if (k.stage === 'notice') this.restore(k.npc);
    else k.cancelled = true;
  }

  /** 이어하기: 막대 가득, 진행 중 확인은 판정 없이 */
  onContinue(): void {
    this.bar = Math.max(this.bar, this.barSec);
    this.lowWarned = false; this.emptyWarned = false; this.sitT = 0;
    const k = this.chk;
    if (k) { if (k.stage === 'notice') this.restore(k.npc); else k.cancelled = true; }
  }
}
