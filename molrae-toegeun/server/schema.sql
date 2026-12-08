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
