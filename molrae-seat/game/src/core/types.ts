/** 코어 공용 타입(렌더링과 분리된 순수 TS) */
export type View = 'left' | 'front' | 'right';
export const VIEW_YAW: Readonly<Record<View, number>> = { left: -1, front: 0, right: 1 };
/** 소리 방향(뒤 = 볼 수 없는 방향) */
export type Dir = View | 'back';

/**
 * 코어가 내보내는 사건. 렌더·오디오는 이것만 보고 연출한다.
 * cue = proto-data cues 키(step_shoe 등). 실제 효과음 파일 매핑은 audio/cues.ts
 */
export type SimEvent =
  | { t: number; type: 'turn'; view: View }
  | { t: number; type: 'tell'; actor: string; dir: Dir; cue: string }   // 첫 예고(소리 + 가장자리 띠 + 자막 같은 프레임)
  | { t: number; type: 'step'; actor: string; dist: number; cue: string }
  | { t: number; type: 'final'; actor: string; cue: string }            // 본부장 헛기침(진짜 신호)
  | { t: number; type: 'look'; actor: string }                          // 판정 창 시작
  | { t: number; type: 'caught'; actor: string; warnLead: number; view: View; add: number }
  | { t: number; type: 'safe'; actor: string }
  | { t: number; type: 'fake'; actor: string }
  | { t: number; type: 'leave'; actor: string }
  | { t: number; type: 'phone'; actor: string; cue: string }
  | { t: number; type: 'desk_end'; reason: 'time' | 'suspicion' }
  | { t: number; type: 'watch_warn'; id: number }
  | { t: number; type: 'watch_look'; id: number }
  | { t: number; type: 'watch_calm'; id: number }
  | { t: number; type: 'spotted'; id: number; warnLead: number }
  | { t: number; type: 'run_end'; outcome: Outcome };

export type Outcome = 'escaped' | 'overtime_desk' | 'caught_run' | 'timeout_run';

export interface Input {
  /** 이번 틱에 바라볼 방향 지시(없으면 유지) */
  look?: View;
  /** 질주 중 누르고 있음 = 멈춤·위장(run.control = hold, S-D-003) */
  hold?: boolean;
}
