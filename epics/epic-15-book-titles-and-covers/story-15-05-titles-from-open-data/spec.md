# Story 15-05 — Les titres trouvés dans les sources ouvertes

## User Value

A seller lists « Une vie de boy » with its ISBN. Without anyone typing it, the system finds in Open Library or Wikidata that this edition was published in English as « Houseboy », and a reader on `/fr` who types « houseboy » finds the book. No admin validates anything: only a link between **two precise editions** is written, and a wrong one is removed after the fact from the book page (15-03).

Split from 15-03 by the owner on 13/12: 15-03 ships the seller's field and the catalogue match first; this story adds the system as the third source.

## Requirements

### When a lookup runs

- When a `Book` gains an edition with a valid ISBN-13 (a create or an edit through 04-07's form), the edition is queued for a lookup. Nothing is called in the seller's request.
- A job, under the 14-04 cron lock, takes the queue:
  - Open Library: the edition by ISBN (`/isbn/{isbn}.json`), its `works`, the edition's `translation_of` / `translated_from`, and the work's other editions in another language that have their own ISBN-13 and their own title;
  - Wikidata: the edition by ISBN-13 (P212), its work (P629), and the work's other editions (P747) with a language (P407) and a title (P1476).
- Budget and identity:
  - Open Library shares 15-01's process budget (15 lookups a minute, of which the job takes half at most) and its User-Agent `BinahShelf/<version> (+<OPEN_LIBRARY_CONTACT>)`;
  - Wikidata: at most 1 request a second, same User-Agent;
  - without `OPEN_LIBRARY_CONTACT`, the job does nothing and logs once at start-up.
- Each edition is looked up once. The state is kept on `BookEdition`:
  - `titleLinksStatus` ∈ `FOUND`, `NONE`, `UNKNOWN` (budget spent, timeout, 5xx), and `titleLinksCheckedAt`;
  - `NONE` is looked up again after 30 days, `UNKNOWN` at the next run (past a second failure in a row, after 2^(failures − 1) minutes, at most a day), `FOUND` never.

### What is written

- **Sure** means: the link ties two precise editions, each with an id (an Open Library edition key or a Wikidata item), a language among the ISO 639-1 codes and a published title. A work's label alone, a title with no edition behind it, an edition with no language, or the same language as the book: nothing is written.
- A sure link becomes an alias through 15-03's `createAlias`:
  - source `OPEN_LIBRARY` or `WIKIDATA`, `sourceRef` the other edition's key or QID;
  - kind `TRANSLATION`;
  - published at once, full weight (15-03);
  - the 14-02 guard and `ALIAS_SAME_AS_TITLE` apply as for a seller's title;
  - a removed alias (15-03's tombstone) is never written again.
- Then 15-03's catalogue match runs as for any new alias: a catalogue `Book` in that language with the same normalised title and author is linked both ways.
- When both sources give the same title, one row: the first source to write it stays, the other is not added (no second row for one title in one language).
- Titles are copied as published, trimmed, at most 200 characters; never translated, never re-cased.

### Seller form

- The suggestions of 15-03 already list every live alias of the book, so the titles found here show there with no change to the form.

### Docs

- `docs/product/data-sources.md` (from 15-01) gains Wikidata (CC0, no attribution required, credited anyway) and Open Library's edition data for title links, with their rate limits.

## Acceptance Criteria

- [x] 1. Given « Une vie de boy » (fr) whose edition's ISBN, in the fake Open Library, is `translation_of`-linked to an edition « Houseboy » (en) with its own key and ISBN, when the job runs, then the alias « Houseboy » (en, `OPEN_LIBRARY`, `sourceRef` the key) is published with no validation, and « houseboy » on `/fr` finds the book with « Paru en anglais sous le titre *Houseboy* ».
- [x] 2. Given the fake Wikidata gives the edition's work with an English edition item that has P407 `en` and P1476 « The Little Prince », when the job runs for « Le Petit Prince », then the alias is written with source `WIKIDATA` and the item's QID.
- [x] 3. Given the fake answers only a work label in English, or an English edition with no language or no title, or an edition in the book's own language, then nothing is written and the edition is `NONE`.
- [x] 4. Given `OPEN_LIBRARY_CONTACT` unset, then no request leaves; given the budget spent, then the edition is `UNKNOWN` and is looked up at the next run; given `NONE` 29 days ago, then it is not looked up again, and 31 days ago it is.
- [x] 5. Given the admin removed « Houseboy » from that book (15-03), when the job runs again for another edition of the same book, then « Houseboy » is not written again.
- [x] 6. Given a catalogue book « Houseboy » (en) by Ferdinand Oyono, when the job writes the alias for « Une vie de boy », then the two books are linked both ways; given another author, then they are not.
- [x] 7. Given a seller creates a copy with a valid ISBN-13, then the request makes no outbound call (the fake adapter records none during the request) and the edition is queued.
- [x] 8. Given a title found in Open Library carries a phone number or a link, then it is not written (14-02 guard) and the edition is `NONE`.

## Edge Cases

- Two English editions of one French book with two titles (« The Stranger », « The Outsider »): two aliases, the second of kind `VARIANT`.
- An Open Library edition that points to a work with dozens of editions: the first 50 editions in Open Library's own order are read, and only those with their own ISBN-13 and language count; a translation further down the list is missed (accepted: a missed link costs nothing).
- A looked-up edition whose own title is not the book's (a wrong or borrowed ISBN), or that belongs to several works: nothing is written.
- A book with no ISBN: never looked up; its titles come from sellers and matches only (15-03).
- An edition whose ISBN is changed by its seller: the new ISBN is queued; aliases already written stay (they belong to the book).

## Out of Scope

- BnF (`data.bnf.fr`): a later idea, same port.
- Backfill of editions created before this story: a later idea, under the same budget.
- Any lookup by title, and any machine translation.
- The seeded pairs (15-04, last of all epics).
