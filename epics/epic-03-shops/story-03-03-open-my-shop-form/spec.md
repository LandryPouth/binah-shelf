# Story 03-03 — « Ouvrir ma boutique », comme sur la maquette

## User Value

A bookseller presents their shop the way readers will see it: name, one sentence, city, district, address and landmark, what they sell, the kind of shop. They see a live preview, can stop and come back (the draft is kept), verify their number, then send. After sending they know where they stand: under review, changes asked, refused, or approved.

**Must land first:** stories 03-01 and 03-02.

## Requirements

- Steps of board Vendeur-inscription (desktop and mobile), « Étape N sur 5 »:
  1. « Votre compte » — done (they are signed in), with the account's name;
  2. « La boutique » — the board's fields: « Nom de la boutique », « En une phrase » (counter « N / 120 caractères »), « Ville » (Yaoundé, Douala), « Quartier », « Adresse et repère », « Ce que vous vendez surtout » (chips: Littérature africaine, Jeunesse, Neuf, Occasion, Scolaire, BD & mangas, Universitaire, Anglais; at least one), « Type d'activité » (« Librairie avec local » / « Stand ou bouquiniste de marché »);
  3. « Remise des colis » and 4. « Versements » — shown, marked « à venir » with one line each (epics 07, 08), skippable;
  5. « Vérification » — the WhatsApp number step of 03-02, then a summary and « Envoyer ma demande ».
- « Aperçu en direct » beside the form on desktop, a drawer « Aperçu » on mobile: initial, name, « <district>, <city> », the sentence, the chips, « Pas encore visible : vérification à l'étape 5 ».
- Draft: the application is created `DRAFT` at the first « Continuer » and saved at each step (`PATCH /v1/shop-application`, owner only, only while `DRAFT` or `CHANGES_REQUESTED`); « Enregistré automatiquement · <time> » as on the board. 03-01's direct `POST` becomes « create draft », and `POST /v1/shop-application/submit` sends it (`PENDING`), checking every required field server-side and 03-02's verified phone.
- After sending, `/sell/onboarding` shows the status (board Etats, full height): `PENDING` « Votre boutique est en cours de vérification. Nous revenons vers vous par email. »; `CHANGES_REQUESTED` the admin's note and « Modifier ma demande » (back to the steps); `REFUSED` the reason and « Nous contacter » (`/help`); `APPROVED` « Votre boutique est en ligne » and « Aller à mon espace » → `/seller`.
- Entry points: the account page's « Ouvrir ma boutique sur Binah Shelf » (board Compte) and the sign-up modal's « Ouvrir une boutique » (board Connexion) lead to `/sell/onboarding` (signed out → sign-in, then back).

Assumption (unconfirmed): no document upload in epic 03. The board's step 5 mentions an identity document, the RCCM for a shop with premises, a photo of the stand. Storing identity documents means private file storage (Cloudinary arrives in epic 04 for public photos) and sensitive personal data (law 2024/017). Proposed: the application records the activity type only; the team checks identity and RCCM by WhatsApp call or visit during the pilot, and the admin ticks what was seen in 03-04 (recorded in the audit). Question to the human: confirm, or upload the documents now (private storage, retention period to decide)?

## Acceptance Criteria

- [ ] Given a reader on step 2 at 390 px and 1440 px, when they fill the fields, then the preview follows each keystroke and the page matches boards Vendeur-inscription and Vendeur-inscription-mobile.
- [ ] Given a draft saved at step 2, when the reader comes back the next day, then they land on the step they left, with their fields, and « Enregistré automatiquement » shows the last save.
- [ ] Given a draft missing a required field or with a sentence of 121 characters, when it is sent, then the API answers 400 with the field named, whatever the browser checked.
- [ ] Given a complete draft and a verified number, when « Envoyer ma demande » is tapped, then the application is `PENDING` and the page shows « en cours de vérification »; a `PATCH` afterwards answers 409.
- [ ] Given an application `CHANGES_REQUESTED` with a note, when the owner opens `/sell/onboarding`, then they read the note, edit, and send again.
- [ ] Given `REFUSED` or `APPROVED`, when the owner opens `/sell/onboarding`, then the matching full-height state shows with its action.
- [ ] Given another account, when it calls `PATCH` or `submit`, then it can only touch its own application (no id in the route).

## Edge Cases

- The phone changed after verification → step 5 asks for a new code (03-02).
- A chip list sent with an unknown value → 400; duplicates collapsed.
- The name changed in the draft → the slug follows until approval, never after.
- Two tabs editing the draft → last write wins; the save time shows it.

## UX

Boards Vendeur-inscription, Vendeur-inscription-mobile (the mobile board embeds the desktop one at 390 px), Code-whatsapp* for step 5, Etats for the statuses, Compte and Connexion for the entry links.

## Out of Scope

- Delivery and payout steps (epics 07, 08); document upload (pending the question); the public shop page (03-05).
