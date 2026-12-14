# Plan — Story 11-08

## Implementation Context

Likely files:
- `apps/api/src/orders/contact.ts` (+ `contact.spec.ts`, both from 07-07): `contactOpen(status)`, reused;
- `apps/api/src/orders/orders.service.ts` / its order DTO (07-05's `GET /v1/orders/{ref}`): `contact`;
- `apps/api/src/orders/seller-orders.*` (07-07's parcel read): the buyer's `phone` gated;
- `apps/api/src/shops/public/index.ts` + `shops/shop-contact.ts`: `shopWhatsApp(storeId)` → digits or null (APPROVED shops only);
- `apps/api/test/order-contact.e2e-spec.ts` (new): statuses × both sides, ownership;
- `packages/shared/src/whatsapp-link.ts` (+ test), `packages/shared/src/orders.ts` (the open statuses, for wording);
- web: `apps/web/app/[locale]/(reader)/orders/[ref]/*` (07-05's page), `apps/web/app/[locale]/(seller)/seller/orders/[ref]/*` and its buyer block (07-07), a small `components/orders/whatsapp-contact.tsx` used by both;
- `apps/web/messages/{fr,en}.json` (`orderContact`);
- `apps/web/__tests__/order-contact.test.tsx`;
- regenerated OpenAPI files.

Search anchors: `wa.me` (07-07's buyer block), `recipientPhone`, `Store.phone` / `phone` in `shops`, `ORDER_STATUS` labels in `packages/shared/src/orders.ts`, `ownApprovedShop`, the 07-05 order DTO, `check-native-elements` (how an external link is rendered with a shadcn `Button`).

Execution mode: `STRICT` (personal data — the shop's private number and the buyer's phone — released by a status rule, on two roles' routes). Scout pre-step: `no`.

Avoid: `apps/api/src/notifications`, `common/phone-messages`, `meta-webhook` (nothing is sent); `phone-verification`; the text guard of 14-02; the order statuses and transitions themselves (`order-transitions.ts`).

Validation focus: no number before `ACCEPTED`, on either side, in any answer; the link built from the API's digits only; the message in the tapping user's language.

## Technical Notes

- `contact` is computed in the read's transaction from the order's current status, so a cancel and a read never disagree.
- `shopWhatsApp` reads `Store.phone` (E.164, verified in 03-02) and strips `+`. `orders` → `shops/public` is already allowed (epic 07 boundaries); no new rule.
- The web builds the URL with `whatsAppLink(contact.whatsapp, t('orderContact.readerDelivery', {...}))`; the API sends digits, not a URL, so the message stays a next-intl message.

## Decisions

- **« Confirmée par la boutique » = `ACCEPTED`** (07-06's « Accepter »): the first status where the shop has said yes; `PAID` is only the payment. `READY_FOR_HANDOVER` stays open (07-07). Source: owner's decision of 12/12/2026 read against 07-06's statuses.
- **Lives in epic 11 as story 08, listed last, run first** (orchestration, 12/12/2026): the owner asked for epic 11, first in order. `ai-flow` reads a story's `s<N>` label from its position in `## Stories` and `nextStoryNumber` is 08; listing it first, or numbering it 11-00, would relabel s1–s7, break the drawn tree, and displace 11-01 as the walking skeleton. As its own root that needs nothing from 11-01–11-07, it can start before them as soon as 07-05/07-06/07-07 land; the index says so.
- **No message through Binah's WhatsApp adapter**: a `wa.me` link is opened by the person; Binah stores nothing and needs no Meta account or template. The simulated adapter of 11-01 is unrelated.
- **Phones released, not shown**: the reader never sees the shop's number as text (only the link); the shop sees the buyer's masked number and « Appeler » (07-07's board), from `ACCEPTED` only. Supersedes 07-07's buyer block showing the phone on a `PAID` order.
- **Message language = the tapping user's UI language**, not the other side's: the sender writes it, and can edit it in WhatsApp before sending.
- **Supersedes 14-02's « Reaching the shop will go through a future in-app chat, a separate epic »** *(owner, 12/12/2026: pas de chat interne)*.
- **The rule is 07-07's `contactOpen` in `apps/api/src/orders/contact.ts`, reused as is** (implementation, 12/12/2026): 07-07 landed it before this story ran, with its spec `contact.spec.ts`; no `contact-open.ts` is added, so there is one rule. The reader's `contact` and the shop's `buyer.phone` both go through it. The web keeps no copy of the list (review round 1): it draws the button when the API gave a number, the wait line on `PAID` without one, nothing otherwise; a number `whatsAppDigits` rejects draws nothing instead of throwing. The API alone gives or withholds a number.
- **The « Votre commande vous attend à la boutique : . » case cannot happen** (review round 1): the `Order_handover_snapshot` CHECK forces `pickupAddress` on a `CUSTOMER_PICKUP` order, and story 07-01 orders carry no `recipientPhone`, so the shop's pickup message always has an address; the `?? ""` is a type guard only.
- **`contact` is computed in the read, not inside its transaction**: `OrdersService.read` reads the order then maps it (`toDto`), as 07-05 does for the pickup address; a status that changes between the two reads is at worst one read late, never a number given for a status that was closed when read. The plan's « in the read's transaction » is not needed for that.
- **`shopWhatsApp` lives beside `shopPickup` (`shops/shop-pickup.ts`)**, not in a new `shop-contact.ts`: the same « what an order reads of its shop now » family, exported through `shops/public`. It gives digits only while the shop is `APPROVED`; a shop sent back to `CHANGES_REQUESTED` or refused no longer gives its number (e2e « a shop no longer approved »).
- **The shop's message needs the shop's name**: `SellerParcelDto` gains `shopName`, from the order's own snapshot (`OrderItem.storeName`, as the reader's page shows it) rather than reading `Store` again.
- **An order of story 07-01 (no recipient) greets with the account's first name** on the reader's side: the page passes the session user's name, the recipient's first word wins when there is one. The shop's side has no phone for it, so no button and no wait line (it is already accepted).
- **The shop's wait line names the buyer** (« Le numéro de Mireille s'affiche… », spec criterion 4) and replaces 07-07's `sellerParcel.buyer.phoneLater`; 07-07's « WhatsApp » label becomes « Écrire à {firstName} sur WhatsApp ». 07-07's web test follows the new copy (same assertions: no link before acceptance, the link to the buyer's digits after).
- **Open, for epic 09 (owner's question, not decided here)**: whether the button stays after the handover, during a dispute or after a refund. The code follows the spec: `contactOpen` lists `ACCEPTED` and `READY_FOR_HANDOVER` only, so any status epic 09 adds is closed until epic 09 adds it to `CONTACT_OPEN` (the web keeps no copy since review round 1).
- **The buyer's street and landmark wait for « Accepter » too** (review round 2, 13/12/2026): the spec says that before acceptance the shop's block reads the name and the district only. 07-07 returned `addressLine` and `landmark` on a `PAID` parcel; `seller-parcel.service.ts` now gives them only when `contactOpen`, like the phone (owner's 12/12 decision lists the address among the details to protect). Tested by `seller-parcel.e2e-spec.ts` (paid → null, accepted → set) and `seller-parcel.test.tsx`.

## Security Questions (for the STRICT review)

- Who may act: the order's buyer (`GET /v1/orders/{ref}`, keyed on the session) and the owner of the order's approved shop (07-07's route); everyone else 404 / 403.
- Personal data: the shop's number and the buyer's phone leave the API only for `ACCEPTED` / `READY_FOR_HANDOVER`; never logged; never in a list route.
- Hostile input: none new (no request body); the URL is built from server digits and an encoded message.

## Test Plan

- TDD: `contact.spec.ts` (07-07, each status), `whatsapp-link` test (encoding, accents, `+` stripped).
- e2e: `order-contact.e2e-spec.ts` — six statuses × reader and shop; reader B and another shop; shop without phone; 07-01 order without recipient phone.
- Web Vitest: reader page `PAID` line vs accepted button; seller block gated; the `href` decoded in fr and en, delivery and pickup.
- Browser: `binah-heavy binah-serve`, `cdt`, reader and seller test accounts, an order moved to `ACCEPTED` with the dev script and « Accepter », 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | reader: closed when paid, open when accepted | `apps/api/test/order-contact.e2e-spec.ts::paid order: contact null; accepted: the shop's digits`; `apps/web/__tests__/order-contact.test.tsx::reader page: paid shows the wait line and no wa.me; accepted shows the button` — « no digit in the HTML » is proven at the API level (the e2e checks the whole body; nothing else in `OrderDto` carries `Store.phone`); the page source is checked by the browser check (Human to-do) |
| 2 | statuses | `apps/api/src/orders/contact.spec.ts::is open for ACCEPTED and READY_FOR_HANDOVER only, of every status the machine has`; `apps/api/test/order-contact.e2e-spec.ts::six statuses, both sides: numbers only when open` |
| 3 | others refused | `apps/api/test/order-contact.e2e-spec.ts::reader B and another shop: 404/403, no number in the body` |
| 4 | seller gated | `apps/api/test/order-contact.e2e-spec.ts::seller parcel: phone null when paid, set when accepted`; `apps/web/__tests__/order-contact.test.tsx::seller block: no tel or wa.me before Accepter` |
| 5 | link and message | `packages/shared/src/whatsapp-link.test.ts::wa.me digits and encoded text`; `apps/web/__tests__/order-contact.test.tsx::href decodes to the fr / en message, delivery and pickup, both directions` |
| 6 | missing numbers | `apps/api/test/order-contact.e2e-spec.ts::shop without phone, order without recipient phone: contact null`; `apps/web/__tests__/order-contact.test.tsx::no button when contact is null` |
| 7 | browser | browser check (outside verify), recorded in tasks.md `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration, no stored data.

## Review findings

### Round 1 — PASS (phone leaks / IDOR, then spec; fresh reviewer) — 0 P1

- [x] P3 apps/web/components/orders/whatsapp-contact.tsx:59 — web decides with `CONTACT_OPEN_STATUSES` (packages/shared/src/orders.ts:25), the API with its own list (apps/api/src/orders/contact.ts:9); no test ties them — fix: in `ShopWhatsApp`, decide on what the API returned (`parcel.buyer.phone` set → button; `PAID` → wait line; else nothing) and drop the shared list if unused, or add a parity test — done: `ShopWhatsApp` follows `buyer.phone` / `PAID`; shared list and its test removed (unused); test « seller block: follows what the API gave » (red then green)
- [x] P3 whatsapp-contact.tsx:34,66 — `whatsAppLink` throws during render on a bad number — fix: use `whatsAppDigits`, render nothing on null; test — done: `linkOrNull` via `whatsAppDigits`, both sides draw nothing on a bad number; test « a number that is not one… » (red then green)
- [x] P3 — « : . » edge case cannot happen (`Order_handover_snapshot` CHECK forces `pickupAddress`; 07-01 orders have no `recipientPhone`) — fix: one line in `## Decisions` — done: Decisions line added

### Round 2 — PASS (tests/spec, then bypass; fresh reviewer) — 0 P1 — second consecutive PASS

- [x] P2 apps/api/src/orders/seller-parcel.service.ts:152-157 + apps/web/components/seller/parcel/parcel-view.tsx:178-179 — buyer's `addressLine` and `landmark` shown to the shop before « Accepter », while the spec says « before, `phone: null` and the block reads the name and district only » — fix: return them only when `contactOpen(row.status)`; e2e PAID → null, web PAID → no « Adresse » / « Repère »; Decisions line (supersedes 07-07's landmark-before-acceptance)
- [x] P3 plan.md:6,46,56, tasks.md:14 + Result, spec Requirements — stale round-1 state (shared mirror, `contact-open.ts` names, old counts) — fix: update the lines
- [x] P3 traceability row 1 — « no digit in the HTML » is proven at the API level (e2e), not on the page — fix: say so in the row, and add « page source on a PAID order » to the browser-check Human to-do
