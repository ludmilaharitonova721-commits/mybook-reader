# My Book Reader — Cloudflare Publications API

This folder contains the first server API implementation for the Publications section.

## Files

- `worker.js` — Cloudflare Worker source.
- `migrations/0001_publications_api.sql` — one-time, non-destructive D1 schema migration.

## Important: deployment is intentionally manual

The source is committed to the feature branch `feature/server-publications-api`. The D1 migration was applied manually to the production database, but the Worker source still needs to be deployed and its live routes verified. Keep the feature branch separate from `main` until those checks pass.

## 1. Back up and migrate D1

Cloudflare Dashboard → D1 SQL database `my-book-reader-publications` → Export/backup the database first.

Open the D1 Console and run the complete contents of `migrations/0001_publications_api.sql` exactly once. It adds optional editorial fields and a constrained `status` column, backfills existing rows from the current `published` flag, and adds indexes. It does not drop or replace existing tables or rows.

Do not run this migration a second time: SQLite does not support `ADD COLUMN IF NOT EXISTS` in all D1 environments.

## 2. Worker bindings and secrets

Keep the existing D1 binding:

- Binding type: D1 database
- Variable name: `DB`
- Database: `my-book-reader-publications`

Add these Worker **Secrets** (not plain text variables):

- `ADMIN_PASSWORD` — a new, strong, unique password for the publications owner login.
- `SESSION_SECRET` — a separate random secret of at least 32 random bytes.

Never put either value in GitHub, the frontend bundle, a public issue, or this chat. The Worker signs an 8-hour bearer session token with `SESSION_SECRET`.

The allowed website origin is currently fixed to:

`https://ludmilaharitonova721-commits.github.io`

If the Pages site moves to another origin, update `ALLOWED_ORIGIN` in `worker.js` and redeploy.

## 3. Routes

- `GET /` or `GET /health` — health check.
- `POST /api/auth/login` — JSON body `{"password":"..."}`; returns a short-lived token.
- `GET /api/publications` — published articles only.
- `GET /api/publications/:id` — one published article and increments its view count.
- `GET /api/admin/publications` — all records; requires `Authorization: Bearer <token>`.
- `POST /api/admin/publications` — create; requires bearer token.
- `PATCH /api/publications/:id` — update fields/status; requires bearer token.
- `DELETE /api/publications/:id` — delete; requires bearer token.

Allowed statuses: `draft`, `pending`, `published`. The Worker keeps the legacy `published` integer synchronized with `status`.

## 4. Cover images

For now `coverUrl` must be an HTTPS URL. The existing browser editor can store uploaded images as data URLs in localStorage; those data URLs must not be sent to D1. A later R2 integration should upload image files and save the resulting public/controlled HTTPS URL.

## 5. Frontend integration

The `list_publication/page.tsx` branch now calls the API for public listing, author login, admin listing, create/update/delete, and view counts. The author token is held in `sessionStorage` for the browser session. Local browser items remain as an offline fallback/backup and are not automatically migrated to the server. Only authenticated author changes are sent to D1. Do not expose the owner password in client code.

## Security notes

- Mutating/admin routes require a signed, expiring bearer token.
- Login attempts are limited to 10 per IP per 15 minutes. The Worker creates the `auth_attempts` table automatically on the first login request, so no extra D1 migration is needed.
- CORS only permits the configured Pages origin.
- All D1 values are bound parameters.
- Keep the Worker secrets private and rotate them if exposed.

## 6. Deploy from GitHub Actions (no code copying)

The repository now includes `wrangler.toml` and a manual workflow at `.github/workflows/deploy-publications-worker.yml`. To authorize it:

1. In GitHub repository Settings → Secrets and variables → Actions, add repository secret `CLOUDFLARE_API_TOKEN`. Create a Cloudflare API token with permission to edit Workers Scripts and access the account's D1 resources.
2. Under the same Actions settings, add repository variable `CLOUDFLARE_ACCOUNT_ID` with the account ID.
3. Open Actions → “Deploy Publications API Worker” → Run workflow. The workflow checks out `feature/server-publications-api` and deploys the Worker using the D1 binding in `wrangler.toml`.

The workflow is manual only; commits and pull requests do not deploy automatically. Keep `ADMIN_PASSWORD` and `SESSION_SECRET` configured as Worker secrets in Cloudflare; they are not stored in GitHub. After a successful run, verify `https://my-book-reader-api.ludmilaharitonova721.workers.dev/health` returns JSON with `ok: true`.


## 7. Multi-author publishing (new additive stage)

The multi-author implementation lives in `author-api.js`, imported by the existing `cloudflare/worker.js`. It keeps the existing owner login based on `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `SESSION_SECRET`; it does not replace the current Worker or reuse the separate `cloudflare/publications-api` service.

Before deploying this version, back up the D1 database and apply `migrations/0004_author_accounts.sql` **once** in the existing `my-book-reader-publications` database. This migration adds author accounts, publication ownership, likes, and comments. It does not delete or rewrite existing publication rows. Existing publications remain public as before, but are not automatically assigned to a new author profile. After registering the matching author name, sign in as the site owner in Publications and use the author cabinet action to link matching legacy works; this action only links records with no existing author ID and an exact case-insensitive name match.

New API routes:

- `POST /api/auth/register` — create an author account (name, email, password of at least 10 characters).
- `POST /api/auth/author-login` — sign in to an author account.
- `GET /api/community/stats` — live community counters (days since the first registered author, active authors, published works, total views).
- `GET /api/authors` and `GET /api/authors/:id` — public author directory and profile with published works.
- `GET /api/author/me`, `PATCH /api/author/me` — private profile and real statistics.
- `GET /api/author/publications`, `POST /api/author/publications`, `PATCH /api/author/publications/:id`, `DELETE /api/author/publications/:id` — own works only.
- `GET /api/author/comments` — comments on the signed-in author's works.
- `GET /api/publications/:id/feedback`, `POST /api/publications/:id/like`, `POST /api/publications/:id/comments` — reader feedback. Reactions and comments require an author account.
- `GET /api/admin/comments`, `PATCH /api/admin/comments/:id` — owner moderation of visible/hidden comments.
- `POST /api/admin/link-author-profile` — owner-only linking of legacy publications whose author label exactly matches the selected profile name.

Author passwords are stored as salted PBKDF2-SHA-256 hashes; the browser receives only a short-lived signed token. Registration is limited by IP. Author-created works default to draft or pending approval; only the owner can approve them through the existing owner publication controls. The author profile is public; email and password data are not exposed.

The new routes are source code only until the additive D1 migration is applied and the existing Worker is redeployed. Do not deploy this branch before the database backup and one-time migration. No production deployment or migration is performed by this PR.
