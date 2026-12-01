# Plan — Story 03-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + one migration (`Store` application fields and enums, `AuditEntry`); `apps/api/prisma/seed.ts` (seed shops `APPROVED`);
- `apps/api/src/shops/{shops.module,shop-application.controller,shop-application.service,shop-application.dto,slug}.ts`, `apps/api/src/shops/public/index.ts` (the approved-shop SQL predicate, the review service the admin calls);
- `apps/api/src/shops/public-stores.controller.ts` (`GET /v1/stores/{slug}`, minimal; story 03-05 grows it);
- `apps/api/src/audit/{audit.module,audit.service}.ts`, `apps/api/src/audit/public/index.ts`;
- `apps/api/src/identity/public/{index,role-grants}.ts` (new `RoleGrants.promoteToSeller(userId, tx)`, reusing the no-downgrade rank of `identity/scripts/grant-role.ts`);
- `apps/api/src/admin/shop-applications.controller.ts` (`@Roles('ADMIN')`), `admin.module.ts`;
- `apps/api/src/catalog/in-stock-copies.ts` (the approved-shop filter only);
- `apps/api/test/shops.e2e-spec.ts`;
- `.dependency-cruiser.*` (the epic's boundaries, once approved);
- `apps/web/app/(onboarding)/layout.tsx`, `apps/web/app/(onboarding)/sell/onboarding/page.tsx`, `apps/web/app/(admin)/admin/page.tsx`, `apps/web/app/(reader)/stores/[slug]/page.tsx`, `apps/web/lib/{shops,navigation}.ts`, `apps/web/messages/fr.json`;
- `docs/project-context.md` (shops exist), regenerated `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`.

Search anchors: `RolesGuard`, `@CurrentUser`, `SessionUser` in `identity/public`; `RANK` in `grant-role.ts`; `STORE_COLUMNS`, `shopsInStock` in `in-stock-copies.ts`; `RoleSection` and `requireRole` in `apps/web`; `roles-coverage.spec.ts`.

Execution mode: `STRICT` (a migration, role promotion, a new admin action, the public visibility rule). Scout pre-step: `no`.

**Before starting:** epic 06 landed on `develop`; `git fetch && git merge origin/develop`. The epic's `## Boundaries` approved.

Avoid: identity internals beyond adding `RoleGrants` to `identity/public`; the epic 06 queries other than the approved filter in `in-stock-copies.ts`.

Validation focus:
- the visibility rule: a pending shop's copies absent from search, home and book page (e2e);
- the promotion in the same transaction as the approval and the audit entry; no downgrade;
- 401/403/409 on the admin routes; the pipe refuses `ownerId`, `status`, `slug`;
- dependency-cruiser fails on a forbidden import (tried once, reverted).

## Security Questions (for the STRICT review)

- Who may act: any signed-in account on its own application (session user id only); admins on the queue (`@Roles('ADMIN')`, re-read from the database on every request, story 02-03).
- Hostile input: name, city, district (trimmed, lengths, city from the fixed list); route ids (UUID).
- Private data: the owner's name is shown to admins only; nothing of a pending shop reaches a public response.
- Proof: criteria 1–6 as e2e on the real test database.

## Decisions

- **The application is the `Store` row** with a status, not a separate table: the admin approves the very row that becomes public, and story 03-07 edits the same row. Alternative (a `SellerApplication` copied into `Store` on approval) rejected: two copies of the same fields.
- **The whole application schema lands here**, nullable, so stories 03-03 and 03-05 add no migration and can run beside 03-02.
- **Onboarding at `/sell/onboarding`**, in its own route group: `/seller/*` is gated to SELLER/ADMIN.
- **Promotion goes through `identity/public`**: `shops` never writes `User.role`.
- **Seed shops have no owner**: dev data, approved; a real shop always has one.

## Test Plan

- TDD: e2e first for criteria 1–6 (two users and an admin, the real test database).
- Unit: slug generation (accents, clash suffix, empty).
- Web Vitest: the onboarding page's three states; the admin list.
- Browser: `cdt` at 390 and 1440 px with existing test accounts (reader, admin), apply → approve → `/seller`.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | apply, one per account | `apps/api/test/shops.e2e-spec.ts::a reader applies once; a second application is 409` |
| 2 | pending is invisible | `apps/api/test/shops.e2e-spec.ts::a pending shop and its copies are invisible to visitors` |
| 3 | approve → seller, audit, public | `apps/api/test/shops.e2e-spec.ts::approval promotes the owner, journals it and publishes the shop` |
| 4 | admin routes closed | `apps/api/test/shops.e2e-spec.ts::admin routes answer 401, 403, 409` |
| 5 | no downgrade | `apps/api/test/shops.e2e-spec.ts::an admin owner stays admin` |
| 6 | seed approved, epic 06 green | `apps/api/test/search.e2e-spec.ts`, `apps/api/test/home.e2e-spec.ts` unchanged |
| 7 | unconfirmed email refused | `apps/api/test/shops.e2e-spec.ts::an unconfirmed email cannot apply` |
| 8 | browser path | `apps/web/__tests__/onboarding.test.tsx::three states`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

First, list the accounts an approval promoted (the script drops `Store.ownerId` and `AuditEntry`, so nothing records them afterwards): `SELECT u.email FROM "Store" s JOIN "User" u ON u.id = s."ownerId" WHERE s.status = 'APPROVED' AND u.role = 'SELLER'`. Then revert the merge and run the down script in one transaction: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261201181000_shop_applications.down.sql`. It drops the application columns and `AuditEntry` (applications and the audit trail are lost; promoted sellers keep their role: demote each listed account with `pnpm role:grant reader <email> --allow-downgrade` if needed), and its last statement deletes the migration's `_prisma_migrations` row so a later `migrate deploy` applies it again (no `prisma migrate resolve --rolled-back`: Prisma refuses it on an applied migration).

## Decisions (implementation, 01/12/2026)

- **`Store.status` defaults to `APPROVED`, guarded by a CHECK.** The ownerless seed and test shops stay public with no change (criterion 6: the epic 06 suites unchanged, they create shops without a status). The risk of a default that publishes is closed in the database: CHECK `Store_owned_approved_reviewed` refuses an owned shop APPROVED without `reviewedAt` and `reviewedById`, and the application service always writes PENDING. Alternative (default PENDING, backfill APPROVED) rejected: every existing test and the seed would need a status.
- **`ShopReviewModule` without controllers, exported by `shops/public`, imported by `AdminModule`.** `roles-coverage.spec.ts` treats every module reachable from `AdminModule` as admin space: importing `ShopsModule` (with its public and applicant routes) would put them under the admin rule.
- **Owner and reviewer FKs `ON DELETE RESTRICT`, audit without FK.** Accounts are soft-deleted (02-06); a hard delete of an owner or of the admin who reviewed a shop must be deliberate. The reviewer was `SET NULL` at first (review round 1): CHECK `Store_owned_approved_reviewed` refused the NULL on an approved shop anyway, so the delete failed with a misleading error; RESTRICT says it plainly. Relaxing the CHECK instead was rejected: an approved shop keeps who approved it. The journal outlives what it names.
- **Approval re-checks the owner inside the transaction** (`RoleGrants.promoteToSeller` answers null for a deleted account → 409 `OWNER_GONE`, rolled back): no public shop without a live owner.
- **A book whose copies are all in non-approved shops answers as a book no shop ever listed** (200, `listing: null`, review round 1). The reviewer's fix asked for 404, but 06-03 answers 200 `listing: null` for a book with no copy (the book exists in the reference catalogue): a 404 only when the copy is pending would tell a visitor a pending shop holds it. Same answer, nothing to tell apart.
- **Specialities from board Vendeur-inscription** (Littérature africaine, Jeunesse, Neuf, Occasion, Scolaire, BD & mangas, Universitaire, Anglais), not the rayons: the board's own list. 03-03 may revisit before any data exists.
- **City labels shared with the search** (`search.filters.cities`, through `cityNames()` in `lib/shops.ts`); the form receives them as props, so the client bundle carries only `onboarding`.
- **The scans of every copy in stock filter the approved shop by its id, not by a join on its status** (`inApprovedShop(l."storeId")` in `shops/public`: `NOT IN` the shops not approved, a hashed subplan), in `inStockCopies` (search) and `inStockCopyDetails` (home). Cause (CI run 46747573443, p95 rayonNewest 137 ms, every kind 3–6× develop's): CI's fresh database has no statistics on `Store.status` (the column is new, the table small, autovacuum never analyses it, the test analyses Book and Listing only). The planner then took `JOIN "Store" s … AND s.status = 'APPROVED'` for one shop (default equality selectivity), started from the new `Store_status_submittedAt_idx`, read the copies shop by shop (bitmap scan × 58) and every book by its key (20 041 index lookups): 94 870 buffers instead of ~5 000, 75 ms of execution for rayon by newest instead of ~40. With statistics the join was only a hash join (+3 ms). Reproduced locally by clearing Store's statistics in `binah_e0301_test`: the perf test failed (p95 75–126 ms, every kind) before, passes after (≤ 79 ms). `NOT IN` keeps the estimate near every copy whatever the statistics, and one hash probe per copy whatever the number of hidden shops. Rejected: `<> ALL (ARRAY(…))` (as fast now, but linear in hidden shops: 108 ms p50 with 500 pending shops); `NOT EXISTS` (an anti-join whose estimate collapses the same way without statistics); `ANALYZE "Store"` in the test or the migration (hides it in CI, not in a production table too small to be auto-analysed; the migration runs on an empty table); an index (the plan was wrong, not missing one). The shop-level fragments (facets, a page's copies, the book page, shops in stock) keep the join on `approvedShop()`: they read a page or a few shops.

## Review findings

### Round 1 — FAIL (STRICT: architecture, tests, security deep)

- [x] P2 apps/api/src/catalog/books.service.ts:16-37 — the book page reads every listing with its store and no status filter: `/v1/books/<slug>` would show a PENDING or REFUSED shop's copy, name and slug (human decision: « ses exemplaires nulle part (recherche, accueil, fiche livre) ») — fix: after 06-03 merges into develop, route the book page's copies (`bookCopies(bookId)`) and the rayon rail (`COPIES_WITH_BOOKS`/`toItem`) through `approvedShop()` in `in-stock-copies.ts`; the book answers 404 when its only copies are in non-approved shops; add those lines to the « pending invisible » e2e (`/v1/books/<slug>` and the rail); restore criterion 2's wording to include the book page → fixed after merging 06-03: `bookCopies` keeps approved shops only (`approvedShop()` in `in-stock-copies.ts`); the rail already reads `inStockCopyDetails` (filtered). One deviation, recorded in Decisions: the book answers 200 exactly as a book no shop ever listed (`listing: null`), not 404 — 06-03 answers 200 for an unlisted book, so a 404 would reveal that a pending copy exists. e2e « pending invisible »: `/v1/books/<slug>` (also with `?listing=<pending copy>`) has no copy and the same keys as a never-listed book, and the rayon rail of a neighbour book leaves the copy out; « approval » e2e: the book page then shows the copy and its shop. Criterion 2 restored to include the book page
- [x] P3 apps/api/src/catalog/in-stock-copies.ts:65-66 — two `/**` openers left by the merge — fix: remove the stray one → fixed: stray opener removed
- [x] P3 the reviewer foreign key `ON DELETE SET NULL` contradicts CHECK `Store_owned_approved_reviewed`: deleting the reviewer acts as RESTRICT with a misleading error — fix: make the FK `ON DELETE RESTRICT` (accounts are anonymised, never deleted) and test it, or relax the CHECK; record the choice in Decisions → fixed: FK `ON DELETE RESTRICT` (migration + schema), Decisions updated; migration e2e « deleting the reviewer is refused by Store_reviewedById_fkey »
- [x] P3 the migration is dated tomorrow (20261202…) — fix: rename it to a timestamp after every migration on develop at merge time (06-02 is 20261201120000; the cities PR adds 20261201180000) and not in the future; update the rollback file name and the migration test → fixed: renamed `20261201181000_shop_applications` (after 20261201180000 of the cities and 06-06 branches), rollback file and migration test follow
- [x] P3 `getPendingShops` (web admin) throws on 403: every reader/seller opening `/admin` logs a server error behind the « réservé » state — fix: treat 401/403 as the reserved state without logging an error; test it → fixed: 401 → `signedOut`, 403 → `forbidden` (page renders nothing, the layout says « réservé »); `onboarding.test.tsx` « a reader or a seller (403) … no server error »
- [x] P3 shop name and district accept control and format (bidi) characters: a NUL byte is a 500, bidi characters reach the admin queue and public page — fix: refuse control/format characters at the API boundary (same approach as search's control-character refusal) with a clear French message; e2e → fixed: 400 `INVALID_SHOP_TEXT` naming the fields, before any write (`SHOP_TEXT_FORBIDDEN`, same pattern in packages/shared and the form: `nameHidden`/`districtHidden`); e2e NUL/ZWSP/bidi/ESC, shared and web tests
- [x] P3 the form accepts any Unicode letter but the API slug keeps only Latin letters: a Greek/Arabic/CJK name passes the form then gets a 400 with a false message — fix: make form and API agree (one shared rule in packages/shared) and a truthful message; test both → fixed: `shopNameHasSlug` in packages/shared (the form), agreement with the API's `slugify` checked in shop-rules.spec.ts on Latin/Greek/Arabic/CJK/Cyrillic/ligatures; truthful message « au moins une lettre latine (a à z, accents compris) ou un chiffre » on both sides; e2e Greek and CJK names
- [x] P3 the `SHOP_APPROVED` audit line stores the owner's role after approval but not before (rule D1: old and new value) — fix: record both; assert it in the e2e → fixed: `promoteToSeller` answers `{ before, after }` (before read atomically from the conditional update's count); e2e asserts `before.ownerRole` READER and ADMIN
- [x] P3 `ShopReviewModule` builds its own `RoleGrants` instead of importing identity's — fix: export it from identity's public interface (module/provider) and import it; no direct construction → fixed: `RoleGrantsModule` in identity/public, imported by `ShopReviewModule`
- [x] P3 city chips are hand-made native radios although `packages/ui` has `ToggleGroup` — fix: use the shared ToggleGroup (keyboard, 390/1440) → fixed: `ToggleGroup` single (radiogroup, arrow keys) from packages/ui; onboarding test checks `aria-checked` and the city sent
- [x] P3 tests: nothing sends two applications at once from the same account — fix: a concurrency e2e (two parallel POSTs → one 201, one 409, one shop) → fixed: e2e « two applications at once from one account: one shop, the other 409 »

### Round 2 — PASS (architecture, tests, security deep)

- [x] P3 apps/api/src/shops/shop-application.service.ts:110-119 — `nextSlug` counts slugs of shops in every status, so an applicant whose name clashes gets `<base>-2` back, which reveals that a shop with that slug exists even when it is only PENDING (the story decided nothing of a shop is public before approval). — fix: leave `slug` out of `ShopApplicationDto` (and the web types/UI) until the shop is approved, if the web does not need it before approval; otherwise record the residual disclosure in `## Decisions` with its reach. Prefer the code fix if it is small and clean; add/adjust the test that proves the applicant response has no slug while PENDING. → fixed: `ShopApplicationDto.slug` is `string | null`, null until APPROVED (`toDto` in the service; the web never read it); OpenAPI and client regenerated; e2e « a reader applies once » asserts `slug: null` on POST and GET while pending (the stored slug read from the database), « a name clash » asserts neither applicant's response carries a slug nor the first one's, « approval » asserts the owner gets the slug once approved; web fixture follows
- [x] P3 epics/epic-03-shops/story-03-01-apply-approve-publish/tasks.md:69 — the follow-up note covers only a PENDING shop whose owner deleted their account; an APPROVED shop whose owner deletes their account (02-06 soft delete) stays public with its copies in search/home/book page and nothing records it. — fix: widen the follow-up note to cover APPROVED shops and assign it to story 03-04 (no code change here). → fixed: the follow-up covers PENDING and APPROVED shops of a deleted owner, assigned to 03-04

### Round 3 — FAIL (correctness, edge cases, migration integrity, concurrency, UX/a11y, performance)

- [x] P2 apps/api/prisma/rollbacks/20261201181000_shop_applications.down.sql:4 — Runbook step 2 (`prisma migrate resolve --rolled-back 20261201181000_shop_applications`) cannot work: Prisma marks only a *failed* migration as rolled back (P3012 « cannot be rolled back because it is not in a failed state »). After step 1 the schema has no application columns while `_prisma_migrations` still records the migration as applied, so a later `migrate deploy` skips it and every catalogue query fails on `Store.status`. Same flaw in the 06-02 rollback (`20261201120000_catalogue_reference.down.sql:4`) and in tasks.md:76 / plan.md `## Rollback`; the migration e2e only replays the SQL. — fix: end the down script with `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261201181000_shop_applications';` (same `psql -1` transaction); drop step 2 from the runbook, tasks.md and plan.md; the migration e2e creates a stub `_prisma_migrations` row and asserts the script removes it; same for 06-02 → fixed: both down scripts end with the `DELETE` of their own row, their runbook is the single `psql -v ON_ERROR_STOP=1 -1 -f` line (with why `resolve --rolled-back` is not used); tasks.md Rollback Notes, plan.md `## Rollback` and 06-02's tasks.md say the same; `shop-applications.e2e-spec.ts` and `condition-alignment.e2e-spec.ts` create Prisma's `_prisma_migrations` table with the migration's row and the previous one, and assert after the rollback that only the previous one is left (then the migration applies again)
- [x] P2 apps/web/components/onboarding/shop-application-form.tsx:142-143,165-170 — after a refused send, field errors are plain `<p>` (no `role="alert"`) and focus stays on « Envoyer la demande »: nothing announced, nothing moves (WCAG 3.3.1 / 4.1.3); `auth-form.tsx` focuses the first invalid field and the account forms key `role="alert"` errors by attempt. — fix: focus the first field in error (name → city group's first item → district); each field error `role="alert"` with `key={attempt}`; Vitest case → fixed: `focusFirstInvalid` after each refusal (name, the city group's first radio, district), field errors `role="alert"` `key={attempt}` (re-announced on each try); `onboarding.test.tsx` « a refused send announces each error and moves focus to the first invalid field: name, then city, then district » (three alerts, a new node on a second send, focus on each field in turn)
- [x] P3 apps/web/components/admin/approve-shop-button.tsx:205 — every row's button is named « Valider »: a screen-reader user cannot tell which shop each approves. — fix: `aria-label` with the shop name → fixed: `aria-label` « Valider {name} » (`adminDesk.applications.approveNamed`), visible text still « Valider »; the admin list test finds « Valider Page Neuve »
- [x] P3 apps/web/components/admin/approve-shop-button.tsx:193-202 — one tap publishes the shop and promotes its owner, with no confirmation and no undo; ui-rules.md asks for an AlertDialog/AlertOverlay at the risky action. — fix: confirm through `AlertOverlay` → fixed: « Valider » opens the shared `AlertOverlay` (« Valider Page Neuve ? », « Elle sera en ligne et son propriétaire deviendra libraire. », Annuler / Valider): centred dialog on desktop, bottom drawer at ≤ 700 px; tests « « Valider » asks first (AlertOverlay)… » (cancel sends nothing, confirm approves) and « confirms in a bottom drawer at 390 px »
- [x] P3 apps/web/lib/shops-client.ts:168 — every 409 maps to `notPending` (« Cette demande a déjà été traitée. »), `OWNER_GONE` included: the admin is told it was handled when nothing happened. — fix: read `error.code`, `OWNER_GONE` gets its own message → fixed: a 409 reads `error.code`; `OWNER_GONE` → `ownerGone` (« Le compte qui a demandé cette boutique n’existe plus. », `adminDesk.applications.errors.ownerGone`, error toast); test « a 409 says why: already reviewed, or the owner's account is gone » (client mapping and the toast in the page)
- [x] P3 apps/web/components/onboarding/shop-application-form.tsx:159-162,182-186 — « Renvoyer le lien » has no pending state (a double tap sends twice) and its failure line is not in a live region. — fix: disable while running, failure in `role="alert"` → fixed: state `sending` disables the button (`aria-busy`) and ignores a second tap; the failure is `role="alert"` with its own message (`onboarding.errors.resendFailed`, « Le lien n’a pas pu être envoyé. Réessayez. », instead of the application's « La demande n’a pas pu être envoyée »); test « « Renvoyer le lien » waits while it runs (one link per tap) and announces a failure »
- [x] P3 apps/api/prisma/seed.ts:195-197 — the seed upserts by slug with `status: 'APPROVED'`: an applicant's shop holding a seed slug gets its name, district and city overwritten, and the CHECK `Store_owned_approved_reviewed` aborts the seed. — fix: upsert only ownerless shops, skip with a warning when the slug is owned → fixed: `seedShop` creates a missing shop, updates an ownerless one, and leaves an owned slug untouched with a warning (its copies are not seeded); `seed-guard.e2e-spec.ts` « development seed shops » (create, update ownerless, owned slug skipped with no write and a warning); the e2e global setup reseeds the test database through it


### Round 4 — PASS (STRICT: architecture, security, tests deep; correctness, migration, concurrency, a11y)

- [x] P3 apps/api/prisma/rollbacks/20261201181000_shop_applications.down.sql:10 (also plan.md `## Rollback`) — the runbook says to demote promoted sellers « with `role:grant reader` if needed », but `grant-role.ts` refuses SELLER → READER without `--allow-downgrade`, and the script drops `Store.ownerId` and `AuditEntry`, so nothing records who was promoted once it has run. — fix: a pre-step listing them before running the script (`SELECT u.email FROM "Store" s JOIN "User" u ON u.id = s."ownerId" WHERE s.status = 'APPROVED' AND u.role = 'SELLER'`), and `role:grant reader <email> --allow-downgrade` everywhere → fixed: the down script header, plan.md `## Rollback` and tasks.md Rollback Notes start with that query (run while `ownerId` exists), then the script, then `pnpm role:grant reader <email> --allow-downgrade` for each listed account (the form `grant-role.ts` prints in its usage)
- [x] P3 apps/web/components/admin/approve-shop-button.tsx:25,33,42 — after a confirmed approval the overlay returns focus to the disabled « Valider », then `router.refresh()` removes the row: focus falls to `<body>` (WCAG 2.4.3). — fix: move focus to a stable target after the refresh (next row's « Valider », else the list heading with `tabIndex={-1}`); Vitest case → fixed: on success and on `notPending` the button picks the next row's « Valider » (`data-approve-shop`), else `#applications-title` (now `tabIndex={-1}`), and focuses it after `router.refresh()`; both targets sit outside the removed row, so they survive the refresh. `onboarding.test.tsx` « after a confirmed approval, focus moves to the next row's « Valider », else to the list heading » (fails with the focus call removed)
- [x] P3 apps/api/src/identity/public/role-grants.ts:5-6 — two stacked JSDoc blocks: the `ROLE_RANK` comment sits on `RoleChange`, so `ROLE_RANK` has no doc. — fix: move it above `export const ROLE_RANK` → fixed: moved
