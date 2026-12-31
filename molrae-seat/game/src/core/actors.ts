import type { DirectorParams, GlanceParams, NoiseParams } from './params';
import type { Rng } from './rng';
import type { SimEvent } from './types';

/** 위협 토큰(F4): 예고·판정 중 행위자는 한 명, 판정이 끝난 뒤 gap초 지나야 다음 예고 */
export class ThreatToken {
  holder: string | null = null;
  private releasedAt = -1e9;
  constructor(private readonly gap: number) {}
  canTake(now: number): boolean { return this.holder === null && now - this.releasedAt >= this.gap - 1e-9; }
  take(id: string): void { this.holder = id; }
  release(id: string, now: number): void { if (this.holder === id) { this.holder = null; this.releasedAt = now; } }
}

/** 페이크 여부 결정기(행위자별 확률 + 판 전체 상한 + 연속 상한). desk가 소유 */
export type FakeGate = (actor: string, chance: number) => boolean;

export interface ActorCtx {
  readonly now: number;
  readonly dt: number;
  /** 지금 모니터(정면)를 보기로 한 상태 */
  readonly camouflaged: boolean;
  readonly token: ThreatToken;
  readonly rng: Rng;
  readonly fakeGate: FakeGate;
  readonly out: SimEvent[];
}

/** 판정 결과: 들킴이면 행위자 id */
export type Judge = string | null;

/**
 * 돌아보기형(선배 오른쪽, 팀장 정면). calm → ready(토큰 대기) → tell(예고) → look(판정) → calm.
 * 페이크는 tell 뒤 look 없이 calm. 통화(팀장)는 calm에 safeSec 추가.
 */
export class GlanceActor {
  state: 'calm' | 'ready' | 'tell' | 'look' = 'calm';
  timer: number;
  tellAt = -1;
  /** 현재 예고·판정 상태 진행률 0~1(렌더용) */
  progress = 0;
  judged = false;
  caughtNow = false;
  private fake = false;
  private stateDur = 1;
  /** 통화 중 남은 시간(렌더용) */
  phoneLeft = 0;

  constructor(readonly p: GlanceParams, rng: Rng) {
    this.timer = rng.range(p.firstCalmMin, Math.max(p.firstCalmMin, p.calmMax));
  }

  step(c: ActorCtx): Judge {
    const p = this.p;
    this.timer -= c.dt;
    this.phoneLeft = Math.max(0, this.phoneLeft - c.dt);
    let judge: Judge = null;
    switch (this.state) {
      case 'calm':
        if (this.timer <= 0) this.state = 'ready';
        break;
      case 'ready':
        if (c.token.canTake(c.now)) {
          c.token.take(p.id);
          this.fake = c.fakeGate(p.id, p.fakeChance);
          this.state = 'tell'; this.timer = this.stateDur = p.tellSec; this.tellAt = c.now;
          c.out.push({ t: c.now, type: 'tell', actor: p.id, dir: p.dir, cue: p.tellCue });
        }
        break;
      case 'tell':
        if (this.timer <= 0) {
          if (this.fake) {
            c.out.push({ t: c.now, type: 'fake', actor: p.id });
            this.toCalm(c);
          } else {
            this.state = 'look'; this.timer = this.stateDur = p.lookSec; this.judged = false; this.caughtNow = false;
            c.out.push({ t: c.now, type: 'look', actor: p.id });
          }
        }
        break;
      case 'look':
        if (!this.judged && c.now - this.tellAt >= p.tellSec - 1e-9 && !c.camouflaged) {
          this.judged = true; this.caughtNow = true; judge = p.id;
        }
        if (this.timer <= 0) {
          if (!this.judged) c.out.push({ t: c.now, type: 'safe', actor: p.id });
          c.out.push({ t: c.now, type: 'leave', actor: p.id });
          this.toCalm(c);
        }
        break;
    }
    this.progress = this.state === 'tell' || this.state === 'look' ? Math.min(1, 1 - this.timer / this.stateDur) : 0;
    return judge;
  }

  private toCalm(c: ActorCtx): void {
    c.token.release(this.p.id, c.now);
    this.state = 'calm'; this.caughtNow = false;
    this.timer = c.rng.range(this.p.calmMin, this.p.calmMax);
    if (this.p.phoneChance > 0 && c.rng.chance(this.p.phoneChance)) {
      this.timer += this.p.phoneSafeSec; this.phoneLeft = this.p.phoneSafeSec;
      c.out.push({ t: c.now, type: 'phone', actor: this.p.id, cue: this.p.phoneCue });
    }
  }
}

/**
 * 접근형(본부장): 통로 끝 거리 1 → 내 자리 뒤 거리 0.
 * away → ready(토큰) → approach(발소리, 남은 25%에서 헛기침) → inspect(판정) → [scold] → leave → away
 * 지나감(페이크): 거리 0.35에서 되돌아감, 헛기침 없음(passHasCough=false). 판정 방향 뒤 → 예고 ≥ minWarnSec(0.8)
 */
export class DirectorActor {
  state: 'away' | 'ready' | 'approach' | 'inspect' | 'scold' | 'leave' = 'away';
  dist = 1.2;
  warnAt = -1;
  judged = false;
  private tIn = 0;
  private dur: number;
  private approachDur = 3;
  private isPass = false;
  private nextStep = 0;
  private coughed = false;

  constructor(readonly p: DirectorParams, rng: Rng) { this.dur = rng.range(p.firstIdleMin, Math.max(p.firstIdleMin, p.idleMax)); }

  /** 예고 중(가장자리 띠·발소리 대상) */
  get warning(): boolean { return this.state === 'approach' || this.state === 'inspect'; }
  get visible(): boolean { return this.state === 'approach' || this.state === 'inspect' || this.state === 'scold' || this.state === 'leave'; }

  step(c: ActorCtx): Judge {
    const p = this.p;
    this.tIn += c.dt;
    let judge: Judge = null;
    switch (this.state) {
      case 'away':
        if (this.tIn >= this.dur) this.state = 'ready';
        break;
      case 'ready':
        if (c.token.canTake(c.now)) {
          c.token.take(p.id);
          this.enter('approach');
          this.approachDur = c.rng.range(p.approachMin, p.approachMax);
          this.isPass = c.fakeGate(p.id, p.passChance);
          this.coughed = false; this.judged = false; this.warnAt = c.now; this.dist = 1; this.nextStep = 0;
          c.out.push({ t: c.now, type: 'tell', actor: p.id, dir: 'left', cue: p.tellCue });
        }
        break;
      case 'approach': {
        const k = Math.min(1, this.tIn / this.approachDur);
        this.dist = 1 - k;
        this.nextStep -= c.dt;
        if (this.nextStep <= 0) {
          c.out.push({ t: c.now, type: 'step', actor: p.id, dist: this.dist, cue: p.tellCue });
          this.nextStep = p.stepIntervalNear + (p.stepIntervalFar - p.stepIntervalNear) * this.dist;
        }
        if (this.isPass && this.dist <= 0.35) {
          c.out.push({ t: c.now, type: 'fake', actor: p.id });
          c.token.release(p.id, c.now);
          this.enter('leave'); this.dur = p.leaveSec * 0.65;
          break;
        }
        if (!this.isPass && !this.coughed && this.dist <= p.coughAtDist) {
          this.coughed = true;
          c.out.push({ t: c.now, type: 'final', actor: p.id, cue: p.finalCue });
        }
        if (k >= 1) {
          this.dist = 0;
          this.enter('inspect'); this.dur = p.inspectSec;
          c.out.push({ t: c.now, type: 'look', actor: p.id });
        }
        break;
      }
      case 'inspect':
        if (!this.judged && c.now - this.warnAt >= p.minWarnSec - 1e-9 && !c.camouflaged) {
          this.judged = true; judge = p.id;
          this.enter('scold'); this.dur = p.scoldSec;
          break;
        }
        if (this.tIn >= this.dur) {
          if (!this.judged) { this.judged = true; c.out.push({ t: c.now, type: 'safe', actor: p.id }); }
          this.toLeave(c);
        }
        break;
      case 'scold':
        if (this.tIn >= this.dur) this.toLeave(c);
        break;
      case 'leave': {
        const start = this.isPass ? 0.35 : 0;
        this.dist = start + (1.2 - start) * Math.min(1, this.tIn / this.dur);
        if (this.tIn >= this.dur) {
          this.enter('away'); this.dur = c.rng.range(p.idleMin, p.idleMax);
          this.dist = 1.2; this.warnAt = -1; this.isPass = false;
        }
        break;
      }
    }
    return judge;
  }

  private toLeave(c: ActorCtx): void {
    c.token.release(this.p.id, c.now);
    c.out.push({ t: c.now, type: 'leave', actor: this.p.id });
    this.enter('leave'); this.dur = this.p.leaveSec;
  }
  private enter(s: DirectorActor['state']): void { this.state = s; this.tIn = 0; }
}

/** 무해(동기): 왼쪽 통로를 찍찍 지나감. 판정 없음. 위협 토큰이 비어 있을 때만 출발(소리 겹침 줄임) */
export class NoiseActor {
  walking = false;
  dist = 1.2;
  private timer: number;
  private tIn = 0;
  private nextStep = 0;
  constructor(readonly p: NoiseParams, rng: Rng) { this.timer = rng.range(p.intervalMin * 0.5, p.intervalMax * 0.5); }

  step(c: ActorCtx): void {
    if (!this.walking) {
      this.timer -= c.dt;
      if (this.timer <= 0 && c.token.holder === null) {
        this.walking = true; this.tIn = 0; this.nextStep = 0;
        c.out.push({ t: c.now, type: 'tell', actor: this.p.id, dir: 'left', cue: this.p.tellCue });
      }
      return;
    }
    this.tIn += c.dt;
    const k = Math.min(1, this.tIn / this.p.passSec);
    this.dist = 0.3 + 0.7 * Math.abs(1 - 2 * k); // 1 → 0.3(내 자리 앞 통로) → 1
    this.nextStep -= c.dt;
    if (this.nextStep <= 0) { c.out.push({ t: c.now, type: 'step', actor: this.p.id, dist: this.dist, cue: this.p.tellCue }); this.nextStep = 0.3; }
    if (k >= 1) {
      this.walking = false; this.dist = 1.2;
      this.timer = c.rng.range(this.p.intervalMin, this.p.intervalMax);
      c.out.push({ t: c.now, type: 'leave', actor: this.p.id });
    }
  }
}
