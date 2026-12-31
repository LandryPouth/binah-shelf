# Story 15-12 — Un livre, deux titres, un seul résultat

## User Value

A reader who searches « Une vie de boy » or « Houseboy » sees one book, under the title of the site's language, with every copy in both languages and its best price. The page says which copies carry the other title, so nobody buys the English book thinking it is the French one.

## Source

- Owner, 30/12/2026: one book, one result, « avec un titre qui change selon la langue » (15-11's card, criterion 7), when the link between the two titles is sure.
- Epic index, decision 14, and decision 6 as amended on 31/12/2026: the owner may also link two titles. Coded on top of 15-13, itself on top of 15-11.
- Today *(repo-observed)*: 15-11 groups the printings with the same title and author. « Une vie de boy » and « Houseboy » stay two results; 15-03 only writes « Paru en anglais sous le titre *Houseboy* » and a link between the two pages.

### What the real data gives

Read on 31/12/2026: the dev database (read-only) and Open Library's public answers.

- The dev catalogue has 233 books and no other title yet. No edition was ever looked up: 15-05 only queues an edition when a seller writes a copy on it.
- 27 French books of the catalogue have an ISBN and an English book by the same author under another title. Open Library was asked about each, with 15-05's rule: 13 get the title of an English book we have, and **all 13 are right**, although several of these authors have other books here (« Comment se faire des amis » gives « How to Win Friends and Influence People », not « How to Stop Worrying and Start Living »). 2 have the same title in both languages (15-11), 1 gets a title we do not have, 11 get nothing.
- **The owner's own example gives nothing**: Open Library keeps « Une vie de boy » and « Houseboy » under separate records, or together with English editions that have no ISBN; Wikidata only knows the Swahili « Boi ». For that pair the link comes from two shops, from the owner, or from 15-04's list.

## Words used here

- **Printing**, **work**: as in 15-11. A printing is one `Book` row, a title in one language. A work is the printings shown as one book.
- **Compared title, compared author**: as in 15-11.
- **Pair**: a French title and an English title that a sure link makes one book.

## Behaviour

### When two titles are one book

All of these must hold:

1. One title is that of a French printing, the other that of an English printing. Both are in the catalogue.
2. The compared author is the same, and names somebody (15-11's rule and list).
3. A link says so (« Paru en … sous le titre … », 15-03), in either direction, and it is **sure**:
   - the owner gave it, alone (« Réunir avec un autre titre », below); **or**
   - an open source gave it (Open Library, Wikidata, BnF: two precise editions, 15-05); **or**
   - **two different shops** typed it, each on its own copy, on either side of the link.
4. The owner did not remove the link between these two titles, in either direction, since they last gave it.
5. The volumes agree:
   - a number after « tome », « volume », « vol », « t. », « book » or « livre », in digits or Roman, must be in both titles and be the same: « Les Misérables, tome 2 » is never « Les Misérables »;
   - when both titles carry other numbers, these are the same too. « 1984 » and « Nineteen Eighty-Four » pass.
6. Each title has **one** partner at most. The owner's link comes first, then an open source's, then two shops'. Between links of one kind, the one that became sure first: the day the source gave it, or the day the second shop typed it.
   - So an open source replaces a pair made by two shops; otherwise a new link never changes a title's partner.

Everything else stays two results, with today's line and link between the pages. A missed link is better than a wrong one:

- a link one shop typed alone, however many copies or books it lists;
- an author spelled differently: « F. Oyono » and « Ferdinand Oyono », « Léon Tolstoï » and « Leo Tolstoy », or a co-author more or less. « Oyono, Ferdinand » is « Ferdinand Oyono »;
- « Collectif » and the like;
- a third title (« Boy! », the American « Houseboy »; a German title): it stays apart;
- two titles in one language (« Une vie de boy — édition scolaire »);
- a book whose language is not known.

The database keeps the pairs up to date in the transaction of every write, as 15-11 does its groups. Nobody has to validate anything. No printing is merged or moved.

### Links that arrive late

- A link found after the two books have copies, orders and requests joins them at once. Copies, carts, shelves, holds and orders do not change: they name a copy.
- Two shops' links stay sure when a shop later withdraws its copy or clears the field: a book does not split because a copy left.
- Once, when the story is deployed, every French or English edition of the catalogue that has an ISBN and was never looked up is queued for 15-05's lookup, whether or not the other title is here yet: a « Houseboy » listed later, without an ISBN, then finds the link waiting.
- In the studio, a title that one shop alone typed is no longer the first suggestion when it names a book of the catalogue: it is listed as a book of the catalogue, among the author's books. A second shop chooses by itself; it does not confirm the first one's mistake with one tap.

### Search and live search

- One result for the pair, found by either title in either site language, counted as 15-11 counts a work: every copy, distinct shops, lowest price, languages. Totals, pages, author rows and filters follow with no other rule.
- The title is that of the site's language when the catalogue has that printing, in stock or not.
- **Why this result?** When the words match the other title better than anything of the title shown, the card says it: « Paru en anglais sous le titre *Houseboy* ». The same for the English edition's ISBN. A search by author says nothing.
- **No copy in the language of the title**: the languages line shows, with one language too. On `/fr`, « Une vie de boy » with only English copies says « Anglais ».
- With the filter « Anglais », the card takes the English title, on `/fr` too (15-11's decision).
- A title in one language only: that title everywhere. The line of 15-03 still says the other one, and the search finds it. The site never shows as main title a title it has no printing of.

### Book page

- Both addresses show the whole book: title, author and summary of the site's language, every offer, cheapest first.
- A copy whose title is not the page's says so on its row and in « L'exemplaire »: « *Houseboy* · Anglais ».
- **The phone's bar** says it too, above the price, when all the copies it speaks of have that other title (one copy, or a language chosen). Its button's name and the cart take the copy's own title.
- « Paru en anglais sous le titre *Houseboy* » stays under the title, without a link: it is this page.
- The choice of language (15-13), « Dernier exemplaire » and `?listing=` work as they do.

### Addresses

15-11's rule, unchanged: old addresses answer 200 with the whole book, `?listing=` included, no redirect. The canonical is `/fr/books/une-vie-de-boy` in French and `/en/books/houseboy` in English.

### Undoing a wrong link

- **Who, how**: the owner, signed in as admin, on the book's page: « Retirer ce titre » (15-03), under the title. The confirmation says that the two books become separate again.
- **At once**: two results, each with its own title, copies, price, address and canonical. The live search may show the old answer for 30 s (its cache).
- **For good**: no source, no shop and no new printing joins these two titles again. The removal is written on both books, so it holds while either is here. Only the owner can join them again.
- **Only these two titles**: removing « Houseboy » wrongly labelled German does not forbid the English « Houseboy ».
- **What does not change**: copies, carts, shelves, holds, orders.
- Only an admin can do it, and it is journaled.

**Requests**, at the same instant. Each stays on the printing it names.

- « Mes demandes » lists only the answers whose copy is of the request's own book. The other answers are kept, unseen: they show again if the owner joins the titles again.
- A found request with no such answer, and no copy of its own book on sale that fits, opens again if its 60 days are not over. Past them, it stays found, with no shop listed.
- One that stays found gives the shops and the price of its own book.
- The removal sends no message. A request opened again and found later sends the usual one: it is about another copy.

### The owner links two titles

- On the book's page, as admin, under the title: « Réunir avec un autre titre ». It shows even when the book has no other title, and not while it has a partner: that one is removed first.
- It opens the list of the catalogue's books by the same compared author in the other language (French or English). The owner picks one; nothing is typed. A book already joined to a third title is listed, says so, and cannot be picked.
- The confirmation names both titles. Then the two are one book at once, for every reader.
- Rules 1, 2 and 5 still hold: a title they refuse is not in the list.
- It lifts an earlier removal between these two titles. It is journaled.
- Nothing asks the owner to do it: no queue, no page, no reminder.

### Sellers and requests

- A copy typed « Houseboy » is on « Houseboy », never moved to « Une vie de boy »: 15-13's table compares titles, not works.
- A request for one title is answered by a copy of the other, as 15-11 does between languages, a school's request too. The « found » message gives a price: when the copy at that price has another title or another language than the book asked for, the message says which: « Une vie de boy (exemplaire en anglais : Houseboy) », « Deep Work (exemplaire en anglais) ».
- The studio's « un autre livre » warning does not show for the other title of the book.

## Acceptance Criteria

« Pair » below: « Une vie de boy » (fr) in two shops at 3 500 and 4 000, « Houseboy » (en) in a third at 2 500, both by Ferdinand Oyono, linked by Open Library.

- [ ] 1. Given the pair, when a reader searches « une vie de boy » or « houseboy », in the search or the live search, then one result, total 1: on `/fr` « Une vie de boy », « 3 boutiques », « dès 2 500 FCFA », « Français, anglais »; on `/en` « Houseboy », « English, French ».
- [ ] 2. Given the pair on `/fr`, then « houseboy » and the ISBN of the English edition give the line « Paru en anglais sous le titre *Houseboy* »; « une vie de boy » and « oyono » do not.
- [ ] 3. Given `/books/une-vie-de-boy` and `/books/houseboy`, with or without `?listing=`, in `/fr` and `/en`, then 200 with the three copies, the title of the site's language, the other title once and without a link, « Houseboy · Anglais » on that copy's row on `/fr`, and one canonical per language; `alternateName` still names the other title.
- [ ] 4. Given a third shop's copy on each side, and the link typed by one shop, on one book or on both, then two results; when a second shop types it on either book, then one; when both withdraw their copies or clear the field, then still one, with the third shop's copies.
- [ ] 5. Given a sure link but another author, « F. Oyono », « Collectif », an unknown language, two titles in one language, « Tome 1 » and « Volume 2 », or « Les Misérables, tome 2 » and « Les Misérables », then two results; given « Oyono, Ferdinand », « 1984 » and « Nineteen Eighty-Four », or « Tome II » and « Volume 2 », then one. Given « Une vie de boy » paired with « Boy! » by two shops, when Open Library gives « Houseboy », then « Houseboy » takes the place and « Boy! » is a result apart; given « Houseboy » paired by Open Library, when a source or two shops then link « Boy! », then nothing changes.
- [ ] 6. Given the pair, when the owner removes the title from either book's page, then two results at once, each with its own copies, price, address and canonical; when Open Library gives the link again, two shops type it, a new « Houseboy » printing is created, or one of the two books is deleted and made again, then still two; given only a « Houseboy » labelled German removed, then the French and the English ones can still be joined; given a reader or a seller, then 404, as on every admin route, and nothing changes.
- [ ] 7. Given both books with copies, a cart, a held copy, a paid order and an open request for « Une vie de boy », when the link arrives, then cart, hold, stock and order are unchanged and a « Houseboy » copy that fits finds the request at the next sweep. When the title is then removed: a request answered or found only by « Houseboy » lists no « Houseboy » and is open again, or, past its 60 days, stays found with no shop; one that also has a fitting « Une vie de boy » stays found, with that shop and that price only; nobody gets a message from the removal.
- [ ] 8. Given, at the same instant, the link written, the two printings created by two shops, a title corrected, an author corrected, a title removed, two titles linked by the owner and stock held on both, twenty rounds, then no 500, and pairs, groups and summaries equal their recomputation.
- [ ] 9. Given the pair with only the English copy in stock, then on `/fr` the card says « Une vie de boy », « Anglais », and the filter « Français » gives no result; the filter « Anglais » gives « Houseboy ». The answer is the same from the summaries and from the copies, for every filter and sort. On the page at 390 px, the bar says « Houseboy · Anglais » and its button's name « Houseboy ».
- [ ] 10. Given the « Houseboy » copy added from the page « Une vie de boy », from its row or from the phone's bar, then the cart, the order's lines (title, ISBN, price), the stock taken and the seller's order are that copy's, under « Houseboy ».
- [ ] 11. Given a shop that types « Houseboy » in the studio, then its copy is on « Houseboy »; opened for a request for « Une vie de boy », then no « un autre livre » warning and the publish answers it; given a title one shop alone typed, then the suggestions list it as `CATALOGUE`, never as `ALIAS`, also when that book's author is written « Oyono, Ferdinand ».
- [ ] 12. Given a database with books, copies and links, when the migrations run, then the pairs already sure are joined, readers are never blocked, a stock write under way is not lost, and every French or English edition with an ISBN never looked up is queued; given the rollback, then 15-11's groups are back; up, down and up again gives the same.
- [ ] 13. Given 20 000 books with 400 pairs, then every line of the p95 test, « the other title » included, stays under 100 ms on a quiet machine, and a rise of more than 10 ms over the same line before the story is explained. Given one author's name on 500 printings (a collection signing its textbooks), then publishing a new title under it takes under 200 ms (median of twenty), and ten holds at the same instant on ten of its books all succeed within 1 s.
- [ ] 14. Browser check at 390 px and 1440 px, on `/fr` and `/en`: live search and results by either title, the page by either address, a « Houseboy » copy added to the cart, « Retirer ce titre » as admin, then two results, then « Réunir avec un autre titre », then one.
- [ ] 15. Given « Une vie de boy » and « Houseboy » with no link, when the owner picks « Houseboy » in the list on the page of « Une vie de boy » and confirms, then one result and one journal line; when the owner removes the title, then two; when the owner links them again, then one, and Open Library's later links do not change it. Given a book by another author, in the same language, of another volume or already joined to a third title, sent to the route by hand, then 409 and nothing is written; given a reader or a seller, then 404; an admin without the second factor, then 403.
- [ ] 16. Given a request for « Une vie de boy » found by « Houseboy » at 2 500, then the message names « Une vie de boy », « Houseboy », « anglais » and 2 500, in the reader's language; given a « Une vie de boy » copy at the lowest price, then it names no other title.

## Edge Cases

- The French printing is sold out, or nothing is left in either language: the title, the address and the canonical do not move.
- One printing of the pair is deleted or its language corrected, and no other has that title in that language: the pair ends by itself.
- The owner corrects a title (« Fiche à corriger »): the pair follows the new title when a link names it, else it ends.
- « Houseboy »'s last copy goes while « Une vie de boy » has copies: the « Houseboy » printing stays (15-13's rule, wanted here). It keeps the title and the address on `/en`. When the last copy of the whole pair goes, the printings made by shops go.
- « Deep Work » in both languages and a French « Travail en profondeur » linked to it: one book, three printings; on `/fr`, the oldest French one gives the title.
- A cursor or a page made before a link arrived: no error; a book may be seen twice or missed once on that one list.
- A printing left without copies after an undo: its page says « Plus aucune boutique ne l'a », as today for a catalogue book.

## Known limits

- **Until 15-14**: the home, the idle search shelves, « Du même rayon », « Pour vous » and the sitemap keep one entry per printing; the picture may be the other language's cover.
- **Until 15-15**: the cart and the order show the copy's own title but not its language.
- A second title in one language (« Boy! », « The Philosopher's Stone » / « The Sorcerer's Stone ») stays a second result.
- An author whose name is translated or spelled otherwise in the other language (« Léon Tolstoï » / « Leo Tolstoy », « Platon » / « Plato ») stays two books, even with a sure link or for the owner.
- A removal no longer holds if **both** books are deleted and made again, or if a title is corrected to other words.
- A title or a language corrected, or a title's oldest printing deleted, may change which link came first, so the partner of a title that several sure links name.
- After an undo, the shop whose copy no longer answers finds the request under « Répondues » until it answers again.
- A seller who marks an English copy « Français » makes a French « Houseboy ». If it is the oldest French printing, it gives the title on `/fr` until corrected (15-13).

## UX

- Boards: `Recherche`, `Recherche-resultats-mobile`, `Livre`, `Livre-mobile`; the live search. No new page. The owner's list uses the site's drawer (phone) and window (computer), with its own scroll bar at the edge.
- The row's title uses the style of the row's language, the title in italics; it wraps at 390 px, nothing scrolls sideways. The buttons' accessible names carry the copy's own title.

| Where | French | English |
|---|---|---|
| a copy with the other title | *Houseboy* · Anglais | *Une vie de boy* · French |
| in « L'exemplaire » | Titre | Title |
| the phone's bar | *Houseboy* · Anglais | *Une vie de boy* · French |
| the message, another title | Une vie de boy (exemplaire en anglais : Houseboy) | Houseboy (French copy: Une vie de boy) |
| the message, another language only | Deep Work (exemplaire en anglais) | Deep Work (French copy) |
| the admin's confirmation, removing | « Houseboy » redeviendra un livre à part, avec ses propres exemplaires. Vous seul pourrez réunir ces deux titres. | “Houseboy” will be a separate book again, with its own copies. Only you can join these two titles again. |
| the admin's button | Réunir avec un autre titre | Join with another title |
| the list's title | Le même livre en anglais / en français | The same book in English / in French |
| under it | Les livres de {author} au catalogue. | Books by {author} in the catalogue. |
| a book already joined | Déjà réuni avec « {title} » | Already joined with “{title}” |
| an empty list | Aucun autre livre de cet auteur dans cette langue. | No other book by this author in that language. |
| the confirmation, joining | Réunir « Une vie de boy » et « Houseboy » ? Les lecteurs verront un seul livre, avec les exemplaires des deux. | Join “Une vie de boy” and “Houseboy”? Readers will see one book, with the copies of both. |
| its button | Réunir | Join |
| done | Les deux titres sont réunis. | The two titles are joined. |
| refused, failed | Ces deux titres ne peuvent pas être réunis. / Les titres n’ont pas pu être réunis. Réessayez. | These two titles can't be joined. / The titles could not be joined. Try again. |
| the journal | Titres réunis | Titles joined |

## Out of Scope

- **15-14**: the home and the shelves (the card's criterion 2), « Pour vous », the sitemap, the cover in the title's language.
- **15-15**: the language written in the cart and the order (the card's criterion 3).
- **15-04**: the list of known pairs, last of all epics.
- Merging printings, a page or a queue to manage links, a title typed by the owner, joining two authors written differently, machine-translated titles, grouping on a likeness, a pair in other languages than French and English.
