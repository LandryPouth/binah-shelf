# Story 04-11 — Les changements de vitrine en ligne aussitôt

## User Value

An approved bookshop changes its name, sentence, « À propos », address, hours or specialities from `/seller`, and readers see the change at once. Nobody approves it (*décidé par le propriétaire le 05/12/2026*: the owner runs Binah alone and does not review storefront changes). The shop itself is still approved once, at signup (epic 03, unchanged).

**Must land first:** nothing of 04-07 to 04-10 (a root of its own). It reverses the review step of story 03-07 (done).

## Requirements

- **Seller** (`/seller`, boards Vendeur-vitrine and Vendeur-vitrine-mobile): the same in-place editing as 03-07. The button is the board's own « Publier les changements · N ». It writes at once and needs no reason: « Pourquoi ce changement ? » goes, since it was asked only for the reviewer. Gone: the « Modification en attente de validation » line, « Annuler la demande », the refused reason and the request history. A toast confirms « Vitrine mise à jour », with « Voir ma page ».
- **API** (`apps/api/src/seller`, `@Roles('SELLER', 'ADMIN')`, always the session owner's approved shop, never an id from the body): `PATCH /v1/seller/store` {changes} writes the changed fields to `Store`. The fields are the same as in 03-07: name, tagline, about, city, district, address, hours, specialities, activity type. The slug never changes. The rules are 03-03's (`packages/shared`), checked server-side. One transaction: `Store` updated, plus one `AuditEntry` `SHOP_PROFILE_CHANGED` (actor = the seller, before/after, no reason). No actual change → 400 `NO_CHANGE`. A shop that is not approved → 403, as today.
- **Removed:** `POST /v1/seller/store/change-requests`, `DELETE …/current`, `GET …/change-requests`; the admin routes of `admin/store-change-requests.controller.ts`; the desk's « Modification · <shop> » rows and `components/admin/change-request-detail.tsx`; the decision email (`shops/store-change-mail.ts`); the 03-07 copy about validation in `fr.json`.
- **After the fact:** no admin action on a storefront change exists today besides reviewing it, so none is kept. The `AuditEntry` journal is the trace (it already exists and costs nothing). Suspending a shop stays epic 10's.
- **Migration** `<timestamp>_storefront_changes_live`, one transaction:
  1. every `PENDING` request is applied to its shop: each field in `proposed` is written to its column. Its values passed 03-03's rules when sent, and the CHECKs hold them again. One `AuditEntry` `SHOP_PROFILE_CHANGED` per request is written, with the shop's owner as actor and `after.appliedBy = 'migration'`;
  2. the `StoreChangeRequest` table and the `StoreChangeRequestStatus` enum are dropped, with the `reviewedStoreChanges` relation on `User`. Past approved changes stay in the audit journal; refused and cancelled requests are dropped (they changed nothing).
- **Rollback** `apps/api/prisma/rollbacks/<same>.down.sql`: re-creates the empty table, enum, indexes and CHECK, then deletes the migration row. It is lossy: the applied changes stay applied and the old requests are gone.
- **Docs:** epic 03 `index.md` gets a dated note that 03-07's review step is reversed by 04-11. `docs/design/README.md`'s Admin-guichet row loses « validation » of changes if it says so. No board change: `Vendeur-vitrine*` already say « Publier les changements » with no pending state, and `Admin-guichet*` never drew « Modification · » rows (checked 05/12/2026, repo and online canvas identical). The desk's change rows are removed from the code only.

## Acceptance Criteria

- [x] Given an approved seller at 390 px and 1440 px, when they change the name and hours on `/seller` and tap « Publier les changements · 2 », then `/stores/<slug>` shows the new values at once with the same slug, and one `SHOP_PROFILE_CHANGED` audit line holds before/after with the seller as actor.
- [x] Given a 121-character sentence, an unknown speciality, or no actual change, when sent, then 400 and the shop is unchanged.
- [x] Given seller A, when they send changes with any shop id in the body, then only A's shop changes. A reader gets 403, the seller of a pending or refused shop 403, no session 401.
- [x] Given the desk at 390 px and 1440 px, when an admin opens it, then shop applications are there and no « Modification · » row is. The removed change-request routes answer 404.
- [x] Given a pending change request before the migration, when it runs, then the shop shows the proposed values, an audit line records them, and the table is gone. Given only refused or cancelled requests, then nothing about the shop changes.
- [x] Given the migrated test database, when the rollback runs and then `prisma migrate deploy`, then both succeed.

## Edge Cases

- Two tabs publish at once → last write wins field by field (one row update each). Each gets its own audit line. No 409.
- An ADMIN who owns a shop → their changes go live like any shop's (03-07's `OWN_REQUEST` rule goes with the review).
- HTML or links in `about` → stored and shown as text, as today.
- Leaving `/seller` with unsent edits → 03-07's AlertOverlay stays (send or drop).
- A pending request whose proposed city or district a later rule no longer accepts → it cannot exist, because the rules are unchanged since 03-03. The migration test still covers a request holding every field.

## UX

Boards `Vendeur-vitrine`, `Vendeur-vitrine-mobile` (« Publier les changements · N », as drawn), `Admin-guichet*` (no change row: never drawn; removed from the code), `Toasts` (« Avec une action »). Both widths.

## Out of Scope

- Shop applications at signup (03-01, 03-04): still approved by the owner.
- Suspending or editing a shop as admin (epic 10). Banner and highlighted books (later).
