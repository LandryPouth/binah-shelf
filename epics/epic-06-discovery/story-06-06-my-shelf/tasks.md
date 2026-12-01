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
- [ ] `GET`, `PUT`, `DELETE /v1/shelf`; OpenAPI regenerated
- [ ] The heart on the book page (server state, optimistic, rollback toast, signed-out modal)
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
- Book-page heart: waiting for 06-03 (criteria 5–6 open). `KeepHeart` and `readKept` (`GET /v1/shelf/{listingId}`, the heart's first state) are ready for it.

### Rollback Notes

- Files: `apps/api/src/shelf/*`, `apps/api/src/catalog/{catalog-copies.service,catalog.module,in-stock-copies}.ts`, `apps/api/src/app.module.ts`, `apps/api/prisma/schema.prisma` + migration, `.dependency-cruiser.cjs`, `apps/web/{app/(reader)/shelf/page.tsx,components/shelf,components/catalog/{keep-heart,listing-card}.tsx,lib/shelf.ts,lib/client-messages.ts,messages/fr.json}`, `packages/ui/src/components/nav-icons.tsx`, regenerated `openapi.json` / `schema.ts`.
- Data: `git revert`, then by hand `DROP TABLE "ShelfItem";` and delete its row from `_prisma_migrations` (readers' kept copies are lost: say so before running it on a shared database).
- No flag, no config.
