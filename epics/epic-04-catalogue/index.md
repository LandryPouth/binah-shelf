# Epic 04 — Catalogue & annonces

## Intent

- Problem: an approved bookseller cannot put one copy online: `Listing` rows exist only in the seed, `/seller/books/new` does not exist, no reference can be created, and `Book` mixes the work with one edition (ISBN, publisher, format on the same row). *(repo-observed: `apps/api/prisma/schema.prisma`, `apps/web/app/(seller)/seller/`, `docs/design/README.md`)*
- Actors: an approved seller, often on a phone; an admin on the guichet (03-04); Cloudinary, a new external service; visitors, who only read.
- Success signal: a seller finds « Ville cruelle » (Présence Africaine, poche), sets « Bon état », 2 500 F, quantity 1, adds a cover photo and publishes; the copy is in `/search` and on its book page under their shop, with its edition. A book missing from the catalogue is proposed, waits « En attente de vérification », and the admin validates, corrects, merges or refuses it. At 390 px and 1440 px. *(user-stated: `docs/roadmap.md` row 04)*
- Appetite: 6 stories.
- No-gos: no stock movements, alerts or reservation (epic 05); no delivery modes (epic 07, section « 04 Remise » shows « à venir »); no scan or OCR (P6); no suspension of a listing or reference, no merge of two approved references, no « Catalogue » admin page (epic 10); no document upload (decided). Must not change: epic 06's search, home, book page and shelf behaviour (beyond the « public copy » rule below); 03-04's shop decisions.
- Assumptions:
  - (feasibility) splitting `Book` into a work and its editions keeps every epic 06 test green and the search p95 within its 06-02 budget, with ISBN and publisher still searchable. Tested by story 04-01 (riskiest).
  - (feasibility) signed direct upload from Android Chrome to Cloudinary, size and format bounded, verified by the API without the secret leaving it. Tested by story 04-03, on the emulator.
  - (value) pre-moderation of new references does not stall pilot sellers (they wait only for books missing from the catalogue). Tested by stories 04-04 and 04-05.

## Backbone

Backbone: the catalogue knows works and editions → find the edition → describe my copy → add photos → publish → (missing book) propose it → the admin decides → manage my books

```text
s1
└── s2
    ├── s3
    └── s4
        └── s5

s6
```

- Story 01 reshapes the data path every later story writes to (decided by the human on 02/12: the edition migration comes first). It crosses database, API and the public book page, the only layers that exist for it; story 02 is the seller's walking skeleton (form → API → seam → search).
- s3 (photos) and s4 (missing book) run in parallel after s2. s3 owns `apps/api/src/common/images/**`, `ListingPhoto` (its migration) and the photo section `apps/web/components/seller/listing-photos*.tsx`; s4 owns the reference search and proposal in `apps/api/src/catalog/` (edition statuses, its migration) and the « Quel livre ? » section `apps/web/components/seller/edition-picker*.tsx`. Shared: the form shell `apps/web/components/seller/listing-form.tsx` (one mount line each), `apps/api/prisma/schema.prisma` (different models), `apps/web/messages/fr.json`, the generated OpenAPI files. The second to land merges the epic branch first.
- **s5 also needs story 03-04 merged on `develop`** (the desk, its filter chips and side menu).
- **s6 (« Mes livres ») is drawn as a root because it has several parents: it starts only once s3 (photos to edit) and s5 (refused references, whose reason it shows) have landed on the epic branch.**
- Migrations: s1, s2, s3, s4. s3 and s4 add different tables or columns; never edit a landed migration folder.

## Boundaries

- allowed: `apps/api/src/listings` (new: a seller's listings and photos) → `apps/api/src/identity/public`, `apps/api/src/shops/public` (the caller's approved shop), `apps/api/src/catalog/public` (find or propose an edition), `apps/api/src/common/images`, `apps/api/src/audit/public`, `apps/api/src/prisma`, `apps/api/src/common`, `packages/shared`
- allowed: `apps/api/src/common/images` (new: Cloudinary signing and signed-response verification) → nothing of the domain
- allowed: `apps/api/src/catalog` → `apps/api/src/shops/public`, `apps/api/src/prisma`, `apps/api/src/common` (unchanged); it gains `catalog/public` (edition search for sellers, proposal, moderation)
- allowed: `apps/api/src/admin` → `apps/api/src/catalog/public`, `apps/api/src/listings/public` (a merge or refusal runs in one transaction the admin service hands down)
- forbidden: `catalog` → `listings`, `identity`, `shelf`; `listings` → the internals of `catalog`, `shops` or `identity`
- forbidden: any module other than `listings` → `common/images`
- forbidden: `apps/web` receiving `CLOUDINARY_API_SECRET`; the browser choosing the folder, `public_id`, preset or transformations (all signed by the API)
- writes: `Listing` and `ListingPhoto` only from `listings`; `Book` and `BookEdition` only from `catalog` (the catalog's read seam `in-stock-copies.ts` stays the one place copies are read for readers)

approved by: Landry Pouth (02/12/2026)

## Stories

1. [story-04-01-works-and-editions](story-04-01-works-and-editions/spec.md) — `Book` becomes the work with its editions; one edition per existing book; search, book page, shelf, seam and seed unchanged for readers; the book page names the copy's edition *(STRICT)*
2. [story-04-02-list-a-copy](story-04-02-list-a-copy/spec.md) — an approved seller picks an existing edition, describes the copy, saves a draft or publishes; the copy is public only when published, in stock, in an approved shop *(STRICT)*
3. [story-04-03-copy-photos](story-04-03-copy-photos/spec.md) — 1–6 ordered photos by signed direct upload to Cloudinary, verified by the API; the cover required for a used copy; daily orphan cleanup *(STRICT)*
4. [story-04-04-propose-a-missing-book](story-04-04-propose-a-missing-book/spec.md) — « Pas dans le catalogue ? »: ISBN checked, similar references first, a pending work or edition; the copy waits « En attente de vérification » *(STRICT)*
5. [story-04-05-desk-book-references](story-04-05-desk-book-references/spec.md) — the guichet's « Fiches livres »: validate, correct then validate, merge, refuse; journaled; the seller told *(STRICT)*
6. [story-04-06-my-books](story-04-06-my-books/spec.md) — `/seller/books`: my listings by status, edit, withdraw and republish, the price hint *(STANDARD)*

## Context Strategy

- Default execution mode: `STRICT` (a migration of the catalogue every reader path uses, a new external trust boundary, admin decisions). Story 06 is `STANDARD`.
- Scout pre-step: story 01 only (every reader of `Book` columns: `rg -n "isbn|publisher|publishedYear|format|pages" apps/api/src apps/web apps/api/test apps/api/prisma/seed.ts`).
- Patterns in the repo:
  - the catalogue seam: `apps/api/src/catalog/in-stock-copies.ts` (its header names epic 04); search normalisation `apps/api/src/catalog/search-query.ts`, `search.service.ts`; generated search columns in migrations `20261129120000_book_search`, `20261201120000_catalogue_reference`;
  - photo fence already in place: CHECK `Listing_photoUrl_allowed`, `allowedPhotoUrl()` (`apps/api/src/catalog/allowed-photo.spec.ts`);
  - adapters and dev behaviour: `apps/api/src/common/mail/*`, `apps/api/src/common/phone-messages/*`; daily cleanups: `apps/api/src/phone-verification/phone-verification-cleanup.service.ts`, `apps/api/src/identity/session-cleanup.service.ts`;
  - admin decisions journaled in one transaction, decision emails: story 03-04 (`apps/api/src/shops/shop-review.service.ts`, `shop-decision-mail.ts`, `apps/web/components/admin/desk.tsx`);
  - the reference project named in `docs/architecture.md` has a signed Cloudinary upload and a pending-photo cleanup (its `cloudinary/cloudinary.service.ts`, `agent/agent-photos*.ts`): read, never copied.
- Boards (`docs/design/maquette/`): Vendeur-ajout, Vendeur-ajout-mobile, Admin-guichet, Admin-guichet-mobile, Etats*. Mockup copy that is not true is left out or corrected: « Commission pilote · 5 % » is 10 % from `COMMISSION_RATE_PERCENT` (rule A1); « Peu importe le fond : Binah Shelf l'harmonise » and « on l'a éclaircie automatiquement » are dropped (decided by the human on 02/12); « Scanner le code-barres » is Phase 2 (not rendered).
- Test database: each worktree runs its e2e on its own database through `TEST_DATABASE_URL` (a name ending in `_test`), set in the worktree's ignored `apps/api/.env`.
- Shared generated files: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`: on a conflict take either side, then `pnpm run generate:api`. `fr.json`: each story adds its own top-level keys (`catalogEditions`, `listingForm`, `listingPhotos`, `editionProposal`, `adminCatalog`, `myBooks`).
- Heavy operations (suites, verify, build, push, dev servers) go through `heavy`.

## Human prerequisites

- **Story 04-03 (photos), done by the orchestrator on 02/12/2026 in the human's Cloudinary account** (cloud `dhgmmipec`, Free plan): folder `binah-shelf/listings`, signed upload preset `binah_shelf_listings`. At implementation, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_LISTING_PRESET` and `CLOUDINARY_FOLDER` go in the story worktree's ignored `apps/api/.env` (keys are the account's existing ones; the orchestrator sets them); the web needs no Cloudinary variable (the API answers the upload parameters).
- **Before production (epic 12):** the app moves to its own Cloudinary account (its own keys, folder and preset recreated), never the human's personal account.
- Story 04-05: an admin account (`pnpm --filter api run admin:grant`) and story 03-04 merged on `develop`.
- Docs change, separate from the stories (any time before 04-03's browser check): rewrite the board copy of `Vendeur-ajout` section 03 (drop « Peu importe le fond : Binah Shelf l'harmonise » and « La photo "Dos" est un peu sombre : on l'a éclaircie automatiquement »), and its preview's « Commission pilote · 5 % » → 10 %.

## Decisions / notes

- **Epic number 04, not `nextEpicNumber` 07** (02/12/2026): the project numbers epics by `docs/roadmap.md` rows (as epic 03). Checked before writing: no `epics/epic-04*` or `epic-05*` on any of the 47 local and remote refs; `ai-flow doctor` does not check epic numbers.
- Story 01 is not the seller's walking skeleton: the human asked for the edition migration first (02/12), so the epic's data path is reshaped before anything writes to it. Story 02 is the seller's skeleton.
- No cover image on the edition: pictures belong to a listing (rule P4, brief §5.5 « Les images d'une annonce sont rattachées à `Listing`, pas automatiquement partagées »); a copy without photo shows the generated cover. Confirmed: décidé par l'humain le 02/12 (no shared edition cover for now; pictures belong to copies).

- **One « Mes livres » page** (décidé par l'humain le 05/12/2026, while planning epic 05): story 04-06 lays `/seller/books` out as boards Vendeur-stock / Vendeur-stock-mobile; epic 05 adds its stock tools there and redirects `/seller/stock`. Q15's « `/seller/stock` stays for epic 05 » is replaced by this.

## Decisions of the human (02/12/2026)

Asked by the coordinator in four rounds; recorded in the stories as « décidé par l'humain le 02/12 ».

1. Q1 — `BookEdition` now: a work (title, author, rayon, language, summary) with editions (ISBN, publisher, year, format, pages); listings attach to an edition; migration and backfill first (04-01).
2. Q2 — a seller proposes, the admin owns: any approved seller proposes; only its creator edits while pending; after approval, only an admin (04-04).
3. Q3 — pre-moderation: a copy on a pending reference waits « En attente de vérification »; on an approved one it publishes at once (04-04).
4. Q4 — approved shops only add listings (04-02).
5. Q5 — ISBN optional, checked (ISBN-10 or 13 checksum), normalised to 13; without ISBN: title, author, language, rayon required (04-04).
6. Q6 — up to 5 similar references, pick or « ce n'est pas celui-ci »; a known ISBN forces its edition; « Doublon possible (N %) » for the admin; pending references hidden from other sellers (04-04, 04-05).
7. Q7 — Valider, Corriger puis valider (before/after journaled), Fusionner into an approved reference (listings move), Refuser with a 10–500-character reason (listings back to draft; email and « Mes livres ») (04-05).
8. Q8 — merging two approved references is out (epic 10).
9. Q9 — 1–6 ordered photos, first is main; cover required for used, optional for NEW; JPEG/PNG/WebP/HEIC, ≤ 10 MB, stored ≤ 2000 px (04-03).
10. Q10 — signed direct upload, signed response verified by the API, daily orphan cleanup (04-03).
11. Q11 — no dev transport; the human's Cloudinary account with an app environment set up by the orchestrator; tests never call Cloudinary (04-03).
12. Q12 — no « fond harmonisé »; free automatic improvement and cropping at delivery only; photos not pre-moderated (04-03).
13. Q13 — price 100–500 000 F whole; defects required for ACCEPTABLE (≤ 500 characters); price hint = range over ≥ 3 other shops' copies of the same edition and condition (04-02, 04-06).
14. Q14 — opening quantity 1–99 at creation; changes wait for epic 05 (04-02).
15. Q15 — DRAFT → PUBLISHED ⇄ WITHDRAWN; public only if published, quantity > 0, shop approved, reference approved; a withdrawn copy shows « plus disponible » on a shelf; « Mes livres » at `/seller/books`, `/seller/stock` stays for epic 05 (04-02, 04-06).
16. Section « 04 Remise » shows « à venir »; the preview's commission from the shared 10 % constant; « Votre référence » ≤ 40 characters (04-02).
17. Boundaries approved as proposed (02/12).
18. A known ISBN forces its edition even when another shop's edition is pending: the copy attaches and waits; only « en cours de vérification » is revealed; no duplicate (04-04).
19. No shared edition cover for now: pictures belong to copies (04-01).

## Readiness

ready — every question is answered and recorded (the pending-ISBN case of 04-04 and the edition cover decided by the human on 02/12), boundaries approved. Outside dependencies, not questions: story 03-04 merged on `develop` before story 04-05 starts; the Cloudinary environment (done) and its variables in the worktree before story 04-03. Story 04-01 is the first to run.
