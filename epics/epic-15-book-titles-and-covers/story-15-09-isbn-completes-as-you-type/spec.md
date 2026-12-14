# Story 15-09 — L'ISBN se complète en tapant

## User Value

A seller at the stall starts typing the ISBN on the back of a book. After a few digits, up to three books from the Binah catalogue that start with those digits appear under the field, their own shop's books first. One tap and the ISBN is complete and the sheet is filled and locked, as 15-07 does. Listing a book Binah already knows takes a few seconds. A wrong digit at the end is caught: « Vouliez-vous dire… » offers the catalogue's ISBN one typo away. Everything comes from the database; nothing is invented or looked up outside while typing. *(owner, 14/12/2026)*

## What exists today (repo-observed)

- Story 15-07 (stacked on 15-06): the ISBN is the first field of the studio's step 1; a complete valid ISBN calls `GET /v1/seller/editions/by-isbn`, which fills and locks the facts (`CATALOGUE`, `FOUND`, `NONE`, `UNKNOWN`).
- `GET /v1/seller/editions?q=` (`catalog/seller-editions.service.ts`, story 04-02): up to 10 catalogue editions; a full ISBN matches only its own edition (`e."isbn" = digits`), never a prefix.
- `BookEdition.isbn` holds a 13-digit ISBN (`@unique`, nullable). `Listing` has `storeId`, `editionId` and `status` (`DRAFT`, `PUBLISHED`, `WITHDRAWN`); sold copies stay as rows.
- `EditionCover` (15-01, 15-08) gives a cover by ISBN.
- Per-user limits live in `common/throttler/per-user-limits.ts` (story 14-03).

## Requirements

### The suggestions

- `GET /v1/seller/editions/isbn-prefix?digits=<typed>` (role seller, own shop, as 15-07's `by-isbn`).
  - `digits`: the typed ISBN with spaces and hyphens removed; 4 to 13 characters, digits only (an `X` allowed only as the 10th character). Anything else: 400 `ISBN_PREFIX_INVALID`.
  - It answers `{ suggestions: IsbnSuggestionDto[], typoOf: string | null }`, at most **3** suggestions: `editionId`, `isbn`, `title`, `author`, `publisher`, `publishedYear`, `coverUrl` (an `EditionCover` `FOUND` URL, else null), `ownShop` (true when the seller's shop has or had a copy).
  - Never a shop, a price, a copy count or anything about another shop.
- **Source: the catalogue only**: `BookEdition` rows with an ISBN, joined to their `Book`. Never `IsbnFacts` (an Open Library answer nobody published, owner rule 12 of 15-08: nothing enters the catalogue from a draft), never Open Library.
- **Matching:**
  - prefix on `BookEdition.isbn`;
  - when the typed digits do not start with `978` or `979` and are at most 9 characters, also `978` + the digits (a seller typing an old ISBN-10 finds its ISBN-13; the ISBN-10's check digit is never compared);
  - a complete valid ISBN-10 is converted to its ISBN-13 and matched exactly.
- **Order:** exact ISBN first; then editions the seller's shop has a copy of (any status, sold included); then the editions with the most copies on Binah (published, any shop); then the newest year; then the ISBN.
- **Too vague, nothing:** when more than 50 editions match and none is the shop's own, the answer is empty (`9782…` alone is every French book: three random books would only distract). The shop's own matches are always given.
- **Typo:** when the typed digits are a complete ISBN-13 (or ISBN-10) with a wrong check digit, `suggestions` holds the catalogue editions whose ISBN is **one typo away**: one digit changed, or two neighbouring digits swapped, and valid; same order, at most 3; `typoOf` is the typed ISBN.
- **Speed:** a `text_pattern_ops` index on `BookEdition.isbn` (migration with rollback); the query's statement timeout is the search's (`SEARCH_STATEMENT_TIMEOUT_MS`); the typo candidates (at most 9×13 + 12 ISBNs) are one `isbn = ANY(...)` query, never a scan.
- **Limit:** 120 requests a minute per user (one per keystroke while typing fast), in `per-user-limits.ts`; past it, 429 and the studio shows nothing.

### What the studio shows

- Under the ISBN field, from 4 digits typed, a list of at most 3 suggestions (shadcn `Command`/combobox pattern from `packages/ui`, `.glass` floating panel, the project's rules): cover thumbnail (or the placeholder), title as published, author, year · publisher, the ISBN with the typed part in bold. A badge « Déjà dans votre boutique » for `ownShop`.
- Requests wait 200 ms after the last keystroke; a slower answer to an older prefix is dropped (only the latest prefix is shown).
- Arrow keys move, Enter or a tap picks, Escape closes; the field keeps the focus (`aria-activedescendant`, `role="listbox"`).
- **Picking** sets the field to the suggestion's ISBN-13 and runs 15-07's lookup (the answer is `CATALOGUE`: the sheet fills and locks). A sheet already filled from another ISBN goes through 15-07's « Changer d'ISBN efface la fiche remplie » first.
- **Typo:** the list is headed « Vouliez-vous dire… » and the field shows today's `ISBN_INVALID` sentence under it; picking a suggestion replaces the typed ISBN.
- No suggestion, an error or a 429: nothing is shown and nothing blocks; typing a complete valid ISBN still runs 15-07's lookup.
- Once a complete valid ISBN is typed, the list closes and 15-07's lookup takes over (its own exact match comes first anyway).
- 390 px: the list fits under the field, never under the bottom bar or the keyboard edge (ScrollArea if needed); 1440 px: the field's width.
- Messages in fr and en; titles never translated.

## Acceptance Criteria

1. From 4 digits, the route gives at most 3 catalogue editions whose ISBN starts with the digits; fewer than 4 or a non-digit is 400 `ISBN_PREFIX_INVALID`.
2. Digits not starting with 978/979 also match `978` + digits (old ISBN-10); a complete valid ISBN-10 matches its ISBN-13.
3. Order: exact, then the shop's own editions (sold included), then the most copies on Binah, then the newest.
4. More than 50 matches and none of the shop's own: empty answer; the shop's own are always given.
5. A complete ISBN with a wrong check digit gives the catalogue ISBNs one typo away (one digit or a swap of two neighbours), `typoOf` set.
6. `IsbnFacts` and Open Library are never read; nothing about another shop is returned (test on the DTO keys).
7. A seller without a shop, or a non-seller, is refused as on `by-isbn`; 429 past 120 a minute.
8. The studio shows the list from 4 digits, waits 200 ms, drops stale answers, and works with keyboard and touch.
9. Picking fills and locks the sheet through 15-07's lookup; a filled sheet asks first.
10. The typo list is headed « Vouliez-vous dire… »; picking replaces the ISBN.
11. Errors and 429 show nothing and never block the studio.
12. Browser check (cdt) at 390 and 1440 px, fr and en, recorded in `## Result`.

## Edge Cases

- An edition with no ISBN is never suggested.
- Two editions of the same work: both may appear (they are different ISBNs).
- The seller's shop sold its only copy a year ago: still « Déjà dans votre boutique ».
- `X` as the 10th character of an ISBN-10: accepted; as anything else: 400.
- A pasted ISBN with spaces: cleaned like a typed one.

## Questions

- None: the owner accepted the proposal on 14/12 (own shop first, nothing when too vague, typo fix; the barcode scan is story 15-10).

## Out of Scope

- The camera barcode scan (story 15-10).
- Suggestions from `IsbnFacts` or any outside source.
- Suggestions by title in the ISBN field (the title field keeps 04-02's suggestions).
