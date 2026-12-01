# Tasks — Story 06-06

## Status

in-progress

## Pre-Implementation

- [x] Check 02-02 has landed on `develop`; otherwise stop
- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, the epic's `## Boundaries` (approved), boards Favoris, Favoris-mobile, Livre-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e for ownership, idempotency, 401, 404, 409
- [x] Migration `ShelfItem`; module `shelf` with its dependency-cruiser rules
- [x] `GET`, `PUT`, `DELETE /v1/shelf`; OpenAPI regenerated
- [x] The heart on the book page (server state, optimistic, rollback toast, signed-out modal)
- [x] Account deletion removes the reader's kept copies (`AccountDeletionHooks` of `identity/public`)
- [x] `/shelf` from the boards, sold-out state, empty state, French copy

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px with an existing test account

## Human to-do

## Result

- API: migration `20261201183000_shelf_items` (`ShelfItem`, PK (`userId`, `listingId`), cascade from `Listing` and `User`); module `apps/api/src/shelf` (`GET /v1/shelf`, `GET|PUT|DELETE /v1/shelf/{listingId}`, all behind `JwtAuthGuard` of `identity/public`, keyed on `@CurrentUser`); `CatalogCopiesService` exported by the catalog (seam fragment `copiesWithStock`); dependency-cruiser rules `shelf-boundaries`, `catalog-no-shelf-no-identity` (a forbidden import of `identity/auth.service` and `catalog/search.service` from `shelf` was tried once: both flagged, reverted).
- Web: `/shelf` (`components/shelf/shelf-view.tsx`), `components/catalog/keep-heart.tsx` (`HeartButton`, `KeepHeart`), `lib/shelf.ts`, `ListingCard` `soldOut`/`actionSpace`, `HeartIcon` in `packages/ui`, messages `shelf.*` and `search.card.soldOut`; the `/shelf` placeholder and `pages.shelf` removed.
- Tests: `apps/api/test/shelf.e2e-spec.ts` (7: two users, 401, `userId` refused, 404 on every route, 409, cascade, upper-case ids, parallel keeps); red→green: the `userId` filters removed from `list` and `remove` → 2 failures (B saw A's copy); the advisory lock removed → the parallel test got `[201, 201]` instead of `[201, 409]`; both restored. `apps/web/__tests__/shelf.test.tsx` (16, the shelf rendered with only the messages its segment sends); red→green: the heart's rollback removed → 2 failures; `book` dropped from the `shelf` segment → 1 failure; both restored.
- STRICT review (independent agent, round 1): 2 P1, 4 P2, 11 P3, all fixed: the `shelf` client segment lacked `book` (cards showed raw keys; tests now render with the segment's messages); 500 cap under concurrency tested; focus moves to the next heart (or the empty state's title) after a removal, announced in a polite `output`; each shelf heart names its book and is a plain button (no `aria-pressed`); `GET`/`DELETE` non-UUID 404 and the page's signed-out branch tested; upper-case ids lowered by a pipe and matched case-free by the catalog; neutral « session expirée » copy, and an expired session on the heart opens the sign-in; rollback restores the page's own order; shared `focusRing` and a 44 px touch area around the 34 px desktop heart; unused `shelf.spines` removed; eyebrow/title classes reused from `section-head.tsx`; the tab row's 1 px line; the boundary regex narrowed to `generated/prisma/(client|enums).ts`; `ListingCopyDto` moved to `catalog-copies.dto.ts`; two-key advisory lock (`606`, `hashtext(userId)`). Kept as is: `copiesWithStock` repeats most of `copyDetails` (a second list shape; to merge when epic 04 moves the seam). P1 « OpenAPI not regenerated » is the pending `generate:api` slot.
- Fix pass after 06-02/06-03 landed (01/12/2026): story work committed (`8606ae0`; the e2e's password constant renamed `READER_PASS`, the pre-commit secret check flagged the old constant; `openapi.json`/`schema.ts` regenerated, the P1 « OpenAPI not regenerated » closed), `origin/develop` merged (`187542b`; conflicts in `in-stock-copies.ts`, `listing-card.tsx`, `client-messages.ts`, `fr.json`, both sides kept), migration renamed `20261201180000_shelf_items` → `20261201183000_shelf_items` (develop's `20261201180000_launch_cities` took the timestamp).
- Book-page heart (criteria 5–6): `app/(reader)/books/[slug]/page.tsx` reads the session (`getSessionUser`) and, signed in, `readKept` for the copy shown, then renders `KeepHeart` twice: on the cover's top-right corner on a phone (board Livre-mobile, `desktop:hidden`), at the title's right end on a computer (`hidden desktop:inline-flex`); each wrapped in `ClientMessages` segment `keepHeart` (`shelf` only). `KeepHeart` tells the same copy's other hearts on the page through a `window` event, so the two never disagree. Tests `__tests__/book-page.test.tsx` (+4: signed out → sign-in modal with `next` back to the copy, server first state, both hearts turn and roll back with the toast, no heart without a copy); red→green: the event's dispatch disabled → the « both hearts » test failed; restored.
- Account deletion (02-06 anonymises, no cascade): `identity/public/account-deletion-hooks.ts` (`AccountDeletionHooks`, `AccountDeletionHooksModule`), run by `AccountService.delete` inside its transaction; `ShelfModule.onModuleInit` registers `ShelfService.forgetReader`. Tests: `test/shelf.e2e-spec.ts` « deleting the account leaves no kept copy… » (red first: 2 rows left, then green); `src/identity/public/account-deletion-hooks.spec.ts` (unit: order, a failing hook rejects and stops the rest); `test/identity/account-deletion-hooks.e2e-spec.ts` (a failing hook → 500, account, sessions and kept copy unchanged, no deletion email; red→green: the hooks run after the transaction → the user row kept the hook's write, failed; restored). The rollback is the database's, so that proof is an e2e, not a unit test. No `.dependency-cruiser.cjs` change needed.
- cdt check (390/1440): **not run** — the one `heavy bash` call that would start the servers and drive Chrome was refused by the session's permission classifier; criterion 7 (board match at both widths) stays open until a human or another session runs it.

### Rollback Notes

- Files: `apps/api/src/shelf/*`, `apps/api/src/catalog/{catalog-copies.service,catalog.module,in-stock-copies}.ts`, `apps/api/src/app.module.ts`, `apps/api/prisma/schema.prisma` + migration, `.dependency-cruiser.cjs`, `apps/web/{app/(reader)/shelf/page.tsx,components/shelf,components/catalog/{keep-heart,listing-card}.tsx,lib/shelf.ts,lib/client-messages.ts,messages/fr.json}`, `packages/ui/src/components/nav-icons.tsx`, regenerated `openapi.json` / `schema.ts`.
- Data: `git revert`, then by hand `DROP TABLE "ShelfItem";` and delete its row from `_prisma_migrations` (readers' kept copies are lost: say so before running it on a shared database).
- No flag, no config.
