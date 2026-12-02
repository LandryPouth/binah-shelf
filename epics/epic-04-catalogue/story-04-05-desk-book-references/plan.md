# Plan — Story 04-05

## Implementation Context

Likely files:
- `apps/api/src/admin/{book-references.controller,book-reference-review.service}.ts` (queue, detail, decisions; holds the transaction);
- `apps/api/src/catalog/public/index.ts` + `catalog/edition-review.ts` (approve, correct, merge, refuse inside a given transaction client);
- `apps/api/src/listings/public/index.ts` + `listings/listing-moves.ts` (move to an edition, back to draft, main photos for thumbnails, inside a given transaction client);
- `apps/api/src/common/mail/templates.ts` (refusal and merge emails);
- `.dependency-cruiser.cjs` (admin → `catalog/public`, `listings/public`);
- tests: `apps/api/test/book-reference-review.e2e-spec.ts`, `apps/api/src/roles-coverage.spec.ts`, `apps/web/__tests__/admin-catalog.test.tsx`;
- web: `apps/web/components/admin/{desk,reference-row,reference-detail,merge-picker}.tsx`, `apps/web/lib/admin-references.ts`, `fr.json` (`adminCatalog`).

Search anchors: 03-04's `shop-review.service.ts`, `shop-decision-mail.ts`, `NOT_PENDING`, `AuditService`, `desk.tsx`, `MailSender`.

Execution mode: `STRICT` (admin authorisation, audit, a merge rewriting listings across two modules in one transaction). Scout pre-step: `no`.

**Before starting:** story 03-04 merged on `develop`, then `develop` merged into the epic branch; otherwise stop.

Avoid: 03-04's shop decisions and onboarding pages; `apps/web/app/(seller)/**` (04-06).

Validation focus: every decision journaled in the same transaction; merge atomicity; 401/403/409; the email failure path; no proposer data (email) outside admin responses.

## Security Questions (for the STRICT review)

- Who may act: ADMIN re-read from the database; revoked sessions refused (02-06).
- Hostile input: reasons and corrected fields bounded and rendered as text; target ids UUID and checked approved.
- Integrity: a merge never leaves a listing pointing at a deleted edition (FK, transaction, test with a forced failure).

## Decisions

- Décidé par l'humain le 02/12: Valider, Corriger puis valider (journaled before/after), Fusionner into an approved reference (listings move), Refuser with a 10–500-character reason (listings back to draft; email and « Mes livres »); merging two approved references is epic 10.
- Merge exists at both levels (même édition / autre édition de ce livre), because with `BookEdition` a pending proposal can duplicate an edition or only a work (asked by the coordinator to state the level).
- Audit actions: `REFERENCE_APPROVED`, `REFERENCE_CORRECTED`, `REFERENCE_MERGED`, `REFERENCE_REFUSED`, subject `BookEdition`.

## Test Plan

- TDD e2e criteria 2–10 (admin, seller, outsider; forced failure inside the merge); Vitest for rows and detail; `cdt` at 390 and 1440 px with an admin test account.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | desk rows | `apps/web/__tests__/admin-catalog.test.tsx::reference rows oldest first`; `cdt` |
| 2 | validate | `apps/api/test/book-reference-review.e2e-spec.ts::validate publishes waiting copies` |
| 3 | correct then validate | `apps/api/test/book-reference-review.e2e-spec.ts::correction journaled before and after` |
| 4 | merge same edition | `apps/api/test/book-reference-review.e2e-spec.ts::merge into an edition moves copies` |
| 5 | merge as another edition | `apps/api/test/book-reference-review.e2e-spec.ts::merge into a work keeps the edition` |
| 6 | refuse | `apps/api/test/book-reference-review.e2e-spec.ts::refusal needs a reason and drafts copies` |
| 7 | not pending | `apps/api/test/book-reference-review.e2e-spec.ts::approved references cannot be decided` |
| 8 | access | `apps/api/test/book-reference-review.e2e-spec.ts::decision routes answer 401 and 403`; `roles-coverage.spec.ts` |
| 9 | mail failure | `apps/api/test/book-reference-review.e2e-spec.ts::refusal survives a mail failure` |
| 10 | merge atomic | `apps/api/test/book-reference-review.e2e-spec.ts::a failed merge moves nothing` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; decisions already taken stay in statuses and `AuditEntry`; pending references wait again (approve them by script if the desk is reverted for long).
