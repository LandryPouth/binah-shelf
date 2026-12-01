# Plan — Story 03-07

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + one migration (`Store.about`, `Store.hours`, `StoreChangeRequest`);
- `apps/api/src/shops/{store-change-requests.service,store-change.rules}.ts`, `shops/public/index.ts`;
- `apps/api/src/seller/store.controller.ts` (`@Roles('SELLER', 'ADMIN')`);
- `apps/api/src/admin/store-change-requests.controller.ts` (`@Roles('ADMIN')`);
- `apps/api/src/shops/public-stores.{service,dto}.ts` (add `about`, `hours` to the public allowlist);
- `apps/api/src/common/mail/templates.ts` (two emails: change validated, change refused);
- `apps/api/test/store-change-requests.e2e-spec.ts`;
- `apps/web/app/(seller)/seller/page.tsx`, `apps/web/components/storefront/*` (reusing `apps/web/components/stores/*` of 03-05), `apps/web/components/admin/*` (a change-request row and its diff detail, beside 03-04's), `apps/web/lib/{seller-store,admin-shops}.ts`, `apps/web/__tests__/{storefront,admin-desk}.test.tsx`, `fr.json` (`storefront`, `adminDesk`);
- regenerated OpenAPI files.

Search anchors: `packages/shared/src/shops.ts` (03-03's rules), 03-04's desk rows, detail and decision form, 03-05's shop header components, `roles-coverage.spec.ts`.

Execution mode: `STRICT` (seller writes over an owned resource, an admin review that changes public data, a migration, audit). Scout pre-step: `no`.

**Before starting:** 03-03, 03-04 and 03-05 landed on the epic branch; merge it first.

Avoid: the onboarding pages and the application flow (an application before approval is not a change request).

Validation focus:
- the live shop is untouched until approval (criterion 2), and approval writes exactly the proposed fields, journaled (criterion 4);
- ownership by session on every seller route; admins cannot review their own request;
- the public allowlist grows by exactly `about` and `hours`.

## Security Questions (for the STRICT review)

- Who may act: the shop's owner (SELLER, or an ADMIN owner) on their requests, found by `ownerId = session user`; admins on others' requests.
- Hostile input: proposed values (the shared rules, only allowed keys), the reason and notes (lengths, rendered as text).
- Integrity: approval re-checks the request is still `PENDING` (conditional update) and applies it in one transaction with the audit entry.
- Proof: criteria 2–6 as e2e.

## Decisions

- **Change requests, not direct edits** (human, 01/12/2026): the live shop always holds admin-validated values.
- **A request holds only the changed fields**: the diff the admin reads is the request itself; a field changed meanwhile by an earlier approval is compared at review time.
- **The slug never changes**, even when the name does: shared links and the search index stay valid.
- **Hours as one line of text** (human, 01/12/2026).

## Test Plan

- TDD e2e for criteria 2–6 (owner, other seller, reader, admin, admin owner).
- Web Vitest for the edit-in-place, the reason prompt, the pending/refused states, the leave guard and the desk diff.
- Browser: `cdt` at 390 and 1440 px with an existing approved test seller and test admin: request → review → public page.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | storefront from the boards | `apps/web/__tests__/storefront.test.tsx::shows the shop without data-less blocks`; `cdt` |
| 2 | request keeps live values | `apps/api/test/store-change-requests.e2e-spec.ts::a pending request changes nothing public` |
| 3 | request rules | `apps/api/test/store-change-requests.e2e-spec.ts::reason, length, no change, one pending` |
| 4 | admin diff and validate | `apps/api/test/store-change-requests.e2e-spec.ts::approval writes the diff and journals it`; `apps/web/__tests__/admin-desk.test.tsx::change request diff` |
| 5 | refuse with reason | `apps/api/test/store-change-requests.e2e-spec.ts::refusal needs a reason and leaves the shop` |
| 6 | ownership and roles | `apps/api/test/store-change-requests.e2e-spec.ts::own shop only, roles enforced` |
| 7 | no shop | `apps/web/__tests__/storefront.test.tsx::seller without a shop` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops `StoreChangeRequest`, `about` and `hours` (approved texts and pending requests are lost: say so first; changes already applied to other fields stay).
