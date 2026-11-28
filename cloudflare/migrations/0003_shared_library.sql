CREATE TABLE IF NOT EXISTS library_books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT 'Разное',
  description TEXT NOT NULL DEFAULT '',
  publisher TEXT NOT NULL DEFAULT '',
  publication_year INTEGER,
  isbn TEXT NOT NULL DEFAULT '',
  page_count INTEGER,
  language TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0,
  char_count INTEGER NOT NULL DEFAULT 0,
  reading_minutes INTEGER NOT NULL DEFAULT 0,
  cover_url TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  object_key TEXT NOT NULL DEFAULT '',
  content_type TEXT NOT NULL DEFAULT '',
  file_format TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  text_content TEXT NOT NULL DEFAULT '',
  rights_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (rights_confirmed IN (0, 1)),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  rating_sum INTEGER NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_library_books_public
  ON library_books (published, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_books_author
  ON library_books (author COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_library_books_title
  ON library_books (title COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_library_books_genre
  ON library_books (genre COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS library_book_ratings (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  visitor_key TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (book_id, visitor_key),
  FOREIGN KEY (book_id) REFERENCES library_books(id) ON DELETE CASCADE
);
