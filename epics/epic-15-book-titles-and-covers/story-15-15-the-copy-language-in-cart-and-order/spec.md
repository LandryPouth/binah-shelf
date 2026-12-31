# Story 15-15 — La langue de l'exemplaire, du panier à la commande

## User Value

A reader who puts an English « Deep Work » in the cart reads « Anglais » there, at the checkout and on the order, before paying and after. The seller reads it on the parcel, so the right copy leaves the shop.

## Source

- Since 15-11 *(repo-observed)*, one result and one page hold copies in several languages. The page names each copy's language when they differ; after it, no screen and no message does. « Deep Work » is the same title in both languages, so a reader can pay for an English copy believing it French.
- 15-11's follow-up, listed in 15-12's `plan.md`, « The split » (31/12/2026).
- Independent of 15-13 and 15-12: right before and after either lands.

## Words used here

- **Copy**, **printing**: as in 15-11. A copy's language is its printing's (`Book.language`). It may be unknown.
- **Site's language**: the page's (`/fr`, `/en`), or the language a message is written in.
- **Full line**: the language's own name in the copy's row: « Anglais ».
- **Short form**: the title followed by the language: « Deep Work (anglais) ».

## Behaviour

### Two ways to say it

| | Where | Language known | Language unknown |
|---|---|---|---|
| **Full line** | the rows where a reader checks or a seller picks one copy | **always**, even when it is the site's: silence would leave the doubt this story removes | before paying: « Langue non précisée »; on an order: nothing |
| **Short form** | lists of titles, button names, toasts, messages | **only when it differs from the site's language**: these are one short line, and most books are in the reader's language | nothing |

- On an order, nothing is written when there is no language: an order placed before this story and a copy with no language cannot be told apart.
- The title is the copy's printing's, as today, and is never translated. When 15-12 lands, an English copy bought from « Une vie de boy » reads « Houseboy », « Anglais », with no change here.

### Before paying: the copy as it is now

- **Cart**: the full line, under the author. The − / + / « Retirer » buttons and the toast use the short form, so two copies of one title in two languages are told apart by ear too.
- **« Aussi chez »**: the full line. A copy goes from there into the cart without passing by its page.
- **Checkout**: the full line in the summary (computer). On a phone the summary lists no book, only covers: one line under the shop gives the languages of the books, « Langue : anglais », « Langues : français, anglais ».
- **« Votre panier est chez… »** (another shop's cart): the short form.
- **Kept books**: the full line on the card, only when the language differs from the site's; the short form on the heart's name, in the home's « baisse à », and in the « prix en baisse » and « de retour en stock » messages.
- The cart and the kept books read the language as it is now. When a seller corrects it, the next reading of the cart says the new one. The line stays, with its price and quantity.
- **Corrected between the checkout page and « Payer »**: the order is refused as when a price or a line changed (« Votre panier a changé »), the page reloads and says the new language. Nobody pays for a language the page did not show.

### Once ordered: what was ordered

- The order's line **keeps the language** the copy had when the order was placed, beside the title, the price and the ISBN it already keeps. Nothing changes it later: not a seller's correction, not the owner's, not a deleted copy.
- **Reader's order page, seller's parcel, dispute** (reader, shop, owner): the full line, from the order.
- **« Mes commandes », « Vos colis », the home's « En route », « Remettre au panier »'s missing titles, the refunded titles of a dispute, the shop's new-order email**: the short form, from the order.
- Orders placed before this story keep no language and say nothing. They are not filled in: the copy may have been corrected since, and an order is a record.

### Not changed

Prices, stock, holds, amounts, payment, statuses, titles, the book page, the search.

## Acceptance Criteria

« The two copies » below: « Deep Work » at Kiosque Ngoa-Ekellé, one in French, one in English.

- [ ] 1. Given the two copies in the cart, then on `/fr` the rows say « Français » and « Anglais », on `/en` “French” and “English”; given a copy with no language, then « Langue non précisée »; the « Aussi chez » books say theirs.
- [ ] 2. Given the two copies in the cart on `/fr`, then the accessible names of −, + and « Retirer », and the toast, say « Deep Work » for the French one and « Deep Work (anglais) » for the other; on `/en`, “Deep Work (French)” and “Deep Work”.
- [ ] 3. Given the two copies at the checkout, then at 1440 px each line of the summary says its language, and at 390 px one line says « Langues : français, anglais »; with the English copy alone, « Langue : anglais ».
- [ ] 4. Given a copy in the cart, when its seller corrects its language, then the next reading of the cart says the new one, and price, quantity and stock are unchanged; given the checkout page open during that correction, when the reader pays, then 409 `CART_CHANGED`, no order and no hold remain, and the page reloaded says the new language. A page opened before the deployment can still order.
- [ ] 5. Given an order for the English copy, then its line keeps « en » with its title, ISBN and price; when the seller or the owner then changes the language or the title, or the copy is deleted, then the reader's order, the seller's parcel and the dispute still say « Anglais » and the same title.
- [ ] 6. Given an order placed before this story, or a copy with no language, then no language, no empty label and no error on the order, the parcel, the dispute, the lists and the email.
- [ ] 7. Given the seller's parcel, then each book to gather says its language beside its condition, and the tick's accessible name says « Deep Work (anglais), en main »; the three dispute pages say it on each book.
- [ ] 8. Given orders of the English copy, then on `/fr` « Mes commandes », « Vos colis », « En route », the titles « Remettre au panier » could not add and a dispute's refunded titles say « Deep Work (anglais) »; given the French copy, then « Deep Work » alone.
- [ ] 9. Given an order of both copies, then the new-order email says « Deep Work, Deep Work (anglais) » to a French-speaking owner and “Deep Work (French), Deep Work” to an English-speaking one; with two copies, « Deep Work (anglais, ×2) ». Given the English copy kept, then the two shelf messages and its card name the language in French, and not in English.
- [ ] 10. Given a cart of another shop, when the reader adds the English copy from the page, then the window says « Deep Work (anglais) ».
- [ ] 11. Given a database with orders, when the migration runs, then every order is unchanged with no language; the code before it still places and reads orders; up, down and up again works.
- [x] 12. Browser check at 390 px and 1440 px, on `/fr` and `/en`: the two copies from the page to the cart, the checkout, the order, then the seller's parcel; nothing scrolls sideways.

## Edge Cases

- A copy held by an order awaiting payment whose printing changes language: the order keeps what it froze.
- « Remettre au panier »: the cart shows the copy's language of today, which may differ from the order's.
- A language other than French and English: its name in the site's language (« Allemand », “German”).
- A sold-out or withdrawn copy in the cart keeps its language line.
- A new page answered by the API of before (a deployment under way): no language field, nothing is said, « non précisée » included.

## Known limits

- Two copies of one title in one cart, one in the site's language and one unknown, have the same button names. Their rows differ.
- On a phone, a list row too long is cut, language included. The order's page says it in full.
- A wrong language stays wrong until its seller corrects it (15-13).
- An answer to a request (« Mes demandes » and its message) does not name the copy's language: the reader opens the book page, which does, before choosing. 15-12 covers the « found » message.

## UX

- Boards: `Panier`, `Panier-mobile`, `Panier-conflit-mobile`, `Commandes`, `Vendeur-commande`, `Vendeur-colis` and their phone versions. No new screen, no new component: text in the style of the line beside it.
- The full line carries a hidden « Langue : » for screen readers. The language is never told by a colour or an icon.

| Where | French | English |
|---|---|---|
| full line | Anglais | English |
| its hidden label | Langue : | Language: |
| unknown, before paying | Langue non précisée | Language not given |
| short form | Deep Work (anglais) | Deep Work (French) |
| checkout on a phone, one language | Langue : anglais | Language: English |
| checkout on a phone, several | Langues : français, anglais | Languages: French, English |
| one of them unknown | Langues : français, non précisée | Languages: French, not given |
| `CART_CHANGED`, end of the sentence | Vérifiez vos livres et le total avant de payer. | Check your books and the total before paying. |

## Out of Scope

- Filling past orders; choosing a language in the cart; warning a reader that a copy is not in the site's language.
- A shop's own page and « Mes livres », which name copies before any choice or for their own seller.
- The book page (15-13, 15-12), requests (15-12), the home and shelves of books (15-14).
