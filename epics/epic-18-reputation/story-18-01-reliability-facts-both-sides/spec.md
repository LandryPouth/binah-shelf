# Story 18-01 — Les faits de fiabilité, des deux côtés

## User Value

Every reader and every shop gets a reliability level built only from established facts — orders handed over, disputes lost, cancellations after payment, bad faith decided by the owner — with **the same scale, weights, thresholds and durations on both sides**. Each person sees their own level with its reasons (« 12 commandes remises · 1 litige perdu, effacé le 3 mars 2028 »), and how to improve it. Nobody starts below « Nouveau », and a new account is never penalised for having no history. This is the walking skeleton: facts → level → « Ma fiabilité » page.

**Must land first:** epic 08 (refunds, trust option), 09-04/09-05 (dispute outcomes with `decidedAgainst`), 10-04 (withdrawals), 10-05 (reports).

## Requirements

- New module `apps/api/src/reputation`: `ReliabilityFault` (`party` `READER | SHOP`, `userId?`, `storeId?`, `kind`, `weight`, `originKind`, `originId` unique, `at`, `expiresAt` = `at` + 12 months, `voidedAt?`, `voidReason?`) written from events read through public interfaces (orders, disputes, moderation) by a job under the cron lock — never by those modules.
- The scale (`packages/shared/src/reliability-rules.ts`, one table, identical for both parties, from bethl's `reliability-rules.ts`):

  | Fact | Reader | Shop | Weight |
  |---|---|---|---|
  | Order handed over, no dispute lost | +1 handed over | +1 handed over | — |
  | Dispute decided against (09-05 `decidedAgainst`) | yes | yes | 1 |
  | Bad faith ticked by the owner on a decision (a false claim / a false refusal) | yes | yes | 2 |
  | Paid order abandoned (reader never comes; refunded at 14 days) / paid order cancelled or never handed over by the shop | yes | yes | 1 |
  | Acceptance deadline missed (shop) / pickup slot missed without notice, declared by the shop and not contested in 48 h (reader) | yes | yes | 0.5 |
  | Listing withdrawn by the owner as misleading (10-04) / report found abusive by the owner (10-05) | yes | yes | 1 |

- Level, as bethl's 40-03: `rate = (handed + 2.7) / (handed + faults + 3)`; fewer than 3 facts → **Nouveau** (neutral); `≥ 0.95` **Très fiable**; `≥ 0.85` **Fiable**; below **À surveiller**. Faults expire after 12 months; a voided fault (appeal, 18-05) never counts; facts before the epic's launch date never count.
- Anti-gaming in the count (principle 2): a « handed over » counts once per (reader, shop) pair per 30 days, only for an order ≥ 1 000 F of books, and never when reader and shop share a phone, a payout number or a session IP /64 prefix (signals of 18-06).
- « Ma fiabilité » for a reader (account) and for a shop (seller space): level, counters, each fault with its date and expiry, « Contester » (18-05), and « Comment progresser » (static, fr/en). The percentage is never shown alone.

## Acceptance Criteria

- [ ] Given Aïcha with 5 orders handed over and no fault, When she opens « Ma fiabilité », Then she reads « Très fiable » with « 5 commandes remises » and no fault.
- [ ] Given a shop and a reader each with one dispute decided against them, When their levels are computed, Then the same weight (1) and the same 12-month expiry apply to both.
- [ ] Given a new shop with 0 orders, When its level is computed, Then it is « Nouveau » and never below « Fiable » in any effect (18-03, 18-07).
- [ ] Given 4 orders of the same reader at the same shop within 30 days, When counted, Then they count as 1 handed over; Given reader and shop sharing a phone number, Then none count.
- [ ] Given a fault 12 months and 1 day old, or voided after an appeal, When the level is computed, Then it no longer counts.
- [ ] Given another person, When they call « Ma fiabilité » of someone else, Then 404.
- [ ] Given « Ma fiabilité » at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then it uses shadcn components only.

## Edge Cases

- A fault whose origin is later reversed by the owner (decision changed): voided automatically.
- An anonymised account: its facts stop being shown; the shop's level keeps the counts.

## Out of Scope

Showing levels to others (18-02), ranking (18-03), ratings (18-04), sanctions (18-05), fraud signals and closure (18-06), advantages (18-07).
