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
