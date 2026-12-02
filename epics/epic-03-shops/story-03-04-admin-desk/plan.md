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

- **Ticks as audit entries** (held): « Pièce d'identité vue », « RCCM vu », « Photo du stand vue » are `SHOP_CHECK_SEEN` / `SHOP_CHECK_CLEARED` journal lines (`after: { check }`), folded to the last one per check. What was seen, by whom and when is exactly an audit record; no column. Ticks are allowed while the application is PENDING only (409 `NOT_PENDING` after), and only the checks of its kind (`shopChecksFor` in `packages/shared/src/shops.ts`: identity for all, RCCM for a bookshop with premises, stand photo for a market stand; 400 `CHECK_NOT_APPLICABLE`). **Ticks are cleared on resend** (décidé par l'humain le 02/12): only the ticks newer than the application's last send (`submittedAt`) count, so a send after « Demander un complément » or after a reopening starts with none; nothing is written for it, and the detail's history keeps every round's ticks with who and when (`CHECK_SEEN` / `CHECK_CLEARED`). A tick needs PENDING, so it always follows its round's send.
- **No document upload**: the ticks record that the team checked by phone call or visit (décidé par l'humain le 01/12).
- **Email and the onboarding page, not WhatsApp, for decisions** (human, 01/12/2026). One French template per decision (`apps/api/src/shops/shop-decision-mail.ts`), link to `/sell/onboarding`, reason quoted as text (escaped in the HTML). Sent after the commit **without holding the answer** (review P3-8: a slow provider never delays the admin), tried twice, then logged (`decision`, `shopId`, provider code; never the address). A failed email never fails the request nor undoes the decision.
- **An admin may NOT decide on their own shop application** (décidé par l'humain le 02/12): they see it in the queue marked « Votre propre demande : un autre admin doit la traiter », with « Voir » instead of « Vérifier » and no decision button or tick; the API answers 403 `OWN_APPLICATION` on approve, refuse, request-changes and ticks.
- **« Note précédente »** (décidé par l'humain le 02/12): 03-03 keeps `reviewNote` and clears `reviewedAt`/`reviewedById` on a new send; the detail shows that note as « Note précédente » with the date of the decision that wrote it, along with the full decision history from `AuditEntry` (approved, refused, change requested, reopened by the owner).
- **REFUSED → DRAFT** (« Modifier ma demande », reconciling with 03-03 already merged): `POST /v1/shop-application/reopen`, owner only (no id in the route), conditional on REFUSED (409 `NOT_REFUSED`), journaled `SHOP_REOPENED` with the owner as actor in the same transaction; the reason is kept and shown in the steps (« Motif du refus : … »). 03-03's refused screen now offers « Modifier ma demande » first and keeps « Nous contacter » as a secondary action.
- **Callback requests** reuse 03-02/03-06's `PHONE_CALLBACK_REQUESTED` journal lines; « Fait » is a `PHONE_CALLBACK_DONE` line naming the admin **and the request** (`after.requestId`), under the account's callback advisory lock. A request is open until a line closes it by name (`phone-verification/callback-journal.ts`): « Fait », or a newer request replacing it (`before.requestId`); a request strictly older than another of its account is closed too (lines written before the ids were named). Closing never compares dates with « Fait », so two lines of the same instant no longer close each other (review P3-11). Exposed to `admin` through a controller-less `PhoneCallbacksModule` in `phone-verification/public`.
- **Callbacks after « Fait », and a verified number** (décidé par l'humain le 02/12): a new « Être rappelé » after « Fait » is a new open request, even the same day: 03-02's one-line-a-day rule becomes one *open* request per account (the same number again while open changes nothing; another number replaces it). A number verified by its WhatsApp code closes the account's open request in the verification's transaction, with a `PHONE_CALLBACK_DONE` line whose actor is the platform (`SYSTEM_ACTOR_ID`, the nil UUID, `audit/public`) and reason « Numéro vérifié par WhatsApp ».
- **An owner who deletes their account** (décidé par l'humain le 02/12): a shops `AccountDeletionHook` (`ShopApplicationService.forgetOwner`, in identity's deletion transaction) refuses any application not approved (REFUSED, reason « Compte supprimé », a `SHOP_REFUSED` line whose actor is the platform, no email) and clears `Store.phone` and `address`; it leaves the queue. An approved shop of a deleted owner stays as it is today: what it becomes is not this story's (epic 10). The desk's « Compte supprimé » handling (only « Refuser », 409 `OWNER_GONE`) stays for applications written before the hook and for an owner deleted during an approval.
- **« Numéro WhatsApp vérifié »** is the owner's verification of that number (`VerifiedPhones`, a controller-less module of `phone-verification/public`), not `Boolean(phone)`: it reads false once the verification is gone, as for a deleted account (décidé par l'humain le 02/12).
- **The morning sentence**: before noon (Douala time) the board's « Ce matin : N boutiques attendent leur vérification. », from noon « Aujourd’hui : … » (the coordinator's decision, 02/12).
- **The filter is the URL's** `?kind=shops` (review P2-2): the chips replace it, so the bar's « Boutiques », its `aria-current`, the chips and the list always agree. « Boutiques » with only callbacks waiting shows its own empty state (P3-4).
- **Index for the journal by action**: migration `20261202120000_audit_action_index` adds `AuditEntry(action, subjectType, createdAt)` for the open-callbacks query, which also applies its LIMIT after dropping requests without a number (review P3-5). Rollback: `prisma/rollbacks/20261202120000_audit_action_index.down.sql` (a human step, see Rollback).
- **Approval note**: optional, at most 500 characters of plain text, stored in `reviewNote` and the journal's `reason`. The one text field serves refusal, change request and approval; « Valider »'s confirmation quotes what the field holds and says it will be emailed (review P3-9).
- **Reason rules** (`SHOP_REVIEW_RULES`, packages/shared, checked against the API by `shop-rules.spec.ts`): trimmed, whitespace collapsed to one paragraph, 10 to 500 characters, no control or format character.
- **One overlay**: the detail is the shared `Overlay` (dialog / bottom drawer), « Refuser » and « Valider » are confirmed by `AlertOverlay`, outcomes are toasts. 03-01's `ApproveShopButton` is replaced by the detail's decisions; its browser call moved to `apps/web/lib/admin-shops.ts`.
- **Focus after a decision** (review P2-3): the queue moves focus to the next row's button, else to the page's heading (`tabindex=-1`); closing without deciding returns it to the row's « Vérifier »; never `<body>`.
- **Messages sent to /admin**: `adminDesk` and only `stores.specialities` (`pickMessages` takes `group.part`); 03-01's `adminDesk.applications.*` keys are gone (review P3-10).
- **Bar**: board Admin-guichet's dark bar is kept as the project's glass `BarFrame` (glass rule on floating elements), with « GUICHET », « À traiter » / « Boutiques » (hidden on a phone, as on the board) and the admin's name.

## Security Questions (answers)

- **Who may act, where enforced?** Every guichet route is on `@Roles('ADMIN')` controllers (`admin/shop-applications.controller.ts`, `admin/callback-requests.controller.ts`; `roles-coverage.spec.ts` and `privileged-routes.e2e-spec.ts` cover them). The role is re-read from the database by the access-token guard, and a revoked session is refused (02-06's `sid` check, proved on a desk route in `shop-review.e2e-spec.ts::a signed-out admin cookie is refused`). The own-application rule is in `ShopReviewService.pendingOf`/`setCheck`, inside the decision's transaction. The owner's reopen takes the account from the session only.
- **Hostile input, validated where?** Reasons and notes: DTO (`class-validator`, trimmed, 10–500, no `\p{Cc}\p{Cf}`) before the service; rendered as React text (never HTML) on the desk and escaped in the email's HTML (`composeMail`). Ids: `ParseUUIDPipe` (404 in the API's shape); the check name: `ParseEnumPipe` (400). Raw SQL (`FOR UPDATE`, the callback query) is parameterised.
- **Private data?** Owner's email, full phone and the callback's full number only in `@Roles('ADMIN')` responses; the deleted owner's name and email are never sent; the mail failure log holds no address (tested). Nothing new on public routes; the admin message group is sent only to `/admin`.
- **Proof**: `apps/api/test/shop-review.e2e-spec.ts` (criteria 2–8, own application, ticks, two admins at once, deleted owner, HTML reason), `apps/web/__tests__/admin-desk.test.tsx`, `shop-rules.spec.ts`; red→green shown for `OWN_APPLICATION` (the check removed: `expected 403 "Forbidden", got 200 "OK"`). Round 1 adds `phone-verification.e2e-spec.ts` (callbacks), `shop-decision-mail.spec.ts`, the forced races, and red→green for each fix (tasks.md Result). The deletion hook runs in identity's transaction: a failure rolls the deletion back (`account-deletion-hooks.e2e-spec.ts`).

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

Revert the merge. Decisions already taken stay in `Store.status` and `AuditEntry`; without this story the admin can only approve (03-01). The index migration is undone by a human, on the database where the merge is reverted:

```bash
cd apps/api && psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261202120000_audit_action_index.down.sql
```
