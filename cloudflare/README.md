# My Book Reader — Cloudflare Publications API

This folder contains the first server API implementation for the Publications section.

## Files

- `worker.js` — Cloudflare Worker source.
- `migrations/0001_publications_api.sql` — one-time, non-destructive D1 schema migration.

## Important: deployment is intentionally manual

The canonical Worker source is `main:cloudflare/worker.js`, deployed as `my-book-reader-api`. The old `feature/server-publications-api` branch is historical and must not be used for production deployment. The production health endpoint has previously returned `ok: true`; verify it again after any deployment.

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
- `POST /api/auth/login` — JSON body `{"email":"...","password":"..."}`; checks `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then returns a short-lived owner token.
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

The `src/app/list_publication/page.tsx` page calls the API for public listing, owner login, admin listing, create/update/delete, and view counts. The public blog loads article details from `GET /api/publications/:id` when a reader opens a post. The author token is held in `sessionStorage` for the browser session. Local browser items remain as an offline fallback/backup and are not automatically migrated to the server. Only authenticated author changes are sent to D1. Do not expose the owner password in client code.

## Security notes

- Mutating/admin routes require a signed, expiring bearer token.
- Login attempts are limited to 10 per IP per 15 minutes. The Worker creates the `auth_attempts` table automatically on the first login request, so no extra D1 migration is needed.
- CORS only permits the configured Pages origin.
- All D1 values are bound parameters.
- Keep the Worker secrets private and rotate them if exposed.

## 6. Deploy from GitHub Actions (no code copying)

The repository now includes `wrangler.toml` and a manual workflow at `.github/workflows/deploy-publications-worker.yml`. To authorize it:

1. The deployment workflow checks out `main` (not the historical feature branch). In GitHub repository Settings → Secrets and variables → Actions, add repository secret `CLOUDFLARE_API_TOKEN`. Create a Cloudflare API token with permission to edit Workers Scripts and access the account's D1 resources.
2. Under the same Actions settings, add repository variable `CLOUDFLARE_ACCOUNT_ID` with the account ID.
3. Open Actions → “Deploy MyBook Reader API Worker” → Run workflow. The workflow checks out `main` and deploys the canonical Worker using the D1 binding in `wrangler.toml`.

The workflow is manual only; commits and pull requests do not deploy automatically. Keep `ADMIN_PASSWORD` and `SESSION_SECRET` configured as Worker secrets in Cloudflare; they are not stored in GitHub. After a successful run, verify `https://my-book-reader-api.ludmilaharitonova721.workers.dev/health` returns JSON with `ok: true`.


## 7. Reader accounts (manual activation)

Reader registration and sign-in are implemented in the canonical Worker, but remain inactive until the owner manually applies migration `migrations/0005_reader_accounts.sql` after a D1 backup and configures the email sender. The Worker requires `RESEND_API_KEY` and `MAIL_FROM`; `APP_BASE_URL` is optional. It will return `ACCOUNT_SYSTEM_NOT_READY` or `REGISTRATION_NOT_CONFIGURED` instead of pretending registration works when setup is incomplete.

See [`READER_ACCOUNTS_SETUP.md`](READER_ACCOUNTS_SETUP.md) for the safe activation sequence. Do not run the migration blindly or deploy before reviewing the account-auth PR and setting up email delivery.
