# Tasks — Story 15-03

## Status: planned

## Pre-Implementation

- [ ] Story 15-02 landed on `develop` (table `BookTitleAlias`, `/admin/titles`)
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 1 and 2), the research notes `~/dev/saas/research_notes/Titres de livres bilingues/`

## Implementation

- [ ] Build script (open sources only, by hand) and the reviewed `title-pairs.json` (100–300 entries)
- [ ] Schema test of the file (red first)
- [ ] Matcher and `attach` (title and author), dismissed memory
- [ ] `title-pairs:attach` script; attach on book creation
- [ ] `docs/product/data-sources.md`: Wikidata, BnF

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

- [ ] (before: deploy) Skim `apps/api/src/catalog/title-pairs/title-pairs.json` (each pair is a published title, not a translation) before the suggestions are validated in production
- [ ] (before: deploy) After deploying, run `pnpm --filter api title-pairs:attach` once on production, then validate the suggestions on `/admin/titles`

## Result
