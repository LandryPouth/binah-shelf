# Story 04-02 — Mettre un exemplaire en vente

## User Value

An approved bookseller puts a copy online in one sitting on their phone: finds the edition, says its condition, price and quantity, and publishes. The copy appears in the search and on its book page under their shop. This is the seller's walking skeleton: the form, the API, the catalogue seam and the reader search, end to end, without photos (generated cover) and without new references.

**Must land first:** story 04-01.

## Requirements

- New API module `listings` (see the epic's `## Boundaries`), routes under `/v1/seller/listings`, `@Roles('SELLER')`, and the caller's shop must be `APPROVED` (`shops/public`); otherwise 403 `SHOP_NOT_APPROVED`. *Décidé par l'humain le 02/12: approved shops only.*
- Edition search for sellers: `GET /v1/seller/editions?q=` (title, author or ISBN, normalisation of 06-01), over **all approved editions**, in stock anywhere or not, up to 10, each with work title, author, publisher, format, year, ISBN. Served by `catalog/public`.
- Migration on `Listing`: `status` (`DRAFT`, `PUBLISHED`, `WITHDRAWN`; existing and seed listings become `PUBLISHED`), `description` (defects, ≤ 500 characters), `sellerRef` (≤ 40 characters, private), `publishedAt`.
- Create: `POST /v1/seller/listings` with `editionId`, `condition`, `priceXaf`, `quantity`, `description?`, `sellerRef?`, `publish: boolean`. Rules, server-side (*décidé par l'humain le 02/12*):
  - price: whole XAF, 100 to 500 000;
  - quantity: opening quantity 1 to 99, set only at creation (changes wait for epic 05);
  - `description` required when `condition` is `ACCEPTABLE`, ≤ 500 characters;
  - `sellerRef` ≤ 40 characters, never shown to readers;
  - `publish: true` → `PUBLISHED` with `publishedAt`; `false` → `DRAFT` (« Garder en brouillon »).
- **A public copy** (decided by the human on 02/12): `PUBLISHED`, quantity > 0, shop approved (and, from 04-04, reference approved). Written once in `apps/api/src/catalog/in-stock-copies.ts`, so search, home, book page, shelf and shop counts follow.
- Web: `/seller/books/new` from boards Vendeur-ajout and Vendeur-ajout-mobile — « Mes livres · nouveau livre », section 01 « Quel livre ? » (search, pick, « Sélectionné »), section 02 « Votre exemplaire » (five conditions, « Défauts à signaler », price, quantity − 1 +, « Votre référence (facultatif) »), section 04 « Remise » shown « à venir » (epic 07), buttons « Publier sur ma vitrine » and « Garder en brouillon », and the preview « Ce que verront les lecteurs » with « Vous recevrez » computed from `COMMISSION_RATE_PERCENT` (10 %, rule A1) through `commissionXaf`. Section 03 Photos is not rendered (04-03); « Pas dans le catalogue ? » is not rendered (04-04); « Scanner le code-barres » is Phase 2. Entry point: a « Ajouter un livre » link on `/seller`.
- After publishing: a toast and a link to the copy's book page; after a draft, a toast.
- Listing writes are not journaled in `AuditEntry`: a seller's own catalogue is not a sensitive operation (rule D1); `createdAt` and `publishedAt` suffice.

## Acceptance Criteria

- [ ] Given a seller of an approved shop, when they publish a « Bon état » copy of an approved edition at 2 500 F, quantity 1, then a `PUBLISHED` listing exists and a reader's `/v1/search?q=` for its title returns it under that shop.
- [ ] Given the same form with « Garder en brouillon », when saved, then the listing is `DRAFT` and no reader search, home, book page or shop count shows it.
- [ ] Given a seller whose shop is `PENDING`, a reader, or a signed-out visitor, when they call a seller listing route, then 403, 403 and 401.
- [ ] Given a price of 99, 500 001 or 2 500.5, a quantity of 0 or 100, an `ACCEPTABLE` copy without defects, defects over 500 characters, or a reference over 40 characters, when posted, then 400 with a stable code and nothing is written.
- [ ] Given a request with an unknown field (`storeId`, `status`), when posted, then 400; the listing's shop is always the caller's.
- [ ] Given the seller searching « ville cruelle » in « Quel livre ? », when results come, then approved editions appear whether or not any shop has them in stock, each with publisher, format and year.
- [ ] Given the form at 390 px and 1440 px, when filled with 2 500 F, then the preview shows « Vous recevrez 2 250 F » and « Commission · 10 % 250 F », and « Remise » reads « à venir »; matching boards Vendeur-ajout and Vendeur-ajout-mobile without the photo section.
- [ ] Given the epic 06 suites, when they run after the migration, then they pass (existing listings are `PUBLISHED`).

## Edge Cases

- Double tap on « Publier »: one listing (the button disables; the API is not idempotent by key here — a second identical listing is the seller's to remove in 04-06; recorded risk).
- An edition whose work has no copy anywhere: publishing creates its first copy; the book page now answers.
- The seller's shop loses approval later (epic 10): its copies vanish through the existing approved-shop rule.

## UX

Boards Vendeur-ajout, Vendeur-ajout-mobile; mobile sticky action bar in `.glass*` if the board's buttons float; toasts of 02-08. Copy from the boards, corrected: 10 %, no « Commission pilote · 5 % ».

## Out of Scope

Photos (04-03), new references (04-04), editing or withdrawing (04-06), the price hint (04-06), stock changes (epic 05), delivery modes (epic 07).
