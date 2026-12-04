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
- `Listing.status` defaults to `PUBLISHED` (and `publishedAt` to now) in the database and the Prisma schema, so every copy written without them (the seed, epic 06's fixtures) stays public as before — criterion 8 with the suites unchanged. The listings module always writes both. Risk recorded: a future writer that forgets `status` publishes; only `listings` writes `Listing`, held by `apps/api/src/listings/listing-writes.spec.ts` (review 1: a write through the client or in SQL outside `src/listings/` fails the suite; dependency-cruiser cannot see a Prisma model).
- The public-copy rule lives in `in-stock-copies.ts` only: `IN_STOCK` = `PUBLISHED` and quantity > 0; `bookCopies` (the book page, sold-out copies included) and `copyDetails` keep `PUBLISHED` only; `copiesWithStock` (the shelf) leaves a DRAFT out and answers a WITHDRAWN copy as not in stock (« plus disponible », 04-06). The shelf's « keep » follows (`isReachable`: a draft is 404).
- No DB CHECK for « defects required when ACCEPTABLE »: the seed and older copies are ACCEPTABLE without defects; the API enforces it. The other rules are CHECKs too (`Listing_priceXaf_range`, `Listing_quantity_max` ≤ 99 — epic 05 may widen it, `Listing_description_length`, `Listing_sellerRef_length`, `Listing_published_dated`).
- Texts are measured in code points (as Postgres `char_length`), trimmed and spaces collapsed; a control or format character is refused; an empty text is none. One rule set in `packages/shared` (`LISTING_RULES`) and `apps/api/src/listings/listing-rules.ts`, held equal by `listing-rules.spec.ts`. Review 1: one counter only — the API's `charLength` of `common/validation/char-length.ts` (PR #45), the web's `charLength` of `packages/shared/src/text.ts`, held equal by `listing-rules.spec.ts`; the forbidden characters are `SHOP_TEXT_FORBIDDEN`'s.
- Rule errors answer 400 `VALIDATION_FAILED` with `details` naming each field (the API's one validation shape), plus 403 `SHOP_NOT_APPROVED`, 404 `EDITION_NOT_FOUND`, 400 `INVALID_QUERY`.
- The shop gate is read `FOR SHARE` in the same transaction as the insert (`shops/public` `ownApprovedShop`): an approval taken away meanwhile waits for the write, never lands after it. The routes are `@Roles('SELLER')` only (an admin has no shop): 403 `FORBIDDEN` for an admin.
- `GET /v1/seller/editions` is gated by the approved shop too (only approved sellers list copies), and `GET /v1/seller/listings/shop` answers the shop's name for the preview (the page reads it with the visitor's cookies, RULES.md).
- The edition search reuses the reader search's matching (`matches`, `rank`, `normaliseQuery` exported from `search.service.ts`) on `Book` joined to `BookEdition`, never through copies; an ISBN puts its own edition first; at most 10.
- Entry point: the seller bar's existing « Ajouter un livre » button (on every seller page, `/seller` included) now leads to `/seller/books/new` instead of `/seller/stock`; `/seller/page.tsx` is left untouched for PR #45. « Mes livres » in the crumb is text until 04-06 builds `/seller/books`; the « Livres » tab lights up under `/seller/books`.
- Condition names are the app's (`book.conditions`): « Acceptable », not the board's « Correct », so seller and reader read one word — the app-wide label of epic 06's filters and the condition explainer (review 1, kept; the board is corrected in a docs PR). « Remise » says « à venir » in lower case, as the criterion.
- The approval gate's `FOR SHARE` is proven with two connections (`seller-listings.e2e-spec.ts` « an approval taken away meanwhile waits… »: the second connection's `UPDATE` gets `lock_not_available` while the write's transaction holds the shop).
- The seller edition search keeps the two-letter minimum the board's hint implies and is held to the search's p95 budget (< 100 ms on 20 000 books, CI=true) in `search.e2e-spec.ts`, like 06-02. The search field takes at most `SEARCH_RULES.queryMax` characters; a 400 `INVALID_QUERY` is said at the field, with no « Réessayer ».
- The form stays on the page after a send (toast, then empty for the next book); the published toast carries « Voir sa page » (`/books/<slug>?listing=<id>`). The preview is under the form on a phone, as on the board.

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
