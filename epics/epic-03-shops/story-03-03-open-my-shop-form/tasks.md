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
- [x] `cdt android` once (review 1, Pixel_8, 411 px, servers inside one `heavy` run, `http://10.0.2.2:3140`): step 2 — tapping « Adresse et repère » focuses it and it stays inside the visual viewport (bottom 458 of 744), typing then autosaves for real (label 02:35 → 03:26, the row's `updatedAt`); « En une phrase » at the top stays visible too. The emulator used its hardware keyboard, so no on-screen keyboard was drawn: the measurement is the focused field against `visualViewport`. « Aperçu » opens the bottom drawer (`data-overlay-mode=drawer`, name, place, pill). « Continuer » moves on half-filled to step 5 (verified number, summary, no horizontal scroll); « Envoyer ma demande » sends nothing and returns to step 2 with the three missing fields marked, focus on the first. No console error. Emulator then closed (`stop`, `kill-emulator`, `adb kill-server`, `tasklist` clean).

## Human to-do

## Decisions

- **API shape.** `POST /v1/shop-application` now creates the `DRAFT` (name, city, district needed: the slug comes from the name; the rest optional), `PATCH` saves any field while `DRAFT` or `CHANGES_REQUESTED` (conditional update, so a send in between wins: 409 `APPLICATION_LOCKED`), `POST /submit {phone}` checks the confirmed email, every field of the profile (400 `APPLICATION_INCOMPLETE`, `details` naming each), then the verified number (03-02's rules unchanged) and writes `PENDING`. No id in any route. Submit answers 200 (an action, as `approve`).
- **Required to send: the whole profile of step 2** (name, sentence, city, district, address, at least one chip, activity type): the board marks none optional. One list, `SHOP_REQUIRED_FIELDS` in `packages/shared`; `shop-rules.spec.ts` checks the API's `missingFields` agrees.
- **The draft is created at step 2** once it holds a name, a city and a district (a `Store` row needs a name and a slug), not at step 1, which has no field. **Review 1: step 2 saves itself, half-filled or not**: 1.5 s after the last change, on leaving a field, and on « Continuer »; one save at a time, in order. A save checks only the rules of form (lengths, hidden characters, a name with a slug) plus, to create the draft, the name, the city and the district; « Continuer » moves on with other fields missing. The whole profile is checked at step 5 (before any call) and by `/submit` (`APPLICATION_INCOMPLETE`): either sends the reader back to step 2, the fields marked, focus on the first. « Enregistré automatiquement · HH:MM » shows the last real save's `updatedAt` (day added when not today, Africa/Douala time); a failed save shows « Modifications non enregistrées : nouvel essai à la prochaine modification », in the same quiet line.
- **`null` (review 1):** refused (400 `VALIDATION_FAILED`) on name, city, district, specialities and activityType, in `POST` and `PATCH` (`ValidateIf(v !== undefined)` instead of `@IsOptional`); it clears the sentence and the address, as an empty text does. An activity type, once chosen, is changed, never cleared.
- **Send race (review 1):** the submit update is conditional on the profile still being whole (`tagline`, `address`, `activityType` not null, `specialities` not empty); a save emptying a field in between makes it fail, and the re-read answers `APPLICATION_INCOMPLETE` (or `APPLICATION_LOCKED` when the status moved). A send clears `reviewedAt` and `reviewedById`.
- **Resume step derived from the draft, no column:** profile incomplete → step 2; complete → step 5 (steps 3–4 hold nothing to do). No migration needed.
- **Slug follows the name** on `PATCH` while editable (kept when the new name gives the same base as the old name, compared with `slugify(old name)`: « Page 237 » renamed « Page » gets `page`), never after approval (nothing is editable then).
- **`reviewNote` is kept** when a `CHANGES_REQUESTED` application is sent again; 03-04 shows it as « note précédente » with its date. `reviewedAt` and `reviewedById` are cleared (décidé par l'humain le 02/12).
- **Copy deviations from the board, after the human decision of 01/12 (no document upload):** « Librairie avec local » hint « Registre de commerce (RCCM) vérifié par l'équipe, par appel ou visite » (board: « demandé »; review 1: step 5 only announces the call); « Stand ou bouquiniste de marché » hint « Votre pièce d'identité suffit » (board: « Pièce d'identité et photo du stand suffisent »). Ville is chips (the shared `ToggleGroup`, as 03-01), not the board's native select (no native components).
- **Layout:** three columns (steps · form · preview) from Tailwind's default `xl` (1280 px), two (form · preview) from `wide` (901 px), one below with the drawer « Aperçu » (the shared `Overlay`). The board switches at 1100 / 900 px. The preview reuses 03-05's `Storefront`, seeded by the name.
- **Account link:** the label is read on the server from `onboarding.entry` and passed to `AccountView` (`sellLabel`), so `myAccount` stays untouched and the account page does not ship the whole `onboarding` namespace.

## Result

- API: `POST /v1/shop-application` creates the DRAFT, `PATCH` saves it (owner only, DRAFT or CHANGES_REQUESTED, else 409 `APPLICATION_LOCKED`), `POST /submit` sends it (all profile fields checked, 400 `APPLICATION_INCOMPLETE` naming them; email and verified number as before). Shared rules (`taglineMax`, `addressMax`, chips, activity types, `SHOP_REQUIRED_FIELDS`) in `packages/shared`, checked against the API by `shop-rules.spec.ts`. OpenAPI regenerated.
- Web: `components/onboarding/onboarding-flow.tsx` (5 steps, sticky step list, live preview aside / drawer « Aperçu », « Enregistré automatiquement · HH:MM », step 5 = 03-02's `PhoneCodeStep` + summary + call note), `shop-step.tsx`, `shop-preview.tsx` (reuses 03-05's `Storefront`); status screens (pending, changes requested + `?edit=1`, refused, approved) in the page; `shop-application-form.tsx` removed. Entry links: account page (both widths) and the sign-up modal now lead to `/sell/onboarding`.
- Review 1 (red first, each): API e2e — prefix rename slug, `null` on every field, send/save race, review reset on resend (4 red → green); web — « Continuer » without a draft needs only name/city/district and the half-filled draft resumes at step 2, autosave (1.5 s, on leaving a field, failure line), step 5 sends back to step 2 marked, `saveDraft` partial saves, the RCCM hint (5 red → green); then the step 5 summary says « À compléter » for a missing field instead of an empty line (seen on the emulator; 1 red → green).
- Tests: e2e `shops.e2e-spec.ts` › `the draft (story 03-03)` (7 cases: criteria 3, 4, 5, 7, slug follow, refusals) + 03-01's cases moved to draft→submit; `phone-verification.e2e-spec.ts` apply case; web `onboarding.test.tsx` (steps, preview, resume, step 5, statuses, client lib), `account.test.tsx`, `auth-modal.test.tsx`, `client-messages.test.ts`. The tests were written with the code (STANDARD), not red first.
- Browser (`cdt`, dev servers 4140/3140, host `e0303.localhost` so other agents' `localhost` cookies do not clash): step 1 and 2 at 1440, preview following the fields, save at « Continuer » (DRAFT row with slug `page-237`), reload → step 5 with the verified number, send → PENDING screen; step 2, step 5 and the preview drawer at 390; changes requested (+ `?edit=1` with the note), refused at 1440, approved at 390. Remaining gaps against the board: the city is chips, not a select; the board's topbar line is a line above the steps in the reader shell; steps column only from 1280 px.

### Rollback Notes

- Revert the merge; no migration. `POST /v1/shop-application` returns to « send PENDING » with the revert, so the web must be reverted with it (same merge). Drafts written meanwhile stay `DRAFT` rows, invisible to everyone but their owner (not in the admin queue, not public); `DELETE FROM "Store" WHERE status = 'DRAFT'` removes them if wanted.
