# Tasks — Story 11-08

## Status: done

## Pre-Implementation

- [x] Stories 07-05, 07-06 and 07-07 landed on `develop` (check with `ai-flow status`); otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, board Vendeur-commande(-mobile) (buyer block), 07-05's order page, 07-07's parcel page, Trello card GkguzaAw
- [x] Targeted discovery: `rg -n "wa\.me|recipientPhone|tel:" apps packages --glob '!**/generated/**'`; how an external link is rendered with a shadcn `Button` under `check-native-elements`
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first: `whatsapp-link` test, `order-contact.e2e-spec.ts` (`contact.spec.ts` is 07-07's, reused)
- [x] `contactOpen`; `shops/public` `shopWhatsApp`; reader order DTO `contact`; seller parcel `phone` gated; OpenAPI regenerated (`heavy pnpm run generate:api`)
- [x] `whatsAppLink` in `packages/shared`; `whatsapp-contact.tsx` on the reader's order page and in the seller's buyer block; fr + en `orderContact` messages

## Validation

- [x] Commands of `plan.md` green, via `heavy` (one verify at close) — `binah-heavy ai-flow verify`, `.coding-flow/runs/2026-12-13T00-10-52-373Z-verify.json`
- [~] Browser at 390 px and 1440 px, `/fr` and `/en`, via `binah-heavy binah-serve` and `cdt`: a paid order (no link either side), then accepted (both links, message filled in)

## Result

Done — implementation, review (round 1 PASS, round 2 PASS, all findings fixed), merge of develop (12-02) and a green verify (`2026-12-13T00-10-52-373Z`); the browser check (criterion 7) is left to the run after landing, on the dev DB.

- Shared: `whatsAppLink` / `whatsAppDigits` (`packages/shared/src/whatsapp-link.ts`); the web keeps no status list of its own (it draws what the API gave).
- API: `GET /v1/orders/{ref}` gains `contact: { whatsapp } | null` (`orders.dto.ts` `OrderContactDto`, `orders.service.ts` `toDto`), gated by 07-07's `contactOpen`; `shops/public` `shopWhatsApp` (current `Store.phone`, digits, APPROVED only); `SellerParcelDto.shopName`. The seller's `buyer.phone` stays 07-07's gate; since review round 2 the buyer's `addressLine` and `landmark` follow the same gate (name and district only before « Accepter »). OpenAPI and client regenerated. No migration.
- Web: `components/orders/whatsapp-contact.tsx` (`ReaderWhatsApp` under the status of `/orders/{ref}`, `ShopWhatsApp` in the buyer block of `/seller/orders/{ref}`), shadcn `Button asChild` links, `target="_blank" rel="noopener noreferrer"`; `orderContact` messages fr + en, in the `orders` and `sellerParcel` client segments; `sellerParcel.buyer.whatsapp` / `phoneLater` removed (replaced).
- Targeted runs: `packages/shared/src/whatsapp-link.test.ts` 3/3; `apps/api/src/orders/contact.spec.ts` 1/1; e2e via `binah-heavy`: `test/order-contact.e2e-spec.ts` 6/6, with `orders`, `reader-orders`, `seller-parcel`, `checkout` e2e 37/37; web `__tests__/order-contact.test.tsx` 7/7 with `seller-parcel`, `orders`, `cart`, `checkout` 53/53; typecheck through the commit hook (api, web, shared, openapi-client); `lint:deps`, `check-messages`, `check-native-elements`, `check-tokens`, `check-project-name`, `api-check` clean; oxlint clean on the changed files.
- Existing fixtures (`cart`, `checkout`, `orders`, `seller-parcel` web tests) gained the new required fields (`contact: null`, `shopName`, `readerName`); 07-07's buyer-block test follows the new copy with the same assertions.
- Verify (`binah-heavy`, after the merge of develop): typecheck, test, lint, lint:deps green. Round 2 e2e `seller-parcel.e2e-spec.ts` 5/5 (address and landmark null before « Accepter »; run after the fix, the red run was not observed); web `seller-parcel`, `order-contact`, `orders`, `cart`, `checkout`, `client-messages` 76/76.
- Rollback: no migration; revert the story's commits (the API drops `contact` and `shopName`, the seller parcel gives the address again before acceptance).
- Not run: the browser check (see Human to-do).

## Acceptance Traceability

1. `apps/api/test/order-contact.e2e-spec.ts::paid order: contact null; accepted: the shop's digits`; `apps/web/__tests__/order-contact.test.tsx::reader page: paid shows the wait line and no wa.me; accepted shows the button`
2. `apps/api/src/orders/contact.spec.ts::is open for ACCEPTED and READY_FOR_HANDOVER only, of every status the machine has`; `apps/api/test/order-contact.e2e-spec.ts::six statuses, both sides: numbers only when open`
3. `apps/api/test/order-contact.e2e-spec.ts::reader B and another shop: 404/403, no number in the body`
4. `apps/api/test/order-contact.e2e-spec.ts::seller parcel: phone null when paid, set when accepted`; `apps/web/__tests__/order-contact.test.tsx::seller block: no tel or wa.me before Accepter`
5. `packages/shared/src/whatsapp-link.test.ts::wa.me digits and encoded text`; `apps/web/__tests__/order-contact.test.tsx::href decodes to the fr / en message, delivery and pickup, both directions`
6. `apps/api/test/order-contact.e2e-spec.ts::shop without phone, order without recipient phone: contact null`; `apps/web/__tests__/order-contact.test.tsx::no button when contact is null`
7. Browser check (outside verify): not run yet, see Human to-do.

### Rollback Notes

Revert the merge. No migration, no stored data; `contact` and `shopName` are additive response fields.

## Human to-do

- [ ] (before: deploy) Browser check of criterion 7 at 390 px and 1440 px, `/fr` and `/en`, via `binah-heavy binah-serve` and `cdt`: a paid order (no link on either side), then accepted (« Écrire à … sur WhatsApp » under the status and in the buyer block, WhatsApp opening with the message filled in); on the paid order, the page source holds no digit of the shop's number nor the buyer's street. Needs an existing reader and seller test account whose passwords are known; none was findable, and this run creates no account.
