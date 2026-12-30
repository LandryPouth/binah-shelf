# Story 15-11 — Un livre, un seul résultat

## User Value

A reader who searches « deep work » sees one book, not two with the same title and author. The result says how many shops sell it, from what price, and in which languages. On its page they see every copy, in French and in English, each with its language, and can keep only one language. What they put in the cart is the exact copy they chose.

## Source

- Owner, 30/12/2026: searching « deep work » shows two results with one title and one author; they want one result with its three copies.
- Cause *(repo-observed)*: a `Book` is a work **as printed in one language** (15-03, `plan.md`, first decision). « Deep Work » is two rows, `deep-work-newport-en` and `deep-work-newport-fr`. Dev data has four more such pairs: Nudge, Antifragile, Steve Jobs, Marketing Management.

### What the dev data really gives for « deep work »

Read on 30/12/2026. The three copies are in **two** shops, because Kiosque Ngoa-Ekellé sells both languages:

| Copy | Shop | Price |
|---|---|---|
| English | Kiosque Ngoa-Ekellé | 3 000 FCFA |
| French | Kiosque Ngoa-Ekellé | 6 000 FCFA |
| French | Le Comptoir de l'Entrepreneur | 8 500 FCFA |

(L'Atelier du Livre's English copy is withdrawn.) The owner's card says « 3 shops » in criterion 1 and « a shop selling both languages counts once » in criterion 4. The two cannot both hold on this data. Criterion 4 is the rule, so the result reads **« 2 boutiques · dès 3 000 FCFA »**, and the page lists **3 copies**.

## Words used here

- **Printing**: a `Book` row, one language of a book.
- **Work**: the printings that are the same book. Most works have one printing.

## Requirements

### Which printings are one work

- Two printings are one work when their **title and author are the same** once compared like this:
  - title: `binah_normalise` (accents, case, apostrophes), ends trimmed, spaces collapsed. A subtitle is part of the title.
  - author: the same, then `.` `,` `;` `-` read as spaces, and the words put in alphabetical order. « Newport, Cal » is « Cal Newport ».
- Language plays no part: French with English, two printings in one language, or a printing whose language is unknown.
- **Never grouped**:
  - the same title by another author, however close (« Traction » by Gabriel Weinberg and by Gino Wickman);
  - an author with an initial, a first name or a co-author more or less (« Richard Thaler » / « Richard H. Thaler »). Two results are better than a wrong one;
  - an author that names nobody: empty, « collectif », « collective », « anonyme », « anonymous », « divers », « various », « various authors », « inconnu », « unknown ». Each such printing stays alone.
- The database keeps the group up to date in the transaction of every write. Nobody validates anything.
- No printing is merged, moved or deleted. Each keeps its row, its address, its editions and its copies.
- When a title or an author is corrected (the owner's « Fiche à corriger »), the printing leaves its work and joins the one it now matches, at once. If nothing matches, it stands alone.

### Search, live search and their counts

- One result per work, found when **any** of its printings matches (title, author, publisher, ISBN, or an other title of 15-03).
- The result counts every copy in stock of the work, in every language: distinct shops, lowest price, cover of the cheapest copy that has one (15-01's rule).
- The title, author and address shown are those of the printing in the language filtered on, else in the page's language, else of the oldest printing.
- « Paru en anglais sous le titre … » shows only when no printing of the work matched as well by its own text.
- Languages line: when the counted copies are in two languages or more, the card and the live search row say them, the page's language first: « Français, anglais » / « English, French ».
- Every number counts a work once: the results' total, « Voir les N livres », the pages, the author rows and every filter's count. A shop counts once per work.
- Page after page and « Voir plus » show each work once, in every sort order.

### Filters

- **Language**: a work passes if it has a copy in that language, and then only those copies count: price, shops, cover, languages line.
- The language counts: a work counts once under each language it can be bought in. A copy with no known language counts under none.
- City, condition, price, shop: as today, over the work's copies. Combined with the language, one copy must pass them all.
- **Rayon**: a work has one, that of its oldest printing that has one.
- A card opened from a search filtered on a language opens the page on that language (`?language=fr`).
- A shop's own page (« Le rayon ») keeps one card per copy, unchanged.

### Book page

- Any printing's address shows the whole work: every offer of every printing, cheapest first (rule P5).
- Title, author and summary come from the printing in the page's language, else from the oldest printing. If that printing has no summary, another printing's is used, translated as 12-06 does.
- When the offers are in several languages, or some have no known language:
  - each row shows its language under the shop's place, and so does « L'exemplaire »;
  - above the list, one choice per language with its number of copies, and « Toutes les langues ». It is a link that changes `?language=`, so it can be shared and works with the back button;
  - with one language chosen, the list, « N boutiques · min – max » and the phone's bar speak of those copies only.
- With one language only: no choice, no language on the rows; the tag under the breadcrumb says it, as today.
- `?listing=` still marks its copy. If that copy is not in the language asked, the language is ignored and all copies show.
- An unknown `?language=`, or one with no copy here, is ignored.
- « Dernier exemplaire » is said per shop **and language**.
- « Du même rayon » never shows a printing of the book on the page.
- Every other title of every printing shows once; « Retirer ce titre » works as before.

### Addresses

- Every old address answers 200 with the whole work, `?listing=` included. No redirect.
- Canonical address per interface language: the printing in that language, else the oldest one. In stock or not, so it does not move with the stock.
- `hreflang` `fr` and `en` name each language's canonical address; `x-default` is the French one.

### Sellers

- A copy joins a printing **of its own language**. Today a seller who lists « Deep Work » in French, when Binah has only the English one, is silently put on the English book; the page would then call the copy English.
- The rules, when no ISBN Binah knows decides (an ISBN still wins, 15-07):

| The seller gives | Binah has, for this title and author | The copy joins |
|---|---|---|
| French | a French printing | that one |
| French | no French one, one with no language | that one, which becomes French (as today) |
| French | only an English one | a new French printing |
| no language | one printing | that one (as today) |
| no language | several | the one with no language, created if needed: never a guess |

- A suggestion tapped then changed to another language no longer counts as « unchanged ».
- Changing a copy already listed (price, publisher…) never moves it to the other language's printing. Changing its language follows today's rules: alone on its printing, the printing changes language; shared, 409 `BOOK_SHARED`.
- « Fiche à corriger »: correcting a title or an author to those of a printing in **another** language is now allowed (it is the same work). In the same language, or when either language is unknown, still 409 `FACTS_SAME_AS_OTHER_BOOK`.
- « Autres prix » in « Mes livres » still compares copies of the same printing: a French copy with French ones.

### Requests

- A request names a printing, picked from the live search, which now shows the work. Any copy of the **work** answers it: a shop's « Je l'ai », the « found » sweep, its offers and its price.

## Acceptance Criteria

The owner's card numbers are kept. Criterion 7 is story 15-12's.

- [ ] 1. Given « Deep Work » in English (one shop, 3 000) and in French (the same shop at 6 000, another at 8 500), when a reader searches « deep work » on `/fr`, then one result shows « 2 boutiques », « dès 3 000 FCFA », « Français, anglais »; with three different shops, « 3 boutiques ». On `/en`, « English, French ».
- [ ] 2. Given that search, then the live search says one book, the results page's total is 1, and the author row counts 1; given 30 works of which 10 have two printings, then the total is 30, every work appears once by page and by cursor in every sort, and the last page is not empty.
- [ ] 3. Given the page of either printing, then all three copies are listed, cheapest first, each with its language; when the reader picks « Français », then only the two French copies, « 2 boutiques » and 6 000 – 8 500 remain, and the address carries `?language=fr`; « Toutes les langues » brings the three back.
- [ ] 4. Given a shop selling the book in both languages, then it counts once on the card, in the live search, in the shop filter's count, in the city's count and in the page's header.
- [ ] 5. Given the filter « Français », then the result says 2 shops from 6 000; « Anglais », 1 shop at 3 000; with « Anglais » and a condition only the French copies have, then no result. The answer is the same from the stock summary and from the copies, for every filter and sort.
- [ ] 6. Given « Traction » by two authors, then two results; given two « Mathématiques » by « Collectif », one per language, then two results; given « Newport, Cal », then grouped with « Cal Newport ».
- [ ] 8. Given the French copy added from the grouped page, then the cart, the order's snapshot (ISBN, edition, price), the stock taken and the seller's order are that copy's; given a seller listing the French one when only the English exists, then a French printing is created and grouped, and the English one is unchanged; given a French copy without ISBN whose price is edited, then it stays on the French printing.
- [ ] 9. Given `/books/deep-work-newport-en` and `/books/deep-work-newport-fr`, with or without `?listing=`, in `/fr` and `/en`, then 200 with the whole work and the marked copy; the canonical is the French printing's on `/fr`, the English one's on `/en`.
- [ ] 10. Browser check at 390 px and 1440 px, on `/fr` and `/en`: live search, results, language filter, book page, language choice, a copy added to the cart.
- [ ] 11. Given a title corrected, a printing deleted, or two shops creating the two printings at the same instant, then each work's group and its summary equal their recomputation.
- [ ] 12. Given a request linked to the English printing, when a shop publishes a French copy for it, then the request is answered and found.

## Edge Cases

- A printing with no copy in stock: no effect on the count or the languages line; its address still answers and it can still be the canonical one.
- Nothing left in any language: « Plus aucune boutique ne l'a », no language choice.
- All copies without a known language: no choice, no line. Known and unknown together: « Langue non précisée » is one of the choices (`?language=unknown`); the card's line names the known languages only.
- Three printings, or two in the same language: one work; the oldest in the page's language gives the title and address.
- The oldest printing is deleted (its last copy moved away): the others stay together, and nothing visible changes.
- A page's cursor made before a deployment: continues without an error; a work may be seen twice on that one list.
- An other title of 15-03 links « Une vie de boy » and « Houseboy »: still two results and a link between the pages, until 15-12.

## UX

- Boards: `Recherche`, `Recherche-resultats-mobile`, `Livre`, `Livre-mobile`; the live search. No new screen.
- Existing styles: the card's secondary line, the header's tags, `focusRing`. Each choice is at least 44 px high. At 390 px the choices wrap; nothing scrolls sideways.
- The chosen language is marked with `aria-current="true"`.

| Where | French | English |
|---|---|---|
| card and live search | Français, anglais | English, French |
| read before it by a screen reader | Langues : | Languages: |
| the choice's name | Langue des exemplaires | Language of the copies |
| no filter | Toutes les langues | All languages |
| one language | Français · 2 | French · 2 |
| its full name for a screen reader | Français, 2 exemplaires | French, 2 copies |
| no language known | Langue non précisée | Language not given |
| in « L'exemplaire » | Langue | Language |

## Out of Scope

- Story 15-12, right after this one: titles that change with the language (criterion 7); the home, the idle search shelves, « Du même rayon » (between other books), « Pour vous »; the sitemap; the language written on the cart, shelf and order lines; the cover in the page's language.
- Merging printings, a page to manage works, any daily work for the admin.
- Machine-translated titles.
- Grouping on a likeness of titles or authors.
