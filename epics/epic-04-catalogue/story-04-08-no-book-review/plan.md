# Plan — Story 04-08

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma`, migration `<timestamp>_no_reference_moderation` (after 04-07's), `apps/api/prisma/rollbacks/<same>.down.sql`, `apps/api/prisma/seed.ts`;
- `apps/api/test/migrations/no-reference-moderation.e2e-spec.ts` (new, on the model of `book-editions.e2e-spec.ts`: rows written before the migration, read after);
- API removals and simplifications: `apps/api/src/admin/{admin.module,book-references.controller,book-reference-review.service,book-references.dto,reference-decision-mail}.ts`, `apps/api/src/catalog/{desk-references,edition-review,similar-references,in-stock-copies,seller-editions.service,seller-editions.dto,catalog.module}.ts`, `catalog/public/index.ts`, `apps/api/src/listings/{listing-status,listing-moves,my-listings.service,seller-listings.dto,seller-listings.service,photo-uploads.service,photo-uploads.controller}.ts`, `listings/public/index.ts`, `apps/api/src/common/mail/templates.ts` (reference emails), `apps/api/src/roles-coverage.spec.ts`;
- `.dependency-cruiser.cjs` (the `admin` → `catalog/public`, `listings/public` allowance);
- tests deleted with their feature (`trash`): `apps/api/test/book-reference-review.e2e-spec.ts`, `apps/web/__tests__/admin-catalog.test.tsx`. Updated: `my-books.e2e-spec.ts`, `seller-listings.e2e-spec.ts`, `listing-photos.e2e-spec.ts`, `listing-status.spec.ts`, `apps/web/__tests__/{my-books,admin-desk}.test.tsx`;
- web: `apps/web/components/admin/{desk,desk-row,admin-nav-links,reference-row,reference-detail,merge-picker}.tsx`, `apps/web/components/seller/{my-books,book-row,refused-row-actions,listing-editor}.tsx`, `apps/web/lib/{my-books,admin-references}.ts`, `messages/fr.json` (`adminCatalog`, `myBooks` statuses);
- generated: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts` (`pnpm run generate:api`);
- docs: `docs/roadmap.md`, `docs/design/README.md`, `docs/design/maquette/Admin-guichet*.dc.html`, epic 04 `index.md` Boundaries.

Search anchors: `ReferenceStatus`, `PENDING_REVIEW`, `REFUSED`, `refusedIsbn`, `reviewNote`, `duplicateOf`, `APPROVED_REFERENCE`, `visibleToShop`, `waitingReview`, `WAITING_REVIEW`, `referenceRefused`, `REFERENCE_`, `adminCatalog`, `Fiches livres`.

Execution mode: `STRICT`. A destructive migration of the catalogue (rows deleted, columns dropped) and an admin surface removed. Scout pre-step: `no` (the anchors above are the scout).

Avoid: 03-04's shop decisions, `shops/**`, `AuditEntry` rows (history stays); 04-07's resolution rules.

Validation focus: the migration on a realistic before-state (pending, refused with and without copies, refused ISBNs not given back); the public-copy rule simplified in one place (`in-stock-copies.ts`) with the search p95 budget still held; no dead export left (`lint:deps`, typecheck); rollback.

## Security Questions (for the STRICT review)

- After `APPROVED_REFERENCE` goes, is every copy that becomes public a `PUBLISHED`, in-stock copy of an approved shop? Test a draft and a withdrawn copy of a formerly pending edition: they stay hidden.
- Does any admin route or response still return proposer data (shop email) that was only there for the desk? Remove it with the routes.
- Do `roles-coverage.spec.ts` and the route list stay consistent once the routes are deleted?

## Decisions

- **Décidé par le propriétaire le 05/12/2026:** no review of book sheets; the desk for book sheets is removed entirely; shop applications stay approved by the owner.
- **Pending → public, refused → ordinary or gone** (planner, asked to choose by the coordinator on 05/12/2026). A pending sheet was waiting only for the review that no longer exists, so its copies go online. A refused sheet with no copy is deleted, because it would only pollute the sellers' suggestions. One with copies is kept as an ordinary book, because those copies are the shop's drafts and the shop decides whether to publish them. The refusal reason is dropped with the column: the shop no longer needs it, and the audit log keeps it.
- `proposedByStoreId` kept (04-07), the rest of the moderation columns dropped. A column nobody writes or reads only costs.
- The audit lines of past decisions are not deleted. The journal is append-only.
- **Implementation (06/12/2026):**
  - The migration wraps itself in `BEGIN`/`COMMIT`: `prisma migrate deploy` sends the file without a transaction, and the temporary table of emptied works (`ON COMMIT DROP`) must live until the works are deleted.
- **Refused ISBNs are not given back** (coordinator's decision after the independent review, 06/12/2026; supersedes the first implementation, which gave a free `refusedIsbn` back). A refusal often meant a wrong ISBN: given back, it could hold the real book's ISBN, answer every other shop 409 `ISBN_OTHER_BOOK`, and no desk is left to free it. A formerly refused edition with copies keeps `isbn` NULL; its shop types the ISBN again in « Modifier le livre », under 04-07's checks.
- **A formerly refused work whose copies are all drafts answers its book page with no offer** (review P3-1, accepted). `GET /v1/books/<slug>` does not 404 on a work with no public copy, and draft-only works a shop creates already do the same since 04-07; this is consistent with the owner's 05/12 decision (shop-made sheets public without review). Nothing links to such a page until a copy is published.
- **`editionsText` is recomputed only where it can change** (review P3-5): works with an edition carrying a publisher or an ISBN (what feeds it), and only rows whose text differs.
- `edition-proposal.dto.ts` is renamed `reference-text.ts` (review P3-4): no proposal is left, only the reference text rules. `REFERENCE_DECIDED` keeps its name on purpose (see above).
  - The 409 code `REFERENCE_DECIDED` stays, with a new message (« Ce livre vient de changer : cherchez-le à nouveau… »): it still answers the race where an edition is deleted (left empty by another shop's edit) between the seller's search and the save. Renaming it would churn the client for no user gain.
  - The admin menu entry « Catalogue » is removed from the app: it led only to the book sheets. The board keeps its future nav (Catalogue, Litiges, Versements belong to epic 10).
  - `admin → catalog`, `admin → listings` become forbidden (rule `admin-no-catalog-listings`), so the removed seam cannot come back unnoticed.
  - `reference-fields.tsx`, `lib/edition-proposals.ts` and the `referenceFields` messages are deleted: only the desk's « Corriger la fiche » drew them since 04-07.
  - The new route test (the desk's book-sheet routes answer 404, even for an admin) cannot be red at base: the routes existed. Its proof is the removal itself plus the browser check (404 in the API log).

## Test Plan

- TDD the migration test first (before-state rows, after-state reads), then e2e criteria 5–8, Vitest for « Mes livres » and the desk, rollback run on the test database, `cdt` at 390 and 1440 px as an admin and as a seller.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | pending → public | `apps/api/test/migrations/no-reference-moderation.e2e-spec.ts::a pending edition's published copy is public` (through `bookOffers`, `inStockCopies`, `inStockCopyDetails` of `in-stock-copies.ts`) |
| 2 | refused without copy deleted | `apps/api/test/migrations/no-reference-moderation.e2e-spec.ts::a refused edition without copy is deleted with its empty work` |
| 3 | refused with copy kept, no ISBN | `apps/api/test/migrations/no-reference-moderation.e2e-spec.ts::a refused edition with a draft keeps it, with no ISBN: its refused ISBN is not given back` |
| 4 | refused with withdrawn copy, other ISBNs untouched | `apps/api/test/migrations/no-reference-moderation.e2e-spec.ts::a refused edition with a withdrawn copy stays, with no ISBN; the other ISBNs are untouched` |
| 5 | desk without « Fiches livres » | `apps/web/__tests__/admin-desk.test.tsx::no book sheet chip`; `apps/api/test/conventions.e2e-spec.ts` or a route test: `GET /v1/admin/book-references` 404; `cdt` |
| 6 | « Mes livres » statuses | `apps/web/__tests__/my-books.test.tsx`; `apps/api/src/listings/listing-status.spec.ts` |
| 7 | every reference visible to sellers | `apps/api/test/seller-listings.e2e-spec.ts::another shop's new book is a suggestion` |
| 8 | shop review unchanged | `apps/api/test/shop-review.e2e-spec.ts` (unchanged, green) |
| 9 | rollback | rollback then `prisma migrate deploy` on the test database, recorded in `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge and run `apps/api/prisma/rollbacks/<timestamp>_no_reference_moderation.down.sql` (columns back, every row `APPROVED`, migration row deleted). It is lossy: refusal reasons, pending states and deleted refused rows are not restored. Restore them from a dump taken before the migration if ever needed (no production database exists before epic 12).
