# Tasks — Story 15-04

## Status: planned

## Pre-Implementation

- [ ] Every other epic landed on `develop` (this story runs last); story 15-03 landed (table `BookTitleAlias`, tombstone)
- [ ] Read `spec.md`, `plan.md`, the epic index (owner decisions 1, 2 and 8), the research notes `~/dev/saas/research_notes/Titres de livres bilingues/`

## Implementation

- [ ] Build script (open sources only, by hand) and the reviewed `title-pairs.json` (100–300 entries)
- [ ] Schema test of the file (red first)
- [ ] Matcher and `attach` (title and author), removed aliases never recreated
- [ ] `title-pairs:attach` script; attach on book creation
- [ ] `docs/product/data-sources.md`: Wikidata, BnF

## Validation

- [ ] Commands of `plan.md` green, through `binah-heavy ai-flow verify --story`

## Human to-do

- [ ] (before: deploy) After deploying, run `pnpm --filter api title-pairs:attach` once on production (the run does it on preview)

## Result
