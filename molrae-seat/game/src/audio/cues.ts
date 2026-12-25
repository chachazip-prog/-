/**
 * 사운드 큐 → 효과음 파일 키 매핑(S-D-002). 게임 코드는 큐 키만 쓴다.
 * 왼쪽 묶음 = design/proto-data.json cues 키(예고음). 지금은 몰래퇴근 효과음(코드 합성 오리지널)을 임시 재사용하며,
 * B안 전용 예고음이 나오면 이 표의 파일 키만 바꾸면 된다(예고음 목록 = WARN_CUES).
 */
export const CUES = {
  // --- 예고음(proto-data cues, 교체 대상) ---
  step_shoe: 'sfx_footsteps_1',     // 본부장 구두 발소리(루프, 거리·방향 패닝)
  step_slipper: 'sfx_tap',          // 동기 슬리퍼(무해). 임시로 탭 소리 반복
  cough: 'sfx_cough',               // 본부장 헛기침(진짜 신호)
  chair_creak: 'sfx_chair_creak',   // 팀장 일어남(정면) · 질주 중 동료 돌아보기
  chair_roll: 'sfx_chair_push',     // 선배 의자 굴림(오른쪽)
  phone_ring: 'sfx_pop',            // 팀장 통화(기회). 임시
  chime_18: 'sfx_elevator_ding',    // 18시 종. 임시
  // --- 일반 효과음 ---
  turn: 'sfx_look_swish',
  caught: 'sfx_caught',             // 들킴(강한 자극은 판당 1회만: 실패 순간 소리 강조)
  spotted: 'sfx_gasp',
  safe: 'sfx_safe',
  escaped: 'sfx_clockout_fanfare',
  fail: 'sfx_hey',
} as const;
export type CueKey = keyof typeof CUES;

export const WARN_CUES: readonly CueKey[] = ['step_shoe', 'step_slipper', 'cough', 'chair_creak', 'chair_roll', 'phone_ring', 'chime_18'];
export const isCue = (k: string): k is CueKey => k in CUES;

/** 번들된 효과음 파일 URL(assets/audio/sfx/*.mp3) */
const files = import.meta.glob('../../assets/audio/sfx/*.mp3', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const SFX_URLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(files).map(([p, url]) => [p.slice(p.lastIndexOf('/') + 1, -4), url]),
);
