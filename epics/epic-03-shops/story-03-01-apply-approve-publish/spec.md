# Story 03-01 — Demander une boutique, la valider, la voir en ligne

## User Value

A bookseller signed in as a reader asks for a shop with its name, city and district. An admin approves it. The bookseller becomes a seller, and the shop answers publicly at `/stores/<slug>`, its copies visible in search. This is the walking skeleton of the epic: every later story enriches this path.

**Must land first:** epic 06 complete on `develop` (story 06-02 adds `Store.city`).

## Requirements

- Schema (one migration), `Store` becomes an application with an owner:
  - `ownerId` (nullable, unique: one shop per account), `status` (`DRAFT`, `PENDING`, `APPROVED`, `REFUSED`, `CHANGES_REQUESTED`), `submittedAt`, `reviewedAt`, `reviewedById`, `reviewNote`;
  - the profile fields of board Vendeur-inscription step 2, nullable, filled by story 03-03: `tagline` (≤ 120 characters), `address` (address and landmark), `specialities` (a list from a fixed set), `activityType` (`SHOP_WITH_PREMISES`, `MARKET_STAND`), `phone` (E.164, filled by story 03-02);
  - existing rows (seed, dev data) become `APPROVED` with no owner; the seed keeps them so.
- Table `AuditEntry` (module `audit`, rule D1): `actorId`, `action` (stable code), `subjectType`, `subjectId`, `reason`, `before`, `after` (JSON), `createdAt`. Written in the same transaction as the change it records; no route reads it yet (story 03-04 shows it).
- API module `shops`, routes for **any signed-in account** (session guard of `identity/public`), keyed on the session's user, never on an id from the request:
  - `GET /v1/shop-application` → the caller's application or 404 `NO_APPLICATION` (not under `/v1/me*`, which belongs to identity's controllers, as 06-06 decided for `/v1/shelf`);
  - `POST /v1/shop-application` → creates it `PENDING` with `name`, `city`, `district`; a second one → 409 `APPLICATION_EXISTS`; the slug comes from the name (`page-237`, then `page-237-2` on a clash), never from the request.
- Admin, in `apps/api/src/admin` with `@Roles('ADMIN')`:
  - `GET /v1/admin/shop-applications?status=PENDING` → the queue, oldest first;
  - `POST /v1/admin/shop-applications/{id}/approve` → `APPROVED`, `reviewedAt`/`reviewedById` set, the owner promoted to `SELLER` through a new `RoleGrants` service exported by `identity/public` (never a downgrade: an ADMIN owner stays ADMIN), one `AuditEntry` `SHOP_APPROVED`, all in one transaction. Approving a shop not `PENDING` → 409 `NOT_PENDING`.
- Public: only `APPROVED` shops exist for a visitor:
  - `apps/api/src/catalog/in-stock-copies.ts` filters copies and shops to approved shops, through a predicate exported by `shops/public` (the seam its header comment announces);
  - `GET /v1/stores/{slug}` → name, city, district for an approved shop; any other slug or status → 404 `STORE_NOT_FOUND`, the same answer as an unknown slug.
- Web, bare but real (styling to the boards comes in 03-03, 03-04, 03-05):
  - `/sell/onboarding` (route group `(onboarding)`, private: signed out → `/login?next=`): no application → a form name / city (Yaoundé, Douala) / district; pending → « Votre boutique est en cours de vérification. »; approved → a link to `/seller`;
  - `/admin`: the pending list, each row with name, city, district, owner's name, date, and « Valider »;
  - `/stores/[slug]`: the shop's name and place, instead of today's 404 for every slug.

Decision (human, 01/12/2026): **one shop per account** (`ownerId` unique). Several shops per seller would need `StoreMember` and a shop picker; not in the MVP.

Decision (human, 01/12/2026): **nothing of a shop is public before its approval**: not on `/stores`, not at `/stores/<slug>` (404), and its copies nowhere (search, home, book page). Only its owner and the admins see it.

Decision (human, 01/12/2026): **sending an application requires a confirmed email** (02-04): 403 `EMAIL_NOT_CONFIRMED` otherwise, and the page offers « Renvoyer le lien ». The admin's answer goes to that address.

## Acceptance Criteria

- [x] Given a signed-in reader with a confirmed email and no shop, when they send name « Page Neuve », city Yaoundé, district Bastos, then one `PENDING` shop owned by them exists with slug `page-neuve`, and a second request answers 409 `APPLICATION_EXISTS`.
- [x] Given a pending shop, when a visitor opens `/stores/page-neuve` or calls `GET /v1/stores/page-neuve`, then it answers 404 like an unknown slug, and its copies appear in no search, home or book page response (`GET /v1/books/<slug>`: never its copy; when that copy was the book's only one, the book answers as one no shop ever listed).
- [x] Given an admin, when they approve the pending shop, then its status is `APPROVED`, its owner's role is `SELLER`, one `AuditEntry` `SHOP_APPROVED` names the admin, and `/stores/page-neuve` shows the shop's name and place.
- [x] Given a reader or a seller, when they call any `/v1/admin/shop-applications` route, then it answers 403; signed out, 401; given an already approved shop, approving again answers 409 `NOT_PENDING`.
- [x] Given an ADMIN who applies and is approved, when the approval runs, then their role stays `ADMIN`.
- [x] Given the existing seed shops, when the migration runs, then they are `APPROVED`, and the epic 06 search and home e2e suites pass unchanged.
- [x] Given a reader whose email is not confirmed, when they send an application, then 403 `EMAIL_NOT_CONFIRMED` and no shop is created.
- [x] Given the browser at 390 px and 1440 px, when a test reader applies and a test admin approves on `/admin`, then the reader reaches `/seller` without the « réservé aux libraires » state.

## Edge Cases

- Two approvals at once on the same shop → one wins, the other gets 409 (conditional update on `status = PENDING`).
- The owner deletes their account (02-06) while pending → the application is no longer listed (owner deleted); recorded as a follow-up for 02-06 through an explicit interface, not done here.
- A name that slugifies to nothing (« !!! ») → 400 with a French message.
- A body naming `ownerId`, `status` or `slug` → refused by the pipe.

## UX

Bare pages in this story; boards come later (Vendeur-inscription in 03-03, Admin-guichet in 03-04, Boutique in 03-05). States from board Etats.

## Out of Scope

- The full form, the WhatsApp code, refusal and change requests, the styled guichet, `/stores` listing, the seller's storefront (stories 02–07).
