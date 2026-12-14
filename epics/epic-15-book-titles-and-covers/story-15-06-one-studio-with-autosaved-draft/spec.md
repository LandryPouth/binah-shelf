# Story 15-06 — Un seul studio, et un brouillon qui s'enregistre tout seul

## User Value

A seller starts listing a book on the phone at the market, has a customer to serve, and closes the page. Today everything typed is lost: the form saves nothing until « Publier sur ma vitrine » or « Garder en brouillon », and « Garder en brouillon » itself refuses a draft without a valid title and price (`createListing` in `apps/web/lib/seller-listings.ts`, `checkCopy` and `checkBook` first).

After this story, « Ajouter un livre » opens a draft that already exists on the server, with its own address. Every field is saved as it is typed. The seller finds it again later, on the computer at home, in « Mes livres » under « À compléter », with what is still missing. And creating a copy or changing it is **one studio**: the same screen, the same steps, the same checks (owner, 13/12: « on doit avoir un seul studio de création et de modification »).

## What exists today (repo-observed)

- Two screens over shared parts:
  - `/seller/books/new` → `ListingForm` (`components/seller/listing-form.tsx`, 274 lines): sections 01 « Le livre », 02 the copy, 03 photos, the preview, then « Publier sur ma vitrine » or « Garder en brouillon » (`createListing`).
  - `/seller/books/[id]` → `ListingEditor` (`components/seller/listing-editor.tsx`, 288 lines): the same sections filled with the copy, then « Enregistrer », « Publier sur ma vitrine » (a draft), « Remettre en ligne » (withdrawn), « Retirer de la vente », « Supprimer le brouillon ».
- `Listing.status` ∈ `DRAFT`, `PUBLISHED`, `WITHDRAWN`. A `DRAFT` listing needs a book, an edition, a price and a condition (columns `NOT NULL`), so a half-filled draft cannot be stored.
- A published copy's change is public at once (`MyListingsService.update`).
- « Mes livres » has a « Brouillons » filter (`apps/web/lib/my-books.ts`).
- `/sell` (reader space) is the public « Vendre » page, not a form; `/sell/onboarding` opens a shop. Neither changes.

## Requirements

### One studio

- One route, `/seller/studio/[draftId]`, and one component (`ListingStudio`), replace `ListingForm` and `ListingEditor`. Both files are removed, their sections moved into the studio.
- Steps, the same for a new copy and a change: 1 « Le livre », 2 « L'exemplaire », 3 « Photos » (15-01's cover box and 15-02's main photo), 4 « Vérifier et publier ».
  - At 390 px: one step per screen, a step bar at the top, « Suivant » / « Précédent » at the bottom; the preview opens from the last step.
  - At 1440 px: the step list on the left, the current step in the middle, the live preview on the right (`ListingPreview`).
  - Every step can be reached at any time; nothing is locked by order.
- Entry points:
  - « Ajouter un livre » (`/seller/books/new`): `POST /v1/seller/drafts` creates an empty draft, then the page goes to `/seller/studio/{draftId}`. The old URL stays as this entry point.
  - « Modifier » on a copy (`/seller/books/[id]`, the « Mes livres » row): `POST /v1/seller/listings/:id/draft` returns the copy's open draft, or creates one filled with the copy, then goes to the studio. The old URL redirects.
  - A draft of another shop: 404, as today for a copy.

### The draft

- New table `ListingDraft`:
  - `id`, `storeId`, `createdBy`;
  - `listingId`, nullable: null for a new copy; set when the draft holds changes to an existing copy (any status). Unique on `listingId` where not null: one open draft per copy;
  - `book`, `copy` as `jsonb` (the same shapes as the create body, every field optional), `photoUploadIds` and `mainUploadId` (15-02), `useEditionCover` (15-01), `otherTitle` (15-03);
  - `revision` (integer, +1 on each save), `createdAt`, `updatedAt`.
- **Saved as typed:**
  - `PATCH /v1/seller/drafts/:id` with the fields changed and the `revision` it starts from; answers the new revision and the missing list.
  - The web sends 800 ms after the last keystroke, at once on a step change, on leaving the page (`visibilitychange`, `pagehide`), and on « Réessayer ».
  - An indicator, always visible: « Enregistré » (with « il y a 2 s »), « Enregistrement… », « Hors ligne : vos changements seront envoyés », « Échec de l'enregistrement — Réessayer ».
  - Offline, the changes wait in memory and are sent when the connection returns; nothing is written to `localStorage` (the draft lives on the server).
- **Half-filled is allowed:** a draft may have no title, no price, no photo. Each field is still checked for its own shape (length, number, plain text) and a field that fails stays in the draft with its error shown under it, never dropped.
- **14-02 guard:** a field with a phone number, a link, an address or a name is kept in the draft, shown with the guard's sentence, and blocks publishing (missing code `CONTACT_IN_TEXT`). The draft is private to its shop; nothing reaches a reader.
- **Two devices:** a save whose `revision` is not the current one answers 409 `DRAFT_CHANGED` with the current draft. The studio takes it, keeps the seller's unsent field if it differs, and says « Ce brouillon a été modifié ailleurs : la dernière version est affichée. »
- **Limits (14-03):** a new bucket `perUserDraftSave`, 120 saves a minute, and at most 100 open drafts per shop (`DRAFT_LIMIT`, with its sentence). Creating a draft counts in `perUserListing`.
- Photos uploaded into a draft are `READY` uploads referenced by the draft: the daily photo cleanup (`photo-cleanup.service.ts`) must not discard an upload a draft still holds.

### What is missing

- One function in the API, `missingFor(draft)`, returns an ordered list of codes:
  `TITLE`, `AUTHOR`, `CONDITION`, `PRICE`, `DESCRIPTION` (required for `ACCEPTABLE`), `PICTURES` (0 pictures, or over 6 counting a kept cover, 15-01's rule), `CONTACT_IN_TEXT`.
- The same codes are given by every draft save, by the « À compléter » list and by the publish refusal. The web translates them from `messages` (`studio.missing.*`, fr and en); no sentence is written in the API's answer for them.
- Step 4 « Vérifier et publier » lists what is missing, each line a link to its step and field. « Publier » is disabled while the list is not empty, and the API refuses anyway (409 `DRAFT_INCOMPLETE` with the codes).

### Publishing

- `POST /v1/seller/drafts/:id/publish`, in one transaction:
  - a new copy (`listingId` null): creates the `Listing` with today's create rules (`SellerListingsService`), published;
  - a change to a published copy: applies it with today's update rules (`MyListingsService.update`), the copy stays published;
  - a change to a `DRAFT` or `WITHDRAWN` copy: applies it and publishes it (today's « Publier sur ma vitrine » / « Remettre en ligne »);
  - then the draft row is deleted.
- **A published copy does not change while the seller types.** Readers see the copy as published until « Publier les modifications ». The button says « Publier sur ma vitrine » for a new or withdrawn copy, « Publier les modifications » for a published one.
- What a change may touch, as today: the book, the edition, the condition, the price, the description, the shelf reference, the photos. The quantity stays in the stock panel (epic 05).
- Orders and reservations: an order line keeps its snapshot (§10.2), so a price change never changes an order placed; a copy held in a checkout keeps its hold. A change that moves the copy to another edition is refused while the copy has a reservation (`reservedQuantity > 0`): 409 `LISTING_RESERVED`, « Ce livre est réservé : vous pourrez changer d'édition après la réservation. »
- « Abandonner les modifications » on a change: deletes the draft; the copy is untouched.
- « Supprimer le brouillon » on a new copy's draft: deletes the draft and destroys its uploads.
- « Retirer de la vente » stays on the published copy, outside the draft, as today.

### Existing `DRAFT` listings

- They stay. Opening one in the studio makes a `ListingDraft` with its `listingId`; publishing applies and publishes it.
- « Garder en brouillon » disappears: every new copy is a `ListingDraft` until published, so no new `DRAFT` listing is created.

### « Mes livres »

- A panel « À compléter » at the top when the shop has open drafts: each draft with its title (« Sans titre » if none), its photo if any, « Manque : titre, prix » from the codes, the time of its last save, and « Reprendre ».
- A copy with an open change shows « Modifications non publiées » on its row, with « Reprendre ».
- The « Brouillons » filter lists both the new-copy drafts and the old `DRAFT` listings.
- Empty: no panel (never an empty box).

## Acceptance Criteria

- [x] 1. Given an approved seller, when they open « Ajouter un livre », then a draft is created and the page is `/seller/studio/{id}`; given they type a title and close the page, when they open « Mes livres » on another browser session, then « À compléter » lists the draft with that title and « Manque : auteur, état, prix, photos ».
- [x] 2. Given a draft, when the seller types in a field, then one save leaves 800 ms after the last keystroke (not one per keystroke) and the indicator goes « Enregistrement… » then « Enregistré »; given the network fails, then « Échec de l'enregistrement — Réessayer », and « Réessayer » sends the changes.
- [x] 3. Given a draft saved with no title, no price and no photo, then the save is accepted (200) and its missing list is `TITLE, AUTHOR, CONDITION, PRICE, PICTURES`; given a 300-character title, then the field keeps it with its length error, and the draft is still saved.
- [x] 4. Given a phone number typed in the description, then the draft keeps it, the field shows the 14-02 sentence, the missing list has `CONTACT_IN_TEXT`, and publishing answers 409 `DRAFT_INCOMPLETE`.
- [x] 5. Given a draft with 0 pictures, or a kept cover and 6 photos, then `PICTURES` is missing and « Publier » is disabled; given the kept cover alone, or 1 to 6 pictures in all, then it is not (15-01's rule).
- [x] 6. Given a complete new-copy draft, when the seller publishes, then the copy is created published with today's create rules, the draft row is gone, and readers find it.
- [x] 7. Given a published copy, when the seller opens « Modifier », changes the price and leaves, then readers still see the old price and the row says « Modifications non publiées »; when they come back and press « Publier les modifications », then readers see the new price; given « Abandonner les modifications », then the copy is unchanged and the draft is gone.
- [x] 8. Given a published copy with a reservation, when the change moves it to another edition, then 409 `LISTING_RESERVED`; a price change is published and the order already placed keeps its price.
- [x] 9. Given two tabs on one draft, when the second saves from an old revision, then 409 `DRAFT_CHANGED`, the studio shows the current draft and the sentence about the other device.
- [x] 10. Given another shop's draft id, then every draft route answers 404; signed out, 401; a reader, 403.
- [x] 11. Given 120 saves in a minute, then the 121st is 429; given 100 open drafts, then creating one more is 409 `DRAFT_LIMIT` with its sentence in the seller's language.
- [x] 12. Given an upload held only by a draft, when the daily photo cleanup runs, then it is kept; when the draft is deleted, then it is destroyed.
- [x] 13. Given an old `DRAFT` listing, when the seller opens it, then the studio shows it filled; publishing it publishes the listing and keeps its id.
- [x] 14. `ListingForm` and `ListingEditor` no longer exist; `/seller/books/new` and `/seller/books/[id]` lead to the studio; no native element (shadcn only, `select`, `title` and scrollbars included) and no hard-coded text (12-07's checks pass).
- [x] 15. Browser check at 390 px and 1440 px: create a draft, type, leave, come back from « À compléter »; modify a published copy and publish the change; the indicator's four states; the missing list with links to fields.

## Edge Cases

- A draft whose book was typed as an existing edition (`fromEditionId`) and that edition is deleted meanwhile: the draft keeps the typed values, the hint is dropped, publishing resolves the book as today.
- The seller's shop is suspended while a draft is open: saves still work, publishing answers as today for a shop not approved.
- A copy deleted (an old draft listing) while its change is open: the draft is deleted with it.
- Leaving the page during a save: the `pagehide` send uses `fetch(..., { keepalive: true })`; if it fails, the next visit shows the last saved revision.

## UX

- Boards: `Vendeur-ajout*` (today's form, its numbered sections and preview), adapted to steps; the step list and indicator follow the shell's floating rules (`.glass*` for anything floating).
- Copy fr/en via `messages` (`studio.*`), including the missing codes, the indicator, the buttons and the conflict sentence.

## Out of Scope

- Deleting drafts left untouched for months (a later idea).
- Several open changes on one copy, or a history of changes.
- Changing the quantity from the studio (stock stays in epic 05's panel).
- Drafts for the shop's profile (already a draft since 03-03).

## Questions

- None blocks. The draft limit (100 per shop) and the save bucket (120 a minute) are defaults the implementer may tune with a reason in `plan.md`.
