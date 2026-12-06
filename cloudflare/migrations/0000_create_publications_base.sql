-- Empty preview D1 bootstrap. Production already has these tables.
-- CREATE IF NOT EXISTS keeps this safe for an existing database.
CREATE TABLE IF NOT EXISTS publications (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Статьи',
  cover_url TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT 'Автор',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  views INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_publications_published_created
  ON publications (published, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publications_updated
  ON publications (updated_at DESC);

CREATE TABLE IF NOT EXISTS auth_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_auth_attempts_ip_time
  ON auth_attempts (ip, attempted_at);
