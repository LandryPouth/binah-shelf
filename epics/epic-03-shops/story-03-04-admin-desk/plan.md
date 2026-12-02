# Plan — Story 03-04

## Implementation Context

Likely files:
- `apps/api/src/admin/shop-applications.controller.ts` (refuse, request changes, ticks, detail, callback requests), `apps/api/src/shops/{shop-review.service}.ts` and `shops/public/index.ts`;
- `apps/api/src/audit/{audit.service}.ts` (read the history of a subject), `audit/public/index.ts`;
- `apps/api/src/common/mail/templates.ts` (three decision emails);
- a migration only if the ticks need columns (`identitySeenAt/By`, `rccmSeenAt/By`, `standPhotoSeenAt/By`) — or ticks as `AuditEntry` rows read back, no migration (prefer this; record the choice);
- `apps/api/test/shop-review.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/page.tsx`, `apps/web/components/admin/{desk,desk-row,application-detail,decision-form}.tsx`, `apps/web/lib/admin-shops.ts`, `apps/web/__tests__/admin-desk.test.tsx`, `apps/web/messages/fr.json` (`adminDesk`);
- regenerated OpenAPI files.

Search anchors: `MailSender` and `templates.ts`; 03-01's approve transaction; `roles-coverage.spec.ts`; 02-03's « Accepted risk » in `epics/epic-02-accounts/story-02-03-roles/plan.md`.

Execution mode: `STRICT` (admin decisions, role grant, audit).

**Before starting:** story 02-06 merged on `develop` (the revoked-session check); merge `develop` into the epic branch. Scout pre-step: `no`.

Avoid: `apps/web/app/(reader)/stores/**` (03-05); the seller space (03-07).

Validation focus: every decision journaled in the same transaction; reason rules server-side; 401/403/409; the mail failure path; nothing of the admin view (email, phone) reachable by a non-admin.

## Security Questions (for the STRICT review)

- Who may act: admins only, role re-read from the database, a revoked session refused (02-06's guard, proved here).
- Hostile input: reasons and notes (length, rendered as text), ids (UUID).
- Private data: owner's email and full phone only in admin responses; never logged.
- Proof: criteria 2–8 as e2e.

## Decisions

- **Ticks as audit entries** (held): « Pièce d'identité vue », « RCCM vu », « Photo du stand vue » are `SHOP_CHECK_SEEN` / `SHOP_CHECK_CLEARED` journal lines (`after: { check }`), folded to the last one per check. What was seen, by whom and when is exactly an audit record; no column, **no migration** in this story. Ticks are allowed while the application is PENDING only (409 `NOT_PENDING` after), and only the checks of its kind (`shopChecksFor` in `packages/shared/src/shops.ts`: identity for all, RCCM for a bookshop with premises, stand photo for a market stand; 400 `CHECK_NOT_APPLICABLE`). They stay across a reopening: the same person and premises were seen.
- **No document upload**: the ticks record that the team checked by phone call or visit (décidé par l'humain le 01/12).
- **Email and the onboarding page, not WhatsApp, for decisions** (human, 01/12/2026). One French template per decision (`apps/api/src/shops/shop-decision-mail.ts`), link to `/sell/onboarding`, reason quoted as text (escaped in the HTML). Sent after the commit, awaited, tried twice, then logged (`decision`, `shopId`, provider code; never the address). A failed email never fails the request nor undoes the decision.
- **An admin may NOT decide on their own shop application** (décidé par l'humain le 02/12): they see it in the queue marked « Votre propre demande : un autre admin doit la traiter », with « Voir » instead of « Vérifier » and no decision button or tick; the API answers 403 `OWN_APPLICATION` on approve, refuse, request-changes and ticks.
- **« Note précédente »** (décidé par l'humain le 02/12): 03-03 keeps `reviewNote` and clears `reviewedAt`/`reviewedById` on a new send; the detail shows that note as « Note précédente » with the date of the decision that wrote it, along with the full decision history from `AuditEntry` (approved, refused, change requested, reopened by the owner).
- **REFUSED → DRAFT** (« Modifier ma demande », reconciling with 03-03 already merged): `POST /v1/shop-application/reopen`, owner only (no id in the route), conditional on REFUSED (409 `NOT_REFUSED`), journaled `SHOP_REOPENED` with the owner as actor in the same transaction; the reason is kept and shown in the steps (« Motif du refus : … »). 03-03's refused screen now offers « Modifier ma demande » first and keeps « Nous contacter » as a secondary action.
- **Callback requests** reuse 03-02/03-06's `PHONE_CALLBACK_REQUESTED` journal lines; « Fait » is a `PHONE_CALLBACK_DONE` line naming the admin, under the account's callback advisory lock. A request is open while no later request or « Fait » of its account exists (a newer number the same day replaces it). Exposed to `admin` through a controller-less `PhoneCallbacksModule` in `phone-verification/public`. A request repeated the same day for the same number after « Fait » stays closed (03-02 records one line a day).
- **An owner who deleted their account** is now listed (« Compte supprimé », 03-01 hid it): only « Refuser » is offered, no email; approve and request-changes answer 409 `OWNER_GONE`.
- **Approval note**: optional, stored in `reviewNote` and the journal's `reason`.
- **Reason rules** (`SHOP_REVIEW_RULES`, packages/shared, checked against the API by `shop-rules.spec.ts`): trimmed, whitespace collapsed to one paragraph, 10 to 500 characters, no control or format character.
- **One overlay**: the detail is the shared `Overlay` (dialog / bottom drawer), « Refuser » and « Valider » are confirmed by `AlertOverlay`, outcomes are toasts. 03-01's `ApproveShopButton` is replaced by the detail's decisions; its browser call moved to `apps/web/lib/admin-shops.ts`.
- **Bar**: board Admin-guichet's dark bar is kept as the project's glass `BarFrame` (glass rule on floating elements), with « GUICHET », « À traiter » / « Boutiques » (hidden on a phone, as on the board) and the admin's name.

## Security Questions (answers)

- **Who may act, where enforced?** Every guichet route is on `@Roles('ADMIN')` controllers (`admin/shop-applications.controller.ts`, `admin/callback-requests.controller.ts`; `roles-coverage.spec.ts` and `privileged-routes.e2e-spec.ts` cover them). The role is re-read from the database by the access-token guard, and a revoked session is refused (02-06's `sid` check, proved on a desk route in `shop-review.e2e-spec.ts::a signed-out admin cookie is refused`). The own-application rule is in `ShopReviewService.pendingOf`/`setCheck`, inside the decision's transaction. The owner's reopen takes the account from the session only.
- **Hostile input, validated where?** Reasons and notes: DTO (`class-validator`, trimmed, 10–500, no `\p{Cc}\p{Cf}`) before the service; rendered as React text (never HTML) on the desk and escaped in the email's HTML (`composeMail`). Ids: `ParseUUIDPipe` (404 in the API's shape); the check name: `ParseEnumPipe` (400). Raw SQL (`FOR UPDATE`, the callback query) is parameterised.
- **Private data?** Owner's email, full phone and the callback's full number only in `@Roles('ADMIN')` responses; the deleted owner's name and email are never sent; the mail failure log holds no address (tested). Nothing new on public routes; the admin message group is sent only to `/admin`.
- **Proof**: `apps/api/test/shop-review.e2e-spec.ts` (criteria 2–8, own application, ticks, two admins at once, deleted owner, HTML reason), `apps/web/__tests__/admin-desk.test.tsx`, `shop-rules.spec.ts`; red→green shown for `OWN_APPLICATION` (the check removed: `expected 403 "Forbidden", got 200 "OK"`).

## Test Plan

- TDD e2e for criteria 2–8 (admin, owner, outsider); Web Vitest for the desk rows and the detail.
- Browser: `cdt` at 390 and 1440 px with existing test accounts; the dev mail line shows the decision email's link.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | desk from the boards | `apps/web/__tests__/admin-desk.test.tsx::rows oldest first with wait and checks`; `cdt` |
| 2 | refuse with reason | `apps/api/test/shop-review.e2e-spec.ts::refusal needs a reason, journals it, emails the owner` |
| 3 | ask for a change | `apps/api/test/shop-review.e2e-spec.ts::change request round trip` |
| 4 | re-apply after refusal | `apps/api/test/shop-review.e2e-spec.ts::a refused owner applies again, history kept` |
| 5 | mail failure | `apps/api/test/shop-review.e2e-spec.ts::approval survives a mail failure` |
| 6 | routes closed | `apps/api/test/shop-review.e2e-spec.ts::review routes answer 401 and 403` |
| 7 | revoked admin session | `apps/api/test/shop-review.e2e-spec.ts::a signed-out admin cookie is refused` |
| 8 | callback done | `apps/api/test/shop-review.e2e-spec.ts::callback request marked done` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. Decisions already taken stay in `Store.status` and `AuditEntry`; without this story the admin can only approve (03-01).
