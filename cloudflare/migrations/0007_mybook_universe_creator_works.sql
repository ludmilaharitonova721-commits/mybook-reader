-- Author-owned works and reader comments for MyBook Universe.
-- Numbered 0007 because 0006 is already used by translation rate limiting on current main.
-- Owner identity remains secret-backed ("owner") and is intentionally not a users FK.
CREATE TABLE IF NOT EXISTS creator_works (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  author_slug TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('book','post','audio')),
  title TEXT NOT NULL,
  author_name TEXT NOT NULL,
  genre TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  object_key TEXT NOT NULL DEFAULT '',
  cover_key TEXT NOT NULL DEFAULT '',
  file_bucket TEXT NOT NULL DEFAULT 'library' CHECK (file_bucket IN ('library','audio')),
  file_name TEXT NOT NULL DEFAULT '',
  content_type TEXT NOT NULL DEFAULT '',
  file_format TEXT NOT NULL DEFAULT '',
  rights_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (rights_confirmed IN (0,1)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','published')),
  views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_creator_works_status_updated ON creator_works(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_works_owner_updated ON creator_works(owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_works_author_slug ON creator_works(author_slug, status);

CREATE TABLE IF NOT EXISTS creator_work_comments (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL REFERENCES creator_works(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_creator_work_comments_work_created
  ON creator_work_comments(work_id, created_at ASC);
