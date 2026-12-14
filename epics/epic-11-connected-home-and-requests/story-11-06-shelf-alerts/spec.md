# Story 11-06 — Alertes de l'étagère : prix en baisse, retour en stock

## User Value

A reader keeps copies on their shelf because they are not ready to buy yet. When one gets cheaper, or a copy that had run out is back on the shelves, they hear about it on WhatsApp, at most once a week for prices. They do not have to check every day.

**Must land first:** stories 11-01, 11-02 and 11-03 (consent and the « Prix en baisse » / « Livre de retour en stock » switches).

## Requirements

- Data (migration): `ShelfItem` gains:
  - `seenPriceXaf` (the price when added, then the last price announced);
  - `seenInStock` (boolean);
  - `priceDropNotifiedAt?`, `backInStockNotifiedAt?`.

  Existing rows are filled from their listing at migration time.
- Rules (`shelf`, TDD):
  - **price drop:** the listing's current price is at least 5 % and at least 200 F under `seenPriceXaf`. At most one `SHELF_PRICE_DROP` message per reader per 7 days, gathering every dropped copy (« Americanah baisse à 7 500 F, et 1 autre »). `seenPriceXaf` then becomes the announced price. A price going up leaves `seenPriceXaf` where it is (criterion 2: a rise then a fall back near the old price is no deal);
  - **back in stock:** `seenInStock` false and the copy available again (available stock > 0, epic 05's rule) → one `SHELF_BACK_IN_STOCK` per copy, at once, then `seenInStock` true. Going out of stock sets it false silently;
  - a withdrawn or deleted listing is never announced.
- A sweep every 15 minutes (`@Cron`, job constant next to the shelf). It reads prices and availability through `catalog/public` (`CatalogCopiesService` / `hasStock`), never `listings` or `inventory` internals, and calls `notifications/public` `notify()`. Consent, kinds and opt-out are applied there (11-03).
- `shelf/public` is created and exports, for 11-07, the reader's shelf count and their latest unannounced drops (« 12 envies · 1 baisse »).
- Web `/shelf` (board Favoris): a dropped copy shows its old price struck through, « Prix en baisse », until the reader opens the shelf. The ShelfItem's `seenPriceXaf` is not changed by opening; only the badge is dismissed (`priceDropSeenAt`).

### Update 13/12/2026 (see the epic's Revision)

- The 15-minute sweep runs under 14-04's cron lock and is listed in `cron-lock-coverage.spec.ts`.
- Messages go in the reader's language (one template per kind and language).
- Prices come from `catalog/public` as today; a copy whose shop is suspended (epic 10) or withdrawn by the owner is not « back in stock ».

## Acceptance Criteria

- [x] Given Aïcha's shelf holds « Americanah » at 9 000 F, when Page 237 lowers it to 7 500 F and the sweep runs, then one `SHELF_PRICE_DROP` is queued for her naming 7 500 F; given another drop two days later, then nothing is sent until 7 days have passed since the first.
- [x] Given a drop of 100 F on 9 000 F, then nothing is sent; given a rise to 10 000 F then a fall to 9 500 F, then nothing is sent (no drop below 9 000 F minus the threshold).
- [x] Given a shelf copy whose available stock went to 0, when Page 237 restocks it, then one `SHELF_BACK_IN_STOCK` is queued; given it runs out and comes back twice, then one message each time it comes back, at most one a day per copy (review round 2: a checkout hold that keeps expiring sends one message a day).
- [x] Given Aïcha turned « Prix en baisse » off (11-03), when a drop happens, then the row is `SKIPPED · KIND_OFF` and `seenPriceXaf` still moves, so no backlog is sent when she turns it on.
- [x] Given `pnpm run lint:deps`, when `shelf` imports `listings` or `inventory` internals, then it fails.
- [x] Given `/shelf` at 390 px and 1440 px with a dropped copy, when rendered, then it shows the struck-through price and « Prix en baisse ».
- [x] Given two instances running the sweep at the same moment, when both start, then one sends and the other skips, and no reader gets the same alert twice.

## Edge Cases

- The copy held in a cart (epic 07): available stock is the measure, so a copy fully held is « out » for this rule. A hold that expires can bring it « back », once.
- Two sweeps overlapping: conditional updates on `seenPriceXaf` / `seenInStock`, so one message.
- A reader without consent: the baseline still moves, nothing is queued as sent.

## UX

Board Favoris, Favoris-mobile (the price line). shadcn `Badge`.

## Out of Scope

Alerts on a book across all shops (per-book « Prévenez-moi »: not on any board); email.
