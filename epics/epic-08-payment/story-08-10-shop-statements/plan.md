# Plan — Story 08-10

## Implementation Context

API (`apps/api`):
- new `src/ledger/shop-lines.ts` (+ `public/index.ts`): `shopLines(db, storeId, { after, take })` and `shopFigures(db, storeId)`; the only file that reads the ledger by pages for a shop;
- new `src/payments/statements/{statements.service,statement-lines,statement-cursor,statements.controller,statements.dto}.ts` (+ specs); `payments.module.ts`;
- `src/orders/escrow-facts.ts`: `escrowFactsAmong(db, storeId, orderIds)` and `refsAmong(db, storeId, orderIds)`, both filtered by shop; `orders/public`;
- `src/disputes/dispute-outcome.ts`: `frozenAmong(db, orderIds)` (open, or a refund settled), read in one query; a settled refund counts only while the escrow's `refundBookedAt` is null, which `payments` reads itself; `disputes/public`;
- `roles-coverage.spec.ts`; `test/statements.e2e-spec.ts`; OpenAPI regenerated.

Web: `app/[locale]/(seller)/seller/money/page.tsx`, `components/seller/money/{statement,statement-lines}.tsx`, `lib/{seller-statements-server,seller-statements,client-messages}.ts`, `components/shell/placeholder-page.tsx` (drops `sellerMoney`), `messages/{fr,en}.json`; tests `seller-money.test.tsx`, `terms-private-pages.test.tsx`.

Search anchors: `escrowParts`, `openOn`, `ownApprovedOrSuspendedShop`, `order-cursor`, `getMyParcels`, `SuspendedNotice`, `PlaceholderPage`.

Execution mode: `STANDARD`. Scout pre-step: no.

Avoid: a write; a stored balance; `ESCROW_HELD` shown to a shop; a second proration of the fees; a storeId from the request.

No migration: `LedgerEntry_account_storeId_idx` serves every read. Size: about 800 changed lines without tests.

If 08-06 is merged first, its component is already on the page: keep it, under the figures. Else 08-06 adds it there.

## Design

One `REPEATABLE READ`, `READ ONLY` transaction. (The ledger refuses a write under that level, not a read.) The shop is found first, by the caller's id.

| Read | How |
|---|---|
| Figures | one grouped sum on `SHOP_AVAILABLE`, `PAYOUT_IN_FLIGHT`, and the debits of `PAYOUT_IN_FLIGHT` under `PAYOUT_SETTLED`, `storeId` fixed |
| Held | open `OrderEscrow` of the shop, 500 at a time, with `escrowFactsAmong` and `frozenAmong`; the part by `escrowParts` |
| Lines | `SHOP_AVAILABLE` entries of the shop joined to their transaction, `(createdAt, entry id)` descending, `take + 1` |
| Balance after | the sum of the shop's lines up to the page's first one, then subtract line by line |
| The order | the entry's own `orderId`, else its transaction's other entries', else the origin of a release; then `refsAmong`, filtered by shop |
| A payout's state | the same origin's `PAYOUT_SETTLED` and `PAYOUT_RETURNED`, against what was queued |

Cursor: base64url of `createdAt|entryId`, read part by part as `order-cursor.ts`. It only says where to start: the shop always comes from the session, so another shop's cursor gives this shop's lines.

The kind sent to the web is a closed list of this story (`RELEASE`, `PAYOUT`, `PAYOUT_RETURNED`, `REFUND`, `OTHER`), not the ledger's: a new origin reads `OTHER`.

At the same time as a release, a payout or a refund: the snapshot sees all of it or none. No lock is taken, nobody waits.

## The board

| On the board | Here |
|---|---|
| The month's sentence, months, weekly chart, « Relevé PDF » | Not built: the spec asks for three figures; PDF is out of scope |
| « 48 h après chaque remise », « Tarif pilote : 5 % » | Old rules: 24 h (A8); the fee is on each order |
| « Versements », with « Prévu » | 08-06 |
| « Ce qui n'est pas encore à vous », three lines | « Gardé pour vous », three lines |
| « Le détail, ligne par ligne » : books, commission, for you | Date, what, order, amount, available after; books and fees are on the order's page, one tap away |

## Decisions

« Assumption (owner absent, 01/01/2027) » unless said.

- **« Held » is the shop's part, 14 000 F, not the ledger's 15 690 F.** The first spec said « matching the ledger »: the reader's fee is not the shop's, and showing it would look like money taken. Criterion 2 ties the two.
- The page stays `/seller/money`, « Mon argent », which exists; the route is `/v1/seller/statements`, as specified. No new tab.
- « Next payout », its reasons and the link to « Versements » move to 08-06 (`parallel.md`, 31/12/2026).
- « Dette couverte » has no movement of its own in the ledger: the shop reads its balance come back above 0. 08-15 adds a line if it writes one.
- The running balance stays, on a wide screen as a column, on a phone under the amount.
- A correction gives no reason: the reason is the owner's note.

## Screens

390 px and 1440 px, `/fr` and `/en`. Namespace `sellerMoney`.

| Place | fr | en |
|---|---|---|
| Title | Mon argent | My money |
| Available, above 0 | {amount} disponibles | {amount} available |
| Available, 0 | Rien de disponible pour l’instant. | Nothing available yet. |
| Owed | À rembourser : {amount}, déduits de vos prochaines ventes. | To pay back: {amount}, taken from your next sales. |
| On its way / paid | {amount} en route vers votre numéro / {amount} déjà versés | {amount} on its way to your number / {amount} already paid |
| Held, title / lead | Gardé pour vous / L’argent d’une commande devient disponible 24 h après le code du lecteur. | Held for you / The money of an order becomes available 24 h after the reader’s code. |
| Three lines | À remettre · {count} colis / Remises il y a moins de 24 h · {count} colis / Litige ou remboursement · {count} colis | To hand over · {count} parcel(s) / Handed over less than 24 h ago · {count} parcel(s) / Dispute or refund · {count} parcel(s) |
| Lines, title / columns | Le détail, ligne par ligne / Date / Mouvement / Commande / Montant / Disponible après | The detail, line by line / Date / Movement / Order / Amount / Available after |
| Kinds | Commande remise / Versement / Versement revenu / Remboursement au lecteur / Correction de Binah Shelf | Order handed over / Payout / Payout came back / Refund to the reader / Correction by Binah Shelf |
| A payout's state | en route / versé / versé en partie / revenu | on its way / paid / partly paid / came back |
| On a phone, under the amount | {amount} disponibles après | {amount} available after |
| More | Voir la suite | See more |
| No line, something held | Aucun mouvement pour l’instant. | No movement yet. |
| Nothing at all | Votre argent s’affichera ici dès votre première commande payée. | Your money will show here from your first paid order. |
| Cannot be read | Impossible de lire votre argent. Réessayez. | Your money cannot be read. Try again. |
| Not approved, not a seller, suspended | the texts of « Vos colis » | the same |

A held line with 0 parcel is not shown. A release held past 24 h (08-13 waits 5 minutes more, or the amount is being checked) stays in the second line.

## Security Questions

- Can a cursor, a ref or a line give another shop's data?
- Can a figure promise money the shop will not get?

## Test Plan

- Unit: the lines' kinds and states, the cursor, the balances.
- e2e: 1 to 11; the ledger written through `post` with 08-06's and 08-07's lines, so that no other story is needed; two shops in every test.
- Break on purpose, and see a test fail: the shop's filter removed from `shopLines`, then from `refsAmong`; `ESCROW_HELD` used for « held »; `refundBookedAt` not read (the order stays in line 3 for ever); `<=` for `<` in the cursor; a payout's state read without the shop.
- Web: 10, 12, each state. Browser: 390/1440, fr/en.

## Cross-review (01/01/2027)

- An order whose refund is booked leaves the line « Litige ou remboursement »: as written it stayed there until its release.
- Criterion 10 is about this story's own sections: 08-06's component on the same page says « versement ».

## Acceptance Traceability

1. to 12. (filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert: the page is a placeholder again. No migration, nothing written.
