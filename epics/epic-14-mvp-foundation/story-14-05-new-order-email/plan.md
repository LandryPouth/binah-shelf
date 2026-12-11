# Plan — Story 14-05

## Implementation Context

No bethl source (binah's own mail module). Binah targets: `apps/api/src/orders/*` (the `PAID` transition's after-commit hook, 07-06's `markPaid`), `apps/api/src/common/mail/templates.ts` (new template, fr/en), `apps/api/test/new-order-email.e2e-spec.ts`; if a flag column is needed, a migration on `Order` (`sellerNotifiedAt`) — prefer the existing status history row as the idempotency key.

Execution mode: `STANDARD` (no money moves; one email). Scout pre-step: no.

Search anchors: `deliver-later.ts` (how password-reset sends after commit), `webLink`, 07-06's `markPaid`.

## Decisions

- **After commit, never inside**: the order's state never depends on the mail provider.
- **No buyer phone or address in the email**: personal data stays behind the seller's session.

## Test Plan

- TDD e2e with a spy `MailSender`: one email per paid order, none on retry, none on expiry/cancel, English for `en`, failure does not roll back.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | one email per paid order | `apps/api/test/new-order-email.e2e-spec.ts::one email, idempotent` |
| 2 | mail failure keeps PAID | `apps/api/test/new-order-email.e2e-spec.ts::sender fails` |
| 3 | owner's language | `apps/api/test/new-order-email.e2e-spec.ts::english owner` |
| 4 | no personal data | `apps/api/src/common/mail/templates.spec.ts::new order mail has no phone or address` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge (and its migration's rollback file if a column was added).
