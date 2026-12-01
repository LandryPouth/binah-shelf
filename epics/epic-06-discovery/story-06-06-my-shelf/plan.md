# Plan — Story 06-06

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`ShelfItem`);
- `apps/api/src/shelf/{shelf.module,shelf.controller,shelf.service,shelf.dto}.ts`, registered in `app.module.ts`; it reads copies through an exported method of `apps/api/src/catalog` (e.g. `CatalogService.copiesByIds`), never the catalog's Prisma models directly;
- `apps/api/test/shelf.e2e-spec.ts`;
- `.dependency-cruiser.*` (the epic's boundaries for `shelf`, once approved);
- `apps/web/app/(reader)/shelf/page.tsx`, `apps/web/components/shelf/*`, `apps/web/components/catalog/keep-heart.tsx`, `apps/web/lib/shelf.ts`, `apps/web/lib/shelf-sync.ts`;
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
- **The catalog's interface for the shelf is `CatalogCopiesService.copies(ids)`** (`catalog-copies.service.ts`, exported by `CatalogModule`): the copies in the order asked, sold out or not, with `inStock` computed by the seam's `copiesWithStock` (rule P3 still written once in `in-stock-copies.ts`). Its DTO `ListingCopyDto` (`catalog-copies.dto.ts`) is 06-01's `SearchItemDto` plus `inStock`. The shelf checks a listing exists through it too, so it never reads `Listing`.
- **Primary key (`userId`, `listingId`)** instead of a surrogate id: the pair is the identity of a kept copy, and the PK serves the reader's list (`WHERE userId`). `ShelfItem` → `User` is a cascade FK; since an account is anonymised, never deleted (02-06), that cascade never fires on an account deletion: see the account-deletion hooks below.
- **500 checked under a per-reader advisory lock** (`pg_advisory_xact_lock(606, hashtext(userId))`, the shelf's own key space) in the keep's transaction: two parallel keeps cannot both pass at 499. Already kept → 200 even on a full shelf (idempotent).
- **A `listingId` that is not a UUID answers 404 `LISTING_NOT_FOUND`** (not 400): for the reader it is the same thing, an unknown copy.
- **`userId` refused by an empty DTO (`NoFieldsDto`) on the query and the body** of every route: the global pipe's `forbidNonWhitelisted` turns any field into 400 `VALIDATION_FAILED`.
- **On `/shelf`, the heart of each copy takes it off at once** (optimistic, back in its place with an error toast if refused); the last one taken off shows the empty state. The listing card gained `soldOut` and `actionSpace` rather than a second card: the heart is a button laid over the card, since a link cannot hold one.
- **Account deletion removes the shelf through `AccountDeletionHooks`** (decided 01/12/2026; principle approved by the human: no module writes another module's tables). `identity/public` exports a registry, `AccountDeletionHooks.register(fn: (tx, userId) => Promise<void>)`, provided by `AccountDeletionHooksModule` (imported by `IdentityModule` and by each registering module: one Nest singleton). `AccountService.delete` runs every hook inside its own anonymising transaction, so a failing hook rolls the whole deletion back (account, sessions, kept copies unchanged). `ShelfModule.onModuleInit` registers `ShelfService.forgetReader` (`tx.shelfItem.deleteMany({ where: { userId } })`). Identity never imports `shelf`; no `.dependency-cruiser.cjs` change was needed (`shelf` → `identity/public` and `identity` → `generated` were already allowed). Alternatives dropped: identity deleting `ShelfItem` itself (writes another module's table), a domain event after the commit (rows could outlive a failed handler), a real `DELETE` of the user (02-06 keeps the row for later orders).
- **A keep and an account deletion never leave a row behind** (review round 1, 01/12/2026): `keep` first calls `lockActiveAccount(tx, userId)` (`identity/public/active-account.ts`: `SELECT … WHERE "deletedAt" IS NULL FOR SHARE`, identity reading its own table; `FOR SHARE` since review round 2: it conflicts with any `UPDATE` of the row, whereas `FOR KEY SHARE` only held because the deletion rewrites `email`, a uniquely indexed column), then takes the reader's advisory lock; `forgetReader` takes that same advisory lock. Both transactions lock the `User` row before the advisory lock (the deletion's anonymising UPDATE, then its hooks), so they never wait on each other: a deletion under way makes the keep wait, then answer 401 `UNAUTHENTICATED`; a keep under way makes the deletion wait, whose hook then removes the new row. Dropped: the advisory lock alone (the keep's FK check would wait on the deletion while the deletion waits on the keep's advisory lock: a deadlock).
- **The book-page heart sends one request at a time per copy** (review round 1): taps during a request only move the wanted state; the latest is sent once the request in flight settles, if it still differs from what the API holds. A refusal of a state already tapped over is dropped. It is a toggle with one fixed name, « Garder sur mon étagère », `aria-pressed` alone saying it is kept (WAI-ARIA APG), as in board Livre-mobile.

- **A kept copy of a shop hidden by epic 03 (suspended, closed) stays on the shelf, dimmed with « Plus en stock »** (review round 2, 01/12/2026): `copiesWithStock` must answer `inStock = false` for it, so it reads like a sold-out copy, which the spec keeps on the shelf (criterion 7); the reader's row is not deleted, so it comes back if the shop reopens. Recorded in the epic-03 seam note (`in-stock-copies.ts`, `topShops`) and on `copiesWithStock`. Dropped: removing the row (the reader loses what they kept for a temporary suspension).
- **The book-page heart resets from the server's props** (review round 2): Next 16 keeps client state across `?listing=…` soft navigations and `router.refresh()`, so `KeepHeart` re-reads a new `listingId`/`initialKept` during render, unless a sync for that copy is on its way, whose last tap wins. Dropped: a `key` at the call sites (a remount during a sync would show the server's older state and never be told the sync's outcome). Superseded in review round 3 by the per-copy sync store below.
- **One source of truth per copy in the browser: the sync store `lib/shelf-sync.ts`** (review round 3, 01/12/2026). Per copy: `confirmed` (what the API holds as far as we know), `wanted` (the last tap), `basis` (the server's word when it was tapped), `running`. Every heart (both book-page hearts, the shelf's) reads it with `useSyncExternalStore` through the `listingId` it shows now (`keptState(listingId, serverKept)`): a run on its way shows `wanted`; a settled one shows what the API holds while the server's word still equals `basis` (a router-cache page, a refresh not back), and the server wins as soon as it says something else. Taps go through `want(listingId, kept, serverKept, handlers)`; no component setter is ever captured: the store says « changed », each mounted reader reads its own copy again. A refusal is handled by the component that tapped last, as of its latest render (a ref set in an effect: the sign-in `next` is the page on screen then; unmounted, a toast only). A run that leaves the API holding another state calls `router.refresh()`, so Back/Forward and the router cache never bring an older state back. `/shelf` lists the server's copies (`initial`, renewed by each refresh) less those the store says are off: the order is always the server's, and a 401 opens the sign-in back to `/shelf` like the heart. Dropped: patching the captured `turn` (the window event plus the direct setter were two sources that disagreed after a soft navigation), `useState(initial)` on `/shelf` (stale after a refresh, NaN ranks on a put-back). Known limit: another tab's change is seen only after a reload or a refresh with a different server word.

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

## Review findings

### Round 1 — FAIL (architecture, tests, security deep; correctness; a11y)

- [x] P2 apps/web/components/catalog/keep-heart.tsx:98-111 — two quick taps send PUT and DELETE at once; the slower PUT can land last, the heart says « not kept » while the copy is kept — fix: one request at a time per copy, the latest wanted state sent once the one in flight settles. **Fixed:** module-level `syncs` map and `sync()` loop in keep-heart.tsx (shared by the page's two hearts of a copy); tests `__tests__/book-page.test.tsx` « two quick taps: one request at a time… » (deferred PUT, second tap: no DELETE until the PUT settles, then DELETE) and « three quick taps back to on… » (nothing more sent); both fail on the previous keep-heart.tsx.
- [x] P2 spec.md:37 (criterion 7), tasks.md:25 — the board match at 390 and 1440 px never checked — fix: run the browser check, compare with Favoris, Favoris-mobile, Livre, Livre-mobile, record, tick. **Fixed:** the coordinator's script ran on e394407 (all steps OK, no console error); screenshots compared with the boards, result in tasks.md `## Result` (no divergence to fix in this story's scope; differences listed with their reason). This round changes no layout (an `sr-only` region moved, the heart's name), so the script was not re-run.
- [x] P3 apps/api/src/shelf/shelf.service.ts:50-66, :79 — a keep in flight during an account deletion can leave a row — fix: `forgetReader` takes the reader's advisory lock, `keep` re-checks the account through `identity/public`. **Fixed:** `lockActiveAccount` exported by `identity/public` (active-account.ts), called first in `keep`'s transaction (401 when gone), `forgetReader` takes `pg_advisory_xact_lock(606, hashtext(userId))`; lock order in `## Decisions`. Tests `test/shelf.e2e-spec.ts` « a keep reaching the service after the account was deleted is refused (401)… » and « a keep and an account deletion at the same time: no row left behind, no deadlock » (the reader's lock held while both requests start, then released).
- [x] P3 apps/web/components/shelf/shelf-view.tsx:70-80 — the live region is mounted anew in the empty branch, so the last removal is not announced — fix: one region outside the branch. **Fixed:** one `<output>` before the `items.length === 0 ? … : …` branch; test `__tests__/shelf.test.tsx` « the last removal is said aloud: the live region stays the same element… ».
- [x] P3 apps/web/components/catalog/keep-heart.tsx:116-121 — `aria-pressed` plus a label that changes with the state says the state twice — fix: a fixed label with `aria-pressed`. **Fixed:** label always « Garder sur mon étagère » (`shelf.remove` message removed); spec.md book-page line updated; tests `__tests__/book-page.test.tsx` « signed in: the first state comes from the server… » and `__tests__/shelf.test.tsx` « starts from the server's state… », « heart turns on, rolls back… » now expect the fixed name with `aria-pressed="true"`.

### Round 2 — FAIL (architecture, tests, security deep; Postgres locks; client state)

- [x] P2 apps/web/components/catalog/keep-heart.tsx:111 (used at apps/web/app/(reader)/books/[slug]/page.tsx:66 and :87) — the heart keeps stale state when `listingId`/`initialKept` change (Next soft navigation with `?listing=…`, `router.refresh()` after session refresh or sign-in) — fix: key the heart on the server state, or reset from props when no sync is in flight. **Fixed:** keep-heart.tsx:117-121 remembers the props it last showed and, when the server sends another `listingId` or `initialKept`, resets `kept` to it, or to the in-flight sync's `wanted` for that copy (so the per-copy queue stays right; a `key` remount was dropped, see `## Decisions`). Test `__tests__/shelf.test.tsx:118` « follows the server when Next keeps the heart across a soft navigation or a refresh » (re-render with another `listingId`, another `initialKept`, a refresh during a sync, then a tap sending the reset state); 18/18 pass.
- [x] P3 apps/api/src/identity/public/active-account.ts:5-13 — `FOR KEY SHARE` only conflicts with the deletion because it rewrites the uniquely indexed `email` — fix: `FOR SHARE`, and say so. **Fixed:** active-account.ts:17 `FOR SHARE` (conflicts with any `UPDATE` of the row; shared with other keeps), comment :3-14 and the `## Decisions` lock note updated. Order unchanged and deadlock-free: keep locks `User` then advisory 606; deletion updates `User` then takes 606 in its hook. `test/shelf.e2e-spec.ts` 10/10 pass on `binah_e0606_test`, incl. the race test with the new assertion.
- [x] P3 apps/api/src/catalog/in-stock-copies.ts:68-70 — the epic-03 seam note omits `copiesWithStock` — fix: add it and decide what a kept copy of a hidden shop does. **Fixed:** seam note in-stock-copies.ts:68-73 lists `copiesWithStock`; it keeps the copy with `inStock = false` (dimmed « Plus en stock », row kept); note on `copiesWithStock` :152-153; decision in `## Decisions`.
- [x] P3 apps/api/test/shelf.e2e-spec.ts:284-289 — the race test never checks both requests were parked on the lock — fix: `expect(waiting).toBeGreaterThanOrEqual(2)` before `release()`. **Fixed:** shelf.e2e-spec.ts:283-298 keeps the last count and asserts `waiting >= 2` before `release()` (release in `finally`, so a failure does not leave the blocker open); passes on `binah_e0606_test`.

### Round 3 — FAIL (client state across navigation/refresh/router cache; error paths mid-sync; test quality)

- [x] P2 apps/web/components/catalog/keep-heart.tsx:81 (with :134-136, :158) — a refusal arriving after a soft navigation `?listing=A` → `?listing=B` turns B's heart (the `turn` setter captured at tap time), and a 401 builds the sign-in `next` from A's address — fix: every heart reads its copy through its current `listingId`, nothing captured from the tap's render. **Fixed:** per-copy sync store `apps/web/lib/shelf-sync.ts` (see `## Decisions`); `KeepHeart` reads `useKept(listingId, initialKept)` and taps through `want`; the refusal handler is a ref refreshed each render (`keep-heart.tsx:86-96`), so `next` is the page on screen when the answer lands. Tests written first and seen red on the round-2 code (`__tests__/shelf.test.tsx:169` « a refusal that lands after a move to another copy leaves that copy's heart alone »: tap A deferred, rerender B `initialKept={false}`, 500, B stays `aria-pressed="false"` — red: `true`; `:197` the opposite case with a kept B and a 409 — red; `:217` « a session gone after a move… signs in back to the copy on screen » — red on `aria-pressed`, and with that line set aside, red on `next`: received A's `?listing=…001`, expected B's `…002`).
- [x] P3 apps/web/components/shelf/shelf-view.tsx:32, :40 — `useState(initial)` ignores a new list after `router.refresh()`; a put-back copy missing from the new list sorts with `NaN` — fix: reset from the new `initial`. **Fixed:** no local list any more: `items = initial.filter((copy) => keptState(copy.listingId, true))` re-read on every store change (`shelf-view.tsx:37-50`), so the list and its order are always the server's. Test `__tests__/shelf.test.tsx:395` « follows a new list from the server (router.refresh), a refused removal back in the server's order » (rerender with a new copy during a removal, then a 500: back in the server's place; another rerender drops a copy) — red on the round-2 code.
- [x] P3 apps/web/components/catalog/keep-heart.tsx:129-160, apps/web/components/shelf/shelf-view.tsx:57-68 — nothing invalidates Next's router cache after a change: Back/Forward can bring the older heart or a removed copy back — fix: `router.refresh()` once a sync settles with `confirmed` changed, and after a successful shelf removal. **Fixed:** `run` in `lib/shelf-sync.ts:96-114` calls the tapper's `changed()` when the API ends on another state than the run started from; both views pass `() => router.refresh()`. Tests `__tests__/shelf.test.tsx:245` (keep → refresh once; a refusal and a tap-and-back → no further refresh) and `:379` (a removal the API holds → refresh; the copy stays off until the refreshed list drops it) — both red on the round-2 code. Browser: keep → `/shelf` → Back checked in `cdt` (tasks.md `## Result`).
- [x] P3 apps/web/components/shelf/shelf-view.tsx:67 — a 401 on a shelf removal only toasts, while the book-page heart opens the sign-in — fix: `openModal("login", { next: routes.shelf })`. **Fixed:** the shelf's refusal handler (`shelf-view.tsx:57-68`) opens the sign-in with `next: routes.shelf` on `signedOut`, a toast otherwise. Test `__tests__/shelf.test.tsx:361` « a session gone on a removal opens the sign-in, back to /shelf, and the copy comes back » — red on the round-2 code.
