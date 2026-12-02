# Tasks — Story 03-03

## Status

in-progress

## Pre-Implementation

- [x] Check 03-01 and 03-02 have landed on the epic branch ; otherwise stop (develop 3ee9b8c)
- [x] Read boards Vendeur-inscription, Vendeur-inscription-mobile, Etats

## Implementation

- [x] e2e: criteria 3, 4, 5, 7 (`apps/api/test/shops.e2e-spec.ts` › `the draft (story 03-03)`)
- [x] Field rules in `packages/shared`; draft `PATCH` and `submit`; OpenAPI regenerated
- [x] Stepper, step 2 with preview, steps 3–4 « à venir », step 5 with 03-02's code step
- [x] Status screens; entry links from the account page and the sign-up modal

## Validation

- [x] Commands of `plan.md` green (`ai-flow verify`, evidence 2026-12-02T01-56-28-163Z: passed, Coverage: evidence; one earlier red run was a `confirm-banner.test.tsx` focus flake under load, green alone)
- [x] `cdt` at 390 px and 1440 px
- [~] `cdt android` once: not run this pass (the shared cdt daemon stalled ~10 min mid-check; the coordinator asked to finish at 390/1440). The 390 px emulation covered the layout and the drawer; the keyboard over the form is left to the review.

## Human to-do

## Decisions

- **API shape.** `POST /v1/shop-application` now creates the `DRAFT` (name, city, district needed: the slug comes from the name; the rest optional), `PATCH` saves any field while `DRAFT` or `CHANGES_REQUESTED` (conditional update, so a send in between wins: 409 `APPLICATION_LOCKED`), `POST /submit {phone}` checks the confirmed email, every field of the profile (400 `APPLICATION_INCOMPLETE`, `details` naming each), then the verified number (03-02's rules unchanged) and writes `PENDING`. No id in any route. Submit answers 200 (an action, as `approve`).
- **Required to send: the whole profile of step 2** (name, sentence, city, district, address, at least one chip, activity type): the board marks none optional. One list, `SHOP_REQUIRED_FIELDS` in `packages/shared`; `shop-rules.spec.ts` checks the API's `missingFields` agrees.
- **The draft is created at step 2's first « Continuer »**, not step 1's: step 1 has no field, and a `Store` row needs a name and a slug. Saved at each « Continuer » of step 2 (the only step with fields); « Enregistré automatiquement · HH:MM » shows `updatedAt` (with the day when not today, Africa/Douala time). No keystroke autosave: a half-filled step 2 left without « Continuer » is not kept.
- **Resume step derived from the draft, no column:** profile incomplete → step 2; complete → step 5 (steps 3–4 hold nothing to do). No migration needed.
- **Slug follows the name** on `PATCH` while editable (kept when the new name gives the same base), never after approval (nothing is editable then).
- **`reviewNote` is kept** when a `CHANGES_REQUESTED` application is sent again: 03-04 owns review history.
- **Copy deviations from the board, after the human decision of 01/12 (no document upload):** « Librairie avec local » hint « Registre de commerce (RCCM) vérifié par l'équipe à l'étape 5 » (board: « demandé »); « Stand ou bouquiniste de marché » hint « Votre pièce d'identité suffit » (board: « Pièce d'identité et photo du stand suffisent »). Ville is chips (the shared `ToggleGroup`, as 03-01), not the board's native select (no native components).
- **Layout:** three columns (steps · form · preview) from Tailwind's default `xl` (1280 px), two (form · preview) from `wide` (901 px), one below with the drawer « Aperçu » (the shared `Overlay`). The board switches at 1100 / 900 px. The preview reuses 03-05's `Storefront`, seeded by the name.
- **Account link:** the label is read on the server from `onboarding.entry` and passed to `AccountView` (`sellLabel`), so `myAccount` stays untouched and the account page does not ship the whole `onboarding` namespace.

## Result

- API: `POST /v1/shop-application` creates the DRAFT, `PATCH` saves it (owner only, DRAFT or CHANGES_REQUESTED, else 409 `APPLICATION_LOCKED`), `POST /submit` sends it (all profile fields checked, 400 `APPLICATION_INCOMPLETE` naming them; email and verified number as before). Shared rules (`taglineMax`, `addressMax`, chips, activity types, `SHOP_REQUIRED_FIELDS`) in `packages/shared`, checked against the API by `shop-rules.spec.ts`. OpenAPI regenerated.
- Web: `components/onboarding/onboarding-flow.tsx` (5 steps, sticky step list, live preview aside / drawer « Aperçu », « Enregistré automatiquement · HH:MM », step 5 = 03-02's `PhoneCodeStep` + summary + call note), `shop-step.tsx`, `shop-preview.tsx` (reuses 03-05's `Storefront`); status screens (pending, changes requested + `?edit=1`, refused, approved) in the page; `shop-application-form.tsx` removed. Entry links: account page (both widths) and the sign-up modal now lead to `/sell/onboarding`.
- Tests: e2e `shops.e2e-spec.ts` › `the draft (story 03-03)` (7 cases: criteria 3, 4, 5, 7, slug follow, refusals) + 03-01's cases moved to draft→submit; `phone-verification.e2e-spec.ts` apply case; web `onboarding.test.tsx` (steps, preview, resume, step 5, statuses, client lib), `account.test.tsx`, `auth-modal.test.tsx`, `client-messages.test.ts`. The tests were written with the code (STANDARD), not red first.
- Browser (`cdt`, dev servers 4140/3140, host `e0303.localhost` so other agents' `localhost` cookies do not clash): step 1 and 2 at 1440, preview following the fields, save at « Continuer » (DRAFT row with slug `page-237`), reload → step 5 with the verified number, send → PENDING screen; step 2, step 5 and the preview drawer at 390; changes requested (+ `?edit=1` with the note), refused at 1440, approved at 390. Remaining gaps against the board: the city is chips, not a select; the board's topbar line is a line above the steps in the reader shell; steps column only from 1280 px.

### Rollback Notes

- Revert the merge; no migration. `POST /v1/shop-application` returns to « send PENDING » with the revert, so the web must be reverted with it (same merge). Drafts written meanwhile stay `DRAFT` rows, invisible to everyone but their owner (not in the admin queue, not public); `DELETE FROM "Store" WHERE status = 'DRAFT'` removes them if wanted.
