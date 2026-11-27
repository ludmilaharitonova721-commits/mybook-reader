-- My Book Reader publications API migration
-- Run once in the my-book-reader-publications D1 database.
-- This migration preserves every existing publication and its current values.

ALTER TABLE publications ADD COLUMN subcategory TEXT NOT NULL DEFAULT '';
ALTER TABLE publications ADD COLUMN author_signature TEXT NOT NULL DEFAULT '';
ALTER TABLE publications ADD COLUMN seo_title TEXT NOT NULL DEFAULT '';
ALTER TABLE publications ADD COLUMN meta_description TEXT NOT NULL DEFAULT '';
ALTER TABLE publications ADD COLUMN status TEXT NOT NULL DEFAULT 'draft'
  CHECK (status IN ('draft', 'pending', 'published'));

UPDATE publications
SET status = CASE WHEN published = 1 THEN 'published' ELSE 'draft' END,
    seo_title = CASE WHEN seo_title = '' THEN title ELSE seo_title END,
    meta_description = CASE WHEN meta_description = '' THEN excerpt ELSE meta_description END;

CREATE INDEX IF NOT EXISTS idx_publications_public
ON publications (published, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_publications_status_updated
ON publications (status, updated_at DESC);
