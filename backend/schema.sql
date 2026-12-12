-- Neon (Postgres). Tamper-evident log of every packet sent to Claude. Holds hashes, never packets or names.
create table if not exists claude_sent_log (
  id             bigserial primary key,
  at             timestamptz not null,
  scan_id        text not null,
  model          text not null,
  payload_sha256 char(64) not null,
  prev           char(64) not null,
  hash           char(64) not null unique
);
-- The Lambda role should get insert and select only, never update or delete.
