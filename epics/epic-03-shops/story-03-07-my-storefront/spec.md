# Story 03-07 — Ma vitrine

## User Value

Once approved, the seller lands on `/seller` and sees their shop as clients see it. They change what a reader reads — the sentence, the « À propos », the address and landmark, the hours, what they sell — and publish it; the public page follows at once.

**Must land first:** stories 03-03 (the profile fields and their rules) and 03-05 (the public shop header this page previews), both on the epic branch. Drawn as a root in the epic's tree because it has two parents.

## Requirements

- One migration: `Store.about` (≤ 1 000 characters) and `Store.hours` (one line, ≤ 120 characters, e.g. « Lun – sam · 9 h – 19 h · dimanche fermé »).
- Seller routes in `apps/api/src/seller` (`@Roles('SELLER', 'ADMIN')`), always the shop **owned by the session's user**, never an id from the request:
  - `GET /v1/seller/store` → the owner's shop, every field and its status;
  - `PATCH /v1/seller/store` → tagline, about, address, hours, specialities; rules from `packages/shared` (03-03), checked server-side; an `AuditEntry` `SHOP_PROFILE_CHANGED` with before/after;
  - `name` and `city` refused (400 `FIELD_LOCKED`): they change through the team.
- `/seller` (boards Vendeur-vitrine, Vendeur-vitrine-mobile), the parts that have data:
  - the greeting « <jour date> · bonjour <prénom> »; the board's daily sentence (« 3 colis… 2 livres… 4 lecteurs… ») is **not** shown until epics 05, 07, 11 give it data; a single line « Votre boutique est en ligne. » with « Voir ma page » → `/stores/<slug>`;
  - « Mode édition · voici ce que voient vos clients. Touchez un élément pour le changer. »: 03-05's shop header and blocks, each editable in place (desktop) or in a drawer (mobile); « Voir comme un client »; « Publier les changements · N » with the count of unsaved edits;
  - « Infos pratiques »: Adresse, Horaires (Livraison comes with epic 07);
  - not shown: the banner image (epic 04 brings photos), « 412 livres / 4,9 / 186 avis / abonnés », « Vos coups de cœur » (epic 04), « Derniers avis » (later).
- `/stores/<slug>` (03-05) shows `about` in « À propos » and `hours` under the address.
- A seller with no shop (granted by the script, 02-03) sees the full-height state « Vous n'avez pas encore de boutique » with « Ouvrir ma boutique » → `/sell/onboarding`.

Assumption (unconfirmed): after approval, the name and the city are locked (a renamed shop could pass for another, and the slug stays); every other field is edited freely and published without a new review. Hours are one line of free text, not a per-day table (the Boutique board shows a table; free text is enough for the pilot). Question to the human: confirm both?

## Acceptance Criteria

- [ ] Given an approved seller at 390 px and 1440 px, when they open `/seller`, then they see their shop as on boards Vendeur-vitrine and Vendeur-vitrine-mobile without the blocks that have no data.
- [ ] Given an edited sentence and hours, when « Publier les changements · 2 » is tapped, then `/stores/<slug>` shows them after a reload and one `AuditEntry` holds before and after.
- [ ] Given a `PATCH` with `name` or `city`, then 400 `FIELD_LOCKED`; with a sentence of 121 characters, then 400.
- [ ] Given seller A, when they call `GET` or `PATCH /v1/seller/store`, then only A's shop is read or changed, whatever the body holds; a reader gets 403.
- [ ] Given a seller with no shop, when they open `/seller`, then the full-height state leads to `/sell/onboarding`.

## Edge Cases

- Leaving with unpublished edits → an AlertOverlay asks to publish or drop them.
- An ADMIN who owns a shop → sees and edits only their own shop here.
- HTML or links in `about` → stored and shown as text.

## UX

Boards Vendeur-vitrine, Vendeur-vitrine-mobile, SellerNav, SellerTabbar, Etats; Boutique for the preview.

## Out of Scope

- Banner and highlighted books (epic 04), stats and the daily summary (epics 05, 07, 11), reviews (later), delivery settings (epic 07).
