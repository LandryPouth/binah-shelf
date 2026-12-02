# Tasks — Story 03-04

## Status

in-progress

## Pre-Implementation

- [x] Check 03-01, 02, 03 have landed on the epic branch and 02-06 on `develop`; otherwise stop
- [x] Read boards Admin-guichet, Admin-guichet-mobile and 02-03's accepted risk
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: criteria 2–8
- [x] Refuse, request changes, ticks, callback done, detail with history; decision emails
- [x] e2e: a revoked admin session gets 401 on a desk route (02-06's guard)
- [x] Web desk and detail from the boards; OpenAPI regenerated

## Validation

- [ ] Commands of `plan.md` green
- [x] `cdt` at 390 px and 1440 px with existing test accounts

## Human to-do

## Result

- **API** (`@Roles('ADMIN')`): `GET /v1/admin/shop-applications` (rows with kind, checks, `ownedByYou`, `ownerDeleted`), `GET …/{id}` (every field of 03-03's DTO, owner name and email, full number, checks with who and when, history from `AuditEntry`, `previousNote`), `POST …/{id}/approve` (optional note), `…/refuse` and `…/request-changes` (10–500 characters), `PUT …/{id}/checks/{IDENTITY|RCCM|STAND_PHOTO}`; `GET /v1/admin/callback-requests`, `POST …/{id}/done`. Owner side: `POST /v1/shop-application/reopen` (REFUSED → DRAFT). Decision emails through `MailSender`, tried twice, failure logged without the address. No migration: ticks, reopenings and callbacks done are journal lines.
- **Own application** (décidé par l'humain le 02/12): 403 `OWN_APPLICATION` on approve, refuse, request-changes and ticks; marked « Votre propre demande : un autre admin doit la traiter » in the queue, no decision buttons in the detail. Red→green shown: with the check removed, `shop-review.e2e-spec.ts` failed `expected 403 "Forbidden", got 200 "OK"`.
- **Web**: `/admin` is the guichet of boards Admin-guichet / Admin-guichet-mobile (morning sentence, « Tout · N » / « Boutiques · N », rows oldest first with « depuis N h » and the checks line, callback rows with « Appeler » / « Fait »), the detail in the shared Overlay, « Refuser » and « Valider » confirmed by AlertOverlay, toasts; loading screen; bar with « GUICHET », « À traiter », « Boutiques ». `/sell/onboarding` refused: « Modifier ma demande » first, « Nous contacter » second; the reopened draft shows « Motif du refus ».
- **Tests**: `apps/api/test/shop-review.e2e-spec.ts` (12), `apps/api/test/shops.e2e-spec.ts` (deleted owner now listed « Compte supprimé »), `apps/api/src/shops/shop-rules.spec.ts` (review rules and checks shared with the web), `apps/web/__tests__/admin-desk.test.tsx` (14; replaces the `/admin` block of `onboarding.test.tsx`), `apps/web/__tests__/onboarding.test.tsx` (refused screen and reopen).
- **cdt** (servers on 4160/3160 in one `heavy` command, host `e0304.localhost`): desk, detail, refusal confirmation at 1440 and 390 (dialog / bottom drawer, alert dialog / alert drawer), a tick, a refusal (dev mail line « Votre demande pour Stand Mama Rose n’est pas retenue → /sell/onboarding »), « Fait » on a callback, the refused owner's screen at both widths, « Modifier ma demande », resend, then « Note précédente » and the history in the admin's detail. The only console error is a hydration mismatch on `<body>` attributes added by a browser extension (`data-gr-*`), not the app.
- **Remaining risks**: the open-callbacks query scans `AuditEntry` by action (no index on `action`), fine at launch volume; a callback re-requested the same day for the same number after « Fait » stays closed (03-02 writes one line a day).

### Rollback Notes

- No migration and no data change: `git revert` of the story's commits restores 03-01's approve-only desk and 03-03's refused screen. Journal lines already written (`SHOP_REFUSED`, `SHOP_CHANGES_REQUESTED`, `SHOP_REOPENED`, `SHOP_CHECK_*`, `PHONE_CALLBACK_DONE`) stay and are harmless; refused or change-requested shops keep their `Store.status`.
- Files: `apps/api/src/{admin,shops,audit,phone-verification,common/mail}/**`, `apps/web/{app/(admin),app/(onboarding),components/admin,components/onboarding,lib}/**`, `apps/web/messages/fr.json` (`adminDesk`, `adminNav`, `onboarding.refused*`), `packages/shared/src/shops.ts`, the regenerated OpenAPI files.
