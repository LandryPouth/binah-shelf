# Tasks — Story 18-04

## Status: planned

Mode **STANDARD**, with a security pass. Nothing unmerged is needed, nor 18-01.

## Pre-Implementation

- [ ] Read `18-04-spec.md` (replaces the repository's spec), the plan, ORDER.md, the board `Vendeur-vitrine`
- [ ] `ai-flow harness preflight --story`; check that lock class 822 is still free

## Implementation

Tests first in each step.

- [ ] 1. `rating-rules` (pure) and `packages/shared/src/ratings.ts`
- [ ] 2. Migration, down file, migration test; `rating-writes.spec.ts`; the legal register
- [ ] 3. Rating an order, both sides: AC 1, 3, 4, 5, 8; the limit, the error codes, the boundaries
- [ ] 4. Reads: the shop's public ratings, the tags received: AC 2, 6, 7, 12
- [ ] 5. The shop's answer: AC 9; hiding: AC 10; the deletion hook: AC 11; `heavy pnpm run generate:api`
- [ ] 6. Web, reader: the order's block, the account's section
- [ ] 7. Web, shop: the parcel's block, `/seller/ratings`, the line on « Ma vitrine »
- [ ] 8. Web, public: the shop page's section, « Masquer »
- [ ] 9. The mutations of the Test Plan, noted in Result
- [ ] 10. Docs: architecture, business rules, register, privacy sentence, `docs/deployment.md`

## Validation

- [ ] Commands green via `heavy` (one verify at close)
- [ ] Browser, 390 and 1440, fr and en, through `binah-heavy binah-serve` and `cdt`: send, wait, published, refused phone number, 2 then 3 raters, answer, hide, empty states
- [ ] The migration renamed after the last merged one

## Human to-do

(none)

## Result

### Rollback Notes
