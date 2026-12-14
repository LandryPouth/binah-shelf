# Story 11-07 — L'accueil connecté

## User Value

A signed-in reader opens Binah Shelf and finds what concerns them:
- the order on its way;
- the request that came true;
- the shelf price that dropped;
- the shops of their city;
- a short selection « Pour vous, cette semaine », chosen by simple rules from their tastes, their shelf and their orders, with « Pourquoi ? » to see and change those tastes.

Signed-out visitors keep the public home.

**Must land first:** stories 11-04 and 11-06, and the whole of epic 07 (`orders/public`: statuses and the delivery snapshot). This story is its own root.

## Requirements

- Data (migration): `ReaderTaste(userId, taste, createdAt)`, unique. The tastes (owner decision 4, recommended answer):
  - the 7 rayons (`Rayon`);
  - `ENGLISH` (« En anglais »);
  - `USED` (« Livres d'occasion »).
- New module `home` (index `## Boundaries`), API `GET /v1/me/home` (session guard, `cache-control: private, no-store`), answering:
  - `greeting`: first name, today's date in Douala time, the reader's city: their last delivery address (07-04), else their last request's city, else none. Owner decision 6;
  - `picks`: « Pour vous, cette semaine », 4 in-stock books. Each matches at least one taste or a rayon of the shelf or of past orders. Never a book already on the shelf or bought. Ordered by the number of signals matched, then recent arrivals; stable for the week (`weekStart` of `home-week.ts`) so the list does not jump on each visit. Each pick carries a `match` percentage only if the board's « 96 % » can be computed honestly (signals matched ÷ signals); otherwise no number;
  - `tiles`:
    - « En route »: the latest order `PAID`, `ACCEPTED` or `READY_FOR_HANDOVER`, with title, shop, the mode's delay label, « Suivre → » to the order page; hidden if none;
    - « Demande exaucée »: the latest found request (11-04), « 2 boutiques ont Le Monde s'effondre · dès 5 500 F »;
    - « Mon étagère »: « Americanah baisse à 7 500 F · 12 envies · 1 baisse » from `shelf/public`, or the count alone;
    - « Dans votre ville »: « 3 libraires à Yaoundé · Page 237 est ouverte », from `shops/public` and the shops' hours (03-07); hidden with no city.

    A tile with nothing to say is left out: never an empty tile.
  - `similar`: « Parce que vous avez aimé <livre> »: 5 in-stock books sharing the rayon or the author of the reader's latest bought or shelved book;
  - `tastes`: the chosen ones and the sentence « Ce qu'on retient » built from them, e.g. « Vous lisez surtout des romans, souvent d'occasion. »;
  - `shops`: « Vos libraires », the shops of past orders and shelf copies, each with the count of its arrivals this week and « Vitrine ». No clips, no events (Phase 2).
- Data (migration): `ProductView(userId, bookId, viewedAt)` (owner decision 5). `POST /v1/me/views { bookId }` (session guard) records a signed-in reader opening a book page, at most one row per reader, book and day; signed-out visitors record nothing. A daily job purges rows older than 90 days. Views are never exposed to shops and go with the account's `home` hook. They are one more pick signal: the rayon and author of books opened recently.
- `PUT /v1/me/tastes { tastes[] }`: the reader's own; « Mettre à jour » refreshes the picks at once (outside the weekly stability).
- Web `/`:
  - signed in → the connected home (boards Accueil-connecte, Accueil-connecte-mobile); signed out → today's public home, unchanged;
  - eyebrow « Vendredi 27 novembre · Bastos, Yaoundé », « Bonjour, Aïcha. », the tagline, « Mon étagère · 12 », « Chercher un livre »;
  - « Pour vous, cette semaine » and « Pourquoi ? », the bento tiles (the only cards allowed by RULES.md), « Parce que vous avez aimé … · Tout voir → », « Ce qu'on retient » with the chips and « Affiner mes goûts », « Vos libraires »;
  - the dialog « Vos goûts » (board Accueil-connecte-gouts-mobile: a drawer on a phone) with toggle chips, the sentence (owner decision 5: « Calculé à partir de vos goûts, de votre étagère, de vos commandes et des livres que vous avez ouverts. Rien n'est partagé avec les boutiques. » / « Based on your tastes, your shelf, your orders and the books you opened. Nothing is shared with shops. »), « Plus tard », « Mettre à jour »;
  - « Le fil » is not built;
  - a new reader with no signal sees the tiles that apply and « Dites-nous ce que vous aimez » opening the dialog, instead of picks.

### Update 13/12/2026 (see the epic's Revision)

- « En route » shows « Livraison » or « Retrait à la boutique » (07-08) and the delay from the order's handover facts in the reader's language (12-08); never a carrier or `SELLER_PARTNER_DELIVERY`. Once accepted, it may link to 11-08's « Écrire à la boutique ».
- The greeting's date and every count use the shared format module in the reader's locale; tiles and dialogs exist in fr and en.
- The `ProductView` purge (90 days) runs under 14-04's cron lock.
- Book cards use epic 15's cover rule (book cover, else the cheapest copy's main photo), landed before this story.

## Acceptance Criteria

- [x] Given Aïcha with tastes ROMANS and USED, 12 shelf copies, and an `ACCEPTED` next-day delivery order from Page 237, when she opens `/`, then she sees « Bonjour, Aïcha. », 4 picks none of which is on her shelf or bought, the « En route » tile « Ville cruelle · Page 237 · Livraison » with « Livraison le lendemain » (never a frozen « Demain », see plan Decisions), and « Mon étagère · 12 »; given a signed-out visitor, then the public home, from `GET /v1/home`.
- [x] Given the same reader the next day, when `/` reloads, then the picks are the same; given she changes her tastes and taps « Mettre à jour », then the picks change at once.
- [x] Given no order in progress, no found request and no city, when `/` renders, then those tiles are absent, never empty.
- [x] Given reader B, when calling `GET /v1/me/home` or `PUT /v1/me/tastes`, then only B's data is read or written; given no session, then 401; and the answer is never cached publicly.
- [x] Given Aïcha opens « Americanah » twice today and a signed-out visitor opens it, when views are read, then one row for Aïcha and none for the visitor; given a 91-day-old view, then the daily purge removes it; given reader B, then B's picks never use Aïcha's views.
- [x] Given `pnpm run lint:deps`, when `home` imports another module's internals, or a module imports `home`, then it fails.
- [x] Given `/` signed in at 390 px and 1440 px, when rendered with the seed, then it follows the mockup's bento layout (boards Accueil-connecte and Accueil-connecte-mobile: tiles of different sizes on one grid, without « Le fil »), « Vos goûts » matches Accueil-connecte-gouts-mobile, and every text exists in French and English.
- [x] Given an accepted delivery order, when the connected home renders in `/en`, then « En route » reads « Delivery » with the delay in English, and no carrier name shows.

## Edge Cases

- A pick that sells out during the week is replaced on the next read (the stable week chooses among in-stock books only).
- The home's statements are bounded like the public home's (`HOME_STATEMENT_TIMEOUT_MS`). If one block fails, it is left out and logged, so the page still renders (the public home's pattern).
- A deleted account's tastes go with the `home` hook.

## UX

Boards Accueil-connecte, Accueil-connecte-mobile, Accueil-connecte-gouts-mobile, Etats. shadcn `Card` (bento only), `Overlay`, toggle chips.

## Out of Scope

« Le fil », follows, clips, events (Phase 2); AI recommendations; showing views to shops or anyone else; the « arrive demain / remis » lanes and the code (epic 09).
