# Plan — Story 03-04

## Implementation Context

Likely files:
- `apps/api/src/admin/shop-applications.controller.ts` (refuse, request changes, ticks, detail, callback requests), `apps/api/src/shops/{shop-review.service}.ts` and `shops/public/index.ts`;
- `apps/api/src/audit/{audit.service}.ts` (read the history of a subject), `audit/public/index.ts`;
- `apps/api/src/common/mail/templates.ts` (three decision emails);
- a migration only if the ticks need columns (`identitySeenAt/By`, `rccmSeenAt/By`, `standPhotoSeenAt/By`) — or ticks as `AuditEntry` rows read back, no migration (prefer this; record the choice);
- `apps/api/src/identity/access-token.provider.ts` and `identity/public` (only if the second assumption is confirmed);
- `apps/api/test/shop-review.e2e-spec.ts`;
- `apps/web/app/(admin)/admin/page.tsx`, `apps/web/components/admin/{desk,desk-row,application-detail,decision-form}.tsx`, `apps/web/lib/admin-shops.ts`, `apps/web/__tests__/admin-desk.test.tsx`, `apps/web/messages/fr.json` (`adminDesk`);
- regenerated OpenAPI files.

Search anchors: `MailSender` and `templates.ts`; 03-01's approve transaction; `roles-coverage.spec.ts`; 02-03's « Accepted risk » in `epics/epic-02-accounts/story-02-03-roles/plan.md`.

Execution mode: `STRICT` (admin decisions, role grant, audit, possibly an identity change). Scout pre-step: `no`.

Avoid: `apps/web/app/(reader)/stores/**` (03-05); the seller space (03-07).

Validation focus: every decision journaled in the same transaction; reason rules server-side; 401/403/409; the mail failure path; nothing of the admin view (email, phone) reachable by a non-admin.

## Security Questions (for the STRICT review)

- Who may act: admins only, role re-read from the database; with the second assumption, a revoked session refused.
- Hostile input: reasons and notes (length, rendered as text), ids (UUID).
- Private data: owner's email and full phone only in admin responses; never logged.
- Proof: criteria 2–8 as e2e.

## Decisions

- **Ticks as audit entries**, if it holds: what was seen, by whom and when, is exactly an audit record; no extra columns.
- **Email, not WhatsApp, for decisions** (pending the human's answer).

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
