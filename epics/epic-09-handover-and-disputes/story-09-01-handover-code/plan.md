# Plan — Story 09-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`HANDED_OVER`, `handedOverAt`, `handedOverBy`, `handoverCodeGeneration`, `HandoverCodeAttempt`);
- `apps/api/src/orders/handover-code.ts` (+ spec): `handoverCode(orderId, generation)`, `checkHandoverCode(...)` (constant time);
- `apps/api/src/orders/handover.config.ts` (+ spec): `HANDOVER_CODE_SECRET`, refused when missing in production;
- `apps/api/src/orders/seller-parcel.service.ts`, `seller-orders.controller.ts`: `POST …/handover`;
- `apps/api/src/orders/order-transitions.ts` (+ spec), `order-tabs.ts` (« Remis »), `reader-orders.service.ts` (`handoverCode`);
- `apps/api/src/common/throttler/per-user-limits.ts` (`perUserHandover`);
- `apps/api/test/order-handover.e2e-spec.ts` (new);
- web: 07-05's order page and 07-07's parcel page under `apps/web/app/[locale]/…`, `components/orders/handover-code.tsx`, `components/seller/handover-entry.tsx`; `apps/web/messages/{fr,en}.json` (`handover.*`, FAQ keys);
- regenerated OpenAPI files.

Search anchors: `READY_FOR_HANDOVER`, `order-transitions`, `contactOpen`, `ownApprovedShop`, `payment.config`, `PER_USER_LIMITS`.

Execution mode: `STRICT`. Scout pre-step: yes (every reader/writer of `Order.status`).

Avoid: `cart`, `inventory`, any money code; 11-08's contact rule.

## Technical Notes

- Derived code: no secret per order is stored, so no table holds codes to leak; the server secret is the only secret. Rotating `HANDOVER_CODE_SECRET` changes every live code: the deployment guide (epic 13) says so.
- 4 digits = 10 000 values; 5 tries per 15 minutes per order caps guessing at ~0.05 % per window; 09-03 adds a longer lock after repeated windows.
- The attempt count is read and written in the same transaction as the check (`SELECT … FOR UPDATE` on the order) so parallel guesses cannot exceed the limit.

## Decisions

- Code derived by HMAC rather than stored hashed: the reader must see it again (dossier §8.2 « visible au client »), which a hash forbids; an encrypted column would add a key anyway.
- Only the shop enters the code (no courier accounts: the shop delivers itself, 07-08).
- Lock escalation stays in 09-03 (review 1, P2, deliberate compromise): 09-01's sliding 15-minute window alone allows ~480 guesses a day while an order stays ready, beyond the epic's « ~45 guesses » bound. Nothing deploys before epic 13, which runs after epic 09; a `(before: deploy)` Human to-do and a line in epic 13's Human prerequisites make 09-03 a precondition of production.
- The attempt time is read once the order's lock is held (review 1, P3), so attempts are timed in their commit order.
- Implementation (09-01 run, 14/12):
  - **No fixed dev key** (deviation from the spec's « fixed dev value »): without `HANDOVER_CODE_SECRET` in development and test, one random 32-byte key per process (`handover.config.ts`); tests use `randomBytes` keys, and `vitest.config.e2e.ts` gives each e2e run a random `HANDOVER_CODE_SECRET` (production-mode e2e tests boot the API, which refuses to start without it). A literal key in the source was refused by the commit hook's secret scan, and renaming it to dodge the scan would hide a real finding. Cost: codes change when the dev API restarts (a reader re-reads the page; nothing stored).
  - A set key must be at least 32 characters; production without it refuses to start, naming the variable.
  - Lock: the 5th wrong code answers 429 `HANDOVER_CODE_LOCKED` directly (a 422 « 0 tries left » would say nothing useful); the 6th, even right, is 429 and not counted. `until` = oldest wrong attempt of the window + 15 min. All under the order's `FOR UPDATE` row lock, so parallel requests cannot exceed 5 tries; the refusal is thrown after the commit so the attempt row persists.
  - A malformed code (not 4 digits) is a 400 at the DTO and never counted; after handover the same code answers 200 (idempotent, no new attempt), another code 409 `ORDER_ALREADY_HANDED_OVER`, not counted.
  - Journal: `ORDER_HANDED_OVER` written through `audit/public` (dependency-cruiser allows `orders → audit/public`). When 10-02's `AUDIT_KINDS` lands, it needs this action and its messages.
  - Seller lanes: « À remettre » (ready, both modes; the board's « En route » is read as this lane) with « Saisir le code », and « Remis cette semaine » (last 7 days, drawn only when not empty). The nav count stays `toAccept + toPrepare`.
  - Reader block follows board Suivi-mobile: code hidden behind « J’ai vérifié, afficher le code » after the three checks, « Masquer le code »; the dispute link of the board is 09-02's. Payment words (« Page 237 est payé ») are left out: no payment before epic 08.
  - Times use the project's Douala formatter: « 15 h 04 » in French, « 15:04 » in English.
  - Contact (11-08) is not extended: WhatsApp closes after `HANDED_OVER`, as plan says to avoid 11-08's rule.
  - `mark-paid` treats `HANDED_OVER` as already paid (a late duplicate callback answers ok, no second PAID row).
  - Per-account limit `perUserHandover` 20/min (`HANDOVER_ACCOUNT_LIMIT`).
  - `CodeBoxes` (01-06) gained a `length` prop (default 6) instead of a second OTP component.
- **Integration of develop (14/12, after 10-03, 15-06, 16-03):**
  - Develop replaced the local `PAID_ON` of `mark-paid` with the shared `SOLD_STATUSES` (16-03), whose comment asks a status past `READY_FOR_HANDOVER` to be added there: `HANDED_OVER` is, so a late duplicate callback still answers « already paid » and « Les plus demandés » keeps counting a handed-over order's buyer.
  - A suspended shop (10-03) reads « Vos colis » and its parcels but acts on none: the new lanes « À remettre » / « Remis » carry `readOnly` (no row action), the parcel page shows no « Saisir le code » (test in `seller-suspended.test.tsx`), and the API's handover keeps `ownApprovedShop` (refused). Reads (`list`, `count`) take develop's `ownApprovedOrSuspendedShop`.
  - Migration renamed `20261214120000_order_handover` → `20261214190000_order_handover` (sorts after develop's and the queued 11-05 migration), made idempotent (`IF NOT EXISTS`, guarded constraints) for a database that ran the old name; its rollback forgets either name.

## Security Questions (for the STRICT review)

- Can any route other than the buyer's order read return the code? (seller, admin, list endpoints, OpenAPI examples, logs, Sentry)
- Can parallel requests exceed 5 tries?
- Is the comparison constant time, and the code never logged?

## Test Plan

- Unit: `handover-code.spec.ts` (derivation, leading zeros, generation change), `handover.config.spec.ts`, `order-transitions.spec.ts`.
- e2e: `order-handover.e2e-spec.ts`: visibility by status and role, right/wrong code, lock, idempotence, other shop, both modes.
- Web: `handover-code.test.tsx`, `handover-entry.test.tsx`.
- Browser: 390 px and 1440 px, `/fr` and `/en`, via `binah-heavy binah-serve` and `cdt`.

## Acceptance Traceability

1. `apps/api/test/order-handover.e2e-spec.ts::only the order’s reader sees the code, and only while it is ready: never before, never after, never on a seller route`; `apps/web/__tests__/handover-code.test.tsx::ready: the 4 digits, hidden until « J’ai vérifié », spaced; the checks first; the leading zero kept`
2. `apps/api/test/order-handover.e2e-spec.ts::the right code: HANDED_OVER with its time and author, one ok attempt, one journal line, the history; both pages read it`; `apps/web/__tests__/seller-parcel.test.tsx::ready: « Remettre le colis » opens the 4 boxes; a wrong code says the tries left, the right one reads « Remise » with its date`
3. `apps/api/test/order-handover.e2e-spec.ts::a wrong code: 422 with the tries left, the order unchanged; the 5th wrong locks, the 6th (even right) is 429 until the oldest is 15 min old`; `apps/web/__tests__/seller-parcel.test.tsx::locked: the lock’s end in Douala, the boxes off; English too`
4. `apps/api/test/order-handover.e2e-spec.ts::another shop, a reader, signed out, an order not ready, a malformed code, a shop no longer approved: refused, nothing changes`
5. `apps/api/test/order-handover.e2e-spec.ts::the right code twice at once (double tap): one transition, one journal line, both answers handed over; then a wrong code is ORDER_ALREADY_HANDED_OVER`
6. `apps/api/src/orders/handover.config.spec.ts::refuses to start in production without it, naming the variable`
7. `apps/api/test/order-handover.e2e-spec.ts::a delivery order is handed over the same way`; `apps/web/__tests__/handover-code.test.tsx::delivery: the words follow the mode (« livraison »)`
8. `apps/web/__tests__/handover-code.test.tsx::English: the block and the handover line`; browser check (tasks.md Result): 390 and 1440 px, `/fr` and `/en`, reader and shop pages

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert the commits; the migration adds an enum value and nullable columns (a `.down.sql` removes them when no order is `HANDED_OVER`).

## Review findings

### Round 1 — FAIL (security and bypass)

- [x] P1 apps/api/src/orders/seller-parcel.service.ts:592 — `ORDER_HANDED_OVER` is written to the audit log but is missing from 10-02's tables (landed on develop): CI's audit-actions and journal-kinds tests fail after the merge — fix: merge origin/develop; add an `orders` kind to `AUDIT_KINDS`/`AUDIT_KIND_NAMES` (packages/shared/src/audit.ts) with its fr/en chip message, mirror it in apps/api/src/admin/journal-kinds.ts, add `journal.actions.ORDER_HANDED_OVER`, `journal.fields.handedOverAt` and `journal.values.status.READY_FOR_HANDOVER`/`HANDED_OVER` in fr/en; run audit-actions.test.ts and journal-kinds.spec.ts on the merged tree
- [x] P2 apps/api/src/orders/seller-parcel.service.ts:576 — the lock is a sliding 15-minute window without escalation: ~480 guesses/day on 10 000 codes while the order stays ready (≈34 % in a week), beyond the epic's « ~45 guesses » bound, which 09-03 brings — fix (orchestrator's call, owner absent): no new cap in 09-01; record the compromise in Decisions and add `## Human to-do` `- [ ] (before: deploy) story 09-03 (lock escalation) landed: 09-01 alone lets a shop keep guessing` plus a line in epic 13's index deploy notes
- [x] P3 apps/api/.env.example — no `HANDOVER_CODE_SECRET=` entry — fix: empty entry with a comment, like `EDGE_PROXY_SECRET`
- [x] P3 apps/api/src/orders/handover.config.ts:220 — random dev key per process differs between instances — fix: one line in epic 13's index deploy notes (every non-production environment with several instances sets the secret)
- [~] P3 plan.md:35 — 5th wrong code answers 429 — accepted (criterion holds); nothing to do — kept as recorded in Decisions, no change
- [x] P3 contact.ts — WhatsApp contact closes at HANDED_OVER — fix: one line in 09-02 and 09-04 specs (« decide whether contact reopens »)
- [x] P3 apps/api/src/orders/seller-parcel.service.ts — `now` taken before the FOR UPDATE wait — fix: take `now` after the lock

### Round 2 — PASS (tests against spec) — 0 P1

- [x] P3 apps/api/test/order-handover.e2e-spec.ts:175 — lock-expiry step cannot tell « oldest + 15 min » from « newest + 15 min » — fix: send the right code there and expect 200 (or a wrong one with `until` = second-oldest + 15 min)
- [x] P3 order-handover.e2e — no parallel wrong-guess test — fix: `Promise.all` of 8 different wrong codes → exactly 5 attempt rows, extras 429
- [x] P3 order-handover.e2e:104 — « no code in seller bodies » regex matches other 4-digit numbers (year, ref, price) — fix: assert no `handoverCode` key and no code outside known fields, after removing those fields
- [x] P3 handover.config.spec.ts — AC6 tested on the function, not on boot — fix: a Nest testing module with NODE_ENV=production and no variable fails naming it
- [x] P3 apps/api/src/admin/journal.presenter.ts — no `'Order'` subject (the owner can't tell which order) and `handedOverAt` shown as raw ISO — fix: an Order case naming the ref; format date-like values
- [x] P3 spec.md — two recorded deviations (random dev key per process; the 5th wrong code answers 429) and the idempotent POST replay returning `handoverCode` to the same buyer — fix: update spec.md's requirements to match the Decisions
- [x] P3 tasks.md Result — AC8 browser grid thinner than claimed — fix: list exactly what was seen; client lock state never expires (re-enable the boxes at `until`); add a known-answer vector to the derivation test
