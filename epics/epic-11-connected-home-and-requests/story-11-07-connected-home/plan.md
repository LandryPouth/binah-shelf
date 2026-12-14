# Plan — Story 11-07

## Implementation Context

Likely files:
- a migration (`ReaderTaste`) and its rollback file;
- `apps/api/src/home/{home.module,connected-home.controller,connected-home.service,picks.rules,tastes.controller,tastes.service}.ts`, `home/public/index.ts`;
- `apps/api/src/orders/public/index.ts` (read-only « latest order in progress », if not already exported by epic 07), `shops/public` (city shops and hours), `requests/public` (latest found request), `shelf/public` (11-06);
- `.dependency-cruiser.cjs` (`home-boundaries`, `home-public-only`);
- `apps/api/src/home/picks.rules.spec.ts`, `apps/api/test/connected-home.e2e-spec.ts`;
- `apps/web/app/(reader)/page.tsx` (signed-in branch), `apps/web/components/connected-home/*`, `apps/web/lib/connected-home.ts`, `apps/web/messages/fr.json` (`connectedHome`);
- regenerated OpenAPI files.

Search anchors: `home.service.ts` (`weekStart`, `HOME_STATEMENT_TIMEOUT_MS`, `bookCards`), `getHome`, `orders/public`, `DeliveryAddress`.

Execution mode: `STANDARD` (read-only aggregation behind the session, plus one per-reader table). Scout pre-step: `no`.

Avoid: changing `GET /v1/home` or its cache; epic 09 statuses.

Validation focus:
- per-reader data, never cached publicly;
- picks exclude shelf and bought books;
- weekly stability;
- no empty tile.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decisions 4 and 6 (recommendations).
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 5: suggestions use tastes, shelf, orders **and** the books the reader opened (`ProductView`, written only by `home`, 90 days then purged by a daily job, never exposed to shops, deleted with the account). The board's original sentence about opened books is kept.
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: the page follows the bento style of the mockup (boards Accueil-connecte, Accueil-connecte-mobile): an acceptance criterion.
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **A separate `home` module and route**, so the public `GET /v1/home` keeps its 60 s shared cache and never sees a session.
- **Rules, not AI** (Hors MVP): signals are tastes, shelf rayons and authors, order rayons. Owner decisions 4–6 (recommended answers).
- **« 96 % » only if honest**: signals matched ÷ signals considered; otherwise the number is not shown.
- **The picks' week is the Douala calendar week (Monday–Sunday, `pickWeek`)**, not `home-week.ts`'s rolling `weekStart` (the last 7 days): a rolling window would move every day and the list would change on the next visit, which criterion 2 forbids. Within the week the draw is a sha256 of `week:readerId:bookId`, and arrivals are ranked by the week they arrived, so a copy published mid-week does not reorder the list; a pick sold out is replaced on the next read (only in-stock books are candidates).
- **`matchPercent` = signals matched ÷ signals considered**, the honest reading. Author signals are capped at the 10 most recent distinct authors (kept, bought, opened) and views at the last 30 days (20 books), so the percent stays meaningful; a reader with no signal gets no pick and no number, the web asks for their tastes.
- **Signals**: the tastes chosen; the rayons and authors of the copies kept and bought; the rayons and authors of the books opened. Picks exclude every book kept or bought; a book only opened stays eligible (seeing it again in « Pour vous » is fair, owner decision 5 makes views a signal, not an exclusion).
- **`POST /v1/me/views` takes `{ bookSlug }`, not `{ bookId }`**: the book page's DTO carries the slug only, and the API resolves it (404 `BOOK_NOT_FOUND`). The web sends it as a beacon (`navigator.sendBeacon`, same origin, the session's cookies): it never holds the page and is never an error; an expired session drops the view. It is sent only when the page already knows the reader is signed in (the book page asks the session only when it has offers, other titles or a cover credit, as before: a bookless page records nothing).
- **Each block of the home runs in its own read transaction bounded by `HOME_STATEMENT_TIMEOUT_MS`** (2 s, the public home's limit). A failing or stopped block is logged (block name and error, never the reader's data) and left out; the page still renders (spec edge case). `GET /v1/me/home` itself failing on the web: the public home stands in, the error is logged.
- **Module `HomeModule` with `ConnectedHomeService` / `ConnectedHomeController`**, to avoid a clash with catalog's `HomeService`. Each other module exposes a small read seam through its `public` index: `catalog/reader-home-read.ts` (books of copies, candidates in stock, cards, shops' arrivals), `orders/home-read.ts` (« En route », bought copies, last delivery place), `requests/home-read.ts` (latest found request, last request city), `shops/home-read.ts` (city shops open now), `shelf.keptCopies`. Catalog reaches shops only through `in-stock-copies.ts` (`shopIsApproved`), per `catalog-shops-seam-only`.
- **Boundaries**: `home-boundaries` (home imports only the public seams named in the epic, prisma, common, the generated client and enums), `home-no-importers` (no API module imports `home`, not even `home/public`: only `app.module` mounts it) and `home-public-only` (tests use `home/public`). The spec's « a module imports `home` » is the second rule; fixtures in `scripts/fixtures/boundaries/apps/api/src/home/`.
- **« En route » never says « Demain »**: the tile reads « Page 237 · Livraison » and the delay worded for an order read later (`orders.delays`, « Livraison le lendemain » / « Next-day delivery », story 12-08's `useHandoverWords`); a pickup reads « Retrait à la boutique » and its half-day. « Demain » computed at payment would be false the day after. The order's `ref` (not its id) links « Suivre → » to `/orders/{ref}`.
- **No hole in the bento**: the four places beside « Pour vous » are filled, in order, by the tiles that have something to say, then by action tiles (« Un livre introuvable ? » → /requests, « Tous les livres en stock » → /search, « Les boutiques et leurs vitrines » → /stores, « Gardez les livres qui vous font envie » → /search). An absent tile is never drawn empty (criterion 3), and no number is made up (`ui-never-empty`, `ui-no-fake-data`).
- **The sentence of « Ce qu'on retient » is built by the web** from the tastes (i18n), not by the API: « Vous lisez surtout des romans, souvent d'occasion. » / « You mostly read novels, often second-hand. ». No taste chosen: a line that says the picks come from the shelf, orders and opened books.
- **« Le fil » is not built**; « Ce qu'on retient » and « Vos libraires » sit side by side under the bento on a desktop, stacked on a phone (the board hides them under 900 px only because « Le fil » takes the room).
- **The public home moved to `components/home/public-home.tsx`**, unchanged: the page now branches on the session (`getSessionUser`, no API call without the access cookie), and an async page cannot be rendered by the existing client test, which now renders `PublicHome` with the same assertions.

## Test Plan

- TDD:
  - unit tests of the pick rules (exclusions, ordering, weekly seed, no-signal case);
  - e2e for ownership, private cache, tiles present or absent, tastes update.
- Web Vitest: the signed-in and signed-out branches, tiles, the tastes dialog.
- Browser: `cdt` at 390 and 1440 px with existing test accounts.

## Acceptance Traceability

- AC1 home for Aïcha / public for visitors: `apps/api/test/connected-home.e2e-spec.ts::home of a reader with tastes, shelf and order; the public home for a visitor`; `apps/web/__tests__/connected-home.test.tsx::home of a reader with tastes, shelf and order (criterion 1)`; `apps/web/__tests__/connected-home.test.tsx::a signed-out visitor gets the public home; the connected home is never asked for`
- AC2 weekly stability, update: `apps/api/test/connected-home.e2e-spec.ts::stable within the week; tastes change picks at once`; `apps/api/src/home/picks.rules.spec.ts::*` (week, draw, mid-week arrival); `apps/web/__tests__/connected-home.test.tsx::tastes change picks at once (criterion 2): « Mettre à jour » saves the tastes and reads the page again`
- AC3 no empty tile: `apps/api/test/connected-home.e2e-spec.ts::tiles without data are absent`; `apps/web/__tests__/connected-home.test.tsx::tiles without data are absent (criterion 3); an action fills each place, never an empty tile`
- AC4 ownership, 401, private cache: `apps/api/test/connected-home.e2e-spec.ts::own data, 401, private cache`
- AC5 book views: `apps/api/test/connected-home.e2e-spec.ts::views recorded once a day, purged at 90 days, private`; `apps/web/__tests__/connected-home.test.tsx::a signed-in reader's book page sends its slug once, as a beacon; nothing is drawn`
- AC6 boundaries: `scripts/lint-deps.test.mjs::lint:deps fails when home imports listings internals (story 11-07), naming the rule` (and the three other 11-07 cases); `pnpm run lint:deps` in verify
- AC7 bento at 390/1440, fr/en: `apps/web/__tests__/connected-home.test.tsx::delivery in English, no carrier (criterion 8)` (no French left on /en), `messages-parity.test.ts`; layout proof outside verify: cdt check done at 1440/390 fr and 390 en (see `tasks.md` Result)
- AC8 « En route » in English: `apps/web/__tests__/connected-home.test.tsx::delivery in English, no carrier (criterion 8)`; cdt check on `/en` at 390 px, « On its way · Next-day delivery » seen (outside verify)

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run `apps/api/prisma/rollbacks/20261214210000_connected_home.down.sql` in one transaction. It drops `ReaderTaste`, `ProductView` and the `ReaderTasteKind` type, and deletes the migration's `_prisma_migrations` row (the readers' tastes and views are lost: they are signals, nothing else reads them). Signed-in readers get the public home again.

## Review findings

### Round 1 — FAIL (security/spec) — 1 P1
- [ ] P1 apps/api/src/home/picks.rules.ts:91-99 + connected-home.service.ts:118-137 — criterion 2 not held: a matching book or new copy published mid-week sorts first (arrived = this Monday desc), a view adds signals, the 300-newest pool shifts → picks change the next day — fix: freeze the week's inputs at pickWeek start (copies/views dated before the week's Monday; later arrivals only fill gaps after the frozen list) or store the week's picks per reader (invalidated by PUT /tastes and sell-outs); regression test: 6 past-week books, publish a new matching book + new copy of an unpicked book mid-week, record a view → picks unchanged
- [ ] P2 picks.rules.ts:104 + connected-home.tsx:104 — « % pour vous » always shown and misleading (Aïcha: 3/13 → 23 %); spec: only when computed honestly, otherwise no number — fix: percent over applicable categories, or hide under threshold, or drop; test with a full shelf
- [ ] P3 plan.md Acceptance Traceability — bullets not read by ai-flow (table only, see 11-06 plan `| # | Criterion | Proof |`) — fix: rewrite as table
- [ ] P3 apps/api/src/catalog/in-stock-copies.ts:46-56 — shopIsApproved inserted between hasStock's JSDoc and hasStock — fix: move shopIsApproved below hasStock
- [ ] P3 connected-home.service.ts:257-259 — authorKeys slices [...ownCopies, ...viewed] not by date: opened books never give an author signal for readers with ≥10 authors — fix: merge by date before slicing
- [ ] P3 apps/web/app/[locale]/books/[slug]/page.tsx:91,101 — no view recorded on a book page without offers — fix: always read the (cached) session user for BookViewed
- [ ] P3 wording — taste sentence with repeated « et » (use commas + final « et »); spec criterion 1 says « Demain » while decision uses « Livraison le lendemain » — fix: align the criterion text with the decision
