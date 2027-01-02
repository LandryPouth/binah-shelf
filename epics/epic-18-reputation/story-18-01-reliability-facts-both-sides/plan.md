# Plan — Story 18-01

Written on 01/01/2027 on develop `4e4f9842`. Mode `STRICT`. Codable and mergeable alone, before or after 18-04.

## Implementation Context

API (`apps/api`):
- new `src/reputation/reliability/`: `reliability-rules.ts` (pure: weights, level, dates, `RELIABILITY_SINCE`), `handover-rule.ts` (pure: does this order count, for whom), `deadline-rule.ts` (pure: when a deadline is judged), `reliability-facts.service.ts` (writes), `reliability-job.service.ts` (cron), `reliability.service.ts` (read), `reliability.controller.ts`, `seller-reliability.controller.ts`, `reliability.dto.ts`, `reliability.module.ts` (+ specs, `reliability-writes.spec.ts`);
- `src/reputation/public/index.ts`: exports `ReliabilityModule`, and for the e2e `RELIABILITY_JOB`, `ReliabilityJob`, `RELIABILITY_CONFIG`;
- new `src/orders/reliability-facts.ts`, `src/disputes/reliability-facts.ts`, `src/moderation/reliability-facts.ts` (reads only), one export line in each `public/index.ts`;
- `src/disputes/`: `dispute-decision.ts`, `owner-disputes.dto.ts`, `owner-disputes.service.ts` (bad faith);
- `src/listings/reported-copies.ts`: `storeId` added to `ReportedCopy`;
- `src/common/cron-lock.ts` (`RELIABILITY_FACTS: 23`), `src/app.module.ts`, `src/legal-register.spec.ts` (only if a table held no personal data: both do, so no change expected);
- `prisma/schema.prisma`, `prisma/migrations/<date>_reliability/`, `prisma/rollbacks/<date>_reliability.down.sql`, `test/migrations/reliability.e2e-spec.ts`, `test/reliability.e2e-spec.ts`; OpenAPI regenerated.

Web (`apps/web`): new `app/[locale]/(reader)/account/reliability/page.tsx`, `app/[locale]/(seller)/seller/reliability/page.tsx`, `components/reputation/{reliability-view,reliability-entry}.tsx`, `lib/reliability.ts`; changed `components/account/my-account/account-view.tsx` (one link per width), `app/[locale]/(seller)/seller/page.tsx` (one line), `lib/navigation.ts`, `components/admin/disputes/owner-dispute.tsx` and `lib/admin-disputes.ts` (the tick), `messages/{fr,en}.json` (`reliability`, `adminDisputes.decision.badFaith*`).

Root and docs: `.dependency-cruiser.cjs`, `docs/architecture.md`, `docs/product/business-rules.md`, `docs/legal/registre-des-traitements.md`, `docs/ops/runbook.md` (the list of jobs).

Search anchors: `withCronLock`, `EscrowRelease` (a paged job with one transaction per order), `handoverWindowEnd`, `decisionOf`, `reportedCopies`, `VerifiedPhones.of`, `shopWhatsApp`, `AuditService.history`, `lockActiveAccount`, bethl `apps/api/src/reviews/reliability-rules.ts` (formula and spec cases).

Avoid: an import of `payments` (18-07 makes `payments` read `reputation`: it would be a cycle); a write to another module's table; a level computed in the web; an enum value or a text for a « later » row.

## Which rows have a source today

Checked in the code, not in the spec.

| Row | On develop | Where |
|---|---|---|
| Handed over | yes | `handedOverAt`, by the code (`seller-parcel.service.ts`) or the owner (`owner-handover.service.ts`) |
| Dispute lost | yes | `OwnerDisputes.decide` writes `decidedAgainst`; final, a second decision is 409 |
| Bad faith | no field, no tick | added here: no other story owns it |
| Deadline missed | yes, as data only | `acceptBy` is set by `mark-paid.ts`; nothing happens when it passes, and `accept` still works after it |
| Misleading listing | partly | `ListingReport.outcome = REMOVED` with its reason. A removal from « Catalogue » has only a free text: not counted |
| Paid order abandoned, cancelled, never handed over | **no** | `ORDER_TRANSITIONS.PAID = ['ACCEPTED']`: a paid order cannot be cancelled; 08-13's 7-day list says no one's fault |
| Pickup missed | **no** | nothing declares it |
| Abusive report | **no** | `DISMISSED` means « Ignorer », not abusive |

**Plugged later.** Each one is a new step in `ReliabilityJob.run()`, an enum value and its texts:
- 08-20 (cancel and refund by hand): the shop's own cancellation → shop; refunded by the owner after 7 days → who is at fault must be told by 08-20's refund cause. It must skip an order that already has a `DISPUTE_LOST` fault, or one event counts twice.
- 18-06: a third answer, « Abusif », beside « Ignorer » → reader.
- Pickup missed: a small story after 18-05, since « not contested » needs the contest.

Until then a shop can collect two kinds of faults a reader cannot. Nothing uses the level before 18-02; see the owner's question in ORDER.md.

## Data

```prisma
enum ReliabilityParty { READER SHOP }
enum ReliabilityFaultKind { DISPUTE_LOST DISPUTE_BAD_FAITH ACCEPT_DEADLINE_MISSED LISTING_MISLEADING }
enum ReliabilityOrigin { DISPUTE ORDER_DEADLINE LISTING_REMOVAL }

/// One handed-over order (story 18-01). @personal
model ReliabilityFact {
  orderId   String    @id @db.Uuid            // relation Order, onDelete: Cascade
  readerId  String    @db.Uuid                // relation User, Restrict, as Order.buyerId
  storeId   String    @db.Uuid                // relation Store, Restrict
  at        DateTime                          // handedOverAt
  settledAt DateTime?                         // null: waits for the dispute window or an open dispute
  forReader Boolean   @default(false)
  forShop   Boolean   @default(false)
  @@index([readerId, storeId, at])
  @@index([storeId, at])
  @@index([at])
}

/// @personal
model ReliabilityFault {
  id         String @id @default(uuid()) @db.Uuid
  party      ReliabilityParty
  userId     String? @db.Uuid                 // Cascade
  storeId    String? @db.Uuid                 // Cascade
  kind       ReliabilityFaultKind
  halfPoints Int                              // 1, 2 or 4: no float in the database
  originKind ReliabilityOrigin
  originId   String @db.Uuid                  // no foreign key: the origin may go, the fault stays
  orderRef   String?
  title      String?                          // the book of a removed listing
  at         DateTime
  expiresAt  DateTime
  voidedAt   DateTime?
  voidReason String?
  createdAt  DateTime @default(now())
  @@unique([originKind, originId])
  @@index([userId, expiresAt])
  @@index([storeId, expiresAt])
}
```

- Partial index `ReliabilityFact_waiting_idx` on (`at`, `orderId`) where `settledAt IS NULL`.
- `Order`: `@@index([handedOverAt])`. `Dispute`: `badFaith Boolean @default(false)`.
- CHECKs: `ReliabilityFact_waiting` (`settledAt` null ⇒ both false); `ReliabilityFault_party` (READER has `userId` only, SHOP has `storeId` only); `ReliabilityFault_points` (`halfPoints IN (1,2,4)`); `ReliabilityFault_void_whole` (`voidedAt` and `voidReason` together); `ReliabilityFault_expiry` (`expiresAt > at`); `Dispute_bad_faith_side` (`NOT "badFaith" OR COALESCE("decidedAgainst" IN ('SHOP','READER'), false)`).
- `forReader` / `forShop` in place of one flag: a lost dispute takes the point from one side only.
- No reason is stored for an order that does not count, so « shared a number » is never written about anyone.
- Down: drop the two tables, the three enums, the order's index, the CHECK and the column. The bad-faith ticks are lost: said in the file's header.

## Design

### The rules (pure)

- `levelOf(handed, halfPoints)`, in integers, `p = halfPoints`: `2h + p < 6` → `NEW`; `2h ≥ 19p + 6` → `VERY_RELIABLE`; `6h + 6 ≥ 17p` → `RELIABLE`; else `TO_WATCH`. This is the spec's rate multiplied out: `5.7 / 6` lands exactly on 0.95 and a float would decide. The unit test compares it with fractions, for h 0–200 and p 0–40.
- `countsUntil(at)`: the same calendar day one year later, UTC (bethl).
- `judgedAt(acceptBy)`: the Douala hour is 10 to 19 → `acceptBy`; else the next 10:00 in Douala (UTC+1 all year).
- `handoverCounts({ booksXaf, items, verdicts, selfDealt, pairTaken })` → `{ forReader, forShop }`.
- One table, `FAULT_HALF_POINTS`, keyed by kind, with no party in it: the symmetry is in the shape, and a spec asserts it.
- `RELIABILITY_SINCE`: one constant, the merge day at 00:00 Douala, set at closure. Production opens later on an empty database, so nothing has to be done there. To restart the count, change that one line: reads filter on it too, so it acts at once. No variable, no screen. Tests inject another date through `RELIABILITY_CONFIG`.

These live in the API, not in `packages/shared`: the web may not compute a level.

### The job

`RELIABILITY_JOB`, `@Cron('0 25 * * * *')`, off in tests, under `CRON_LOCK.RELIABILITY_FACTS = 23`. Five steps in this order, each in its own try: a failure is reported by `reportCronError` and the next step runs. Every write transaction first takes `pg_advisory_xact_lock(821, 1)` (taken classes: 502, 606, 701, 801, 811), so a run past its cron timeout cannot overlap the next one.

1. **Note.** `handedOverSince(db, from, cursor, 200)` (`orders/public`): orders `HANDED_OVER` with `handedOverAt ≥ from`, by (`handedOverAt`, `id`). `from` is the later of `RELIABILITY_SINCE` and our latest `at` less 1 h, the hour covering commits out of order. `createMany` with `skipDuplicates`, unsettled.
2. **Settle.** Our unsettled rows with `at ≤ now − 24 h 10 min`, by (`at`, `orderId`), 200 at a time, cursor kept so that an open dispute does not block the page. One transaction each: the lock; the row `FOR UPDATE`; `disputeVerdicts(tx, orderId)` (`disputes/public`), one query for every dispute of the order, so open and decided are one snapshot; any open → left for the next run; an earlier unsettled row of the pair less than 30 days before (by `at`, then `orderId`) → left too; the order's facts (`orders/public`); the pair check (a settled row of the pair with either flag and `|at − other| < 30 days`, before or after); then update where `settledAt IS NULL`.
3. **Disputes lost.** `decisionsAgainst(db, since, cursor, 200)` (`disputes/public`): `DECIDED`, `decidedAgainst` SHOP or READER, `decidedAt ≥ since`. Few rows: read whole, 12 months at most. Insert on conflict do nothing.
4. **Deadlines.** `missedDeadlines(db, from, now, cursor, 200)` (`orders/public`): `paidAt ≥ now − 9 days`, status from `PAID` on, `acceptBy ≤ now`, `acceptedAt` null or later than `acceptBy`. Served by the index (`status`, `paidAt`). Kept if `judgedAt(acceptBy) + 10 min ≤ now` and `acceptedAt` is null or after `judgedAt`. Skipped if the journal (`audit.history('Store', ids, [SHOP_SUSPENDED, SHOP_REINSTATED])`) says the shop was suspended at any time in [`paidAt`, `judgedAt`]. `at` is `acceptBy`. Nine days: 48 h is the longest deadline, the rest covers a job that was down; beyond, the miss is forgotten, in the shop's favour.
5. **Listings.** `misleadingRemovals(db, since, cursor)` (`moderation/public`): reports closed `REMOVED` grouped by (`listingId`, `closedAt`), at least one of them `MISLEADING_CONDITION` or `OTHER_COPY_PHOTOS`; origin = the group's smallest report id. The shop and the title come from `reportedCopies`. Then void: for our unvoided faults of this origin, a `LISTING_RESTORED` line later than `at` → `voidedAt`, `voidReason = 'LISTING_RESTORED'`. The journal is read, not today's status: a listing restored then removed again between two runs still has its first fault voided.

A reader's fault is written only after `lockActiveAccount(tx, userId)` says true, so a deleted account never gets one back.

`selfDealt` is one boolean computed inside `orders/public`: `buyerId = store.ownerId OR recipientPhone = store.phone`; no number leaves the module. Then `VerifiedPhones.of([{ userId: buyerId, phone: store.phone }])`, the phone read through `shops/public` (`shopWhatsApp`, digits only: put the `+` back), is compared in memory and not kept.

### Reading

`GET /v1/me/reliability` and `GET /v1/seller/reliability` answer the same shape: `{ level, handedOver, faults: [{ kind, points, orderRef, title, at, until }] }`. Two queries: a count (`forReader` or `forShop`, `at` in the last 12 months and after `RELIABILITY_SINCE`) and the live faults, newest first. All live faults make the level; 50 at most are shown, with `moreFaults`.

| Route | Guard | Answers |
|---|---|---|
| `GET /v1/me/reliability` | `JwtAuthGuard` | 200; 401 `UNAUTHENTICATED` |
| `GET /v1/seller/reliability` | `@Roles('SELLER')`, then `ownApprovedOrSuspendedShop` | 200; 401; 403 `FORBIDDEN` or `SHOP_NOT_APPROVED` |
| `POST /v1/admin/disputes/{id}/decision` | as today | `badFaith?: boolean`, false when absent; true with `NONE` → 400 `DISPUTE_DECISION_INVALID` |

Neither read takes a path, query or body parameter. `Cache-Control: no-store`.

### Bad faith

`Dispute.badFaith` is written with the decision and put in the `DISPUTE_DECIDED` journal line's `after`. Old clients still work. The comment « never shown to the parties » on `decidedAgainst` becomes « shown to that party only, on its own reliability page ».

### Privacy

| Who | Reads |
|---|---|
| The reader | their own facts |
| The shop's owner | the shop's own facts; the order ref and the book title they already know |
| The other party, the public, a signed-out visitor | nothing: no route, no field added to any other answer |
| The admin | nothing new (the journal as today) |
| A deleted account | `AccountDeletionHooks` deletes its `ReliabilityFault` rows; the facts stay, tied to the anonymised row as the order is, and serve the shop's count |

Register: one row, « Fiabilité », with both tables. The privacy page gets one sentence (`legal` messages).

### At the same time

| Case | Result |
|---|---|
| Two instances | the cron lock, then the advisory lock, then the unique keys |
| Crash between steps or orders | the next run takes up again: each order is its own transaction |
| The owner decides while an order is settled | one query sees the dispute open (left) or decided (used) |
| Account deleted while a fault is written | `lockActiveAccount`: one waits for the other |
| A dispute opened at the last second of the 24 h | the margin of 10 minutes, as 08-13 |

## Screens

No board exists for reliability in `docs/design/maquette`. Take the page's frame from `Compte` / `Compte-mobile` and `Vendeur-reglages*` (headings, rows divided by rules), not their labels in capitals.

**« Ma fiabilité »**, the same component for both sides. No card, no eyebrow, no italics, no coloured word; colour for links only.
- 390 px, one column: back link, title (serif, 34 px), the level (serif, 26 px, ink), one sentence, « {n} commandes comptées », then « Ce qui compte contre vous » (rows with rules between), « Comment c'est compté », « Comment progresser ».
- 1440 px: title across; left column `minmax(0,1fr)` with the level and the faults, right column 340 px with the two explanations, gap 44 px.
- No history: `EmptyState art="empty"` (drawn shelf, no `label`) in the left column, the explanations stay.
- Full height comes from the shell. Error: `ErrorState` with « Réessayer ». Loading: `Skeleton`.
- A fault's row: what, then date and end, then a link to the order. Never « Contester ».

| Place | fr | en |
|---|---|---|
| Title, and the links to it | Ma fiabilité | My reliability |
| Title, shop | Fiabilité de la boutique | Shop reliability |
| Account row hint | Vos commandes, et ce qui compte contre vous | Your orders, and what counts against you |
| Line on « Ma vitrine » | Fiabilité de la boutique : {level}. Voir le détail | Shop reliability: {level}. See details |
| Level | Nouveau / Fiable / Très fiable / À surveiller | New / Reliable / Very reliable / Needs attention |
| Sentence, NEW | Pas encore assez de commandes pour un niveau. Cela ne vous pénalise pas. | Not enough orders for a level yet. It does not count against you. |
| VERY_RELIABLE | Vos commandes se passent très bien. | Your orders go very well. |
| RELIABLE | Vos commandes se passent bien. | Your orders go well. |
| TO_WATCH | Ce qui compte contre vous pèse lourd face à vos commandes comptées. Vous seul voyez ce niveau. | What counts against you weighs heavily against your counted orders. Only you can see this level. |
| Count | {n} commande(s) comptée(s) sur 12 mois | {n} order(s) counted over 12 months |
| Faults, title | Ce qui compte contre vous | What counts against you |
| Faults, none | Rien ne compte contre vous. | Nothing counts against you. |
| DISPUTE_LOST | Litige tranché contre vous | Dispute decided against you |
| DISPUTE_BAD_FAITH | Litige tranché contre vous, fausse déclaration | Dispute decided against you, false statement |
| ACCEPT_DEADLINE_MISSED | Commande acceptée trop tard, ou pas acceptée | Order accepted too late, or not accepted |
| LISTING_MISLEADING | Annonce trompeuse retirée : {title} | Misleading listing removed: {title} |
| Dates | Le {date}. Ne comptera plus après le {until}. | On {date}. Stops counting after {until}. |
| Link | Voir la commande | See the order |
| How, title | Comment c'est compté | How it is counted |
| How, 1 | Une commande remise peut compter à partir de 24 h après la remise, une fois ses litiges terminés. Si un litige est tranché contre vous, elle ne compte pas pour vous. | An order handed over can count from 24 hours after the handover, once its disputes are over. If a dispute is decided against you, the order does not count for you. |
| How, 2 | Entre le même lecteur et la même boutique, une seule commande compte par 30 jours, à partir de 1 000 F de livres, la plus ancienne d'abord : la suivante attend que la première soit jugée. | Between the same reader and the same shop, one order counts every 30 days, from 1,000 FCFA of books, the oldest first: the next one waits until the first is judged. |
| How, 3 | Une commande remboursée en entier ne compte pas. Une commande dont le destinataire a le numéro de la boutique non plus. | An order refunded in full does not count. Nor does an order whose recipient has the shop's number. |
| How, 4 | La règle est la même pour les lecteurs et les boutiques. Tout cesse de compter après 12 mois. | The rule is the same for readers and shops. Everything stops counting after 12 months. |
| Improve, title | Comment progresser | How to improve |
| Improve, reader | Donnez le code seulement quand vous avez les livres en main. Signalez un souci avec des photos fidèles. | Give the code only once you hold the books. Report a problem with honest photos. |
| Improve, shop | Acceptez les commandes à temps. Décrivez l'état réel des livres et montrez vos propres photos. | Accept orders on time. Describe the real condition of the books and show your own photos. |
| Empty, title | Votre historique commence à la première commande comptée. | Your history starts with your first counted order. |
| Error | Votre fiabilité n'a pas pu être lue. | Your reliability could not be read. |
| Owner's tick, side shop | La boutique a fait une fausse déclaration (compte double) | The shop made a false statement (counts double) |
| Owner's tick, side reader | Le lecteur a fait une fausse déclaration (compte double) | The reader made a false statement (counts double) |
| Admin on the shop's page, title | Cette page est réservée aux libraires. | This page is for booksellers. |
| Same, description | Elle montre la fiabilité d'une boutique, à son libraire seulement. | It shows a shop's reliability, to its bookseller only. |
| Decided dispute, when ticked | Fausse déclaration retenue : la faute compte double. | False statement upheld: the fault counts double. |

The tick is a `Checkbox`, shown only once a side is chosen, unticked again when the side changes, and said in the confirmation. « À surveiller » reads as private because it is, until 18-02, which keeps it so. Entries: reader, a link in the account's table of contents (wide), a row in the profile group (desktop) and a `TapRow` in « Acheter » (phone); shop, one line on « Ma vitrine », streamed in a `Suspense`, absent when its read fails.

## Decisions

- **Facts stored, level computed.** 18-02 and 18-03 need counts for many shops at once; the level itself is two queries, so it can never be stale.
- **A whole refund gives no point.** The money comes back, so the point would be free: two friends could make a history for nothing.
- **Books kept, not books ordered,** for the 1 000 F: otherwise order 10 000 F, refund 9 900 F, keep the point.
- **Rolling 30 days, not calendar buckets:** two orders on either side of a bucket's edge would both count, against the AC.
- **Night deadlines judged at 10:00.** `ORDER_ACCEPT_HOURS` is 2 by default: a shop asleep would collect a fault for each evening order. The reader sees no change.
- **The phone only.** `Session` holds no address and this story adds none. The payout number would need an import that closes a cycle with 18-07. Both go to 18-06.
- **Only removals made from « Signalement »:** the report names what was wrong and the owner agreed by removing. A removal from « Catalogue » has a free text that no code should interpret.
- **The fault keeps a ref and a title,** not a foreign key: it is a dated record, readable when the listing is gone.

### The owner's decisions of 01/01/2027

The owner agreed to every recommendation of `order-18-01.md` « Questions for the owner »:

- The rows that have a source count now, though a shop has more of them than a reader: nothing uses the level before 18-02.
- A deadline that ends at night is judged at 10:00.
- « Pickup missed » is added by a small story after 18-05.
- Ratings are signed « Aïcha N. », said before sending (18-04).
- A hidden comment's stars stay (18-04).
- The privacy page gains two sentences (this story adds its one, as this plan says). No account is asked to accept again while the site is not open: the version is raised once, at opening. So the pinned hash of the legal texts is replaced under version 1.

### Taken while implementing

- **A body sent to a read is refused by a guard** (`NoBodyGuard`), not by `@Body()`: that one puts a required body in the OpenAPI of a `GET`, which the generated client then asks for.
- **`moreFaults` is a number,** and the page says « Et {n} autres fautes plus anciennes. » / "And {n} older faults." (not in the table of texts).
- **Texts the table did not give:** the desktop row's link « Voir » / "See"; the empty state's description is the sentence of « Nouveau »; the contents entry is « Ma fiabilité ↗ », as its neighbours.
- **"1,000 FCFA" in English,** not "1,000 F": the project's rule, held by `client-messages.test.ts`.
- **The account's three texts are under `myAccount.reliability`:** the account page's client messages are not widened.
- **The job notes handovers from the latest fact minus one hour** (commits land out of order; `handedOverAt` is always the server's now).
- **The 30-day pair is looked for since `RELIABILITY_SINCE` only.**
- **The verified-number comparison needs the shop's number,** which `shopWhatsApp` gives for an approved or suspended shop only.
- **`listings/public` exports `LISTING_RESTORED`** and a reported copy carries its `storeId`.

### Taken after review round 1

- **A pair is judged oldest first** (P3-3). An order waits while an earlier one of the same reader and shop, less than 30 days before it, is not judged. So an open dispute on day 0 holds the points of days 20 and 40 until it ends, and what counts is then what would have counted without waiting. Chosen over re-judging counted orders, which would take back a point already shown.
- **Shared numbers** (P3-2). Checked: the buyer owns the shop; the order's recipient number is the shop's; the shop's number is one the buyer verified by code and still kept (purged after 30 days). The page now names the recipient's number only. Any other shared number goes to **18-06**.
- **For 18-05 (appeal).** P3-7: a listing already removed, its leftover report then closed with « Retirer », gives the fault at that late date; it follows the spec (a report closed `REMOVED`), and the appeal is where the shop contests it. P3-9: a platform outage still charges shops a missed deadline; the appeal must be able to void it.

## Security Questions (for the STRICT review)

- Can anyone read, guess or infer another person's faults, by a parameter, an error or a count?
- Can a person make facts for themselves: own shop, shared number, refunds, split orders, a second account?
- Can a party cause a fault to the other without the owner's decision?
- Can a fault be written twice, or come back after an account is deleted?

## Read again as a dishonest person

| Attempt | Answer |
|---|---|
| Order from my own shop | allowed by the checkout today; never counts |
| Two accounts of mine, different numbers | 1 point per 30 days and per shop, fees paid each time. What is left goes to 18-06 |
| Order, hand over, refund whole by agreement | no point |
| Open many disputes to hurt a shop | only the owner's decision counts; an open dispute delays its order's point and those of the same pair behind it, no other |
| Report a rival's listing | counts only if the owner removes it; one fault per removal, however many reports |
| Leave a dispute open to hide a bad level | the fault comes with the decision; no point is gained meanwhile |
| Delete the account to erase faults | works, and the count starts at zero too. Kept for 18-06 |
| Delete the account before its order is judged, to hide a number shared with the shop | works: the deletion erases the verified number, so the comparison finds nothing and the shop gets the point. Left to 18-06 |
| Press the routes twice, two tabs | read only |
| Send `badFaith: true` with `NONE` | 400, and the CHECK |
| Move one's clock | every date is the server's |

Fixed after this reading: whole refunds, books kept, the night, the restored-then-removed listing, the lock on the deleted account.

## Test Plan

Fixtures: new `test/fixtures/reliability-world.ts` (accounts, shops, orders with dates written on the row). Tests first, red, in each step.

Mutations to try: the 24 h 10 margin at 0; the pair check one way only; `forShop` left true after a lost dispute; the unique origin dropped; `judgedAt` returning `acceptBy`.

## Acceptance Traceability

| AC | Tests |
|---|---|
| 1 | `test/reliability.e2e-spec.ts`::AC 1; `apps/web/__tests__/reliability.test.tsx`::very reliable |
| 2 | `reliability-rules.spec.ts`::one table for both parties; e2e::AC 2 (shop, reader, bad faith for each) |
| 3 | `reliability-rules.spec.ts`::new and neutral, ::same answer as the fractions; e2e::AC 3 |
| 4 | `handover-rule.spec.ts`; e2e::AC 4 (4 in 30 days; days 0, 20, 40 give 2; settled out of order; own shop; recipient's number; verified number) |
| 5 | e2e::AC 5 (the day before, the day after, voided) |
| 6 | e2e::AC 6 (id in the path, query, body; signed out; reader on the seller's route; suspended shop); `roles-coverage.spec.ts` |
| 7 | e2e::AC 7 (open, each side, part, whole, settled by the parties) |
| 8 | `deadline-rule.spec.ts` (19:59, 20:00, 09:59, 10:00, month end); e2e::AC 8 |
| 9 | e2e::AC 9 (misleading, photos, piracy only, catalogue, restored, restored then removed again) |
| 10 | e2e::AC 10 (twice, two instances, one order failing) |
| 11 | e2e::AC 11 |
| 12 | e2e::AC 12 (deleted before the job, after it, during it) |
| 13 | `reliability.test.tsx` (each level, no history, error, fr/en), `account.test.tsx`, `admin-disputes.test.tsx` (the tick); browser at 390 and 1440, fr and en |

Also: `reliability-writes.spec.ts` (only `reputation/reliability` writes the two tables), `test/migrations/reliability.e2e-spec.ts` (up, each CHECK, down), `test/disputes-admin.e2e-spec.ts` (bad faith accepted, refused, journaled).

## Performance

- Each page: 2 queries on (`readerId`…) or (`storeId`, `at`), at most one row per order of that person over 12 months. Bound: 50 ms p95 with 10 000 facts for one shop, checked once by `EXPLAIN`.
- The job: pages of 200; only new, waiting or last-9-days rows, apart from disputes and removals (12 months, few).

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert, then the down file. Nothing else reads the tables. To stop the job alone: revert its `@Cron` line.

## Left out

Everything in the spec's « Out of Scope »; a message when a fault is written; a history of levels; an admin page.

## Review findings

### Round 1 — FAIL (Sonnet, spec and access)

- [x] P2-1 « Plusieurs commandes se sont mal passées » is false: one fault, or a removed listing, reaches « À surveiller ». Fixed: the sentence says what weighs, not how many; « Vous seul » kept, checked (the reader route reads self only, the shop route is the owner with role SELLER, no admin route reads the two tables).
- [x] P3-1 « Tout s'efface après 12 mois »: the rows are kept, they stop counting. Fixed: « cesse de compter ».
- [x] P3-2 The shared-number sentence and AC 4 say more than is checked. Fixed: the page and AC 4 say what is checked; the rest to 18-06 (Decisions).
- [x] P3-3 The pair rule depends on the order in which facts arrive: an open dispute on day 0 lets day 20 count and loses day 40. Fixed: a pair is judged oldest first (Decisions); test with a dispute on day 0.
- [x] P3-4 Comments say SELLER and ADMIN, the route is SELLER only; an admin who owns a shop gets a blank page. Fixed: as « Colis » and « Demandes », « réservé aux libraires ».
- [x] P3-5 The owner's view of a decided dispute never shows the bad-faith tick. Fixed: `badFaith` in the owner's dispute answer, one line when ticked.
- [x] P3-6 A suspended shop reaches its reliability page by URL only. Fixed: the line is under the suspension.
- [~] P3-7 A listing already removed, its leftover report then closed with « Retirer », gives a late fault. Set aside: follows the spec (a report closed `REMOVED`); noted for 18-05 (appeal).
- [x] P3-8 The spec's criteria are numbered, not boxes: the proof scan does not see them. Fixed: boxes, numbers and text kept (P3-2 and P3-3 reword AC 4 and « What counts »).
- [~] P3-9 A platform outage still charges shops a missed deadline. Set aside: noted for 18-05 (appeal).

### Round 2 — FAIL (Opus, whole diff)

- [x] P2-1 « Une commande remise compte 24 h après la remise, s’il n’y a pas de litige ouvert » is false when an earlier order of the same pair is not judged yet, and when a dispute was decided against the person. Fixed: « peut compter », the disputes over, the party decided against; the pair sentence says the oldest first; fr, en and rule F2, checked against `settle` and `handoverCounts`.
- [x] P3-1 « Votre historique commence à la première commande remise » is untrue for an order just handed over, under 1 000 F, refunded or in dispute. Fixed: « la première commande comptée », fr and en.
- [~] P3-2 Deleting the account before the judgement erases its verified number, so the shop gets the point. Set aside: the number must go with the account; in « Read again as a dishonest person » and the 18-06 list.
- [x] P3-3 `settle`'s look at later facts of the pair (`lt: row.at + PAIR_MS`) is held by no test; the mutation row of tasks.md is stale. Fixed: guard kept; e2e « a later order already judged… », red with `lt: row.at`; row corrected.
- [x] P3-4 The `forbidden` state of the shop's page draws its label in capitals. Fixed: no label, its two message keys removed.
