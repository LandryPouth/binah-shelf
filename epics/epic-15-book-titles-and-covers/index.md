# Epic 15 — Vraies couvertures et titres bilingues

## Intent

- Problem:
  - **Covers.** A book card shows the main photo of the book's cheapest copy, or a generated cover when that copy has no photo. The choice is made in four places:
    - `apps/api/src/catalog/book-cards.ts:40-47`, the CTE `cover`, cheapest then oldest then by id, used by `books.service.ts` and `home.service.ts`;
    - `apps/api/src/catalog/search.service.ts:279-300`, `:551` and `:579-585`, the search and the no-word search over `BookStockSummary`;
    - `BookStockSummary.coverListingId` / `BookOfferSummary.coverListingId` (`schema.prisma`, « the cheapest »);
    - the web's `BookCover` in `apps/web/components/catalog/book-card.tsx:42`.
  - **Book data.** `BookEdition` has no cover, and no open book data source is used. *(repo-observed)*
  - **Titles.** A title exists in one language only: `Book.title`, normalised into `searchText` / `searchTitle`. A reader who types « Houseboy » on the French site does not find « Une vie de boy ». Translating titles by machine is wrong, since a published title is a name, not a sentence (« Les Impatientes » is « The Impatient », not « The Impatient Women »). *(research report « Titres de livres bilingues », 12/12/2026)*
- Source: owner decisions of 12/12/2026 and 13/12/2026, including the main photo (see below); research report `~/dev/saas/reports/Titres de livres bilingues.md` and its notes. *(user-stated)*
- Actors: readers (search in either language, see the real cover), sellers (use the edition's cover, or film their copy and choose its main photo), the owner as admin (validates title pairs, removes a cover on request).
- Success signal:
  - a search card for a book whose edition has an Open Library cover shows that cover, not the cheapest copy's photo;
  - a copy with no ISBN, or with no valid cover, cannot be published without a photo;
  - the seller's chosen main photo is the one every card and gallery shows first;
  - « Houseboy » typed on `/fr` finds « Une vie de boy », shown under its French title with « Paru en anglais sous le titre *Houseboy* »;
  - the admin validates the 100–300 seeded pairs.
- Appetite: 4 stories, a few days.
- No-gos:
  - no machine-translated title, ever;
  - no source other than open ones: Open Library, Wikidata (CC0), BnF. Never ISBNdb (dropped by the owner on 12/12), Google Books, Amazon, WorldCat, Electre or Babelio;
  - no cover looked up by title, only by exact ISBN-13;
  - no live call to Open Library from a reader's page: covers are copied once to Cloudinary;
  - no automatic suggestions at listing time and no monthly dumps (later);
  - no embeddings, no Meilisearch;
  - no merge of two `Book` rows on a title.
- Must not change:
  - rule P5 (the book page lists every in-stock offer, cheapest first);
  - the copy's own photos on its offer (a seller's photo is never replaced by a cover on that offer);
  - the stock summaries' triggers, except the column a story names;
  - the 14-02 contact guard;
  - the `/fr` and `/en` URLs.

## Decisions of the owner

1. **12/12/2026:**
   - A title is never machine-translated.
   - A table of title aliases (language, source, `verified` flag, trigram index) links the editions of one work.
   - Cross-language search goes through verified aliases only. A reader who searches the English title with the interface in French finds the French edition, shown under its French title, and vice versa, with « Paru en anglais sous le titre … » / « Published in French as … ».
   - The admin validates. A batch of 100–300 pairs is seeded from open sources.
2. **12/12/2026 — open sources only:**
   - Open Library first, then Wikidata (CC0), then BnF (Licence Ouverte).
   - Each source is recorded with its licence and its attribution duty.
   - ISBNdb is dropped.
3. **12/12/2026 — covers:**
   - Open Library, by exact ISBN-13 only.
   - Empty or small images (under about 250×400 px) are refused.
   - A cover is copied once to Cloudinary, with its provenance.
   - The seller's photo stays required when there is no ISBN or no valid cover.
   - Depending on the ISBN or the edition, the seller uses the cover found or films their own copy.
4. **13/12/2026 — what a card shows:**
   - In search results, and everywhere a book card shows the cheapest copy's photo today, the card shows the **book's cover** first.
   - The cheapest copy's **main photo** is only the fallback, then the generated cover.
   - This overrides the report's « photo du vendeur en tête » for book cards. On a copy's own offer, the seller's photos still come first (rule P4).
5. **13/12/2026 — the main photo:**
   - Each copy has a « photo principale » the seller chooses among its photos.
   - It loads first everywhere: the offer's gallery, the cards, the search results, sharing and SEO.
   - Without a choice, the first photo is used.
   - One main photo per copy; when it is removed, the first photo takes over.

## Backbone

```text
s1   s2           (covers, main photo: independent; s1's card fallback reads the main photo s2 defines)
s3 ──► s4         (s4 seeds the table s3 creates and fills the screen s3 builds)
```

- **s1 — Real covers by ISBN, shown first on book cards** · `STANDARD`
  - Open Library lookup with its checks, a one-time copy to Cloudinary, provenance on `BookEdition`.
  - The listing form offers « Utiliser cette couverture ». A photo is required without a valid cover.
  - Book cards show the cover first, the cheapest copy's main photo as fallback.
- **s2 — The main photo** · `STANDARD`
  - The seller chooses the main photo among the copy's photos (`ListingPhoto.isMain`, one per copy by a partial unique index).
  - Without a choice, the first photo is used. When the main photo is removed, the first photo takes over.
  - `Listing.photoUrl` keeps meaning « the copy's main photo », so every card, gallery and Open Graph image follows.
- **s3 — Titles across languages** · `STANDARD`
  - `BookTitleAlias` with a trigram index; search and live search match verified aliases.
  - The book in the interface's language ranks first; the card and book page say « Paru en anglais sous le titre … ».
  - Admin screen to add, verify or remove an alias.
- **s4 — Seeded title pairs from open sources** · `STANDARD`
  - A committed file of 100–300 FR/EN pairs, each with its source and licence: Cameroonian and African literature, school set texts, classics.
  - An idempotent importer attaches them as unverified suggestions to the books that exist, and again when a matching book is created later.
  - The admin validates them on s3's screen.

Migrations, all additive:
- s1 adds cover columns to `BookEdition` and `Listing.useEditionCover`;
- s2 adds `ListingPhoto.isMain` and its partial unique index;
- s3 adds `BookTitleAlias` (new table, `pg_trgm` already installed);
- s4 adds at most the dismissed-suggestion memory.

Shared files:
- `apps/web/messages/{fr,en}.json`: s1 `cover`, s2 `listingPhotos.main*`, s3 `titleAlias` / `admin.titles`, s4 none beyond s3's. Same keys in both, with 12-07's checks.
- `apps/api/src/catalog/search.service.ts`: s1 and s3 both edit it. The second to land merges `develop` first.
- `apps/web/components/catalog/book-card.tsx`: s1 and s3.
- `apps/api/src/listings/*` and `apps/web/components/seller/listing-*.tsx`: s1 (the cover box, the relaxed photo rule) and s2 (the main photo). The second to land merges `develop` first.
- Generated OpenAPI files: on conflict take either side, then `pnpm run generate:api`.

## Context Strategy

- Default execution mode: `STANDARD`. None is `STRICT`:
  - no money, no access rule beyond the existing admin role, and no personal data;
  - s1's server-side fetch goes to one fixed host with a validated ISBN, which the review checks.
- Scout pre-step: no.
- Patterns in binah:
  - the cover choice: `catalog/book-cards.ts`, `catalog/search.service.ts`, `catalog/book-stock-summary.ts`;
  - Cloudinary: `listings/photo-uploads.*`, `common/cloudinary*`;
  - ISBN: `listings/seller-editions.*` and the web's `components/seller/book-fields.tsx` (`ISBN_OTHER_BOOK`);
  - normalisation: SQL `binah_normalise`, migrations `20261129120000_book_search` and `20261202130000_book_editions`;
  - ranking: `search.service.ts:129-143` (`searchTitle` exact or prefix, then `word_similarity`);
  - the admin page: `apps/web/app/[locale]/(admin)/admin/`, and `/admin/translation` from 12-05;
  - crons: under the 14-04 lock;
  - an external HTTP adapter behind a port, with a fake in tests: `@binah/translation`'s provider (12-04).
- No test calls Open Library, Wikidata or the BnF. Every test uses a fake adapter. Only s4's build script calls them, by hand, once.
- Heavy operations go through `binah-heavy`.

## Human prerequisites

- s1:
  - a contact address for Open Library's identified User-Agent (env `OPEN_LIBRARY_CONTACT`). Without it, the lookup is off and every copy needs a photo;
  - a lawyer's opinion on showing edition covers on a marketplace is advised before launch (report, « risque juridique »).
- s4: the owner skims the seeded list before it is validated in production.

## Dependencies on other epics

- After epic 12 is finished: s2's and s3's copy is bilingual, and 12-07's CI checks the catalogues.
- Before epic 11: its home cards reuse s1's card rule.
- Story 06-05 (live search) and 04-10 (one card per book) are the surfaces s1, s2 and s3 change.
- Story 14-06 (SEO): s1 changes the book page's Open Graph image to the cover first.

## Readiness

ready — every product question above is settled by the owner. Open questions are listed in each story's spec under « Questions » and do not block the start.
