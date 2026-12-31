# Story 15-11 — Un livre, un seul résultat

## User Value

A reader who searches « deep work » sees one book, not two with the same title and author. The result says how many shops sell it, from what price, and in which languages. Its page lists every copy, in French and in English, each with its language. What they put in the cart is the exact copy they chose.

## Source

- Owner, 30/12/2026: searching « deep work » shows two results with one title and one author; they want one result with its three copies.
- Cause *(repo-observed)*: a `Book` is a work **as printed in one language** (15-03, `plan.md`, first decision). « Deep Work » is two rows, `deep-work-newport-en` and `deep-work-newport-fr`. Dev data has four more such pairs: Nudge, Antifragile, Steve Jobs, Marketing Management.
- Split on 30/12/2026 after the SPEC review: this story is what readers see; **15-13** is what sellers do and the choice of language on the page. This one goes first and is safe alone.

### What the dev data really gives for « deep work »

Read on 30/12/2026. The three copies are in **two** shops, because Kiosque Ngoa-Ekellé sells both languages:

| Copy | Shop | Price |
|---|---|---|
| English | Kiosque Ngoa-Ekellé | 3 000 FCFA |
| French | Kiosque Ngoa-Ekellé | 6 000 FCFA |
| French | Le Comptoir de l'Entrepreneur | 8 500 FCFA |

(L'Atelier du Livre's English copy is withdrawn.) The owner's card says « 3 shops » in criterion 1 and « a shop selling both languages counts once » in criterion 4. The two cannot both hold on this data. Criterion 4 is the rule, so the result reads **« 2 boutiques · dès 3 000 FCFA »**, and the page lists **3 copies**.

## Words used here

- **Printing**: one `Book` row, a title in one language, with its address and its editions.
- **Work**: the printings that are one book. It is a group, never a merge.

## Behaviour

### Which printings are one work

- Two printings are one work when their **title and author are the same** once compared like this:
  - title: `binah_normalise` (accents, case, apostrophes), ends trimmed, spaces collapsed. A subtitle is part of the title.
  - author: the same, then `.` `,` `;` `/` `-` `&` read as spaces, the words « et » and « and » left out, and the rest put in alphabetical order. « Newport, Cal » is « Cal Newport »; « Thaler et Sunstein » is « Thaler & Sunstein ».
- Language plays no part: French with English, two printings in one language, or a printing whose language is unknown.
- **Never grouped**:
  - the same title by another author, however close (« Traction » by Gabriel Weinberg and by Gino Wickman);
  - an author with an initial, a first name or a co-author more or less (« Richard Thaler » / « Richard H. Thaler »). Two results are better than a wrong one;
  - an author that names nobody: empty, « collectif », « ouvrage collectif », « collectif d'auteurs », « collective », « anonyme », « anonymous », « divers », « auteurs divers », « plusieurs auteurs », « various », « various authors », « inconnu », « auteur inconnu », « unknown », « author unknown », « n/a », « na ». Each such printing stays alone.
- The database keeps the group up to date in the transaction of every write. Nobody validates anything.
- No printing is merged or moved. Each keeps its row, its address, its editions and its copies.
- When a title or an author is corrected (the owner's « Fiche à corriger »), the printing leaves its work and joins the one it now matches, at once. If nothing matches, it stands alone.

### Search, live search and their counts

- One result per work, found when **any** of its printings matches (title, author, publisher, ISBN, or an other title of 15-03).
- The result counts every copy in stock of the work, in every language: distinct shops, lowest price, cover of the cheapest copy that has one (15-01's rule).
- The title, author and address shown are those of the printing in the language filtered on, else in the page's language, else of the oldest printing.
- « Paru en anglais sous le titre … » shows only when no printing of the work matched as well by its own text.
- Languages line: when the counted copies are in two languages or more, the card and the live search row say them, the page's language first: « Français, anglais » / « English, French ».
- Every number counts a work once: the results' total, « Voir les N livres », the pages, the author rows and every filter's count. A shop counts once per work.
- Author rows: one per **compared** author, with the spelling of the oldest printing. « Cal Newport » and « Newport, Cal » are one row. An author that names nobody keeps its row as today.
- Page after page and « Voir plus » show each work once, in every sort order.

### Filters

- **Language**: a work passes if it has a copy in that language, and then only those copies count: price, shops, cover, languages line.
- The language counts: a work counts once under each language it can be bought in. A copy with no known language counts under none.
- City, condition, price, shop: as today, over the work's copies. Combined with the language, one copy must pass them all.
- **Rayon**: a work has one, that of its oldest printing that has one.
- A shop's own page (« Le rayon ») keeps one card per copy, unchanged.

### Book page

- Any printing's address shows the whole work: every offer of every printing, cheapest first (rule P5).
- Title, author and summary come from the printing in the page's language, else from the oldest printing. If that printing has no summary, another printing's is used, translated as 12-06 does.
- When the offers are in several languages, or some have no known language, each row shows its language under the shop's place, and so does « L'exemplaire ». Unknown: « Langue non précisée ».
- With one language only, nothing on the rows; the tag under the breadcrumb says it, as today. With several, no tag.
- « Dernier exemplaire » is said per shop **and language**.
- The header picture follows today's rule, over every offer. It does not follow the title's language (15-12).
- `?listing=` still marks its copy, whatever the address it is on.
- « Du même rayon » never shows a printing of the book on the page.
- Other titles of every printing show once per language and title. Hidden: a title equal to the one shown, and one whose link names a printing of this work.
- « Retirer ce titre » removes that title, in that language, from **every** printing of the work, and no seller or source writes it again on any of them.

### Addresses

- Every old address answers 200 with the whole work, `?listing=` included. No redirect.
- Canonical address per interface language: the printing in that language, else the oldest one. In stock or not, so it does not move with the stock. It moves only when a printing in that language appears for the first time, or is deleted.
- `hreflang` `fr` and `en` name each language's canonical address; `x-default` is the French one.

### Requests

- A request names a printing, picked from the live search, which now shows the work. Any copy of the **work** answers it: a shop's « Je l'ai », the « found » sweep, its offers and its price.
- The studio's « un autre livre » warning uses the **same** comparison as the publish: what it does not warn about answers the request.

### Sellers

Nothing changes for them here (15-13). A write that crosses another one is run again, never a 500: « Corriger » and « Supprimer » now do so too.

## Acceptance Criteria

1 to 12 keep the owner's card numbers. 7 is story 15-12's. The choice of language of 3, and the seller's side of 8, are 15-13's.

- [ ] 1. Given « Deep Work » in English (one shop, 3 000) and in French (the same shop at 6 000, another at 8 500), when a reader searches « deep work » on `/fr`, then one result shows « 2 boutiques », « dès 3 000 FCFA », « Français, anglais »; with three different shops, « 3 boutiques ». On `/en`, « English, French ».
- [ ] 2. Given that search, then the live search says one book, the results page's total is 1, and the author row counts 1, also when one printing says « Newport, Cal »; given 30 works of which 10 have two printings, then the total is 30, every work appears once by page and by cursor in every sort, and the last page is not empty.
- [ ] 3. Given the page of either printing, then all three copies are listed, cheapest first, each with its language; given a book in one language, then no language on its rows.
- [ ] 4. Given a shop selling the book in both languages, then it counts once on the card, in the live search, in the shop filter's count, in the city's count and in the page's header.
- [ ] 5. Given the filter « Français », then the result says 2 shops from 6 000; « Anglais », 1 shop at 3 000; with « Anglais » and a condition only the French copies have, then no result. The answer is the same from the stock summary and from the copies, for every filter and sort.
- [ ] 6. Given « Traction » by two authors, then two results; given two « Mathématiques » by « Collectif », one per language, then two results; given « Newport, Cal », then grouped with « Cal Newport »; given « Thaler et Sunstein », then grouped with « Thaler & Sunstein ».
- [ ] 8. Given the French copy added from the grouped page, then the cart, the order's snapshot (ISBN, edition, price), the stock taken and the seller's order are that copy's.
- [ ] 9. Given `/books/deep-work-newport-en` and `/books/deep-work-newport-fr`, with or without `?listing=`, in `/fr` and `/en`, then 200 with the whole work and the marked copy; the canonical is the French printing's on `/fr`, the English one's on `/en`.
- [ ] 10. Browser check at 390 px and 1440 px, on `/fr` and `/en`: live search, results, language filter, book page, a copy added to the cart.
- [ ] 11. Given a title corrected, a printing deleted, a genre filled, or two shops creating the two printings at the same instant, then each work's group and its summary equal their recomputation.
- [ ] 12. Given a request linked to the English printing, when a shop publishes a French copy for it, then the request is answered and found; given the draft typed « Newport, Cal », then the studio does not say « un autre livre », and the publish answers.
- [ ] 13. Given, at the same instant, a copy moved from a book to a new one, a copy of that same title created, a title corrected, a draft deleted and stock held on both books, twenty rounds in a row, then no answer is a 500 and the summaries equal their recomputation; given two writes made to block each other, then the correction and the deletion are run again and succeed.
- [ ] 14. Given 20 000 books of which one in ten has a second language, then every line of the p95 test, the new language lines included, stays under 100 ms.
- [ ] 15. Given one other title written on both printings, then the page shows it once; when the admin removes it, then it is gone from the page and from the search, and a seller typing it again on either printing does not bring it back.

## Edge Cases

- A printing with no copy in stock: no effect on the count or the languages line; its address still answers and it can still be the canonical one.
- Nothing left in any language: « Plus aucune boutique ne l'a ».
- Known and unknown languages together: the card's line names the known ones only.
- Three printings, or two in the same language: one work; the oldest in the page's language gives the title and address.
- The oldest printing is deleted: the others stay together under the next oldest.
- A page's cursor made before a deployment: continues without an error; a work may be seen twice on that one list.
- An other title of 15-03 links « Une vie de boy » and « Houseboy »: still two results and a link between the pages, until 15-12.

## Known limits until the next stories

- **Until 15-13**: a French copy already put on the English printing is said to be in English on its row. The page's tag says so today; the seller cannot correct it when another shop shares the sheet.
- **Until 15-12**: the home, « Du même rayon » and « Pour vous » keep one card per printing. A home card can say « 1 boutique dès 6 000 » and open a page saying « 2 boutiques dès 3 000 »; the rail can show another work twice. The sitemap lists every printing's address.
- **Until 15-13**: « Corriger » giving a printing the exact title and author of another printing of its book answers 409 `FACTS_SAME_AS_OTHER_BOOK` (as for any two books), nothing written.
- Under the filter « Anglais » on `/fr`, the card takes the English printing's title and the page the French one's. Here they differ by case at most.

## UX

- Boards: `Recherche`, `Recherche-resultats-mobile`, `Livre`, `Livre-mobile`; the live search. No new screen.
- Existing styles: the card's secondary line, the offer row's secondary text. At 390 px nothing scrolls sideways.

| Where | French | English |
|---|---|---|
| card and live search | Français, anglais | English, French |
| read before it by a screen reader | Langues : | Languages: |
| no language known (a row) | Langue non précisée | Language not given |
| in « L'exemplaire » | Langue | Language |

## Out of Scope

- **15-13**: which printing a seller's copy joins, correcting a copy's language, an emptied printing kept, « Fiche à corriger » between languages, the choice of language on the page.
- **15-12**: titles that change with the language (criterion 7), and the surfaces listed under « Known limits ».
- Merging printings, a page to manage works, any daily work for the admin, machine-translated titles, grouping on a likeness.
