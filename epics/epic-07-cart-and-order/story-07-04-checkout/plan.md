# Plan — Story 07-04

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`Order` delivery snapshot columns and CHECK, `DeliveryAddress`) and its rollback file;
- `apps/api/src/orders/{checkout.controller,checkout.service,checkout.dto,handover-choice}.ts` (+ `handover-choice.spec.ts`), `orders.service.ts` (creation takes the choice), `delivery-addresses.ts`;
- `apps/api/src/shops/public` (`deliveryOptions`, from 07-03), `apps/api/src/cart/public`;
- `packages/shared/src/phone.ts` (Cameroon E.164; reuse the shops' phone rule of 03-02 if it already lives there);
- `apps/api/test/checkout.e2e-spec.ts`;
- `apps/web/app/(reader)/checkout/page.tsx`, `apps/web/components/checkout/*`, `apps/web/lib/checkout.ts`, `apps/web/app/(reader)/cart/page.tsx` (link only), `apps/web/app/(reader)/orders/[ref]/page.tsx` (mode and address), `apps/web/proxy.ts`;
- `apps/web/__tests__/checkout.test.tsx`, `apps/web/messages/fr.json` (`checkout`);
- regenerated OpenAPI files.

Search anchors: the phone normalisation of story 03-02 (`rg -n "E164|e164|\\+237" apps/api/src packages/shared`), `deliveryOptions` (07-03), `POST /v1/orders` (07-01), `TapRow`, `GlassBar`, `AccountDeletionHooks`.

Execution mode: `STRICT` (personal data, money amounts, migration, order creation). Scout pre-step: `no`.

Avoid: `identity` internals and the `User` model (no phone on the user); `shops` internals; `/v1/me*`.

Validation focus: fee and total computed server-side from current options; stale choices refused; personal data scoped to the reader and not logged; the snapshot complete for stories 07-05 to 07-07.

## Technical Notes

- `handover-choice.ts` is a pure function `(options, choice, now) → { mode, feeXaf, snapshot } | { stale }`, tested on its own.
- The idempotency key of 07-01 now covers the whole choice: a repeat with another choice and the same key answers the first order (documented).

## Decisions

- **Addresses belong to `orders`**, not identity: they exist for orders (§14.4/14.5), and identity stays the auth module. A reader's saved addresses are deleted by an `AccountDeletionHooks` hook; orders keep their snapshot.
- **The phone is copied on the order** (`recipientPhone`) as well as on the address: the order's record must not change when an address is edited or deleted.
- **No payment UI before epic 08**: the button keeps the board's words « Payer N F » because epic 08 plugs the payment drawer behind it. Until then it creates the order and shows « paiement à venir ». *(décidé par le propriétaire le 07/12/2026)*
- **Terms accepted = `termsAcceptedAt`** on the order (§10.2 « conditions acceptées »). The texts are linked, not copied. The policy page itself is epic 09's dispute policy.

- **Buyer phone** *(owner, 07/12/2026, question 8)*: no code at checkout; asked with the first address, saved with it and copied on the order. The data carries the later verification: `DeliveryAddress.phoneVerifiedAt` (null here) and `Order.recipientPhoneVerified` (false here), so a later story can verify the WhatsApp number through epic 03's `phone-verification` module and `PhoneCodeSender` with no change to orders already placed. Not a story of this epic: `docs/ideas.md`.

## Security Questions (for the STRICT review)

- Who may act: the signed-in reader on their own cart, addresses and orders.
- Hostile input: every free-text field bounded and trimmed; the phone normalised; `zoneId` and `addressId` checked to belong to the cart's shop and to the reader; amounts never accepted from the client.
- Private data: names, phones, addresses never in logs, never in another reader's answer, never visible to the shop before payment (07-06).

## Test Plan

- TDD: `handover-choice.spec.ts` (each mode, stale fee, stale zone, past slot), e2e for amounts, snapshot, addresses, ownership, pause.
- Web Vitest: mode switch (delivery ↔ pickup changes step 02 and the total), saved address prefill, phone error, the 409 refresh.
- Browser: `cdt` with an existing test account, delivery then pickup, at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | delivery snapshot and total | `apps/api/test/checkout.e2e-spec.ts::delivery to Bastos: fee, total, snapshot` |
| 2 | pickup | `apps/api/test/checkout.e2e-spec.ts::pickup slot in the snapshot` |
| 3 | stale fee | `apps/api/test/checkout.e2e-spec.ts::fee changed after load: 409, old order unchanged` |
| 4 | uncovered district, phone, terms | `apps/api/src/orders/handover-choice.spec.ts`; `apps/api/test/checkout.e2e-spec.ts::validation` |
| 5 | saved addresses | `apps/api/test/checkout.e2e-spec.ts::address saved, prefilled, at most 5` |
| 6 | ownership and deletion | `apps/api/test/checkout.e2e-spec.ts::reader B never sees A's addresses; deletion hook` |
| 7 | paused shop | `apps/api/test/checkout.e2e-spec.ts::paused shop 409`; `apps/web/__tests__/checkout.test.tsx::paused` |
| 8 | boards | `apps/web/__tests__/checkout.test.tsx::delivery and pickup`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the rollback file (`psql -1`): drops `DeliveryAddress` and the `Order` snapshot columns (refused while an order holds delivery data unless the operator confirms the loss), deletes its `_prisma_migrations` row. Saved addresses are lost.
