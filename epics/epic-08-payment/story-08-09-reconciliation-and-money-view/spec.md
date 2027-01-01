# Story 08-09 — Rapprochement et vue de l'argent

## User Value

The owner, alone, must know every night that the money is where the ledger says: our MMGate balance against the sum of what we hold, owe and earned. He sees in one tab what is held, available per shop, owed by shops, refunds pending, payouts failed or held, and the few operations nobody could confirm — and he acts on each with a reason.

**Must land first:** 08-04 (ledger); 08-06 and 08-07 make it complete but are not required to start.

## Requirements

- `ReconciliationRun` nightly (02:00 Douala, cron lock): reads `GET /v2/balance` (`SOLDE`), computes the ledger's provider-side total, stores both, the drift and the list of open operations; drift ≠ 0 beyond the operations in flight → alert (guichet « À traiter », email, Sentry), journal `RECONCILIATION_DRIFT`.
- Review queue (G9, G10): operations `UNKNOWN` > 1 h, `REQUIRES_REVIEW`, orphan successes (an IDOPER we never sent, seen through the owner's entry) → « À vérifier »: the owner reads MMGate's dashboard and records the outcome (`SUCCEEDED` / `CANCELLED`) with a reason; a `SUCCEEDED` then follows the normal path (`markPaid` or `SUSPENSE` + refund). Journal `OPERATION_RESOLVED_BY_OWNER`.
- Provider fees: the owner books MMGate's commissions read in the dashboard per period (amount, reason) → one entry, debit `PROVIDER_FEES`, credit `PROVIDER_CASH`, origin `PROVIDER_FEE` (journaled). Beside it, the fee expected over the period, `Σ round(booksXaf × providerFeeBps / 10 000)` on the orders paid (the rates copied by 08-03), and the gap: that is how he knows whether the rate of « Réglages » (08-12) is right. A gap is normal (MMGate also takes a fee on the delivery, on our fee and on refunds) and never alerts; a commission withdrawal (dashboard « Retrait ») → one entry with a reason (rule D1), debit `OWNER_WITHDRAWN`, credit `PROVIDER_CASH`, origin `OWNER_WITHDRAWAL`. `PLATFORM_REVENUE` does not move, for a fee or a withdrawal: what can still be withdrawn is revenue − fees − withdrawn.
- « Argent » tab (`@Roles('ADMIN')`): totals (held, available, owed by shops, refunds pending, revenue, fees, withdrawn, what can be withdrawn), last reconciliation and drift, payouts held/failed with « Relancer » (08-06), refunds `OWNER_DECIDES` (08-07), « À vérifier », per-shop drill-down.

## Acceptance Criteria

- [ ] Given a ledger matching `SOLDE`, When the nightly run happens, Then one run is stored with drift 0 and no alert.
- [ ] Given `SOLDE` 2 000 F lower than the ledger with no operation in flight, When the run happens, Then the owner gets one alert and the run lists the open operations.
- [ ] Given an operation `UNKNOWN` for 2 h, When the owner records « réussie » with a reason after checking the dashboard, Then the order is paid (or the money goes to `SUSPENSE` and is refunded) and one journal line exists.
- [ ] Given the owner booking a 3 000 F commission withdrawal with a reason, When saved, Then one balanced entry takes 3 000 F out of `PROVIDER_CASH` into `OWNER_WITHDRAWN`, revenue does not move, what can be withdrawn is 3 000 F lower, and the journal holds it.
- [ ] Given two run instances, When both start, Then one run is stored.
- [ ] Given a reader or a shop, When they call any « Argent » route, Then 403.
- [ ] Given « Argent » at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then it follows board Admin-guichet with shadcn components only.

## Edge Cases

- MMGate unreachable at 02:00: the run is stored `FAILED`, retried hourly until 08:00, then alerts.
- `SOLDE` with decimals: compared in whole francs after rounding down, the remainder logged.

- Left by 08-01: `ProviderOperation_idoper_when_inserted` (CHECK) refuses `SUCCEEDED` without an IDOPER: recording an `UNKNOWN` operation « réussie » must also take its IDOPER from MMGate's dashboard. `PAYMENT_IDOPER_TAKEN` operations (their IDOPER already followed by another) land in this queue too.
- Left by 08-01: a run of the polling job holds the cron lock until its last status read answers (30 s at most), so a slow read of another order can delay the last reads before a hold ends; a payment confirmed in those seconds ends `REFUND_DUE`, never lost. The money view should show how often that happens (`orderOutcome` `EXPIRED` or `PAYMENT_EXPIRED`).

- Left by 08-02: an Orange code nobody dialed may stay `402` for ever (MMGate question 14), then reaches `REQUIRES_REVIEW` after 24 h. These may be many: the queue sets them apart from payments that need a real check.
- Left by 08-04:
  - an operation already booked and followed again (only a hand edit in the database does that) fails at every read (`PAYMENT_POLL_FAILED`, the origin holds other lines) and never reaches `REQUIRES_REVIEW`: « À vérifier » must take it;
  - the nightly run lists the successful collections with no ledger entry (query in `docs/deployment.md`, « Paiement (epic 08) »);
  - the same run lists the reverse: a `COLLECTION` entry whose operation does not exist, did not succeed, or is of another order or amount. The database does not check it;
  - the accounts and sides of `PROVIDER_FEE` and `OWNER_WITHDRAWAL` are in the closed list of 08-04 (`story-08-04-ledger-and-escrow/spec.md`, « What each entry may write »). Both go both ways: a fee or a withdrawal typed wrong is answered by its reverse, under a new origin id, with a reason. The database bounds neither: this story refuses, under a lock, a reverse above what was booked and a withdrawal above what can be withdrawn;
  - four movements have no possible entry, and the database refuses every shape of them: this story decides each and adds its value and its line, as 08-04's spec says under the list:
    - an orphan success (an IDOPER we never sent): it has no order, and `SUSPENSE` needs one;
    - MMGate sent another amount than the one asked (08-14's plan, « The real amount »): the difference;
    - a part MMGate did pay after a cancel had returned it (08-14's plan, « A waiting retry »): `PAYOUT_SETTLED` after `PAYOUT_RETURNED` is refused;
    - the correction of any other wrong entry.

## UX

Board Admin-guichet (tabs, rows). Amounts in tabular figures.

## Out of Scope

Accounting exports; tax documents.
