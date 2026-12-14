# Story 17-05 — L'état constaté au retour, et le litige de retour

## User Value

A shop must not refund a book returned torn when it left whole, and a reader must not lose her money to a shop that claims so falsely. At reception the shop records « Conforme » or « Pas dans l'état rendu » with a photo; the reader sees it at once and may disagree; the owner decides the rare remaining cases. The facts feed epic 18's reliability on both sides.

**Must land first:** 17-01, 17-03; 09-05 (owner's decisions).

## Requirements

- At reception (17-01's code entry), the shop picks « Conforme » (refund as planned) or « Pas dans l'état rendu » with 1–3 photos and a proposed reduced refund (at most 50 % withheld on a convenience return; never on a shop-fault return).
- The reader accepts or disagrees within 48 h; disagreement opens a dispute of kind `RETURN` (09-04's module, same thread and owner queue 09-05); silence = accepted.
- Outcomes are refund amounts executed by 08-07; `decidedAgainst` feeds epic 18.

## Acceptance Criteria

- [ ] Given a convenience return received « Pas dans l'état rendu » with a photo and 30 % withheld, When Aïcha accepts, Then she is refunded 70 % and the shop keeps the copy back in stock.
- [ ] Given she disagrees, When she submits, Then a `RETURN` dispute is escalated to the owner with both photos sets (sale, return).
- [ ] Given a shop-fault return, When the shop marks « Pas dans l'état rendu », Then no reduction is possible (422).

## Edge Cases

- No answer from the reader in 48 h: the shop's proposal stands; journaled.

## Out of Scope

Points and sanctions (epic 18).
