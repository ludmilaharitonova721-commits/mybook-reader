-- Multi-author accounts, public author profiles, likes and comments.
-- Additive migration: existing publications and owner authentication remain intact.

CREATE TABLE IF NOT EXISTS authors (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL DEFAULT 310000,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_authors_public ON authors(status, created_at DESC);

ALTER TABLE publications ADD COLUMN author_id TEXT;

CREATE INDEX IF NOT EXISTS idx_publications_author_public
  ON publications(author_id, published, status, created_at DESC);

CREATE TABLE IF NOT EXISTS publication_likes (
  id TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(publication_id, author_id),
  FOREIGN KEY(publication_id) REFERENCES publications(id) ON DELETE CASCADE,
  FOREIGN KEY(author_id) REFERENCES authors(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_publication_likes_publication
  ON publication_likes(publication_id, created_at DESC);

CREATE TABLE IF NOT EXISTS publication_comments (
  id TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  created_at TEXT NOT NULL,
  FOREIGN KEY(publication_id) REFERENCES publications(id) ON DELETE CASCADE,
  FOREIGN KEY(author_id) REFERENCES authors(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_publication_comments_public
  ON publication_comments(publication_id, status, created_at DESC);
