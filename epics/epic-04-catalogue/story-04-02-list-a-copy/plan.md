# Plan — Story 04-02

## Implementation Context

Likely files:
- new `apps/api/src/listings/{listings.module,seller-listings.controller,seller-listings.service,seller-listings.dto,listing-rules}.ts`, `listings/public/index.ts` (empty surface for now), registered in `app.module.ts`;
- `apps/api/src/catalog/public/index.ts` + `catalog/seller-editions.service.ts` (edition search for sellers, reusing `search-query.ts` normalisation);
- `apps/api/src/catalog/in-stock-copies.ts` (`IN_STOCK` gains `l."status" = 'PUBLISHED'`);
- migration `<ts>_listing_status` (status enum, `description`, `sellerRef`, `publishedAt`, CHECKs for lengths, price range and quantity range);
- `.dependency-cruiser.cjs` (rules for `listings` and `catalog/public`, from the epic's `## Boundaries`);
- `apps/api/src/roles-coverage.spec.ts` (new routes); `apps/api/test/seller-listings.e2e-spec.ts`;
- web: `apps/web/app/(seller)/seller/books/new/page.tsx`, `apps/web/components/seller/{listing-form,edition-picker,copy-fields,listing-preview}.tsx`, `apps/web/lib/seller-listings.ts`, `apps/web/lib/navigation.ts` (`sellerBooks`, `sellerBookNew`), `apps/web/__tests__/listing-form.test.tsx`, `fr.json` (`listingForm`);
- regenerated OpenAPI files.

Search anchors: `IN_STOCK`, `approvedShop`, `@Roles('SELLER')`, `COMMISSION_RATE_PERCENT`, `commissionXaf`, `PlaceholderPage`.

Execution mode: `STRICT` (new privileged write, new module and boundary rules, the public-copy rule under every reader path). Scout pre-step: `no`.

Avoid: `apps/web/app/(seller)/seller/stock/**` (epic 05), the book page (04-01 done), identity internals.

Validation focus: ownership (the shop always the caller's), approved-shop gate, server-side rules, DRAFT never public anywhere (search, home, book page, shelf, shop counts).

## Security Questions (for the STRICT review)

- Who may act: SELLER role re-read from the database, shop `APPROVED`; a revoked session refused (02-06's guard).
- Hostile input: unknown fields refused (whitelist), ids UUID, text lengths in DTO and in CHECKs.
- Private data: `sellerRef` never in a reader response (DTO allowlist test).

## Decisions

- Décidé par l'humain le 02/12: approved shops only; price 100–500 000 F whole; opening quantity 1–99 at creation; defects required for `ACCEPTABLE` (≤ 500); `sellerRef` ≤ 40; DRAFT → PUBLISHED ⇄ WITHDRAWN (WITHDRAWN used by 04-06); « Remise » « à venir »; commission from the shared 10 % constant.
- Listing writes are not audit entries: a seller's own catalogue is not a sensitive operation under rule D1.
- Quantity is written into `Listing.quantity` as today; epic 05 turns it into its stock model with an opening-balance movement.

## Test Plan

- TDD e2e for criteria 1–6 and 8; Vitest for the form (preview arithmetic, ACCEPTABLE rule shown before submit, sections absent).
- Browser: `cdt` at 390 and 1440 px with a seller of an approved seed shop (test accounts allowed in dev); then search the title as a reader.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | publish → searchable | `apps/api/test/seller-listings.e2e-spec.ts::a published copy is found by readers` |
| 2 | draft private | `apps/api/test/seller-listings.e2e-spec.ts::a draft is in no reader answer` |
| 3 | access | `apps/api/test/seller-listings.e2e-spec.ts::pending shop, reader and visitor are refused`; `apps/api/src/roles-coverage.spec.ts` |
| 4 | rules | `apps/api/test/seller-listings.e2e-spec.ts::price, quantity, defects and reference rules` |
| 5 | unknown fields | `apps/api/test/seller-listings.e2e-spec.ts::the shop is always the caller's` |
| 6 | edition search | `apps/api/test/seller-listings.e2e-spec.ts::sellers find approved editions out of stock too` |
| 7 | form and preview | `apps/web/__tests__/listing-form.test.tsx::preview at 10 % and Remise à venir`; `cdt` |
| 8 | epic 06 suites | `apps/api/test/{search,books,home,shelf,stores}.e2e-spec.ts` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; the migration's columns stay harmless (every listing `PUBLISHED` reads as before if the seam rule is reverted with it).
