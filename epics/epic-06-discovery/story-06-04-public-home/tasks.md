# Tasks — Story 06-04

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, boards Main and Accueil-mobile
- [ ] Confirm the commission line (the spec's `Assumption (unconfirmed):` line) with the human — still open: the page says 10 % (rule A1), see Result

## Implementation

- [x] `GET /v1/home` with its e2e; OpenAPI regenerated
- [x] Home sections in the boards' order, French copy word for word
- [x] Hero shelf: keyboard, reduced motion, fallback
- [x] Fallback of every data section

## Validation

- [x] Commands of `plan.md` green (through `ai-flow verify`)
- [x] `cdt` at 390 px and 1440 px, keyboard and reduced motion

## Human to-do

- Confirm the seller block's commission line: 10 % (rule A1, what the page shows now) or a 5 % pilot rate (then rule A1 changes first). One message to change: `home.seller.commission` in `apps/web/messages/fr.json`.

## Result

**API.** `GET /v1/home` (catalog module, public, `Cache-Control: public, max-age=60`, throttled by the global guard, no session read, no user data): `shelf` (≤ 6 books, most recently stocked first), `arrivals` (`thisWeek` + ≤ 12 copies in stock, one per book — its newest copy), `example` (a used copy in stock, one with a photo first, or null), `stores` (≤ 6 shops with `inStock` = their copies in stock, most first). Three read-only raw statements in `home.service.ts`, every value bound; photos pass through the search's `allowedPhotoUrl`. « This week » = the last 7 Douala calendar days, today included (`home-week.ts`, `weekStart`, UTC+1 with no DST); fewer than 4 copies this week → the latest 12, `thisWeek: false`. Arrivals items and the example reuse `SearchItemDto`, so the web reuses `ListingCard`.

**Web.** `/` replaces the placeholder (and `pages.home` messages): `components/home/{hero,hero-shelf,arrivals,principle,how-it-works,bookshops,phase-two,seller-call,section-head,home-error}.tsx`, `lib/home.ts` (`getHome`, `revalidate: 60`, the server's own client: the data is the same for everyone). All server components except the error state's retry; the hero search is a plain GET form in a `<search>` landmark with `data-hero-search` (the bar's search keeps waiting, epic 01 code untouched); the shelf's lift and bubble are CSS only (`motion-safe:` lift, `group-focus-visible` bubble). `ListingCard` gained `layout="tile"` (the desktop tile at every width, for the rail); the search keeps the default.

**Fallbacks.** Shelf < 3 books: not drawn, its height kept (`data-slot=shelf-room`). No copy: arrivals → bookshop invitation (EmptyState, « Ouvrir ma boutique »). No used copy: the principle's text alone, same height. No shop: « Les libraires » left out. API down: hero, principle text, steps, Phase 2 and seller block render; the server-error state (retry = `router.refresh`) takes the arrivals' place, shelf and shops are left out.

**Tests.** `apps/api/src/catalog/home-week.spec.ts` (Douala day boundaries); `apps/api/test/home.e2e-spec.ts` (criterion 7: no session, cache header, no cookie, stores `inStock ≥ 1`, sold-out shop absent, arrivals in stock and one per book with the newest copy; criterion 4: 2 + 10 → latest, 5 → this week's 5; boundary at Douala midnight − 1 ms). Red seen: with `>` instead of `>=` at the week start, the boundary test fails. `apps/web/__tests__/home.test.tsx` (criteria 1, 2, 4, 5, 6 with 0/2/5/12-copy fixtures, no used copy, no shop, a photo-less example, API down).

**Browser (`cdt`, API 4104 on `binah_e06e_test`, web 3104).** 1440 and 390 px full pages checked against Main / Accueil-mobile; no console error; no horizontal scroll at 390 (the lamp is clipped in its own box). Keyboard: Tab from the chips reaches the spines; a focused spine computes `translate: 0 -40px` with its bubble (title, author, « Voir le livre → »); with `prefers-reduced-motion: reduce` the same focus computes `translate: none`, bubble still shown. Bar search: `aria-hidden` at the top, shown once scrolled past the hero search, hidden again at the top. Hero search « oyono » + Enter → `/search?q=oyono`. Screenshots (not committed): scratchpad `home-1440.png`, `home-390.png`.

**Gaps with the boards / spec, on purpose.**
- Commission line: 10 % (rule A1, source of truth #1) instead of the board's 5 % pilot — the spec's `Assumption (unconfirmed)` is still to confirm (Human to-do).
- « Ouvrir ma boutique » (seller block and empty arrivals) goes to `/seller` (as the bar's « Vendre » and the footer), not `/sell`, which epic 03 has not built yet (a link to a 404 otherwise). Epic 03 switches it.
- Chips use plain `q` values (06-02 not landed): « BD mangas », « anglais » and the labels; 06-02 or 06-05 switches them to filters. « Tout le catalogue → » goes to `/search` (no « newest » sort yet).
- Shops show the district only: `Store` has no city column (no schema change in this story).
- The board's shop tags (« Littérature · Jeunesse »), the copy's readiness (« prêt aujourd'hui »), the condition note and the « Défaut signalé » panel have no data yet: left out. « Les photos » shows « La photo de l'exemplaire, prise par la boutique » (one photo per listing until epic 04).
- The shelf's word is « Binah » in ink outline (desktop only); the board's letters were from an older name. The pointer-following lamp and the drop-in animation are left out: a static lamp, so nothing moves without a hover/focus.
- Store cards' coloured spines are drawn from the shop's slug (decoration, not data).

### Rollback Notes

Revert the story's commit: the placeholder home comes back (its `pages.home` messages with it), `GET /v1/home` and its DTOs disappear from `openapi.json` / `schema.ts`. No schema change, no migration, no flag, no data written.
