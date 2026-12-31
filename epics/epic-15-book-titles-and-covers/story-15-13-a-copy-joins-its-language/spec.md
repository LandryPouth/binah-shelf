# Story 15-13 — Chaque exemplaire dans sa langue

## User Value

A seller who lists « Deep Work » in French gets a French copy, not one the site calls English, and can correct a wrong language. A reader on the page of a book sold in two languages picks theirs and sees only those copies.

## Source

- Owner, 30/12/2026: one book, one result, with its languages and a choice of language on the page (15-11's card, criteria 3 and 8).
- Split from 15-11 on 30/12/2026 after its SPEC review (P1-2, P1-3, P2-1, P2-5). Starts once 15-11 is merged: it uses its `workKey`, `workId` and `lockWorks`.
- Today *(repo-observed)*: `workOf` (`catalog/book-resolution.ts`) takes the oldest book with that title and author, whatever its language. A French copy typed when only the English book exists is put on the English one, silently.

## Words used here

As in 15-11: a **printing** is one `Book` row, a title in one language; a **work** is the printings that are one book.

## Behaviour

### Which printing a copy joins

- **Same book?** Resolution compares as the group does (15-11, « Which printings are one work »): « Newport, Cal » finds « Cal Newport ». When the author names nobody (« Collectif », empty key), it compares the exact normalised title and author, as today: a second « Mathématiques » by « Collectif » joins the first, it never makes a new one.
- **Then the language**, in both cases:

| The seller gives | Binah has, for this title and author | The copy joins |
|---|---|---|
| French | a French printing | the oldest French one |
| French | no French one, one with no language | that one, which becomes French (as today) |
| French | only other languages | a new French printing |
| no language | one printing | that one (as today) |
| no language | several | the oldest with no language, created if needed: never a guess |

- **An ISBN still wins** (15-07): an ISBN Binah knows puts the copy on its printing, whatever the language typed.
- A suggestion tapped, then changed to another language, no longer counts as « unchanged ».

### Changing a copy already listed

- Same title, author and language: it stays on its printing (price, publisher, year…). It never slips to another language's printing.
- **Another language: the copy moves** to the work's printing of that language, by the table above. The other shops' copies and the printing left do not change. No more refusal.
  - Its shop made the printing, no other copy is on it and no printing with this title is in the new language (a work may hold two titles, story 15-12): the printing itself changes language, and keeps its address (as today).
- **Its ISBN names a printing**: the language is that of the ISBN.
  - Alone on a printing its shop typed: the printing changes language (as today).
  - Shared: 409 `BOOK_SHARED` on the language (as today). The way is « Signaler une erreur ».
  - Facts given by a source or by the owner: kept, without a word (as today, 15-07).
- **Rayon**: unchanged. Shared, another rayon is 409 `BOOK_SHARED`.
- A copy held in a checkout does not change printing: 409, as today.

### A printing left without copies

- When its last copy moves away or is deleted, a printing made by a shop **stays** while another printing of its work has a copy (on sale or not) or is the catalogue's. Its address still shows the whole work, its request links and its views stay. Only its emptied edition goes.
- When the last copy of the **whole work** goes, every printing made by a shop goes, as today for a single one.
- The catalogue's own printings always stay.

### « Fiche à corriger »

- Correcting a title or an author to those of a printing in **another** known language is allowed: it is the same work. In the same language, or when either is unknown, still 409 `FACTS_SAME_AS_OTHER_BOOK`.

### Book page: the choice of language

- When the offers are in several languages, or some have no known language: above the list, one choice per language with its number of copies, the page's language first, unknown last, and « Toutes les langues ». It is a link that changes `?language=`, so the address can be shared. It **replaces** the address: the back button leaves the page, it does not undo the choice.
- With one language chosen, the list, « N boutiques · min – max » and the phone's bar speak of those copies only. Title, summary, header picture, editions and canonical address do not change.
- `?listing=` still marks its copy. If that copy is not in the language asked, the language is ignored and all copies show.
- An unknown `?language=`, a repeated one, or one with no copy here, is ignored.
- A result opened from a search filtered on a language opens the page on that language.
- One language only: no choice.

### Not changed

- « Autres prix » in « Mes livres » compares copies of one edition: a French copy with French ones.
- No queue, no validation, no page for the admin. No machine-translated title.

## Acceptance Criteria

- [x] 1. Given « Mathématiques » by « Collectif » in French sold by one shop, when a second shop types the same in French, then its copy joins that book and the search shows one result; when a third types it in English, then an English printing is made, and there are two results.
- [x] 2. Given only the English « Deep Work » by « Cal Newport », when a seller lists it in French as « Newport, Cal », then a French printing is made and grouped, the search still shows one result, now « Français, anglais », and the English printing is unchanged; when another shop lists the French one, then it joins that French printing. Each line of the table holds.
- [x] 3. Given a French copy put on the English printing that another shop shares, when its seller changes the language to French, then the copy is on the French printing, made if needed, the page says « Français » on its row, the other shop's copy still says « Anglais », and the answer is 200. Given the same change with the ISBN of the English printing, then 409 `BOOK_SHARED` on the language and nothing is written. Given another rayon on a shared printing, then 409 on the rayon.
- [x] 4. Given the only French copy moved or deleted while the English printing has a copy, then the French address still answers 200 with the whole book and stays the canonical one on `/fr`; given the last copy of the whole book deleted, then the printings made by shops are gone.
- [x] 5. Given a French copy without ISBN whose price, publisher or year is edited, then it stays on the French printing.
- [x] 6. Given two shops listing the first French copy at the same instant, twenty rounds, then one French printing, both copies on it, no 500; given, at the same instant, a copy whose language is corrected and another shop's copy joining the printing it leaves, then no 500, no copy lost, and the summaries equal their recomputation.
- [x] 7. Given « Fiche à corriger », when the owner corrects a French sheet to the title and author of an English one, then 200 and one result; to those of another French sheet, then 409.
- [x] 8. Given the page of « Deep Work », when the reader picks « Français », then only the two French copies, « 2 boutiques » and 6 000 – 8 500 remain, and the address carries `?language=fr`; « Toutes les langues » brings the three back; a result opened under the filter « Français » opens there.
- [x] 9. Browser check at 390 px and 1440 px, on `/fr` and `/en`: the choice of language, a filtered result opened, a copy listed then its language corrected in the studio.

## Edge Cases

- A copy with no language, edited to French while a French printing exists: it moves there.
- A shared printing with no language, one shop types French, no French printing: the printing becomes French for all, as today.
- Title and language changed together: the table, on the new title.
- Several printings in the language asked: the oldest, except the copy's own, where it stays.
- A new French printing may get an address like `deep-work-2`. It is the canonical one on `/fr`.
- Known and unknown languages together: « Langue non précisée » is one of the choices (`?language=unknown`).

## UX

- Boards: `Livre`, `Livre-mobile`. No new screen. The studio is unchanged: its language field already exists.
- Each choice is at least 44 px high. At 390 px the choices wrap; nothing scrolls sideways. The chosen one has `aria-current="true"`.
- Numbers for screen readers have a singular and a plural.

| Where | French | English |
|---|---|---|
| the choice's name | Langue des exemplaires | Language of the copies |
| no filter | Toutes les langues | All languages |
| one language | Français · 2 | French · 2 |
| its full name for a screen reader | Français, 1 exemplaire / 2 exemplaires | French, 1 copy / 2 copies |
| no language known | Langue non précisée | Language not given |

## Out of Scope

- 15-12: titles that change with the language, the other surfaces.
- Moving by itself a copy already mislabelled: nothing says which ones are. Its seller corrects it.
