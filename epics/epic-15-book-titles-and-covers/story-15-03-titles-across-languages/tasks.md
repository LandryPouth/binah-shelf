# Tasks — Story 15-03

## Status: planned

## Pre-Implementation

- [ ] Epic 12 landed on `develop`; if 15-01 has landed, merge `develop` first (shared `search.service.ts`, `book-card.tsx`, `book-fields.tsx`, Open Library budget)
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 1 and 6)

## Implementation

- [ ] Migration `book_title_alias` (aliases, claims, tombstone) with rollback and its test
- [ ] Alias service: create with checks, claims, title-and-author match, withdrawal cleanup (red tests first)
- [ ] Search and suggest: alias match, weights by source, locale rank (red tests first)
- [ ] Seller field and suggestions in the listing form and « Mes livres »
- [ ] Lookup job (Open Library, Wikidata) behind a port, sure links only, under the 14-04 lock
- [ ] `matchedAlias` on cards, the book page line, link and admin « Retirer ce titre », JSON-LD `alternateName`
- [ ] Messages fr/en, language names, `docs/product/data-sources.md` (Wikidata)

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

## Result
