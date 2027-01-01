# Story 15-14 — Un livre une seule fois à l'accueil et dans les rayons

## User Value

A reader who opens the home, an empty search or « Pour vous » sees « Une vie de boy » once, under the title and the cover of the site's language, with the shops and the price its page will show. The place its double took goes to another book.

## Source

- Owner, 30/12/2026: one book, one result (criterion 2 of 15-11's card: the home and the shelves).
- Epic index, decision 14; 15-12's `plan.md`, « The split », « Decided for them »: taken as they are.
- Coded after 15-12, on its final code. It does not wait for 15-16: nothing here reads the owner's link. What it needs: `plan.md`, « What it relies on ».
- Today *(repo-observed)*: 15-11 and 15-12 make one result of a book in the search and on its page. Every other list still counts per printing: a book sold in two languages takes two places, each with part of its shops and maybe not its best price. `GET /v1/home` and `GET /v1/discover` do not know the page's language.

## Words used here

- **Printing**, **work**, **pair**: as in 15-12. A **book** below is a work.
- **Counted copies**: the copies in stock in approved shops, those the filters keep in a search.

## Behaviour

### One card per book

- In each list, a book has one card: « Arrivés cette semaine » / « Derniers arrivés », the shelf at the top of the home, « Les plus demandés », each rayon's shelf, « Du même rayon », « Pour vous », « Parce que vous avez aimé… ».
- *Once* is per list. A book may still be both in « Les plus demandés » and in its rayon, as today.
- **The card says what the page says**: every copy in every language, distinct shops, the lowest price, the languages. A shop with both languages counts once.
- Books are grouped before the list is cut to its length, so the next book takes the free place. A list is shorter only when there are no more books.

### Title and cover

- **Title**: of the site's language when the catalogue has that printing, in stock or not; else the oldest printing's. The rule of the search (15-12), on every card.
- **Cover**: of the cheapest counted copy whose edition has a cover, **among the copies in the language of the title shown first**; when none of those has one, among all of them. No edition cover at all: the photo of the cheapest copy, then the drawn cover. One rule for every card, the search and the picture at the top of the book's page included.
- **Only the other language in stock**: on `/fr`, « Une vie de boy », the line « Anglais », and the picture of what is on sale, so the cover of « Houseboy ». A French cover would promise a copy nobody has.

### Order, dates and badges

| List | The book is placed by |
|---|---|
| Arrivals, « Du même rayon » | its newest copy in stock, in any language |
| « cette semaine » or « Derniers arrivés » | the number of **books** of the week (4 or more), no longer of printings |
| The home's top shelf | the day's draw, one draw per book; « in several shops » over all its copies |
| « Les plus demandés » | distinct buyers over all its copies: somebody who bought both titles counts once |
| « Nouveau » | its **first** copy ever published, in any language: a first French copy does not make an old book new |
| « Dans N boutiques » | distinct shops |
| Its rayon | the one the search uses, so one rayon only |

### « Pour vous » and « Parce que vous avez aimé… »

- A book kept or bought is never suggested in its other language.
- « En anglais » is met by a book with an English copy **in stock**, under whatever title the card shows. This decides what enters the week's list: a pick already held stays until the week ends, as today.
- One author written two ways (« Oyono, Ferdinand ») is one author.
- The week's list stays held. When two held books become one, the first keeps its place and its « % pour vous », and the second's place goes to the next book. When it is separated, the pick stays the title that was held; for a pick made while the two were one, the older book of the two.
- « Parce que vous avez aimé *Houseboy* » names the copy the reader has, under its own title.

### « Demandes » (a shop)

- The tab of the books the shop has had, its count and its green dot also take the requests for the other title of a book it published: its copy answers them already (15-12). Two requests stay two rows.

### Sitemap

- One entry per book, at its canonical addresses only: `/fr/books/une-vie-de-boy` and `/en/books/houseboy`, each naming the other. Dated by the latest change of any of its printings and published copies.

### Joined or separated

- Nothing to rebuild: every list reads the group the database keeps.
- « Pour vous », the search and the page follow at once. The shared answers follow within about two minutes: the API reuses them 60 s per language, and the site keeps its own copy of the home and the idle shelves for 60 s. The first visitor after a quiet moment may see the older copy once. The sitemap follows within about two hours. Until then an old card still opens a page that answers.
- Kept copies, bought copies, opened books and held picks are not rewritten: each names its copy or its printing, and is read through its book of the moment.

### What stays one entry per copy

- **A shop's own page** lists copies, not books. Each card opens that shop's own offer, with its state, its photo and its price; a shop may have one title twice, new and used, and in both languages. It keeps each copy's own title: it is what is on that shop's shelf.
- The used copy given as an example on the home, « Mon étagère », the cart, the orders, « Aussi chez… », « Mes livres »: copies, under their own title.

## Acceptance Criteria

« Pair » below, as in 15-12: « Une vie de boy » (fr) in two shops at 3 500 and 4 000, « Houseboy » (en) in a third at 2 500, linked by Open Library; one rayon; each edition with its own cover.

- [x] 1. Given the pair and 12 other books, when the home is read, then the arrivals hold 12 books and the pair once: on `/fr` « Une vie de boy », on `/en` « Houseboy », « 3 boutiques », « dès 2 500 FCFA », « Français, anglais » (“English, French”); given 3 other books of the week, then the week has 4 books and the section says « Arrivés cette semaine »; given 2, then « Derniers arrivés ».
- [x] 2. Given the pair, then the home's top shelf holds it once, under the site's title, preferred as a book in several shops, at the same place on `/fr` and `/en` all day.
- [x] 3. Given the pair, a reader who bought both titles and one who bought « Houseboy », then the idle search has it once in « Les plus demandés » with 2 buyers (« Très demandé »), and once in one rayon; given only the first of them, then no « Très demandé »; given a first « Houseboy » copy of 60 days ago and a first French copy of today, then no « Nouveau »; given one shop with both titles and no other, then no « Dans 2 boutiques »; given 7 other books in the rayon, then its shelf has 6 books.
- [x] 4. Given the pair and 8 other books of the rayon, then « Du même rayon » on another book's page has it once and 8 books in all, and on the pair's own page, by either address, in `/fr` and `/en`, never has it, even on a rail kept from before the two titles were joined.
- [x] 5. Given a reader who kept or bought a « Houseboy » copy, then « Une vie de boy » is in neither « Pour vous » nor « Parce que vous avez aimé… », in either language; given a reader whose only taste is « En anglais », then the pair enters a new pick only while an English copy is in stock, and a pick already held stays until the week ends, as today; given an author bought as « Oyono, Ferdinand », then a book by « Ferdinand Oyono » meets that signal.
- [x] 6. Given both titles held in a reader's week, when they are joined, then the first keeps its place and its percentage, the other's place is filled and no book shows twice; when they are separated again, then the pick kept is the title that was held; given only one title held, then a join or a separation writes nothing to the held row.
- [x] 7. Given the pair, then on `/fr` the picture is the cover of « Une vie de boy », although the cheapest copy is English, and on `/en` that of « Houseboy »: in the home's arrivals (the shelf at the top draws no picture), the idle shelves, « Du même rayon », « Pour vous », « Parce que… », the search, the live search and the top of the book's page. Given no cover for the French edition, then the English one; given none, then the photo of the cheapest copy. With the filter « Anglais », the English cover. The answer is the same from the summaries and from the copies.
- [x] 8. Given the pair with only the English copy in stock, then on `/fr` every card says « Une vie de boy », « 1 boutique », « Anglais », with the cover of « Houseboy »; the cards of « Pour vous » and « Parce que… » show the languages line too.
- [x] 9. Given the pair in stock, sold out or withdrawn, then the sitemap has one `/fr/books/une-vie-de-boy` and one `/en/books/houseboy`, each naming both as alternates, and neither `/en/books/une-vie-de-boy` nor `/fr/books/houseboy`; a new price on either title dates both; a book of one title is listed as today; walking the pages with a cursor lists each book once.
- [x] 10. For each card of every list above, `shopsCount`, `minPriceXaf`, `languages`, title and address equal those of the search's card and of the page, on a random catalogue with same-title printings, pairs, unapproved shops, held and withdrawn copies.
- [x] 11. Given a `/fr` answer in the cache, when `/en` is asked, then its titles are English, and the reverse; without `lang`, the French answer; with another value, 400. Given a pair joined or separated, then the home, the idle shelves and « Du même rayon » of the API say so after 60 s and « Pour vous » at the next read; the site keeps the home and the idle shelves 60 s, its copies of `/fr` and `/en` never mixed; when it happens between the two reads of the idle shelves, no error and no book twice.
- [x] 12. Given the pair, then these are as before: the shop's page (one card per copy, own title, own offer), the home's used example, « Mon étagère », the cart, the orders, « Mes demandes »; « Parce que vous avez aimé » and « Demande exaucée » keep the title the reader bought or asked for.
- [x] 13. Given a shop that published only « Houseboy », even withdrawn since, and an open request for « Une vie de boy » in its city, then the request is in the tab of the books it has had, counted, with the green dot; another shop does not see it there; after « Retirer ce titre », neither does this one.
- [x] 14. Given the p95 fixture (20 000 books, 400 pairs), then, of the lines of `plan.md`, « Speed », each new one is above its start on the starting commit by no more than the larger of 10 ms and 10 % (medians of three runs), a miss being explained by its `EXPLAIN (ANALYZE, BUFFERS)` and left to the reviewer; the sitemap page is under its own bound (300 ms, until task 1 confirms or corrects it); every search line stays under 100 ms on a quiet machine; an answer makes no more SQL statements than before, « Pour vous » one more.
- [x] 15. Browser check at 390 px and 1440 px, on `/fr` and `/en`: the home signed out and signed in, the idle search, a book's page with its rail, a shop's page. One card per book, nothing scrolls the page sideways.

## Edge Cases

- « Deep Work » (one title, two languages): one card everywhere, the same title, the cover of the site's language.
- A book in a third language only (« Boy! », German): its own title, its own cover, as today.
- A language not known: its copies count; the languages line does not name it.
- A held pick whose book was deleted, sold out, kept or bought since: it leaves, as today.
- A card read at the instant its last copy goes: absent, never a hole.
- Fewer than 6 books in all: the home's top shelf draws the rest, as today.

## Known limits

- For about two minutes after two titles are joined or separated, the home, the idle shelves and « Du même rayon » may show the old card.
- On a quiet site, the first visitor may see an older home or idle search once: the site serves its copy while it asks for a new one. The old card still opens a page that answers.
- The sitemap follows within about two hours; a crawler that comes after a long silence may get the previous file once.
- When no edition has a cover, the photo is that of the cheapest copy, in any language.
- A French copy with only a photo, beside an English one with a cover: the card on `/fr` shows the English cover. A cover comes before a photo (epic, decision 4).
- On a shop's page, two « Deep Work » copies in two languages look alike: only the offer says the language.
- The pages « opened » count per printing in the 20 a reader's signals read: rayon and author are the same, so nothing changes.

## UX

- Boards: `Main`, `Accueil-mobile`, `Accueil-connecte`, `Recherche`, `Livre`. No new page, component or words: the languages line of 15-11 and 15-12 is added to the cards of « Pour vous » and « Parce que… », in the muted style of the line above it.

## Out of Scope

- **15-15**: the language written in the cart and the order.
- A list « Du même auteur »: there is none on the site today.
- One card per book on a shop's page; the language on its cards.
- Clearing the caches at once when titles are joined or separated.
- Merging two requests, or two kept copies, of one book.
