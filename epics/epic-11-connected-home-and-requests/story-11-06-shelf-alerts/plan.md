# Plan — Story 11-06

## Implementation Context

Likely files:
- a migration (`ShelfItem` baseline columns, backfill) and its rollback file;
- `apps/api/src/shelf/{shelf-alerts.rules,shelf-alerts.sweep,shelf.service}.ts`, `shelf/public/index.ts`;
- `.dependency-cruiser.cjs` (`shelf-boundaries` gains `notifications/public`, `catalog/public`);
- `apps/api/src/shelf/shelf-alerts.rules.spec.ts`, `apps/api/test/shelf-alerts.e2e-spec.ts`;
- `apps/web/components/shelf/*`, `apps/web/messages/fr.json` (`shelfAlerts`);
- regenerated OpenAPI files.

Search anchors: `shelf-boundaries`, `CatalogCopiesService`, `hasStock`, `stock-hold-sweep.service.ts`.

Execution mode: `STANDARD` (rules on own table; the boundary change is listed in the epic's approved `## Boundaries`). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/*`, the home (11-07).

Validation focus: thresholds, the weekly cap, one message per return, baseline moves even when skipped.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **Threshold 5 % and 200 F**: below that a « drop » is noise (a 50 F rounding). A default, recorded here; the owner can change the constants.
- **The baseline moves even when nothing is sent**, so turning a switch on never releases a backlog.
- **Per-book alerts are out**: no board shows them, and P5 hides out-of-stock copies from the book page.
- **Assumption (owner absent): the baseline never climbs with a rise.** Criterion 2 (« a rise to 10 000 F then a fall to 9 500 F sends nothing ») contradicts the spec line « a price going up only moves `seenPriceXaf` up »: with the baseline at 10 000 F, 9 500 F is a 5 % drop and would be sent. The criterion wins: a rise leaves `seenPriceXaf` where it is, a drop is measured from the lowest price the reader was told of (or kept at). Cost: a copy that rises then falls back is announced only once below that price.
- **Only an announceable copy moves a baseline**: a copy withdrawn by its seller, or of a shop not approved (pending, refused, suspended: `store: null` from `CatalogCopiesService`), is never announced and its baselines wait for it to be public again. A drop on a copy sold out waits until it is back in stock (the « back in stock » message names the price then).
- **The weekly cap is read from the outbox** (review round 1): the reader's last `SHELF_PRICE_DROP` row that may have reached them (`NotificationsService.lastAskedAt`, through `notifications/public`), read under the reader's shelf lock (`lockReader`, advisory class 606). It holds after the copy told about leaves the shelf or is deleted by its shop (the first version read `ShelfItem.priceDropNotifiedAt`, gone with the row). A SKIPPED row (switch off, no consent, « STOP ») told no one and does not count, so turning the switch on does not make the reader wait a week; FAILED rows count (no hammering of a broken number). The row's `createdAt` is the sweep's clock (`notify({ at })`). `priceDropNotifiedAt` stays on the items: which copies the last message was about (its renderer, 11-07's order).
- **Compatible migration** (review round 1, P1): `seenPriceXaf` and `seenInStock` stay nullable. Code from before 11-06 (the deploy window, a revert, another branch on a shared test base) keeps copies without them; the sweep then sets them silently from the copy as it is, announcing nothing, as the migration's backfill did for the copies kept before it. No deploy order to respect, no downtime.
- **Back in stock cheaper is one message**: the back-in-stock message gives the price, so the same copy is not a drop as well; its baseline goes down to that price (never up).
- **The struck price is the highest the reader has not seen**: a second drop before they open the shelf keeps `droppedFromXaf` (9 000 F → 7 500 F → 6 500 F shows « au lieu de 9 000 F »).
- **Only the drops shown are marked seen**: the page sends the ids it showed (`{ listingIds }`); the API marks those of the reader's copies whose drop it shows now (in stock under the struck price). A drop on a copy sold out, or one that came after the page was read on another copy, stays for the next visit.
- **The renderers check at send time**: a price-drop message names only copies still kept, reachable and in stock; a back-in-stock message goes only to a reader who still keeps the copy (the renderer now gets the recipient's id, a third argument other renderers ignore).
- **The sweep pages with a keyset** (`SELECT DISTINCT "userId" … WHERE "userId" > $after ORDER BY 1 LIMIT 200`), and one reader's failure is logged and skipped: the others are still told, the next run tries that reader again.
- **One price-drop message per reader and run**, ref `ShelfPriceDrop` / the reader's id; params: the title and new price of the most recently kept copy among those that dropped in that run (read from the rows the run stamped), then how many copies dropped (digits). Back in stock: ref `Listing` / the copy's id, params title, shop, price. The renderers read the copies at send time (`REF_GONE` when nothing is left to say).
- **Concurrency (criterion 7)**: the sweep runs under the cron lock (`SHELF_ALERTS_SWEEP = 11`, every 15 min, 10 min timeout, 30 s minimum hold); under it, every baseline change is a conditional `updateMany` (where the old value still holds) in the same transaction as the outbox row, so two sweeps without the lock still tell a reader once.
- **The badge**: `droppedFromXaf` (an extra column, not in the spec) keeps the price shown struck through; `priceDropSeenAt` set by `POST /v1/shelf/price-drops/seen`, called by the page once it showed drops. Shown only while the copy is in stock under that price. The tile carries the board's glass overlay « Prix en baisse · −1 500 F »; the phone row a shadcn `Badge` in place of the condition.
- **Keeping a copy reads it once** (`CatalogCopiesService.copies`) instead of `isReachable`: the same rule (unknown, withdrawn or shop not approved is 404) and the baselines from the same read.
- **`shelf/public`** exports the module, `ShelfService` and `ShelfDropDto` (its `summary` is for the connected home, 11-07); a `shelf-public-only` rule keeps other modules out of the internals. The web's `ShelfCopy` is now `ShelfItemDto`; the cart's suggestions use the new `ListingCopy` alias.
- **At most one back-in-stock message per copy per 24 hours** (review round 2, P2): a copy held whole by a checkout is « out » (spec edge case), and a hold expires after 15 minutes, the sweep's own period; without a limit, anyone could hold and release the last copy over and over and send a paid WhatsApp Utility message to every reader who keeps it at each sweep (about 48 a day per copy, and the business number's quality rating at risk). Within 24 h of the copy's last message (`backInStockNotifiedAt`), a return is silent: `seenInStock` goes back to true and the price baseline stays, so a drop meanwhile is still told as a drop. This keeps the spec's « a hold that expires can bring it back, once » and criterion 3's « one message each time it comes back » for returns on different days (its e2e runs them a day apart). Alternative not taken: not counting a copy as out when only holds empty it, which contradicts the spec's edge case.
- **A copy no one may reach starts in stock** (review round 2): the migration's backfill and the sweep's `startFrom` set `seenInStock = true` for a copy withdrawn or of a shop not approved, as a copy kept in stock before its shop's suspension stays (the rules freeze baselines then). So a shop reinstated, or a copy put back on sale, is never itself a « back in stock », whenever the suspension began; a copy that runs out and comes back afterwards is told as usual. The lossy case, said: a copy already sold out when its shop was suspended before this migration, then reinstated with stock, sends nothing.
- **The shelf's lead sentence** becomes the board's (« … On vous prévient quand un prix baisse ou qu’un livre revient en stock. »): 06-06 left it out until the alerts existed, and its test said so; that assertion now checks the sentence.

## Test Plan

- TDD: unit tests of the rules (thresholds, cap, rise then fall, return cycles); e2e of the sweep with consent, kind off and boundaries.
- Web Vitest: the shelf row's dropped price.
- Browser: `cdt` at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | weekly price drop | `apps/api/test/shelf-alerts.e2e-spec.ts::price drop once a week` |
| 2 | thresholds | `apps/api/src/shelf/shelf-alerts.rules.spec.ts::small drop and rise then fall are silent`; `apps/api/test/shelf-alerts.e2e-spec.ts::small drop and rise then fall are silent` |
| 3 | back in stock | `apps/api/test/shelf-alerts.e2e-spec.ts::back in stock each time` |
| 4 | kind off | `apps/api/test/shelf-alerts.e2e-spec.ts::kind off moves baseline` |
| 5 | boundaries | `scripts/lint-deps.test.mjs::lint:deps fails when shelf imports listings internals (story 11-06), naming the rule`; `scripts/lint-deps.test.mjs::lint:deps fails when shelf imports inventory internals (story 11-06), naming the rule` |
| 6 | shelf row | `apps/web/__tests__/shelf.test.tsx::dropped price`; `cdt` at 390 and 1440 px (dedicated browser agent) |
| 7 | two instances | `apps/api/test/shelf-alerts.e2e-spec.ts::two sweeps at once: one runs, and no reader is told twice`; `apps/api/test/shelf-alerts.e2e-spec.ts::the week holds after the copy told about leaves the shelf` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Run `apps/api/prisma/rollbacks/20261214130000_shelf_alerts.down.sql` in one transaction right before the reverted code starts (the reverted release's pre-deploy step), never after: the reverted code's Prisma client fails on any `SHELF_*` outbox row left (review round 2). It deletes the `SHELF_PRICE_DROP` and `SHELF_BACK_IN_STOCK` outbox rows, drops the added columns and index, and deletes the migration's `_prisma_migrations` row; the two enum labels stay (Postgres cannot drop them, harmless). The shelf itself is unchanged. Proven by `apps/api/test/migrations/shelf-alerts.e2e-spec.ts`.

## Review findings

### Round 1 — FAIL (STANDARD, angle général) — 1 P1

- [x] P1 apps/api/prisma/migrations/20261214130000_shelf_alerts/migration.sql:25-27 — `seenPriceXaf`/`seenInStock` NOT NULL sans défaut : l'ancien code (`shelf.service.ts:67` create sans ces colonnes) casse dès que la migration est passée (base de test partagée binah2_test cassée pour les autres branches ; en prod, fenêtre de déploiement ; revert sans rollback) — fix: migration compatible avec l'ancien code (colonnes nullables = référence inconnue posée en silence par le balayage, ou défauts sûrs), e2e « ligne sans référence → aucune alerte, référence posée » ; le rollback de binah2_test est fait par l'orchestrateur (14/12). Ne PAS renommer la migration (horodatage partagé avec 16-03 sans conséquence : tri sur le nom complet) ; les bases privées qui ont l'ancienne version (binah29_test) se rejouent via le rollback puis migrate avec DATABASE_URL explicite.
- [x] P2 tasks.md Result « Open risk » — action en prose — fix: retirer (le run l'a traitée), ou ligne `## Human to-do` si un reste humain existe.
- [x] P2 apps/api/src/shelf/shelf-alerts.sweep.ts:129-134 — la limite d'une baisse par semaine se lit sur les exemplaires encore gardés : retrait de l'exemplaire notifié (ou suppression par le libraire) → deuxième message 2 jours après — fix: lire le dernier SHELF_PRICE_DROP du lecteur via `notifications/public` (ex. `lastQueuedAt(userId, kind)`) ou état par lecteur qui survit au retrait ; e2e « retrait puis nouvelle baisse dans la semaine ».
- [x] P2 apps/api/src/shelf/shelf-alerts.sweep.ts:70-76 — `distinct` + `take` Prisma 7 relit toute la table à chaque page (OFFSET sans LIMIT) : coût quadratique toutes les 15 min — fix: `$queryRaw` `SELECT DISTINCT "userId" … WHERE "userId" > $after ORDER BY 1 LIMIT 200`.
- [x] P2 apps/api/test/shelf-alerts.e2e-spec.ts:220-224 — la partie « même sans le verrou » du critère 7 ne met rien en concurrence (le run a déjà tout déplacé) — fix: nouvelle baisse + rupture/retour, `Promise.all([sweep(), sweep()])` avant le run sous verrou, exactement une ligne de chaque type.
- [x] P2 (même cause que P1) — passage en prod sans interruption — fix: couvert par la migration compatible ; sinon note de déploiement en `## Human to-do`.
- [x] P3 critère 1 — le texte du premier message n'est pas vérifié (seul le second) — fix: asserter le texte (titre, « 7 500 F ») au premier envoi.
- [x] P3 apps/api/src/shelf/shelf-alerts.rules.ts:41-43 — retour en stock moins cher = deux messages pour le même exemplaire — fix: quand `stock === 'back'`, ne pas compter la baisse, déplacer seulement la référence (le message de retour donne le prix).
- [x] P3 — un message SKIPPED (KIND_OFF/NO_CONSENT) date `priceDropNotifiedAt` : rallumer l'alerte peut faire attendre 6 jours — fix: le noter en hypothèse dans Decisions (ou ne dater que les messages mis en file).
- [x] P3 apps/api/src/shelf/shelf-alerts.sweep.ts:139 — `droppedFromXaf` = référence précédente, pas le prix d'origine jamais barré — fix: garder le plus haut prix non vu depuis le dernier `priceDropSeenAt`, ou le noter en Decisions.
- [x] P3 `seeDrops` — marque vues toutes les lignes, y compris une baisse non affichée (épuisé) et une baisse arrivée entre GET et POST — fix: ne marquer que les ids affichés (envoyés par le client et vérifiés côté serveur), ou seulement celles antérieures au GET.
- [x] P3 rendu à l'envoi — `priceDropMessage` peut citer un exemplaire épuisé ; `backInStockMessage` ne vérifie pas que le lecteur garde encore l'exemplaire — fix: filtrer en stock / encore gardé au rendu.
- [x] P3 spec.md — « A price going up only moves seenPriceXaf up » contredit le critère 2 — fix: aligner la spec sur le critère.
- [x] P3 apps/web/__tests__/shelf.test.tsx:344 — assertion 06-06 inversée (légitime) — fix: ligne `## Test Exemption` avec la raison.
- [x] P3 apps/api/src/shelf/shelf-alerts.sweep.ts:83-86 — une erreur sur un lecteur arrête tout le balayage — fix: try par lecteur, journaliser, continuer ; test.
- [x] Reste dû : vérif navigateur du critère 6 (390/1440, fr/en) — faite après les corrections du tour 2, constats dans tasks.md → Result.

### Round 2 — PASS (re-revue complète)

- [x] P2 apps/api/src/shelf/shelf-alerts.sweep.ts:115-117,143-152, rules.ts:262 — retour en stock sans limite : n'importe qui met le dernier exemplaire au panier et laisse la réservation expirer toutes les 15 min, et chaque cycle envoie un WhatsApp payant à tous les lecteurs qui le gardent ; `backInStockNotifiedAt` écrit mais jamais lu — fix: `backInStockAllowed` (24 h) lu dans `backInStock` ; dans les 24 h, `seenInStock` repasse à true en silence ; e2e « a checkout hold that expires again and again sends one back-in-stock message a day » ; Decisions.
- [x] P3 apps/api/test/shelf-alerts.e2e-spec.ts:306 — test du verrou instable : le vrai `@Cron` tourne dans les apps e2e chaque quart d'heure — fix: job arrêté par `SchedulerRegistry` dans `beforeAll` ; la paire de runs est retentée tant que les deux sont `skipped` (verrou tenu par l'app d'un autre fichier), l'assertion `['ran','skipped']` inchangée.
- [x] P3 apps/api/prisma/rollbacks/20261214130000_shelf_alerts.down.sql — fenêtre entre le revert et le script : le client Prisma de l'ancien code échoue sur les lignes `SHELF_*` — fix: runbook « juste AVANT le démarrage du code reverté (pre-deploy), jamais après », repris dans plan.md → Rollback et tasks.md.
- [x] P3 migration.sql:16-22, sweep.ts:135 vs rules.ts:261 — une même suspension donne ou non un message de retour selon sa date — fix: un exemplaire inatteignable démarre « en stock » (remplissage et `startFrom`) ; e2e « a copy of a suspended shop kept by code from before the story is not « back » when the shop is reinstated », test de migration mis à jour ; Decisions.
- [x] P3 .coding-flow/config.json — délai de verify relevé sans ligne DOGFOODING — fix: ligne ajoutée dans docs/DOGFOODING.md.
- [x] P3 migration.sql:27-28, schema.prisma — commentaire d'index périmé — fix: seul `priceDropMessage` lit l'index ; commentaires de `seenInStock`, `priceDropNotifiedAt`, `backInStockNotifiedAt` alignés.
- [x] P3 apps/web/components/shelf/shelf-view.tsx:53-61 — un `router.refresh()` (cœur retiré) pendant la visite fait disparaître le badge — fix: les baisses lues à l'ouverture restent dans l'état de la visite ; test web « a refresh in the same visit keeps the drop shown » (rouge sans le correctif).
- [x] P3 (vérif navigateur) apps/web/components/catalog/listing-card.tsx:96-124 — sur une couverture dessinée, la ligne d'auteur (`relative z-1`) passait par-dessus la pastille « Prix en baisse » / « Plus en stock » — fix: pastilles en `z-10`, ligne d'auteur omise sous une pastille (l'auteur est nommé sous la couverture) ; tests `listing-card-cover.test.tsx` (rouges sans le correctif).
