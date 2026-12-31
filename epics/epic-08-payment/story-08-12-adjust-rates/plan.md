# Plan — Story 08-12

## Implementation Context

Files:
- migration `<timestamp>_pricing_setting` and its `.down.sql`; `schema.prisma`;
- API `src/pricing/{pricing.service,pricing.module}.ts`, new `pricing-settings.service.ts` (read, change), `pricing.controller.ts` (`GET /v1/pricing`), `pricing-writes.spec.ts`, `public/index.ts`; `src/admin/{pricing.controller,pricing.dto}.ts`, `admin.module.ts`, `journal-kinds.ts`, `journal.presenter.ts` (subject `PricingSetting` = a setting); `roles-coverage.spec.ts`; `common/errors/error-codes.ts`; OpenAPI regenerated;
- `packages/shared/src/{audit,errors}.ts`; `.dependency-cruiser.cjs` (`pricing` → `audit/public`, `admin` → `pricing/public`);
- web `app/[locale]/(admin)/admin/settings/page.tsx`, new `components/admin/settings/pricing-settings.tsx`, `lib/admin-pricing.ts` (percent ↔ basis points), `lib/pricing-server.ts` (`GET /v1/pricing`, `revalidate: 60`), `lib/{admin-nav,navigation}.ts`, `components/admin/journal/journal-list.tsx`, `components/{sell/sell-page,seller/listing-preview,help/help-page}.tsx`, `messages/{fr,en}.json`;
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

With a part to pay, `/sell` shows no worked example (the web computes no amount). Rates not readable, on `/sell` (lead and title « Publier est gratuit, / sans abonnement. »), in the note and in the help: « Votre part des frais de service est écrite sur chaque commande. » / “Your part of the service fee is written on each order.”; the preview's « Vous recevrez » row is then hidden.

## Security Questions (for the STRICT review)

- Can anyone but an admin with the second factor change a rate, or change it without a journal line?
- Can two changes be saved from the same starting point?
- Does the public route give anything but the shop's rate?

## Test Plan

e2e: 1 to 6, 8 (4 with two calls at once; 5 with a transaction held open). Migration on a scratch database: the CHECKs of 3, the rollback. Web: 4, 7, 9 (fields, comma, stale form). Browser (`cdt`): 9, with an admin test account.

## Acceptance Traceability

1.
2.
3.
4.
5.
6.
7.
8.
9.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert, then the rollback file: it drops `PricingSetting`. The rates become the env values again: **first copy the current ones into `COMMISSION_RATE_BPS` and `PROVIDER_FEE_BPS`**; a reader's share other than 100 % is lost. Orders are not touched. The journal keeps every change.
