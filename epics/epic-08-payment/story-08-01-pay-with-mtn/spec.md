# Story 08-01 — Payer avec MTN

## User Value

Aïcha's order waits in « À payer ». She taps « Payer avec MTN MoMo », confirms on her phone, and within a minute the order reads « Payée » — on her page and on Page 237's parcel list, under « À accepter ». Nobody types `order:mark-paid` any more: only our server, reading MMGate's answer, says the order is paid (rule A4). This is the walking skeleton of the whole money path, through a provider adapter whose simulated twin drives every test.

**Must land first:** epic 07 (landed: `markPaid`, checkout, the order page), 09-01 (landed: `HANDED_OVER` in `SOLD_STATUSES`).

## Requirements

- New module `apps/api/src/payments` (epic Boundaries) and a migration:
  - `PaymentIntent`: `id`, `orderId`, `purpose` (`COLLECTION` now; `PAYOUT`, `REFUND` later), `amountXaf`, `operator` (`MTN | ORANGE`), `msisdn` (9 digits, no prefix), `status` `OPEN | SUCCEEDED | FAILED`, `createdAt`; unique `(orderId, purpose)` for collections;
  - `ProviderOperation`: `id`, `intentId`, `kind` (`COLLECT | DISBURSE`), `state` `SENDING | ACCEPTED | PENDING | SUCCEEDED | CANCELLED | UNKNOWN | REQUIRES_REVIEW`, `idoper?`, `raw` (normalised kind + `codeInterpretation`, never the token or URL), `nextPollAt`, `attempts`, `createdAt`, `settledAt?`.
- `PaymentProvider` interface (`collect`, `disburse`, `status`, `balance`) with:
  - `normalise(route, body)` (gap G8): reads the route, `ETAT` or `ETATO` through `Number()`, and `codeInterpretation`; returns `accepted{idoper} | pending | succeeded | cancelled | duplicate | modem_liquidity{max} | ceiling | balance | bad_number | auth | not_found | unknown{raw}`; unit-tested on every body of `docs/plans/payment-mmgate.md` §4;
  - `MmgateProvider` (v2, `X-Partner-Token`, base `MMGATE_BASE_URL`, 30 s timeout, token `MMGATE_API_TOKEN` from env only, refused at start in production when missing, as `payment.config.ts` does; URLs and headers masked in every log and Sentry breadcrumb);
  - `SimulatedProvider` (G11), chosen by `PAYMENT_PROVIDER=simulated|mmgate` (simulated by default outside production; production refuses `simulated`): the msisdn's last digit picks the script (…0 → 200, 402, 400; …3 → 403; …6 → 600; …9 → timeout).
- `POST /v1/orders/{ref}/payments { operator: 'MTN', msisdn }` (the order's buyer, `PENDING_PAYMENT`, hold not expired): creates or reuses the intent, writes the operation `SENDING` **before** the call (G2), calls `collect`, stores the IDOPER (`ACCEPTED`) → 202 `{ paymentId, state }`. A second call while an operation is open or unknown answers the same payment, never a second collection. A shop suspended since the order: 409, nothing sent. Per-account limit (14-03) `perUserPayment`.
- `GET /v1/orders/{ref}/payments/current` (buyer): `state` (`WAITING_PHONE | PAID | FAILED | CHECKING | REFUND_DUE`) and `orderEnded` for the page to poll (every 3 s, max 3 min, then « Vérification en cours »).
- Polling job (G1) under 14-04's cron lock: reads `GET /v2/transactions/{IDOPER}` of each open operation at `nextPollAt` (5 s for 2 min, 30 s to 15 min, 5 min to 24 h); 400 → `markPaid(orderId)` in the same unit of work as `SUCCEEDED`; 403 → `FAILED`; past 24 h → `REQUIRES_REVIEW`. A 30 s timeout on `collect`, or an `ETAT 500`/`501` without IDOPER, leaves the operation `UNKNOWN` (G9): the job resolves it only by IDOPER; without one it waits for 08-09's review queue.
- `markPaid` answering `ok: false` (late or suspended) leaves the money un-booked here: the operation is `SUCCEEDED` with `orderOutcome` stored, for 08-04/08-07 to book and refund (no silent loss: a journal line `PAYMENT_UNMATCHED`).
- Journal kinds `PAYMENT_SUCCEEDED`, `PAYMENT_FAILED`, `PAYMENT_UNMATCHED` (10-02's `AUDIT_KINDS`, kind `payments`).
- Web: the reader's order page (07-05) in `PENDING_PAYMENT` gains « Payer » → board Checkout-payer-mobile / Paiement: operator choice (MTN only enabled here, Orange « bientôt » until 08-02), the number prefilled from the order's phone, « Payer 14 000 F », then « Confirmez sur votre téléphone » with the amount, then « Payée ». `order:mark-paid` stays a dev script, refused in production.
- WhatsApp « Commande payée » to the shop already exists through `markPaid` (14-05 email; epic 11 notification): nothing new.

## Acceptance Criteria

- [x] Given Aïcha's order `PENDING_PAYMENT` and the simulated provider, When she pays with MTN number …0, Then one intent and one operation exist, the operation goes `ACCEPTED` → `SUCCEEDED`, the order is `PAID` through `markPaid` with one `PAYMENT_SUCCEEDED` line, and her page reads « Payée ».
- [x] Given a payment in progress, When she taps « Payer » again or the request is replayed, Then no second collection is sent and the same payment is answered.
- [x] Given number …3 (refused on the phone), When the job reads 403, Then the operation is `FAILED`, the order stays `PENDING_PAYMENT`, and her page offers « Réessayer ».
- [x] Given number …9 (timeout), When `collect` times out, Then the operation is `UNKNOWN`, never resent, and her page reads « Vérification en cours ».
- [x] Given a 400 arriving after the order's hold expired, When the job reads it, Then the order is not paid, the operation keeps `orderOutcome = EXPIRED`, and one `PAYMENT_UNMATCHED` journal line exists.
- [x] Given every body of the study (§4.1–4.2), When `normalise` reads it, Then it returns the expected kind (unit table), and no other module reads a raw ETAT.
- [x] Given production with `PAYMENT_PROVIDER=simulated` or without `MMGATE_API_TOKEN`, When the API starts, Then it refuses to start, naming the variable; and no log line or Sentry event holds the token.
- [x] Given another reader, the shop or the owner, When they call the payment routes on Aïcha's order, Then 404/403 and nothing is sent.
- [x] Given the payment screens at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they match boards Checkout-payer-mobile and Paiement with shadcn components only.

## Edge Cases

- Two instances polling: the cron lock and a `SELECT … FOR UPDATE SKIP LOCKED` on operations keep one reader per operation.
- The reader closes the page: the job still confirms; the order page shows « Payée » on return.
- The hold ends, or money arrives, after the order ended: the order page still shows the payment, « Ne payez pas de nouveau », and money received reads as owed back.
- A number known to be Orange's: 422 `PAYMENT_OPERATOR_UNAVAILABLE`, nothing written nor sent, said under the field. An unknown prefix is not refused.
- No cancelling while a payment is open or unknown; a payment starts only with 2 minutes of hold left.
- `ETAT` as a string (« 200 »): `normalise` converts; an unknown code is `unknown{raw}` and alerts through Sentry, never read as success.
- A shop suspended before « Payer »: refused, the order can be cancelled. Suspended while the reader pays: `markPaid` answers `SHOP_SUSPENDED`; booked and refunded by 08-07.

## UX

Boards Checkout-payer-mobile, Paiement, Paiement-mobile. `RadioGroup` (operator), `Input` (number), `Button`, a progress line, Toast. Amounts from the API only.

## Out of Scope

Orange's passive mode and duplicates (08-02); fees (08-03); the ledger (08-04); refunds (08-07); the review queue of unknown operations (08-09).
