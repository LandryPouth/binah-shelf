# Plan — Story 11-05

## Implementation Context

Likely files:
- a migration (answer condition, availability, `bookId`; the shop's last visit of the requests) and its rollback file;
- `apps/api/src/requests/{seller-requests.controller,seller-requests.service,suggested-price}.ts`;
- `apps/api/src/listings/public/index.ts` (export « did this shop ever list this book »);
- `apps/api/test/seller-requests.e2e-spec.ts`;
- `apps/web/app/(seller)/seller/requests/page.tsx`, `apps/web/components/seller-requests/*`, the add-book form's prefill (`apps/web/app/(seller)/seller/books/new/*`, search params only);
- `apps/web/components/shell/seller-navigation.tsx` (« Demandes » count);
- `apps/web/messages/fr.json` (`sellerRequests`);
- regenerated OpenAPI files.

Search anchors: `ownApprovedShop`, `othersPriceRange`, `my-listings.service.ts`, `seller-navigation.tsx`, `/seller/books/new`.

Execution mode: `STANDARD` (shop-scoped reads and writes on 11-01's module; the gate is `ownApprovedShop`, already proven). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/reader-*`, `/requests` (11-04 runs in parallel); the add-book form's validation (unchanged, prefill only).

Validation focus:
- city scoping and roles;
- the accepted-condition rule;
- the green dot never reveals another shop's history;
- P4 untouched.

## Decisions

- **Owner decision 1** (recommended answer): an answer is an offer; putting the copy on sale goes through the normal form with its photo.
- **The suggested price is a hint**, the shop's field is free. Median of in-stock offers, else the budget.

## Test Plan

- TDD: e2e for tabs, green dot, condition rule, link to book, roles and city.
- Web Vitest: rows, inline form, « Mes réponses », the navigation count.
- Browser: `cdt` at 390 and 1440 px with an existing shop test account.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | green dot | `apps/api/test/seller-requests.e2e-spec.ts::mine-shelves lists books the shop had` |
| 2 | accepted condition | `apps/api/test/seller-requests.e2e-spec.ts::condition must be accepted` |
| 3 | link to book | `apps/api/test/seller-requests.e2e-spec.ts::answer links an unlinked request` |
| 4 | put on sale | `apps/web/__tests__/seller-requests.test.tsx::put on sale prefills the form` |
| 5 | roles and city | `apps/api/test/seller-requests.e2e-spec.ts::roles and other city` |
| 6 | boards | `apps/web/__tests__/seller-requests.test.tsx::tabs and inline answer`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops the added columns, and deletes the migration's `_prisma_migrations` row. Answers keep their price.
