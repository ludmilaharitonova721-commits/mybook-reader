# My Book Reader — Audiobooks

## What is included

- Public audiobook catalogue with search and genre filters.
- Audiobook detail view with chapter list and an HTML audio player.
- Local listening-position memory in the current browser.
- Owner-only audiobook creation using the existing `/api/auth/login` session.
- Chapter upload to a private Cloudflare R2 bucket or a direct HTTPS audio URL.
- Public audio streaming through the Worker, including HTTP byte ranges for seeking.
- Publication is gated by an explicit rights-confirmation checkbox.

## Cloudflare resources

The existing D1 database is reused for audiobook metadata only:

- D1 binding: `DB`
- Database: `my-book-reader-publications`
- R2 binding: `AUDIO_BUCKET`
- R2 bucket: `my-book-reader-audio`

Audio binaries are never stored in D1. The R2 bucket remains private; listeners receive audio through the Worker route, which checks that the book is published and that rights were confirmed.

## Provision and deploy

A manual GitHub Actions workflow named **Provision and deploy Audiobooks API** performs these steps:

1. Applies the additive migration `cloudflare/migrations/0002_audiobooks.sql` to the existing D1 database.
2. Creates the R2 bucket `my-book-reader-audio`.
3. Deploys the root Worker from `cloudflare/worker.js` using `wrangler.toml`.

It requires the repository Actions secret `CLOUDFLARE_API_TOKEN` and variable `CLOUDFLARE_ACCOUNT_ID`. The Cloudflare token must be allowed to edit Workers, D1 databases and R2 buckets. Existing Worker secrets `ADMIN_PASSWORD` and `SESSION_SECRET` are reused; do not add them to GitHub or source code.

Run the workflow once after merging the feature. If the bucket already exists, the create step may report that; check the log and continue by confirming the binding is attached before deployment. The migration uses `CREATE TABLE IF NOT EXISTS` and can safely be re-run.

## Upload and formats

Each uploaded chapter is limited to 95 MB. Supported audio MIME types: MP3, M4A/MP4, AAC, OGG/Opus, WAV, WEBM and FLAC. Upload chapters separately rather than combining a long book into one large file. Direct external chapter links must use HTTPS and should point to an audio file or an authorized streaming endpoint that supports browser playback.

## API

- `GET /api/audiobooks` — published catalogue.
- `GET /api/audiobooks/:id` — book details and chapter list.
- `POST /api/admin/audiobooks` — create a book (owner bearer token required).
- `POST /api/admin/audiobooks/:id/chapters` — add an uploaded file or HTTPS chapter URL (owner bearer token required).
- `GET /api/audio/:bookId/:chapterId` — stream an uploaded chapter; supports byte ranges for seeking.

Only HTTPS external links are accepted. The owner must confirm they have the right to distribute the audio and cover. This confirmation is an editorial safeguard, not a legal determination.
