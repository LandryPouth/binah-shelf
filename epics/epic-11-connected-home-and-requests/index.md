# Epic 11 — Accueil connecté & demandes

## Intent

- Problem: a reader who cannot find a book on Binah Shelf leaves with nothing. No shop learns what readers want, and nothing tells the reader when the book turns up. A signed-in reader gets the same public home as a stranger. Their shelf never warns them when a price drops or a copy is back. *(repo-observed: `apps/web/app/(reader)/page.tsx` « until epic 11 builds the connected home, signed in too »; `apps/web/messages/fr.json` `account.soon.notifications` « À venir, avec les alertes »; no `/requests` nor `/seller/requests` route)*
- Actors:
  - a signed-in reader, on a phone, who wants a book;
  - the owner of an approved shop, who answers what readers ask for;
  - WhatsApp Business (Meta Cloud API), simulated until the owner has the account;
  - the Binah Shelf owner, alone, who moderates after the fact.
- Success signal:
  1. Aïcha asks for « Le Monde s'effondre » on `/requests` (Yaoundé, any condition, ≤ 6 000 F).
  2. Page 237 sees it on `/seller/requests` and answers « Je l'ai · 5 500 F · En rayon ».
  3. Aïcha gets the message in the simulated WhatsApp outbox, and the request reads « Trouvé chez Page 237 » under « Mes demandes ».
  4. Once Page 237 publishes the copy, her connected home shows « Demande exaucée », along with « Pour vous, cette semaine » drawn from her tastes and her shelf's price drop.
  5. Replying « STOP » in the simulated outbox turns her WhatsApp messages off.
  6. Works at 390 px and 1440 px.
  *(user-stated: `docs/roadmap.md` row 11; boards Accueil-connecte, Demande, Vendeur-demandes, Compte)*
- Appetite: 8 stories (story 08 added by the owner's decision of 12/12/2026: WhatsApp between reader and shop once an order is accepted).
- No-gos:
  - not built:
    - « Le fil », clips, « suivre un libraire », events (Phase 2);
    - AI recommendations (rules only, Hors MVP);
    - SMS;
    - a map or distances;
    - an in-app notification centre (no board).
  - not done here:
    - the real WhatsApp account and Meta's message templates (human to-do);
    - order notifications « Suivi de commande sur WhatsApp » (the preference is stored here; epic 09 sends them).
- Must not change:
  - epic 03's phone code flow (`/v1/phone-verifications`, its WhatsApp code template, its delivery statuses);
  - the public home for signed-out visitors (`GET /v1/home`, cached 60 s);
  - rule P5 on the book page;
  - epic 06's shelf.
- Assumptions:
  - (feasibility, riskiest) Every WhatsApp message goes through one port, `WhatsAppMessageSender`. Two adapters sit behind it: simulated (dev and test, written to the `Notification` outbox and the terminal) and Meta Cloud (configured by environment). Swapping them changes no caller. Tested by story 11-01 with the simulated adapter, and by 11-02 for statuses and inbound messages through the shared webhook.
  - (value) Shops answer requests when they see them grouped by « moi aussi » count. Tested by 11-05 in the browser; to be measured in the pilot.
  - (usability) A reader on a phone files a request in under a minute with title and city only. Tested by 11-04 at 390 px.

## Backbone

Backbone: a reader asks for a book → a shop answers « Je l'ai » → the reader is told on WhatsApp → the reader controls what is sent → the request comes true → the reader's home gathers it all

```text
s1
├── s2
│   └── s3
│       └── s6
├── s4
└── s5

s7

s8
```

- **s1 is the walking skeleton**, crossing every layer the epic touches:
  - a bare request form on `/requests` → `POST /v1/requests` → `BookRequest` row;
  - the shops of that city list it on `/seller/requests` → « Je l'ai » with a price → `RequestAnswer`;
  - `notifications/public` `notify()` → `Notification` outbox row → `WhatsAppMessageSender` (simulated) → the reader's verified number;
  - « Mes demandes » shows the answer.
- **The shared Meta webhook is s2, not s1** (owner decision 8 to confirm). The human decision of 02/12 asks for it before any story *reads* inbound messages, and s2 is the first story that does (« STOP »). The walking skeleton only sends.
- **s2 → s3 → s6, one chain.** All three touch `apps/api/src/notifications`:
  - s2 adds delivery statuses and the opt-out;
  - s3 adds the per-kind preferences;
  - s6 sends two new kinds that check them.
- **s4 and s5 run in parallel after s1**, each owning its side of `apps/api/src/requests`:
  - s4: the reader side, `reader-requests.*`, `/requests`;
  - s5: the shop side, `seller-requests.*`, `/seller/requests`.

  Both migrate the request tables; each picks its migration timestamp when it starts. They share `fr.json` (top-level keys `requests` / `sellerRequests`) and the generated OpenAPI files: the second to land merges `develop` first.
- **s7 is its own root.** It starts only once 11-04, 11-06 and the whole of epic 07 have landed on `develop`. The « En route » tile reads epic 07's order statuses (`PAID`, `ACCEPTED`, `READY_FOR_HANDOVER`) and the delivery delay label written by 07-04, through `orders/public`. It adds no status: « arrive demain / remis » belong to epic 09.
- **s8 is its own root, and runs first in time.** The owner wants « WhatsApp débloqué à la confirmation » before the rest of the epic. It needs nothing from s1–s7 (no message is sent by Binah: a `wa.me` link opens WhatsApp on the person's device, so neither `notifications` nor the simulated adapter is involved), only epic 07's stories 07-05, 07-06 and 07-07 on `develop`. It is numbered 08 and listed last on purpose: `ai-flow` reads `s<N>` from the list position, so listing it first (or numbering it 11-00) would relabel s1–s7, break this tree and displace s1 as the walking skeleton. Start it as soon as 07-07 lands, in parallel with s1. It shares `fr.json` / `en.json` and the generated OpenAPI files with whatever runs beside it.
- **Migrations:**
  - s1: `BookRequest`, `RequestAnswer`, `Notification`;
  - s2: delivery statuses, `WhatsAppOptOut`, inbound rows;
  - s3: `NotificationPreference`;
  - s4: request details, `RequestSupport`, cover photo;
  - s5: answer details;
  - s6: shelf baseline columns;
  - s7: `ReaderTaste`.

  Pick each timestamp when the story starts, after every landed one. Never edit a landed migration folder.

## Boundaries

Three new API modules, plus one loosened rule.

approved by: Landry Pouth, 11/12/2026 (Claude Code, questions epic 11)

- **allowed**:
  - `apps/api/src/requests` (new: reader requests, « moi aussi », shop answers, « found ») → `identity/public`, `catalog/public` (book suggestions, linking a request to a `Book`, whether a book has an in-stock offer), `shops/public` (`ownApprovedShop`, a shop's city and name), `listings/public` (whether a shop ever listed a book: the green dot, story 11-05), `notifications/public`, `prisma`, `common`, the generated client's `client` and `enums`, `packages/shared`.
  - `apps/api/src/notifications` (new: the `Notification` outbox, preferences, opt-out, WhatsApp delivery) → `identity/public` (guard, `AccountDeletionHooks`), `phone-verification/public` (the reader's verified number), `meta-webhook/public` (to register its handlers, story 11-02), `common` (including `common/phone-messages`), `prisma`, the generated client's `client` and `enums`, `packages/shared`.
  - `apps/api/src/meta-webhook` (new, story 11-02: `/webhooks/whatsapp` moved out of `phone-verification`) → `common`, `prisma`, the generated client only. It knows no domain: domains register handlers through `meta-webhook/public`. Handlers are keyed by the message ids each domain sent (statuses) and by kind (inbound text).
  - `apps/api/src/home` (new, story 11-07: the connected home and the reader's tastes) → `identity/public`, `catalog/public`, `shelf` (through a `shelf/public` created by 11-06), `requests/public`, `orders/public`, `shops/public`, `prisma`, `common`, the generated client's `client` and `enums`.
  - `apps/api/src/shelf` (story 11-06) may also use `notifications/public` and `catalog/public`.
  - `phone-verification` → `meta-webhook/public`: it registers its delivery-status handler.
  - Preferences (story 11-03) are keyed on `PREFERENCE_KIND_OF` (`notifications/public`), never on the kind itself: `REQUEST_FOUND` (story 11-04) obeys `REQUEST_ANSWERED`'s « Réponses à mes demandes »; a later kind adds its line there.
  - `admin` → `requests/public` (hide a request, story 11-04, audited through `audit/public`); `listings/public` gains « has this shop ever listed this book » for `requests` (11-05).
- **writes**:
  - `BookRequest`, `RequestSupport`, `RequestAnswer`: only from `requests`;
  - `Notification`, `NotificationPreference`, `WhatsAppOptOut`: only from `notifications`;
  - `WhatsAppEvent` (the replay guard): only from `meta-webhook`;
  - `ReaderTaste`: only from `home`;
  - the shelf baseline columns: only from `shelf`;
- `ProductView` (owner decision 5, added 11/12/2026 with the decisions; no new dependency): only from `home`.
- **loosened, `phone-messages-via-verification-only`**: `common/phone-messages` is now also imported by `notifications`, for the new `WhatsAppMessageSender` port next to `PhoneCodeSender`. `phone-messages-no-domain` is unchanged.
- **forbidden**:
  - `notifications` → any domain (`requests`, `shelf`, `catalog`, `orders`, `shops`, `home`): domains call it, never the reverse;
  - `meta-webhook` → any domain;
  - `requests` → `orders`, `cart`, `inventory`;
  - `catalog`, `listings`, `shops`, `identity`, `orders`, `cart`, `inventory` → `requests`, `notifications` internals or `home`;
  - any module → the internals of `requests`, `notifications`, `meta-webhook`, `home` (only their `public`);
  - `apps/web` deciding who is notified, or computing a match, a taste or a price drop.
- **enforced by dependency-cruiser**:
  - rules `requests-boundaries`, `requests-public-only`, `notifications-boundaries`, `notifications-public-only` (story 11-01);
  - `meta-webhook-boundaries`, `meta-webhook-public-only` (11-02);
  - `home-boundaries`, `home-public-only` (11-07);
  - a spec per module that no other module writes its tables (pattern of `inventory-writes.spec.ts`).
- **account deletion**:
  - `requests` registers an `AccountDeletionHooks` hook: the reader's requests are deleted with the shops' answers to them (story 11-01's spec: « no reader data remains »; review 11-01 aligned this line);
  - `notifications` deletes the reader's outbox rows and preferences;
  - `home` deletes their tastes.

## Stories

1. [story-11-01-ask-answer-notify](story-11-01-ask-answer-notify/spec.md) — walking skeleton: a reader asks for a book (title, city), the city's shops see it and answer « Je l'ai » with a price, the reader is told through the simulated WhatsApp sender and sees the answer under « Mes demandes » *(STRICT)*
2. [story-11-02-shared-meta-webhook](story-11-02-shared-meta-webhook/spec.md) — `/webhooks/whatsapp` moves to a shared `meta-webhook` module; notifications get Meta's delivery statuses; an inbound « STOP » turns a number's WhatsApp messages off; a dev page shows the simulated outbox and plays replies *(STRICT)*
3. [story-11-03-what-we-send-you](story-11-03-what-we-send-you/spec.md) — « Ce qu'on vous envoie » in « Mon compte »: the reader verifies their WhatsApp number with epic 03's code and turns each kind of message on or off; every send checks it *(STANDARD)*
4. [story-11-04-reader-requests](story-11-04-reader-requests/spec.md) — the full « On cherche… » of board Demande: author, edition, accepted condition, budget, cover photo, book suggestions, « moi aussi », the tabs, 60-day life, found when a shop publishes the book *(STANDARD)*
5. [story-11-05-seller-requests](story-11-05-seller-requests/spec.md) — the full « Demandes des lecteurs » of board Vendeur-demandes: tabs, the green dot, the answer's condition and availability, « Mes réponses », publish the copy from an answer *(STANDARD)*
6. [story-11-06-shelf-alerts](story-11-06-shelf-alerts/spec.md) — a shelf copy's price drop (once a week at most) and its return to stock reach the reader on WhatsApp *(STANDARD)*
7. [story-11-07-connected-home](story-11-07-connected-home/spec.md) — the signed-in `/` of boards Accueil-connecte: greeting, « Pour vous, cette semaine » by rules, the tiles (En route, Demande exaucée, Mon étagère, Dans votre ville), « Parce que vous avez aimé », « Vos libraires », and the « Vos goûts » dialog *(STANDARD)*
8. [story-11-08-whatsapp-after-confirmation](story-11-08-whatsapp-after-confirmation/spec.md) — once the shop accepts an order, the reader gets « Écrire à la boutique sur WhatsApp » (`wa.me`, message prefilled with the order's ref) and the shop the same toward the reader; before, no number or link on either side; no in-app chat *(STRICT)*
9. [story-11-09-request-answered-by-a-copy](story-11-09-request-answered-by-a-copy/story.md) — owner 14/12: no budget on a request; the shop's « Je l'ai » puts the copy on sale and the reader sees the book itself; the shop sees « Demandé N fois » *(STANDARD)*

## Context Strategy

- **Default execution mode:** `STANDARD`. s1, s2 and s8 are `STRICT` (s8: a shop's private number and a buyer's phone released by an order status, on two roles' routes):
  - s1 adds two modules, a migration, shop-scoped writes and personal data (a reader's number) leaving through a third party;
  - s2 moves a public, signed webhook, which is an existing external trust boundary.
- **Scout pre-step:** s1 and s2 only.
  - s1: `common/phone-messages`, `phone-verification/public`, the shelf module as the model of a per-reader module, `ownApprovedShop`.
  - s2: the whole of `phone-verification/whatsapp-webhook/*` and its e2e.
- **Patterns in the repo:**
  - the WhatsApp adapter and its dev twin:
    - `common/phone-messages/{phone-code-sender,dev-phone-code-sender,whatsapp-cloud-code-sender,phone-messages.module}.ts`: the Meta variables, half configuration refused, dev sender refused in production;
    - the dev script `phone-verification/scripts/whatsapp-event.ts`, which posts signed statuses.
  - the webhook: `phone-verification/whatsapp-webhook/*` (signature, handshake, failure limiter, replay guard `WhatsAppEvent`, delivery rules), and `apps/api/test/phone-verification/*` for its e2e.
  - a per-reader module behind the session: `apps/api/src/shelf/*`, `apps/api/test/shelf.e2e-spec.ts`.
  - the shop gate: `ownApprovedShop` of `shops/public`; `@Roles` routes and `requireRole` pages (RULES.md, Security).
  - photos: `listings/photo-uploads.*` (Cloudinary, signed upload, cleanup) for the request's cover photo. The rule `images-via-listings-only` is kept: the request photo goes through `listings/public` if exported, otherwise the story records the decision.
  - jobs: `@Cron` sweeps (`inventory/stock-hold-sweep.service.ts`).
  - shared rules web/API held equal by a spec: `packages/shared/src/listings.ts`.
  - UI: `Overlay`, `AlertOverlay`, `TapRow`, `GlassBar`, `EmptyState`, `Tabs`, toggle chips of `packages/ui` (shadcn only, ui-rules.md); money by `formatXaf`; numbers masked by the rule of `phone-mask.ts`.
- **Boards** (`docs/design/maquette/`):
  - Accueil-connecte, Accueil-connecte-mobile, Accueil-connecte-gouts-mobile;
  - Demande, Demande-mobile;
  - Vendeur-demandes, Vendeur-demandes-mobile;
  - Compte, Compte-notifs-mobile (« Ce qu'on vous envoie »);
  - Code-whatsapp* (the code step reused by 11-03);
  - Etats.

  The mobile boards import the desktop component at 390 px.
- **Board content left out:**
  - « Le fil » and its likes (Phase 2);
  - the « Vos libraires » row's clips and events (Phase 2): the row shows the shop and its week's arrivals only;
  - « Nouveautés de mes libraires » and « Rencontres et dédicaces » in Compte (Phase 2, shown off and disabled as on the board);
  - the distance « à moins de 2 km » (decision 6).
- **Mockup data** (Aïcha, Page 237, the titles, the counts) becomes the development seed, never content written in a component.
- **Test database:** the shared `binah_test`. Full suites and `ai-flow verify` run under `flock ~/.cache/binah-test-db.lock heavy …`. Dev database `binah`.
- **Shared generated files:** `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`. On a conflict, take either side, then `pnpm run generate:api`. In `fr.json`, each story adds its own top-level keys (`requests`, `sellerRequests`, `notifications`, `shelfAlerts`, `connectedHome`).
- **Private routes:** `/requests` stays public to read (the list is anonymous), and asking requires sign-in through the modal. `/seller/requests` is under `/seller`, already private. The dev outbox page lives in `(dev)` and is refused in production.
- **Heavy operations** (suites, verify, build, push, dev servers, commits whose hook runs the tests) go through `heavy`.

## Human prerequisites

- **WhatsApp Business account (Meta).** The account itself is already the prerequisite of epic 03. This epic adds message templates approved by Meta for every kind it sends: answer to a request, request found, price drop, back in stock. Everything is coded and tested against the simulated sender. Production sends nothing until the variables and templates exist (decision 3). Each story that sends carries the `## Human to-do` line.

## Dependencies on other epics

- **Epic 03:** `phone-verification` (codes, verified numbers, the webhook moved by s2) and `common/phone-messages` are on `develop`.
- **Epic 04 / 06:** the book suggestions, `resolveBook`, `hasStock`, the shelf, and the public home are on `develop`.
- **Epic 07:**
  - s7 needs `orders/public` (statuses and the delivery snapshot), so the whole epic must have landed first;
  - s1 to s6 need nothing from it;
  - s8 needs 07-05 (the reader's order page), 07-06 (`ACCEPTED`) and 07-07 (the parcel page's buyer block);
  - 07-04's `DeliveryAddress.city` is read by s7 for « Dans votre ville » when present.
- **Epic 09** sends « Suivi de commande sur WhatsApp » through `notifications/public`, honouring the preference that s3 stores.
- **Epic 10** may add the request moderation queue. This epic lets the owner hide a request from `/admin` (decision 7).

## Decisions

Answered by the owner, Landry Pouth, on 11/12/2026 (Claude Code, questions epic 11). Decisions 1, 3, 4, 6, 7 and 8 follow the recommendation; 2 and 5 follow it with the owner's additions below. The original questions are kept underneath for the record.

- **1 « Je l'ai »**: recommendation. An offer (price, condition, availability); the copy goes on sale through the usual add-book form; the request reads « Trouvé ».
- **2 Where messages go**: recommendation (a number verified with the code, consent per kind). Owner's addition: the verification code goes out on **WhatsApp first**, through the simulated adapter until the Meta account exists. This is already how epic 03's `PhoneCodeSender` works (`WhatsAppCloudCodeSender`, or `DevPhoneCodeSender` in development), so `phone-verification` keeps its code; 11-03 reuses that step and adds no SMS channel. SMS alongside WhatsApp comes after the proof of concept (no-go kept).
- **3 Production without the account**: recommendation. Notifications are recorded « WhatsApp non configuré » with a warning in the log. Note: epic 03's code sender already refuses to start in production without its three variables, and it keeps that rule; the skip applies to a missing notification template or sender configuration.
- **4 « Vos goûts »**: recommendation (7 rayons, « En anglais », « Livres d'occasion »). Owner's additions:
  - the app is bilingual: every new text of this epic exists in French and English (`apps/web/messages/fr.json` and `en.json`, both present since epic 12);
  - the connected home (11-07) follows the **bento style of the mockup** (boards Accueil-connecte*), as an explicit acceptance criterion.
- **5 What feeds the suggestions**: **both**. Tastes, shelf and orders, **plus** a record of the books a signed-in reader opens (`ProductView`, 11-07; kept 90 days then purged; never shown to shops; deleted with the account). Owner's addition: a copy's photos include a photo of its **table of contents**, asked for but optional (« si possible »: comics, picture books and books without one go through without it), in the add-book form (11-05).
- **6 « Près de vous »**: recommendation, « Dans votre ville ».
- **7 Requests**: recommendation. Published at once, at most 10 open per reader, 60 days, hidden after the fact by the owner (audited), reported by shops.
- **8 Shared Meta webhook**: recommendation, story 11-02.

### Questions as asked

1. **What does « Je l'ai » do?**
   - Reco: the answer is an offer to the requesters (price, condition, availability « En rayon / Sur commande 7 j / 15 j »), shown with the shop's name and a link to its storefront. When the shop has the copy, it is invited to publish it through the usual add-book form, prefilled with the book (photo required, rule P4). The request reads « Trouvé » once the copy is on sale.
   - Alt: the answer creates the listing at once, without a photo (breaks P4).
   - Alt: the answer is only a notification, with no price.
2. **Where do WhatsApp messages to readers go?**
   - Reco: only to a number the reader verified with epic 03's 6-digit code, and only for the kinds they left on. Every send leaves an outbox row, whether sent or skipped with its reason.
   - Alt: use the delivery address's phone of 07-04 without a code.
3. **Production without the WhatsApp account.**
   - Reco: the API starts, and every notification is recorded as skipped (« WhatsApp non configuré »), with a warning in the log. The simulated sender stays refused in production, and epic 03's codes keep their own rule.
   - Alt: refuse to start, as epic 03's code sender does.
4. **The taste chips of « Vos goûts ».**
   - Reco: the data we have: the 7 rayons, « En anglais », « Livres d'occasion ».
   - Alt: the board's 10 chips (« Romans courts », « Policiers », « Programme de 3e »…), which need new tags that shops fill in.
5. **What feeds the suggestions?**
   - Reco: the chosen tastes, the shelf and the orders. No recording of opened books, and the board's sentence becomes « … à partir de vos goûts, de votre étagère et de vos commandes ».
   - Alt: also record each book a reader opens (a `ProductView` table, more personal data).
6. **« Près de vous ».**
   - Reco: « Dans votre ville »: the approved shops of the reader's city (their last delivery address, else their last request's city), with no distance.
   - Alt: drop the tile.
   - Alt: distances, which need shop coordinates (Phase 2 map).
7. **Requests: moderation and limits.**
   - Reco: published at once, at most 10 open per reader, open 60 days. The owner can hide one afterwards from `/admin` (audited), and a shop can report one.
   - Alt: no hiding before epic 10.
8. **When does the shared Meta webhook come?**
   - Reco: story 11-02, the first story that reads inbound messages, right after the walking skeleton.
   - Alt: story 11-01, as worded on 02/12, before the skeleton.

Defaults taken without a question (recorded in the stories' `## Decisions`):
- a shop sees the requests of its own city;
- everyone who said « moi aussi » is told when a request comes true;
- a price-drop message goes out at most once a week per reader;
- back-in-stock goes out at once.

## Decisions (12/12/2026)

- **No in-app chat** (owner, Trello GkguzaAw): once the shop has accepted an order, a WhatsApp button opens a chat between reader and shop with a message carrying the order's ref; before, contact details stay blocked (14-02's guard for texts, a status rule for numbers). WhatsApp stays the main channel. Story 11-08.

## Revision 13/12/2026

Re-read against what landed since 11/12: epic 12 (bilingual), epic 14 (contact guard, per-account limits, cron lock, Sentry), story 07-08 (two handover modes) and 12-08 (order facts as data), and story 11-08 (WhatsApp unlocked at confirmation, closing now). The epic's intent, decisions 1–8 and Boundaries are unchanged. Binding on every story still planned (11-01 to 11-07):

- **Bilingual.** `en.json` exists (epic 12): no story creates it. Every page is locale-prefixed (`/fr/requests`, `/en/requests`, `/fr/seller/requests`, `/fr/dev/whatsapp`). Every text is a key in `fr.json` and `en.json`; the API returns codes only (12-02); the 12-07 checks stay green.
- **WhatsApp in the recipient's language.** Each message kind has one Meta template **per language**; `notify()` picks the recipient's `User.locale` (12-01), French when unset. The dev sender's terminal line shows the language. The human to-do for Meta templates now reads « one template per kind, in French and English ».
- **Contact guard (14-02) on public reader text.** A request's title, author and details are public (the list is anonymous) and go through the 14-02 guard (`common/text-guard`, the `@PlainText` decorator): links, emails and phone numbers are refused with the guard's codes, years and tome numbers allowed. A shop's answer has no free text (price, condition, availability), so nothing to guard there.
- **Per-account limits (14-03).** The caps of decision 7 (10 open requests per reader) stay a business rule checked in the transaction; on top, the write routes count through `PER_USER_LIMITS` (new names `perUserRequest`, `perUserRequestAnswer`, `perUserSupport`, each with its variable), never a home-made counter.
- **Cron lock (14-04).** Every scheduled job of the epic (11-04's 60-day expiry and found sweep, 11-06's price-drop/back-in-stock sweep, 11-07's `ProductView` purge) runs under `common/cron-lock` and is listed in `cron-lock-coverage.spec.ts`.
- **Errors (14-01).** A failed WhatsApp send is a `FAILED · PROVIDER_ERROR` outbox row and a Sentry breadcrumb, never an exception that reaches the user; no phone number or message parameter is ever sent to Sentry.
- **Two handover modes (07-08) and order facts as data (12-08).** 11-07's « En route » tile shows « Livraison » or « Retrait à la boutique » only, with the delay read from the order's handover facts in the reader's language (12-08), never `carrier`, a carrier name or `SELLER_PARTNER_DELIVERY`.
- **Photos and the studio (epic 15, runs before 11-01 to 11-07).** Epic 15 sets the rule « 1 to 6 images per copy, a kept online cover counting as one » and the main photo (15-02), and replaces the sell forms with one studio with an autosaved draft (15-06). 11-05's optional table-of-contents photo is one of those 6 images, never a 7th, added in the studio's « Photos » step; 11-05's « Mettre en vente » opens the studio prefilled (a new draft holding the book, price and condition). 11-07's book cards use epic 15's cover rule (book cover, else the cheapest copy's main photo).
- Assumption (owner absent 13/12): a reader's request details are shown as typed, never machine-translated — they are mostly a title, an ISBN or an edition, and titles are never translated (plan question 3).
- **Order (owner, 12–13/12).** 11-08 first (closing now), then epic 15, then 11-01 to 11-07, then epic 10. 11-07 no longer waits for epic 07 (landed).
- **Admin minimal.** Unchanged and confirmed: requests go live at once, the owner only hides one after the fact; a shop's « Signaler » on a request lands in 10-05's queue once epic 10 exists, before that in the existing callback pattern (decision 7).

## Follow-ups


## Readiness

ready — owner decisions 1–8 answered and Boundaries approved on 11/12/2026; story 11-08 added and ready on 12/12/2026 (owner's decision, no open question); revised 13/12/2026 (see Revision).

Order: the owner wants epic 11 before epic 10. Story 11-01 runs first; it needs nothing from epic 07, so it runs in parallel with it.
