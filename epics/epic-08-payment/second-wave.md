# Epic 08, second wave — order of the stories (01/01/2027)

The nine plans agree with this page. If one differs, this page wins.

## What can start when

| Step | Story | Needs merged | With it, in parallel |
|---|---|---|---|
| 1 | **08-16** fees, withdrawals | 08-04 | anything |
| 2 | **08-06** payouts | 08-04, 08-05, 08-14 | 07, 09, 10, 16 |
| 2 | **08-07** refunds | 08-04, 08-13, 08-14 | 06, 09, 10, 16 |
| 2 | **08-09** night comparison, « Argent » | 08-04, 08-13, 08-14 | 06, 07, 10, 16 |
| 2 | **08-10** statements | 08-04, 08-13 | 06, 07, 09, 16 |
| 3 | **08-19** payouts desk | 08-06, 08-14 | 17, 20 |
| 3 | **08-17** doubtful operations | 08-04, 08-14, **08-07** | 19, 20 |
| 3 | **08-20** cancel, refund by hand | 08-07, 08-13 | 19, 17; **merge after 17** |
| 4 | **08-18** corrections | 08-10, 08-16, 08-17 | alone |
| later | **08-15** debt (no plan yet) | 08-06, 08-07 | before 08-08's switch leaves « Off » |

Small work for the second to merge: keep both lists (schema, modules, messages, journal, `expectLedger`), generate OpenAPI again, set the migration times again. **« Argent » tab**: the first of 09, 16, 17, 19, 20 adds it, pointing to its own page; 09 makes it `/admin/money` and links the pages.

## One lock order

Take locks from top to bottom, never back up. Skip what you do not need.

| Path | Order |
|---|---|
| Money in, refund, release, cancel | intent → operation → **order** → shop `FOR SHARE` → copies (by id) → `lockSummary` → `OrderEscrow` → `Refund` → `queue()` (inserts) → ledger → messages, journal |
| Anything on a disbursement that exists (answer, hook, resume, cancel, retry) | gate → disbursements of the origin, oldest first → operation → **order** → `Refund` or `Payout` → advisory `owner-money` → ledger → messages, journal |
| 10:00 batch | advisory `payout-number` → shop `FOR NO KEY UPDATE` → `queue()` and `Payout` (inserts) → ledger |
| A seller's write | shop `FOR SHARE` → order or copies |
| Owner's entries (16, 18) | advisory `owner-money` → ledger |

1. After an order, the shop is locked **`FOR SHARE` only**. « Accepter » holds the shop shared and waits for the order, so a stronger lock deadlocks. 08-07 is right; 08-04's note and the old 08-07 spec are wrong.
2. Never wait for an existing disbursement while holding an order.
3. 08-17 and 08-18 never lock a shop.
4. 08-15 needs the shop's balance under a strong lock: take the advisory lock and the shop **before** the order.

## Ledger

| Story | Kinds | Accounts | Walk of 08-04 after it |
|---|---|---|---|
| 08-04 | the 9 first ones | the 9 first ones | 162 cases, 27 accepted |
| 08-17 | `PAYOUT_DIFFERENCE`, `PAYOUT_FOUND_PAID` | `LOSSES`, `UNMATCHED` | 242, 35 |
| 08-20 | `REFUND_CLOSED` | — | 264, 37 |
| 08-18 | `ORPHAN_RECEIVED`, `OWNER_CORRECTION` | — | 308, 51 |

These three rewrite the same database function. Each copies the text of the **last merged** one and adds its lines. 08-06, 07, 09, 10, 16, 19: no change to it. Who books what: a payout or refund unknown → 08-17; fees and withdrawals → 08-16; a refund paid another way → 08-20; a shop paid by hand → 08-18.

## Cron keys

17 release (08-13) · 18 disbursements (08-14) · 19 payout batch (08-06) · 20 refunds (08-07; 08-17 and 08-20 add steps, no key) · 21 night comparison (08-09) · 22 kept for 08-15.

## Migration times

Taken: `20270101000000` (08-14), `20270101000100` (15-16). Then, all `20270101…`: 08-09 `010000` · 08-16 `020000` · 08-06 `100000`, `100100` · 08-07 `110000`, `110100` · 08-17 `120000` · 08-20 `130000` to `130300` · 08-18 `140000`. Set again just before each merge, later than the last merged one, with the rollback's name.

## Before real money (`MONEY_OUT=on`)

- **Merged:** 08-13, 08-14, 08-06, 08-07, 08-17, 08-19, 08-20, 08-09.
- **Done by the owner:** MMGate's ceiling for « binah-api » and the balance; MMGate's answers (question 15 on Orange; when `SOLDE` moves; the fee); the WhatsApp templates; `SENTRY_DSN`; the real-money test; then their own word.
- **After launch:** 08-16 (within weeks: without it unbooked fees hide real gaps, and no withdrawal is recorded), 08-10, 08-18, 08-15 (before the trust option).
