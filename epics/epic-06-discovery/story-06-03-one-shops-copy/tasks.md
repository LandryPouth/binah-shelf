# Tasks — Story 06-03

## Status

in-progress

## Pre-Implementation

- [x] Read `RULES.md`, this story's `spec.md` and `plan.md`, boards Livre, Livre-mobile, Livre-exemplaire-mobile
- [x] Confirm the two assumptions (purchase bar, alerts and requests) with the human — confirmed 01/12/2026

## Implementation

- [x] Failing unit test of the P5 rule, then the rule
- [x] `GET /v1/books/{slug}?listing=` with the reference fields, P5 fields and `sameRayon`; OpenAPI regenerated
- [x] Book page: copy, condition explanation, details, last-copy line, sold-out state, rail, mobile drawers, canonical address

## Validation

- [ ] Commands of `plan.md` green
- [x] `cdt` at 390 px and 1440 px

## Human to-do

## Result

- API: rule P5 as pure functions (`apps/api/src/catalog/book-page.ts`, unit-tested: quantities 0, 1, 2+, same-shop copies, cap at 5, default copy); `GET /v1/books/{slug}?listing=` returns the reference fields, the copy shown (`listing.id`, shop with city, photo), `lastCopy`, `otherShopsCount` only for a last copy, `otherCopies` only for a sold-out copy, and `sameRayon`. The copies are read through the catalog seam (`bookCopies`).
- Web: `/books/[slug]` per boards Livre / Livre-mobile; canonical address by server redirect; mobile rows open drawers of the shared Overlay; no cart button, no alerts or requests (decisions of 01/12/2026); no shelf heart (06-06), its spot left free.
- Tests: `apps/api/src/catalog/book-page.spec.ts`, `apps/api/test/books.e2e-spec.ts` (extended), `apps/web/__tests__/book-page.test.tsx` (rewritten), `apps/web/__tests__/books-client.test.ts`.
- `cdt` (dev DB clone `binah_e0603`, web 3109, API 4109): 1440 and 390 on `une-vie-de-boy` (no `listing`: redirected to Feuillets' last copy, « Si celui-ci part, 2 autres boutiques l'ont »; L'Escale sold out: struck price, « L'Escale n'en a plus. », three other shops cheapest first) and `perpetue` (empty state). The « L'exemplaire » drawer opens as a bottom drawer at 390. No console error. Two fixes from it: the details are hairline rows (a tile with one fact left an empty grey block), and the phone's cover stand is 5:4 so the title shows sooner.
- Remaining gaps with the boards, by decision or for lack of data: no cart button, no « Me prévenir » / « Demander ce livre », no « Voir la vitrine », no rating, hours, delivery or photo count; the phone has the shell's top bar and tab bar instead of the board's back and share buttons; the price bar floats above the tab bar.
- Review round 1 (1 P2, 5 P3), all fixed: P5 counted per shop (`sameShopCopy` added; unit and e2e cases); the rail cached 60 s per rayon and time-limited (e2e: one read for two books, a stopped read leaves the rail out); « Librairie · » dropped; short « Résumé » row value; unused `headingLevel` removed; the canonical redirect keeps other parameters.

- cdt round 1 (390, clone): a sold-out « Bon état » copy at Page 237 beside its « Neuf » one shows « Cet exemplaire est épuisé. » and the link to the Neuf copy at 4 500 F, no other shop; no console error.
- Review round 2 (targeted; 1 P2, 4 P3), all fixed: the stock line says « Dernier exemplaire » only with `lastCopy` (« 1 en stock » otherwise); a failed or stopped rail is left out (logged, page 200) and not read again for 10 s; `teaser` ignores initials and titles and is never empty; the e2e reset uses `HOME_MAX_AGE_S`.

### Rollback Notes

Revert the commit; no schema change, no migration. Files: `apps/api/src/catalog/{book-page,book-page.dto,store-summary.dto,books.service,books.controller,in-stock-copies,home.service,search.dto}.ts`, `apps/web/app/(reader)/books/[slug]/*`, `apps/web/lib/books.ts`, `apps/web/messages/fr.json`, the regenerated OpenAPI files.
