# Plan — Story 06-03

## Implementation Context

Likely files:
- `apps/api/src/catalog/{books.service,books.controller,book-page.dto}.ts` (the P5 decision lives in the service, in one function with its own unit test);
- `apps/api/src/catalog/book-page.spec.ts` (the P5 rule as a pure function), `apps/api/test/books.e2e-spec.ts` (extended);
- `apps/web/app/(reader)/books/[slug]/{page,copy-details,other-copies}.tsx`, `apps/web/lib/books.ts`;
- `apps/web/__tests__/book-page.test.tsx` (extended);
- `apps/web/messages/fr.json` (condition explanations, P5 lines, details labels);
- regenerated `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`.

Search anchors: `findBookPage` (current default-listing rule), `getBookPage`, `packages/ui/src/components/{tap-row,overlay,glass-bar,rail,book-cover,states}.tsx`, the listing card of 06-01.

Execution mode: `STANDARD` (public read; no schema, no auth). TDD for the P5 rule, which is a business rule. Scout pre-step: `no`.

Avoid: identity; the shelf heart (06-06); any cart call.

Validation focus:
- the API never sends other shops when the copy has 2 or more in stock (the rule is enforced server-side; hiding in the UI is not enough);
- same-shop copies never count as other shops;
- canonical address.

## Technical Notes

- Write the rule as `whatThePageMayShow(copy, otherInStockCopies)` returning `{ lastCopy, otherShopsCount?, otherCopies? }`, unit-tested on its own, then used by the service.
- Adding fields to `BookPageDto` and an optional query parameter is not a breaking change for `pnpm run api:check`; the old `listing` field keeps its shape plus `id`.

## Decisions

- **The rule P5 is computed by the API.** The response carries only what the page may show, so a future client (or a bug in this one) cannot display a comparator.
- **The « Du même rayon » cards name a shop and a price, not « dès X F ».** The board writes « dès », the rule P5 and the brief §7.1 forbid it on cards; the rule wins (RULES.md: business rules first).
- **A stale or foreign `listing` falls back to the default copy** rather than a 404: a shared link to a sold copy should still show the book.

## Test Plan

- Unit: the P5 function, red first, for quantities 0, 1, 2 and same-shop copies.
- API e2e: criteria 1–4 on the test database.
- Web: Vitest for criteria 5–8 with fixtures; `cdt` at 390 and 1440 px (drawers, rail, sold-out state).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | stock ≥ 2: no other shop | `apps/api/src/catalog/book-page.spec.ts::two or more in stock shows no other shop`; `apps/api/test/books.e2e-spec.ts::no other shop with stock 3` |
| 2 | last copy count | `apps/api/src/catalog/book-page.spec.ts::last copy counts other shops only` |
| 3 | sold out lists others | `apps/api/test/books.e2e-spec.ts::sold out lists the other shops' copies, cheapest first` |
| 4 | default copy, canonical address | `apps/api/test/books.e2e-spec.ts::no or foreign listing gives the default copy`; `apps/web/__tests__/book-page.test.tsx::address names the copy shown` |
| 5 | last-copy line | `apps/web/__tests__/book-page.test.tsx::last copy line only for quantity 1`; `cdt` |
| 6 | sold-out state | `apps/web/__tests__/book-page.test.tsx::sold out disables and lists other copies` |
| 7 | mobile drawers | `apps/web/__tests__/book-page.test.tsx::rows open drawers on mobile`; `cdt` at 390 px |
| 8 | no placeholder rows | `apps/web/__tests__/book-page.test.tsx::missing details are left out` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; no schema change.
