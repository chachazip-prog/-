/** 코어 공용 타입(렌더링과 분리된 순수 TS) */
export type View = 'left' | 'front' | 'right';
export const VIEW_YAW: Readonly<Record<View, number>> = { left: -1, front: 0, right: 1 };

/** 코어가 내보내는 사건. 렌더·오디오는 이것만 보고 연출한다(cue 키 → 효과음 매핑은 audio/cues.ts) */
export type SimEvent =
  | { t: number; type: 'turn'; view: View }
  | { t: number; type: 'boss_warn' }                       // 첫 예고(발소리 시작 + 가장자리 표시)
  | { t: number; type: 'boss_step'; dist: number }
  | { t: number; type: 'boss_cough'; dist: number }
  | { t: number; type: 'boss_inspect' }
  | { t: number; type: 'boss_pass' }
  | { t: number; type: 'caught'; warnLead: number; view: View }
  | { t: number; type: 'safe' }
  | { t: number; type: 'boss_leave' }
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
  /** 질주 중 누르고 있음 = 멈춤·숨기 */
  hold?: boolean;
}
