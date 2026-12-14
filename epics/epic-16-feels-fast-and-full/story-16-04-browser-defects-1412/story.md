# Story 16-04 — Défauts vus au navigateur le 14/12

## Status: done

Mode: **STANDARD** (web display fixes; one additive API field pair for the seller's handover, no migration).

Two browser catch-up passes on 14/12 (develop `e6d7043f`, public pages; develop `8d7c4223`, signed in on a copy of the dev database) found no P1, two P2 and eight P3. This story fixes them all, each with a test where a test can see it.

- **P2 — horizontal scroll on « Ajouter un livre ».** The hidden file input (`listing-photos.tsx`, and the same pattern in `request-cover.tsx`) is the shared `Input` with `className="sr-only"`; its own `w-full` wins over `sr-only`'s 1 px, so an absolutely placed input 1 435 px wide pushes the page sideways (97 px at 1440, 17 px at 390). Fix at the root: the shared `Input` drops its own box classes when it is visually hidden.
- **P2 — the seller's English pages write French.** `/en/seller/orders/BNH-1212-0008` reads « Pickup: Lundi 14 déc. · 9 h – 12 h » and « 8 500 F » where the reader's own page reads « 8,500 FCFA ». The seller's DTOs carry only the label frozen in French at the checkout; they gain the same facts as data the reader's order has had since 12-08 (`delay`, `pickupWindow`), and the seller's pages word them, and every price, through the page's locale (`useFormat`).
- **P3s:** the pickup order's help line speaks of delivery; « La cliente » for every buyer; a truncated status on « Mes commandes » at 390; French guillemets in English texts; « Ouvrir ma boutique » offered to a seller whose shop is approved; « Moi » marked current on `/requests`, and a grey rule stacked on the black tab line; the book page's fixed buy bar not in glass and over the last offer; a native scrollbar on the document at 1440.

Files: `packages/ui/src/components/input.tsx` (+ test), `apps/api/src/orders/{seller-parcel,seller-orders}.{dto,service}.ts`, `apps/api/src/orders/pickup-window.ts`, the seller parcel and parcels components, the reader order view, `messages/{fr,en}.json`, the account page, the requests page and tab bar, the book page's buy bar, the global styles.
Anchors: `sr-only`, `formatXaf`, `handoverLabel`, `useHandoverWords`, `pickupWindow`, `« `.
Avoid: any change of behaviour beyond the defect named; a new dependency; native elements (shadcn only).

## Acceptance Criteria

- [x] 1. Given the shared `Input` with `className="sr-only"` (a hidden file input), When rendered, Then it has none of its own box classes (`w-full`, `h-8`, padding, border), so it stays 1 px and no page scrolls sideways (`/seller/books/new` at 390 and 1440, the request cover).
- [x] 2. Given a seller's order (list and parcel page) in English, When shown, Then the pickup half-day and the delivery delay are written in English from `pickupWindow` / `delay` (the French label only when they are null), and every amount reads as the page's locale writes it (« 8,500 FCFA »).
- [x] 3. Given a reader's order in pickup, When its contact help line shows, Then it speaks of the pickup (where and when), never of a delivery place; a delivery order keeps its own line.
- [x] 4. Given the seller's parcel page in French, When it names the buyer, Then the words do not assume a gender (« le client »/« la cliente » replaced by a neutral wording).
- [x] 5. Given « Mes commandes » at 390 px in French, When a status is long (« Payée · en attente de la boutique »), Then it is shown whole (wraps), never cut by an ellipsis.
- [x] 6. Given the English messages, When read, Then no text uses French guillemets « »; English quotes instead.
- [x] 7. Given a signed-in seller whose shop is approved (or suspended), When `/account` shows, Then it links to their shop space instead of « Ouvrir ma boutique » → `/sell/onboarding`.
- [x] 8. Given `/requests` signed out, When the bottom tab bar shows, Then « Moi » (which opens the sign-in) is not marked current; and the sort tabs show one line under them, not a grey rule stacked on the black one.
- [x] 9. Given a book page at 390 px, When the fixed buy bar shows, Then it is in `.glass`, carries no stray line, and the page leaves room under the last offer so the bar never covers it.
- [x] 10. Given any page at 1440 px, When it scrolls, Then the document's scrollbar follows the project's rule (no native bar) unless hiding it breaks keyboard or screen-reader scrolling, in which case the choice and its reason are in Decisions.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Decisions

- **P2 hidden input, at the root.** The shared `Input` keeps only its caller's classes when they hold `sr-only`, instead of fixing `listing-photos` and `request-cover` one by one: any future hidden file picker is safe. A search found no other shadcn component given `sr-only`.
- **P2 seller words from facts, not from the frozen label.** The seller DTOs (`SellerParcel`, `SellerOrderRow`) gain `delay` and `pickupWindow`, nullable and additive, computed as the reader's order computes them (`pickupWindow()` moved to `orders/pickup-window.ts`, shared by the three services). The web's `useHandoverWords` moved out of `order-view.tsx` to `components/orders/handover-words.ts`, used by the reader and the seller. `handoverLabel` stays as the fallback for an old order without the facts. Every seller price goes through `useFormat().price` (no `formatXaf` left in the web). The parcel page shows a delivery's delay in its buyer block (« Livraison le lendemain », the same words as the reader's order), so `SellerParcel.delay` reaches a screen (review round 1).
- **P3 help line by mode.** Two keys (`readerHintDelivery`, `readerHintPickup`) replace `readerHint`; two static `t()` calls so the messages check sees both keys.
- **P3 neutral buyer.** « La cliente » → « Destinataire » (the parcel's block title) and two sentences rephrased without the buyer as subject. English already said « the customer ».
- **P3 status pill wraps.** `OrderStatus` lets its label wrap (`min-h-6.5 py-1 leading-tight`, no `truncate`) rather than a shorter label: the words stay those of the mockup, the reader page uses the same pill. Its radius is the `field` token (14 px, ≥ half its 26 px line) instead of `rounded-full`: one line still reads as a pill, two lines as a soft block, never an oval (review round 1).
- **P3 seller's account link.** The page reads the session's role (`SELLER`, set when the team approves the shop) as a UX hint only: the seller layout and the API still decide. A shop approved after the token was issued shows « Ouvrir ma boutique » until the session renews (the onboarding page already handles an existing shop). An ADMIN gets the seller space link too: the seller layout lets SELLER and ADMIN in (review round 1).
- **P3 « Moi » signed out.** `activeReaderTab(url, signedIn)`: signed out, « Moi » opens the sign-in, so a public page of its group marks no tab. Signed in, `/requests` keeps « Moi » current (it is reached from there).
- **P3 one rule under the requests tabs.** The grey border moves from the `ScrollArea` to the `TabsList` (`min-w-full`), and the current tab's line is laid on it (`after:-bottom-px` instead of the shadcn `-5px`), overriding the list's `h-8` with `h-auto`. After review round 1 the fix lives in the shared `line` variant of `Tabs` (`packages/ui`): a line list sizes to its triggers (`group-data-horizontal/tabs:h-auto`) and the active line sits at `-1px` (only line tabs show it), so `/orders` had the same two lines and is fixed by the same rule; `/requests` drops its local overrides. The seller settings side menu, the third line bar, keeps its `h-8` explicitly (no border, look unchanged).
- **P3 book buy bar.** `GlassBar` gains `floating` (the `.glass` of the islands, outer hairline) for an island above the tab bar; full-width bars keep `.glass-panel` (whose inset rim is the likely stray line on a rounded island). The article's bottom room grows from `pb-24` to `7rem + safe area`, computed from the bar's top (160 px) minus the page frame's 64 px.
- **P3 document scrollbar: hidden.** Hiding it (`scrollbar-width: none` and `html::-webkit-scrollbar { display: none }`) changes only its drawing: keyboard, screen reader, wheel and the window-driven bars keep working, so the rule « no native bar » applies. A ScrollArea around the page was not chosen: it would move scrolling off the window (sticky bars, scroll-driven bars, the footer's observer, scroll restoration). Cost: a mouse user no longer sees the page's position by a bar.

## Review findings

### Round 1 — PASS (sécurité/spec)

- [x] P2 apps/web/components/orders/orders-list.tsx:128-130 — /orders has the same tab-rule defect as /requests (bare `h-auto` loses to `group-data-horizontal/tabs:h-8`, two lines) — fixed in the shared `line` variant of `packages/ui/src/components/tabs.tsx` (`h-auto`, active line at `-1px`); /requests local overrides removed; delivery-settings keeps `h-8` explicitly. Test: `orders.test.tsx::one rule under the tabs, as on « Demandes »…`.
- [x] P3 apps/web/components/orders/order-status.tsx:28 — wrapped pill looked oval with `rounded-full` — `rounded-field` (radius token, 14 px). Test: `orders.test.tsx::a long status wraps…` asserts it.
- [x] P3 apps/web/components/seller/parcel/parcel-view.tsx:187 — `SellerParcel.delay` reached no screen — the buyer block shows the delivery's delay from `useHandoverWords().delay` (FR/EN). Test: `seller-parcel.test.tsx::a delivery shows its delay in the page's language…`.
- [x] P3 apps/web/app/[locale]/(reader)/account/page.tsx:43 — ADMIN got the onboarding link — ADMIN treated like SELLER (the seller layout admits both); stale-session case kept in Decisions. Test: `account-page.test.tsx::a seller whose shop is approved…` covers ADMIN.
- [x] P3 tests only mirror classes for criteria 8 and 9 — real browser pass at 390 and 1440 done (see Result). It found three more defects, fixed in the same round with tests:
  - [x] `/fr/requests` with an empty tab: the shared `EmptyState` opens on its own 2 px ink rule 8 px under the tab bar, a second line under the tabs. Fix: `mt-8` on the board's empty state. Test: `requests-page.test.tsx::never a blank tab…`.
  - [x] `/fr/orders`: the first row's own `border-t` drew a second grey rule 10 px under the tab bar. Fix: the list drops the first row's top border. Test: `orders.test.tsx::one rule under the tabs, as on « Demandes »…`.
  - [x] `/en/seller/orders/<ref>` read « Pickup: orders.slot »: `useHandoverWords` (moved to the seller's client page by this story) needs `orders.slot`, `orders.weekdays` and `orders.delays`, which the page did not send to the browser. Fix: added to `CLIENT_NAMESPACES.sellerParcel`. Tests: `seller-parcel.test.tsx::with only the messages the page sends the browser…` (fr and en), `client-messages.test.ts::« Préparer un colis » gets the handover's words only…`.

## Human to-do


## Acceptance Traceability

| # | Test |
|---|---|
| 1 | `packages/ui/src/components/input.test.tsx::drops its own box when visually hidden (sr-only), so it stays 1 px` |
| 2 | `apps/web/__tests__/seller-parcel.test.tsx::in English, the pickup half-day and the money are English (story 16-04)`; `apps/web/__tests__/seller-parcels.test.tsx::in English, the half-day, the delay and the total are English; French from the facts too (story 16-04)`; `apps/api/test/seller-parcel.e2e-spec.ts`, `apps/api/test/seller-orders.e2e-spec.ts` (`delay`, `pickupWindow`) |
| 3 | `apps/web/__tests__/order-contact.test.tsx::reader page: paid shows the wait line and no wa.me; accepted shows the button` |
| 4 | `apps/web/__tests__/seller-parcel.test.tsx::« Colis prêt »: the parcel reads READY, the page refreshes; the API's refusal is said` |
| 5 | `apps/web/__tests__/orders.test.tsx::a long status wraps, never cut (story 16-04: « Payée · en attente de la bout… » at 390 px)` |
| 6 | `apps/web/__tests__/messages-parity.test.ts::no French guillemets « » in en.json: English quotes “ ”` |
| 7 | `apps/web/__tests__/account-page.test.tsx::a seller whose shop is approved goes to the seller space, a reader to « Ouvrir ma boutique » (story 16-04)`; `apps/web/__tests__/account-notifications.test.tsx::an approved seller's link goes to the seller space, at both widths (story 16-04)` |
| 8 | `apps/web/__tests__/navigation.test.ts::signed out, « Moi » opens the sign-in: a public page of its group (/requests) marks no tab (story 16-04)`; `apps/web/__tests__/requests-page.test.tsx::one rule under the tabs: the list's border, the current tab's line laid on it (story 16-04)`; `apps/web/__tests__/orders.test.tsx::one rule under the tabs, as on « Demandes »: the list sizes to its tabs and the active line lies on its border (review 16-04)`; browser pass (Result) |
| 9 | `packages/ui/src/components/glass-bar.test.tsx::a floating island above the tab bar wears the floating glass, never the panel's inner rim`; `apps/web/__tests__/book-page.test.tsx::the phone's bar floats in the islands' glass, and the page keeps room under its last offer (story 16-04)` |
| 10 | `packages/ui/src/styles/document-scrollbar.test.ts::no native bar on the document at any width: hidden in Firefox and in Chrome/Safari, the window still scrolls` |

## Result

- Verify environment: the first `binah-heavy ai-flow verify` (commit `a4d2300c`) ran on the shared `binah2_test`, which carried three migrations from other branches that are not merged yet (up to `20261214150000_admin_second_factor`, 52 against this branch's 49). 16 API tests failed in 3 files (shelf, account deletion hooks), none in this story's code; the two named files pass 16/16 on the private `binah31_test`. The coordinator approved this: the verify was run again on `binah31_test` (`TEST_DATABASE_URL` explicit, through `heavy`), and the stray migrations are being removed from `binah2_test`.

- Browser pass (review round 1, cdt, servers through `binah-heavy binah-serve` on `binah32_browser`, a copy of `binah30_browser` at develop's 49 migrations, so nothing unmerged; scratch password on the existing `test.reader`, `test.seller.0703` and `test.admin` accounts in that copy only). Results, after the three fixes above:
  - `/fr/requests`, signed out, 390 and 1440: a single rule under the tabs. The list is 44.8 px tall (44 px tab plus the 0.8 px border), the active line sits at `-1px` on the border, and the ScrollArea has no border. The empty state's ink rule is 32 px lower. « Moi » is not marked current.
  - `/fr/orders` (reader), 390 and 1440: the same single rule, and the first row has no top border. The long statuses (« Paiement non reçu · livres remis en rayon ») wrap onto two lines at 390 with a 14 px radius, a soft block, not an oval.
  - `/en/books/les-impatientes` at 390: the buy bar is `.glass` with only an outer hairline and no inner rim (no stray line). The offers scroll clear above it.
  - `/en/seller/books/new` at 390 and 1440: no sideways scroll, and the hidden file input is 1 px wide.
  - `/en/seller/requests`: no « », only “ ”.
  - `/en/seller/orders`: « Pickup at the shop · Monday 14 Dec · 09:00 – 12:00 », « 8,500 FCFA ».
  - `/en/seller/orders/BNH-1212-0008`: « Pickup: Monday 14 Dec · 09:00 – 12:00 », the money in « FCFA ». The French page reads « Destinataire », « Retrait : Lundi 14 déc. · 9 h – 12 h ».
  - `/fr/account`: as the seller, « Aller à mon espace vendeur » → `/fr/seller`; as a reader, « Ouvrir ma boutique sur Binah Shelf » → `/fr/sell/onboarding`.
  - Any page at 1440: the scrollbar width is 0. PageDown still scrolls the window (0 → 726 px).
  - `/fr/seller/settings` (the third line-tab bar, through the shared variant) at 390 and 1440: unchanged look, the active line just under its tab.
  - Not seen in the browser: the copy holds no delivery order (the delay on the parcel page) and no reader pickup order that is paid or accepted (criterion 3's help line). Both are covered by the unit tests named in the traceability table.

- Closing verify (review round 1, commit `be837163`, `heavy` with `TEST_DATABASE_URL` → the private `binah31_test`): typecheck, test, lint and lint:deps pass. Review round 1: PASS (0 P0, 0 P1, 1 P2, 4 P3, all fixed), plus three defects found by the browser pass, fixed with tests.

### Rollback Notes

- Revert; no migration. The two DTO fields are additive (nullable): an older web ignores them.
