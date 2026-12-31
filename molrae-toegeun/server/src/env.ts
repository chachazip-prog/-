/**
 * 몰래퇴근 서버(B안, D-182) 실행 환경. Cloudflare Workers 타입 패키지 없이 쓰는 최소 인터페이스.
 * D1·KV의 실제 API 중 이 코드가 쓰는 부분만 선언한다(테스트는 tests/fakes.ts가 같은 모양을 구현).
 */

export interface D1Result<T = Record<string, unknown>> { results: T[]; meta: { changes: number } }

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(stmts: D1PreparedStatement[]): Promise<D1Result[]>;
}

export interface KVNamespace {
  get(key: string): Promise<string | null>;
  /** T-271 오늘의 변형(cron 하루 1회만 씀) */
  put(key: string, value: string): Promise<void>;
}

/** mTLS 인증서 바인딩(wrangler.toml `mtls_certificates`). 인증서가 붙은 fetch */
export interface MtlsFetcher { fetch(input: string, init?: RequestInit): Promise<Response> }

export interface Env {
  DB: D1Database;
  CONFIG: KVNamespace;
  /** 토스 파트너 API용 클라이언트 인증서. 없으면 MODE=toss일 때 해당 기능은 503 */
  TOSS_MTLS?: MtlsFetcher;
  /** 'mock'(인증서 없이 개발) | 'toss'(실서비스). 기본 mock */
  MODE?: string;
  /** 세션 토큰 서명 비밀값(wrangler secret) */
  SESSION_SECRET?: string;
  /** 사용자 키를 서버 내부 id로 바꿀 때 섞는 비밀값(wrangler secret). 원래 키는 저장하지 않는다 */
  USER_PEPPER?: string;
  /** 쉼표 구분 허용 Origin. 비면 mock 모드에서만 전부 허용 */
  ALLOWED_ORIGINS?: string;
  /** '1'이면 모든 기능 일시 중지(503 paused) */
  PAUSED?: string;
  DAILY_WRITE_BUDGET?: string;
  MAX_SAVE_BYTES?: string;
  SESSION_TTL_SEC?: string;
  INVITE_CREATE_PER_DAY?: string;
  INVITE_MAX_ACCEPTS?: string;
  INVITE_TTL_DAYS?: string;
  SAVE_TTL_DAYS?: string;
  /** 주문 기록 보관 일수(기본 1827 = 5년, D-185) */
  ORDER_RETAIN_DAYS?: string;
  CONFIG_CACHE_SEC?: string;
  // ── T-242 서버 소셜 ──
  /** 소셜 쓰기 컷오프(하루 쓰기 예산 대비 비율, 기본 0.6) */
  SOCIAL_WRITE_CUTOFF?: string;
  /** 도전장 보관 일수(기본 30) / 하루 생성 상한(기본 5) */
  GHOST_TTL_DAYS?: string;
  GHOST_CREATE_PER_DAY?: string;
  /** 쪽지 보관 일수(기본 14) / 하루 장수(기본 2) / 층당 저장 상한(기본 60) / 하루 '도움됐어요' 상한(기본 10) */
  NOTE_TTL_DAYS?: string;
  NOTE_PER_DAY?: string;
  NOTE_FLOOR_MAX?: string;
  NOTE_VOTES_PER_DAY?: string;
  /** 동기화 최소 간격(초, 가명 id·IP 단위 메모리 레이트리밋. 기본 900 — 사양 15분, 기기 규칙과 동일) */
  SOCIAL_SYNC_MIN_SEC?: string;
  /** 소셜 조회 엣지 캐시(초, 기본 300) */
  SOCIAL_CACHE_SEC?: string;
  // ── T-274 ①고스트 레이스 ──
  /** 레이스 올리기 컷오프(하루 쓰기 예산 대비, 기본 0.5 — 소셜 0.6보다 먼저 멈춤, D-207 멈춤 순서 1번) */
  RACE_WRITE_CUTOFF?: string;
  /** 하루 올리기 횟수(기본 3) / 상위 조회 개수(기본 10) / 친구 개수(기본 5) / 보관 일수(기본 2) */
  RACE_PUT_PER_DAY?: string;
  RACE_TOP_N?: string;
  RACE_FRIENDS_MAX?: string;
  RACE_RETENTION_DAYS?: string;
  /** 형식 검사: 시간 범위(초, 기본 20~120)·순간이동 기록 상한(기본 8) */
  RACE_TIME_MIN_SEC?: string;
  RACE_TIME_MAX_SEC?: string;
  RACE_MAX_ESCAPES?: string;
  // ── T-278 ④주간 리그 ──
  /** 리그 점수·배정 컷오프(하루 쓰기 예산 대비, 기본 0.55 — 레이스 0.5 다음, 소셜 0.6 앞, D-207) */
  LEAGUE_WRITE_CUTOFF?: string;
  /** 그룹 인원(기본 30) / 하루 점수 상한(15) / 주 상한(105) / 하루 갱신 횟수(2) / 직급대 수(3) — live.json league와 같은 값 */
  LEAGUE_GROUP_SIZE?: string;
  LEAGUE_DAILY_MAX?: string;
  LEAGUE_WEEKLY_MAX?: string;
  LEAGUE_PUTS_PER_DAY?: string;
  LEAGUE_BRACKETS?: string;
  TOSS_API_BASE?: string;
  TOSS_ANON_VERIFY_PATH?: string;
  TOSS_ORDER_STATUS_PATH?: string;
}

/** 숫자 환경 변수(없거나 잘못되면 기본값) */
export function num(v: string | undefined, def: number): number {
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : def;
}

export const isMock = (env: Env): boolean => (env.MODE ?? 'mock') !== 'toss';
