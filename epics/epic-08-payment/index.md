# Epic 08 — Paiement & argent

## Status: proposed

Proposed on 14/12/2026 for the owner's review on Monday 15/12/2026. Nothing here runs before the owner answers the decisions below. The provider study is `docs/plans/payment-mmgate.md`.

## Intent

- Problem: a reader can place an order (epic 07), but nobody can pay it. `markPaid` (07-06) runs only through the dev script `order:mark-paid`. The shop is never paid, a reader is never refunded, and the commission of rule A1 is a number copied on the order that no money ever follows. *(repo-observed: `apps/api/src/orders/mark-paid.ts` « for epic 08's verified webhook and, until then, the dev script »; `OrderStatus` ends at `HANDED_OVER` in `apps/api/prisma/schema.prisma`; user-stated: `docs/roadmap.md` row 08, `docs/product/business-rules.md` A1–A7)*
- Provider: **MMGate** (DSS SAS), the only option at launch (owner, 14/12/2026), with **its v2 API** wherever it exists (owner, 14/12/2026). It offers four routes:
  - collect from a number;
  - pay out to a number;
  - read one operation's state;
  - read our single balance.

  It has none of the following, observed on 14/12/2026 in its docs, dashboard and terms, and by a probe of `/v2/refunds` (« Route v2 inconnue »):
  - webhook, idempotency key or sandbox;
  - refund, split or sub-account;
  - **escrow**.
- Actors:
  - a reader paying with MTN MoMo or Orange Money on a phone;
  - a shop owner, paid by Mobile Money once the books are handed over;
  - the Binah Shelf owner, alone, who sees the money, the alerts and the rare manual cases.
- Success signal:
  1. Aïcha taps « Payer 14 000 F » for her order `BNH-1512-0001`, picks MTN, confirms on her phone, and within a minute her order reads « Payée ». Page 237 sees it under « À accepter ».
  2. With Orange, she ticks « J'ai lu et j'accepte », gets the USSD code with the 3-minute countdown, dials it, and the order turns paid.
  3. Our ledger shows 14 000 F *held* for the order. The handover code (09-01) moves 12 700 F to *available* for Page 237: books 13 000 less 1 300 commission (10 %), plus the 1 000 delivery fee with no commission. After the release delay, a payout of 12 700 F leaves for the shop's number. Page 237 reads it in « Relevés ».
  4. Every night, the reconciliation finds *held + available + commission + fees in flight = SOLDE* from `GET /v2/balance`. A gap raises an alert to the owner.
  - Works at 390 px and 1440 px.

## Scope

In:
- a provider adapter `PaymentProvider` with two implementations:
  - `MmgateProvider` (v2);
  - `SimulatedProvider` (dev, tests, E2E: we have no sandbox), chosen by env;
- collection at checkout (MTN direct, Orange passive USSD), polled to a final state, confirmed only server-side (rule A4) → `markPaid`;
- payment intents and attempts, keyed by our own reference, with the duplicate (ETAT 600) flow;
- the double-entry ledger (rule A5, dossier §9.5) and **our own escrow** on top of it;
- payouts to shops after handover (rule A6, folds story 09-06), with retries;
- refunds by payout to the payer (cancellation, a dispute decided for the reader, a late or orphan payment);
- daily reconciliation against `GET /v2/balance` and the operations log, with alerts;
- the seller's « Relevés » (boards Vendeur-releves*), the reader's payment screen (Checkout-payer-mobile, Paiement*);
- the commission rate setting (folds story 10-06);
- a verified payout number per shop (rule A7).

Out:
- cards and bank transfers;
- another provider (the adapter keeps the door open);
- v1 SMS (WhatsApp already speaks);
- MMGate's referral programme;
- automatic payout by bank;
- partial refunds per item (one decision per order at launch, see decision 7);
- invoices and tax documents;
- any real money before the owner's legal to-do is done.

## Combler les lacunes de l'API

Each gap of MMGate, observed or documented, and what we build. Details and probes: `docs/plans/payment-mmgate.md` §4.

| # | Gap | Our answer |
|---|---|---|
| G1 | **No webhook.** A 200 only means « inserted ». | A **polling job**: each open operation is read with `GET /v2/transactions/{IDOPER}` with backoff: every 5 s for the first 2 min, then every 30 s, then every 5 min, up to 24 h. The final state is 400 or 403. A job lock (story 14-04's cron lock) avoids double polling. Rule A4 holds: only the server reading MMGate's state confirms, never the browser. The reader's page polls *our* API, not MMGate. |
| G2 | **No idempotency.** `partner_ref` is not used to deduplicate. | A **`PaymentIntent`** row per order payment, unique on `(orderId, purpose)`, created before any call. Every call is a `ProviderOperation` row written **before** the HTTP call (state `SENDING`), then updated with its IDOPER. A crash between the two leaves `SENDING`, which the sweep (G9) resolves. We never send a second collection for an intent that has one open or in an unknown state. |
| G3 | **ETAT 600**: same number, amount and operator within ~10 min. No operation is created. | The reader sees « Un paiement identique a été demandé il y a peu. Le refaire ? » and must confirm. Only then do we resend with `X-MMGate-Confirm-Duplicate: 1`. A payout that gets 600 is re-queued for 10 min, never auto-confirmed: two payouts of the same amount to the same shop are legitimate but rare with daily batches (decision 4). |
| G4 | **No escrow, one balance for everything.** | **Our escrow, on our ledger** (section below). |
| G5 | **No refund.** | A refund is a **payout to the payer's number**, of type `REFUND`, with its own ledger entries. It can fail like any payout (G6). Its fee is ours, a ledger line « frais de remboursement ». |
| G6 | **311 modem liquidity, 305 ceiling, 307 balance.** No IDOPER, nothing debited. | A payout **outbox**: each payout is a row (`QUEUED → SENDING → SENT → SUCCEEDED / FAILED`). 311 splits the amount by `capaciteMaxUneOperation` into several operations, or re-queues for 30 min, never in a loop. A daily cap on attempts stops it. 305 and 307 stop the whole queue and alert the owner (raise the ceiling, top up). The money stays *available* to the shop meanwhile, never lost. |
| G7 | **Orange passive mode:** the payer dials USSD within 3 min. | Checkout shows the mandatory « J'ai lu et j'accepte » checkbox and the 3-minute warning **before** calling. After the call it shows `MONTANT_A_COMPOSER` and a « Composer » button (`TEL_URI`), plus a countdown. Tracking stays at 402 until the SMS confirms. After 3 min with no 400, « Pas reçu ? Relancer » creates a *new* attempt, which goes through G3. |
| G8 | **Overlapping codes, HTTP always 200, ETAT maybe a string.** | One `normalise(route, body)` in the adapter returns a typed result such as `{ kind: 'accepted', idoper }`, `{ kind: 'duplicate' }`, `{ kind: 'modem_liquidity', max }`, `{ kind: 'auth' }` or `{ kind: 'unknown', raw }`. It reads the route, `ETAT` or `ETATO` (via `Number()`) and `codeInterpretation`. It is unit-tested against every documented and probed body. The rest of the code never sees a raw ETAT. |
| G9 | **Timeouts and unknown states:** the first call of the day took 8.8 s; a lost response can hide a created operation. | A 30 s timeout. A collection timeout leaves the attempt `UNKNOWN`: never resent, the reader sees « Vérification en cours ». A **reconciliation sweep** every 10 min resolves `SENDING` and `UNKNOWN` rows: by IDOPER when we have one, otherwise by the balance movement and the owner's manual match from the dashboard, as a `REQUIRES_REVIEW` row. |
| G10 | **Late payment:** a 400 after the 15-min hold expired (`markPaid` answers `EXPIRED` / `RELEASED` / `CANCELLED` / `SHOP_SUSPENDED`). | The money is in. The ledger books it *held* on the order, and an automatic **refund** (G5) goes out, with « Paiement reçu après expiration, remboursé ». An **orphan** 400, with no intent, raises an alert and is never booked silently. |
| G11 | **No sandbox.** | `SimulatedProvider` plays every documented answer: 200 then 402 then 400, 403, 600, 311 with capacity, 305, 307, 310, timeout, Orange passive. It is driven by the msisdn suffix in dev and E2E. Real money only through the owner's test plan (`docs/plans/payment-mmgate.md` §8). |
| G12 | **No reconciliation export.** | A **daily reconciliation** (`ReconciliationRun`) compares the ledger's provider-side total with `GET /v2/balance` and lists every open operation. A drift above 0 F raises an alert to the owner, with the open operations attached. |
| G13 | **One all-powerful token**, no scopes, no rotation API. | The token lives in env only (`MMGATE_API_TOKEN`), is read by the adapter only, and is never logged: URLs and headers are masked. A dedicated MMGate user for the server, with a ceiling set to our daily payout need. A runbook covers rotation from the dashboard. Payouts happen only from our outbox, never from an admin form. |
| G14 | **Payout to a wrong number** is irreversible. | Rule A7: the shop's payout number is verified before its first payout, in two steps: a WhatsApp code (epic 03's flow) and, if decision 5 says yes, the holder's name from MMGate's v1 identity route. A change triggers a notification and a **72 h protection delay**. |

### Escrow (G4) — ours, because MMGate has none

MMGate keeps one balance per partner. No held funds, delayed settlement, sub-account or wallet per merchant exists (observed 14/12/2026). So **escrow is a ledger state**, not a provider feature. Legally, the money sits on our partner balance: owner to-do 1.

- **Accounts** (double entry, integer francs, append-only `LedgerEntry`):
  - `provider_cash` (our MMGate balance);
  - `escrow_held` per order;
  - `shop_available` per shop;
  - `shop_paid_out`;
  - `platform_commission`;
  - `provider_fees`;
  - `refunds_pending`;
  - `suspense`, for orphan or late money.
- **Life of an order's money:**
  1. **PAID** (collection 400): `provider_cash` +total, `escrow_held[order]` +total.
  2. **Released** at `HANDED_OVER` (09-01) or the owner's manual confirmation (09-03), **after the release delay** (decision 3):
     - `escrow_held` −total;
     - `shop_available[shop]` +(books − commission + delivery);
     - `platform_commission` +commission.

     The commission becomes final only here (rule A6).
  3. **Frozen** while a dispute is open or escalated (09-04, 09-05): the release waits, whatever the delay.
  4. **Refunded** for a cancellation or a decision for the reader: `escrow_held` → `refunds_pending` → payout to the payer.
     - A « Partagé » decision splits the order into a refund part and a release part.
  5. **Paid out**: `shop_available` → `shop_paid_out` when the payout succeeds (400).
     - A failure (403, 311 given up, 310) **reverses the entry**: the money returns to `shop_available` and the payout is retried or flagged.
- **Balances:** held and available per order and per shop are sums over entries, never a stored editable number (rule A5).
- **Invariant**, checked by the daily reconciliation:

  `Σ escrow_held + Σ shop_available + Σ refunds_pending + platform_commission (not withdrawn) + suspense ≤ SOLDE`

  The difference is MMGate's own fees, booked under `provider_fees` as they appear. A drift raises an alert.
- **Owner's withdrawals** of commission (dashboard « Retrait ») are booked by hand as a `platform_commission → owner` entry, with a reason, journaled under rule D1.

## Owner decisions (to answer on 15/12/2026)

Each has a recommendation; the run will take it if the owner says nothing.

1. **Legal before real money.** Holding shops' money on our MMGate balance is what dossier §9.1 and §16.3 warn about.
   - *Recommendation:* build and test the whole epic with the simulated provider and small real tests, but sell for real only after a CEMAC legal opinion and MMGate's written terms (owner to-do 1).
2. **Which operators at launch.**
   - *Recommendation:* MTN and Orange only, the only two the docs cover. Moov and Airtel are hidden until MMGate confirms them.
3. **Release delay after handover.**
   - *Recommendation:* the payout becomes available **48 h after `HANDED_OVER`** if no dispute is open. Disputes on a handed-over order stay possible within 09-04's window. The owner's manual confirmation (09-03) uses the same delay.
   - *Auto-release:* an order paid but never handed over is **never** auto-released to the shop. After 14 days without handover, the owner is alerted, then the order is cancelled and refunded (decision 6).
4. **Payout rhythm.**
   - *Recommendation:* one batched payout per shop per day (at 10:00), for the sum available. This means fewer fees and fewer 311s than one payout per order. A shop sees « Prochain versement demain 10 h ».
   - Minimum payout 500 F, as on the dashboard. Smaller amounts wait for the next day.
5. **Holder's name check before the first payout** (v1 `INSERIDENTITE`, password in the URL, cost unknown).
   - *Recommendation:* yes, once per new payout number, through a dedicated MMGate server user with no withdrawal right, and masked logs. The owner confirms a name mismatch by hand. If MMGate offers a v2 version, switch to it.
6. **Who pays the fees.**
   - *Recommendation:* MMGate's collection and payout fees are **ours**, inside the 10 % commission (rule A3: no buyer fee at launch). Refund fees are ours too.
   - To review once real fees are known: if a collection costs more than about 3 %, the commission rate (decision 8) is the lever.
7. **Refund shape.**
   - *Recommendation:* whole order only at launch: a cancellation, or a dispute decided « En faveur du lecteur ». « Partagé » is an amount chosen by the owner in 09-05, refunded in one payout. No per-item refunds.
   - A shop cancelling a paid order triggers an automatic full refund.
8. **Commission rate setting (10-06 folded).**
   - *Recommendation:* as decided on 11/12/2026: one rate, 0–30 % in steps of 0.5 %, a reason, history, copied at `markPaid` (rule A2).
9. **Duplicate payments (600).**
   - *Recommendation:* the reader confirms. We never confirm automatically for a collection.
10. **Dedicated MMGate server user.**
    - *Recommendation:* create a « binah-api » user with a ceiling equal to the expected daily payouts, separate from the owner's admin login. The owner creates it in the dashboard (to-do 3).

## Backbone

collect (MTN) → see it paid → Orange's USSD flow → hold the money → pay the shop after handover → refund → reconcile and alert → statements → rate setting

| # | Story | Risk | Notes |
|---|---|---|---|
| 08-01 | **Provider adapter and simulated provider:** `PaymentProvider`, `normalise()` (G8), `SimulatedProvider` (G11), `MmgateProvider` v2 with a 30 s timeout, masked logs, env token (G13). No UI. | STRICT | Walking skeleton of the money path; unit tests on every probed body |
| 08-02 | **Pay an order (MTN):** `PaymentIntent` and `ProviderOperation` (G2), « Payer avec » on checkout (boards Checkout-payer-mobile, Paiement*), the polling job (G1), `markPaid` on 400, « Payée » on the order page, and the 600 confirmation (G3). | STRICT | Migration; first real money path |
| 08-03 | **Orange passive mode:** checkbox, warning, `TEL_URI`, 3-minute countdown, « Relancer » (G7). | STANDARD | Same tables as 08-02 |
| 08-04 | **Ledger and escrow:** accounts, append-only entries, held at PAID, released at `HANDED_OVER` or 09-03 after the delay (decision 3), frozen by a dispute, commission final at release (rule A6). Balances per order and per shop. | STRICT | Migration; the heart of the epic |
| 08-05 | **Late and orphan payments, unknown states:** the sweep (G9), auto-refund of a late payment (G10), the `suspense` account, `REQUIRES_REVIEW`. | STRICT | Needs 08-04 and 08-06's payout queue for refunds |
| 08-06 | **Payout outbox to shops:** daily batch (decision 4), 311 split and retry, 305/307 stop and alert, failure reverses the entry (G6). Folds 09-06's payout half. | STRICT | Migration |
| 08-07 | **Verified payout number:** WhatsApp code, then the holder's name (decision 5), 72 h protection on change, notification (rule A7, G14). | STRICT | Shop-owned sensitive data |
| 08-08 | **Refunds:** cancellation by the shop or the owner, a dispute decided for the reader or « Partagé » (09-05) → refund payout to the payer, entries, journal (rule D1). Folds 09-06's refund half. | STRICT | Needs 08-04, 08-06 |
| 08-09 | **Reconciliation and alerts:** nightly `ReconciliationRun` against `GET /v2/balance` (G12), the invariant, open operations, alerts to the owner (email and guichet). | STANDARD | Needs 08-04 |
| 08-10 | **Seller statements (« Relevés »):** held, available, paid out, per order, next payout (boards Vendeur-releves*). | STANDARD | Read-only on the ledger |
| 08-11 | **Commission rate setting** (folds 10-06 unchanged: `CommissionRateChange`, guichet « Réglages »). | STANDARD | Spec already written in epic 10 |
| 08-12 | **Owner's money view:** escrow total, available per shop, commission, last reconciliation, failed payouts with « Relancer », and a manual commission withdrawal entry with a reason. | STANDARD | Guichet tab; D1 journal |

- s1 comes first, and everything else uses its simulated provider.
- s2 → s3.
- s4 can start after s1, in parallel with s2.
- s6 needs s4 and s7. s5 and s8 need s6. s9, s10 and s12 need s4.
- s11 is independent: it only needs 07-06 and 10-01, both landed.

## Dependencies

- **Epic 07:**
  - `orders/public` `markPaid` (07-06), the `PENDING_PAYMENT` order and its 15-min holds;
  - checkout (07-04), whose « Payer » becomes real here;
  - the cancel flow (07-05).
- **Epic 09:**
  - `HANDED_OVER` (09-01, landed) releases the escrow;
  - the owner's manual confirmation (09-03);
  - disputes (09-04, 09-05) freeze it and decide refunds;
  - **09-06 is folded here** (08-06 and 08-08), and its folder will point to them.
- **Epic 10:** 10-06 is folded into 08-11; the journal (D1) and guichet tabs come from 10-01.
- **Epic 11:** WhatsApp messages for « Payée », « Versement envoyé » and « Remboursement envoyé » go through the simulated WhatsApp adapter.
- **Epic 13 (go-live):** real money is gated by owner to-do 1. Epic 13's checklist gains « MMGate token in prod env, server user ceiling set, reconciliation alert wired ».
- **Epic 14:** the cron lock (14-04) for the polling, sweep and reconciliation jobs, and Sentry for alerts.

## Human prerequisites (owner to-dos)

1. **(before: real money)** A CEMAC legal opinion on holding shops' money on our MMGate balance (règlement 04/18/CEMAC/UMAC/COBAC, dossier §9.1, §16.3), and MMGate's written terms: fees, ceilings, its status, its liability for errors.
2. **(before: 08-02 real test)** MMGate raises our user ceiling (it is 0, so every payout would answer 305), and the balance is topped up for the test plan (`docs/plans/payment-mmgate.md` §8).
3. **(before: 08-06)** Create the dedicated server user « binah-api » in the MMGate dashboard (decision 10), and answer MMGate's questions list (§7 of the study).
4. **(during: test plan)** Run the 10 real-money tests with your MTN and Orange numbers, about 1 000 F in total.

## Decisions

- MMGate v2 for collections, disbursements, tracking and balance; v1 identity only if decision 5 says yes; v1 SMS, `RECUPSMS` and the old v1 routes are never used (study §4.3).
- The escrow is a state of our ledger, not of MMGate (observed: no such feature).

## Readiness

proposed — waiting for the owner's answers to decisions 1–10 on 15/12/2026. Story folders are written after that.
