# Plan — Story 08-18

## Implementation Context

API (`apps/api`):
- migration `20270101140000_owner_corrections` (+ `.down.sql`); `schema.prisma`; 08-04's spec (its table);
- `src/payments/owner-entries/{correction-rule,orphan.service}.ts` (new, + specs), `owner-entries.service.ts`, `owner-entry.dto.ts`; `src/payments/review/review-answers.service.ts` (`FOLLOW` reads `OwnerEntry.idoper`); `src/payments/reconciliation/reconciliation-facts.ts` (list 2 also names a number recorded twice), if 08-09 is merged;
- `src/admin/{owner-entries,money}.controller.ts` (`GET /v1/admin/money/shops/{id}`), journal kinds, error codes, `packages/shared`;
- tests `test/owner-corrections.e2e-spec.ts`, `test/migrations/owner-corrections.e2e-spec.ts`, and 08-04's four places (walk, accounts, `PLANNED`, `ledger-writes.spec.ts`).

Web: `components/admin/money/{entry-form,owner-entries}.tsx`, `app/[locale]/(admin)/admin/money/shops/[id]/page.tsx`, `lib/owner-entries.ts`, `messages/{fr,en}.json`.

Search anchors: `OwnerEntry`, `owner-money`, `shopLines` (08-10), `PAYOUT_DIFFERENCE`, `shopContacts`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a form with an account or a side; a correction of money held for an order.

Size: about 850 changed lines without tests, of which 140 are the copied SQL function.

## Migration

1. `ALTER TYPE "LedgerOriginKind" ADD VALUE IF NOT EXISTS 'ORPHAN_RECEIVED';`, `'OWNER_CORRECTION'`; `ALTER TYPE "OwnerEntryKind" ADD VALUE IF NOT EXISTS 'ORPHAN';`, `'CORRECTION'`.
2. The function of the last migration that wrote it, two lines more:

```sql
WHEN 'ORPHAN_RECEIVED' THEN NEW."account" IN ('PROVIDER_CASH', 'UNMATCHED')
WHEN 'OWNER_CORRECTION' THEN NEW."account" IN ('PROVIDER_CASH', 'SHOP_AVAILABLE', 'PLATFORM_REVENUE', 'UNMATCHED', 'LOSSES')
```

3. `OwnerEntry`: `idoper` text, `name` text (the correction), `storeId` uuid. Their CHECKs compare `"kind"::text`, never the new enum values, which cannot be used in the migration that adds them: an orphan has an `idoper` and nothing else; a correction has one of the ten names, and a shop exactly for the six that touch one; a fee or a withdrawal has none of the three. Unique index on `idoper` where `"reversesId" IS NULL`; an undone one frees nothing: the same number is typed once, for ever. (The refusal says so.)

Walk: 13 kinds × 11 accounts × 2 = 286; accepted 35 + 4 + 10 = 49. With 08-20's `REFUND_CLOSED`, merged before in the planned order: 14 × 11 × 2 = 308, accepted 51. `SHOP_PAID_BY_HAND` uses two accounts already in the list: no count moves. The insert trigger of `OwnerEntry` (a reversing row has the content of the first) also compares the three new columns.

Count again if another story added a kind.

## Design

One write, as 08-16: advisory lock `owner-money` → id → the 24 h check → `totals`, the shop's balance → the bound → row → journal → `Ledger.post`.

For an orphan: `provider.status(idoper)` first, in no transaction. Then, after `owner-money`: no operation has this `idoper`, but a `CANCELLED` `COLLECT`; no `COLLECT` in doubt of this amount without one. 08-17's `FOLLOW` for a payment takes `owner-money` after its operation and reads `OwnerEntry`: the two queue.

Order of locks: 08-17's rows → `owner-money` → ledger. This story takes no row before `owner-money`, so no cycle. No lock on `Store` (08-17's reason).

| At the same time | Result |
|---|---|
| Two corrections from `UNMATCHED` | One after the other; the second reads what is left |
| `TO_SHOP` and the 10:00 batch | Before: it leaves today. After: tomorrow. Never twice |
| `FROM_SHOP` and the batch | The batch may take the money first: the shop owes it |
| « Différence » of 08-17 and `LOSS_BACK` | Losses only grow there: the bound read is too low, never too high |
| MMGate's late answer with the orphan's number | It is written to our operation, whatever we do: the 1 h of age and `MAY_BE_OURS` avoid it, the night lists it |

## Decisions

« Assumption (owner absent, 01/01/2027) ».

- Named corrections, no free entry: each wrong combination is a mistake nobody can undo without reading the ledger.
- Money held for an order is never corrected by hand: the release, the refund and the database's cap all count on those lines having one writer.
- An orphan is not tied to an order: its payer's number is unknown to us, and refunding the wrong person is worse than asking.
- The database holds the accounts, not the pairs: the pairs and the bounds are in `correction-rule.ts`, tested one by one. Added to 08-04's « What the database does not check ».

## Screens

Namespace `ownerEntries` (08-16's), 390 px and 1440 px.

| Place | fr | en |
|---|---|---|
| Title | Frais, retraits, corrections | Fees, withdrawals, corrections |
| Button / choice title | Corriger le grand livre / Que s’est-il passé ? | Correct the ledger / What happened? |
| Orphan | MMGate a reçu un paiement que nous n’avons jamais demandé | MMGate received a payment we never asked for |
| `IN_UNKNOWN` / `OUT_UNKNOWN` | MMGate a plus que nous, sans explication / MMGate a moins que nous, sans explication | MMGate has more than we do, with no explanation / MMGate has less than we do, with no explanation |
| `LOSS_BACK` | Une perte a été rendue sur le compte MMGate | A loss was given back to the MMGate account |
| `TO_SHOP` / `TO_SHOP_OUR_COST` | De l’argent mis de côté revient à une boutique / Nous payons une boutique pour une erreur | Money set apart belongs to a shop / We pay a shop for a mistake |
| `FROM_SHOP` | Une boutique a trop reçu | A shop received too much |
| `FEES_TO_SHOP` / `FEES_FROM_SHOP` | Nos frais ont trop pris à une boutique / Nos frais n’ont pas assez pris | Our fees took too much from a shop / Our fees took too little |
| `GIVEN_BACK` | Vous avez rendu à la main de l’argent mis de côté | You gave back by hand money set apart |
| `SHOP_PAID_BY_HAND` | Vous avez payé à la main une boutique que le versement de 10 h ne peut pas payer | You paid by hand a shop that the 10:00 payout cannot pay |
| Confirm, paid by hand | {shop} aura {after} disponibles (aujourd’hui {before}). Rien ne partira d’ici. | {shop} will have {after} available ({before} today). Nothing will leave from here. |
| `SHOP_PAYABLE` | Cette boutique peut être payée à 10 h : laissez partir son versement. | This shop can be paid at 10:00: let its payout leave. |
| Fields | N° d’opération MMGate / Montant / Boutique / Pourquoi | MMGate operation no. / Amount / Shop / Why |
| Confirm, shop gets | {shop} aura {after} disponibles (aujourd’hui {before}). Cet argent partira au prochain versement de 10 h. | {shop} will have {after} available ({before} today). This money will leave with the next 10:00 payout. |
| Confirm, shop owes | {shop} devra {amount}, pris sur ses prochains versements. | {shop} will owe {amount}, taken from its next payouts. |
| Too much | {amount} au plus. | {amount} at most. |
| `MAY_BE_OURS` | Un paiement du même montant attend une réponse dans « À vérifier ». Commencez par lui. | A payment of the same amount is waiting in « To check ». Start with it. |
| `IDOPER_TAKEN` | Ce numéro est déjà connu ou déjà enregistré. | This number is already known or already recorded. |
| `OWN_SHOP` | C’est votre boutique : vous ne pouvez pas lui donner d’argent ici. | This is your shop: you cannot give it money here. |
| Totals in « Argent » | À rendre / Pertes | To give back / Losses |
| Journal | Paiement sans commande enregistré / Grand livre corrigé | Payment without an order recorded / Ledger corrected |

## Security Questions (for the STRICT review)

- Can a correction pay a shop, or ourselves, with money held for a reader?
- Can an orphan be booked beside the operation it belongs to?
- Can a correction be used to withdraw more than « à vous »?

## Test Plan

Unit: the ten rules, each bound and 1 F beyond. e2e: 1 to 9, 11, 12. Migration: 10, the CHECKs, the rollback. Races: 3, 6. Break on purpose: each bound, the undo's too (C9); `MAY_BE_OURS`; `SHOP_PAYABLE`; the lock in `FOLLOW`; `OWN_SHOP`; each new SQL line. Web: 13. Browser: 390/1440, fr/en.

## Cross-review (01/01/2027)

- An undo that gives to a shop is bound by « à vous » (C9): undoing « too much received » after the shop had paid it back would have paid it with readers' or other shops' money.
- `SHOP_PAID_BY_HAND` (C8): the money of a shop without an owner, or suspended for good, had no way out of the ledger in any of the nine plans.
- Migration `20270101140000`, the last one.

## Acceptance Traceability

1. to 13. (filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the code: the entries stay. The `.down.sql` refuses while an entry or a row of the new kinds exists; else it puts back the function and drops the three columns; the enum values stay.
