/**
 * T-423 시험판 플러그 자리(?proto=seat). 출시 빌드에서는 아무것도 등록되지 않아 시험판 코드가 번들에서 빠진다
 * (main.ts의 DEBUG_QUERY 분기에서만 등록). QA 헤드리스는 content/protoSeat.ts의 enableProtoSeat()를 부른다.
 * 등록이 없으면 buildDay·DaySim·GameScene 모두 기존 판과 같다.
 */
import type { MoreDef, MoreHost, MoreRun } from './moreProto';
import type { SeatHost, SeatProto, SeatProtoDef } from './seatProto';

export interface ProtoHooks {
  /** 그날 시험판 규칙(꺼짐·대상 아닌 날 = null) */
  seatDef?: (tables: Readonly<Record<string, unknown>>, day: number) => SeatProtoDef | null;
  /** 규칙 실행기 */
  seatMake?: (def: SeatProtoDef, host: SeatHost) => SeatProto;
  /** 씬 표시(Phaser 객체, 타입은 씬 쪽에서 좁힘) */
  seatFx?: (...a: never[]) => unknown;
  /** T-441 재도전 시험판(?proto=retry). (일차, 바로 다시로 시작했는가) → 씬 도우미 또는 null */
  retry?: (...a: never[]) => unknown;
  /** T-443 '한 건만 더' 시험판(?proto=more) */
  moreDef?: (tables: Readonly<Record<string, unknown>>, day: number) => MoreDef | null;
  moreMake?: (def: MoreDef, host: MoreHost) => MoreRun;
  moreFx?: (...a: never[]) => unknown;
  /** T-445 '지금 할 일' 한 줄 */
  guideFx?: (...a: never[]) => unknown;
  /** T-445 '쉬운 판' 시험판(?proto=simple): 그날 표 바꿔치기(대상 아닌 날 = null) */
  dayTables?: (tables: Readonly<Record<string, unknown>>, day: number) => Readonly<Record<string, unknown>> | null;
}

export const protoHooks: ProtoHooks = {};
