# Plan — Story 06-06

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`ShelfItem`);
- `apps/api/src/shelf/{shelf.module,shelf.controller,shelf.service,shelf.dto}.ts`, registered in `app.module.ts`; it reads copies through an exported method of `apps/api/src/catalog` (e.g. `CatalogService.copiesByIds`), never the catalog's Prisma models directly;
- `apps/api/test/shelf.e2e-spec.ts`;
- `.dependency-cruiser.*` (the epic's boundaries for `shelf`, once approved);
- `apps/web/app/(reader)/shelf/page.tsx`, `apps/web/components/shelf/*`, `apps/web/components/catalog/keep-heart.tsx`, `apps/web/lib/shelf.ts`;
- `apps/web/app/(reader)/books/[slug]/page.tsx` (the heart only);
- `apps/web/__tests__/shelf.test.tsx`;
- `apps/web/messages/fr.json`;
- regenerated `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`.

Search anchors: `apps/api/src/identity/public/index.ts` (guard, `@CurrentUser`, `SessionUser`), 02-02's private-page helper in `apps/web/lib/session.ts`, `modalHref` in `apps/web/lib/overlays.ts`, `apps/api/test/auth.e2e-spec.ts` (signing a test user in, existing helpers), the toaster of 02-08.

Execution mode: `STRICT` (a new endpoint over user-owned rows, a migration, a new module). Scout pre-step: `no`.

**Before starting:** check 02-02 is on `develop` (`ai-flow status` shows it done and landed), then `git fetch && git merge origin/develop`. If it is not, stop: this story waits.

Avoid: identity internals (no import outside `identity/public`); `/v1/me*` (02-06's namespace); the account page.

Validation focus:
- ownership: every query is filtered by the session's user id, proven by a two-user e2e;
- idempotency of keep and remove;
- the dependency-cruiser rule actually fails on a forbidden import (tried once, reverted);
- no flash of the wrong heart state.

## Security Questions (for the STRICT review)

- Who may act: the signed-in reader, on their own rows only; enforced by the guard and a `where: { userId: session.userId }` in every query.
- Hostile input: `listingId` (UUID, validated), any extra field (refused by the pipe).
- Private data: the shelf reveals reading interests; it is never public, never logged beyond the existing safe keys, never in another user's response.
- Proof: criteria 2–4 as e2e on the real test database.

## Decisions

- **A kept item is a listing**, from the brief §7.1 (a favourite card is one shop's copy). When the copy sells out the reader still sees it, and 06-03's sold-out state offers the other shops.
- **`/v1/shelf`, not `/v1/me/shelf`**: `/v1/me*` belongs to identity's controllers (02-06); a separate prefix keeps the two modules apart.
- **No automatic keep after sign-in**: an intent carried across the sign-in redirect is more code and more surprise than one more tap.

## Test Plan

- TDD for ownership and idempotency (e2e, failing first, two users).
- Web Vitest for the heart (optimistic, rollback) and the shelf states.
- Browser: `cdt` signed in with an **existing** test account (never create one) at 390 and 1440 px; signed-out heart → modal → back.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | keep twice, one row | `apps/api/test/shelf.e2e-spec.ts::keep is idempotent and listed once` |
| 2 | another reader | `apps/api/test/shelf.e2e-spec.ts::reader B never sees or removes A's copy` |
| 3 | no session, no user id | `apps/api/test/shelf.e2e-spec.ts::401 without session, userId field refused` |
| 4 | unknown listing, full shelf | `apps/api/test/shelf.e2e-spec.ts::unknown listing 404, 501st copy 409` |
| 5 | signed-out heart | `apps/web/__tests__/shelf.test.tsx::signed-out heart opens sign-in with next`; `cdt` |
| 6 | optimistic heart | `apps/web/__tests__/shelf.test.tsx::heart turns on, rolls back with a toast` |
| 7 | shelf page from the boards | `apps/web/__tests__/shelf.test.tsx::kept copies, sold-out dimmed, no alerts sentence`; `cdt` at 390 and 1440 px |
| 8 | empty shelf | `apps/web/__tests__/shelf.test.tsx::empty shelf fills the page` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops `ShelfItem` (readers' kept copies are lost: say so before running it on a shared database).
