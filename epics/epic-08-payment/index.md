# Epic 08 — Paiement & argent

## Status: planned

Proposed on 14/12/2026, **decided by the owner the same day** (decisions below, which replace the proposal's recommendations). Provider study, owner decisions in French, the fee formula and the refund-reason research: `docs/plans/payment-mmgate.md` (§9, §10). Run order: last of the MVP epics, with the owner present for the real-money tests (memory: run order 14/12, « paiement en dernier avec le propriétaire »).

## Intent

- Problem: a reader can place an order (epic 07) and the shop can hand it over with the code (09-01), but nobody can pay. `markPaid` runs only through the dev script `order:mark-paid`; no shop is ever paid, no reader is ever refunded, and the commission of rule A1 is a number no money follows. *(repo-observed: `apps/api/src/orders/mark-paid.ts` « for epic 08's verified webhook and, until then, the dev script »; `apps/api/src/orders/commission.ts` « the payout is epic 08's »; user-stated: `docs/product/business-rules.md` A1–A12, owner decisions of 14/12/2026)*
- Actors: a reader paying with MTN MoMo or Orange Money on a phone; a shop owner paid once a day by Mobile Money; the Binah Shelf owner, alone, who sets the rates, sees the money and the alerts, and decides the rare manual cases; MMGate (v2 API: collect, pay out, read an operation, read our balance — no webhook, no escrow, no refund, no sandbox).
- Success signal: Aïcha pays `BNH-1512-0001` (13 000 F of books, 1 000 F delivery, 1 690 F « Frais de service ») with MTN and the order reads « Payée » within a minute; Page 237 hands it over with her code; 24 h later 14 000 F becomes *available* to Page 237 and leaves at 10:00 the next morning to its verified number; Page 237 reads it in « Relevés »; the nightly reconciliation finds our ledger equal to MMGate's `SOLDE`. Works at 390 px and 1440 px, in `/fr` and `/en`. *(user-stated: owner decisions 3, 6, 8)*
- Appetite: 20 stories (10 planned; on 30/12/2026, 08-11 split from 08-02 and 08-12 from 08-03; on 31/12/2026, 08-13 from 08-04, 08-14 from 08-06 and 08-15 from 08-07; on 01/01/2027, 08-16, 08-17 and 08-18 from 08-09, 08-19 from 08-06 and 08-20 from 08-07; above the usual 7: one money path cannot ship half-built; see Decisions).
- No-gos: cards and bank transfers; another provider (the adapter keeps the door open); v1 SMS; MMGate's referral programme; a payout sent from an admin form; immediate payouts (even with the trust option); returns with shipping back (epic 17); points and sanctions (epic 18); invoices and tax documents. Must not change: 07-06's `markPaid` contract (it stays the only way an order becomes `PAID`); 09-01's code and `HANDED_OVER`; 09-04/09-05's dispute module owning the dispute (08 only reads its outcome); the journal's append-only contract.
- Assumptions: (feasibility, riskiest) polling `GET /v2/transactions/{IDOPER}` confirms a collection fast enough for checkout (G1) — tested by 08-01 with the simulated provider, then in the real-money test plan; (feasibility) a payout outbox absorbs 311/305/307 without losing money — tested by 08-06; (value) a reader accepts paying a visible « Frais de service » — tested in the pilot (abandoned checkouts after the fee line, 08-03).

## Owner decisions (14/12/2026)

They make the rules A1–A3 (amended), A8–A12 and R4 of `docs/product/business-rules.md`.

1. **Legal opinion (CEMAC): after launch, not blocking** (« la plateforme doit d'abord fonctionner, même si on paie des amendes plus tard »). Human to-do `(before: later)`.
2. **Operators: MTN and Orange.**
3. **Escrow released 24 h after the handover code** (or 09-03's manual confirmation), never during an open dispute. Without handover: never released automatically; owner alert at 7 days, then refund (owner, 15/12: 7 days instead of 14).
4. **Trust option (« Confiance à la boutique »)**: a reader may turn it on for a shop after 3 orders handed over there without a dispute lost by the shop; not offered for a shop approved less than 2 months ago. Money released at the code (not 24 h later), paid in the next 10:00 batch (never immediately). The reader turns it off any time; suspended while a dispute with the shop is open; lost if a dispute is decided against the shop. Activation message: the payment leaves at once, a dispute stays possible, a refund then comes from the shop. Admin switch, 3 positions, from launch: Off / Partenaires (shops flagged « partenaire » by the admin) / Toutes (aimed at ~6 months after launch).
5. **Dispute won after release: the shop's debt**, deducted from its next payouts (negative balance « à rembourser », visible); the reader is refunded when the debt is covered; if the shop no longer sells, the owner decides.
6. **Payouts: one per shop per day at 10:00, minimum 500 F.**
7. **Holder's name checked before a shop's first payout** (v1 `INSERIDENTITE`, password server-side only).
8. **Fees: MMGate's fees added to our 10 % as one global rate; at launch the reader pays all of it** (« Frais de service » in what they pay); rates and the reader/shop split editable in the admin (replaces 10-06).
9. **Partial refund** at MVP (e.g. 1 damaged book of 3); full returns are epic 17.
10. **Duplicate (ETAT 600): block 5 min**, ask the reader to retry after, resend with the confirmation header only if they confirm.
11. **Dedicated MMGate user « binah-api »** with its own token.
12. **Refund reasons**: a closed list with proportionate proof (study §10): designed in 09-04 (reasons, proofs, window), decided in 09-05, executed here by 08-07.

## Scope

In: the provider adapter and its simulated twin; collection (MTN direct, Orange passive USSD) polled to a final state; payment intents and attempts with the duplicate flow; the global rate and « Frais de service »; the double-entry ledger and our escrow; the trust option; payouts (daily batch, outbox, debt deduction); refunds, whole or partial, from every cause; the verified payout number; reconciliation and alerts; the owner's money view; the shop's « Relevés ».

Out: see No-gos.

## Combler les lacunes de l'API

Each gap of MMGate and what we build (study §4). Story in the last column.

| # | Gap | Our answer | Story |
|---|---|---|---|
| G1 | **No webhook.** A 200 only means « inserted ». | A polling job (cron lock 14-04): every 5 s for 2 min, then 30 s, then 5 min, up to 24 h; final states 400 / 403. Only the server reading MMGate confirms (rule A4); the reader's page polls our API. | 08-01 |
| G2 | **No idempotency.** `partner_ref` does not deduplicate. | `PaymentIntent` unique on `(orderId, purpose)`; every call is a `ProviderOperation` written `SENDING` **before** the HTTP call, then given its IDOPER. Never a second collection while one is open or unknown (Orange included, 08-02). | 08-01 |
| G3 | **ETAT 600** (same number, amount, operator within ~10 min). | The reader waits 5 min or pays with another number, then is asked to confirm; only that confirmation resends with `X-MMGate-Confirm-Duplicate: 1`. A payout getting 600 is re-queued, never auto-confirmed. A same request (account, number, amount) on another order blocks for 10 min while open or unknown; after that, or when just received, she must confirm it by name. The header needs this order's own 600. | 08-11, 08-06 |
| G4 | **No escrow**, one balance. | Our escrow, on our ledger (below). | 08-04 |
| G5 | **No refund.** | A refund is a payout of type `REFUND` to the payer's number, with its ledger entries; its fee is ours. | 08-07 |
| G6 | **311 modem liquidity, 305 ceiling, 307 balance.** | Payout outbox `QUEUED → SENDING → SENT → SUCCEEDED / FAILED`; 311 splits by `capaciteMaxUneOperation` or re-queues 30 min, capped per day; 305 / 307 stop the queue and alert the owner; the money stays *available*. | 08-06 |
| G7 | **Orange passive mode** (USSD within 3 min). | « J'ai lu et j'accepte » + 3-minute warning before the call; the checked code, « Composer » on Android, countdown. No « Relancer »: two codes on one order could both be paid; after 3 min the page says what to do, and the order ends with its reservation. | 08-02 |
| G8 | **Overlapping codes, HTTP always 200, ETAT maybe a string.** | One `normalise(route, body)` returns a typed result; unit-tested on every documented and probed body; nothing else reads a raw ETAT. | 08-01 |
| G9 | **Timeouts, unknown states** (8.8 s first call). | 30 s timeout; a timed-out collection is `UNKNOWN`, never resent (« Vérification en cours »); a sweep every 10 min resolves `SENDING` / `UNKNOWN` by IDOPER, else `REQUIRES_REVIEW` for the owner. | 08-01 (sweep by IDOPER), 08-17 (the owner's answer) |
| G10 | **Late payment** (400 after the 15-min hold; `markPaid` answers `EXPIRED` / `RELEASED` / `CANCELLED` / `SHOP_SUSPENDED`). | Booked to `suspense`, refunded automatically (« Paiement reçu après expiration, remboursé »); an orphan 400 alerts the owner, never booked silently. | 08-07, 08-18 |
| G11 | **No sandbox.** | `SimulatedProvider` plays every documented answer, driven by the msisdn suffix in dev and E2E; real money only in the owner's test plan (study §8). | 08-01 |
| G12 | **No export.** | Nightly `ReconciliationRun` against `GET /v2/balance`; any drift alerts the owner. | 08-09 |
| G13 | **One all-powerful token.** | Dedicated user « binah-api » (decision 11), token in env only (`MMGATE_API_TOKEN`), read by the adapter only, never logged; ceiling = daily payout need; rotation runbook. | 08-01, human to-do |
| G14 | **Payout to a wrong number** is irreversible. | Verified payout number: WhatsApp code + holder's name (decision 7); 72 h protection delay on change; notification (rule A7). | 08-05 |

### Escrow (G4) — ours

Integer francs, append-only double entry (`LedgerTransaction` + `LedgerEntry`, 08-04), each transaction with one origin, unique (rule A5). **A debit is positive, a credit is negative**, and every transaction sums to 0; callers say `debit` or `credit` with a positive amount; `balanceOf` answers each account on its natural side. Accounts: `PROVIDER_CASH` (our MMGate balance as we count it, debit), `ESCROW_HELD` (order, shop), `SUSPENSE` (order), `SHOP_AVAILABLE` (shop; negative: the debt of decision 5), `PAYOUT_IN_FLIGHT` (shop), `REFUNDS_PENDING` (order), `PLATFORM_REVENUE` (all credit), `PROVIDER_FEES` and `OWNER_WITHDRAWN` (debit).

Origins: `COLLECTION` (the operation), `ESCROW_RELEASE` (the order), `PAYOUT_QUEUED`, `PAYOUT_SETTLED`, `PAYOUT_RETURNED` (the disbursement), `REFUND_OWED` (the refund), `REFUND_SETTLED` (the disbursement: a refund partly paid then tried again has two), `PROVIDER_FEE`, `OWNER_WITHDRAWAL` (the owner's entry). The accounts and side each may write: a closed list the database holds (08-04's spec.md, « What each entry may write »).

1. **PAID** (collection 400): debit `PROVIDER_CASH` +total, credit `ESCROW_HELD[order, shop]` −total; one `OrderEscrow` row. A success that paid nothing goes to `SUSPENSE[order]` instead.
2. **Released** 24 h after `HANDED_OVER` (09-01) or 09-03's manual confirmation — **at the handover** when the trust option is on (08-08) — and never while a dispute is open or a refund is owed (08-13): debit `ESCROW_HELD`; credit `SHOP_AVAILABLE` the shop's share and `PLATFORM_REVENUE` the service fees (reader part + shop part). The commission is final only here (rule A6).
3. **Not handed over**: never released; owner alert at 7 days after payment (08-13), then refund (08-07).
4. **Refund** (whole or some books, 08-07): from `ESCROW_HELD` while held; after release, `SHOP_AVAILABLE` is debited (it may go negative) and the reader's refund waits until the debt is covered, or the owner decides (08-15).
5. **Paid out** at 10:00 (08-06): `SHOP_AVAILABLE` → `PAYOUT_IN_FLIGHT` → `PROVIDER_CASH` on 400; a failure reverses the entry.
- Balances are sums over entries, never an editable number. Invariant (08-09): balance of `PROVIDER_CASH` = MMGate's `SOLDE`, but for the operations in flight; any drift alerts.

## Backbone

Backbone: the reader pays (MTN) → Orange → a probable duplicate → the fees are right, and the owner can change them → the money is held, then released → the shop's number is verified → the shop is paid at 10:00 → refunds, whole or partial, and debts → trust in a shop → the owner reconciles → the shop reads its statements

```text
s1 ── s2 ── s11
s3 ── s12 ─────────────┐
s3 ── s4 ── s13 ───────┴── s8
      s4 + s14 ── s7 ──┐
      s4 + s14 + s5 ── s6 ── s15
      s4 ── s9
      s4 ── s10
```

- s1 is the walking skeleton: « Payer avec MTN » on the order page → `POST /v1/orders/{ref}/payments` → `PaymentIntent` + `ProviderOperation` → `SimulatedProvider` (or MMGate v2) → the polling job → `markPaid` → the order reads « Payée » on both sides.
- s2 (Orange), then s11 (duplicate, 600), and s3 (the fee on the order) then s12 (rates in the guichet) deepen checkout after s1. s2 and s11 touch the same payment files: one at a time. s3 starts from s2's end, does not touch `payments`, and changes how an order is created: never at the same time as another story changing `orders.service.ts` or the cart. s4 reads the fees s3 stores.
- s4 (ledger, money in) starts after s1 and reads s3's fees; everything that moves money builds on it. s13 (release, 7 days, order pages) builds on s4.
- s14 (money going out) needs only s1. s5 → s6: no payout to an unverified number. s6 and s7 (a refund is a payout) need s14's outbox. s10 reads the ledger.
- s8 (trust option) needs s13's release rule, s12's « Réglages » and epic 09's disputes (09-04, 09-05) landed; its switch stays « Off » until s15 (the shop's debt). s9 (reconciliation) needs s4.
- Migrations: s1 (`PaymentIntent`, `ProviderOperation`), s2 (two columns for the code to dial; s11 none), s3 (order rates and fees, old orders filled), s12 (`PricingSetting`), s4 (`LedgerTransaction`, `LedgerEntry`, `OrderEscrow`), s5 (`PayoutNumber`), s14 (`Disbursement`, `MoneyOutGate`), s6 (`Payout`), s7 (`Refund`, `RefundItem`), s8 (`ShopTrust`, `Store.partner`, switch), s9 (`ReconciliationRun`). Each picks its timestamp when it starts.

## Boundaries

- allowed:
  - `apps/api/src/payments` (new, s1) → `orders/public` (`markPaid`, an order's amounts, parties, status, `handedOverAt`), `identity/public`, `notifications/public`, `audit/public`, `common` (cron lock, limits, text guard), `prisma`, `packages/shared`. It owns the provider adapter, intents, operations, refunds and payouts.
  - `apps/api/src/ledger` (new, s4), a leaf → `prisma` only (the caller writes the journal); called by `payments` only through `ledger/public` (`Ledger.post(tx, { origin, lines })`, `balanceOf`, `totals`).
  - `payments` → `disputes/public` (open dispute on an order, its outcome and refunded items) and `shops/public` (approval date, partner flag, payout number owner).
  - `apps/api/src/admin` → `payments/public`, `ledger/public` (owner's money view, settings).
  - `apps/api/src/pricing` (new, s3), a leaf → `prisma`, `common` (and `audit/public`, s12): the rates of now, the one fee calculation, the shop's share, the fees of a partial refund. `cart`, `orders`, `payments` and `admin` read it through `pricing/public`. Amended on 30/12/2026: `orders` → `payments` would be a cycle (`payments` already uses `orders/public`).
- writes: `PaymentIntent`, `ProviderOperation`, `Payout`, `Refund*`, `PayoutNumber`, `ShopTrust`, `ReconciliationRun`, `OrderEscrow` only from `payments`; `PricingSetting` only from `pricing`; `LedgerTransaction` and `LedgerEntry` only from `ledger`; `Order.status` still only from `orders` (`markPaid`).
- forbidden: `ledger` → anything but `prisma`; `orders` → `ledger` or `payments`; `disputes` → `payments` or `ledger` (08 reads the dispute's outcome, never the reverse); `apps/web` computing an amount, a fee, a release date or eligibility (one exception, s3: the checkout adds the delivery fee it shows to the API's total, each part being compared when the order is created); any route sending a payout from a request body.
- enforced by dependency-cruiser: `payments-boundaries`, `ledger-only-from-payments`, `payments-public-only` (s1, s4), `pricing-boundaries`, `pricing-public-only` (s3); a spec that only `ledger` writes `LedgerTransaction` and `LedgerEntry` and that no UPDATE/DELETE touches them; the database's triggers (08-04).
- account deletion: `payments` registers an `AccountDeletionHooks` hook that keeps money rows (commercial and accounting record) and anonymises the person, as orders do.

approved by: Assumption (owner absent 14/12): approved as planned — same split as `disputes` (epic 09); the ledger isolated because rule A5 is the one rule nothing may bypass.

## Stories

1. [story-08-01-pay-with-mtn](story-08-01-pay-with-mtn/spec.md) — walking skeleton: « Payer avec MTN », the adapter (v2 + simulated), intents and operations, polling, `markPaid`, « Payée » on both sides *(STRICT)*
2. [story-08-02-orange-and-duplicates](story-08-02-orange-and-duplicates/spec.md) — Orange's passive USSD flow: the operator follows the number, checkbox, one checked code and its countdown, what to do when time is over *(STRICT)*
3. [story-08-03-service-fees-and-rates](story-08-03-service-fees-and-rates/spec.md) — « Frais de service » (10 % + the provider's fee) paid by the reader at launch, seen from the cart on, copied at order creation; every « vous recevez » of the shop true *(STRICT)*
4. [story-08-04-ledger-and-escrow](story-08-04-ledger-and-escrow/spec.md) — the ledger: every payment received booked in balanced, unchangeable entries, held for its order or set aside *(STRICT)*
5. [story-08-05-verified-payout-number](story-08-05-verified-payout-number/spec.md) — the shop's payout number: WhatsApp code, holder's name through MMGate, 72 h protection on change *(STRICT)*
6. [story-08-06-daily-payouts](story-08-06-daily-payouts/spec.md) — one payout per shop per day at 10:00 (min 500 F), through 08-14's door, debts deducted by the balance *(STRICT)*
7. [story-08-07-refunds-whole-or-partial](story-08-07-refunds-whole-or-partial/spec.md) — refunds that start by themselves: a settled dispute (09-04/09-05), a late or double payment *(STRICT)*
8. [story-08-08-trust-a-shop](story-08-08-trust-a-shop/spec.md) — « Confiance à la boutique »: eligibility, activation message, release at the code, suspension and loss, admin switch Off / Partenaires / Toutes *(STRICT)*
9. [story-08-09-reconciliation-and-money-view](story-08-09-reconciliation-and-money-view/spec.md) — nightly comparison of the ledger with MMGate's balance, its alerts, and the owner's « Argent » tab *(STRICT)*
10. [story-08-10-shop-statements](story-08-10-shop-statements/spec.md) — the shop's « Relevés »: held, available, paid out, « à rembourser », next payout, per order *(STANDARD)*
11. [story-08-11-duplicate-payments](story-08-11-duplicate-payments/spec.md) — ETAT 600: the 5-minute wait, another number, « Payer quand même » with confirmation, and the same payment on another of her orders; run right after 08-02 *(STRICT)*
12. [story-08-12-adjust-rates](story-08-12-adjust-rates/spec.md) — « Réglages »: the commission, the provider's fee and the reader's share, with a reason and a history (folds 10-06); run right after 08-03 *(STRICT)*
13. [story-08-13-escrow-release](story-08-13-escrow-release/spec.md) — split from 08-04: the release 24 h after the code, the freeze by a dispute or a refund owed, the 7-day alert, the line on the order pages *(STRICT)*
14. [story-08-14-money-going-out](story-08-14-money-going-out/spec.md) — the one door money leaves by, for payouts (08-06) and refunds (08-07): written before each call, never resent when unknown, 311 split, 305 / 307 stop, a switch off by default outside development; nothing visible, no route *(STRICT)*
15. story-08-15-shop-debt — split from 08-07: the shop's debt after a release, deducted from its next payouts *(STRICT)*
16. [story-08-16-fees-and-withdrawals](story-08-16-fees-and-withdrawals/spec.md) — split from 08-09: the owner records MMGate's fees and their own withdrawals, and reads what is really theirs *(STRICT)*
17. [story-08-17-doubtful-operations](story-08-17-doubtful-operations/spec.md) — split from 08-09: « À vérifier », the owner's answer on an operation MMGate left in doubt *(STRICT)*
18. [story-08-18-corrections](story-08-18-corrections/spec.md) — split from 08-09: money received without an order, and a closed list of corrections *(STRICT)*
19. [story-08-19-payouts-desk](story-08-19-payouts-desk/spec.md) — split from 08-06: restart after a stop, « Relancer », « Annuler », the number is good *(STRICT)*
20. [story-08-20-cancel-and-refund-by-hand](story-08-20-cancel-and-refund-by-hand/spec.md) — split from 08-07: a paid order cancelled, « Rembourser », books back in stock, a failed refund sent again or closed *(STRICT)*

Order from 08-06 on, locks, ledger kinds, cron keys, and what must be live before real money: [second-wave.md](second-wave.md).

## Context Strategy

- Default execution mode: `STRICT` for s1–s9 and s11–s20 (money, a secret token, another party's money, irreversible payouts); s10 `STANDARD` (read-only on the ledger).
- Scout pre-step: s1 (every reader and writer of `Order.status` and `markPaid`, checkout 07-04, the order page 07-05) and s4 (every place that reads `shopFeeXaf`, `buyerFeeXaf` or `shopShareXaf`).
- Patterns in the repo: `orders/mark-paid.ts` (the only way to `PAID`), `orders/payment.config.ts` (env refused at start), `pricing/service-fees.ts` (s3: the only fee calculation), `common/cron-lock` (14-04), `common/throttler/per-user-limits.ts` (14-03), `phone-verification` (WhatsApp code), `notifications/public` (epic 11), `audit` `AUDIT_KINDS` (10-02), the guichet's tab list (10-01), `AlertOverlay` reason pattern (10-03).
- Boards: Paiement, Paiement-mobile, Checkout-payer-mobile (s1–s3; Orange's code and the duplicate screens are not drawn: 08-02's and 08-11's plan.md list them; nor are the fee line and « Réglages »: 08-03's and 08-12's do), Vendeur-releves, Vendeur-releves-mobile (s10), Vendeur-reglages (s5), Admin-guichet (s8, s9, s12). A screen with no board follows the closest one and `docs/design/ui-rules.md`.
- Bilingual: every text in `fr.json` and `en.json`, codes only from the API, WhatsApp templates per language.
- Test database: `binah-heavy` (binah_test / binah2_test); heavy operations through `heavy`. The simulated provider is the default everywhere but production.

## Dependencies on other epics

- Epic 07: `markPaid` (07-06), `PENDING_PAYMENT` and its 15-min holds, checkout (07-04), cancel (07-05).
- Epic 09: `HANDED_OVER` (09-01), manual confirmation (09-03), disputes and decisions (09-04, 09-05 — their reasons, proofs and partial outcomes changed on 14/12 for decision 12). **09-06 is absorbed** by 08-04 (hold), 08-06 (payout) and 08-07 (refund).
- Epic 10: **10-06 is absorbed** by 08-12 (its rate on the order by 08-03); the journal (10-02), guichet tabs (10-01), suspension (10-03: a suspended shop's late payment is refunded, 08-07).
- Epic 11: WhatsApp messages « Payée », « Versement envoyé », « Remboursement envoyé » through the simulated sender; 11-08's contact rule unchanged.
- Epic 13: its checklist gains « MMGate token of binah-api in prod env, ceiling raised, reconciliation alert wired ».
- Epic 14: cron lock (polling, sweep, release, payouts, reconciliation), Sentry with masked URLs.
- Epics 17 (returns) and 18 (reputation) build on this ledger, refund and trust option after the MVP.

## Human to-do

- [ ] (before: later) CEMAC legal opinion on holding shops' money on our MMGate balance (règlement 04/18/CEMAC/UMAC/COBAC, dossier §9.1, §16.3), and MMGate's written terms — after launch, not blocking (owner, 14/12/2026).
- [ ] (before: deploy) Ask MMGate to raise the user ceiling (0 today: every payout would answer 305) and top up the balance for the test plan.
- [ ] (before: deploy) Create the MMGate user « binah-api » (server only, ceiling = daily payouts), put its token in the API host's env as `MMGATE_API_TOKEN` and its v1 login and password as `MMGATE_V1_USER` / `MMGATE_V1_PASSWORD` (08-05); never in the repo.
- [ ] (before: deploy) Run the real-money test plan with the owner's MTN and Orange numbers, about 1 000 F in total (study §8); read the real fees in the dashboard and set the provider fee rate in « Réglages » (08-12): the dearer collection fee plus the dearer payout fee. Until then it is 0 and MMGate's fees come out of our 10 %.
- [ ] (before: deploy) Send MMGate the questions of study §7 (fees, ceilings, webhook, v2 identity, duplicates, Orange's code: 14 to 18).
- [ ] (before: deploy) A real Orange payment on an iPhone and on an Android before opening Orange (08-02's tasks.md).

## Decisions

- MMGate v2 for collections, payouts, tracking and balance; v1 `INSERIDENTITE` / `VERIFIDENTITE` only for the holder's name (decision 7); v1 SMS and the old v1 routes never.
- Escrow is a state of our ledger (observed: MMGate has none).
- Assumption (owner absent 30/12): 08-02 split into Orange (08-02) and the duplicate rule (08-11), each small enough for one reviewer; « Relancer » given up (08-02's Decisions).
- Assumption (owner absent 30/12): the cross-order rule applies to the first « Payer » too (08-11).
- Assumption (owner absent 30/12): 08-03 split into the fee on the order (08-03) and the rates in the guichet (08-12): the first is what readers and shops see and pay, the second a tool for the owner.
- Assumption (owner absent 30/12): the provider's rate is one percentage on the books (dearer collection + dearer payout). What MMGate takes on the delivery and on the fee itself is ours. With 2 % and 1 % supposed: about 454 F of an order of 13 000 F + 1 000 F, whose fees are 1 690 F; about 11 F lost on 500 F of books delivered for 2 000 F; about 471 F lost on that first order if it is refunded in full. No minimum fee. To confirm with the owner.
- Twelve stories in one epic (fifteen since 31/12/2026): the money path is one bounded context with one invariant; split into two epics, the first would end with money held that nobody can pay out or refund. The doctor's size warning is accepted for this reason.
- Assumption (owner absent 14/12): the global rate applies to the books only (rule A1: never on delivery); MMGate's fee on the delivery part is ours. Reading of decision 8 « le client paie tout »: the reader pays the 10 % and the provider fees as « Frais de service », the shop receives its full book price and delivery fee at launch (study §9). To confirm with the owner.
- Assumption (owner absent 14/12): a full refund returns everything the reader paid, service fees included; a partial refund returns the chosen books and their share of the service fees; refund payout fees are ours (Vinted refunds its protection fee the same way: study §10).
- Assumption (owner absent 14/12): the dispute window is 24 h after handover, aligned on the escrow release (09-04 changed from 48 h), so an ordinary dispute never creates a debt. To confirm with the owner.
- Assumption (owner absent 14/12): the trust option is lost for the pair (this reader, this shop) when a dispute between them is decided against the shop; the admin switch covers shop-wide cases until epic 18 ties it to the shop's level. To confirm with the owner.

## Readiness

ready — owner decisions of 14/12/2026 recorded; the four readings above taken as assumptions while the owner reviews them (memory: owner absent, never block). Real money waits for the human to-dos marked `before: deploy`.
