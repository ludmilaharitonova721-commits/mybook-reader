-- Shared MyBook Universe creator content and comments.
CREATE TABLE IF NOT EXISTS creator_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'author' CHECK (role IN ('author')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS creator_works (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('book','post','audio')),
  title TEXT NOT NULL,
  author_name TEXT NOT NULL,
  genre TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  file_key TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  cover_key TEXT NOT NULL DEFAULT '',
  is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES creator_accounts(id)
);

CREATE INDEX IF NOT EXISTS idx_creator_works_public_updated
  ON creator_works (is_public, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_works_owner_updated
  ON creator_works (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS creator_comments (
  id TEXT PRIMARY KEY,
  work_id TEXT NOT NULL,
  author_id TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (work_id) REFERENCES creator_works(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_creator_comments_work_created
  ON creator_comments (work_id, created_at ASC);
