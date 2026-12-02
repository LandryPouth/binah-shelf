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
- **An unapproved shop is no storefront** (human, 02/12/2026): `GET /v1/seller/store` answers 404 `NO_STORE` unless the session's user owns an APPROVED shop, so `/seller` shows « Vous n'avez pas encore de boutique » → `/sell/onboarding`, where an application under review shows where it stands. One place: `StoreChangeRequestsService.ownShop` (`status: 'APPROVED'`).
- **The leave guard catches in-app links only** (human, 02/12/2026): no `beforeunload` (it would show the browser's own dialog: no native browser components). A closed tab or the back button lose unsent edits. One place: `apps/web/components/storefront/use-leave-guard.ts`. The decision is only about which navigations are caught.
- **A request holds the diff, computed twice**: at sending (only fields that differ from live, else 400 `NO_CHANGE`) and at approval against the live values read then (a value already live is skipped; the journal line `SHOP_PROFILE_CHANGED` holds exactly what was written, before/after). A refusal is journaled too (`SHOP_PROFILE_CHANGE_REFUSED`).
- **One module, two spaces**: `StoreChangeRequestsModule` (shops/public, no controller) is imported by `SellerModule` (`seller/store.controller.ts`) and `AdminModule` (`admin/store-change-requests.controller.ts`), so each route sits under its space's `@Roles` (roles-coverage.spec.ts).
- **Concurrency**: one PENDING per shop by a partial unique index (two sends at once: 201 + 409 `CHANGE_PENDING`); every decision and the seller's cancel are updates conditional on PENDING (the loser gets 409 `NOT_PENDING`, or 404 `NO_PENDING_CHANGE` for the cancel).
- **A deleted account's pending request is cancelled** in the deletion's transaction (02-06's `AccountDeletionHooks`).
- **The leave prompt is an AlertOverlay** (review round 1, spec Edge Cases; no board shows this prompt): alert drawer on a phone, alert dialog on desktop, with three ways out: « Rester sur la vitrine » (cancel), « Abandonner les changements », « Envoyer pour validation ». AlertOverlay (packages/ui) gained an optional `alternative` action for the middle one, so the one overlay component keeps serving every confirmation. Text typed in an open editor but not applied counts as unsent; « Envoyer » applies it first, or leaves the editor showing what is wrong. A send that comes too late (a request already waits, or the shop is no longer the seller's) keeps the seller on `/seller`.
- **Lengths count like the database** (review round 1): every text of a request or a decision is measured in code points (`CharLength`, `apps/api/src/common/validation/char-length.ts`), as Postgres `char_length` does, not with validator.js `isLength`, which skips variation selectors. An approval checks the values again (`unfitFields`) and answers 409 `CHANGE_INVALID` instead of failing on a CHECK; the admin then refuses it.
- **`GET /v1/seller/store` carries the shop's `status`** (spec): always `APPROVED`, since any other shop answers 404 `NO_STORE`.
- **Layout from the boards**: the « ✎ Modifier » pens are glass pills laid on the dashed outline, top right (board Vendeur-vitrine `.pen`). « À propos » and « Ce que vous vendez surtout » sit left, « Infos pratiques » right, as on board Boutique (what clients see). Board Vendeur-vitrine puts « Infos pratiques » left of « Derniers avis », and reviews have no data yet (epic 07).
- **« Vos derniers changements sont en ligne. »** after an approval: nothing in the spec asks for it beyond « the seller follows the request's status », so it shows only until the seller starts new changes. Pending and refused show as the spec says.
- **« À propos » keeps paragraphs**: line breaks kept (`tidyAbout`, shared), other control/format characters refused; shown with `white-space: pre-line`, as text. On `/stores/<slug>`, « À propos » shows `about`, else the tagline as before.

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
| 4 | admin diff and validate | `apps/api/test/store-change-requests.e2e-spec.ts::approval writes the diff and journals it`; `apps/web/__tests__/admin-desk.test.tsx::change request diff: « ancien → nouveau » for each field, the reason as text, the shop's history` |
| 5 | refuse with reason | `apps/api/test/store-change-requests.e2e-spec.ts::refusal needs a reason and leaves the shop` |
| 6 | ownership and roles | `apps/api/test/store-change-requests.e2e-spec.ts::own shop only, roles enforced` |
| 7 | no shop | `apps/web/__tests__/storefront.test.tsx::seller without a shop: the full-height state leads to « Ouvrir ma boutique »` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops `StoreChangeRequest`, `about` and `hours` (approved texts and pending requests are lost: say so first; changes already applied to other fields stay).
