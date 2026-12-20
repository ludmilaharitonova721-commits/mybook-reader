# MyBook Universe creator API

This API extends the existing my-book-reader-api Worker and its existing D1 and R2 resources. It does not create a second production database or replace the existing reader, library, publications, or audiobook endpoints.

## Isolated preview deployment — required first

The root wrangler.toml points at the existing production D1 database and production R2 buckets. Never use that file to deploy a feature branch for testing.

1. Create a separate empty D1 database named my-book-reader-preview.
2. Create separate R2 buckets named my-book-reader-audio-preview and my-book-reader-library-preview.
3. Copy wrangler.preview.toml.example to wrangler.preview.toml and replace the placeholder with the preview D1 database ID. Keep the preview resource names unchanged.
4. Apply migrations 0000 through 0007 to the empty preview D1 database in numeric order. Migration 0000 creates the base publications/auth-attempts tables; 0001 adds the later editorial columns; 0002–0005 add audio, shared library, creator portal, and reader accounts; 0006 adds translation rate limits; 0007 adds author-owned creator works and comments.
5. Add preview-only Worker secrets for the owner login, session signing, and email verification. Do not copy production secrets into an untrusted environment.
6. Deploy only with: npx wrangler deploy --config wrangler.preview.toml
7. Set the MyBook Universe Pages build variable NEXT_PUBLIC_CREATOR_API_URL to the preview Worker URL.
8. Verify the MyBook Universe site origin is allowed by Worker CORS, then test with test accounts and test files only.

The Worker currently allows the origins https://ludmilaharitonova721-commits.github.io and https://lina1209.github.io. No production migration or deployment is part of this PR.

## Account and author access

Reader registration/login continues to use the existing account routes:

- POST /api/auth/register
- POST /api/auth/verify-email
- POST /api/auth/reader-login
- GET /api/account/me

A user must already have an active, email-verified account and a public author profile before the owner links the account as an author:

- POST /api/admin/author-accounts — owner-only; body: { "userId": "...", "authorSlug": "..." }
- GET /api/admin/users — owner-only list of active and pending reader accounts
- GET /api/admin/authors — owner-only list of author profiles

The linking endpoint grants the author role and links the account to the existing author profile. Public registration cannot grant the owner or author role.

## Creator workspace routes

- POST /api/creator/uploads — authenticated author/owner; multipart fields file and purpose (book, cover, or audio); stores content in the existing Library or Audio R2 bucket.
- GET /api/author/works — own works for authors; all works for owner.
- POST /api/author/works — create a draft or submit for review.
- PATCH /api/author/works/:id — author may edit only their own work; owner may moderate any work.
- DELETE /api/author/works/:id — author may delete only their own work; owner may delete any work.
- GET /api/creator/works — public published works.
- GET /api/creator/works/:id — public published work detail.
- GET /api/admin/creator-works — owner-only moderation list.
- GET /api/creator/media/:id/file and /cover — protected media delivery; drafts are visible only to their author and owner. Audio responses support byte ranges for seeking.

Authors can save drafts or submit work as pending. Only the owner can publish work, and publication requires confirmation of rights to the uploaded material.

## Comments

- GET /api/creator/works/:id/comments — comments on published works.
- POST /api/creator/works/:id/comments — add a reader comment.
- DELETE /api/admin/creator-work-comments/:id — owner-only moderation.

## Safety

- Owner identity continues to use the existing secret-backed admin session.
- Author identity comes from the existing verified reader session plus the owner-granted author role and author_accounts link.
- Author writes are checked against the authenticated account on the server; client-side role flags are not trusted.
- Uploaded objects are tagged with their owner ID and checked again when attached to a work.
- Draft media is not served publicly.
- Rights confirmation is required before submission for review or publication.
