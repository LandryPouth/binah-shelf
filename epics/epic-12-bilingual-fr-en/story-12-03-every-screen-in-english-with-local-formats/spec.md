# Story 12-03 — Every screen in English, with local formats

## User Value

After 12-01 only the home and the shell are English. Here every other screen follows: search, book page, stores, shelf, account, the « Ouvrir ma boutique » steps, the seller's « Mes livres », stock, storefront, and the admin guichet. Dates, times and prices read the way the page's language writes them, at Douala's time, whatever the server's or the phone's time zone.

**Must land first:** story 12-01.

## Requirements

- R1 — `en.json` covers every namespace of `fr.json`; `PENDING_EN_NAMESPACES` is empty and removed with its fallback in `i18n/request.ts`. Glossary decided here and listed at the top of the story's `## Decisions`: « libraire » → bookshop, « exemplaire » → copy, « étagère » → shelf, « rayon » → section, conditions (« Comme neuf » → Like new…), « Retrait » → pickup, « Remise » → handover. City and district names are never translated.
- R2 — The few hard-coded French strings outside comments and tests (relevé of 11/12: `components/seller/book-fields.tsx`, `components/onboarding/*`, `app/(seller)/seller/page.tsx`, `app/(admin)/admin/page.tsx`, `app/(reader)/account/page.tsx`…) move into their namespace, in both languages.
- R3 — One format module, `packages/shared/src/format.ts`, used by web and API (emails): `formatPrice(locale, xaf)` (`fr`: `formatXaf` unchanged, « 7 500 F »; `en`: « 7,500 FCFA »), `formatDate`, `formatDateTime`, `formatTime`, `formatRelative` with `timeZone: "Africa/Douala"`; `formatXaf` stays as the French path. Every `toLocale*`, `Intl.*` and date formatting in `apps/web` goes through it (`lib/stock-history.ts`, `lib/recent-searches.ts`, `components/stores/store-page.tsx`, `components/onboarding/shop-preview.tsx`, `components/search/search-filters.tsx`, `components/seller/price-hint.tsx`, `app/(reader)/books/[slug]/copy-details.tsx`).
- R4 — Metadata: every public page's `generateMetadata` is localised and declares `alternates.languages` (`fr` → `/fr/…`, `en` → `/en/…`, `x-default` → `/fr/…`) and a canonical in its own locale; the sitemap, if any, lists both prefixed URLs and never an unprefixed one (owner, 2026-12-11: every URL is prefixed).
- R5 — The packages' presentational components keep taking their words as props (`packages/ui` never imports a catalogue).

## Acceptance Criteria

- [x] Given `/en/search`, a book page, `/en/stores`, `/en/shelf`, `/en/account`, `/en/sell/onboarding`, `/en/seller/books`, `/en/admin`, When each is opened with the dev seed, Then no French UI string shows (book titles, shop names, cities and the shops' own texts excepted).
- [x] Given a copy at 7 500 XAF, When shown on `/en/books/<slug>` and `/fr/books/<slug>`, Then « 7,500 FCFA » and « 7 500 F ».
- [x] Given a stock movement at 23:30 UTC on 11/12/2026, When « Derniers mouvements » shows it on `/en`, Then « 12 Dec 2026, 00:30 » (Douala, UTC+1); on `/fr`, « 12 déc. 2026, 00:30 ».
- [x] Given the API email of a date (12-02's catalogue), When rendered for `en`, Then it uses the same `formatDate`.
- [x] Given `/en/books/<slug>`, When its HTML is read, Then `<link rel="alternate" hreflang="fr">` points to `/fr/books/<slug>`, `hreflang="en"` to `/en/books/<slug>`, `hreflang="x-default"` to the `/fr` one, and the canonical is the `/en` one; on `/fr/books/<slug>`, the canonical is the `/fr` one.
- [x] Given `PENDING_EN_NAMESPACES`, When the tests run, Then it no longer exists and every `fr.json` leaf key is in `en.json`.

## Edge Cases

- English strings are longer: chips, tab bar labels and buttons hold at 390 px without overflow (check the seller tab bar and the filters).
- Plurals: every `{count, plural, …}` has `one` / `other` in English.
- Server and test machines in UTC: the format tests pin the time zone through the module, not `TZ`.

## Out of Scope

- The CI guards (12-07); API error words (12-02); user content (12-04, 12-06).
