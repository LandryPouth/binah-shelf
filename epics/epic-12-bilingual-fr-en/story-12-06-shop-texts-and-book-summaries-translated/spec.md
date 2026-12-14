# Story 12-06 — Shop texts and book summaries, translated

## User Value

An English reader on a Douala shop's storefront reads its tagline and « À propos » in English, and the summary of « Les Impatientes » on its book page, each labelled and one tap from the original. A seller who writes in English is read in English by French readers too. The seller's own forms always show what they wrote.

**Must land first:** story 12-04.

## Requirements

- R1 — Migration: `Store.textLang` (for `tagline` and `about`) and `Book.summaryLang`, `fr` | `en`, nullable. `shops` writes `textLang` when the owner edits the tagline or « À propos » (onboarding 03-03, storefront 03-07), from their `User.locale` (else the page's locale); `catalog` writes `summaryLang` when a summary is written (sell form 04-07), from the writer's locale. Seed rows: `fr`.
- R2 — Reads: `shops`' public storefront (`GET /v1/stores/{slug}`) and the shops list (`GET /v1/stores`: tagline only) and `catalog`'s book page (`summary`) return `Localized` fields for the reader's locale through `translation/public`. The shops list uses `cacheOnly` (only what the memory holds; a miss returns the original and does not call the provider) so a list never waits on DeepL.
- R3 — Owner-facing reads (`/v1/seller/store`, the admin guichet's application, the sell form's summary) never go through the module.
- R4 — Web: `components/stores/store-page.tsx`, `components/stores/*` list row, the book page's summary block (`book-sheets.tsx` or its summary part) render `<TranslatedText>`; one label per block.
- R5 — Each read is under 12-05's switch, budgets and masking (nothing new to build).

## Acceptance Criteria

- [~] Given a shop with `textLang = fr` and an « À propos », When `/en/stores/<slug>` is rendered with the fake provider, Then the tagline and « À propos » show translated, each with its label and `lang="en"`, and each toggles to its original with `lang="fr"`. — `[~]` proven by e2e and web tests; browser check of shop texts pending (no dev shop has a tagline or « À propos »): the orchestrator does it on the dev database after the merge.
- [~] Given `/en/stores` with a shop whose tagline is not in the memory, When the list renders, Then the original shows without label and the provider is not called; once its storefront has been read in English, the list shows the translation. — `[~]` proven by e2e and web tests; browser check of shop texts pending (no dev shop has a tagline or « À propos »): the orchestrator does it on the dev database after the merge.
- [x] Given a book whose summary has `summaryLang = fr`, When `/en/books/<slug>` is read, Then the summary shows translated with its label.
- [~] Given a seller with `locale = en` who writes « About » in English on `/en/seller` « Ma vitrine », When a French reader opens `/fr/stores/<slug>`, Then the French translation shows with « Traduit automatiquement · Voir l'original », and the seller's form still shows their English text. — `[~]` proven by e2e and web tests; browser check of shop texts pending (no dev shop has a tagline or « À propos »): the orchestrator does it on the dev database after the merge.
- [x] Given the switch off, When any of these pages is read, Then the originals show without label.
- [x] Given the seed, When migrated, Then every seeded store and every seeded book with a summary has `fr` (a book without a summary keeps `summaryLang` null: `CHECK Book_summaryLang_with_summary`).

## Edge Cases

- A tagline of a few words (« Livres d'occasion à Bastos »): translated like any text; a proper name alone is short-circuited by the provider's detected language (`same-language`).
- A shop that edits its « À propos »: the new hash misses the memory; the old entry is no longer read.
- Book summaries are shared references (several shops sell the same book): one text, one memory entry per target.

## Out of Scope

- Search cards (titles are never translated); requests and ideas (Plus tard); translation on write (Plus tard).
