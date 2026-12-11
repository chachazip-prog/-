-- 몰래퇴근 서버 D1 스키마(B안, D-182). 개인정보 최소: 토스 키 원문 없음, 내부 id = HMAC(pepper, 키) 앞 32자.
-- 적용: npx wrangler d1 execute molrae-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS saves (
  user_id    TEXT PRIMARY KEY,
  score      INTEGER NOT NULL,          -- 진행 점수(클라이언트 계산, 큰 쪽이 이김)
  body       TEXT NOT NULL,             -- 진행·가방·칭호 JSON(회사 이름·동료 코드 제외)
  rev        INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL           -- 초(UTC)
);

CREATE TABLE IF NOT EXISTS orders (
  order_id   TEXT PRIMARY KEY,          -- 같은 주문은 한 번만(멱등)
  user_id    TEXT,                      -- 삭제 요청 시 NULL(주문 기록만 남김), 5년 지나면 cron 삭제
  sku        TEXT NOT NULL,
  status     TEXT NOT NULL,             -- COMPLETED | REFUNDED
  claimed_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);

CREATE TABLE IF NOT EXISTS invites (
  token      TEXT PRIMARY KEY,          -- 숫자 10자리(링크에 실림, 사람 식별 정보 없음)
  inviter_id TEXT NOT NULL,
  look       INTEGER NOT NULL,
  nick       INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS invites_inviter ON invites(inviter_id, created_at);

CREATE TABLE IF NOT EXISTS invite_pairs (
  token      TEXT NOT NULL,
  invitee_id TEXT NOT NULL,
  look       INTEGER,                   -- 받은 사람의 동료 코드(없으면 NULL)
  nick       INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (token, invitee_id)
);
CREATE INDEX IF NOT EXISTS pairs_created ON invite_pairs(created_at);

CREATE TABLE IF NOT EXISTS usage (
  day    TEXT PRIMARY KEY,              -- YYYY-MM-DD(UTC)
  writes INTEGER NOT NULL
);

-- ── T-242(REQ-039, D-197·D-198) 서버 소셜: 고스트 도전장·사무실 쪽지·전국 칼퇴 카운터 ──
-- 모든 user_id·owner_id = 가명 id(HMAC). 다른 이용자에게 내려주는 응답에는 넣지 않는다. 보상 관련 열 없음.

CREATE TABLE IF NOT EXISTS ghosts (
  id          TEXT PRIMARY KEY,         -- 무작위 8자(base32 소문자, 링크에 실림. 사람 식별 정보 없음)
  owner_id    TEXT NOT NULL,
  floor_key   TEXT NOT NULL,            -- d{day}-g{gen}-{hash8}
  day         INTEGER NOT NULL,
  time_ds     INTEGER NOT NULL,         -- 판 시간(0.1초)
  boost       INTEGER NOT NULL,         -- 아이템·동료 사용(0/1, 표시용)
  look        INTEGER NOT NULL,         -- 보낸 사람 모습 번호(프리셋)
  nick        INTEGER NOT NULL,         -- 보낸 사람 프리셋 별명 번호
  path        TEXT NOT NULL,            -- 위치 기록(base64)
  react_count INTEGER NOT NULL DEFAULT 0, -- 받은 회신 수(50개 넘는 회신은 내용 없는 행 react='_'로 중복만 막고 수만 셈)
  created_at  INTEGER NOT NULL,
  lend        INTEGER NOT NULL DEFAULT 0 -- T-282 ③'고자질 동료로 빌려주기' 동의(0/1, 기본 꺼짐). 이미 만든 DB는 아래 ALTER 1회
);
-- 기존 DB 마이그레이션(T-282, 배포 전이라 보통 불필요): ALTER TABLE ghosts ADD COLUMN lend INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS ghosts_owner ON ghosts(owner_id, created_at);
CREATE INDEX IF NOT EXISTS ghosts_created ON ghosts(created_at);

CREATE TABLE IF NOT EXISTS ghost_reacts (
  ghost_id   TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  react      TEXT NOT NULL,             -- 정해진 한마디 id(자유 입력 없음)
  success    INTEGER NOT NULL,          -- 도전 성공(0/1)
  look       INTEGER NOT NULL,          -- 회신한 사람 모습·별명 번호(프리셋)
  nick       INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (ghost_id, user_id)       -- 도전장 1개에 1회
);
CREATE INDEX IF NOT EXISTS reacts_created ON ghost_reacts(created_at);
CREATE INDEX IF NOT EXISTS reacts_user ON ghost_reacts(user_id);

CREATE TABLE IF NOT EXISTS notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  floor_key  TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  x          INTEGER NOT NULL,
  y          INTEGER NOT NULL,
  phrase     TEXT NOT NULL,             -- 정해진 문구 id(자유 입력 없음)
  helpful    INTEGER NOT NULL DEFAULT 0,
  puts       INTEGER NOT NULL DEFAULT 1, -- 오늘 이 행에 붙인 횟수(교체도 하루 횟수 소모, 추가 쓰기 없이 셈)
  created_at INTEGER NOT NULL,
  UNIQUE (floor_key, user_id)           -- 한 층 1장(다시 붙이면 교체)
);
CREATE INDEX IF NOT EXISTS notes_floor ON notes(floor_key, helpful, created_at);
CREATE INDEX IF NOT EXISTS notes_user ON notes(user_id, created_at);
CREATE INDEX IF NOT EXISTS notes_created ON notes(created_at);

CREATE TABLE IF NOT EXISTS note_votes (
  note_id    INTEGER NOT NULL,
  user_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,          -- 하루 '도움됐어요' 상한 계산용
  PRIMARY KEY (note_id, user_id)
);
CREATE INDEX IF NOT EXISTS votes_user ON note_votes(user_id, created_at);

CREATE TABLE IF NOT EXISTS kaltoe_daily (
  day    TEXT PRIMARY KEY,              -- YYYY-MM-DD(KST). 합계만, 개인과 연결 없음
  count  INTEGER NOT NULL,
  caught INTEGER NOT NULL DEFAULT 0     -- T-271 ②감사: 적발 판 합계(기록 판만). 이미 만든 DB는 아래 ALTER 1회
);
-- 기존 DB 마이그레이션(T-271, 배포 전이라 보통 불필요): ALTER TABLE kaltoe_daily ADD COLUMN caught INTEGER NOT NULL DEFAULT 0;

-- ── T-274(REQ-040 2단계, D-206·D-207) ①오늘의 사무실 고스트 레이스 ──
-- 보관 2일(어제·오늘 KST, 일일 cron 삭제). 삭제 요청 시 내 행 삭제. 응답에는 user_id를 넣지 않는다. 보상 관련 열 없음.
CREATE TABLE IF NOT EXISTS race_runs (
  ymd        TEXT NOT NULL,             -- KST YYYYMMDD
  user_id    TEXT NOT NULL,             -- 가명 id
  floor_key  TEXT NOT NULL,             -- r{ymd}-g{gen}-{hash8}(생성기 버전이 바뀌면 고스트가 자연히 분리)
  time_ds    INTEGER NOT NULL,          -- 판 시간(0.1초), 오늘 내 최고
  look       INTEGER NOT NULL,          -- 프리셋 모습·별명 번호
  nick       INTEGER NOT NULL,
  path       TEXT NOT NULL,             -- 위치 기록(base64, 도전장과 같은 형식)
  puts       INTEGER NOT NULL DEFAULT 1, -- 오늘 올린 횟수(하루 3번, 추가 쓰기 없이 셈)
  created_at INTEGER NOT NULL,
  PRIMARY KEY (ymd, user_id)
);
CREATE INDEX IF NOT EXISTS race_top ON race_runs(ymd, floor_key, time_ds);
CREATE INDEX IF NOT EXISTS race_user ON race_runs(user_id);

-- ── T-278(REQ-040 4단계, D-206·D-207) ④주간 리그 ──
-- 보관 2주(이번 주·지난주, 일일 cron 삭제). 삭제 요청 시 내 행 삭제. 응답에는 user_id를 넣지 않는다(그룹 안 자리 번호 slot으로 내 줄을 찾음). 보상 관련 열 없음.
CREATE TABLE IF NOT EXISTS league_members (
  week       TEXT NOT NULL,             -- w{yyyy}{ww}(KST 월요일 0시 경계 ISO 주)
  user_id    TEXT NOT NULL,             -- 가명 id
  bracket    INTEGER NOT NULL,          -- 직급대 0 인턴·사원 / 1 대리·과장 / 2 차장 이상
  group_no   INTEGER NOT NULL,
  slot       INTEGER NOT NULL,          -- 그룹 안 자리(0~29, 배정 순서)
  look       INTEGER NOT NULL,          -- 프리셋 모습·별명 번호
  nick       INTEGER NOT NULL,
  score      INTEGER NOT NULL DEFAULT 0, -- 이번 주 별 합(하루 ≤ 15, 주 ≤ 105)
  day_ymd    TEXT NOT NULL DEFAULT '',  -- 마지막 점수 날(KST YYYYMMDD)
  day_score  INTEGER NOT NULL DEFAULT 0, -- 그날 센 점수(하루 상위 5판 합)
  day_puts   INTEGER NOT NULL DEFAULT 0, -- 그날 갱신 횟수(하루 2번, 추가 쓰기 없이 셈)
  days_mask  INTEGER NOT NULL DEFAULT 0, -- 7비트 출근 요일(월 = 1)
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (week, user_id)
);
CREATE INDEX IF NOT EXISTS league_group ON league_members(week, bracket, group_no);
CREATE INDEX IF NOT EXISTS league_user ON league_members(user_id);

CREATE TABLE IF NOT EXISTS league_seq (
  week    TEXT NOT NULL,
  bracket INTEGER NOT NULL,
  next    INTEGER NOT NULL,             -- 이번 주 이 직급대에 배정된 사람 수
  PRIMARY KEY (week, bracket)
);
