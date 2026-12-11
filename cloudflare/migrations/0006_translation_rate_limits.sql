-- Rate limiting for document translation requests through the public Worker proxy.
CREATE TABLE IF NOT EXISTS translation_rate_limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_translation_rate_limits_ip_time
  ON translation_rate_limits (ip, attempted_at);
