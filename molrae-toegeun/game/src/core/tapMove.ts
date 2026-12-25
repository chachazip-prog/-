/**
 * T-428(REQ-053 ③, D-275) 위치 탭 → 자동 이동 규칙(rules.input.tapMove, design/req053-spec.md §3).
 * 데이터를 읽어 형을 맞추기만 한다. enabled가 아니면 null = 기존(패드·프로토) 동작. 렌더링 무관.
 */
export interface TapMoveDef {
  /** 못 가는 칸·사물 톡: 이 칸 수 안에서 갈 칸을 찾음 */
  readonly snapRadius: number;
  /** 그 안에 있으면 우선하는 칸(순서 = 같은 거리일 때 순위) */
  readonly snapPrefer: readonly string[];
  readonly releaseSnapMaxSec: number;
  readonly autoStartOnStop: readonly string[] | null;
  readonly blocked: { readonly waitSec: number; readonly autoRerouteExtraTiles: number; readonly leaveWaitWithDestIsMoving: boolean; readonly hintKey: string | null };
  readonly preview: { readonly sec: number; readonly riskTiles: boolean };
  /** 화면 아무 데나 톡 = 그 행동 */
  readonly focusTapAnywhere: readonly string[] | null;
  readonly freeze: { readonly confirmTaps: number; readonly withinSec: number; readonly hintKey: string | null };
  readonly contextSizePx: number;
  /** 종종걸음. enabled가 아니면 null */
  readonly dash: { readonly withinSec: number; readonly speedMul: number; readonly movingPerSecMul: number; readonly stopSlideSec: number } | null;
  readonly crackNearSelfTiles: number;
  readonly seatChip: boolean;
  readonly lureButton: boolean;
  readonly stringSwap: Readonly<Record<string, string>>;
  /** 봇 반응 시간(평균, 표준편차) */
  readonly bot: { readonly reactSec: readonly [number, number]; readonly fingerSec: number; readonly nextTapSec: readonly [number, number] };
}

type O = Readonly<Record<string, unknown>>;
const obj = (v: unknown): O => (v && typeof v === 'object' ? (v as O) : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' ? v : d);
const strs = (v: unknown): readonly string[] | null => (Array.isArray(v) ? v.map(String) : null);
const key = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const pair = (v: unknown, a: number, b: number): [number, number] => (Array.isArray(v) ? [num(v[0], a), num(v[1], b)] : [a, b]);

/** rules.input.tapMove → 규칙. 꺼져 있거나 없으면 null */
export function tapMoveOf(raw: unknown): TapMoveDef | null {
  const t = obj(raw);
  if (t['enabled'] !== true) return null;
  const b = obj(t['blocked']), pv = obj(t['pathPreview']), fz = obj(t['freezeMove']), d = obj(t['dash']), cr = obj(t['crackdown']), ps = obj(t['protoSeat']), bot = obj(t['bot']);
  return {
    snapRadius: num(t['snapRadius'], 2),
    snapPrefer: strs(t['snapPrefer']) ?? [],
    releaseSnapMaxSec: num(t['releaseSnapMaxSec'], 0.15),
    autoStartOnStop: strs(t['autoStartOnStop']),
    blocked: { waitSec: num(b['waitSec'], 0.5), autoRerouteExtraTiles: num(b['autoRerouteExtraTiles'], 0), leaveWaitWithDestIsMoving: b['leaveWaitWithDestIsMoving'] !== false, hintKey: key(b['hintKey']) },
    preview: { sec: num(pv['sec'], 0.6), riskTiles: pv['riskTiles'] === true },
    focusTapAnywhere: strs(t['focusTapAnywhere']),
    freeze: { confirmTaps: num(fz['confirmTaps'], 2), withinSec: num(fz['withinSec'], 0.6), hintKey: key(fz['hintKey']) },
    contextSizePx: num(obj(t['contextButton'])['sizePx'], 36),
    dash: d['enabled'] === true ? { withinSec: num(d['withinSec'], 0.35), speedMul: num(d['speedMul'], 1), movingPerSecMul: num(d['movingPerSecMul'], 1), stopSlideSec: num(d['stopSlideSec'], 0) } : null,
    crackNearSelfTiles: num(cr['tapNearSelfTiles'], 1),
    seatChip: ps['seatChip'] === true,
    lureButton: ps['lureButton'] === true,
    stringSwap: obj(t['stringSwap']) as Record<string, string>,
    bot: { reactSec: pair(bot['reactSec'], 0.38, 0.1), fingerSec: num(bot['fingerSec'], 0.05), nextTapSec: pair(bot['nextTapSec'], 0.45, 0.15) },
  };
}
