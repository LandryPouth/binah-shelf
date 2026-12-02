# Tasks — Story 03-07

## Status

in-progress

## Pre-Implementation

- [x] Check 03-03, 03-04 and 03-05 have landed on the epic branch; otherwise stop (all on develop 5d66361)
- [x] Read boards Vendeur-vitrine, Vendeur-vitrine-mobile, Boutique, Admin-guichet
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing e2e: criteria 2–6
- [x] Migration `about`, `hours`, `StoreChangeRequest`
- [x] Seller routes (request, cancel, history); admin review (diff, validate, refuse); emails; public allowlist; OpenAPI regenerated
- [x] `/seller` storefront: edit in place / drawer, « Envoyer pour validation » with reason, pending and refused states, leave guard, no-shop state
- [x] Guichet: change-request rows and diff detail

## Validation

- [x] Commands of `plan.md` green (through `heavy ai-flow verify`)
- [x] `cdt` at 390 px and 1440 px with an approved test seller and a test admin

## Human to-do

## Result

- **Two human decisions of 02/12** (plan.md Decisions): an unapproved shop is no storefront (404 `NO_STORE` → « Vous n’avez pas encore de boutique » → `/sell/onboarding`); the leave guard catches in-app links only, no `beforeunload`.
- **Data**: `Store.about` (1–1000, line breaks kept), `Store.hours` (1–120, one line), table `StoreChangeRequest` (`proposed` JSON holding only changed fields, `reason` 10–500, status PENDING/APPROVED/REFUSED/CANCELLED, reviewer, `reviewNote`), CHECK constraints, a partial unique index for one PENDING per shop. Migration `20261202140000_store_change_requests` with its rollback script.
- **API**: `GET /v1/seller/store`, `POST /v1/seller/store/change-requests`, `DELETE /v1/seller/store/change-requests/current`, `GET /v1/seller/store/change-requests` (SELLER, ADMIN; the shop is always the session's); `GET /v1/admin/store-change-requests`, `GET …/:id`, `POST …/:id/approve`, `POST …/:id/refuse` (ADMIN; an admin never decides their own shop's request: 403 `OWN_REQUEST`). Approval writes only the fields still differing, journals `SHOP_PROFILE_CHANGED` with before/after and the reason; refusal journals `SHOP_PROFILE_CHANGE_REFUSED`; both email the seller after commit. `about` and `hours` join the public allowlist of `/v1/stores/:slug`. A deleted account's pending request is cancelled (02-06 hook). Rules shared with the web in `packages/shared/src/shops.ts` (`STORE_CHANGE_RULES`, `tidyAbout`), mirrored in `apps/api/src/shops/store-change.rules.ts` with an agreement test.
- **Web**: `/seller` is « Ma vitrine » (replaces the placeholder): greeting, « Votre boutique est en ligne. Voir ma page », the glass edit bar (« Voir comme un client », « Envoyer pour validation · N »), every editable block outlined with « ✎ Modifier » (in place on desktop, bottom drawer on a phone), the reason in the shared Overlay, pending (read-only, what was asked, « Annuler la demande » confirmed by AlertOverlay), refused (the team's reason as text), the leave guard, the no-shop state. The guichet lists « Modification · <boutique> » rows with « Change : … » and opens the diff (old struck through → new, « déjà en ligne » when equal), the reason, the shop's history, « Refuser » (reason required) / « Valider », each confirmed. `/stores/<slug>` shows « À propos » (else the tagline, as before) and « Horaires » under the address.
- **Tests**: `apps/api/test/store-change-requests.e2e-spec.ts` (7), `apps/api/test/stores.e2e-spec.ts` (allowlist grows by exactly `about` and `hours`), `apps/api/test/shops.e2e-spec.ts` (03-01's exact public page gains `about: null`, `hours: null`; found by the first verify), `apps/api/src/shops/store-change.rules.spec.ts`, `apps/api/src/shops/shop-rules.spec.ts` (storefront rules agreement), `packages/shared/src/shops.test.ts` (2 new), `apps/web/__tests__/storefront.test.tsx` (11), `apps/web/__tests__/admin-desk.test.tsx` (5 new), `apps/web/__tests__/stores.test.tsx` (about/hours), `apps/web/__tests__/client-messages.test.ts` (storefront segment).
- **Red→green**: the e2e file was written first and ran 7/7 red (every route 404) before any API code; then green. The web storefront and desk tests failed on the missing components before they existed.
- **cdt** (servers on 4180/3180 in one `heavy` command each time, host `e0307.localhost`, a seller « Brice Mballa » with the approved shop « Page 237 », an admin, a seller without a shop): `/seller` at 1440 and 390; hours edited in place (1440) and in the bottom drawer (390); name and « À propos » edited; « Voir ma page » with 2 unsent edits opened the leave guard (« 2 changements ne sont pas envoyés »: « Envoyer pour validation » / « Abandonner les changements »); the reason drawer sent « Nous avons déménagé »; pending state at both widths, « Annuler la demande » confirmed at 390 (the admin's detail then listed it under « Annulée par le vendeur »); the guichet row « Modification · Page 237 » and its detail at both widths (« Page 237 → Page 237 Bastos », « (vide) → Lun – sam · 9 h – 19 h · dimanche fermé »); « Valider » confirmed; `/stores/page-237` then showed « Page 237 Bastos » (same slug) and « Horaires » under the address at both widths; a refusal with « Merci de préciser vos horaires dans À propos. » showed « Modification refusée par l’équipe » with that reason on `/seller` at both widths; the seller without a shop saw « Vous n’avez pas encore de boutique » → « Ouvrir ma boutique ». Fixed during the check: a client component imported `lib/stores.ts` (server-only `next/headers`), and the editable name overlapped the cover on desktop (only the avatar overlaps it now). Console: only the hydration notice of a browser extension's `<body>` attributes, as in 03-04.
- **Removed**: `pages.sellerStorefront` messages and the `sellerStorefront` placeholder entry (the page is real now).
- **Parallel 04-01**: this story reads none of the Book columns 04-01 moves (isbn, publisher, publishedYear, format, pages); `stores.e2e-spec.ts` creates listings as before 04-01, so whichever story merges second adapts its listing fixtures.
- **Remaining risks**: a closed tab or the browser's back button lose unsent edits (human decision 2); a shop whose owner is an admin needs a second admin to review its changes.

### Rollback Notes

- One migration (`20261202140000_store_change_requests`): after `git revert`, a human runs on each database where it was applied `cd apps/api && psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261202140000_store_change_requests.down.sql` (drops `StoreChangeRequest`, its enum, `Store.about` and `Store.hours`, and forgets the migration, in one transaction). Lossy: approved « À propos » and hours texts and all requests (pending and history) are lost; changes already approved on other fields (name, tagline…) stay. Tested on 02/12 on `binah_e0307`: the script ran, `prisma migrate status` listed the migration as not applied, `prisma migrate deploy` applied it again, and `prisma migrate diff` was empty.
- Journal lines `SHOP_PROFILE_CHANGED` / `SHOP_PROFILE_CHANGE_REFUSED` already written stay and are harmless.
- Files: `apps/api/src/{shops,seller,admin}/**`, `apps/api/prisma/**`, `apps/web/{app/(seller)/seller,app/(admin)/admin,components/storefront,components/admin,components/stores,lib}/**`, `apps/web/messages/fr.json` (`storefront`, `adminDesk.change`, `adminDesk.brief.changes`), `packages/shared/src/shops.ts`, the regenerated OpenAPI files.
