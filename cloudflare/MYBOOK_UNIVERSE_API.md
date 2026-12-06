# MyBook Universe creator API

This API extends the existing `my-book-reader-api` Worker and its existing D1 and R2 resources. It does not create a second database or replace the existing reader, library, publications, or audiobook endpoints.

## Before enabling it

1. Apply `cloudflare/migrations/0006_mybook_universe_creator_works.sql` to the test D1 database first.
2. Deploy the Worker from this feature branch only to a separate preview Worker with a separate preview D1 database and preview R2 buckets.
3. Set the preview Worker CORS origin to the deployed MyBook Universe Pages origin. The Worker currently allows both `https://ludmilaharitonova721-commits.github.io` and `https://lina1209.github.io`.
4. Do not run this migration against the production D1 database or deploy this branch to the production Worker until preview checks pass.

The repository's current `wrangler.toml` points at the existing production D1 database and production R2 buckets. A feature-branch deploy using that config would not be an isolated test. Use a separate preview Wrangler config and preview resources before deploying.

## Account and author access

Reader registration/login continues to use the existing account routes:

- `POST /api/auth/register`
- `POST /api/auth/verify-email`
- `POST /api/auth/reader-login`
- `GET /api/account/me`

A user must already have an active account and a public author profile before the owner links the account as an author:

- `POST /api/admin/author-accounts` — owner-only; body: `{ "userId": "...", "authorSlug": "..." }`

The endpoint grants the `author` role and links the account to the existing author profile. Public registration cannot grant the owner role or author role.

## Creator workspace routes

- `POST /api/creator/uploads` — authenticated author/owner; multipart fields `file` and `purpose` (`book`, `cover`, or `audio`); stores content in the existing Library or Audio R2 bucket.
- `GET /api/author/works` — own works for authors; all works for owner.
- `POST /api/author/works` — create a draft or submit for review.
- `PATCH /api/author/works/:id` — author may edit only their own work; owner may moderate any work.
- `DELETE /api/author/works/:id` — author may delete only their own work; owner may delete any work.
- `GET /api/creator/works` — public published works.
- `GET /api/creator/works/:id` — public published work detail.
- `GET /api/admin/creator-works` — owner-only moderation list.
- `GET /api/creator/media/:id/file` and `/cover` — protected media delivery; drafts are visible only to their author and owner.

Authors can save drafts or submit work as pending. Only the owner can publish work, and publication requires confirmation of the rights to the uploaded material.

## Comments

- `GET /api/creator/works/:id/comments` — comments on published works.
- `POST /api/creator/works/:id/comments` — add a reader comment.
- `DELETE /api/admin/creator-work-comments/:id` — owner-only moderation.

## Safety

- Owner identity continues to use the existing secret-backed admin session.
- Author identity comes from the existing verified reader session plus the owner-granted `author` role and `author_accounts` link.
- Author writes are checked against the authenticated account on the server; client-side role flags are not trusted.
- Uploaded objects are tagged with their owner ID and checked again when attached to a work.
- Draft media is not served publicly.
- Rights confirmation is required before the owner can publish.
