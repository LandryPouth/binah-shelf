# Story 15-08 — Les couvertures en arrière-plan, gardées à la publication

## User Value

A seller in Yaoundé types the ISBN of « Can't Hurt Me » and goes on filling in the condition, the price and the photos, without waiting. Open Library answers in 30 to 40 s from here (measured on 13/12; 15-01 gave up after 8 s, so the cover never came). Behind the scenes, the server fetches the cover, and it shows up in the studio when it arrives, or later on the copy already published. Once a copy of that book is published, the cover and the book's facts become part of the Binah catalogue. The next seller who types the same ISBN gets them at once from our catalogue: only the first seller pays the cost of the outside source. Nothing enters the catalogue from a draft. *(owner, 13/12/2026)*

## What exists today (repo-observed)

- **Story 15-01** (`apps/api/src/listings/covers/`):
  - `EditionCovers.cover(isbn)` serves `GET /v1/seller/editions/cover?isbn=`. Inside the seller's request, it looks the cover up at Open Library (`OpenLibraryCovers`, `COVER_LOOKUP_DEADLINE_MS = 8_000`), checks the image (≥ 250×400 px, ≥ 1 KB, JPEG/PNG/WebP), copies it **at once** to Cloudinary (`<CLOUDINARY_FOLDER>/covers/<isbn13>`) and writes `EditionCover` (`FOUND`, `NONE`, `REMOVED`), keyed by ISBN.
  - It answers `FOUND` (Cloudinary URL), `NONE` or `UNKNOWN`. Book cards and the book page read `EditionCover`.
- **Story 15-07** (in progress, stacked on 15-06; owner rule of 13/12: « catalogue written at publish only »):
  - `GET /v1/seller/editions/by-isbn` is the studio's one lookup: catalogue, then the lookup cache `IsbnFacts`, then Open Library. It returns `cover` in 15-01's shape.
  - The publish path (draft publish, `POST /v1/seller/listings`, `PATCH /v1/seller/listings/:id`) creates the edition from the cached facts, with `factsSource`.
- **Story 15-05**: `common/open-library/` holds the process's shared Open Library budget and identity.
- **Background work**: `@nestjs/schedule` crons under `withCronLock` (`common/cron-lock.ts`, `CRON_LOCK`, story 14-04). There is no queue.

## Requirements

### The lookup never waits for Open Library

- The cover answer (`GET /v1/seller/editions/cover`, and `cover` inside 15-07's `by-isbn`) **never calls Open Library inside the request**. It answers from what is stored:
  - `FOUND` + `url`: the catalogue has the cover (`EditionCover` `FOUND`, a published book's copy on Cloudinary);
  - `FOUND` + `previewUrl`: the cover was fetched and checked but no copy of it is published yet (see « The candidate »);
  - `PENDING`: the fetch is queued or running;
  - `NONE`: nobody has this cover (checked fewer than 30 days ago), or the admin removed it (`REMOVED`);
  - `UNKNOWN`: the fetch failed twice, or `OPEN_LIBRARY_CONTACT` is unset.
- An ISBN with no stored answer, an expired `NONE`, or a failed fetch asked again by a new lookup: the answer is `PENDING`, and a fetch is queued for that ISBN (one row per ISBN, whichever seller asks).
- The route keeps 15-01's rules: role seller; ISBN-13 with a valid check digit, else 400 `ISBN_INVALID`; 10 lookups a minute per account.

### The fetch, in the background

- A worker fetches the queued covers outside any seller's request:
  - triggered right after the lookup answers (in the same process, never awaited by the request);
  - and swept every minute by a cron under `withCronLock` (`CRON_LOCK.COVER_FETCH = 13`), for anything left queued (a restart, another instance).
- A row is claimed before it is fetched, so two workers never fetch the same ISBN.
- Each attempt:
  - takes one lookup from 15-05's shared Open Library budget; with the budget spent, the row waits for the next sweep and this does not count as an attempt;
  - has **60 s** (`COVER_FETCH_DEADLINE_MS`);
  - keeps 15-01's request, identity and checks (fixed host, digits only in the URL, size, bytes, type).
- After a failed attempt (timeout, network error, 5xx), **one retry** comes after 2 minutes. A second failure makes the row `FAILED`: the lookup answers `UNKNOWN`, and the next seller's lookup queues it again.
- A 404/403, or an image that fails the checks, makes the row `NONE`, looked up again after 30 days (15-01's rule).

### The candidate: held, not published

- A cover fetched and checked is kept as a **candidate** in the lookup cache: the image bytes, type, width, height and Open Library's cover id. It is not sent to Cloudinary and not written to `EditionCover`.
- The studio shows it through `GET /v1/seller/editions/cover/preview?isbn=` (role seller): the bytes, with the stored type and `Cache-Control: private, max-age=3600`. It is never Open Library's URL; the seller's browser never calls Open Library.
- If no copy of that ISBN is published within **7 days** of the fetch, the cron drops the candidate's bytes; the next lookup queues it again.

### At publish: our catalogue keeps it

- When a copy is published (draft publish, `POST /v1/seller/listings`, `PATCH /v1/seller/listings/:id`) with a valid ISBN, keeps « Utiliser cette couverture », and the ISBN's candidate is `FOUND` while `EditionCover` is not:
  - after the publish transaction commits (never inside it), the candidate is copied to Cloudinary (`<CLOUDINARY_FOLDER>/covers/<isbn13>`, 15-01's check on Cloudinary's own report);
  - `EditionCover` becomes `FOUND`, with its provenance, size and `publicId`;
  - the candidate's bytes are dropped.
  - If Cloudinary fails, the cron retries the copy at the next sweep. Until then the published copy shows its own photos, or the generated cover.
- The book's facts go into the catalogue by the same publish, through 15-07's path (`factsSource` `OPEN_LIBRARY`). This story adds nothing there.
- From then on, every seller typing that ISBN gets the catalogue's cover (`FOUND` + `url`) and its facts at once, with no outside call.
- A cover whose candidate arrives **after** the copy was published with the box kept is copied the same way, as soon as it is fetched. The published copy then shows it, and the book cards follow at their next read.

### Publishing while the cover is pending

- 15-01's count still holds: a published copy has between 1 and 6 pictures, a kept cover counting as one.
- A kept cover counts toward the **minimum** only when it is `FOUND` (catalogue or candidate). With the cover `PENDING`, `UNKNOWN` or `NONE`, a copy with no photo is 400 `PHOTO_REQUIRED`, with 15-01's sentence.
- A kept cover counts toward the **maximum** whatever its state. With the box kept, 6 photos are refused with 15-01's sentence, so the copy never goes over 6 when the cover arrives.
- A cover that ends `NONE` or `FAILED` after the copy is published changes nothing: the copy keeps its photos.

### What the studio shows

- **`PENDING`:** the cover box shows a skeleton the size of a cover, with « Recherche de la couverture… Vous pouvez continuer. » / « Looking for the cover… You can carry on. ». The studio asks again every 4 s while the step is open, then every 15 s, and stops after 3 minutes with « La couverture arrive plus tard ; ajoutez une photo pour publier maintenant. ».
- **`FOUND`:** 15-01's box, « Utiliser cette couverture » checked by default, showing the catalogue URL or the preview.
- **`NONE` / `UNKNOWN`:** 15-01's texts. `UNKNOWN` keeps « Réessayer », which queues the fetch again.
- The draft (15-06) keeps the box's choice. A draft reopened shows the current state, never a stale one.

### The published copy

- A published copy with the box kept and its cover not yet in the catalogue shows its own photos, else the generated cover: never an empty box, never fake data.
- When the cover enters the catalogue, the copy's offer and the book cards show it, by 15-01's rules.

## Acceptance Criteria

- [x] 1. Given an ISBN with nothing stored, when a seller asks for its cover (the cover route or 15-07's `by-isbn`), then the answer comes in under 1 s with `PENDING`, without calling the source in the request (the fake source records the call only from the worker), and one queued row exists for that ISBN.
- [x] 2. Given a queued ISBN that the fake source answers after 30 s with a valid 600×900 JPEG, when the worker runs, then the row becomes a `FOUND` candidate with the bytes and size, nothing is uploaded to the image host (the fake records 0 uploads), `EditionCover` is unchanged, and the lookup answers `FOUND` with a `previewUrl`.
- [x] 3. Given the preview route, then a seller gets the candidate's bytes with its type and `Cache-Control: private`; signed out is 401 and a reader is 403; an ISBN with no candidate is 404; an invalid ISBN is 400 `ISBN_INVALID`.
- [x] 4. Given the fake source timing out at 60 s, then a retry comes 2 minutes later; after a second timeout the row is `FAILED` and the lookup answers `UNKNOWN`; a new lookup queues it again. A 404 or a 128×212 image makes the row `NONE`, looked up again only after 30 days. With the budget spent, the row stays queued and no attempt is counted.
- [x] 5. Given two sellers asking the same new ISBN at once, and two workers (trigger and sweep) running together, then there is one row and one call to the source.
- [x] 6. Given a `FOUND` candidate and a copy published with « Utiliser cette couverture » kept (by draft publish, by `POST /v1/seller/listings`, and by `PATCH /v1/seller/listings/:id`), then after the commit the image is uploaded once to `<folder>/covers/<isbn13>`, `EditionCover` is `FOUND` with its provenance and size, the candidate's bytes are dropped, and the book's card shows the cover. Given a draft only (nothing published), then nothing is uploaded and `EditionCover` is unchanged.
- [x] 7. Given a copy published with the box kept and a photo while the cover is `PENDING`, when the cover is fetched later, then it is copied to the catalogue and the copy's offer and the book card show it. Given an image host failure at that copy, then the next sweep copies it, and meanwhile the copy shows its photo.
- [x] 8. Given the cover `PENDING`, `UNKNOWN` or `NONE`, when a copy with no photo is published with the box kept, then 400 `PHOTO_REQUIRED`. Given the box kept and 6 photos, then 400 with « 6 photos au plus, couverture comprise. », whatever the cover's state.
- [x] 9. Given an ISBN whose `EditionCover` is `FOUND`, when a second seller looks it up, then `FOUND` with the catalogue URL and no queued row and no call to the source. Given `REMOVED`, then `NONE` and nothing is queued, fetched or promoted, even if an old candidate exists.
- [x] 10. Given a candidate fetched more than 7 days ago with no published copy of that ISBN, when the sweep runs, then its bytes are dropped and the next lookup answers `PENDING` again.
- [x] 11. Given the worker, then only a valid ISBN-13 is put in a URL, only 15-01's fixed host is asked, the attempt is bounded at 60 s, and no test reaches the network (fake source, fake image host, fake clock).
- [x] 12. Given the studio, when the cover is `PENDING`, then a skeleton and « Recherche de la couverture… Vous pouvez continuer. » show, every other field stays usable, and the preview appears by itself when the lookup turns `FOUND`; after 3 minutes the polling stops with « La couverture arrive plus tard ; ajoutez une photo pour publier maintenant. ».
- [x] 13. Every new text in fr and en (12-07's checks), shadcn only (`Skeleton`, no native element, no `title` tooltip); browser check at 390 and 1440 px, fr and en, on the running app: type a real ISBN (« Can't Hurt Me », 9781544512273), carry on while it loads, see the cover arrive, publish, then type the same ISBN as another seller and see the catalogue's cover at once, and the search card show it.

## Edge Cases

- The process restarts while a fetch runs: the claim expires (`claimedAt` older than 2 minutes) and the sweep fetches it again.
- The admin removes a cover (15-01's « Retirer cette couverture ») while a candidate is waiting: `REMOVED` wins; the candidate is dropped at the next sweep and never promoted.
- Two copies of one ISBN published at once: one upload. The `EditionCover` upsert and the `<isbn13>` public id make the second a no-op.
- A copy published with the box unchecked: nothing is promoted for that copy. A later copy that keeps the box promotes it.
- `OPEN_LIBRARY_CONTACT` unset: nothing is queued; the answer is `UNKNOWN` (15-01 answered `NONE`; see the decision in `plan.md`).
- Cloudinary unavailable: lookups and fetches work. Only the promotion waits, and the sweep retries it.

## UX

- The cover box of 15-01 in the studio's « Photos » step, with a `Skeleton` in the cover's 2:3 ratio while `PENDING`. The sentence sits in `text-ink-2` and has `aria-live="polite"`, so a screen reader hears when the cover arrives.
- Messages `cover.pending`, `cover.later`, fr and en.

## Questions

- None blocking. Assumptions are in `plan.md` › Decisions.

## Out of Scope

- A cover found for an edition already in the catalogue before this story: 15-01's rows stay as they are.
- Backfilling covers for old editions (later, the same worker could take them).
- BnF or Wikidata covers.
- Notifying the seller when the cover arrives after publication.
