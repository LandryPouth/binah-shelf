# Tasks — Story 14-02

## Status: in-progress

## Pre-Implementation

- [x] Read this story's `spec.md`, `plan.md`, the epic index (Porting rules) and the bethl sources

## Implementation

- [x] Port cases + spec (red), then `text-guard.ts`; binah cases (ISBN, pages, years, prices, +237)
- [x] `@PlainText` decorator; listing description and storefront `tagline`, `about`, `hours` (and the application's tagline, see Decisions); error codes in `details[].rules`; OpenAPI unchanged (rule names are not in the schema)
- [x] Web guard and field warnings (listing description, storefront tagline/about/hours, application tagline); fr copy (`en.json` comes with 12-01)

## Validation

- [x] Commands of `plan.md` green, via `flock … heavy`
- [x] Browser: the warning on the listing form at 390 px and 1440 px (11/12, headless Chromium, see Result)

## Human to-do

## Result

- API: `common/text-guard/text-guard.ts` (`checkPlainText`), `plain-text.decorator.ts` (`@PlainText`, rules `TEXT_CONTAINS_PHONE|LINK|EMAIL|HTML` in the 400's `details[].rules`), on the listing description (create, update), the storefront `tagline`/`about`/`hours` and the application's `tagline`. Envelope, logging, throttling untouched; no migration; OpenAPI unchanged (the rule names are not in the schema).
- Web: `lib/plain-text-guard.ts` (`contactProblem`), `components/seller/contact-warning.tsx` (`useContactWarning`, 400 ms after typing stops; `ContactWarning` in the field's error slot), used by the listing description, the storefront's tagline/about/hours and the onboarding tagline; an API refusal reads back as `contact:<reason>` under the description; `contactGuard` sent to the `listingForm`, `storefront` and `onboarding` client segments. An unchanged saved description is no longer re-sent by the editor.
- Cases: `packages/shared/src/text-guard-cases.ts`, 64 cases (general ones + ISBN, book numbers, hours, obfuscation forms), run by the API spec and the web test.
- Tests: `text-guard.spec.ts` (70), `contact-guard.e2e-spec.ts` (5), `plain-text-guard.test.ts`, `listing-form-guard.test.tsx` (4); `storefront.e2e-spec.ts` now checks that HTML in « À propos » is refused (see Decisions); `client-messages.test.ts` lists `contactGuard`.
- Browser, outside verify (11/12, headless Chromium via Playwright because `cdt` was down that day, against the project's `cdt`-only practice; every later check used `cdt`; API 8142 / web 3142 started and stopped in one `heavy`; seller test.seller.0703, L’Escale): on `/seller/books/new` at 390 px and 1440 px, typing « Très bon état, appelez le 6 99 12 34 56 » shows nothing while typing, then « Retirez le numéro de téléphone : les lecteurs commandent sur Binah. » under the field after the pause, `aria-invalid` and `aria-describedby` on the textarea; the ISBN/edition/pages/price text clears it. Same session: `POST /api/v1/seller/listings` with the phone → 400 `[{field: description, rules: [TEXT_CONTAINS_PHONE]}]`; `PATCH /api/v1/seller/store` with an email in `about` → 400 `TEXT_CONTAINS_EMAIL`. First run showed the raw key `contactGuard.phone`: the namespace was not sent to the client segment → fixed (client-messages + test). Seen, not from this story: at 1440 px a photo `Input` of the form overflows the viewport (scrollWidth 1539).
- Environment notes: `--deps link` used the main checkout's stale `node_modules` (no `input-otp`) and a stale Prisma client; the worktree got its own `pnpm install` and `prisma generate`. `listing-form.test.tsx` « the quantity stays within 1–999 » times out (20 s) under machine load, on develop too.

### Rollback Notes

### After merging develop (12-01, 14-04), 2026-12-12

- Merge 3652350: `fr.json` conflict (`contactGuard` next to 12-01's `language`) resolved; English `contactGuard` added to `en.json`; test `listing-form-guard.test.tsx::on /en the same warning is said in English…`. Verify green on the merged tree (typecheck, test, lint, lint:deps; evidence `2026-12-12T01-21-02-809Z-verify.json`).
- Browser (Chrome via `cdt`, a new page, servers 8142/3142 inside a heavy slot then stopped; seller `test.seller.0703@binah.local`):
  - `/fr/seller/books/new`, description: a phone gives « Retirez le numéro de téléphone : les lecteurs commandent sur Binah. », a link « Retirez le lien : … »; `aria-invalid` set.
  - `/en/seller/books/new` (`lang=en`): « Remove the phone number: readers order on Binah. », « Remove the link: readers order on Binah. » (the form's own labels stay French: `listingForm` is still pending in English).
  - `/fr/seller` and `/en/seller` « À propos » with a phone and a link: the warning shows under the field in the page's language; « Publier les changements » is sent and refused, `PATCH /api/v1/seller/store` 400 `VALIDATION_FAILED` `changes.about` `TEXT_CONTAINS_LINK`; the stored `about` stays `null`.
  - After the refusal only the generic toast « Un des changements n’est pas accepté : vérifiez-les. » shows (French on `/en` too: `storefront` is pending in English); the reason is not repeated under the block after publishing.
  - Console: only the expected « Failed to load resource: 400 » of the refused publish.

### Review round 1 fixes — browser check (2026-12-12, cdt, new page, servers inside the heavy slot, stopped after)

- `/fr/seller/settings` → « Retrait & horaires » → modifier, seller `test.seller.0703@binah.local`: typing « appelez le 699 12 34 56 avant de venir » in « Repère pour trouver la boutique » shows « Retirez le numéro de téléphone : les lecteurs commandent sur Binah. » under the field (`aria-invalid="true"`, `aria-describedby` pointing at it). « Enregistrer » → `PUT /api/v1/seller/delivery/pickup` 400, and the dialog shows the same sentence as the refusal (no generic message).
- `/en/seller/settings` (`lang="en"`): « voir linktr.ee/page237 » shows "Remove the link: readers order on Binah." while typing and after the 400 refusal.
- Console: only the expected 400 of the refused save.
- Verify green on f35997e + the my-books cleanup (evidence `2026-12-12T13-08-30-683Z-verify.json`). The two earlier red verifies were `my-books.e2e-spec.ts` cleanup (`BookEdition_proposedByStoreId_fkey`), common to every worktree, fixed in bc9fcde as the orchestrator asked.
- Review round 2 + owner's decisions of 12/12/2026 (b40af58): verify green (evidence `2026-12-12T14-55-36-950Z-verify.json`). `my-books.e2e-spec.ts` titles are now letters only: a random hex word could hold eight digits in a row, which the guard now reads as a phone in a title (fixture adapted, no assertion changed).
- Browser, outside verify (12/12, `cdt`, new page, seller test.seller.0703, servers started and stopped in one `heavy` slot, `next dev --webpack`): `/fr/seller/settings` « Ajouter une zone », districts « Essos, Mvog 699;12;34;56 » → « Retirez le numéro de téléphone… » under the field, `aria-invalid`, `aria-describedby` on it; « Enregistrer la zone » → `PUT /api/v1/seller/delivery/zones` 400, the dialog says the same sentence. Pickup note « appelez 699;12;34;56 » → the same warning. `/en` at 390 px (scrollWidth 390): districts « Essos, voir wa.me/237677 » → "Remove the link: readers order on Binah.", pickup note « call 699;12;34;56 » → "Remove the phone number…". No console error but the expected 400.

### Review round 3 fixes (2026-12-12, commit 0f2b67d)

- Phone rule rebuilt as a digit skeleton with Cameroonian number shapes (plan Decisions); the shop district is guarded on the storefront and the application. Shared cases: API `text-guard.spec.ts` 235/235, web `plain-text-guard.test.ts` 232/232 (the 50k timing test included); e2e `contact-guard` + `storefront` 16/16 (binah-heavy); web `storefront.test.tsx` 20/20 and `onboarding.test.tsx` 29/29 with the new render tests (name, district, address warnings while typing); oxlint clean on the changed files; API `tsc --noEmit` clean.
- [ ] Browser check still to do (cdt, new page, seller test.seller.0703): the district warning in « Changer le lieu et le type d’activité » (`/fr/seller`) and in the application's « Quartier », at 390 and 1440 px, and the API's 400 on save. Not run: the first server start failed (web port 3142 in use, the script then held a heavy slot waiting on curl) and was stopped at the orchestrator's request; the orchestrator runs it later on free ports with a time limit.
- [ ] Final `ai-flow verify` on this tree not run yet (the orchestrator asked for the report first); the commit hook ran the full suite on 0f2b67d.
