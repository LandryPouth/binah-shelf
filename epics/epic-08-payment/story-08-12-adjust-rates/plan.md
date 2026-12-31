# Plan — Story 08-12

## Implementation Context

Files:
- migration `<timestamp>_pricing_setting` and its `.down.sql`; `schema.prisma`;
- API `src/pricing/{pricing.service,pricing.module}.ts`, new `pricing-settings.service.ts` (read, change), `pricing.controller.ts` (`GET /v1/pricing`), `pricing-writes.spec.ts`, `public/index.ts`; `src/admin/{pricing.controller,pricing.dto}.ts`, `admin.module.ts`, `journal-kinds.ts`, `journal.presenter.ts` (subject `PricingSetting` = a setting); `roles-coverage.spec.ts`; `common/errors/error-codes.ts`; OpenAPI regenerated;
- `packages/shared/src/{audit,errors}.ts`; `.dependency-cruiser.cjs` (`pricing` → `audit/public`, `admin` → `pricing/public`);
- web `app/[locale]/(admin)/admin/settings/page.tsx`, new `components/admin/settings/pricing-settings.tsx`, `lib/admin-pricing.ts` (percent ↔ basis points), `lib/pricing-server.ts` (`GET /v1/pricing`, `cache: "no-store"`, as the visitor), `lib/{admin-nav,navigation}.ts`, `components/admin/journal/journal-list.tsx`, `components/{sell/sell-page,seller/listing-preview,help/help-page}.tsx`, `messages/{fr,en}.json`;
- tests: `test/pricing-settings.e2e-spec.ts`, `test/migrations/pricing-setting.e2e-spec.ts`, web `__tests__/{admin-pricing,admin-nav,admin-journal,sell,listing-form,help-page}.test.tsx`.

Search anchors: `TranslationSwitch`, `translation.controller`, `AlertOverlay`, `COMMISSION_RATE_CHANGED`, `pg_advisory_xact_lock`, `Pricing`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: a cache in `Pricing.current`; a seeded row; computing an amount in the web; changing an order.

## Findings of 08-03's review settled here

| Finding | Decision | Where |
|---|---|---|
| P1-5 first row | No row, env values, « Par défaut » | Requirements; AC 1, 8 |
| P1-7 stale form, wrong « current » | `basedOnId`, 409; `position` given under the lock, not `createdAt` | Requirements; AC 4 |
| P2-6 10-06's criteria | Default mark, « à partir du changement, jamais sur la livraison », before → after, history of 20, env refused even with a row; `COMMISSION_RATE_CHANGED` replaced | AC 1, 2, 8; Screens |
| P3 fields, tab, texts | Labels, decimals, errors by field, strip | AC 9 |
| P1-1 texts that follow the rates | `GET /v1/pricing` | AC 7 |
| « 403 for a reader » (first spec) | Wrong: the guichet answers 404 since 10-07 | AC 6 |

## Decisions

« Assumption (owner absent) » on 30/12/2026, except the first.

- Owner: rates and split adjustable in the admin (decision 8); commission 0–30 % by 0.5 %, reason, history (11/12/2026, 10-06).
- The second admin is refused, not merged: she sees the new rates and decides again.
- `basedOnId` rather than a version number in the body alone: the id also names the row in the journal.
- Three texts follow the split, not all: the others (home, bookshops page, description) are already true whatever it is.
- `GET /v1/pricing` gives the shop's rate only: enough for the three texts, and it is written on `/sell` anyway.
- The example leaves out what MMGate takes on the fee itself: the page says « prévus ».

Taken while coding (31/12/2026):

- Anchors checked against 08-03's code: `Pricing.current(db)`, `serviceFees` and the three seller texts are as the plan says. Differences: `lib/pricing-server.ts` and the settings page are new files; the public route lives in its own `PublicPricingModule` (the admin desk imports `PricingModule` and must not take the public controller with it); `.dependency-cruiser.cjs` only needed `pricing` → `audit/public`; `actorOf` is now exported by `journal.presenter`; `roles-coverage.spec.ts` needed no edit; three tests list the desk's tabs (`admin-ideas`, `admin-journal`, `admin-orders`).
- One shadcn `Overlay` with its own footer for the two steps, not `AlertOverlay`: an `AlertOverlay`'s cancel always closes, so it cannot be « Retour ».
- The seller texts are true whatever the share: the plan's « partagés avec le lecteur » and « Le lecteur paie l’autre part / le reste » are left out. `GET /v1/pricing` gives the shop's rate only, so a text cannot know whether the reader still pays something.
- The web refuses three unchanged values at the first step too; the API still decides.
- The second click of a double click is ignored on the footer's buttons, so « Continuer » clicked twice never saves.
- Message keys beyond the table: `rates`, `form.reasonInvalid`, `form.reasonHidden`, `saveFailed`, `history.{rate,reason,byline,actors}`.
- `service-fee-messages.test.ts` keeps its ban on « commission » and `{rate}` and lists six keys as exceptions: our commission named in the guichet and the journal (three), the shop's rate in the three seller texts.
- Review round 1 (P2-1): the seller pages ask the rate at every view (`no-store`), so each view of `/sell`, the help or the studio costs one call and one row read. It is asked as the visitor, so the limit counts each visitor; where the web server cannot name them (no `EDGE_PROXY_SECRET`), they share the web server's 120 a minute, and beyond it a text reads « rates not readable ».
- Review round 1 (P3-1): the desk's bar takes the tabs from 1101 px (the width `book-row` already uses), not 901 px.

## Screens

390 px and 1440 px, `/fr` and `/en`.

| Screen | Must show |
|---|---|
| Tab | « Réglages », after « Traduction », before « Journal »; brought into view on the strip |
| « Réglages » | title and lead; the three rates; « Par défaut » or « Modifié le … »; the scope line; the example, four amounts; « Modifier »; the history, or its empty line |
| Form (dialog; drawer on a phone) | three percent fields with their bounds, filled with the current rates; the reason and its hint; « Annuler », « Continuer » |
| Confirmation (same overlay, second step) | one line per changed rate, « 10 % → 8 % »; the scope line; « Retour », « Enregistrer » |
| Refused as stale | first step again, the message on top, the fields at the rates of now, the reason kept |
| `/sell`, listing preview, help | the variant of the current split |

| Key (`adminSettings`, new) | fr | en |
|---|---|---|
| `eyebrow` / `title` | Guichet · Réglages / Frais et taux | Desk · Settings / Fees and rates |
| `lead` | Ce que paient le lecteur et la boutique sur chaque commande. | What the reader and the shop pay on each order. |
| `commission` | Commission Binah Shelf | Binah Shelf commission |
| `provider` | Frais du prestataire de paiement | Payment provider’s fee |
| `share` | Part payée par le lecteur | Part paid by the reader |
| `default` / `changedAt` | Par défaut / Modifié le {date} | Default / Changed on {date} |
| `scope` | Appliqué aux commandes passées à partir du changement. Calculé sur le prix des livres, jamais sur la livraison. | Applies to orders placed from the change on. Worked out on the price of the books, never on delivery. |
| `example.title` | Pour {amount} de livres | For {amount} of books |
| `example.reader` / `example.shop` | Le lecteur paie / La boutique reçoit | The reader pays / The shop receives |
| `example.commission` / `example.provider` | Commission / Frais du prestataire prévus | Commission / Provider’s fee expected |
| `edit` | Modifier | Change |
| `form.title` | Modifier les taux | Change the rates |
| `form.bounds` | De {min} à {max} %, par pas de {step} | From {min} to {max}%, in steps of {step} |
| `form.invalid` | Tapez un nombre de {min} à {max}, par pas de {step}. | Type a number from {min} to {max}, in steps of {step}. |
| `form.reason` / `reasonHint` | Pourquoi ? (gardé dans le journal) / Entre {min} et {max} caractères. | Why? (kept in the journal) / Between {min} and {max} characters. |
| `form.next` / `cancel` | Continuer / Annuler | Continue / Cancel |
| `confirm.title` | Appliquer ces taux aux prochaines commandes ? | Apply these rates to the next orders? |
| `confirm.change` | {name} : {before} → {after} | {name}: {before} → {after} |
| `confirm.save` / `back` | Enregistrer / Retour | Save / Back |
| `saved` | Taux enregistrés. | Rates saved. |
| `history.title` / `history.empty` | Changements / Aucun changement pour l’instant. | Changes / No change yet. |
| `errors.PRICING_UNCHANGED` | Ces taux sont déjà ceux d’aujourd’hui. | These are already the current rates. |
| `errors.PRICING_STALE` | Les taux viennent de changer. Voici ceux de maintenant : vérifiez avant d’enregistrer. | The rates have just changed. Here are the current ones: check before saving. |
| `adminNav.settings` | Réglages | Settings |
| `journal.actions.PRICING_CHANGED` | Frais et taux changés | Fees and rates changed |
| `journal.fields.commissionRateBps`, `providerFeeBps`, `buyerShareBps` | the three names above | the three names above |

Seller texts when the shop pays a part (`{rate}` = `shopRateBps`, « 6,5 % ») and when the rates cannot be read:

| Text | Part, fr | Part, en |
|---|---|---|
| `/sell` title | Vos frais : / {rate} des livres remis. | Your fees: / {rate} of the books handed over. |
| `/sell` lead | Publier est gratuit, sans abonnement. Les frais de service sont partagés avec le lecteur ; votre part est retirée du prix des livres, jamais de la livraison. | Publishing is free, with no subscription. The service fee is shared with the reader; your part is taken off the price of the books, never off delivery. |
| Preview, « Vous recevrez » | Votre prix moins {rate} | Your price less {rate} |
| Preview, note | Après la remise. Le lecteur paie l’autre part des frais de service. | After the handover. The reader pays the other part of the service fee. |
| Help, answer | {rate} du prix de vos livres, jamais sur la livraison. Le lecteur paie le reste des frais de service. Ce partage est fixé au moment de la commande et ne change plus ensuite. | {rate} of the price of your books, never on delivery. The reader pays the rest of the service fee. This split is set when the order is placed and never changes afterwards. |

With a part to pay, `/sell` shows no worked example (the web computes no amount). Rates not readable, on `/sell` (lead and title « Publier est gratuit, / sans abonnement. »), in the note and in the help: « Votre part éventuelle des frais de service est écrite sur chaque commande. » / “Any part of the service fee that you pay is written on each order.” (review P3-3); the preview's « Vous recevrez » row is then hidden.

When the shop pays nothing (`shopRateBps` 0), which is also the case when both rates are 0, the texts of 08-03 with one sentence reworded (review P3-2): « S’il y a des frais de service, le lecteur les paie en plus. » / “If there is a service fee, the reader pays it on top.” (on `/sell`: « …en plus du prix de vos livres, et les voit avant de commander. »).

## Security Questions (for the STRICT review)

- Can anyone but an admin with the second factor change a rate, or change it without a journal line?
- Can two changes be saved from the same starting point?
- Does the public route give anything but the shop's rate?

## Test Plan

e2e: 1 to 6, 8 (4 with two calls at once; 5 with a transaction held open). Migration on a scratch database: the CHECKs of 3, the rollback. Web: 4, 7, 9 (fields, comma, stale form). Browser (`cdt`): 9, with an admin test account.

## Acceptance Traceability

1. `apps/api/test/pricing-settings.e2e-spec.ts::AC 1: no change saved…`; `apps/web/__tests__/admin-pricing.test.tsx::AC 1: the env values…`
2. `apps/api/test/pricing-settings.e2e-spec.ts::AC 2: 8 %, 3 %, 50 %…`, `::AC 2: the change fails once the journal line is written…`; `apps/web/__tests__/admin-pricing.test.tsx::AC 2 and 9…`
3. `apps/api/test/pricing-settings.e2e-spec.ts::AC 3: %s is refused (400)…`, `::AC 3: the same three values…`; `apps/api/test/migrations/pricing-setting.e2e-spec.ts::refuses %s written directly`
4. `apps/api/test/pricing-settings.e2e-spec.ts::AC 4: two forms opened on the same rates…`, `::AC 4: two saves at the same moment…`; `apps/web/__tests__/admin-pricing.test.tsx::AC 4: refused as stale…`
5. `apps/api/test/pricing-settings.e2e-spec.ts::AC 5: a change saved after the order read its rates…`, `::AC 5: a change saved before the order reads its rates…`, `::an order reads its rates on its own transaction`, `::the rates cannot be read…`
6. `apps/api/test/pricing-settings.e2e-spec.ts::AC 6: a reader, a seller and a visitor get 404…`
7. `apps/web/__tests__/sell.test.tsx::story 08-12, AC 7…`; `apps/web/__tests__/help-page.test.tsx::story 08-12, AC 7…`; `apps/web/__tests__/seller-rates.test.tsx::the shop pays a share…`, `::the rate unknown…`, `::asks the public route afresh…`; `apps/web/__tests__/listing-studio.test.tsx::AC 7: the studio passes the shop's share…`; `apps/web/__tests__/studio-page-removed.test.tsx::the studio gets the shop's share…`
8. `apps/api/test/pricing-settings.e2e-spec.ts::AC 8: a bad env value stops the API…`
9. `apps/web/__tests__/admin-pricing.test.tsx::AC 9: the form holds the current rates…`, `::reads %j as %i`; `apps/web/__tests__/admin-nav.test.tsx::below 1101 px the four links stay reachable…`; screens: review round 2 at `b8c9aa1c` (settings, form errors, confirmation, stale form, `/sell`, help and studio, fr and en, phone and desktop widths, not every state in every pair; its overflow probe printed nothing).

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Deploy: migrate first, then the servers; save no rate until every old server has stopped (an old one charges the env values, whatever is saved).

Revert, then the rollback file: it drops `PricingSetting`. The rates become the env values again: **first copy the current ones into `COMMISSION_RATE_BPS` and `PROVIDER_FEE_BPS`**; a reader's share other than 100 % is lost. Orders are not touched. The journal keeps every change.

## Review findings

### Round 1 — PASS (Opus, full diff at 67aabf8b and screens, 31/12/2026)

- [x] P2-1 `apps/web/lib/pricing-server.ts:14` (`revalidate: 60`) — Next serves the expired value first: seen on screen, `/sell` and the studio showed an old split minutes after a change; on a quiet site, days (AC 7 promises a minute). A seller could price on a false promise — fix: `cache: "no-store"` (check the pages are dynamic already), and the comments and the « reused for 60 s » test with it. **Fixed:** `no-store`, asked as the visitor (with no cache, the web server’s single address would share one 120-a-minute limit); seen on screen, `/sell` and the help show a new rate on the first visit. Test `seller-rates`.
- [x] P3-1 `apps/web/lib/admin-nav.ts:23`, `admin-nav-links.tsx` — nine tabs in French overflow the page from 901 to about 918 px; « À traiter » wraps at 901 and 1024 px — fix: the strip gives way to the bar at a wider width, or a tighter gap. **Fixed:** the strip gives way to the bar at 1101 px and no tab wraps; measured before and after at 390, 901, 918, 1024, 1100, 1101 and 1440 px, fr and en. Test `admin-nav`.
- [x] P3-2 both rates at 0: `/sell`, the preview and the help say the reader pays a service fee, nobody does — fix: words true in both cases, or a public `readerPays` boolean; the spec's « 0, the texts of 08-03 » changes with it. **Fixed by wording, true in both cases:** « S’il y a des frais de service, le lecteur les paie en plus. » (spec.md updated). Tests `sell`, `seller-rates`, `help-page`.
- [x] P3-3 « Votre part … est écrite sur chaque commande » — `parcel-view.tsx:244` shows the line only when the shop's fee is above 0 — fix: « Votre part éventuelle… » / « Any part you pay… ». **Fixed:** « Votre part éventuelle… » / “Any part of the service fee that you pay…”. Tests `sell`, `seller-rates`, `help-page`.
- [x] P3-4 `studio/[draftId]/page.tsx:57` — removing `shopRateBps` keeps every test green — fix: a page test, or a required prop with no default. **Fixed:** page test in `studio-page-removed`; seen failing with the prop removed.
- [x] P3-5 `pricing-settings.service.ts:65` — writing the journal line outside the transaction keeps every test green — fix: make the transaction fail after `record`; expect neither row nor line. **Fixed:** e2e « AC 2: the change fails once the journal line is written »; seen failing with the line written outside the transaction.
- [x] P3-6 08-03 `plan.md:190` (« stop charging »: env at 0 and restart) and `COMMISSION_RATE_BPS` in the launch checklist mislead once a rate is saved in « Réglages » — fix: one sentence in each. **Fixed:** a sentence in 08-03’s plan.md and tasks.md and in 07-06’s Human to-do (checklist regenerated).
- [~] P3-7 `basedOnId: null` does not see an env default changed by a redeploy while the form is open — accepted: only before the first save, during a redeploy, by the only admin; the journal keeps the true values.

### Round 2 — PASS (Opus, full diff at b8c9aa1c, screens included, 31/12/2026)

- [x] P2-1 `pricing.service.ts:20` — no test protects "never silently charge something else": falling back to the env rates when the table cannot be read stays green — fix: an e2e where the read fails, 500 and no order **Fixed:** e2e « the rates cannot be read: « Payer » is 500 with no order »; seen failing with a fallback on the env values.
- [x] P3-1 `pricing.service.ts:20` — ordering by `createdAt` instead of `position` stays green — fix: a test with two rows whose `createdAt` order is the reverse **Fixed:** e2e « the current rates are those of the highest `position` »; seen failing ordered by `createdAt`.
- [x] P3-2 `orders.service.ts:281` (`current(tx)`), `apps/web/lib/pricing-server.ts` (3 s timeout) — neither is tested — fix: assert the transaction client and the `signal` **Fixed:** e2e « an order reads its rates on its own transaction » and `seller-rates` « gives up after 3 s »; seen failing with `this.prisma` and with no signal.
- [x] P3-3 `messages/{fr,en}.json` `help.faq.items.fees.a` — false when the reader pays nothing — fix: "S’il y en a à votre charge, …", and the same in English **Fixed:** the two sentences are conditional, fr and en. Test `help-page`.
- [x] P3-4 `plan.md` `## Rollback` — the deploy order is not written: migrate first; save no rate until every old server has stopped **Fixed:** written in `## Rollback` and in tasks.md « Rollback Notes ».
- [x] P3-5 the legal terms name "10 % au lancement" — fix: a `## Human to-do` line, the owner decides (changing the terms asks every account to accept again) **Fixed:** a line in tasks.md « Human to-do » (checklist regenerated); the terms are unchanged.
