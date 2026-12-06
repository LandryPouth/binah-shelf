# Plan — Story 04-11

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma`, migration `<timestamp>_storefront_changes_live`, `apps/api/prisma/rollbacks/<same>.down.sql`, `apps/api/prisma/seed.ts` (no change-request sample);
- `apps/api/test/migrations/storefront-changes-live.e2e-spec.ts` (new; before-state: pending with every field, refused, cancelled);
- API: `apps/api/src/seller/{store.controller,seller.module}.ts` (`PATCH /v1/seller/store`), `apps/api/src/shops/{store-change-requests.service,store-change-requests.dto,store-change-requests.module}.ts` (become a storefront update service in `shops`, exported through `shops/public`), `shops/store-change-mail.ts` and `admin/store-change-requests.controller.ts` removed, `admin/admin.module.ts`, `shops/store-change.rules.spec.ts`, `apps/api/src/roles-coverage.spec.ts`;
- web: `apps/web/components/storefront/{storefront-editor,block-editor,use-leave-guard}.tsx`, `apps/web/lib/{seller-store,admin-shops,shops}.ts`, `apps/web/components/admin/{desk,desk-row,change-request-detail}.tsx`, `messages/fr.json`;
- tests: `apps/api/test/store-change-requests.e2e-spec.ts` → rewritten as `storefront.e2e-spec.ts`, `apps/web/__tests__/{storefront,admin-desk}.test.tsx`;
- generated: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`;
- docs: `epics/epic-03-shops/index.md` (dated note), `docs/design/README.md` (no board change: `Admin-guichet*` never drew the change rows).

Search anchors: `StoreChangeRequest`, `CHANGE_PENDING`, `NOT_PENDING`, `OWN_REQUEST`, `SHOP_PROFILE_CHANGED`, `changedFields`, `Envoyer pour validation`, `Pourquoi ce changement`, `Modification en attente`.

Execution mode: `STRICT`. Removing the approval step changes who decides what readers see on a shop page, a migration writes public shop data from stored JSON, and admin routes are removed. Scout pre-step: `no` (the anchors are the scout).

Avoid: shop applications and their review (03-01, 03-04: `shop-application*`, `shop-review*`); the phone and its verification (03-02); epic 04's catalogue stories.

Validation focus: ownership (the session's shop only, never a body id); 03-03's rules reused, not rewritten; one audit line per write in the same transaction; the migration's JSON → columns for every field type (text, enum, enum array); rollback.

## Security Questions (for the STRICT review)

- Can a shop that is not approved (pending, refused, draft) change its public profile? It must not (403).
- Does the update accept only the listed fields? Unknown fields → 400 (global pipe), and the slug, status, owner, phone are never writable.
- Is every change journaled with actor and before/after, so the owner can trace an abusive rename afterwards?

## Decisions

- **Décidé par le propriétaire le 05/12/2026:** storefront changes go online at once; the shop is still approved once at signup. This reverses 03-07's « every change after approval goes back to admin review » (human, 01/12/2026).
- In epic 04 as 04-11, as the coordinator asked: it belongs to the same « owner alone » simplification as 04-07 and 04-08. Epic 03 is done, and its index gets a pointer.
- « Pourquoi ce changement ? » goes. Reason: only a reviewer read it, and it is an obstacle with no value now (owner's MVP rule: drop what is an obstacle, keep what helps).
- Pending requests are applied, not dropped. Reason: the shop asked for them, they passed the same rules, and only the review is gone. Refused and cancelled ones are dropped, because they changed nothing. Approved ones are already in the audit journal.
- No admin after-the-fact tool: none exists besides review; the journal is the cheap trace and suspension is epic 10's.

## Test Plan

- TDD the migration test and e2e criteria 1–3 and 5–6, Vitest for the editor and the desk, `cdt` at 390 and 1440 px as a seller (publish) and an admin (desk).

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | publish at once, journaled | `apps/api/test/storefront.e2e-spec.ts::changes are public at once and journaled`; `apps/web/__tests__/storefront.test.tsx`; `cdt` |
| 2 | rules | `apps/api/test/storefront.e2e-spec.ts::invalid or empty changes are 400` |
| 3 | ownership and roles | `apps/api/test/storefront.e2e-spec.ts::only the session's approved shop`; `roles-coverage.spec.ts` |
| 4 | desk without change rows | `apps/web/__tests__/admin-desk.test.tsx::no change-request row`; `apps/api/test/storefront.e2e-spec.ts::removed routes are 404`; `cdt` |
| 5 | migration | `apps/api/test/migrations/storefront-changes-live.e2e-spec.ts::a pending request is applied, others dropped` |
| 6 | rollback | rollback then `prisma migrate deploy` on the test database, recorded in `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge and run `apps/api/prisma/rollbacks/<timestamp>_storefront_changes_live.down.sql` (empty table, enum, indexes and CHECK back; migration row deleted). It is lossy: applied changes stay and old requests are gone (no production database before epic 12).
