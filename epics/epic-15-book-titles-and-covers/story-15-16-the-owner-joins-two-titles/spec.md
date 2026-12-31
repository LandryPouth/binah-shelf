# Story 15-16 — Le propriétaire réunit deux titres

## User Value

When neither an open source nor two shops say that « Une vie de boy » and « Houseboy » are one book, the owner says it in three taps, and readers see one book. A title removed by mistake can be joined again.

## Source

- Decision (owner, 2026-12-31): the owner may link two titles from the book page; a link given by the owner alone is sure (epic index, decision 6 as amended).
- Cut out of 15-12 on 31/12/2026 because 15-12 was too large for one pull request (orchestrator's choice). Coded right after 15-12, on its final code.
- Today, once 15-12 is in: « Retirer ce titre » separates two titles for good, and nobody can join them again. Open sources do not know the pair « Une vie de boy » / « Houseboy » (15-12, « What the real data gives »).

## Words used here

As in 15-12: **printing**, **work**, **compared title**, **compared author**, **pair**, **sure** link, **partner**.

## Behaviour

### Joining two titles

- On the book's page, as admin, under the title: « Réunir avec un autre titre ». It shows even when the book has no other title, and not while it has a partner: that one is removed first.
- It opens the list of the catalogue's books by the same compared author in the other language (French or English). The owner picks one; nothing is typed. A book already joined to a third title is listed, says so, and cannot be picked.
- The confirmation names both titles. Then the two are one book at once, for every reader (the live search may show the old answer for 30 s, its cache).
- The owner's link is sure alone and comes before an open source's and two shops': a later link never takes its place.
- 15-12's other rules hold: one French and one English printing of the catalogue, the same compared author, volumes that agree, one partner each. A title they refuse is not in the list.
- Copies, carts, shelves, holds and orders do not change. Requests follow 15-12's rule for a link that arrives late.
- It is journaled: « Titres réunis ».
- Nothing asks the owner to do it: no queue, no page, no reminder.

### After a removal

- Joining lifts an earlier removal between these two titles, in both directions. The answers to requests that the removal had hidden show again.
- « Retirer ce titre » undoes the owner's link like any other. Its confirmation now says that the owner can join the two titles again.

## Acceptance Criteria

- [ ] 1. Given « Une vie de boy » and « Houseboy » by Ferdinand Oyono with no link, when the owner picks « Houseboy » in the list on the page of « Une vie de boy » and confirms, then one result, one page and one journal line; the same from the page of « Houseboy ».
- [ ] 2. Given that link, when Open Library or two shops then link either title to a third one, then nothing changes.
- [ ] 3. Given that link, when the owner removes the title, then two results; when the owner joins them again, then one, whoever had given the first link, and a request's answer hidden by the removal is listed again.
- [ ] 4. Given a book by another author, « Collectif », in the same language, of another volume, or already joined to a third title, sent to the route by hand, then 409 and nothing is written; given an unknown address, then 404; given two titles already joined together, then 204 and no journal line.
- [ ] 5. Given a reader or a seller, then 404 on both routes; given an admin without the second factor, then 403; nothing is written, and the button is not on their page.
- [ ] 6. Given, at the same instant, two titles joined by the owner, one of them removed, a printing created by a shop, an author corrected and stock held on both, twenty rounds, then no 500, and pairs, groups and summaries equal their recomputation.
- [ ] 7. Given the list, then it holds the author's books in the other language, « Oyono, Ferdinand » included, one line per title; a book already joined says with which title and cannot be picked; an author with no such book gives the empty sentence.
- [ ] 8. Given « Retirer ce titre » on a pair, then the confirmation says that only the owner can join the two titles again, in French and in English.
- [ ] 9. Browser check at 390 px and 1440 px, on `/fr` and `/en`: join, remove, join again, with the keyboard alone at 1440 px.

## Edge Cases

- The picked book is joined or deleted by someone else while the list is open: 409 or 404, one sentence, the list is read again.
- Several printings of one title: one line in the list, the oldest.
- A title corrected after the link: the pair follows 15-12's rule (it ends when no link names the new title).

## UX

- Boards: `Livre`, `Livre-mobile`. No new page. The list opens in the site's drawer (phone) and window (computer), with its own scroll bar at the edge.
- One button per book, at least 44 px high. Nothing scrolls sideways at 390 px.

| Where | French | English |
|---|---|---|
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
| the confirmation, removing (replaces 15-12's) | « Houseboy » redeviendra un livre à part, avec ses propres exemplaires. Vous seul pourrez réunir ces deux titres. | “Houseboy” will be a separate book again, with its own copies. Only you can join these two titles again. |

## Known limits

- An author written differently in the two languages (« Léon Tolstoï » / « Leo Tolstoy ») is not in the list: two books, for the owner too.

## Out of Scope

- A title typed by the owner, a page or a queue of links, a third title or a third language, joining two authors, merging printings.
