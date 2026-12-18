# Plan — Story 09-04

## Implementation Context

Likely files: `apps/api/src/disputes/{disputes.module,disputes.service,dispute-window,disputes.controller,seller-disputes.controller,disputes.dto}.ts` (+ specs), `disputes/public/index.ts`, a migration (`Dispute`, `DisputeMessage`), `orders/public` (an order's parties, status, `handedOverAt`, `readyAt`), `listings/public` (photo uploads), `notifications/public`, `.dependency-cruiser.cjs` (`disputes-boundaries`, `disputes-public-only`), `disputes-writes.spec.ts`, `PER_USER_LIMITS` (`perUserDispute`), `apps/api/test/disputes.e2e-spec.ts`; web: the order page and parcel page blocks, `components/disputes/*`, fr/en keys; OpenAPI regenerated.

Execution mode: `STRICT` (another party's order, personal photos, a new module). Scout: no.

Avoid: `orders` internals (only `orders/public`), money tables, the transitions.

## Decisions

- The window is computed by the server from `handedOverAt` / `readyAt` (`dispute-window.ts`), never sent by the web.
- The thread is a record, not a chat (owner, 12/12): no live updates, no typing indicator; WhatsApp stays the conversation.
- Reasons, proofs, window, the shop's « Rembourser » and the guards changed on 14/12/2026 (epic 08 decision 12; `docs/plans/payment-mmgate.md` §10): the reasons table lives once in `packages/shared/src/dispute-reasons.ts`; `outcome` / `refundItemIds` are the interface 08-07 reads through `disputes/public` (`outcomeOf(orderId)`), so `disputes` never calls `payments`.
- Assumption (owner absent 14/12): window 24 h after handover, aligned on the escrow release (was 48 h, 13/12 assumption). To confirm with the owner.
- Implementation (18/12): `Dispute` / `DisputeMessage` / `DisputePhoto` (the photos as rows, not a `photoIds` array: one upload belongs to one message, `uploadId` unique, the URL copied as listing photos do). The thread is one table of entries (`kind`: OPENED, MESSAGE, DISAGREE, REFUND_AGREED, PROPOSED_RESOLVED, RESOLVED, ESCALATED) so the shop's and the owner's steps read as one record. One open dispute per order is a partial unique index (`Dispute_one_open_per_order`), backed by a 409 on P2002. Checks on the whole row in SQL (outcome with its author and lines, closed dated, escalation whole, text 10–1 000, a disagree reason only on DISAGREE, Cloudinary URLs only).
- The notification kinds are a second migration (`20261218100100_dispute_notifications`, `ADD VALUE IF NOT EXISTS`, as 09-02 did): an enum value added in the same transaction as the tables is not usable in it; its rollback deletes the outbox rows first.
- The API keeps a copy of the shared reasons (`disputes/dispute-rules.ts`, the `moderation/report-rules.ts` pattern: the API build never compiles `packages/shared`), checked equal to the shared table and the DB enums by `dispute-rules.spec.ts`.
- Photos go through each party's existing upload route (`/v1/request-photos` for the reader, `/v1/seller/photo-uploads` for the shop): `listings/public`'s `DisputePhotos.take` locks the upload, checks it is the caller's own, READY, not attached anywhere, and sent after the cutoff (reader: the handover, or the acceptance for NOT_HANDED_OVER; shop: the acceptance). Kept 1 year after the dispute closes (`DISPUTE_PHOTO_KEPT_MS`, the photo cleanup's SQL), never discarded while attached.
- The shop's « Marquer comme résolu » proposes (`shopProposedResolvedAt`, idempotent); the reader's settles: `RESOLVED`, `NO_REFUND`, journal `DISPUTE_RESOLVED`.
- Assumption (owner absent): when the reader settles without a refund, `outcomeBy` is `SHOP` (the enum has SHOP | OWNER: the parties settled between them, not the owner).
- Assumption (owner absent): the hourly escalation sweep (`DisputeSweeps`, cron lock `DISPUTE_ESCALATION_SWEEP`) is built here, not left to 09-05: AC5 needs it, and an unanswered dispute must not wait for 09-05. 09-05 adds the owner's view and decision on top.
- Assumption (owner absent): `DISPUTE_OPENED` / `DISPUTE_ANSWERED` follow the recipient's « Suivi des commandes » preference (`ORDER_TRACKING`): no new preference toggle. `DISPUTE_ANSWERED` goes to the reader at most once per dispute and per hour (`readerNoticeHours`, review round 1 P2: `notifications.lastAskedAt` with the dispute's ref; a SKIPPED row told no one and does not count), the refund always; `DISPUTE_OPENED` to the shop owner. Only the ref and a link, never the text nor a photo.
- Assumption (owner absent): a reader's 4th dispute counts the disputes they opened in the 90 days before (any outcome); escalated at once by `SYSTEM`, never refused.
- Assumption (owner absent), the UX question of the spec: an open dispute does not reopen 11-08's « Écrire à la boutique » after the handover; the thread is the record, and the shop's buyer phone stays on its parcel page. To revisit with the owner (09-05).
- Web: the reader's form is its own page (`/orders/{ref}/dispute`, board Litige is a page with its crumb), reached from « Un souci avec cette commande ? » on the order (or « Voir le litige »); the shop's « Litige » sits on the parcel page under the timeline, with « Rembourser » and « Je ne suis pas d'accord » in the one Overlay (a Drawer at ≤ 700 px). The board's « Ce que vous souhaitez » (return or discount) and « Autre » are not built: replaced by the 14/12 rules (closed list, the shop's refund).
- `.dependency-cruiser.cjs`: `disputes` reaches `orders/public`, `listings/public`, `shops/public`, `notifications/public`, `audit`, `identity` hooks only; `orders` never imports `disputes`.
- Review round 1 (18/12), Assumption (owner absent): a refund the shop agreed to (`REFUND_ALL` / `REFUND_ITEMS`) or the owner's decision (`DECIDED`, 09-05) closes the order to new disputes: 409 `DISPUTE_ALREADY_SETTLED`, `openable` empty. A settlement without refund (`NO_REFUND`) keeps the window open (« Signaler un autre souci »): an open → resolve → open loop is bounded by the 24 h window, `perUserDispute`, and the 4th dispute in 90 days going to the owner at once. **For 08-07:** one refund per order at most through disputes, and a refund is capped at the order's total.
- Review round 1: the shop's « Marquer comme résolu » alone is a proposal, not an answer: it tells the reader (throttled) but does not set `shopAnsweredAt` nor `SHOP_ANSWERED`, so the 48 h silence clock still runs.
- Review round 1: a reader's openings are serialised by a transaction advisory lock (`dispute-open:<userId>`): the account row is only locked FOR SHARE (`lockActiveAccount`, shared), and two openings at once would both count the same past disputes.
- Review round 1, kept exception to the boundary rule: `orders/seller-orders.service.ts` reads `Dispute` (open or not, one id) for the « Litige » chip through the Prisma relation. A read through `disputes/public` would make `orders` import `disputes`, which already imports `orders/public` (a module cycle `.dependency-cruiser.cjs` forbids). The read is one existence check, never a write; to move behind an event or a view if 09-05 needs more.
- Review round 1, kept for production: dispute photos are delivered by public, unsigned Cloudinary URLs, as request and listing photos are (only the two parties get the URL through the API; the public id holds a UUID). A parcel photo may show an address label: authenticated or signed delivery is a `before: deploy` Human to-do, not built here (it changes the upload pipeline every photo shares).
- Review round 1: on a phone « Envoyer » (form and reply) carries a scroll margin above the tab bar and its pill (`sendRoom`), so scrolling or focusing it never leaves it under the floating bar.
- Browser check on a private clone of the dev data (`binah_s0904_browse`, dumped from `binah` read-only, migrated, dropped afterwards): the demo accounts exist there without creating any; the demo seed refuses test databases.

- Review round 2, Assumption (owner absent): once a dispute is ESCALATED the owner decides (09-05): the reader's « Marquer comme résolu », the shop's « Rembourser » and « Marquer comme résolu » answer 409 `DISPUTE_ALREADY_ESCALATED` (`withTheOwner`); messages and « Je ne suis pas d'accord » still go in, for the owner to read. The shop's page hides those two buttons once escalated, as the reader's already did. A `CODE_CONTESTED` (fraud signal) can no longer leave the owner's queue by one POST.
- Review round 2: the photo picker keeps the gallery (no `capture`), as `listing-photos.tsx` does: a reader may have taken the photo before opening the dispute, and `capture` would hide the gallery on some phones. The spec's « on a phone the picker opens the camera first » is set aside; a « Confirm » line is in the Human to-do.
- Review round 2: `orders/seller-orders.service.ts` copies `OPEN_STATUSES` as literals (the module cycle above); a comment points to it and the chip e2e pins each open status and a settled one.

## Security Questions (for the STRICT review)

- Can a party read another order's dispute or photos (photo URLs signed and scoped)?
- Can the guard be bypassed through the photo captions or the reason `OTHER`?
- Does any notification carry the text or a photo URL?

## Test Plan

Unit (window, transitions), e2e (parties, window, guard, escalate timing, idempotence), web tests, browser 390/1440 fr/en.

## Acceptance Traceability

1. `apps/api/test/disputes.e2e-spec.ts::AC1: damaged, 1 of 3 books, handed over 2 h ago, a text and 1 photo` (+ `apps/web/__tests__/disputes.test.tsx::the shop sees the banner, the reader's photo beside its copy's…`)
2. `apps/api/test/disputes.e2e-spec.ts::AC2: a reason needing a photo without one: 422 DISPUTE_PHOTO_REQUIRED…` (+ `apps/api/src/disputes/dispute-window.spec.ts::a reason that needs a photo, sent without: missing…`)
3. `apps/api/test/disputes.e2e-spec.ts::AC3: handed over 25 h ago, or ready for 1 day (NOT_HANDED_OVER): 409 DISPUTE_WINDOW_CLOSED` (+ `dispute-window.spec.ts::NOT_HANDED_OVER: not after 1 day ready, yes after 4 days…`)
4. `apps/api/test/disputes.e2e-spec.ts::AC4: « Rembourser » the dispute's book: RESOLVED, REFUND_ITEMS…, no money row`
5. `apps/api/test/disputes.e2e-spec.ts::AC5: CODE_CONTESTED, the shop silent 48 h, or a reader's 4th dispute in 90 days: ESCALATED by « Système »` (+ `::review 09-04 round 2: the 4th dispute counts the 90 days before only…`, `::review 09-04 round 2: once escalated, the owner decides…`)
6. `apps/api/test/disputes.e2e-spec.ts::AC6: the shop answers, proposes resolved, the reader confirms…`
7. `apps/api/test/disputes.e2e-spec.ts::AC7: a text with a phone number, from either side: refused by the 14-02 guard`
8. `apps/api/test/disputes.e2e-spec.ts::AC8: another reader, another shop, the owner: 404/403 and nothing changes; a second open dispute: 409…`
9. `apps/api/test/disputes.e2e-spec.ts::AC9: escalating 23 h after the opening: 409 DISPUTE_TOO_EARLY; at 25 h: ESCALATED…`
10. `apps/web/__tests__/disputes.test.tsx::the reader's form: the reasons of the closed list…` + browser check (Result), grid completed in review round 2 (reader and shop, 390/1440, fr/en)

## Commands

```
cd apps/api && binah-heavy pnpm exec vitest run -c vitest.config.e2e.ts test/disputes.e2e-spec.ts test/migrations/disputes.e2e-spec.ts
cd apps/api && pnpm exec vitest run src/disputes
cd apps/web && pnpm exec vitest run __tests__/disputes.test.tsx __tests__/seller-parcels.test.tsx
heavy pnpm typecheck && pnpm lint && pnpm lint:deps
```

## Rollback

Revert; the module and its tables are new. Run `prisma/rollbacks/20261218100100_dispute_notifications.down.sql` before the reverted code starts, then `20261218100000_disputes.down.sql` (drops the tables and types; lossy: the disputes go). Both tested by `test/migrations/disputes.e2e-spec.ts`.

## Review findings

### Round 1 — PASS (security / bypass) — 0 P1

- [x] P2 apps/api/src/disputes/disputes.service.ts:429,174-176 + dispute-outcome.ts:14 — a new dispute opens on an order whose earlier dispute is settled: two `REFUND_ALL` for one order, reopen after 09-05 `DECIDED`, open→resolve→open loop spamming `DISPUTE_OPENED` — fix: refuse a new dispute once the order has a RESOLVED-with-refund or DECIDED dispute (or exclude lines already refunded), test it, adjust the web test « another one opens… »; record for 08-07 that refunds are capped at the order total.
- [x] P2 apps/api/src/disputes/disputes.service.ts:367,271 — one WhatsApp `DISPUTE_ANSWERED` per shop write, up to 20/h — fix: throttle with `notifications.lastAskedAt` (11-06 pattern, e.g. one per dispute per hour); pin the exact count in disputes.e2e-spec.ts:229-231 (not `> 0`).
- [x] P3 tasks.md:22 — Human to-do names a non-existent file — fix: `apps/api/src/common/phone-messages/meta-constants.ts`; say that with only the 7 old templates set the API refuses to start (nine or none).
- [x] P3 identity/public/active-account.ts:17 (used by `open()`) — 4th-dispute-in-90-days guard bypassed by parallel openings (`FOR SHARE`) — fix: lock the account `FOR UPDATE` in `open()` or an advisory lock per reader.
- [x] P3 disputes.service.ts:232 — `resolve('SHOP')` counts as an answer and stops the 48 h silence clock — fix: a proposal is not an answer, or record the decision.
- [x] P3 orders/seller-orders.service.ts:57 — `orders` reads the `Dispute` table directly — fix: a read through `disputes/public`, or record the exception.
- [x] P3 test — suspended shop path untested — fix: e2e: suspended shop reads the dispute, 403 on every write; 409 after settlement.
- [x] P3 dispute photos — public unsigned Cloudinary URLs (a parcel label may show an address) — fix: authenticated/signed delivery, or a `## Human to-do (before: deploy)` line + Decision if out of scope.
- [x] P3 web 390 px — the floating bottom bar can cover « Envoyer » while scrolling (implementer's browser check) — fix: bottom padding / safe area so the send button stays reachable.

### Round 2 — PASS (fresh reviewer, tests / spec) — 0 P1

- [x] P2 apps/api/src/listings/photo-cleanup.service.ts:74-80 + photo-uploads.service.ts:199-206 — dispute photo cleanup and the `PHOTO_ATTACHED` refusal are untested — fix: e2e: photo of an open dispute, then resolved 364 days ago, kept; resolved 366 days ago, destroyed; DELETE of an attached upload → 409 `PHOTO_ATTACHED`.
- [x] P2 tasks.md § Result + plan.md traceability line 10 — AC10 browser grid incomplete (reader 1440 en, shop /en 390 and 1440 never seen; round 1 fixes not re-checked) — fix: complete the grid via `binah-heavy binah-serve`, incl. `sendRoom` at 390 px, and record it.
- [x] P2 apps/web/components/disputes/dispute-photos.tsx:88 — spec « on a phone the picker opens the camera first », no `capture`, no Decision — fix: `capture="environment"`, or a Decision (gallery kept, like listing-photos) + a « Confirm » line in Human to-do.
- [x] P3 disputes.service.ts:230-243,260-278 — API lets the parties close/refund an ESCALATED dispute (a CODE_CONTESTED leaves the owner's queue by a POST) while the reader screen hides it — fix: 409 once escalated (the owner decides in 09-05), with an e2e, or a Decision + e2e.
- [x] P3 test AC5 — 90-day bound untested — fix: a dispute dated 91 days ago must not count.
- [x] P3 test AC5 sweep — no exact `DISPUTE_ESCALATED` journal count, no second run — fix: `journal(...) === 1` after two `run()`.
- [x] P3 test AC8 — admin never calls the `/v1/seller/.../dispute*` routes — fix: add it (403).
- [x] P3 seller-orders.service.ts:57 — open statuses copied as literals (second `OPEN_STATUSES`) — fix: a chip test per status or a comment pointing to `OPEN_STATUSES`.
- [x] P3 photo-cleanup.service.ts:10-11 — JSDoc of `PHOTO_CLEANUP_JOB` sits above `DISPUTE_PHOTO_KEPT_MS` — fix: each comment above its constant.
- [~] P3 web test of `sendRoom` checks only a CSS class — covered by the browser proof of P2 #2.
