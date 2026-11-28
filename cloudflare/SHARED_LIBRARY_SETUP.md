# Shared online library setup

The shared catalog stores book metadata, publication rights confirmation, public views and reader ratings in the existing `my-book-reader-publications` D1 database. Uploaded PDF, EPUB and TXT files are stored in a separate private R2 bucket, `my-book-reader-library`.

## Provision and deploy

1. In GitHub, open **Actions → Provision and deploy Audiobooks API**.
2. Choose the `main` branch and run the workflow after the shared-library changes have been merged.
3. The workflow applies D1 migration `0003_shared_library.sql`, creates the private `my-book-reader-library` bucket if missing, and deploys the Worker with the `LIBRARY_BUCKET` binding.
4. The repository must have `CLOUDFLARE_API_TOKEN` as an Actions secret and `CLOUDFLARE_ACCOUNT_ID` as an Actions variable. Never paste either value into a chat or commit it to the repository.

## Publishing books

The owner signs in with the existing My Book Reader administrator password. From a book's detail page in the catalog, the owner can enter bibliographic details and confirm that they have the right to publish the book. The existing locally stored PDF, EPUB or TXT file is uploaded to the private R2 bucket; text-only books can be published as text. Only books with confirmed rights are public.

## Public API

- `GET /api/books` — public catalog, search and metadata.
- `GET /api/books/:id` — book details; increments views.
- `GET /api/books/:id/file` — public file stream for published books.
- `POST /api/books/:id/rating` — submit or update a 1–5 rating for a browser visitor key.
- `GET /api/admin/books` — owner-only management listing.
- `POST /api/admin/books` — owner-only book publication.

## Supported file formats

PDF, EPUB and TXT, up to 95 MB per file. The book page can import the shared file into the existing reader on the current device. The first download is stored locally for subsequent reading.
