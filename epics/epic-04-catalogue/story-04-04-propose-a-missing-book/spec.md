# Story 04-04 — Créer la fiche d'un livre absent

## User Value

Many books sold in Cameroon are local or old editions missing from any catalogue, often without ISBN. The seller must not be blocked: they propose the book, list their copy at once, and it goes online as soon as the team has checked the reference — without creating a silent duplicate.

**Must land first:** stories 04-01, 04-02.

## Requirements

- Moderation state, migration: `Book.status` and `BookEdition.status` (`PENDING_REVIEW`, `APPROVED`, `REFUSED`; every existing row `APPROVED`), and on `BookEdition`: `proposedByStoreId`, `submittedAt`, `reviewedAt`, `reviewedById`, `reviewNote`, `duplicateOfEditionId`, `duplicateScore` (0–100).
- **A public copy** now also needs its edition and its work `APPROVED` (one more condition in `in-stock-copies.ts`); a pending or refused work's `/books/[slug]` answers 404.
- « Pas dans le catalogue ? Créer la fiche du livre (vérifiée par Binah Shelf sous 24 h) » in section 01 of the form opens the proposal, two kinds:
  - a new book: work (title, author, language, rayon, summary?) and its edition (ISBN?, publisher?, year?, format?, pages?);
  - « Une autre édition de ce livre » from a picked approved work: the edition only.
- Rules (*décidé par l'humain le 02/12*):
  - title, author, language (ISO 639-1) and rayon are required; the others optional with the bounds of 04-01's CHECKs;
  - ISBN optional; when given, ISBN-10 or ISBN-13 with a valid checksum (ISBN-10 may end in X), stored as ISBN-13 digits;
  - before creating, the API returns up to 5 similar approved works or editions (trigram similarity on normalised title and author, plus the seller's own pending ones); when any is returned, the seller must pick one or confirm « ce n'est pas celui-ci » (`notADuplicate: true`), otherwise 409 `SIMILAR_EXISTS` with the suggestions;
  - a known ISBN forces its edition: 409 `ISBN_EXISTS` with that edition, and the form switches to it;
  - the best similarity is stored (`duplicateOfEditionId`, `duplicateScore`) for the guichet's « Doublon possible (N %) ».
- Visibility (*décidé par l'humain le 02/12*): a pending reference appears only to its proposing shop (seller edition search, form); never to other sellers nor to readers.
- Ownership (*décidé par l'humain le 02/12*): only the proposing shop may edit a reference while it is `PENDING_REVIEW` (`PATCH /v1/seller/editions/{id}`); once approved, only an admin (04-05); nobody edits a refused one.
- The seller's copy is created on the pending edition with the 04-02 and 04-03 rules. Published, it waits « En attente de vérification » (*décidé par l'humain le 02/12*: pre-moderation) and goes online by itself on approval; a draft stays a draft.
- The desk itself is 04-05; this story only fills the queue.

## Acceptance Criteria

- [x] Given a seller of an approved shop proposing « Sous l'orage », Seydou Badian, French, Romans, no ISBN, with no similar work, when sent with a published « Bon état » copy, then a pending work and edition exist, the copy is not in any reader answer, and the form says « En attente de vérification ».
- [x] Given an ISBN-10 with a valid checksum, when proposed, then the edition stores the matching ISBN-13 digits; given an ISBN with a wrong checksum, then 400 `ISBN_INVALID`.
- [x] Given an ISBN that an approved edition already has, when proposed, then 409 `ISBN_EXISTS` names that edition and nothing is created.
- [x] Given an ISBN held by a pending edition proposed by shop A, when a seller of shop B proposes it with a published copy, then no edition is created, shop B's copy is attached to that pending edition and shows « En attente de vérification », and the answer contains neither shop A nor the pending edition's title, author or other fields.
- [x] Given an approved work « Ville cruelle » by Eza Boto, when a seller proposes « Ville cruele », Eza Boto without `notADuplicate`, then 409 `SIMILAR_EXISTS` with that work among at most 5 suggestions; with `notADuplicate: true`, then the proposal is created with its `duplicateScore`.
- [x] Given a pending edition proposed by shop A, when a seller of shop B searches its title in « Quel livre ? » or a reader searches it, then it is absent; when a seller of shop A searches it, then it is present, marked « En attente de vérification ».
- [x] Given a pending edition, when a seller of another shop or a reader patches it, then 403; when its proposing shop patches it, then it changes; once approved (set directly in the test), the proposing shop's patch answers 409 `NOT_PENDING`.
- [x] Given a published copy on a pending edition, when the edition and its work are approved (set directly in the test), then the copy appears in the reader search without any seller action.
- [x] Given the form at 390 px and 1440 px, when « Pas dans le catalogue ? » is used, then the proposal fields, suggestions and « ce n'est pas celui-ci » appear as specified, with no scan button.

## Edge Cases

- An ISBN already held by **another shop's pending** edition (*décidé par l'humain le 02/12*): it forces that edition too; the seller's copy attaches to it and waits « En attente de vérification ». The answer reveals only that this ISBN is under review — never the proposing shop nor the pending title, author or other fields — and no duplicate is created.
- Two sellers propose the same book without ISBN the same day: both pending, each hidden from the other; the guichet shows each with its duplicate score, and the admin merges (04-05).
- The proposing shop loses approval while pending: the reference stays in the queue; its copies are hidden by the shop rule anyway.
- Title or author with HTML or a link: stored and shown as text.

## UX

Board Vendeur-ajout section 01 (« Pas dans le catalogue ? … sous 24 h »); the proposal opens below the search on both widths (no modal on mobile); AlertOverlay for « ce n'est pas celui-ci » only if the board's inline confirmation does not fit.

## Out of Scope

The admin's decisions (04-05); editing an approved reference outside the review (epic 10); scan or OCR (Phase 2).
