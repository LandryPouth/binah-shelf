# Epic 04 — Catalogue & annonces

## Intent

- Problem: an approved bookseller cannot put one copy online: `Listing` rows exist only in the seed, `/seller/books/new` does not exist, no reference can be created, and `Book` mixes the work with one edition (ISBN, publisher, format on the same row). *(repo-observed: `apps/api/prisma/schema.prisma`, `apps/web/app/(seller)/seller/`, `docs/design/README.md`)*
- Actors: an approved seller, often on a phone; an admin on the guichet (03-04); Cloudinary, a new external service; visitors, who only read.
- Success signal: a seller finds « Ville cruelle » (Présence Africaine, poche), sets « Bon état », 2 500 F, quantity 1, adds a cover photo and publishes; the copy is in `/search` and on its book page under their shop, with its edition. A book missing from the catalogue is proposed, waits « En attente de vérification », and the admin validates, corrects, merges or refuses it. At 390 px and 1440 px. *(user-stated: `docs/roadmap.md` row 04)* Since 05/12/2026 (stories 07–10), the signal becomes: a shop types « Ville cr », taps the book, adds 2 500 F, « Bon état » and one photo, and the copy is online at once. A customer searching « Ville cruelle » sees one card « 3 boutiques · dès 2 500 F », and its page lists the three offers. *(user-stated: owner's decision of 05/12/2026)*
- Appetite: 6 stories, then 5 more for the simplification of 05/12/2026 (stories 07–11: no review of book sheets, a one-form sale, one card per book, storefront changes live at once). *(user-stated: owner's decision of 05/12/2026)*
- No-gos: no stock movements, alerts or reservation (epic 05); no delivery modes (epic 07, section « 04 Remise » shows « à venir »); no scan or OCR (P6); no suspension of a listing or reference, no merge of two approved references, no « Catalogue » admin page (epic 10); no document upload (decided). Must not change: epic 06's search, home, book page and shelf behaviour (beyond the « public copy » rule below); 03-04's shop decisions.
- Assumptions:
  - (feasibility) splitting `Book` into a work and its editions keeps every epic 06 test green and the search p95 within its 06-02 budget, with ISBN and publisher still searchable. Tested by story 04-01 (riskiest).
  - (feasibility) signed direct upload from Android Chrome to Cloudinary, size and format bounded, verified by the API without the secret leaving it. Tested by story 04-03, on the emulator.
  - ~~(value) pre-moderation of new references does not stall pilot sellers. Tested by stories 04-04 and 04-05.~~ Dropped on 05/12/2026: the owner runs Binah alone and will not review sheets. Stories 04-07 and 04-08 replace it with « online at once ».
  - (value) a shop that is not technical publishes a book in one short form, with no review, and duplicates stay rare enough to be harmless. Tested by stories 04-07 (riskiest of the simplification) and 04-10.

## Backbone

Backbone: the catalogue knows works and editions → find the edition → describe my copy → add photos → publish → (missing book) propose it → the admin decides → manage my books

```text
s1
└── s2
    ├── s3
    └── s4
        └── s5

s6
└── s7
    └── s8

s9
└── s10

s11
```

- Story 01 reshapes the data path every later story writes to (decided by the human on 02/12: the edition migration comes first). It crosses database, API and the public book page, the only layers that exist for it; story 02 is the seller's walking skeleton (form → API → seam → search).
- s3 (photos) and s4 (missing book) run in parallel after s2. s3 owns `apps/api/src/common/images/**`, `ListingPhoto` (its migration) and the photo section `apps/web/components/seller/listing-photos*.tsx`; s4 owns the reference search and proposal in `apps/api/src/catalog/` (edition statuses, its migration) and the « Quel livre ? » section `apps/web/components/seller/edition-picker*.tsx`. Shared: the form shell `apps/web/components/seller/listing-form.tsx` (one mount line each), `apps/api/prisma/schema.prisma` (different models), `apps/web/messages/fr.json`, the generated OpenAPI files. The second to land merges the epic branch first.
- **s5 also needs story 03-04 merged on `develop`** (the desk, its filter chips and side menu).
- **s6 (« Mes livres ») is drawn as a root because it has several parents: it starts only once s3 (photos to edit) and s5 (refused references, whose reason it shows) have landed on the epic branch.**
- Migrations: s1, s2, s3, s4. s3 and s4 add different tables or columns; never edit a landed migration folder.
- **Simplification (05/12/2026, stories 07–10).** Two chains that run in parallel. **s7 → s8** is the seller and owner side: s7 replaces the selling form, so new books publish at once and the proposal flow goes; only then does s8 remove the desk's « Fiches livres » and the reference statuses and migrate their data. In that order, a shop can always add a missing book. **s9 → s10** is the customer side: s9 makes the book page list every offer, then s10 makes every card a book that opens that page. Shared files between the chains: `apps/api/src/catalog/{search.service,book-page,home.service,in-stock-copies}.ts` (s7 makes rayon and language null-safe, s8 drops `APPROVED_REFERENCE`, s9 and s10 reshape the answers), `fr.json`, the generated OpenAPI files. The second to land merges `develop` first. Migrations: s7, s8, s11. **s11** (storefront changes live at once) builds on nothing in 07–10: its own root, in `shops`, `seller` and the desk's change rows. It shares only `apps/web/components/admin/desk*.tsx` with s8 (each removes its own rows), `fr.json` and the generated OpenAPI files.

## Boundaries

- allowed: `apps/api/src/listings` (new: a seller's listings and photos) → `apps/api/src/identity/public`, `apps/api/src/shops/public` (the caller's approved shop), `apps/api/src/catalog/public` (find or propose an edition), `apps/api/src/common/images`, `apps/api/src/audit/public`, `apps/api/src/prisma`, `apps/api/src/common`, `packages/shared`
- allowed: `apps/api/src/common/images` (new: Cloudinary signing and signed-response verification) → nothing of the domain
- allowed: `apps/api/src/catalog` → `apps/api/src/shops/public`, `apps/api/src/prisma`, `apps/api/src/common` (unchanged); it gains `catalog/public` (edition search for sellers, proposal, moderation)
- allowed: `apps/api/src/admin` → `apps/api/src/catalog/public`, `apps/api/src/listings/public` (a merge or refusal runs in one transaction the admin service hands down). **Removed by story 04-08** (05/12/2026): the desk no longer decides on book sheets; this line and its dependency-cruiser rule go with it.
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
7. [story-04-07-sell-in-one-form](story-04-07-sell-in-one-form/spec.md) — type the title, tap a known book to prefill (all editable) or type it; title, author, price, condition, 1 photo required; online at once; optional genre and language *(STRICT)*
8. [story-04-08-no-book-review](story-04-08-no-book-review/spec.md) — the desk's « Fiches livres » and the pending and refused states are removed; pending sheets go online, refused ones become ordinary or are deleted *(STRICT)*
9. [story-04-09-book-page-every-offer](story-04-09-book-page-every-offer/spec.md) — one book page for every book, listing each shop's offer with its photos, condition, description and price; rule P5 replaced *(STANDARD)*
10. [story-04-10-one-card-per-book](story-04-10-one-card-per-book/spec.md) — search, live search and home show one card per book, « 3 boutiques · dès 2 500 F » *(STANDARD)*
11. [story-04-11-storefront-changes-live](story-04-11-storefront-changes-live/spec.md) — a shop's storefront changes go online at once with an audit line; no review, no reason asked; pending requests applied, the change-request table dropped *(STRICT)*

## Context Strategy

- Default execution mode: `STRICT` (a migration of the catalogue every reader path uses, a new external trust boundary, admin decisions). Stories 06, 09 and 10 are `STANDARD` (read-side, no migration). 07, 08 and 11 are `STRICT` (migrations, unreviewed write paths into shared or public data, rows deleted, admin routes removed).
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

- **Eleven stories, over doctor's soft limit of 7** (05/12/2026): the coordinator asked for the simplification to be appended to epic 04 as 04-07 to 04-11, because it reworks this epic's own catalogue, form and desk (04-11, the storefront, belongs to the same « owner alone » decision; epic 03 is done). Stories 01–06 are done, so only five are open. `ai-flow doctor` warns `epic-04-catalogue has 11 stories`; this is accepted, not fixed.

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

## Decisions (05/12/2026) — simplification, by the owner

Décidé par le propriétaire (Landry Pouth) le 05/12/2026; it is authoritative and supersedes the parts of 02/12 named below. Recorded in stories 04-07 to 04-10 as « décidé par le propriétaire le 05/12/2026 ».

The owner runs Binah alone, with no team. Approving book sheets is daily work he does not want, and a shop gains nothing by posting a fake book. So:

1. **No more review of book sheets.** A book a shop puts on sale goes online at once. The admin desk for book sheets (story 04-05) is removed entirely: no approve, refuse or merge. A rare duplicate book simply shows as two cards, which is acceptable. Shop applications stay approved by the owner (epic 03, unchanged). → 04-07, 04-08. Supersedes Q2 (after approval only an admin edits: there is no approval), Q3 (pre-moderation), the pending and refused parts of Q5, Q6, Q7, Q15 (« reference approved ») and Q18.
2. **Selling form for a non-technical shop, fast.** The shop types the title. If the book already exists on Binah, suggestions appear and one tap prefills the fields, everything still editable. If not, it types them in. Required: title, author, price, condition, 1 photo. Optional: the shop's own description, publisher, year, ISBN, language, genre, number of pages, quantity (1 by default). Publish → online immediately, with no « propose a reference » step and no pending state. → 04-07. Supersedes Q5's « without ISBN: language, rayon required », Q9's « cover optional for NEW » (one photo for every condition), Q13's « defects required for ACCEPTABLE » (description optional).
3. **Customer.** Search shows **one card per book** (« 3 boutiques · dès 2 500 F »). The book page has the same format for every book and lists each shop's offer with its own photos, condition and description. Customers just want to find the book. → 04-09, 04-10. Replaces rule P5 (`docs/product/business-rules.md`, `RULES.md`, story 06-03), rewritten by 04-09.
4. **MVP scope** (précisé par le propriétaire le 05/12/2026): a shop signs up, the owner approves it (no paid plans, everything free; the owner's approval is the only gate), posts books and sells, with all the security mechanics behind it. A customer browses, signs in and orders; identity verification and similar checks come later. → no plan, subscription or billing gate in the selling form (04-07), no identity check for customers anywhere in this epic.

5. **Owner's answers to A1–A4** (05/12/2026), confirmed as recommended:
   - A1 — a copy joins an existing book only by a known ISBN, an untouched suggestion, or the same title and author ignoring accents, case and spaces (04-07);
   - A2 — « Garder en brouillon » stays (04-07);
   - A3 — a shop can change the book of a published copy (04-07);
   - A4 — one card per book in search, live search, home and « Du même rayon »; the shop page and the shelf stay one card per copy (04-10).
6. **Storefront changes go online at once** (décidé par le propriétaire le 05/12/2026). The shop itself is still approved once at signup. This reverses story 03-07's review of changes. → 04-11.
7. **MVP rule** (the owner's words, 05/12/2026): « Le MVP évite juste le paiement avancé et l'identité. Si une feat n'est pas un obstacle et permet d'avoir une bonne expérience on ne la retire pas. » Nothing already planned is postponed.

Planner choices, not vetoed by the owner (05/12/2026), so they stand (each in its story's `## Decisions`): pending sheets go online and refused ones become ordinary (with copies) or are deleted (without) (04-08); a shop only fills blanks of a shared book, never overwrites (04-07); genre and language nullable rather than defaulted (04-07); price hint per work (04-07); offers are rows, only in-stock ones (04-09); card counts follow the filters and show the cheapest copy's photo (04-10).

## Readiness

ready — 05/12/2026: the owner confirmed A1–A4 as recommended (Decisions 5) and added story 04-11 (Decisions 6). No open question would change implementation. Stories 04-01 to 04-06 are done. There are three independent starts: 04-07 (then 04-08), 04-09 (then 04-10), and 04-11.
