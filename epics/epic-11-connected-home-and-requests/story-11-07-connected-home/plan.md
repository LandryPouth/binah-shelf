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
- **The picks' week is the Douala calendar week (Monday–Sunday, `pickWeek`)**, not `home-week.ts`'s rolling `weekStart` (the last 7 days): a rolling window would move every day and the list would change on the next visit, which criterion 2 forbids. Within the week the draw is a sha256 of `week:readerId:bookId`.
- **The week's list is held, not its inputs (review round 2 P1, replacing round 1's frozen inputs).** Round 1 froze what the rules ranked on (copies published before Monday, signals before Monday); round 2 showed it still moved: a copy back on sale (a draft published, a withdrawn copy republished, a restock from 0, a checkout's hold expired) keeps its old `createdAt`, passed for « settled » and pushed a pick out, and a pick partly sold moved its date or its used flag. So the list itself is stored: `ReaderWeekPicks` (one row per reader, owned by `home`: `week`, `bookIds`, `matchPercents`; migration `20261214210100_reader_week_picks`), written at the reader's first home of the week, read on every home after (`holdWeekPicks`, pure, in `picks.rules.ts`).
  - **What still changes the list during the week, and nothing else**: (1) a held pick that can no longer be shown (sold out, withdrawn, its shop suspended, or kept or bought by the reader) leaves its place, which takes the day's best book not already held, at the end of the list; the list written back holds that book for the rest of the week; (2) a list with fewer than 4 picks fills its empty places from the day's ranking the same way; (3) « Mettre à jour » (new tastes) clears the held list, so the picks change at once (criterion 2). A held pick keeps its place and its « % pour vous » all week, whatever arrives, comes back on sale or sells beside it. **Accepted (review round 3 P3)**: a held pick whose only copy is held a moment by another reader's checkout cannot be shown, so it leaves its place like a sold-out one and does not come back when the hold expires; the buyer's chance moves one place of the list, rarely, and keeping the ids that left (to bring them back) would add a second list for little.
  - **Ranking (the spec's order, review round 2 P3)**: signals met, then the most recent arrival, then the week's draw; « Parce que vous avez aimé … »: the anchor's author first, then the most recent arrival, then the draw. The catalogue's seam (`pickCandidates`) ranks the same way in SQL before its limit of 300 (review round 3 P2): a score, one per signal met (a rayon chosen as a taste and the same rayon on the shelf are two, as `rankPicks` counts them), then the newest copy; for « Parce que vous avez aimé … », the anchor's author first. An older book meeting more signals is never cut for newer ones meeting fewer. Signals are today's (tastes, copies kept and bought, books opened in the last 30 days): a stored list needs no frozen signals, so a new account is no special case and saving a taste never drops the other signals (review round 2 P2).
  - Written only while the account is live (`lockActiveAccount`), so a home read racing the deletion leaves nothing; and only over what the home read (review round 3 P3): `setTastes` and `holdPicks` take one advisory lock per reader, and `holdPicks` writes only if the row is still the one read (its `updatedAt`, or still none) and the tastes are still those the list was ranked on, so a `PUT /tastes` between a home's read and its write drops that write. A list ranked while one of its blocks fell back (tastes, shelf, bought, views, their books, candidates, cards: a timeout) is shown that once and never held, so a slow Monday never fixes a poor list for the week; a failed read or write of the held list is logged, the day's ranking is shown, the page still renders. A new week overwrites the row (no purge needed). Chosen over dating each copy's return to sale (`availableSince` on publish, republish, restock and hold release): four writers in three modules to keep right, against one table `home` owns.
- **`matchPercent`, by kind of signal (review round 1 P2)**: the average, over the kinds the reader has (tastes, rayons, authors), of how much of that kind the book meets: each taste counts, while a book has one rayon and one author, so either kind is met or not. Counted signal by signal, a full shelf diluted it (the spec's Aïcha: 3 of 13, « 23 % »); by kind, a used roman for her reads 67 %, 100 % when it is also by an author of her shelf. That is the honest « % pour vous » the spec allows, so the number is shown. Author signals are capped at the 10 most recent distinct authors, kept, bought and opened mixed by date (review round 1 P3), and views at the last 30 days (20 books). A reader with no signal gets no pick and no number, and the web asks for their tastes.
- **Signals**: the tastes chosen; the rayons and authors of the copies kept and bought; the rayons and authors of the books opened. Picks exclude every book kept or bought; a book only opened stays eligible (seeing it again in « Pour vous » is fair, owner decision 5 makes views a signal, not an exclusion).
- **`POST /v1/me/views` takes `{ bookSlug }`, not `{ bookId }`**: the book page's DTO carries the slug only, and the API resolves it (404 `BOOK_NOT_FOUND`). The web sends it as a beacon (`navigator.sendBeacon`, same origin, the session's cookies): it never holds the page and is never an error; an expired session drops the view. The book page always reads the session (cached for the request, the layouts read it anyway; review round 1 P3), so a signed-in reader opening a book with no copy in stock records the view too; a signed-out visitor's page never sends one.
- **Each block of the home runs in its own read transaction bounded by `HOME_STATEMENT_TIMEOUT_MS`** (2 s, the public home's limit). A failing or stopped block is logged (block name and error, never the reader's data) and left out; the page still renders (spec edge case). `GET /v1/me/home` itself failing on the web: the public home stands in, the error is logged.
- **Module `HomeModule` with `ConnectedHomeService` / `ConnectedHomeController`**, to avoid a clash with catalog's `HomeService`. Each other module exposes a small read seam through its `public` index: `catalog/reader-home-read.ts` (books of copies, candidates in stock, cards, shops' arrivals), `orders/home-read.ts` (« En route », bought copies, last delivery place), `requests/home-read.ts` (latest found request, last request city), `shops/home-read.ts` (city shops open now), `shelf.keptCopies`. Catalog reaches shops only through `in-stock-copies.ts` (`shopIsApproved`), per `catalog-shops-seam-only`.
- **Boundaries**: `home-boundaries` (home imports only the public seams named in the epic, prisma, common, the generated client and enums), `home-no-importers` (no API module imports `home`, not even `home/public`: only `app.module` mounts it) and `home-public-only` (tests use `home/public`). The spec's « a module imports `home` » is the second rule; fixtures in `scripts/fixtures/boundaries/apps/api/src/home/`.
- **« En route » never says « Demain »**: the tile reads « Page 237 · Livraison » and the delay worded for an order read later (`orders.delays`, « Livraison le lendemain » / « Next-day delivery », story 12-08's `useHandoverWords`); a pickup reads « Retrait à la boutique » and its half-day. « Demain » computed at payment would be false the day after. The order's `ref` (not its id) links « Suivre → » to `/orders/{ref}`.
- **No hole in the bento**: the four places beside « Pour vous » are filled, in order, by the tiles that have something to say, then by action tiles (« Un livre introuvable ? » → /requests, « Tous les livres en stock » → /search, « Les boutiques et leurs vitrines » → /stores, « Gardez les livres qui vous font envie » → /search). An absent tile is never drawn empty (criterion 3), and no number is made up (`ui-never-empty`, `ui-no-fake-data`).
- **The sentence of « Ce qu'on retient » is built by the web** from the tastes (i18n), not by the API: « Vous lisez surtout des romans, souvent d'occasion. » / « You mostly read novels, often second-hand. ». Rayons are joined by commas and a final « et »; when one of them already says « et » (« des BD et des mangas »), the last comes with « ainsi que » / « as well as », so it never reads « … et … et … » (review round 1 P3). No taste chosen: a line that says the picks come from the shelf, orders and opened books.
- **« Le fil » is not built**; « Ce qu'on retient » and « Vos libraires » sit side by side under the bento on a desktop, stacked on a phone (the board hides them under 900 px only because « Le fil » takes the room).
- **The public home moved to `components/home/public-home.tsx`**, unchanged: the page now branches on the session (`getSessionUser`, no API call without the access cookie), and an async page cannot be rendered by the existing client test, which now renders `PublicHome` with the same assertions.

## Test Plan

- TDD:
  - unit tests of the pick rules (exclusions, ordering, weekly seed, no-signal case);
  - e2e for ownership, private cache, tiles present or absent, tastes update.
- Web Vitest: the signed-in and signed-out branches, tiles, the tastes dialog.
- Browser: `cdt` at 390 and 1440 px with existing test accounts.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | Home for Aïcha, public home for a visitor | `apps/api/test/connected-home.e2e-spec.ts::home of a reader with tastes, shelf and order; the public home for a visitor`; `apps/web/__tests__/connected-home.test.tsx::home of a reader with tastes, shelf and order (criterion 1)`; `apps/web/__tests__/connected-home.test.tsx::a signed-out visitor gets the public home; the connected home is never asked for` |
| 2 | Same picks the next day, tastes change them at once | `apps/api/test/connected-home.e2e-spec.ts::stable within the week; tastes change picks at once`; `apps/api/test/connected-home.e2e-spec.ts::copies back on sale and a pick partly sold never change the week’s picks (review 11-07 round 2, P1)`; `apps/api/src/home/picks.rules.spec.ts::a book back in stock, a new arrival or a pick partly sold never pushes a held pick out`; `apps/api/src/home/picks.rules.spec.ts::a held pick sold out, withdrawn or bought leaves its place to today’s best, the others keep theirs`; `apps/api/src/home/picks.rules.spec.ts::is stable within the week: the same candidates give the same picks every day of it`; `apps/web/__tests__/connected-home.test.tsx::tastes change picks at once (criterion 2): « Mettre à jour » saves the tastes and reads the page again`; `apps/api/test/connected-home.e2e-spec.ts::an older book meeting more signals is never cut for newer ones meeting fewer (review 11-07 round 3, P2)`; `apps/api/test/connected-home.e2e-spec.ts::the week’s list is held only over what the home read (review 11-07 round 3, P3)`; `apps/api/test/connected-home.e2e-spec.ts::a list ranked while a block failed is shown, never held for the week (review 11-07 round 3, P3)` |
| 3 | No empty tile | `apps/api/test/connected-home.e2e-spec.ts::tiles without data are absent`; `apps/web/__tests__/connected-home.test.tsx::tiles without data are absent (criterion 3); an action fills each place, never an empty tile` |
| 4 | Own data only, 401, never cached publicly | `apps/api/test/connected-home.e2e-spec.ts::own data, 401, private cache`; `apps/api/test/connected-home.e2e-spec.ts::a deleted account’s tastes, views and held picks go with it` |
| 5 | Views once a day, none signed out, purged at 90 days, private | `apps/api/test/connected-home.e2e-spec.ts::views recorded once a day, purged at 90 days, private`; `apps/web/__tests__/connected-home.test.tsx::a signed-in reader's book page sends its slug once, as a beacon; nothing is drawn`; `apps/web/__tests__/book-page.test.tsx::a signed-in reader opening a book with no offer records the view too (story 11-07, review 1)` |
| 6 | `lint:deps` guards `home` | `scripts/lint-deps.test.mjs::lint:deps fails when home imports listings internals (story 11-07), naming the rule` (and the three other 11-07 cases); `pnpm run lint:deps` in verify |
| 7 | Bento at 390/1440 px, fr and en | `apps/web/__tests__/connected-home.test.tsx::delivery in English, no carrier (criterion 8)`; `apps/web/__tests__/messages-parity.test.ts`; layout proved outside verify: cdt check at 1440/390 fr and 390 en (see `tasks.md` Result) |
| 8 | « En route » in English, no carrier | `apps/web/__tests__/connected-home.test.tsx::delivery in English, no carrier (criterion 8)`; cdt check on `/en` at 390 px, « On its way · Next-day delivery » seen (outside verify) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run `apps/api/prisma/rollbacks/20261214210100_reader_week_picks.down.sql` (drops `ReaderWeekPicks`), then `apps/api/prisma/rollbacks/20261214210000_connected_home.down.sql`, each in one transaction. It drops `ReaderTaste`, `ProductView` and the `ReaderTasteKind` type, and deletes the migration's `_prisma_migrations` row (the readers' tastes and views are lost: they are signals, nothing else reads them). Signed-in readers get the public home again.

## Review findings

### Round 1 — FAIL (security/spec) — 1 P1
- [x] P1 apps/api/src/home/picks.rules.ts:91-99 + connected-home.service.ts:118-137 — criterion 2 not held: a matching book or new copy published mid-week sorts first (arrived = this Monday desc), a view adds signals, the 300-newest pool shifts → picks change the next day — fix: freeze the week's inputs at pickWeek start (copies/views dated before the week's Monday; later arrivals only fill gaps after the frozen list) or store the week's picks per reader (invalidated by PUT /tastes and sell-outs); regression test: 6 past-week books, publish a new matching book + new copy of an unpicked book mid-week, record a view → picks unchanged
- [x] P2 picks.rules.ts:104 + connected-home.tsx:104 — « % pour vous » always shown and misleading (Aïcha: 3/13 → 23 %); spec: only when computed honestly, otherwise no number — fix: percent over applicable categories, or hide under threshold, or drop; test with a full shelf
- [x] P3 plan.md Acceptance Traceability — bullets not read by ai-flow (table only, see 11-06 plan `| # | Criterion | Proof |`) — fix: rewrite as table
- [x] P3 apps/api/src/catalog/in-stock-copies.ts:46-56 — shopIsApproved inserted between hasStock's JSDoc and hasStock — fix: move shopIsApproved below hasStock
- [x] P3 connected-home.service.ts:257-259 — authorKeys slices [...ownCopies, ...viewed] not by date: opened books never give an author signal for readers with ≥10 authors — fix: merge by date before slicing
- [x] P3 apps/web/app/[locale]/books/[slug]/page.tsx:91,101 — no view recorded on a book page without offers — fix: always read the (cached) session user for BookViewed
- [x] P3 wording — taste sentence with repeated « et » (use commas + final « et »); spec criterion 1 says « Demain » while decision uses « Livraison le lendemain » — fix: align the criterion text with the decision

### Round 2 — FAIL (spec/stabilité, relecteur neuf) — 1 P1
- [x] P1 apps/api/src/catalog/reader-home-read.ts:88-96, apps/api/src/home/picks.rules.ts:101-103,136-147 — un livre qui revient en stock en cours de semaine (brouillon publié, exemplaire WITHDRAWN republié, restock depuis 0, réservation expirée) garde son vieux `createdAt`, passe pour « installé » et chasse un choix ; une vente partielle d'un choix déplace `settledAt`/`hasUsed` et le fait sortir. Critère 2 non tenu, la phrase de Decisions est fausse — fix (retenu par l'orchestrateur) : figer la liste elle-même, table `ReaderWeekPicks(userId, week, bookIds[])` (nouvelle migration avec rollback, suppression au compte supprimé via le hook existant), écrite au premier calcul de la semaine et réécrite sur `PUT /tastes`, relue ensuite en filtrant seulement les livres plus en stock ou déjà possédés, une place libérée étant remplie par le classement du jour ; e2e de régression : choix au jour J, puis à J+1 publier un vieux brouillon, republier un exemplaire retiré, remettre en stock un exemplaire à 0, vendre un exemplaire d'un choix qui en a deux → liste inchangée.
- [x] P2 apps/api/src/home/connected-home.service.ts:88-103 — les signaux « figés au lundi » bougent (exemplaire gardé retiré de l'étagère, commande d'avant la semaine annulée/remboursée) ; un lecteur en repli sur les signaux du jour passe en « goûts seulement » dès qu'il enregistre un goût (`signalCount` compte les goûts) — fix: couvert par la liste figée du P1 ; corriger le repli pour qu'un goût enregistré n'efface pas les signaux du jour ; Decisions à jour.
- [x] P3 picks.rules.ts — « installés avant la semaine » passent avant « signaux atteints », alors que la spec dit « par signaux atteints, puis arrivées récentes » — fix: avec la liste figée du P1, revenir à l'ordre de la spec pour le calcul (signaux, puis récence) ; sinon l'écrire clairement dans Decisions.
- [~] P3 apps/api/src/orders/home-read.ts — `delayLabel` figé en français visible en /en sur d'anciennes lignes — fix: libellé traduit côté web à partir d'une clé (ou `[~]` si toléré par 12-08, raison écrite).
  - `[~]` raison : décision de 12-08 (story.md, critère 4 et « Avoid ») : une commande dont la migration n'a pas pu lire le délai garde son texte figé, et toutes les pages (commande, colis vendeur) le montrent par le même `useHandoverWords().delay`. Seules d'anciennes lignes illisibles sont concernées ; l'accueil suit la règle commune plutôt que d'en inventer une.

### Round 3 — FAIL (spec/concurrence, relecteur neuf) — 0 P1
- [x] P2 apps/api/src/catalog/reader-home-read.ts:88-89 (appelé par connected-home.service.ts:150-164, POOL = 300) — `pickCandidates` coupe à 300 par `max(createdAt) DESC` avant que `rankPicks` trie par signaux : un vieux livre à 3-4 signaux n'entre jamais si 300 livres plus récents atteignent un seul signal ; même défaut pour « Parce que vous avez aimé » (même auteur d'abord) — fix: score calculé en SQL (somme de CASE sur rayons, auteurs, langue, occasion) et `ORDER BY score DESC, max(createdAt) DESC, b.id` avant le LIMIT ; similaires `ORDER BY (searchAuthor = anchor) DESC, …` ; test (e2e ou seam avec limit petit) : un vieux livre à 2 signaux passe devant des récents à 1 signal.
- [x] P3 reader-signals.service.ts:54-62,109-115 + connected-home.service.ts:125-139 — `setTastes` et `holdPicks` ne prennent qu'un FOR SHARE : un GET en cours peut réécrire la liste des anciens goûts après un `PUT /tastes` — fix: écriture conditionnelle (création seulement si la ligne est toujours absente quand elle l'était à la lecture, mise à jour seulement si `updatedAt` inchangé) ou verrou FOR UPDATE commun aux deux chemins ; test.
- [x] P3 connected-home.service.ts:71-76,135 — un bloc d'entrée tombé sur son repli (délai) au premier calcul de la semaine fige une liste dégradée 7 jours — fix: ne pas écrire la liste si un bloc d'entrée (tastes, shelf, bought, views, candidates, cards) a renvoyé son repli ; test.
- [x] P3 picks.rules.ts:153-156 — un choix réservé un instant par le checkout d'un autre sort et ne revient pas — fix: l'écrire noir sur blanc dans Decisions comme cas accepté (ou garder les ids sortis pour qu'ils reviennent).
- [x] P3 tasks.md — « seed » coché alors que Result dit « No seed change » ; `### Rollback Notes` vide — fix: reformuler, renvoyer au rollback de plan.md.

### Round 4 — PASS (adversarial, relecteur neuf) — 0 P1, P3 seulement

- [ ] P3 apps/api/src/home/connected-home.service.ts:76-92,142 — un bloc shelf/bought/copy books en échec vide `excluded` : un livre gardé ou acheté peut entrer dans les choix du jour — fix: si l'un de ces blocs est dans `failed`, `picks: []` et `similar: null` ; e2e qui fait rejeter `keptCopies`
- [ ] P3 connected-home.service.ts:76,243 — `shelf.keptCopies` et `shelf.summary` ignorent `tx`, donc hors `HOME_STATEMENT_TIMEOUT_MS` contrairement aux Decisions — fix: passer `tx`/`db` à ces méthodes de ShelfService (sinon consigner l'exception)
- [ ] P3 migrations `20261214210000_connected_home`, `20261214210100_reader_week_picks` — triées avant `20261214220000_order_tracking_notifications` de develop — fix: à la fusion de develop, les renommer après 220000 ; fichiers de rollback, plan Rollback, tasks Rollback Notes, ligne Human to-do, OpenAPI régénéré
- [ ] P3 apps/api/src/common/throttler/per-user-limits.ts (`perUserView` 120/min) — ~170k lignes ProductView par compte et par jour — fix: limite plus basse ou plafond quotidien par lecteur
