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
- Actors: readers (search in either language, see the real cover), sellers (use the edition's cover, or film their copy and choose its main photo, give the book's title in the other language, list and change a copy in one studio whose draft saves itself), the system (finds sure title links in open sources, links catalogue books whose title and author match), the owner as admin (removes, after the fact and rarely: a wrong title, a cover on a publisher's request; since 31/12, may link two titles, decision 6).
- Success signal:
  - a search card for a book whose edition has an Open Library cover shows that cover, not the cheapest copy's photo;
  - a copy with no ISBN, or with no valid cover, cannot be published without a photo;
  - the seller's chosen main photo is the one every card and gallery shows first;
  - « Houseboy » typed on `/fr` finds « Une vie de boy », shown under its French title with « Paru en anglais sous le titre *Houseboy* »;
  - the admin has no daily work: no queue, no validation; titles come from sellers and the system;
  - a seller who closes the page halfway finds the draft again, on any device, with what is missing; creating and changing a copy is one studio.
- Appetite: 16 stories (15-07 and 15-08 added by the owner on 13/12, 15-09 and 15-10 on 14/12, 15-11 on 30/12 and its follow-ups 15-13, 15-12, 15-16, 15-14 and 15-15).
- No-gos:
  - no machine-translated title, ever;
  - no source other than open ones: Open Library, Wikidata (CC0), BnF. Never ISBNdb (dropped by the owner on 12/12), Google Books, Amazon, WorldCat, Electre or Babelio;
  - no cover looked up by title, only by exact ISBN-13;
  - no live call to Open Library from a reader's page: covers are copied once to Cloudinary;
  - no monthly dumps (later);
  - no admin validation queue, for titles or anything else (owner, 13/12);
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
   - A table of title aliases (language, source, trigram index) links the editions of one work.
   - Cross-language search goes through these aliases. A reader who searches the English title with the interface in French finds the French edition, shown under its French title, and vice versa, with « Paru en anglais sous le titre … » / « Published in French as … ».
   - A batch of 100–300 pairs is seeded from open sources. *(Admin validation of 12/12 replaced on 13/12, decision 6.)*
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
6. **13/12/2026 — the admin does almost nothing; sellers and the system do the work:**
   - « l'admin de la plateforme ne doit pas vraiment faire beaucoup de travail, ce sont les vendeurs qui doivent faire tout ça, comme les titres, ou le système qui doit être assez intelligent pour le faire ou le faciliter ».
   - Titles: the system publishes a sure link from an open source (two precise editions) by itself; the seller may give the other-language title in the listing form, with suggestions, published at once and guarded by 14-02; two catalogue books are linked when the other title and the author match. No `verified` flag: the source sets the weight; a title typed by one seller weighs less and leaves with their listing.
   - The admin only removes, after the fact, from the book page: a wrong title, or a cover on a publisher's request (rare). No `/admin/titles` page.
   - **Amended — Decision (owner, 2026-12-31):** the owner may also **link** two titles, from the book page (story 15-16): a link given by the owner alone is sure. The other title is picked among the catalogue's books by the same author, never typed. Still no page, no queue and nothing to validate.
7. **13/12/2026 — photos, covers, sources:**
   - A published copy has **between 1 and 6 pictures in all**, a kept edition cover counting as one: one photo or the kept cover at least; the cover + 5 photos, or 6 photos, at most. `PHOTOS_MAX = 6` stays.
   - No « Photo de l'édition » label: the seller vouches for the copy's condition.
   - The book page looks good with one picture as with six: one shows large with no empty gallery; several open on the main photo.
   - `OPEN_LIBRARY_CONTACT`: the owner's contact address, given on 13/12, kept out of the repository (set in the local `.env` and on the API host).
   - A lawyer's opinion comes later and does not block while the sources are free and open.
8. **13/12/2026 — 15-04 last:** the seeded pairs run after every other epic, since what sellers will list is not yet known. The pairs are applied by the system when title and author match, with no validation.
9. **13/12/2026 — titles, split and threshold:**
   - A title typed by sellers weighs fully from **two different sellers**; typed by one seller only, it is published but weighs less (no typo match, ranked after own titles) and leaves with that seller's listing.
   - 15-03 is split now: 15-03 keeps the seller's field, the catalogue match and the search; the Open Library and Wikidata lookup becomes 15-05, right after it.
   - For 15-05 (15-03 review round 2): 15-03's JSON-LD writes `alternateName` and `workTranslation` but not `translationOfWork`, since nothing says which linked book is the original. 15-05 writes it once a source (Open Library, Wikidata) names the original work. **Deferred on 13/12 (15-05 review round 1, P2-4; Assumption (owner absent)):** 15-05 does not write it: its job keeps no record of which edition is the original (Open Library's `translation_of` is a bare label, and Wikidata needs P364 on the work), so a later story writes `translationOfWork` once the original's language is read and kept.
10. **13/12/2026 — one studio with an autosaved draft:**
   - « on doit avoir un seul studio de création et de modification »: one screen and one set of steps creates and changes a copy.
   - The draft exists on the server from « Ajouter un livre », saves as the seller types, may be half-filled, and is found again on another device; « Mes livres » lists « À compléter » with what is missing; publishing lists what blocks.
   - A published copy changes for readers only when its changes are published.
11. **13/12/2026 — the ISBN first (story 15-07):**
   - « si un vendeur rentre l'ISBN d'un livre, tous les autres champs qu'on peut trouver en ligne sur le livre peuvent être remplis automatiquement », without letting the seller change the title, the date or the book's other own facts; the seller keeps their description and pictures. The ISBN is the first field of the studio.
   - Decision (owner 13/12): wrong facts go through « Signaler une erreur »; the owner corrects them on the guichet, once, for everyone; the seller can still publish meanwhile. A correction desk after the fact, not a validation queue (decision 6 holds).
   - Decision (owner 13/12): 15-07 runs right after 15-06, before the rest of epic 11.
12. **13/12/2026 — covers in the background, kept at publish (story 15-08):**
   - The owner's browser test of « Can't Hurt Me » failed: Open Library takes 30–40 s per cover from Yaoundé, and 15-01 gave up after 8 s.
   - The cover is fetched in the background: the seller types the ISBN and carries on, and the cover appears when it arrives, in the studio or on the copy already published.
   - Our catalogue is the backup of the outside source. When a copy is **published**, its cover (a Cloudinary copy) and its facts (15-07) are kept by ISBN, so later sellers load them from us and only the first seller pays the outside cost.
   - Nothing enters the catalogue from a draft: a fetched cover waits as a candidate in the lookup cache until a copy is published.

13. **14/12/2026 — the ISBN completes as you type (15-09) and the barcode scan (15-10):**
   - « quand un user commence à rentrer un isbn, on peut comparer à la bd et commencer à faire une proposition de 3 max au fur à mesure qu'il tape […] tout ça part de la bd et des données déjà existantes, rien d'inventé ».
   - Decision (owner 14/12, on the proposal): the shop's own books first; nothing when the prefix is too vague (more than 50 matches); « Vouliez-vous dire… » for an ISBN one typo away; catalogue only, never `IsbnFacts`. The camera scan is a separate story, 15-10.

14. **30/12/2026 — one book, one result (15-11, 15-13, 15-12, in this order, then 15-16 and 15-14 in either order; 15-15 any time after 15-11):**
   - Searching « deep work » shows two results with one title and one author; the owner wants one, with its three copies, the languages available, and a choice of language on the page.
   - Printings (`Book` rows) are grouped, never merged: « no merge of two `Book` rows on a title » still holds, and an author is always compared too.
   - Assumption (owner absent): split in three. 15-11 groups the same title and author and shows it (search, page, requests); 15-13 puts each copy on the printing of its own language and adds the choice of language on the page; 15-12 groups titles that change with the language and covers the other surfaces.
   - Assumption (unconfirmed, 31/12): 15-12 is split in three when it is specified. 15-12 keeps the titles that change with the language (search, page, requests); **15-14** covers the home, the shelves and the sitemap; **15-15** writes the copy's language in the cart and the order. The owner's own link (approved by the owner on 31/12) is cut out of 15-12 as **15-16**, with no migration (orchestrator's choice, for the size of the pull request). Where 15-11 and 15-13 say « until 15-12 » about the home, the rail, « Pour vous » or the sitemap, read 15-14.

## Backbone

```text
s1   s2   s3      (covers, main photo, titles: independent; s1's card fallback reads the main photo s2 defines)
s3 ──► s5          (s5 writes aliases through s3's service)
s1 + s2 + s3 ──► s6   (the studio carries the cover box, the main photo, the other-title field)
s1 + s5 + s6 ──► s7   (s7 fills and locks the studio's book from the ISBN: s1's cover, s5's Open Library reader, s6's studio)
s7 ──► s8            (s8 fetches covers in the background and copies them at s7's publish)
s7 ──► s9 ──► s10    (s9 suggests catalogue ISBNs while typing; s10 scans the barcode; s9 may run beside s8)
s3 + s5 ──► s11 ──► s13 ──► s12 ──► s16   (s11 groups the printings of one work; s13 puts each copy on its language; s12 adds the links s3 and s5 wrote; s16 lets the owner add one)
                            s12 ──► s14   (s14 shows works on the home and the shelves; does not wait for s16)
            s11 ──► s15                  (the copy's language in the cart and the order; may run beside s12)
s5 … s16 ──► … every other epic … ──► s4   (s4 seeds s3's table, last of all; its pairs then group by s12's rule)

Order: s1, s2, s3, s5, s6, s7, then s8 and s9 side by side, s10, s11, s13, s12 (s15 beside it), then s16 and s14 in either order, then s4 last of all epics.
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
  - `BookTitleAlias` with a trigram index; search and live search match live aliases, weighed by source.
  - Aliases come from the seller's optional field with suggestions, and from title-and-author matches in the catalogue. All published at once. The table already holds the open sources' `source` values and weight for s5.
  - The book in the interface's language ranks first; the card and book page say « Paru en anglais sous le titre … ».
  - The admin only has « Retirer ce titre » on the book page.
- **s5 — Titles from open data** · `STANDARD` (split from s3, owner 13/12)
  - A job under the 14-04 lock looks each new ISBN-13 edition up in Open Library and Wikidata and writes only sure links (two precise editions, language and title on both) through s3's service.
  - Shares s1's Open Library budget and User-Agent; obeys s3's tombstone and the 14-02 guard; no call in the seller's request.
- **s6 — One studio with an autosaved draft** · `STANDARD`
  - `ListingDraft` (a new copy, or changes to an existing one), saved as typed with a revision, half-filled allowed, missing codes translated by the web.
  - One studio replaces `ListingForm` and `ListingEditor`: steps Le livre, L'exemplaire, Photos, Vérifier et publier; a published copy changes on « Publier les modifications » only.
  - « Mes livres » gains « À compléter ».
- **s7 — The ISBN first** · `STRICT` (added by the owner, 13/12)
  - The ISBN is the studio's first field. A known ISBN (the catalogue first, then Open Library) fills the title, author, publisher, year, pages, language and cover, read-only; the seller keeps condition, price, description and photos. No ISBN or an unknown one: manual entry.
  - The server holds the lock on every write route (`IsbnFacts` stored by ISBN, provenance on `BookEdition`).
  - « Signaler une erreur » → a « Fiche à corriger » row on the guichet; the owner corrects once for everyone, journaled.
- **s8 — Covers in the background, kept at publish** · `STANDARD` (added by the owner, 13/12)
  - The cover lookup never waits for Open Library: it answers `PENDING` and queues one fetch per ISBN. A worker (an in-process kick plus a cron sweep under the 14-04 lock, key 13) fetches with 60 s and one retry.
  - A fetched cover is a candidate (bytes in `CoverCandidate`), previewed in the studio through our API; it goes to Cloudinary and `EditionCover` only when a copy keeping it is published.
  - A pending cover does not count toward the minimum of one picture.
- **s9 — The ISBN completes as you type** · `STANDARD` (added by the owner, 14/12)
  - From 4 digits, up to 3 catalogue editions whose ISBN starts with them, the shop's own first; nothing when too vague; « Vouliez-vous dire… » one typo away. Catalogue only.
- **s10 — Scan the barcode** · `QUICK` (added by the owner, 14/12)
  - The phone's camera reads the EAN-13 through `BarcodeDetector`; elsewhere, typing as before.
- **s11 — One book, one result** · `STRICT` (added by the owner, 30/12)
  - `Book.workId`, kept by the database: the printings with the same title and author are one work. Stock summaries per work, with one row per language. One lock per work, taken first by every write of a book.
  - One result in search and live search, with its languages; the page shows every copy with its language; old addresses answer, one canonical per interface language.
  - Any copy of the work answers a request.
- **s13 — A copy joins the book of its language** · `STRICT` · right after s11
  - A seller's copy joins the printing of its own language, created if needed; correcting its language moves it. « Newport, Cal » finds « Cal Newport ».
  - A printing left without copies stays while the book lives through another one: its address keeps answering.
  - On the page, a choice of language (`?language=`), also opened from a filtered search.
- **s12 — One book, two titles, one result** · `STRICT` · after s13
  - Criterion 7 of 15-11's card: « Une vie de boy » / « Houseboy » is one result and one page, under the title of the site's language, when the link is sure: an open source or two different shops; the same compared author; one French and one English title, one partner each.
  - The pairs are computed by the same triggers; `workId` keeps its meaning; nothing is merged. The lock of a work is keyed on its compared author.
  - « Retirer ce titre » separates the two books again, for good until s16. Copies, carts and orders never change; a request that only the other title answered opens again.
- **s16 — The owner joins two titles** · `STRICT` · right after s12
  - « Réunir avec un autre titre » on the book page, as admin: the other title is picked among the author's books, never typed. Sure alone, ranked before every other link, journaled; lifts an earlier removal.
  - s12 brings the source `OWNER` and its rank; one migration replaces the pair function, so that the owner's link does not ask volumes or numbers to agree. Done (01/01/2027).
- **s14 — A book once on the home and the shelves** · `STANDARD` · after s12
  - The home, the idle search shelves, « Du même rayon », « Pour vous » (a kept or bought book is never suggested in its other language): one card per work, with the page's price and shops. « Demandes »: the tab of the books the shop has had also takes the other title's requests. Sitemap: canonical addresses only. The cover follows the language of the title shown, in the search and at the top of the page too.
  - A shop's own page keeps one card per copy.
- **s15 — The copy's language in the cart and the order** · `STANDARD` · any time after s11, specified on its own branch
  - Written wherever a chosen copy is named after the book page; frozen on the order's lines (a new nullable column). Its own `spec.md` decides.
- **s4 — Seeded title pairs from open sources** · `STANDARD` · **last of all epics**
  - A committed file of 100–300 FR/EN pairs, each with its source and licence: Cameroonian and African literature, school set texts, classics.
  - An idempotent importer attaches them, live at once, to the books whose title and author match, and again when a matching book is created later. Nobody validates.

Migrations, all additive:
- s1 adds cover columns to `BookEdition` and `Listing.useEditionCover`;
- s2 adds `ListingPhoto.isMain` and its partial unique index;
- s3 adds `BookTitleAlias` and `BookTitleAliasClaim` (new tables, `pg_trgm` already installed);
- s5 adds `BookEdition.titleLinksStatus` and `titleLinksCheckedAt`;
- s6 adds `ListingDraft`;
- s7 adds `BookEdition.factsSource`/`factsSourceId`, `IsbnFacts` and `IsbnFactsReport`;
- s8 adds `CoverCandidate`;
- s11 adds `Book.workAuthor`, `workKey`, `workId`, `workRayon`, `WorkStockSummary`, `WorkOfferSummary` and their triggers;
- s13 adds none;
- s12 adds the source `OWNER` (a migration of its own), then functions, triggers and one index, no column; it queues the catalogue's editions once for s5's lookup;
- s14 adds none;
- s16 adds no column: `20270101000100_owner_link_any_volume` replaces one function;
- s15 adds `OrderItem.language`;
- s4 adds none.

Shared files:
- `apps/web/messages/{fr,en}.json`: s1 `cover`, s2 `listingPhotos.main*`, s3 `titleAlias`, s6 `studio`, s4 and s5 none. Same keys in both, with 12-07's checks.
- `apps/api/src/catalog/search.service.ts`: s1 and s3 both edit it. The second to land merges `develop` first.
- `apps/web/components/catalog/book-card.tsx`: s1 and s3.
- `apps/web/components/seller/book-fields.tsx`: s1 (the cover box) and s3 (the other-title field).
- s1 and s5 share the Open Library budget and User-Agent: s5 reuses s1's.
- `apps/api/src/listings/*` and `apps/web/components/seller/listing-*.tsx`: s1 (the cover box, the relaxed photo rule), s2 (the main photo), s3 (the other-title field), then s6 moves them all into the studio and removes `listing-form.tsx` and `listing-editor.tsx`. Each merges `develop` first.
- Generated OpenAPI files: on conflict take either side, then `pnpm run generate:api`.

## Context Strategy

- Default execution mode: `STANDARD` (s8 included). Only s7 (a server-held lock on shared facts, an admin write route, a report route), s16 (an admin write route), s11 and s12 (triggers on `Book`, on its other titles and on the summaries behind every search) and s13 (which book a seller's copy is) are `STRICT`. The others are not:
  - no money, no access rule beyond the existing admin role, and no personal data;
  - s1's server-side fetch and s5's job go to fixed hosts with a validated ISBN, which the review checks;
  - s6's draft routes are checked for ownership like today's copy routes.
- Scout pre-step: no.
- Patterns in binah:
  - the cover choice: `catalog/book-cards.ts`, `catalog/search.service.ts`, `catalog/book-stock-summary.ts`;
  - Cloudinary: `listings/photo-uploads.*`, `common/cloudinary*`;
  - ISBN: `listings/seller-editions.*` and the web's `components/seller/book-fields.tsx` (`ISBN_OTHER_BOOK`);
  - normalisation: SQL `binah_normalise`, migrations `20261129120000_book_search` and `20261202130000_book_editions`;
  - ranking: `search.service.ts:129-143` (`searchTitle` exact or prefix, then `word_similarity`);
  - admin-only actions on a public page: the book page, `@Roles('ADMIN')` routes and `audit`;
  - crons: under the 14-04 lock;
  - an external HTTP adapter behind a port, with a fake in tests: `@binah/translation`'s provider (12-04).
- No test calls Open Library, Wikidata or the BnF. Every test uses a fake adapter. s1's lookup and s5's job call them in the running app only; s4's build script calls them by hand, once.
- Heavy operations go through `binah-heavy`.

## Human prerequisites

- None blocks. `OPEN_LIBRARY_CONTACT` is given (owner, 13/12): the run writes it in the local `.env` only (`apps/api/.env.example` holds a generic example); the owner sets it on the API host at deploy.

## Later

- A lawyer's opinion on showing edition covers: later, not blocking while the sources are free and open (owner, 13/12).
- A scan module so the platform makes its own covers and pages from the sellers' scans (owner, 13/12).

## Dependencies on other epics

- After epic 12 is finished: s2's and s3's copy is bilingual, and 12-07's CI checks the catalogues.
- Before epic 11: its home cards reuse s1's card rule (s1, s2, s3, s5, s6); s7 before 11-05 (« Mettre en vente » opens the studio). s8 runs right after s7.
- s4 after every other epic.
- Story 06-05 (live search) and 04-10 (one card per book) are the surfaces s1, s2 and s3 change.
- Story 14-06 (SEO): s1 changes the book page's Open Graph image to the cover first.

## Readiness

ready — every product question above is settled by the owner. Open questions are listed in each story's spec under « Questions » and do not block the start.
