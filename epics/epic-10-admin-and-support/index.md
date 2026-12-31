# Epic 10 — Admin & support

## Intent

- Problem: a reader who is stuck has nowhere to go. `/help` is an « à venir » placeholder, yet the account page, the footer and the refused-shop screen all link to it. The owner, who runs Binah Shelf alone, can approve shops and close callbacks on the guichet. He cannot:
  - read the journal he already writes;
  - suspend a shop or withdraw a misleading copy (§5.4, §12);
  - hear a reader's idea (the « boîte à lettres pour nous » of the initial study);
  - set the commission rate, which rule A1 says is « réglable dans l'admin » but which is today the env value `COMMISSION_RATE_BPS` of story 07-06.

  *(repo-observed: `apps/web/app/(reader)/help/page.tsx`, `apps/web/components/admin/admin-nav-links.tsx`, `apps/api/src/audit/audit.service.ts`, `StoreStatus` and `ListingStatus` in `apps/api/prisma/schema.prisma` with no suspended value; user-stated: `docs/product/etude-initiale.md` « boîte à idées dans l'epic 10 », `docs/product/business-rules.md` A1, D1)*
- Actors:
  - a reader or a seller, often on a phone on 3G, looking for an answer or sending an idea;
  - the owner, alone, as the only admin (memory: solo owner, no team);
  - epic 07's `orders` module, which copies the rate at payment.
- Success signal: on a phone, Aïcha opens « Aide », finds « À quoi sert le code à 4 chiffres ? », and writes « Pouvoir réserver un livre pour samedi » under « Une idée ? ». The owner sees it under « Idées » and marks it read. He also:
  - withdraws Feuillets' copy of « Ville cruelle » for « photos d'un autre exemplaire », and it leaves the book page at once;
  - suspends a shop for « vend des copies piratées », and it leaves search and its storefront;
  - lowers the rate to 8 %. The next paid order carries 800 bps, while earlier ones keep 1 000.

  Every one of these shows in « Journal » with who, when, why, before and after. Works at 390 px and 1440 px. *(user-stated: `docs/roadmap.md` row 10; boards Admin-guichet, Aide)*
- Appetite: 6 stories.
- No-gos:
  - no admin dispute (`/admin/disputes`, epic 09) and no « Versements » lane or payout unblocking (epics 08/09);
  - no book-sheet review, merge or « Catalogue » approval queue (removed by the owner on 05/12/2026, story 04-08);
  - no account suspension or user management;
  - no support ticket system, chat or in-app reply thread;
  - no two-person validation;
  - no CSV export of the journal;
  - no per-shop or time-limited pilot rate.
- Must not change:
  - the shop review of epic 03 (rows « Boutique » and « Rappel demandé » of the guichet);
  - the rule `admin-no-catalog-listings`;
  - the journal's append-only contract (`AuditService.record` inside the change's transaction);
  - epic 07's rule A2: a rate is copied on the order at payment and never recalculated.
- Assumptions:
  - (feasibility, riskiest) adding `SUSPENDED` to `StoreStatus` hides a shop everywhere with no new filter, because every public read and every seller write already goes through `approvedShop` / `inApprovedShop` / `ownApprovedShop`. Tested by story 10-03, which proves search, book page, storefront and seller writes refuse it.
  - (value) a static FAQ, written from the rules, answers most questions without the owner editing it; the ideas box gathers the rest. Tested by story 10-01 (the owner reads the first ideas during the pilot).
  - (usability) withdrawing a copy from a search on a phone takes the owner under a minute. Tested by story 10-04 in the browser at 390 px.

## Backbone

Backbone: a stuck user finds the answer or sends an idea → the owner sees what happened → he suspends a shop → he withdraws a copy → readers report what he did not see → he sets the rate

```text
s1
├── s2
├── s3
│   └── s4
│       └── s5
└── s6
```

- s1 is the walking skeleton:
  - `/help` (boards Aide, Aide-mobile) with the static FAQ and the support contacts;
  - « Une idée ? » → `POST /v1/ideas` → `Idea` row → the guichet's « Idées » tab → « Lue ».
  - It creates the `support` module and the admin nav's tab mechanism that the later stories extend.
- s2 (the journal) needs only `audit` and the admin nav. It runs in parallel with s3 and s6.
- s3 creates the `moderation` module and the shop suspension (`shops/public`). s4 adds the copy withdrawal to that module (`listings/public`). s5 adds readers' reports, which end in s4's withdrawal.
- s5 adds « Signaler » on the book page's offer row, which epic 07 edits. **Must land first:** stories 07-02 and 07-03, so they are never edited at the same time.
- s6 replaces the env-only rate by an admin setting read by `markPaid`. **Must land first:** story 07-06 (`Order.commissionRateBps`, `markPaid`).
- Parallel with epic 07:
  - s1, s2, s3 and s4 touch no file of epic 07's cart, orders, checkout or book page;
  - s3 and 07-03 both edit the `Store` model in `schema.prisma`. The second to land merges `develop` first.
- Migrations: s1 (`Idea`), s3 (`StoreStatus.SUSPENDED`), s4 (`ListingStatus.REMOVED`), s5 (`ListingReport`), s6 (`CommissionRateChange`). Each picks its timestamp when the story starts, after every landed one. A landed migration folder is never edited.

## Boundaries

Two new API modules (proposed, to approve):

- allowed:
  - `apps/api/src/support` (new: ideas) → `apps/api/src/identity/public` (guard, `@CurrentUser`, `@Roles`, `AccountDeletionHooks`), `prisma`, `common`, the generated Prisma client's `client` and `enums`, `packages/shared`.
  - `apps/api/src/moderation` (new: shop suspension, copy withdrawal, readers' reports, the guichet's « Boutiques » and « Catalogue » search) → `identity/public`, `shops/public` (new `suspendShop` / `reinstateShop` and the shop list), `listings/public` (new `removeListing` / `restoreListing` and the copy lookup), `catalog/public` (a book's title and slug for a row), `audit/public`, `prisma`, `common`, the generated client's `client` and `enums`, `packages/shared`.
  - Deviation recorded by story 10-04 (review round 1): the « Catalogue » search reads each copy's book title, author and slug and its shop's name with SQL joins on `Book` and `Store` inside `listings` (`ListingModerationService.list`), not through `catalog/public`: `catalog/public` has no per-copy read, `listings` already reads and writes `Book` through `resolveBook`, and one query keeps the search and its cursor in one place. Reads only; the writes below are unchanged. The copy's picture comes from `catalog/public` (`COPY_PICTURE_URL`).
  - `apps/api/src/admin` → `audit/public` (the journal's read, a new `AuditService.page`) and, from story 10-06, `orders/public` (the rate setting). This adds to its existing `shops/public` and `phone-verification/public`.
- writes:
  - `Idea` only from `support`;
  - `ListingReport` only from `moderation`;
  - `Store.status` only from `shops`, through `suspendShop` / `reinstateShop`;
  - `Listing.status` only from `listings`, through `removeListing` / `restoreListing`;
  - `CommissionRateChange` only from `orders`;
  - `AuditEntry` still only from `audit`.
- forbidden:
  - `support` → any domain module;
  - `moderation` → the internals of `shops`, `listings`, `catalog`, `identity`, `audit`, `orders` (only their `public`);
  - `identity`, `catalog`, `listings`, `inventory`, `shops`, `cart`, `orders` → `support` or `moderation`;
  - any module → `support` / `moderation` internals;
  - `admin` → `catalog` / `listings` (rule `admin-no-catalog-listings` stays);
  - `apps/web` deciding a shop's or a copy's visibility (the API answers).
- Enforced by dependency-cruiser:
  - rules `support-boundaries` and `support-public-only` (story 10-01);
  - rules `moderation-boundaries` and `moderation-public-only` (story 10-03);
  - a spec that only `moderation` writes `ListingReport` and only `support` writes `Idea`, on the pattern of `inventory-writes.spec.ts`.
- Account deletion: `support` registers an `AccountDeletionHooks` hook that detaches the author from their ideas (the text stays). `moderation` registers one that detaches the reporter from their reports.

approved by: Landry Pouth, 11/12/2026 (Claude Code, questions epic 10)

## Stories

1. [story-10-01-help-and-ideas](story-10-01-help-and-ideas/spec.md) — walking skeleton: `/help` with the static FAQ and support contacts; « Une idée ? » sends an idea that the owner reads under « Idées » on the guichet and marks read *(STRICT)*
2. [story-10-02-audit-journal](story-10-02-audit-journal/spec.md) — « Journal » on the guichet: every sensitive operation, newest first, with who, when, why, before and after, filtered by kind *(STANDARD)*
3. [story-10-03-suspend-a-shop](story-10-03-suspend-a-shop/spec.md) — « Boutiques »: find any shop, suspend it with a reason or reinstate it; a suspended shop disappears from search, book pages and its storefront, and its owner sees why *(STRICT)*
4. [story-10-04-withdraw-a-listing](story-10-04-withdraw-a-listing/spec.md) — « Catalogue »: find a shop's copy, withdraw it with a reason or restore it; the seller sees « Retirée par Binah Shelf » with the reason and cannot republish it *(STRICT)*
5. [story-10-05-report-a-listing](story-10-05-report-a-listing/spec.md) — « Signaler » on a book page's offer: a signed-in reader reports a copy with a reason; reports reach « À traiter » as « Signalement » rows that end in « Retirer » or « Ignorer » *(STRICT)*
6. [story-10-06-commission-rate](story-10-06-commission-rate/spec.md) — **absorbed by epic 08's 08-12 (14/12/2026; 08-03 before its split)**: « Réglages » with the commission, the provider fee and the reader's share *(STRICT, parked)*
7. [story-10-07-admin-second-factor](story-10-07-admin-second-factor/spec.md) — `/admin` is a 404 for everyone but a confirmed ADMIN; the guichet asks a TOTP code (authenticator app), 12 h per session, recovery codes and a reset script *(STRICT, added by the owner 14/12)*

## Context Strategy

- Default execution mode: `STANDARD`. s1, s3, s4, s5 and s6 are `STRICT`: new modules and public endpoints (s1, s5), authorization decisions over other users' shops and copies (s3, s4), migrations, and the money rate (s6). s2 is a read-only admin route over an existing table.
- Scout pre-step: s3 only (every reader of `approvedShop` / `inApprovedShop` / `ownApprovedShop`, so the suspension is proven everywhere).
- Patterns in the repo:
  - admin routes: `apps/api/src/admin/*.controller.ts` (`@Roles('ADMIN')` on the class, `ParseUUIDPipe` with a 404 code), `apps/api/src/roles-coverage.spec.ts` (every route carries its role);
  - the guichet:
    - `apps/web/app/(admin)/admin/page.tsx` (fetch with the visitor's cookies, `SessionRefresh`, `forbidden` → layout's « réservé »);
    - `apps/web/components/admin/{desk,desk-row,admin-nav-links}.tsx`;
    - the `?kind=` filter;
  - the journal: `AuditService.record` inside the change's transaction, `SYSTEM_ACTOR_ID`, the shop review's `SHOP_APPROVED` lines (`apps/api/src/shops/shop-review.service.ts`);
  - a state change guarded in the write's transaction: `ownApprovedShop` of `shops/public`, the listing status machine `apps/api/src/listings/listing-status.ts` (+ spec);
  - a per-user module behind the session with deletion hooks: `apps/api/src/shelf/*`;
  - writes owned by one module: `apps/api/src/inventory/inventory-writes.spec.ts`, `apps/api/src/listings/listing-writes.spec.ts`;
  - shared rules web/API held equal by a spec: `packages/shared/src/listings.ts` ↔ `apps/api/src/listings/listing-rules.ts`;
  - UI:
    - `Overlay`, `AlertOverlay`, `TapRow`, `EmptyState`, `Button` of `packages/ui` (shadcn only, never a native element, `docs/design/ui-rules.md`);
    - the FAQ's open/close as shadcn `Accordion`, never `<details>`.
- Boards (`docs/design/maquette/`):
  - Admin-guichet and Admin-guichet-mobile. The bar reads « À traiter · Boutiques · Catalogue », plus this epic's « Journal », « Idées » and « Réglages »; « Litiges » and « Versements » are epics 09/08.
  - Aide and Aide-mobile.
- Board content left out or corrected:
  - the guichet's « Litige » and « Versement » rows and the sentence's « 1 litige… 1 versement » (epics 09/08);
  - « Hier : 38 commandes remises… » (no delivery before epic 09);
  - the help's « Réponse moyenne : 12 min » (not measured) and « Être rappelé » (decision 4);
  - the FAQ follows the rules, never the board: « Orange Money ne passe pas » waits for epic 08, and « Combien coûte la livraison » follows epic 07's zones.
  - The mockup's names (Mireille · support, Aïcha, Feuillets) become the development seed, never content written in a component.
- Test database: the shared `binah_test` (`apps/api/test/test-database-url.ts`). Full suites of parallel stories run under `flock ~/.cache/binah-test-db.lock heavy …`.
- Shared generated files: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`. On a conflict, take either side, then `pnpm run generate:api`. In `fr.json` (and `en.json` when it exists: the app is bilingual, every new text in both), each story adds its own top-level keys (`help`, `ideas`, `journal`, `moderation`, `reports`, `commissionRate`). `adminDesk` is shared by s1, s2, s3, s5 and s6: each adds keys under its own sub-object.
- `apps/web/components/admin/admin-nav-links.tsx` is touched by s1 (generic tabs), then s2, s3, s4 and s6, each adding one tab. The second to land merges `develop` first.
- Heavy operations (suites, verify, build, push, dev servers, commits whose hook runs the tests) go through `heavy`.

## Daily cost for the owner

| Screen | What it asks of him |
|---|---|
| Aide (s1) | Nothing: the FAQ is in the code. A wrong answer is a code change. |
| Idées (s1) | Read when he wants. No deadline, and ideas do not count in « À traiter ». |
| Journal (s2) | Nothing: read on an incident. |
| Boutiques / Catalogue (s3, s4) | Only on an incident (a complaint on WhatsApp, a report). Nothing waits for him. |
| Signalements (s5) | Each report is one row to close (« Retirer » or « Ignorer »), counted in « À traiter ». Several reports on one copy make one row. |
| Réglages (s6) | Once at launch, then when the rate changes. |

## Human prerequisites

- The support WhatsApp number and phone number shown on `/help` (`SUPPORT_WHATSAPP`, `SUPPORT_PHONE`, `SUPPORT_HOURS` in `apps/web/.env*`). Development uses the placeholder `+237 6 00 00 00 00`. Recorded as a `## Human to-do` of story 10-01 (`before: deploy`).

## Dependencies on other epics

- Epic 03 (shop review, `approvedShop`, `ownApprovedShop`, `AuditService`, the guichet) is done on `develop`. Epic 04 (listings, `listing-status.ts`) and epic 06 (book page, search) are done.
- Epic 07:
  - s5 needs 07-02 and 07-03 landed (the book page's offer row and mobile bar).
  - s6 needs 07-06 landed (`Order.commissionRateBps`, `markPaid`, `COMMISSION_RATE_BPS`).
  - s1 to s4 do not wait for epic 07.
- Epic 09 adds « Litiges » to the bar and the admin dispute. It reads the journal of s2 as is.

## Decisions

All eight recommendations were accepted by the owner, Landry Pouth, on 11/12/2026 (Claude Code, questions epic 10). Each line below keeps the recommendation that is now the decision; the alternatives were refused. FAQ text exists in `fr.json` and `en.json` (the app is bilingual).

1. Who can send an idea? Reco: signed-in readers and sellers only, at most 5 a day per account (no captcha, no spam). Alt: anyone, with a per-IP limit; or a `mailto:` link only, with no table.
2. Does the owner answer an idea in the app? Reco: no. He marks it « Lue », and the author sees nothing more (a thank-you message on sending). Alt: a one-line reply shown on the author's « Mon compte ».
3. Who edits the FAQ? Reco: it is static in `fr.json`: the board's 8 questions, rewritten from the rules, with a « Libraires » section. A change is a code change. Alt: the owner edits questions and answers from « Réglages ».
4. Support contacts on `/help`? Reco: « Écrire sur WhatsApp » (wa.me link) and « Appeler » with the hours, from env. No « Être rappelé » and no average response time. Alt: also « Être rappelé », reusing the guichet's existing callback rows (any signed-in account).
5. Can readers report a copy? Reco: yes. « Signaler » on each offer row with 4 reasons (photos d'un autre exemplaire, état trompeur, copie piratée, autre + texte), once per reader per copy, one « Signalement » row per copy on « À traiter ». Alt: no reports in the MVP: problems arrive through WhatsApp and he searches « Catalogue ».
6. What can a seller do with a withdrawn copy? Reco: it is « Retirée par Binah Shelf : <motif> » in « Mes livres ». The seller can neither republish nor edit it. The owner can restore it, and a held or sold quantity stays as is. Alt: the seller fixes it and republishes, and it goes live at once (after-the-fact moderation again).
7. Suspending a shop that has paid orders in progress? Reco: allowed. The shop disappears at once. Its owner can no longer act, so its paid orders wait (epic 07-06 edge case), and the guichet shows them in a warning once `orders/public` has a count (follow-up for epic 09's refunds). Alt: refused while the shop has `PAID` or `ACCEPTED` orders.
8. The commission rate? Reco: one rate for every shop, 0–30 %, in steps of 0.5 %. It is changed with a mandatory reason and applies to orders paid after the change (rule A2). The env value is only the default before the first change. Alt: a rate per shop (pilot shops at 5 %, `docs/product/presentation-partenaires.md`); or a change that takes effect at a chosen future date.

## Revision 13/12/2026

Re-read against what landed since 11/12 (epics 07, 12 and 14, story 07-08) and the owner's reminder of 13/12: « l'admin de la plateforme ne doit pas vraiment faire beaucoup de travail ». Nothing in this epic adds a step that waits for the owner: every screen is read on an incident, and the only queue row (« Signalement », 10-05) is the after-the-fact removal of abuse he asked for. What changes:

- **Paths and language.** Every page is locale-prefixed (`/fr/help`, `/en/help`, `/fr/admin/…`; story 12-01). Every text, label, toast, FAQ answer and journal label is a next-intl key in `fr.json` **and** `en.json`; the API returns codes only, never a French sentence (12-02); the CI's 12-07 checks must stay green. The journal's « French label » of 10-02 becomes a message key per action code.
- **Admin nav.** It already lists « À traiter · Boutiques · Traduction » (story 12-05 added the translation switch). 10-01 turns it into the generic tab list *including* « Traduction »; later stories each add one tab.
- **Limits.** Ideas (10-01) and reports (10-05) count through 14-03's per-account limits (`PER_USER_LIMITS` in `apps/api/src/common/throttler/per-user-limits.ts`, new names `perUserIdea`, `perUserReport`), not a home-made counter. The daily caps of decisions 1 and 5 stay.
- **Free texts.** An idea, a report's note and a moderation reason are read by the owner only; they are not run through 14-02's contact guard. They are shown as plain text (unchanged edge cases).
- **Book sheets, titles and covers.** Epic 15 (runs before this epic) gives the owner « Retirer ce titre » and « Retirer cette couverture » on the book page. They are not part of « Catalogue » (10-04), which stays about one shop's copy. 10-02's journal shows their lines under « Modération » once 15 has landed (`AUDIT_KINDS`).
- **Shop pause.** `SHOP_PAUSED` / `SHOP_REOPENED` exist (the seller's own pause). 10-03's suspension is distinct: the seller cannot lift it, and a paused shop can still be suspended.
- **10-06 commission rate — depends on payment.** It changes what `markPaid` copies on an order. Until epic 08 (payment, planned on Monday 15/12 with the payment provider) no money moves, and `markPaid` is a dev script. Assumption (owner absent 13/12): it moves into epic 08's plan on Monday; it is **parked** here, and the rest of the epic does not wait for it.
- **Order.** Epic 10 runs after epic 15 (15-01, 15-02, 15-03, 15-05, 15-06) and epic 11, before epic 09. 10-05 no longer waits for 07-02/07-03 (landed).

## Decisions (13/12/2026, owner away)

- Assumption (owner absent 13/12): 10-06 (commission rate) moves into epic 08's plan on Monday; it stays parked here — the rate changes nothing until an order is paid for real (plan question 1).
- Assumption (owner absent 13/12): no automatic withdrawal after N reports; decision 5 of 11/12 kept — a competitor could get another shop's copies removed (plan question 2).

## Readiness

ready — owner decisions 1–8 confirmed and Boundaries approved on 11/12/2026; revised 13/12/2026 (see Revision). 10-06 parked: moves to epic 08 (assumption of 13/12, owner away).

Order: the owner wants epic 11 to run before epic 10. Story 10-01 starts once epic 11 is under way or done; s1–s4 do not wait for epic 07, 10-05 waits for 07-02 and 07-03, 10-06 waits for 07-06.

## Decisions (14/12/2026, owner)

- `/admin` must not show the guichet to anyone else: the site's 404 for visitors, readers and sellers (pages and admin-only API, signed out included). The admin signs in in the same modal as everyone, then a second factor opens the guichet.
- MVP second factor: an authenticator app (TOTP), valid 12 h on the session, 10 recovery codes, a reset script on the server (story 10-07, from develop). Later, in the Trello « 💡 Idées » list: fingerprint (passkeys), another admin approving a blocked admin's sign-in, trusted devices.
