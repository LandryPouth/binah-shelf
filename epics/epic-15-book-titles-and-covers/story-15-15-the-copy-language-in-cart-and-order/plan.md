# Plan — Story 15-15

## Implementation Context

- Execution mode: **`STANDARD`**. Risk: **medium**. One additive, nullable column and one more value compared before an order is written; the rest is reading and text. No amount, no hold, no status, no access rule, no personal data. It can refuse an order, never change one. The review looks first at `orders.service.ts` and the migration.
- Starts from 15-11 (`cc44a673`). Needs neither 15-13 nor 15-12. The files shared with them are named below; the second to land merges.
- Private test database: `binah-heavy` makes it by itself, since the branch carries a migration.

## Every place that names a chosen copy

Read in the code on 31/12/2026. **Full** and **short** are the spec's two forms.

| # | Place | Code | Reads | Form | Why |
|---|---|---|---|---|---|
| 1 | cart line | `components/cart/cart-line.tsx` | the copy, live | full, always; short in names and toast | where the reader checks |
| 2 | « Aussi chez » | `cart-view.tsx` (suggestion) | live | full, always; short in the button's name | adds to the cart without the book page |
| 3 | another shop's cart | `cart-conflict.tsx`, `add-to-cart.tsx`, `books/[slug]/page.tsx` | the page's offer | short | one sentence |
| 4 | checkout summary, computer | `checkout-view.tsx`, `SummaryLine` | live | full, always | last look before paying |
| 5 | checkout, phone | `checkout-view.tsx`, header | live | one line of languages, always | the phone lists covers only, hidden from screen readers |
| 6 | reader's order | `cart/order-view.tsx` | the order | full | the record |
| 7 | « Mes commandes » | `orders/orders-list.tsx` | the order | short | a line of titles |
| 8 | « Remettre au panier », missing titles | `orders/order-actions.tsx` | the order | short | a toast |
| 9 | home, « En route » | `connected-home.tsx`, `orders/home-read.ts` | the order | short | a tile |
| 10 | seller's parcel | `seller/parcel/parcel-view.tsx` | the order | full; short in the tick's name | the right copy leaves the shop |
| 11 | « Vos colis » | `seller/parcels/parcels.tsx` | the order | short | a line of titles |
| 12 | dispute: reader, shop, owner | `disputes/{reader,shop}-dispute.tsx`, `admin/disputes/owner-dispute.tsx` | the order | full | « not the book ordered » is judged on it |
| 13 | dispute's thread, refunded titles | `disputes/dispute-thread.tsx` | the order | short | a sentence |
| 14 | new-order email to the shop | `orders/new-order-mail.ts`, `mark-paid.ts` | the order | short, owner's language | a sentence; the parcel says it in full |
| 15 | kept books | `shelf-view.tsx`, `listing-card.tsx` | live | full, only when it differs; short in the heart's name | a small card that opens the page |
| 16 | home, « baisse à » | `shelf.service.ts`, `connected-home.tsx` | live | short | a tile |
| 17 | WhatsApp `SHELF_PRICE_DROP`, `SHELF_BACK_IN_STOCK` | `shelf/shelf-alerts.sweep.ts` | live | short, message's language | the template's first variable gains words; no template to approve again |

**Left alone, and why**

| Place | Why |
|---|---|
| WhatsApp `ORDER_*`, `DISPUTE_*`, and the text prepared for « Écrire à… » | they name the order's ref, no book |
| `REQUEST_FOUND`, `REQUEST_ANSWERED`, « Mes demandes » | the copy is not chosen yet: the book page stands between; `foundMessage` is 15-12's |
| owner's order search (`admin/orders/owner-order.tsx`) | it finds an order to confirm a handover, it judges no copy |
| admin catalogue, reports, « Mes livres », stock and its history, a shop's page | the seller's or the owner's view of a copy for sale, or before the choice |
| drawn covers, the kept books' spines | decorative, hidden from screen readers |
| PDF, CSV, exports | none exist |

## Decisions

- **The order keeps the language: `OrderItem.language`.** The line is already a copy of the facts (title, ISBN, condition, price). Reading the live copy would change a paid order when the seller corrects the language (15-13), and lose it when the copy is deleted.
- **A column of its own**, not words added to `editionLabel`: that label is stored in French, and is shown nowhere the reader looks.
- **No backfill.** `Book.language` today is not proof of what was sold: it may have been corrected, and a deleted copy has none. Showing nothing is true; a guess on a record is not.
- **The cart is compared with its languages.** `POST /v1/orders` already refuses a cart whose lines or total are not the ones shown. A seller's correction during the checkout would otherwise freeze « en » for a reader who read « Français ».
  - `cartKey`'s lines become `listingId:quantity:language`, `-` when unknown. The old form `listingId:quantity` is still accepted and compared as today, so a page opened before the deployment is not blocked.
  - Refused: a lock on the copy's language while it is in a cart. A cart holds nothing.
- **Absent is not null.** A field missing from an older answer says nothing; `null` before paying says « Langue non précisée ».
- **One helper for each side**: `copyTitle(locale, title, language, quantity?)` for the short form, on `languageName`. The API has its own `common/format.ts` and does not import `@binah/shared`; the web's goes there. The same table of cases tests both.
- Lists gain `languages: (string | null)[]`, one per title in the same order, beside `titles`, which does not change: an older page keeps working.

Made while building (31/12/2026):

- **08-02 (Orange Money) landed after this spec; the code wins, and nothing in it moves.** The payment page, « Payer » of an existing order and the payment view name no book. The payments module reads neither `cartKey` nor the order lines' titles or languages. The checkout request keeps its duplicate check: the same `idempotencyKey` answers the order already made before the cart is compared; a `CART_CHANGED` writes nothing, so the same key sends the corrected cart (both in `checkout.e2e-spec.ts`).
- The comparison takes either form: the lines with the languages read under the copies' locks (the ones about to be frozen), or the lines without a language.
- One case is refused once: a checkout page of the new web whose « Payer » reaches an API instance of before this story (a rolling deploy, or an API rolled back) sends a key that API cannot read (400). Reloading the page fixes it: that API names no language, so the page sends the old form.
- The new-order email and « Vos colis » list an order's lines by title, then by line id, so `titles` and `languages` always match.
- The parcel's line is written condition · language · shelf in the component: `sellerParcel.gather.shelf` is removed (a message value cannot be the element that carries the hidden label).
- The reader's dispute page lists books only in its form (several books and a reason that asks which): the language is on each listed book. Once the dispute is open, it names books only in the thread's refunded titles, in the short form. No list was added.

### Assumptions

- Assumption (unconfirmed): the language is always said on the rows where one copy is checked or picked, and only when it differs from the site's in lists, button names and messages.
- Assumption (unconfirmed): « Langue non précisée » is said before paying, and nothing on an order.
- Assumption (unconfirmed): past orders are not filled in.
- Assumption (unconfirmed): a language corrected between the checkout page and « Payer » refuses the order once, like a price.
- Assumption (unconfirmed): the kept books and their messages belong here: they name one copy the reader chose.
- Assumption (unconfirmed): the phone's line says « Langue : non précisée » when no book of the cart gives a language.

## Targets

### Migration `<date>_order_item_language`

```sql
SET LOCAL lock_timeout = '5s';
ALTER TABLE "OrderItem" ADD COLUMN "language" TEXT
  CONSTRAINT "OrderItem_language_iso" CHECK ("language" ~ '^[a-z]{2}$');
```

- Nullable, no default: the table is not rewritten. The lock on `"OrderItem"` lasts the time of reading a small table for the CHECK. A lock not obtained in 5 s applies nothing: deploy again.
- Migrate first, then deploy: the old code writes null and never reads the column.
- Rollback (`prisma/rollbacks/`): the old code first, then `DROP COLUMN "language"`. The languages kept since are lost; nothing else depends on them.
- Its date must follow the last migration on the base when it lands (15-12 has two of 31/12). No order between them matters.

### API

- `catalog/in-stock-copies.ts`: `CopyFacts.language`, in `copyFacts`. `catalog-copies.service.ts`: `copies` and `toCopy`. `catalog-copies.dto.ts`: `ListingCopyDto.language: string | null` (cart, « Aussi chez », kept books; « Mes demandes » receives it and ignores it).
- `orders/checkout.dto.ts`: `CART_KEY`, `CART_KEY_MAX` (three characters more per line), `cartKeyOf`; `orders.service.ts`: the comparison on the facts read under the copies' locks, `language` in the created lines and in the order's `select`; the end of `cartChanged`'s sentence.
- `language` in the `select` and DTO of: `orders.dto.ts` (line), `seller-parcel.{service,dto}.ts`, `dispute-facts.ts`, `disputes/{disputes,owner-disputes}.{service,dto}.ts`, `home-read.ts` (`onItsWay`), `reader-orders.service.ts` (`languages`, and `unavailable`), `seller-orders.{service,dto}.ts` (`languages`).
- `common/format.ts`: `languageName`, `copyTitle`. `orders/new-order-mail.ts`, `mark-paid.ts`, `shelf/shelf-alerts.sweep.ts`, `shelf/shelf.service.ts` (the drop's `language`).
- Then `pnpm run generate:api`.

### Web

- `components/catalog/copy-language.tsx` (new): the full line, with its hidden label; `packages/shared/src/format.ts` and `lib/format.ts`: `copyTitle`.
- The seventeen places above. `lib/checkout.ts`: `cartKeyOf`, the old form when the answer has no `language`.
- `messages/{fr,en}.json`: `copyLanguage.*`, the end of `CART_CHANGED`; `lib/client-messages.ts` for the client components.
- No native element and no new shadcn component: text only.

### Shared with other stories

- `books/[slug]/page.tsx`: 15-13 and 15-12 edit it. Here, only `language` beside `title` in the two `copy={…}` given to `AddToCart`.
- `catalog/in-stock-copies.ts`: 15-12 adds the printing's title to the page's offers. Here, only `copyFacts`.
- `common/format.ts`, `languageName`: 15-12's `foundMessage` needs it too; the first to land writes it.

### Not touched

`inventory/`, `cart.service.ts`'s rules, `mark-paid.ts`'s transaction, `order-transitions.ts`, `requests/`, amounts, `titles`.

## Tests that will move, and why

- Exact answers and bodies in `cart`, `orders`, `checkout`, `seller-parcel`, `disputes`, `shelf` e2e tests: one more field.
- `test/fixtures/cart-world.ts`, `cartKeyOfView`: the new form. One case keeps the old one.
- Any other test that changes is a bug in the code.

Moved while building, each because the spec changes what is answered or said:

- `cartKey` expected as shown: `checkout.e2e-spec.ts` (`:1:fr`), web `checkout.test.tsx` (`SHOWN_KEY`, the `cartKeyOf` case).
- One more field expected: `orders.e2e-spec.ts` (the new order's line), `reader-orders.e2e-spec.ts` (`unavailable`), `seller-orders.e2e-spec.ts` (the row), `shelf.e2e-spec.ts` (three items), `disputes-admin.e2e-spec.ts` (new assertion).
- `shelf-alerts.e2e-spec.ts`, « price drop once a week »: the English message about a French copy now says « Americanah (French) » (criterion 9).
- `client-messages.test.ts`: `/shelf` also receives the `copyLanguage` group.
- Web fixtures gain `language` / `languages` / `dropLanguage`, required by the generated types; `null` where the file renders `/en` or matches the parcel's line exactly, so their assertions stay as they were.

## Test Plan

```bash
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/checkout.e2e-spec.ts
binah-heavy pnpm --filter @binah/api exec vitest run --config ./vitest.config.e2e.ts test/migrations/order-item-language.e2e-spec.ts
pnpm --filter @binah/web exec vitest run __tests__/cart.test.tsx __tests__/checkout.test.tsx __tests__/seller-parcel.test.tsx
pnpm run generate:api
binah-heavy ai-flow verify --story    # once, at the end
```

## Acceptance Traceability

| # | Criterion | Proof (`file::test`) |
|---|---|---|
| 1 | the cart's rows, « Aussi chez » | `apps/api/test/cart.e2e-spec.ts::each line and each « Aussi chez » copy says its printing's language…`; `apps/web/__tests__/cart-one-shop.test.tsx::each row says its copy's language…`, `::in English: “French”…`, `::an API of before…`, `::« Aussi chez » says each book's language…` |
| 2 | names and toast | `apps/web/__tests__/cart-one-shop.test.tsx::two copies of one title are told apart by ear…`, `::on /en, the French copy is the one named…` |
| 3 | the checkout, both widths | `apps/web/__tests__/checkout.test.tsx::each summary line says its language…`, `::one language is said in the singular…`, `::one of them unknown…`, `::in English: “Languages: French, not given”` |
| 4 | a language corrected before paying | `apps/api/test/checkout.e2e-spec.ts::a language corrected between the page and « Payer »…`, `::a language corrected while « Payer » waits for the copies…`, `::a page opened before the deployment…`; `apps/api/test/cart.e2e-spec.ts` (read again); `apps/web/__tests__/checkout.test.tsx::« Payer » sends the languages the page showed…`, `::an API of before…` |
| 5 | the order keeps it | `apps/api/test/orders.e2e-spec.ts::the order's line keeps the copy's language…`; `apps/api/test/seller-parcel.e2e-spec.ts::the parcel says each book's language as ordered…`; `apps/api/test/disputes.e2e-spec.ts::story 15-15: the dispute names each book’s language…`; `apps/web/__tests__/orders.test.tsx::the order page says each line's language from the order…` |
| 6 | no language | `apps/api/test/orders.e2e-spec.ts`, `seller-parcel.e2e-spec.ts`, `reader-orders.e2e-spec.ts`, `seller-orders.e2e-spec.ts` (the null cases of the tests above); `apps/web/__tests__/orders.test.tsx::no language kept…`; `apps/web/__tests__/seller-parcel.test.tsx::no language kept…`; `apps/web/__tests__/disputes.test.tsx::no language kept…`; `apps/web/__tests__/admin-disputes.test.tsx::the dispute's books say their language…` |
| 7 | the parcel, the disputes | `apps/web/__tests__/seller-parcel.test.tsx::each book says its language beside its condition…`; `apps/web/__tests__/disputes.test.tsx::the reader's form and the shop's page…`; `apps/web/__tests__/admin-disputes.test.tsx::the dispute's books say their language…` |
| 8 | the lists | `apps/api/test/reader-orders.e2e-spec.ts::« Mes commandes » and « Remettre au panier »…`; `apps/api/test/seller-orders.e2e-spec.ts::each row gives its titles’ languages…`; `apps/api/test/connected-home.e2e-spec.ts::« En route » names the language ordered…`; `apps/web/__tests__/orders.test.tsx::« Mes commandes » names…`, `::in English, the French copy…`, `::« Remettre dans le panier » names…`; `apps/web/__tests__/seller-parcels.test.tsx::each title names its language…`; `apps/web/__tests__/connected-home.test.tsx::« En route » and « baisse à »…`; `apps/web/__tests__/disputes.test.tsx::the refunded titles…` |
| 9 | email, shelf messages and card | `apps/api/src/orders/new-order-mail.spec.ts::names each copy’s language…`; `apps/api/src/common/format.spec.ts`, `packages/shared/src/format.test.ts` (the same cases); `apps/api/test/new-order-email.e2e-spec.ts::two copies of one title…`; `apps/api/test/shelf-alerts.e2e-spec.ts::both shelf messages…`; `apps/web/__tests__/shelf.test.tsx::an English copy says nothing on the English page…`, `apps/web/__tests__/shelf.test.tsx::a card says its language only when it differs…` |
| 10 | another shop's cart | `apps/web/__tests__/cart-one-shop.test.tsx::another shop's cart: the window names the English copy` |
| 11 | the migration | `apps/api/test/migrations/order-item-language.e2e-spec.ts::orders unchanged with no language; old code still writes and reads…` |
| 12 | browser check | done (31/12/2026): see `tasks.md`, `## Result` |

## Situations for the review

1. A language corrected at each instant between opening the checkout and the order's commit: what is frozen is what the page showed, or the order is refused.
2. The same « Payer » sent twice (its idempotency key) after a `CART_CHANGED`.
3. The old page on the new API, the new page on the old API, the old API on the new database.
4. A copy with no language, from the cart to the email.
5. The two « Deep Work » in one cart, by ear only.

## Review findings

### Round 1 — PASS

- [x] 1. P2 `components/disputes/reader-dispute.tsx`: a one-book order shows neither title nor language on the reader's dispute page (criteria 5, 7). Fixed: a line per disputed book, in the form (one-book order) and once the dispute is open.
- [x] 2. P2 `books/[slug]/page.tsx`: no test holds the language given to « Ajouter au panier », in `Offers` and in `OffersBar`. Fixed: two cases in `book-page.test.tsx`, each seen failing without its prop.
- [x] 3. P3 `lib/client-messages.ts`: no assertion on the `copyLanguage` group of `orderDispute` and `sellerParcel`.
- [x] 4. P3 `components/checkout/checkout-view.tsx`: on `refused`, only a toast: a page newer than the API that answers keeps failing until a reload. Fixed: `router.refresh()`; the form's state is kept.
- [x] 5. P3 `orders.service.ts`: the old `cartKey` form has no end date: a Human to-do line.
