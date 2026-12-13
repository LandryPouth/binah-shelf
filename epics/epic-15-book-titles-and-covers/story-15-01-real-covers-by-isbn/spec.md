# Story 15-01 — De vraies couvertures, trouvées par l'ISBN

## User Value

A reader scrolling the search sees each book's real cover, the one printed on the edition, instead of whichever photo the cheapest copy happens to have, or a generated drawing. A seller who types an ISBN sees the edition's cover and can use it in one tap. They film their own copy when there is no cover or when they want to show its condition. A copy with no ISBN, or with no valid cover, cannot go online without a photo.

## Requirements

### Lookup: API, module `catalog`, adapter behind a port

- Port `CoverSource.find(isbn13, deadline?)` → `{ imageUrl, sourceId, width, height, bytes, type } | null` (review round 1: the bytes checked are what Cloudinary stores).
  - The adapter is `OpenLibraryCovers`.
  - Tests use a fake. No test reaches the network.
- Open Library request: `https://covers.openlibrary.org/b/isbn/<isbn13>-L.jpg?default=false`.
  - Only an ISBN-13 that passes its check digit is ever sent, and the host is fixed: no URL comes from a user.
  - Identified User-Agent: `BinahShelf/<version> (+<OPEN_LIBRARY_CONTACT>)`.
  - `OPEN_LIBRARY_CONTACT=contact@example.org`, the address the owner gave on 13/12: in `apps/api/.env.example`, in the local `.env` and in the API's config schema. It is sent to Open Library only, in the User-Agent.
  - Without `OPEN_LIBRARY_CONTACT`, the adapter answers `null` for everything, logs once at start-up, and calls nothing.
- These count as « no cover »:
  - an answer 404 or 403;
  - more than 8 s;
  - an image whose width is under 250 px or whose height is under 400 px (constants `COVER_MIN_WIDTH`, `COVER_MIN_HEIGHT`, the owner's threshold);
  - a body under 1 KB;
  - a type other than JPEG, PNG or WebP.
- Budget:
  - at most 20 lookups a minute for the process, well under Open Library's 100 per 5 minutes per IP;
  - past the budget, the answer is « unknown, try later », never « no cover ».
- What the edition keeps:
  - a cover found is copied **once** to Cloudinary (upload by remote URL, folder `<CLOUDINARY_FOLDER>/covers/<isbn13>`);
  - `BookEdition` keeps:
    - `coverUrl`, the Cloudinary delivery URL;
    - `coverSource` (`OPEN_LIBRARY`);
    - `coverSourceId`, Open Library's cover id;
    - `coverWidth` and `coverHeight`;
    - `coverCheckedAt`;
    - `coverStatus` ∈ `FOUND`, `NONE` or `REMOVED`.
- When the edition is looked up again:
  - `NONE` is looked up again after 30 days;
  - `REMOVED` (by the admin) is never looked up again;
  - `FOUND` is never looked up again.

### Seller: the listing form (04-07)

- When the form has a valid ISBN-13, `GET /v1/seller/editions/cover?isbn=` (role seller) answers the edition's cover, using the stored one or a lookup within the request's 8 s.
  - The answer is `{ status: 'FOUND', url } | { status: 'NONE' } | { status: 'UNKNOWN' }`.
  - The route never returns Open Library's URL, only Cloudinary's.
- `FOUND`:
  - the form shows the cover under « Couverture de l'édition », with the checkbox « Utiliser cette couverture », checked by default;
  - below it, the invitation « Ajoutez des photos de votre exemplaire » stays;
  - photos are optional then.
- `NONE`, `UNKNOWN`, no ISBN, or the box unchecked: at least one photo of the copy is required to publish, as today.
  - Today a photo is **always** required to publish: `photoRequired()` in `apps/api/src/listings/listing-photos.ts:16`, thrown at `seller-listings.service.ts:119` and `my-listings.service.ts:172,200`, code `PHOTO_REQUIRED` in `packages/shared/src/errors.ts:79`.
  - This story **relaxes** the rule: a copy whose edition has a `FOUND` cover, with « Utiliser cette couverture » kept, may be published without a photo.
  - The same three places check it, with the same code and sentence.
  - A draft can still be saved without a photo.
- What the box writes:
  - checked: the copy shows the edition's cover as its image when it has no photo;
  - unchecked with no photo: nothing can be published.
- Copies published before this story all have a photo; nothing changes for them.
- **One rule for the count: a published copy has between 1 and 6 pictures in all, a kept edition cover counting as one** (owner, 13/12: « 6 photos ça va, la couverture prise en ligne comprise », « Donc on a entre 1 et 6 »):
  - minimum 1: one seller photo **or** the kept cover; 0 pictures → 400 `PHOTO_REQUIRED`;
  - maximum 6: the kept cover + 5 photos, or 6 photos; 7 in all → refused;
  - `PHOTOS_MAX = 6` (`apps/api/src/listings/listing-rules.ts:52`) stays and is checked on the total;
  - over the limit: 400 `VALIDATION_FAILED` on `photoUploadIds` as today, with the sentence « 6 photos au plus, couverture comprise. » / « 6 photos at most, cover included. »; the form disables « Ajouter une photo » at the limit and says so.
- **No label on the offer**: a copy that shows the edition's cover carries no « Photo de l'édition » mention. The seller vouches for the condition of the copy they list (owner, 13/12).

### Reader: what a picture shows

1. **Book cards** (search, no-word search, live search, home, shelf: everything `bookCards` and `search.service` feed), and the book page's header picture and Open Graph image (14-06):
   1. the cover of the edition of the **cheapest counted copy**, if it has one;
   2. else the cover of another counted copy's edition, cheapest first;
   3. else the **main photo** of the cheapest counted copy: today its first photo (`Listing.photoUrl`, written from `photos[0]` in `seller-listings.service.ts:133` and `my-listings.service.ts:169`); after story 15-02, the photo the seller chose as main;
   4. else the generated cover.

   One rule, one place in the API (a function next to `copyDetails`, used by `book-cards.ts` and the three cover CTEs of `search.service.ts`). The DTO `BookCardDto.photoUrl` keeps its name, and its description changes to this rule.
2. **A copy's own offer** (book page P5, storefront, cart line, order, parcel):
   1. the copy's photos first, its main photo leading, as today (rule P4);
   2. else, if the seller kept « Utiliser cette couverture », its edition's cover;
   3. else the generated cover.
- Attribution:
  - under a cover shown on the book page, a discreet « Couverture : Open Library » links to the edition on openlibrary.org;
  - on cards, no mention (the space is too small); the attribution is on the book page and in `docs/product/data-sources.md`.
- Admin, the only admin action of this story and a rare one (a publisher's request): on the book page, seen as admin, « Retirer cette couverture » for an edition. No list, no queue, nothing to do day to day.
  - It sets `REMOVED`, deletes the Cloudinary copy, and writes an `AuditEntry`.
  - It is for a takedown request.

### Rules and docs

- Business rule P4 is amended, in `docs/product/business-rules.md`, with the owner's decision of 12/12 and 13/12: « the copy's photos are required unless its edition has a valid cover and the seller keeps it; a book card shows the edition's cover first ».
- New file `docs/product/data-sources.md`:
  - each external source with its licence, its attribution duty and its usage limits;
  - Open Library « no rights claimed », covers under the publishers' copyright: thumbnails tied to an offer, never used in advertising;
  - the sources 15-03 (Wikidata, for title links) and 15-04 will add.

## Acceptance Criteria

- [ ] Given the fake source returns a 600×900 JPEG for ISBN 9782266261548, when a seller asks `GET /v1/seller/editions/cover?isbn=9782266261548`, then the answer is `FOUND` with a Cloudinary URL, the edition stores `coverStatus FOUND`, its provenance and the size, and a second request does not call the source again.
- [ ] Given the source returns 404, a 128×212 image, a 600-byte body, or times out after 8 s, when the cover is asked, then the answer is `NONE` (the timeout: `UNKNOWN`), nothing is uploaded, and `NONE` is not looked up again before 30 days.
- [ ] Given an invalid ISBN, or a valid ISBN-10, when the cover is asked, then 400 and no request leaves the API; given `OPEN_LIBRARY_CONTACT` unset, then `NONE`/`UNKNOWN` and no request leaves.
- [ ] Given a seller publishing a copy with no photo, when its edition has no valid cover or no ISBN, or the box is unchecked, then 400 `PHOTO_REQUIRED` as today (create, edit and publish again); when the edition has a `FOUND` cover and « Utiliser cette couverture » is kept, then it is published; given that copy, when its edition's cover is later removed by the admin, then it stays published and shows the generated cover until the seller adds a photo.
- [ ] Given a book whose cheapest copy has a seller photo and whose edition has a cover, when it appears in `/fr/search?q=…`, the no-word search, the live search and the home, then its card shows the cover; given no counted copy's edition has a cover, then the card shows the cheapest copy's photo; given neither, the generated cover.
- [ ] Given the 1-to-6 rule: 0 pictures (no photo, box unchecked or no cover) → 400 `PHOTO_REQUIRED`; the kept cover alone → published; 7 pictures in all → refused. Given an edition with a `FOUND` cover kept by the seller, when the copy is sent with 6 photos, then 400 with the sentence « 6 photos au plus, couverture comprise. » in the seller's language and nothing changes; with 5 photos, then it is published and shows 6 pictures (the 5 photos, then the cover); with the box unchecked, 6 photos are accepted.
- [ ] Given that book's page, then each offer shows its own photos first, the header and the Open Graph image show the cover, and « Couverture : Open Library » links to openlibrary.org.
- [ ] Given the admin removes an edition's cover, then the card falls back to the photo, the edition is never looked up again, and an audit row names the admin.
- [ ] Browser check at 390 px and 1440 px: the listing form with a found cover (box checked, then unchecked → « Ajoutez au moins une photo »), a search page with covers, a book page with the attribution.

## Edge Cases

- Two editions of one book, one with a cover, the cheapest copy on the other: the card shows the cover of the edition that has one (rule 1.2). The price « dès » stays the cheapest copy's.
- A cover found later for an edition already on sale: cards change at the next read. No summary trigger needs it if the rule reads `BookEdition` at query time. If a summary keeps a cover id, the plan says how it is refreshed.
- An ISBN typed with dashes or spaces: normalised before the check (existing `isbn` normaliser).
- Cloudinary down while copying: `UNKNOWN`, nothing stored, looked up again next time.

## UX

- Boards:
  - `Vendeur-ajout*`: the cover appears where the photos are proposed;
  - `Recherche*` and the book page: no new element except the attribution line.
- Copy, French and English, via messages:
  - « Couverture de l'édition » / « Edition cover »;
  - « Utiliser cette couverture » / « Use this cover »;
  - « Ajoutez des photos de votre exemplaire » / « Add photos of your copy »;
  - « Ajoutez au moins une photo de votre exemplaire. » / « Add at least one photo of your copy. »;
  - « Couverture : Open Library » / « Cover: Open Library ».

## Out of Scope

- Any lookup by title.
- BnF covers.
- Suggestions of title or edition at listing time.
- Background backfill of existing editions; a later idea, under the same budget.
- Showing a cover in WhatsApp messages.

## Questions (do not block)

None left. Settled by the owner on 13/12:
- no « Photo de l'édition » label on an offer that shows the edition's cover;
- `OPEN_LIBRARY_CONTACT` is `contact@example.org`;
- the cover counts in the 6 photos;
- a lawyer's opinion comes later and does not block, as long as the sources are free and open.
