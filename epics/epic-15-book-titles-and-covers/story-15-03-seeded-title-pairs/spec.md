# Story 15-03 — 100 à 300 paires de titres, prises aux sources ouvertes

## User Value

From launch, the books readers most often look for in the other language are already linked: Cameroonian and African literature, school set texts, the classics. Examples: « Une vie de boy » / « Houseboy », « Le vieux nègre et la médaille » / « The Old Man and the Medal », « Things Fall Apart » / « Le monde s'effondre », « Le Petit Prince » / « The Little Prince ». Each pair comes from an open source the platform may reuse. The owner checks each one before it counts.

## Requirements

### The list, a file committed in the repo

- File `apps/api/src/catalog/title-pairs/title-pairs.json`, 100 to 300 entries. Each entry has:
  - `original: { title, language, author }`;
  - `translations: [{ title, language, kind }]`;
  - `sources: [{ source, ref, licence, retrievedAt }]`;
  - an optional `note`.
- Sources allowed:
  - Open Library (`OPEN_LIBRARY`, licence « no rights claimed », edition or work URL);
  - Wikidata (`WIKIDATA`, CC0, Q-id);
  - BnF (`BNF`, Licence Ouverte, ark).
  - Never ISBNdb, Google Books, Amazon, WorldCat, Electre or Babelio; a test fails on any other source value.
- A pair enters the list only when the translated title is the **published** title: an edition in that language exists at Open Library, or Wikidata's label is backed by an edition. A title with no known translation has no entry (« Ville cruelle », for instance).
- How the list is built:
  - a script `apps/api/scripts/title-pairs/build.ts`, run **by hand**, never in CI or tests;
  - it reads Open Library (≤ 3 requests a second, User-Agent with `OPEN_LIBRARY_CONTACT`) and Wikidata's SPARQL endpoint, starting from a seed list of works written in the script (authors and titles);
  - it writes the file, sorted, with each source's reference and retrieval date;
  - a person reads the result before it is committed. The implementer commits the file they reviewed, and the owner skims it (Human to-do).
- `docs/product/data-sources.md` (created by 15-01, or by this story if it lands first) gains Wikidata and BnF with their licence and attribution duty.

### The import

- An idempotent importer, `TitlePairs.attach(book)`.
  - For a `Book` whose normalised title **and** author both match an entry (the original or a translation), it creates the entry's other titles as `BookTitleAlias` rows: `verified = false`, `source` and `sourceRef` from the entry, `kind` from the entry.
  - If the other title is also a `Book` of the catalogue (same normalised title and author), it sets `linkedBookId` both ways.
  - Existing rows are left as they are: it never re-suggests a removed one (a removed suggestion is remembered by `(bookId, language, searchTitle)` in a small `TitleAliasDismissed` table, or by a `dismissedAt` on the row; the plan chooses).
- It runs in three places:
  - once over the whole catalogue, through a script `pnpm --filter api title-pairs:attach`, idempotent, run per environment (Human to-do);
  - for each new `Book` created by a seller or an admin (04-04 / 04-07 create path), in the same transaction;
  - never at read time.
- The admin validates on `/admin/titles` (15-02): the suggestions appear there with their source links.

## Acceptance Criteria

- [ ] Given the committed file, when the list's test runs, then it holds 100 to 300 entries, each with at least one source among `OPEN_LIBRARY`, `WIKIDATA` and `BNF`, each with a licence and a reference, with no duplicate pair, and no source outside the three.
- [ ] Given the catalogue holds « Une vie de boy » by Ferdinand Oyono, when `title-pairs:attach` runs, then the book has an unverified alias « Houseboy » (en, `TRANSLATION`, source and reference from the file); when it runs again, nothing changes.
- [ ] Given « Une vie de boy » and « Houseboy » both in the catalogue, when attached, then each has the other's title as alias with `linkedBookId` set both ways.
- [ ] Given a book « Une vie de boy » by another author, then nothing is attached (the author must match).
- [ ] Given a seller creates the book « Le Petit Prince » by Antoine de Saint-Exupéry, then in the same transaction it gets the unverified alias « The Little Prince »; a search for « little prince » does not find it until the admin validates it on `/admin/titles`.
- [ ] Given the admin removed a suggestion, when the import runs again, then it is not created again.

## Edge Cases

- Several English titles (« The Stranger » / « The Outsider »): two translations in the entry, the second with kind `VARIANT`.
- An author written differently (« Mongo Beti » / « Eza Boto », a pen name; accents): matching is on the normalised author. Pen names are listed in the entry's `original.author` as an array when known.
- A title in the catalogue with a subtitle or a different capitalisation: normalised equality only, no fuzzy match at import (a wrong suggestion costs the admin a click, a missed one costs nothing).

## UX

No new screen: `/admin/titles` (15-02) shows the suggestions with their source links.

## Out of Scope

- Suggestions at listing time from the ISBN.
- Monthly Open Library dumps.
- `wikidataQid` on `Book`.
- Automatic verification.
