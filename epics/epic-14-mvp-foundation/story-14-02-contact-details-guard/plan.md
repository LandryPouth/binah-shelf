# Plan — Story 14-02

## Implementation Context

Bethl sources: `apps/api/src/common/text-guard/{text-guard,text-guard.cases}.ts`, `text-guard.spec.ts`; `apps/web/lib/plain-text-guard.ts`.

Binah targets: `apps/api/src/common/text-guard/*`, `apps/api/src/common/validation/*` (decorator), `apps/api/src/listings/seller-listings.dto.ts`, `apps/api/src/shops/storefront.dto.ts`, `apps/api/src/common/errors/api-error.ts` (codes), `packages/shared/src/text-guard-cases.ts` (if shared), `apps/web/lib/plain-text-guard.ts`, the seller listing and storefront form components, `apps/web/messages/{fr,en}.json` (`contactGuard`), regenerated OpenAPI.

Execution mode: `STRICT` (refuses seller input: a false positive blocks an honest seller). Scout pre-step: no.

## Decisions

- **The API decides, the web warns**, as in bethl.
- **ISBN, edition years, page counts and prices are allowed**: books are described with numbers; each gets a case.
- **`address` and `district` are not guarded**: a street address legitimately carries numbers.
- **Two copies of the rule, one case list** (implementation): the API's `common/text-guard/text-guard.ts` decides and the web's `lib/plain-text-guard.ts` warns; the API build does not compile `packages/shared` (see `text.ts`), so the rule is copied as bethl does, and only the cases live in `packages/shared/src/text-guard-cases.ts` (`TEXT_GUARD_CASES`), run by both suites.
- **`@PlainText({ multiline })` takes no `max`** (deviation from the spec's `@PlainText(max, …)`): each field already has its length rule (`@ListingText`, `@CharLength`), counted like the database; the guard says only contact details. One class-validator rule per reason, named `TEXT_CONTAINS_PHONE|LINK|EMAIL|HTML`, so the 400's `details[].rules` carries the code (the error envelope is unchanged).
- **Binah additions to bethl's rule**: an ISBN-13 (978/979, hyphens or spaces) or ISBN-10 (hyphens, X allowed) with a **valid check digit** becomes a word before the phone scan (a wrong check digit is still a phone); a comma followed by a space ends a run of digits (« Tome 12, 2019, 352 pages » was 9 digits); opening hours « 08.00-19.00 » are not a phone. A random 10-digit number passes the ISBN-10 check 1 time in 11: accepted, Cameroon numbers have 9 digits (12 with 237, caught by the prefix).
- **The application's tagline is guarded too** (beyond the spec's list): it becomes the storefront's tagline at approval, so leaving it open was a way around the storefront rule. The onboarding field warns like the others.
- **« Refused only when edited »**: the storefront already sends only the fields changed; the listing editor now leaves an unchanged saved description out of its `PATCH` (`lib/my-books.ts`), and the API leaves an absent description as it is. An application draft whose saved tagline holds a number is refused at its next autosave until the tagline is fixed (drafts are rare and the warning shows why).
- **Story 04-11's « HTML kept as text » in « À propos » is superseded**: `test/storefront.e2e-spec.ts` sent `<b>…</b>` and a link in `about` and expected them kept; this story's spec refuses both (criterion 2). The assertion now checks the refusal (400, nothing journaled) and the paragraph tidying with plain text; the test is not loosened, its HTML expectation is inverted by the new rule.
- **Web messages**: `contactGuard` in `fr.json`. `en.json` does not exist on develop yet (story 12-01): the same key with the English copy is added when develop brings it; until then criterion 5 is proved in French only (see Result).

## Test Plan

- TDD: port bethl's cases first (red on the empty module), then add binah cases (ISBN-10/13, « 352 pages », « 12 000 F », +237 forms, wa.me).
- e2e: listing create/update and storefront save refuse each reason, accept the book-numbers text.
- Web Vitest: the field warning in fr and en; same verdicts as the API on the shared cases.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | phone refused on listing create and update, nothing saved | `apps/api/test/contact-guard.e2e-spec.ts::listing description with a phone: 400 TEXT_CONTAINS_PHONE on create and on update, nothing saved` |
| 2 | each reason on storefront, own code | `apps/api/test/contact-guard.e2e-spec.ts::storefront texts: each reason refused with its own code, book numbers and hours accepted` |
| 3 | book numbers allowed | `apps/api/src/common/text-guard/text-guard.spec.ts::isbn, years, pages, prices: the numbers a book is described with stay accepted`; `apps/api/test/contact-guard.e2e-spec.ts::the numbers a book is described with are accepted` |
| 4 | same verdicts | `apps/api/src/common/text-guard/text-guard.spec.ts::shared cases (TEXT_GUARD_CASES of @binah/shared, also run by the web)`; `apps/web/__tests__/plain-text-guard.test.ts::shared cases: the same verdict as the API (TEXT_GUARD_CASES of @binah/shared)` |
| 5 | live warning, « Enregistrer » still sends | `apps/web/__tests__/listing-form-guard.test.tsx::a phone in the description: the warning appears under the field once typing pauses`; `…::« Enregistrer » still sends: the form's own checks never refuse a contact detail, the API decides`; `…::on /en the same warning is said in English (the form's own words stay French until listingForm is translated)` (en.json `contactGuard`, after merging 12-01); browser /fr, outside verify (see tasks.md Result) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration; saved texts untouched.
