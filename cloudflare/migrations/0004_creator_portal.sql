CREATE TABLE IF NOT EXISTS author_profiles (
  slug TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  interests TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  quote TEXT NOT NULL DEFAULT '',
  links_json TEXT NOT NULL DEFAULT '[]',
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_author_profiles_public
  ON author_profiles (published, display_name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS creator_submissions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('author', 'narrator', 'both')),
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  interests TEXT NOT NULL DEFAULT '',
  work_title TEXT NOT NULL DEFAULT '',
  sample_url TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  rights_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (rights_confirmed IN (0, 1)),
  profile_publication_consent INTEGER NOT NULL DEFAULT 0 CHECK (profile_publication_consent IN (0, 1)),
  voice_sample_consent INTEGER NOT NULL DEFAULT 0 CHECK (voice_sample_consent IN (0, 1)),
  privacy_consent INTEGER NOT NULL DEFAULT 0 CHECK (privacy_consent IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_creator_submissions_status_created
  ON creator_submissions (status, created_at DESC);

CREATE TABLE IF NOT EXISTS creator_submission_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_creator_submission_attempts_ip_time
  ON creator_submission_attempts (ip, attempted_at);
