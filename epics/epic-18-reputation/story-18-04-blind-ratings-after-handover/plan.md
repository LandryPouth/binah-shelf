# Plan — Story 18-04

Written on 01/01/2027 on develop `4e4f9842`. Mode `STANDARD`, with the security questions below. Codable and mergeable alone, before or after 18-01: the spec said « 18-01 first », but nothing here reads a level, a fact or a file of it.

## Implementation Context

API (`apps/api`):
- new `src/reputation/ratings/`: `rating-rules.ts` (pure: window, tags per side, smoothed mean), `ratings.service.ts` (writes and own view), `store-ratings.service.ts` (public and shop reads), `ratings.controller.ts`, `seller-ratings.controller.ts`, `store-ratings.controller.ts`, `admin-ratings.controller.ts`, `ratings.dto.ts`, `ratings.module.ts` (+ specs, `rating-writes.spec.ts`);
- `src/reputation/public/index.ts`: exports `RatingsModule`;
- new `src/disputes/full-refunds.ts` (`fullRefundsAmong(db, orderIds)`), one line in `disputes/public/index.ts`;
- `src/common/throttler/per-user-limits.ts` (`perUserRating`, 20 an hour, `RATING_ACCOUNT_LIMIT`) with its spec, `common/config/env.ts`, `vitest.config.e2e.ts`; `common/errors/error-codes.ts`; `admin/journal-kinds.ts` (`RATING_HIDDEN`, moderation); `src/app.module.ts`;
- schema, `prisma/migrations/<date>_ratings/`, `prisma/rollbacks/<date>_ratings.down.sql`, `test/migrations/ratings.e2e-spec.ts`, `test/ratings.e2e-spec.ts`; OpenAPI regenerated.

`packages/shared/src`: new `ratings.ts` (tags, lengths), `errors.ts`, `audit.ts`, `index.ts`.

Web (`apps/web`): new `components/reputation/{rate-shop,rate-reader,store-ratings,shop-ratings,received-tags,hide-comment}.tsx`, `lib/ratings.ts`, `app/[locale]/(seller)/seller/ratings/page.tsx`; changed `app/[locale]/(reader)/orders/[ref]/page.tsx`, `components/cart/order-view.tsx` (a `children` slot under the header, one line), `app/[locale]/(seller)/seller/orders/[ref]/page.tsx` (one more child of `ParcelView`), `app/[locale]/(reader)/stores/[slug]/page.tsx`, `components/stores/store-page.tsx` (a `ratings` slot after the shelf), `app/[locale]/(reader)/account/page.tsx`, `components/account/my-account/account-view.tsx`, `app/[locale]/(seller)/seller/page.tsx` (one line), `lib/navigation.ts`, `lib/client-messages.ts`, `messages/{fr,en}.json` (`ratings`, `errors.RATING_*`, `journal.actions.RATING_HIDDEN`).

Root and docs: `.dependency-cruiser.cjs`, `docs/architecture.md`, `docs/product/business-rules.md`, `docs/legal/registre-des-traitements.md`, `docs/deployment.md` (the test variable).

Search anchors: `disputeOrder` (already public: parties, status, `handedOverAt`), `lockActiveAccount`, `ownApprovedShop`, `accountAuthors`, `firstNameAndInitial`, `PlainText`, `DisputeText`, `ListingModerationReasonDto`, `AdminReportsController`, `TapRow`, `useContactWarning`; bethl `smoothedStars`.

Avoid: an import of `reputation/reliability`; a rating in a level or a sort; saying to one side that the other has rated.

## Data

```prisma
enum RatingSide { READER SHOP }
enum RatingTag { WELL_PACKED ON_TIME AS_DESCRIBED COURTEOUS }

/// One side's rating of one order (story 18-04). @personal
model Rating {
  id         String      @id @default(uuid()) @db.Uuid
  orderId    String      @db.Uuid             // relation Order, Cascade
  side       RatingSide                       // who wrote it
  readerId   String      @db.Uuid             // the order's buyer; relation User, Restrict
  storeId    String      @db.Uuid             // relation Store, Restrict
  stars      Int?
  tags       RatingTag[]
  comment    String?
  createdAt  DateTime    @default(now())
  /// Public from this instant: 7 days and 5 minutes after the handover, or now once both have rated.
  publishAt  DateTime
  reply      String?
  repliedAt  DateTime?
  hiddenAt   DateTime?
  @@unique([orderId, side])
  @@index([storeId, side, readerId, createdAt])
  @@index([readerId, side, publishAt])
}
```

CHECKs:
- `Rating_stars`: READER has 1 to 5, SHOP none (`("side" = 'READER') = ("stars" IS NOT NULL)`, and the range);
- `Rating_tags`: READER's within `WELL_PACKED, ON_TIME, AS_DESCRIBED`; SHOP's within `ON_TIME, COURTEOUS`, at least one (`cardinality`);
- `Rating_comment`: READER only, 1 to 500 characters;
- `Rating_reply_whole`: `reply` and `repliedAt` together, 1 to 500, only with a comment;
- `Rating_hidden`: only with a comment.

Who hid it and why are in the journal only. Down: drop the table and the two enums; ratings are lost, said in the header.

## Design

### No job

`publishAt` is written with the rating, and every public read asks `publishAt <= now`. Nothing to schedule, nothing late after a crash: no cron key is taken.

The window is `[handedOverAt, handedOverAt + 7 days]`, both ends in. Publication alone comes 5 minutes after its end, so no rating accepted at the last second can follow a reading of the other's.

### Sending a rating

One transaction: reader `lockActiveAccount` (401 when gone) → `pg_advisory_xact_lock(822, hashtext(orderId))` → the clock read → `disputeOrder(tx, ref)` → checks → insert → the other side's row: if there, both `publishAt = now`.

For the shop: `lockActiveAccount` of the caller, `ownApprovedShop` (the shop's row, shared), then `lockActiveAccount` of the buyer, then the same. A buyer who is gone: 409 `RATING_WINDOW_CLOSED`. The caller's account then the shop is the order a deletion takes.

Checks, in order: the order is the caller's (404 `ORDER_NOT_FOUND`, the same for unknown, another's and not paid); the buyer is not the shop's owner (409 `RATING_OWN_SHOP`); handed over and in the window (409 `RATING_WINDOW_CLOSED`); not sent yet (409 `RATING_ALREADY_SENT`, also from the unique key).

The advisory lock is there for two ratings at the same instant: each would miss the other's row, and both would wait 7 days.

### Reading a shop's ratings

```sql
WITH last AS (
  SELECT DISTINCT ON (r."readerId") r.* FROM "Rating" r
  WHERE r."storeId" = $1 AND r."side" = 'READER' AND r."publishAt" <= $now
  ORDER BY r."readerId", r."createdAt" DESC, r."id" DESC)
```

- Raters = its rows; mean = `round((Σ stars + 20) / (n + 5), 1)`; below 3 raters `summary` is null, and no row carries its stars.
- List: its rows with a comment and `hiddenAt` null, by (`publishAt`, `id`) descending, 10 a page, opaque cursor.
- Hiding acts after `DISTINCT ON`: an older comment must not come back in the hidden one's place, and the stars do not move.
- Names through `accountAuthors` then `firstNameAndInitial`; `fullRefundsAmong` for the page's orders. Three queries a page.

### Routes

| Route | Guard | Answers |
|---|---|---|
| `GET /v1/orders/{ref}/rating` | `JwtAuthGuard` | `{ open, until, mine }`; 401, 404 `ORDER_NOT_FOUND` |
| `POST /v1/orders/{ref}/rating` `{ stars, tags, comment? }` | same, `perUserRating` | 201; 400 `VALIDATION_FAILED`; 401; 404; 409 `RATING_*`; 429 |
| `GET`, `POST /v1/seller/orders/{ref}/rating` `{ tags }` | `@Roles('SELLER')` | same, and 403 `SHOP_NOT_APPROVED`; a suspended shop reads, does not write |
| `GET /v1/seller/ratings?cursor=` | `@Roles('SELLER')`, own shop | the public content, with `id` and `orderRef` |
| `POST /v1/seller/ratings/{id}/reply` `{ text }` | `@Roles('SELLER')`, approved, `perUserRating` | 201; 400; 404 `RATING_NOT_FOUND`; 409 `RATING_ALREADY_ANSWERED` |
| `GET /v1/me/ratings/received` | `JwtAuthGuard` | `{ tags: null }` below 3 shops, else the counts |
| `GET /v1/stores/{slug}/ratings?cursor=` | public, throttled as every route | `{ summary, tags, items, next }`; 404 `STORE_NOT_FOUND`, not approved included |
| `POST /v1/admin/ratings/{id}/hide` `{ reason }` | `@Roles('ADMIN')` and the second factor | 200, the same when already hidden (no second line); 400; 404 for anyone else (rule D2) |

- `mine` is `{ stars, tags, comment, sentAt, published, publishAt, hidden, reply }`. The answer never says whether the other side has rated.
- An unknown field is refused by the global pipe. Tags are unique, 3 at most. Text is trimmed, spaces tidied, no hidden character, guarded by `PlainText({ max: 500, multiline: true })`. An empty comment is none.
- The reply is a conditional update (`reply IS NULL`, published, not hidden, this shop); no row: it reads why.
- Public item: `{ id, author, authorDeleted, stars, comment, at, reply, refundGranted }`. `at` is the day of publication. Never an order ref, a book, an account id.

### Privacy

| Who | Reads |
|---|---|
| The public | published comments, « Aïcha N. », the mean and tags from 3 readers |
| The shop | the same, with the order's ref; the tags it gave on its own parcel page |
| The reader | their own rating; tags received from 3 shops, counted over the last rating of each |
| The other side, before publication | nothing |
| The owner | what is public, and « Masquer » |
| A deleted account | hook: its READER rows with `publishAt > now` and every SHOP row about it are deleted; published ones read « Compte supprimé », their text stays as for ideas (10-01) |

The register gets one row, « Avis ». The privacy page says that a rating is public and signed.

A fourth shop's tags can be guessed by comparing two days. Both tags are kind and the shop is not named: accepted, where bethl batches by three.

### At the same time

| Case | Result |
|---|---|
| Two tabs, a replay | one row, the other call 409; the block reads the rating again, shows the first and says « already sent » |
| Both sides at once | the advisory lock: the second sees the first, both published |
| Account deleted while rating | `lockActiveAccount`: one waits for the other; nothing is left behind |
| Shop suspended while it answers | the shop's row is held: one or the other |
| Two answers at once | the conditional update: one wins |
| Hidden while answered | either order ends with both hidden |

## Screens

Board: `Vendeur-vitrine` (« Derniers avis »: stars, « Aïcha N. · il y a 3 jours », the text, « Répondre »; rows between rules). `Boutique`, `Suivi`, `Commandes`, `Compte` show no rating. Not taken from it: « 186 avis » beside the shop's name, and its typed stars.

Stars are icons in ink, never the accent colour, always with their text (« 4 sur 5 »). Tags are `ToggleGroup` chips, 44 px high; the star choice is a `RadioGroup` of five, usable with the keyboard. No italics, eyebrow, capitals or coloured word.

- **Reader's order**, under the header, once handed over: a block between two rules. 390 px: title, sentence, five 44 px stars, chips that wrap, the comment (`Textarea`, count), a full-width button. 1440 px: same column, 560 px at most, button at its natural width. After sending: what was sent and when it will be public. Window over and nothing sent: no block.
- **Shop's parcel**, after the dispute, once handed over: title, sentence, two chips, button.
- **Shop's public page**, after « Le rayon »: title, then the mean and number of readers, tags with their counts, rows. 1440 px: 340 px column for the summary, list on the right; 390 px: stacked. « Voir plus d'avis » (button). No rating: the title, a low `ShelfArt empty` and one sentence.
- **`/seller/ratings`**: the same list with « Répondre », which opens an `Overlay` (drawer on a phone). None: `EmptyState art="empty"`, level 1, no `label`. Reached by one line on « Ma vitrine », after `StockToday`.
- **Account**: section « Ce que disent les boutiques » after the notifications; on a phone a `TapRow` that opens the same content in an `Overlay`.
- **« Masquer »**: a text button on each comment of the public page, rendered only when the session is an admin's; `Overlay` with a reason (5 to 300 characters). `SECOND_FACTOR_REQUIRED` → a sentence with a link to `/admin`.

| Place | fr | en |
|---|---|---|
| Reader, title | Votre avis sur {shop} | Your rating of {shop} |
| Reader, sentence | La boutique ne verra rien avant d'avoir donné le sien, ou avant le {date}. Votre avis sera public, signé « {name} ». | The shop sees nothing until it has rated you, or until {date}. Your rating will be public, signed “{name}”. |
| Stars, legend | Votre note | Your rating |
| Star option | {n} sur 5 | {n} out of 5 |
| Tags, legend | Ce qui s'est bien passé | What went well |
| WELL_PACKED | Bien emballé | Well packed |
| ON_TIME | À l'heure | On time |
| AS_DESCRIBED | Conforme à l'annonce | As described |
| COURTEOUS | Courtois | Polite |
| Comment, label | Commentaire, si vous voulez | Comment, if you like |
| Comment, hint | 500 caractères au plus, sans numéro ni lien. | 500 characters at most, no phone number or link. |
| Button | Envoyer mon avis | Send my rating |
| Finality, by the button | Un avis envoyé ne se modifie plus. | A rating cannot be changed once sent. |
| No star | Choisissez une note. | Choose a rating. |
| Sent | Avis envoyé. | Rating sent. |
| Waiting | Public dès que la boutique aura donné son avis, au plus tard le {date}. | Public as soon as the shop has rated you, by {date} at the latest. |
| Published | Publié le {date}. | Published on {date}. |
| Hidden | Votre commentaire a été masqué par Binah Shelf. Votre note compte toujours. | Binah Shelf has hidden your comment. Your rating still counts. |
| Shop, title | Votre avis sur {name} | Your rating of {name} |
| Shop, sentence | Seul le lecteur verra ces mentions, mélangées à celles d'autres boutiques. Le nom de votre boutique n'apparaît pas. | Only the reader will see these, mixed with those of other shops. Your shop's name is not shown. |
| Shop, button | Envoyer | Send |
| Shop, none | Choisissez au moins une mention. | Choose at least one. |
| Storefront, title | Avis des lecteurs | Readers' ratings |
| Summary | {mean} sur 5 · {n} lecteurs | {mean} out of 5 · {n} readers |
| Under 3 | Les étoiles s'affichent à partir de 3 lecteurs. | Stars appear from 3 readers. |
| No comment, under 3 readers | Pas encore de commentaire. Les étoiles s'affichent à partir de 3 lecteurs. | No comment yet. Stars appear from 3 readers. |
| Name not publishable | Un lecteur | A reader |
| Text too long | Raccourcissez le texte : {max} caractères au plus. | Shorten the text: {max} characters at most. |
| Deleted author | Compte supprimé | Deleted account |
| Refund | Remboursement accordé | Refund granted |
| Answer | Réponse de {shop} | {shop}'s reply |
| More | Voir plus d'avis | See more ratings |
| « Ma vitrine » line | Voir les avis de vos lecteurs | See your readers' ratings |
| Shop's page, title | Les avis de vos lecteurs | Your readers' ratings |
| Shop's page, none (title, then sentence) | Pas encore de commentaire. Les étoiles s'affichent à partir de 3 lecteurs. | No comment yet. Stars appear from 3 readers. |
| Reply | Répondre | Reply |
| Reply, hint | Votre réponse sera publique. Vous ne pouvez répondre qu'une fois. | Your reply will be public. You can reply only once. |
| Reply, done | Réponse publiée. | Reply published. |
| Account, title | Ce que disent les boutiques | What shops say |
| Account, none | Vos mentions s'affichent à partir de 3 boutiques, mêlées. Chaque boutique ne revoit que les siennes. | Your mentions appear from 3 shops, mixed together. Each shop only sees the ones it gave. |
| Hide | Masquer / Masquer ce commentaire ? / Raison, gardée au journal | Hide / Hide this comment? / Reason, kept in the journal |
| Hide, effect | Le texte et la réponse disparaissent. Les étoiles restent. | The text and the reply disappear. The stars stay. |
| Hide, second factor | Ouvrez d'abord le guichet avec votre code. | Open the desk with your code first. |
| `RATING_WINDOW_CLOSED` | Le délai pour donner un avis est passé. | The time to leave a rating is over. |
| `RATING_ALREADY_SENT` | Votre avis est déjà envoyé. | Your rating has already been sent. |
| `RATING_OWN_SHOP` | C'est votre boutique : vous ne pouvez pas la noter. | This is your shop: you cannot rate it. |
| `RATING_ALREADY_ANSWERED` | Vous avez déjà répondu à cet avis. | You have already replied to this rating. |
| `RATING_NOT_FOUND` | Cet avis n'est plus disponible. | This rating is no longer available. |
| Journal | Commentaire masqué | Comment hidden |
| Any failure | L'envoi n'a pas abouti. Réessayez. | Sending failed. Try again. |

The text guard's refusal (`contactGuard` speaks to shops, so `ratings.contact.*` has its own words):

| Found | fr | en |
|---|---|---|
| phone | Retirez le numéro de téléphone : ce texte sera public. | Remove the phone number: this text will be public. |
| link | Retirez le lien : ce texte sera public. | Remove the link: this text will be public. |
| email | Retirez l'adresse e-mail : ce texte sera public. | Remove the email address: this text will be public. |
| html | Écrivez en texte simple, sans balises. | Write plain text, without tags. |

What was typed stays after a failure. Numbers and plurals go through the catalogue.

## Decisions

- **Latest per reader, in place of « one per pair over 90 days ».** Same aim, stricter against friends, and one query. The 90 days would need a stored history of what counted when.
- **No cron** (above).
- **Final once sent:** an edit after publication would be a reprisal.
- **Signed « Aïcha N. »**, as the board and as the desk names people.
- **A name that cannot be published signs « Un lecteur »** (review 1), read at display time by one pure function, `common/public-signature.ts`: a name the 14-02 guard refuses, or holding a digit, `@`, `/`, `:`, `<` or a dot before a letter (initials « J.P. » excepted), or equal to the email's local part (case ignored). It is not « Compte supprimé » (`author` null, `authorDeleted` false).
- **Nameless social accounts:** they are named after the email's local part (`social-accounts.service.ts`) and no column says so, for existing accounts or new ones. So any name equal to the local part is withheld, social or not: publishing it would publish most of the address. A reader whose real first name is also their address's local part is signed « Un lecteur »; changing the name in « Mon compte » is the way out. A local part written otherwise in the name (a dot turned into a space) is not recognised.
- **« Remboursement accordé », not « commande remboursée »:** the mark is the decision, not the money sent (08-07 sends it). It comes from a dispute's `REFUND_ALL` only: a part refunded (`REFUND_ITEMS`) is not marked. A refund with no dispute (`OWNER`) comes with 08-20, which adds it inside `fullRefundsAmong`.
- **A refunded order's rating counts:** otherwise a shop could refund a bad rating away.
- **Hiding is included,** though the spec does not name it: a public text by strangers with no way to take it down is not acceptable, and this costs the owner no new screen. The stars stay, so nobody can buy or beg a better mean.
- **The comment is not translated:** the words are a person's own, and each translation is paid.
- **Tags of one shop are never shown alone,** even to the reader.

Owner's decisions (01/01/2027, every recommendation of ORDER.md « Questions for the owner »):

- The rows with a source count now, though a shop has more of them than a reader (18-01).
- A deadline that ends at night is judged at 10:00 (18-01).
- « Pickup missed » is a small story after 18-05.
- Ratings are signed « Aïcha N. », said before sending.
- A hidden comment leaves its stars.
- The privacy page gains its sentences without asking accounts to accept again while the site is not open; the version is raised once, at opening.

Taken while coding (18-04):

- The order's rating view also gives `signature` (the reader's side only), computed by the API: one implementation of « Aïcha N. ».
- `open` is false once sent, for the buyer's own shop, and on the shop's side when the buyer's account is gone.
- An order that is not paid (not PAID, ACCEPTED, READY_FOR_HANDOVER nor HANDED_OVER) answers 404.
- The order's facts are read before the advisory lock (its id is the lock's key); the clock is read after it.
- Two small seams the boundaries needed: `approvedShopBySlug` in `shops/public`, `fullRefundsAmong` in `disputes/public`. `doualaDay` is in the API's `common/format`.
- The journal line's subject is the shop; `ratingId` is not shown on `/admin/journal`. Only a published reader's comment can be hidden.
- On `/seller/ratings` the shop's answer is headed « Votre réponse » (the list carries no shop name); « Réponse de {shop} » is the public page's.
- `/seller/ratings` without an approved shop shows « Ma vitrine »'s own empty state; a suspended shop reads without « Répondre »; the page marks the « Ma vitrine » tab.
- A date in a sentence is written with its weekday (« avant le vendredi 8 janvier »): the short month's point would double the full stop. A comment older than 30 days carries its date instead of « il y a N jours ».
- The account's section also has its line in the desktop table of contents, « Avis des boutiques ».
- The privacy sentences are the item « f » of « Vos commandes et vos livres » (« e » is 18-01's, which merges first; until then the page shows no gap, it lists the items without letters); the pinned hash of version 1 is replaced, as `legal-version.test.ts` says for a text not yet published.

## Security Questions

- Can either side learn the other's rating, or that it exists, before publication: by an answer, an error, a count, a time?
- Can someone rate an order that is not theirs, twice, late, or as the shop's owner?
- Can a text carry contact details or HTML into a public page?
- Can a reader's tags be read by anyone else?

## Read again as a dishonest person

| Attempt | Answer |
|---|---|
| Wait for the other's rating, then answer it | publication closes the window or comes after both |
| Guess that the shop has rated | nothing says so. Sending one's own reveals it, too late to change |
| Rate my own shop | refused when I am the buyer. With a second account: one real order, one count. 18-06 |
| Friends | each needs a real handed-over order and counts once; three friends do open the stars. 18-06's signals; the smoothing keeps 3 × 5 stars at 4.4 |
| Order, refund whole, leave 5 stars | counts, once. Left to 18-06, said in ORDER.md |
| Refund to erase 1 star | it stays |
| Ten orders to weigh ten times | the latest only |
| A phone number in the comment or the answer | the guard, on the server |
| Insults | the owner hides |
| Two tabs, replay, another ref | 409, 409, 404 |
| Ask the admin's route as a seller | 404 |
| Delete the account to erase a bad comment about the shop | the published one stays, unsigned |
| A shop threatens a reader at handover | the shop cannot see nor change the rating; « Comportement inacceptable » stays a report (help page) |

Fixed after this reading: the lock for two ratings at once, the 5-minute margin, hiding that leaves the stars, stars hidden on each comment under 3 readers.

## Test Plan

Fixture: `test/fixtures/rating-world.ts`; `handedOverAt` and `publishAt` written on rows to move in time. Mutations to try: the lock removed (5 red), publication tested without `publishAt` (1 red), `DISTINCT ON` removed (6 red), hidden rows filtered before it (10 red).

## Acceptance Traceability

| AC | Tests (`file::test`) |
|---|---|
| 1 | `apps/api/test/ratings.e2e-spec.ts::only the reader: nothing is public nor told to the shop`; `apps/api/test/ratings.e2e-spec.ts::only the shop: nothing is told to the reader`; `apps/api/test/ratings.e2e-spec.ts::when the second rates, both are published at once`; `apps/api/test/ratings.e2e-spec.ts::when the 7 days are over, a lone rating is public` |
| 2 | `apps/api/test/ratings.e2e-spec.ts::AC 2: no stars for 2 readers; from 3, the smoothed mean (5, 5 and 2 read 4)`; `apps/api/src/reputation/ratings/rating-rules.spec.ts::the smoothed mean: prior 4.0 × 5, one decimal`; `apps/web/__tests__/store-ratings.test.tsx::under 3 readers, no star anywhere, and says from when they appear` |
| 3 | `apps/api/test/ratings.e2e-spec.ts::AC 3: a comment or an answer with a phone number, a link, an email, HTML or a hidden character is refused, nothing written` |
| 4 | `apps/api/test/ratings.e2e-spec.ts::after the 7 days, or before the handover, is 409 RATING_WINDOW_CLOSED; just inside is taken`; `apps/api/test/ratings.e2e-spec.ts::a second rating of the same side, replayed or from another tab, is 409 RATING_ALREADY_SENT and the first unchanged`; `apps/api/src/reputation/ratings/rating-rules.spec.ts::the window’s two ends are in: from the handover to 7 × 24 h after it` |
| 5 | `apps/api/test/ratings.e2e-spec.ts::AC 5: both sides rating at the same instant are both kept and published` |
| 6 | `apps/api/test/ratings.e2e-spec.ts::AC 6: a reader with 4 orders at one shop counts once, with the latest` |
| 7 | `apps/api/test/ratings.e2e-spec.ts::AC 7: a reader sees the tags of 3 shops or more, each shop once; no one else can read them` |
| 8 | `apps/api/test/ratings.e2e-spec.ts::another reader’s order, another shop’s, an unpaid or unknown ref: the same 404`; `apps/api/test/ratings.e2e-spec.ts::a suspended shop reads and does not write: 403`; `apps/api/test/ratings.e2e-spec.ts::the shop’s owner who bought from it cannot rate: 409 RATING_OWN_SHOP` |
| 9 | `apps/api/test/ratings.e2e-spec.ts::AC 9: the shop answers a published comment once; not published, hidden, another shop’s or unknown is 404` |
| 10 | `apps/api/test/ratings.e2e-spec.ts::AC 10: the owner hides a comment: text and answer leave every page, the stars stay, one journal line` |
| 11 | `apps/api/test/ratings.e2e-spec.ts::AC 11: a deleted account takes its unpublished ratings and the tags it received; published ones stay, unsigned` |
| 12 | `apps/api/test/ratings.e2e-spec.ts::AC 12: a rating of an order wholly refunded by a dispute stays, counts and says so` |
| 13 | `apps/web/__tests__/rate-shop.test.tsx::says what the shop sees and until when, and how the rating is signed`; `apps/web/__tests__/rate-reader.test.tsx::two tags only, no star, and says the shop's name is not shown`; `apps/web/__tests__/store-ratings.test.tsx::no comment and under 3 readers: the title, an empty shelf and one sentence that stays true`; `apps/web/__tests__/shop-ratings.test.tsx::no rating: the drawn empty state`; `apps/web/__tests__/account.test.tsx::says from how many shops the mentions appear, on the desktop section and the phone's drawer`; browser at 390 and 1440 px, fr and en (tasks.md « Result ») |

Also: `apps/api/src/reputation/ratings/rating-writes.spec.ts`, `apps/api/test/migrations/ratings.e2e-spec.ts` (up, each CHECK, down), `error-codes.spec.ts`, `env-list.spec.ts`, `apps/api/test/per-account-limits.e2e-spec.ts` (`perUserRating`), `apps/api/test/journal.e2e-spec.ts`.

## Performance

- A shop's page: one index range (`storeId`, `side`, `readerId`, `createdAt`). Bound: 50 ms p95 with 5 000 ratings for one shop, checked once by `EXPLAIN`. Beyond that, a stored summary, in its own story.
- The shop's public page reads it beside the shelf; a failure shows the page without the section.
- The order page reads the rating only once the order is handed over.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert, then the down file (ratings are lost). Nothing else reads the table.

## Left out

Everything in the spec's « Out of Scope »; structured data of ratings for search engines (the site is not published).

For 18-06: the 14-02 contact guard (`common/text-guard`) lets through `699 et 123 456`, `six99123456` and `699l23456`, in a rating's comment or answer as everywhere else.

## Review findings

### Round 1 — FAIL (Sonnet, security and spec)

- [x] P2-1 The public signature is the account name, unfiltered: a link, an email, a phone number or HTML become public, and a nameless social account is named after its email's local part. Fixed: `publicSignature`, read through `accountSignatures` (identity) by the preview, the public page and the shop's list; see Decisions.
- [x] P2-2 With 1 or 2 published ratings and no comment, « Pas encore d'avis » and « Aucun avis publié » are false. Fixed: both say « Pas encore de commentaire. Les étoiles s'affichent à partir de 3 lecteurs. »
- [x] P3-1 The `stores` message segment lacks `shell.close`, used by « Masquer ». Added; tests render with the segment's own messages.
- [x] P3-2 A comment or a reply over 500 characters gets « L'envoi n'a pas abouti ». The field says why and the button is disabled.
- [x] P3-3 Two tabs: after « already rated » the first rating is not read again, against this plan. Read again, on both sides.
- [x] P3-4 « vues que de vous » / « Vous seul les voyez » is false (the shop sees its own), and « prénom et initiale » is false for a one-word name or the neutral label. Privacy sentence and account sentence rewritten.
- [x] P3-5 AC 2 reads « 4 sur 5 » in the spec and « 4,0 sur 5 » on screen. One decimal, as this plan and the screen: the spec line is corrected.
- [x] P3-6 The spec's criteria are not boxes: the proof scan does not see them. Made boxes, left unticked until closure.
- [~] P3-7 The older contact guard (14-02) lets some disguised numbers through. Set aside: not this story's guard; noted for 18-06 under « Left out ».
- [x] Merge: the privacy item « e » is also 18-01's; the two boundary rules are not worded as 18-01's. Ours is « f »; the two rules are 18-01's text, at its place. **If 18-01 does not merge before this story, rename « f » to « e » at the merge** (and replace the legal hash).

### Round 2 — FAIL (Opus, whole diff)

- [x] P2-1 The privacy page's list of what account deletion keeps is false: published ratings stay. Fixed: checked against `forgetAccount` (unpublished ratings and received tags go, published ratings stay); both privacy sentences say so, TERMS_VERSION unchanged.
- [x] P3-1 After a rating is sent, focus falls to the top and nothing is announced; same for « Masquer » and « Répondre » if their focus is lost. Fixed: « Avis envoyé. » takes the focus; after « Répondre » the posted answer, after « Masquer » the section's title.
- [x] P3-2 A shop under 3 readers whose only comment was hidden reads « Pas encore de commentaire ». Fixed: « Aucun commentaire à afficher. ».
- [x] P3-3 An empty bare list with 3 readers or more and no visible comment, also right after the last one is hidden. Fixed: computed from the comments shown, one sentence in place of the list.
- [x] P3-4 « Votre note compte toujours » is false once the same reader has a later published rating there. Fixed: « Masquer le commentaire n'a pas changé votre note. »
- [~] P3-5 An abusive shop reply can only be removed with the reader's comment. Set aside: it is what the spec says; noted for 18-06.
- [x] P3-6 The lock comment and the plan give the wrong lock order. Fixed: comment and plan say account, shop, buyer; code unchanged.
- [~] P3-7 A name without a letter (« !!! ??? ») is published; word-spelled numbers and local-part variants pass. A letter is now required (« Un lecteur » otherwise). Word-spelled numbers and local-part variants set aside, noted for 18-06.
