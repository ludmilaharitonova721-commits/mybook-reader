-- Live, privacy-aware author reading journal.
-- Requires 0005_reader_accounts.sql to have been applied first.

CREATE TABLE IF NOT EXISTS author_content (
  item_type TEXT NOT NULL CHECK (item_type IN ('book', 'publication')),
  item_id TEXT NOT NULL,
  author_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  linked_at TEXT NOT NULL,
  PRIMARY KEY (item_type, item_id),
  UNIQUE (author_user_id, item_type, item_id)
);
CREATE INDEX IF NOT EXISTS idx_author_content_owner ON author_content (author_user_id, item_type, item_id);

CREATE TABLE IF NOT EXISTS reader_privacy (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  show_nickname_in_journal INTEGER NOT NULL DEFAULT 0 CHECK (show_nickname_in_journal IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reading_events (
  id TEXT PRIMARY KEY,
  item_type TEXT NOT NULL CHECK (item_type IN ('book', 'publication')),
  item_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('open', 'start', 'progress', 'complete')),
  reader_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  visitor_key_hash TEXT NOT NULL,
  source_host TEXT NOT NULL DEFAULT 'не определен',
  occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reading_events_item_time ON reading_events (item_type, item_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_reading_events_visitor_time ON reading_events (visitor_key_hash, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_reading_events_reader_time ON reading_events (reader_user_id, occurred_at DESC);
