# MyBook Universe — release readiness

This checklist governs completion of the user-facing MyBook platform. All work stays isolated from the protected source project `Lina1209/mirror-my-library`.

## Safety boundaries
- Work only on `work/complete-mybook-universe` until reviewed.
- Never modify `Lina1209/mirror-my-library`; read-only comparison is permitted.
- The Render preview may use public read endpoints and the translation proxy only; Worker write/auth routes are blocked for the preview origin. Translation requests still increment the production rate-limit counter.
- Never use the preview to create accounts, publications, audiobooks, or other production records.
- Never overwrite an imported original book or document; translations are separate records/files.
- Do not merge an unfinished feature branch or deploy a preview configuration against production resources.

## Verified repository facts at kickoff
- Main app is Next.js 15 and is configured for GitHub Pages static export.
- Existing sections include account, admin, audiobooks, blog, author/publication areas and reader features.
- Cloudflare Worker deployment and migrations 0004–0006 were previously reported successful; runtime flows still require smoke tests.
- README says Resend mail credentials are still needed to verify production email confirmation.
- Personal imported library, notes, bookmarks, collections and some reading progress are currently browser-local; cross-device cloud sync is not complete.
- Translation status document explicitly says PDF translated export is not implemented and JPG/JPEG/PNG text replacement is not implemented. DOCX/XLSX/EPUB/FB2/RTF need real-world round-trip validation.

## Deployment routing
- Render preview builds use an empty base path; GitHub Pages builds use `/mybook-reader`.
- Internal author, publication, audio, account, and moderation links use the build-specific base path rather than hard-coded host paths.
- Preview-origin Worker access is read-only for production records; only public GETs and translation proxy requests are allowed.

## Release gates
- [ ] Audit all navigation links and page routes on mobile and desktop.
- [ ] Verify visual consistency, typography, spacing, empty/loading/error states and PWA install behavior.
- [ ] Verify reader import/open/read/resume for TXT, EPUB, PDF, FB2, RTF and DOCX with real sample files.
- [ ] Verify scanned PDF OCR separately from translated PDF export; keep export disabled until a real PDF writer passes visual tests.
- [ ] Verify DOCX, XLSX, EPUB, FB2 and RTF translation round trips against representative files and compare layout/assets/structure.
- [ ] Keep JPG/JPEG/PNG translation unavailable until OCR segmentation, background reconstruction and export are implemented and tested.
- [ ] Verify author registration, email verification, login/session, author workspaces, moderation and public publication flows end-to-end.
- [ ] Verify audiobook upload, streaming/range requests, playback and permissions.
- [ ] Verify comments, account isolation, owner/admin controls and rights-confirmation checks.
- [ ] Confirm Worker production bindings and CORS without exposing secrets; test read-only health and public endpoints first.
- [ ] Configure and verify production email provider before claiming email confirmation works.
- [ ] Run lint, tests, production build and Pages deployment; smoke-test exact public routes.
- [ ] Deploy Worker only after confirming the production migration and binding plan; use isolated preview resources for previews.

## Design direction
Premium but restrained Mirror Studio editorial style: warm paper and deep green palette, clear hierarchy, spacious navigation, responsive book cards. Keep the existing MyBook identity and small pineapple motif; books and reading remain the focus.
