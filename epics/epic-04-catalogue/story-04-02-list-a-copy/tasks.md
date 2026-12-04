# Tasks — Story 04-02

## Status

done

## Pre-Implementation

- [x] Story 04-01 landed on the epic branch; otherwise stop (on `develop` at 386dea3, PR #44)
- [x] Read boards Vendeur-ajout, Vendeur-ajout-mobile
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: criteria 1–6, 8
- [x] Migration (status, description, sellerRef, publishedAt, CHECKs); seed listings `PUBLISHED`
- [x] `listings` module, `catalog/public` edition search, seam rule `PUBLISHED`; dependency-cruiser rules
- [x] Web `/seller/books/new` (sections 01, 02, 04 à venir, preview at 10 %), link from `/seller`; OpenAPI regenerated

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px; the published copy found as a reader

## Human to-do

## Result

- API: migration `20261202150000_listing_status` (enum `ListingStatus`, `status` default `PUBLISHED`, `publishedAt`, `description`, `sellerRef`; existing copies PUBLISHED, published at their creation; CHECKs `Listing_published_dated`, `Listing_priceXaf_range`, `Listing_quantity_max`, `Listing_description_length`, `Listing_sellerRef_length`), rollback `prisma/rollbacks/20261202150000_listing_status.down.sql`. New module `apps/api/src/listings` (`POST /v1/seller/listings`, `GET /v1/seller/listings/shop`, `GET /v1/seller/editions`, `@Roles('SELLER')`, approved shop read `FOR SHARE` in the write's transaction), `listings/public` (empty), `shops/own-shop.ts` through `shops/public`, `catalog/seller-editions.*` through the new `catalog/public`, the public-copy rule in `catalog/in-stock-copies.ts`. Shared `LISTING_RULES` (`packages/shared/src/listings.ts`) checked equal to the API's by `src/listings/listing-rules.spec.ts`. dependency-cruiser: `listings-boundaries`, `listings-public-only`, `catalog-public-only`, `catalog` → `listings` forbidden (each probed with a deliberate violation: 6 errors, then removed). OpenAPI regenerated; `api:check` no breaking change.
- Web: `/seller/books/new` (`app/(seller)/seller/books/new/page.tsx`, `components/seller/{listing-form,edition-picker,copy-fields,listing-preview}.tsx`, `lib/seller-listings{,-server}.ts`), `fr.json` `listingForm`, client namespace `listingForm`, routes `sellerBooks`/`sellerBookNew` (the « Livres » tab lights under `/seller/books`), the seller bar's « Ajouter un livre » now leads there (`/seller/page.tsx` untouched for PR #45).
- Red before the code (`pnpm exec vitest run --config ./vitest.config.e2e.ts test/seller-listings.e2e-spec.ts`, routes absent): `Tests 7 failed (7)`, e.g. `sellers find approved editions out of stock too — Error: expected 200 "OK", got 404 "Not Found"`. Green after: `Tests 7 passed (7)`.
- Behaviour broken on purpose, then restored: the seam's `PUBLISHED` replaced by `TRUE` → `× a draft is in no reader answer` (`AssertionError: expected [ { …(6) } ] to deeply equal []`); the shop gate without its status check → `× pending shop, reader and visitor are refused` (`expected 403 "Forbidden", got 201 "Created"`); web: commission at 5 % → `× preview at 10 % and Remise à venir`, `× computes the preview from the shared rate…`; ACCEPTABLE defects not required → `× says the ACCEPTABLE rule before sending…`, `× holds the API's bounds`. All restored green.
- Rollback tested: on `binah_e0402` inside a transaction rolled back (columns gone, migration row deleted, 45 published copies kept); on `binah_e0402_test` for real, then `prisma migrate deploy` applied it again (45 copies `PUBLISHED`). `prisma migrate diff` database → schema: empty.
- Browser (`cdt`, `e0402.localhost:3190`, API on **4192**: the assigned 4190 is on the Fetch standard's « bad port » list, Node's `fetch` refuses it — server components failed with `TypeError: fetch failed … bad port` while the `/api/v1` proxy worked). Dev seller « Awa Libraire » (`e0402-libraire@example.com`) owning the seed shop `page-237` in `binah_e0402` only. At 390 and 1440: search « ville cruelle » → both editions (Présence Africaine · poche · 1971, Éditions Africaines · broché · 1954), pick → « Sélectionné », « Bon état », 2 500 F → preview « Vous recevrez 2 250 F », « Commission · 10 % 250 F », « Remise » « À venir », no photo section. At 390: « Acceptable » without defects → « Décrivez les défauts d'un exemplaire « Acceptable ». », nothing sent; with defects, « Garder en brouillon » → toast, row `DRAFT`, `publishedAt` null. At 1440: « Publier sur ma vitrine » → toast, row `PUBLISHED`. Signed out, `/search?q=ville cruelle` at 390 and 1440 lists « Page 237 · Bastos » first; the reference `RAYON-B3` appears nowhere on the reader's page. No console error.

### Review round 1 (0 P0 · 0 P1 · 1 P2 · 7 P3, all fixed)

- Merged `origin/develop` (7687995, story 03-07) in `e4f3aa3`: `shops/public/index.ts` and `client-messages.ts` keep both sides; the generated OpenAPI files regenerated (`heavy pnpm run generate:api`); `20261202140000_store_change_requests` deployed on `binah_e0402` and `binah_e0402_test`.
- P2: one `charLength`. The API's `listing-rules.ts` imports it from `common/validation/char-length.ts` (its own copy deleted, `ListingText` a thin wrapper); the web's is `packages/shared/src/text.ts` (`listingTextLength` gone), and `LISTING_TEXT_FORBIDDEN` is `SHOP_TEXT_FORBIDDEN`. `listing-rules.spec.ts` holds both equal, now also on a variation selector (« ❤️ »): 2 passed.
- P3-1: `BookCondition` has its doc comment back (schema; `migrate diff` empty).
- P3-2: `apps/api/src/listings/listing-writes.spec.ts` fails on a `Listing` write outside `src/listings/` (client or SQL). Probe: a write appended to `shops/own-shop.ts` → `AssertionError: expected [ 'shops/own-shop.ts' ] to deeply equal []`; removed → `Tests 2 passed`.
- P3-3: 04-06's spec carries the « From 04-02 review » line on `WITHDRAWN` copies still reachable from the shelf.
- P3-4: the search field takes `SEARCH_RULES.queryMax` characters; a 400 is said at the field (« Tapez un titre, un auteur ou un ISBN, en 100 caractères au plus. »), no « Réessayer ». New test red before the fix (`expect(element).toHaveAttribute("maxLength", "100")` failed), green after.
- P3-5: e2e « an approval taken away meanwhile waits for the write it gates (FOR SHARE) » — a second `pg` connection (`lock_timeout` 300 ms) cannot refuse the shop while the write's transaction holds it. `FOR SHARE` removed → `AssertionError: expected 'refused' to be '55P03'`; restored → passed.
- P3-6: the seller edition search joins 06-02's budget test (`search.e2e-spec.ts`, CI=true, 20 000 books): two letters, words, a typo, six words, p95 < 100 ms. Run locally with `CI=true` through `heavy`: `Tests 1 passed`. The two-letter minimum stays.
- P3-7: « Remise » says « à venir » (criterion): the test expecting `04Remiseà venir` failed on `04RemiseÀ venir`, then passed. « Acceptable » kept (Decisions).
- Targeted runs after the fixes: api `src/listings` 4 passed, `seller-listings.e2e-spec.ts` 8 passed, web `listing-form.test.tsx` 11 passed.

- Browser recheck after round 1 (04/12, 390 and 1440, API 4192 / web 3190): the search field caps at 100 characters, « Ville cruelle » lists both editions with their label (Présence Africaine · poche · 1971, Éditions Africaines · broché · 1954), the « Remise » chip reads « à venir », the condition chips end on « Acceptable », commission 10 %; no console error.

### Rollback Notes

- Code: revert the merge. Data: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261202150000_listing_status.down.sql` deletes the copies not `PUBLISHED` (a draft or withdrawn copy would turn public without its status; their shelf rows cascade), drops the defects, references and dates, the CHECKs and the enum, and forgets the migration. Not lossless for drafts and the sellers' texts: take a backup first if any exist.
- Files: `apps/api/prisma/{schema.prisma,migrations/20261202150000_listing_status,rollbacks/…}`, `apps/api/src/{listings/**,catalog/{in-stock-copies,search.service,catalog.module,seller-editions.*,public/index}.ts,shops/{own-shop.ts,public/index.ts},app.module.ts}`, `.dependency-cruiser.cjs`, `packages/shared/src/{listings,index}.ts`, `apps/web/{app/(seller)/seller/books/new,components/seller,lib/seller-listings*.ts,lib/navigation.ts,lib/client-messages.ts,components/shell/seller-navigation.tsx,messages/fr.json}`, generated OpenAPI files, tests.

### Remaining risks

- Double tap: the buttons disable while a send runs, but the API is not idempotent by key; a second identical copy is the seller's to remove in 04-06 (spec edge case).
- `Listing.status` defaults to `PUBLISHED` (Decisions): a future writer of `Listing` that forgets it publishes.
- The seed shops have no owner: a seller can only list into a shop they own; the dev check gave `page-237` an owner in `binah_e0402` only.
