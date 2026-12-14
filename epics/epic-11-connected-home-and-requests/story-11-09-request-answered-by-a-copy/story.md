# Story 11-09 — Une demande sans budget, exaucée par un exemplaire en vente

## Status: planned

Mode: `STANDARD` (one migration dropping a column, no new trust boundary).
**Must land first:** 11-04, 11-05 (both on develop).

## User Value

Owner's request (14/12/2026): « pour les livres proposés, retire le budget. On demande juste le livre qu'on veut et quand la boutique la trouve et signale on voit le livre affiché. Pour les boutiques, ils peuvent voir le nombre de fois qu'un livre est demandé. »

- The reader asks for the book they want, and that is all. There is no budget field.
- When a shop has the book, its « Je l'ai » puts a copy on sale. From then on, the reader sees **the book itself** in « Mes demandes » and in the WhatsApp message: cover, title, shop, condition and price of the copy, with a link to the book page. They no longer see a price answer to compare against a budget.
- The shop sees how many times each book is requested (the request plus every « moi aussi »), on mobile and desktop alike.

## Requirements

- **Budget removed everywhere.**
  - The form field « Budget max FCFA » goes from `request-form.tsx`, along with its messages in both languages.
  - `budgetXaf` goes from the DTOs (`requests.dto.ts`), `request-rules.ts` (`BUDGET_*`), the shared rules sent to the web, OpenAPI and the client.
  - On the seller row, « Budget ≤ 5 000 F » goes. On the reader's answer, `overBudget` and « au-dessus de votre budget » go.
  - The suggested price becomes the median of the book's in-stock offers, otherwise empty. It is never derived from a budget.
  - A migration drops `BookRequest.budgetXaf` and its CHECK `BookRequest_budget_range`. The rollback re-adds the nullable column, with its values lost, and says so.
  - Seeds and tests that set a budget lose it. A test that only checked the budget is removed together with the behaviour, and its removal is named in `## Result`.
- **« Je l'ai » puts the copy on sale.**
  - On `/seller/requests`, « Je l'ai » opens epic 15's studio on a new draft. The draft is prefilled with the book (the request's book, or the one the shop picks from the shared suggestions) and the request's accepted condition. The photo stays required (rule P4).
  - Publishing that draft records the answer: `RequestAnswer` gains `copyId`, pointing to the published copy.
  - The request becomes found exactly as 11-04's sweep already does when a shop publishes the book. The same notification of 11-01 goes to every waiting reader, with the book's link instead of a bare price.
  - The separate « Votre prix / Disponible / Envoyer aux N lecteurs » form goes. The copy's own price and condition are the answer.
  - « Sur commande, sous 7/15 jours » goes with it, because a request is answered only by a copy on sale. If the owner wants it back, it becomes an idea card.
- **The reader sees the book.**
  - In « Mes demandes », a found request shows a book row: cover (or the generated cover), title, author, then for each answering shop its name, condition, price and « Voir le livre » (the book page, P5: every offer).
  - It is a row, not a card (no cards outside the home bento).
  - When the copy is sold out or withdrawn, the row says « Plus disponible chez <boutique> » and the request does not reopen.
- **The shop sees the demand.**
  - The count already in `SellerRequestDto.readers` is shown on each row at both widths: « Demandé 3 fois » / « Requested 3 times ».
  - The « Les plus demandés » tab stays sorted by that count.
- **Old answers.** Answers recorded before this story (price only, no `copyId`; dev data only, nothing in production) are still shown as « Prix proposé · 3 800 F ». No new one can be written.
- **Copy and screens.**
  - French and English copy is set through `next-intl` messages.
  - Both screens are checked in the browser at 390 px and 1440 px, through `binah-heavy binah-serve`.

## Acceptance Criteria

1. The request form has no budget field, and the API refuses `budgetXaf` (400, unknown property).
2. The migration drops `budgetXaf` and its CHECK. The rollback is written, and the migration test passes.
3. A shop's « Je l'ai » opens the studio prefilled with the book and the condition. Publishing creates a `RequestAnswer` with `copyId` and marks the request found.
4. Every waiting reader (the request plus every « moi aussi ») gets one notification with the book's link. A second publish of the same book by another shop adds that shop to the row and sends no second « found » message.
5. « Mes demandes » shows the found book with each answering shop's condition and price, and « Voir le livre ». A withdrawn copy reads « Plus disponible ».
6. Each seller row shows « Demandé N fois » at 390 px and 1440 px, and « Les plus demandés » is ordered by N.
7. No screen shows a budget. `git grep -i budget apps/web/components/requests apps/web/components/seller/requests` is empty.
8. Browser check: reader and shop, fr and en, at 390 px and 1440 px, with the console read.

## Human to-do

- [ ] (before: deploy) none: the dropped column holds dev data only.
