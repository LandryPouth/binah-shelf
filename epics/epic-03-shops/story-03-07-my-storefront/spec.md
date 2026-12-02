# Story 03-07 — Ma vitrine, et les changements validés par l'équipe

## User Value

Once approved, the seller lands on `/seller` and sees their shop as clients see it. To change anything a reader reads — the name, the sentence, the « À propos », the address, the hours, what they sell — they send a change request with the reason; the live shop keeps its approved values until an admin validates. The seller follows the request's status; the admin sees exactly what changes and why.

**Must land first:** stories 03-03 (the profile fields and their rules), 03-04 (the guichet, where requests are reviewed) and 03-05 (the public shop header this page previews), all on the epic branch. Drawn as a root in the epic's tree because it has several parents.

Decision (human, 01/12/2026): **every change after approval goes back to admin review.** The seller fills a change-request form with the new values and a required reason (« Pourquoi ce changement ? »); the live shop keeps the approved values until an admin validates; the guichet shows the diff and the reason, and the admin validates or refuses with a reason; the seller sees the request's status. Hours are one line of text.

## Requirements

- One migration:
  - `Store.about` (≤ 1 000 characters) and `Store.hours` (one line, ≤ 120 characters, e.g. « Lun – sam · 9 h – 19 h · dimanche fermé »), set at approval time from the request that brings them;
  - table `StoreChangeRequest`: `storeId`, `proposed` (JSON of the changed fields only), `reason` (10–500 characters), `status` (`PENDING`, `APPROVED`, `REFUSED`, `CANCELLED`), `createdAt`, `reviewedAt`, `reviewedById`, `reviewNote`. At most one `PENDING` per shop.
- Fields a request may change: name, tagline, about, city, district, address, hours, specialities, activity type. The slug never changes (links stay valid). Rules from `packages/shared` (03-03), checked server-side on the proposed values.
- Seller routes in `apps/api/src/seller` (`@Roles('SELLER', 'ADMIN')`), always the shop **owned by the session's user**, never an id from the request:
  - `GET /v1/seller/store` → the live values, the status, and the pending request if any (with its proposed values);
  - `POST /v1/seller/store/change-requests` {changes, reason} → `PENDING`; a second while one is pending → 409 `CHANGE_PENDING`; no actual change → 400 `NO_CHANGE`;
  - `DELETE /v1/seller/store/change-requests/current` → `CANCELLED`;
  - `GET /v1/seller/store/change-requests` → history with statuses and the admin's notes.
- Admin, in the guichet (03-04), `@Roles('ADMIN')`:
  - pending change requests appear as rows « Modification · <shop> » with their wait, oldest first, beside the applications;
  - detail: the field-by-field diff (current → proposed), the seller's reason, the shop's history;
  - « Valider » → the proposed values written to `Store` in one transaction with an `AuditEntry` `SHOP_PROFILE_CHANGED` (before/after, reason, admin); the request `APPROVED`; a proposed value already equal to the live one is skipped;
  - « Refuser » → reason required, `REFUSED`, the live shop untouched;
  - the seller is told by email (02-04's `MailSender`) and on `/seller`.
- `/seller` (boards Vendeur-vitrine, Vendeur-vitrine-mobile), the parts that have data:
  - the greeting « <jour date> · bonjour <prénom> »; the board's daily sentence is **not** shown until epics 05, 07, 11 give it data; « Votre boutique est en ligne. » with « Voir ma page » → `/stores/<slug>`;
  - « Mode édition · voici ce que voient vos clients. Touchez un élément pour le changer. »: 03-05's shop header and blocks, each editable in place (desktop) or in a drawer (mobile); « Voir comme un client »; the board's « Publier les changements · N » becomes « Envoyer pour validation · N », which asks « Pourquoi ce changement ? » (required) before sending;
  - a pending request shows as a banner-free status line « Modification en attente de validation » with what was asked and « Annuler la demande »; a refused one shows the admin's reason until the next request;
  - « Infos pratiques »: Adresse, Horaires (Livraison comes with epic 07);
  - not shown: banner image (epic 04), « 412 livres / 4,9 / 186 avis / abonnés », « Vos coups de cœur » (epic 04), « Derniers avis ».
- `/stores/<slug>` (03-05) shows `about` in « À propos » and `hours` under the address, live values only.
- A seller with no shop (granted by the script, 02-03) sees the full-height state « Vous n'avez pas encore de boutique » with « Ouvrir ma boutique » → `/sell/onboarding`.

## Acceptance Criteria

- [x] Given an approved seller at 390 px and 1440 px, when they open `/seller`, then they see their shop as on boards Vendeur-vitrine and Vendeur-vitrine-mobile without the blocks that have no data.
- [x] Given a new name and hours with the reason « Nous avons déménagé », when sent, then a `PENDING` request holds only those two fields, and `/stores/<slug>` still shows the old values.
- [x] Given a request without a reason, with a 121-character sentence, or with no actual change, when sent, then 400; given one already pending, then 409 `CHANGE_PENDING`.
- [x] Given the pending request, when an admin opens it in the guichet, then they see « ancien → nouveau » for each field and the reason; « Valider » writes the values, journals before/after, and `/stores/<slug>` shows them with the same slug.
- [x] Given a pending request, when the admin refuses without a reason, then 400; with a reason, then `REFUSED`, the shop unchanged, the seller emailed and shown the reason on `/seller`.
- [x] Given seller A, when they call any `/v1/seller/store*` route, then only A's shop and requests are read or changed, whatever the body holds; a reader gets 403; a seller calling the admin review routes gets 403.
- [x] Given a seller with no shop, when they open `/seller`, then the full-height state leads to `/sell/onboarding`.

## Edge Cases

- Leaving `/seller` with unsent edits → an AlertOverlay asks to send or drop them.
- The seller cancels while an admin is reviewing → the admin's decision gets 409 `NOT_PENDING`.
- An ADMIN who owns a shop → their own requests are reviewed like any other; reviewing their own request is refused (403 `OWN_REQUEST`).
- HTML or links in `about` or the reason → stored and shown as text.

## UX

Boards Vendeur-vitrine, Vendeur-vitrine-mobile, SellerNav, SellerTabbar, Admin-guichet* (the change-request rows), Etats; Boutique for the preview.

## Out of Scope

- Banner and highlighted books (epic 04), stats and the daily summary (epics 05, 07, 11), reviews (later), delivery settings (epic 07), suspension (epic 10).
