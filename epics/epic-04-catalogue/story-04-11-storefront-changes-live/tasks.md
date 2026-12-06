# Tasks — Story 04-11

## Status

in-progress

## Pre-Implementation

- [x] `develop` merged into the story branch (the worktree starts from develop 1d5f974)
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing migration test (pending with every field, refused, cancelled) and e2e criteria 1–3
- [x] Migration and rollback script; schema; seed (nothing to change: the seed never held a change request)
- [x] `PATCH /v1/seller/store` with audit; change-request routes, admin routes and email removed; OpenAPI regenerated
- [x] Web: « Publier les changements · N » writes at once, toast; pending, refused and history UI removed; desk change rows removed
- [x] Docs: epic 03 index note, design README (no board change: the boards never drew the change rows)

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] Rollback down then `prisma migrate deploy` on the test database
- [x] `cdt` at 390 px and 1440 px as a seller and as an admin

## Human to-do

## Decisions

- **Not approved → 403, as today, through the role.** A real applicant whose shop is pending or refused is still a READER (SELLER is granted at approval, 03-04), so `@Roles('SELLER', 'ADMIN')` answers 403. A SELLER granted by the script whose shop is not approved keeps 03-07's 404 `NO_STORE` (human decision of 02/12), on `GET` and `PATCH` alike. Both are tested.
- **One service in `shops`, renamed.** `store-change-requests.{service,dto,module}.ts` became `storefront.{service,dto,module}.ts` (git mv), exported through `shops/public`; 03-07's rules (`store-change.rules.ts`, `packages/shared` `STORE_CHANGE_RULES`) and the DTO's field rules are reused unchanged. `unfitFields` went: it only guarded an approval of a request stored under older rules; the DTO now validates what is written.
- **The row is locked (`FOR UPDATE`) for the write.** So the journal's « before » is what the write replaced; two tabs at once each get their own line, the last write wins field by field, no 409.
- **The migration journals before it writes**, with the owner as actor (the system actor `00000000-…` when the shop has lost its owner, review 1 P3-5), the seller's old reason in `reason`, and `after = proposed + { appliedBy: 'migration', requestId }`. Every applied request has its line. The account-deletion hook that cancelled a pending request went with the table.
- **The web keeps the live shop in state.** After « Publier », the answer of `PATCH` becomes the live shop, so the count drops to 0 at once; `router.refresh()` follows. From the leave prompt, the open editor's applied values are read from a ref (the state has not re-rendered yet), then published, then the seller goes on. The page's `key` on the request went with the request. Edits typed while a publish is in flight are kept (review 1 P2-1): `rebaseValues` keeps each field the seller changed since the values sent, and takes the server's value for the rest; the same rebase runs when the page brings a new live shop.
- **Removed copy:** the whole 03-07 review copy (`storefront.status`, `cancel`, `send`, `bar.pendingHint`, `adminDesk.change`, `adminDesk.brief.changes`, `adminDesk.errors.invalid`), `use-shown-value.ts` and `change-request-detail.tsx` (used only by the review).
- **No board change** (coordinator, 05/12/2026): `Vendeur-vitrine*` already drew « Publier les changements · N »; `Admin-guichet*` never drew a « Modification · » row; the toast follows Toasts' « Avec une action ».
- Migration timestamp `20261205140000`: after develop's last (`20261205100000_refused_isbn`), with room for 04-07/04-08 to pick their own.

## Test Exemption

- `apps/api/test/store-change-requests.e2e-spec.ts` is deleted: it tested 03-07's review (send with a reason, pending, cancel, approve, refuse, the decision email, the admin routes), which this story removes. It is replaced by `apps/api/test/storefront.e2e-spec.ts` (publish at once and journaled, rules, ownership and roles, two tabs, removed routes 404) and `apps/api/test/migrations/storefront-changes-live.e2e-spec.ts`.
- Assertions removed in `store-change.rules.spec.ts` (the decision email, deleted with `store-change-mail.ts`), `admin-desk.test.tsx` (the « Modification · » rows and their detail, removed) and `storefront.test.tsx` (pending, refused, cancel, the reason overlay, removed). `shops.e2e-spec.ts` changed one comment line only; verify's « 120 more assertions removed » there is a misread (logged in `docs/DOGFOODING.md`).

## Result

- API: `PATCH /v1/seller/store` {changes} writes the changed fields of the session owner's approved shop at once, with one `SHOP_PROFILE_CHANGED` line (seller as actor, before/after, no reason) in the same transaction; `GET /v1/seller/store` no longer carries `request`. Removed: `POST /v1/seller/store/change-requests`, `DELETE …/current`, `GET …/change-requests`, `admin/store-change-requests.controller.ts` (4 routes), `shops/store-change-mail.ts`. OpenAPI and client regenerated (`api:check`: no breaking change reported, the routes are gone from `openapi.json`).
- Migration `20261205140000_storefront_changes_live`: pending requests journaled then applied field by field (text, enum `City`/`StoreActivityType`, enum array `StoreSpeciality[]`, cleared texts), then `StoreChangeRequest` and `StoreChangeRequestStatus` dropped; schema loses the model, enum and both relations (`prisma migrate diff` from the dev database to the schema: empty).
- Web: « Publier les changements · N » publishes at once, toast « Vitrine mise à jour » with « Voir ma page »; the reason overlay, pending/refused/approved lines, « Annuler la demande » and read-only mode removed; the leave prompt says « publié » and publishes. The desk lost its « Modification · » rows, detail and brief line.
- Tests: `apps/api/test/storefront.e2e-spec.ts` (replaces `store-change-requests.e2e-spec.ts`, 6 tests), `apps/api/test/migrations/storefront-changes-live.e2e-spec.ts` (scratch DB `<test db>_storefront_migration_test`), `apps/web/__tests__/storefront.test.tsx` (12, then 18 after review 1), `admin-desk.test.tsx` (the change section replaced by « no change-request row » at 1440 and 390), `store-change.rules.spec.ts` (mail test removed with the mail).
- Red → green (each break alone, restored): no journal line → « changes are public at once and journaled » and « two tabs » red; `status = 'APPROVED'` dropped from the lock → « only the session's approved shop » red; `NO_CHANGE` dropped → « invalid or empty changes are 400 » red; migration applying REFUSED too → migration test red (`Stand Mama Rose` became `Rose et fils`); the desk page reading `/v1/admin/store-change-requests` → both desk tests red; the toast without its action → storefront test red. The migration test was red first (no migration file).
- Rollback on `binah_e0411_test`: `psql -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261205140000_storefront_changes_live.down.sql` (table back, migration row deleted: count 0), then `prisma migrate deploy` applied it again (« All migrations have been successfully applied », table gone again).
- Browser (`cdt`, one `heavy bash`, web `e0411.localhost:3211`, API 4211, dev accounts `vendeur@e0411.test`, `admin@e0411.test`, `rose@e0411.test` in `binah_e0411` only): 1440 as the seller, name → « Page 237 Bastos » and hours → « Lun – sam · 9 h – 19 h · dimanche fermé », button « Publier les changements · 2 » → no dialog, toast « Vitrine mise à jour » + « Voir ma page », button back to « · 0 » disabled; one `SHOP_PROFILE_CHANGED` line, actor the seller, before `{name: Page 237, hours: null}`; slug unchanged `page-237`. A second publish (tagline) and « Voir ma page » on the toast → `/stores/page-237` shows « Page 237 Bastos » and the new sentence. 390: the hours editor is the bottom drawer « Horaires », « Publier les changements · 1 » → toast, « · 0 », no horizontal overflow (scrollWidth 390). As the admin at 390 and 1440: one row, « Stand Mama Rose · Marché central » (the pending application), chips « Tout · 1 / Boutiques · 1 / Fiches livres · 0 », no « Modification », no request to `store-change-requests`, no console error. Servers stopped; `pgrep -af "next dev|dist/main.js"` empty.

### Review round 1

Independent review: P0 0, P1 0, P2 2, P3 5. All fixed in `fix(shops): review round 1`.

- P2-1: edits typed while « Publier » is in flight were overwritten by the answer. `rebaseValues(current, sent, server)` (`lib/seller-store.ts`) keeps every field that differs from what was sent and takes the server's value for the others; the editor uses it after a publish and on a new `store` prop.
- P2-2: the migration test now has a pending request clearing texts (`{"about":null,"hours":null}`) on an ownerless seed shop: both columns end NULL, its journal line holds the old texts in `before`; the misleading comment is fixed.
- P3-3: a 2xx whose body is not JSON answers `{ ok: false, error: "failed" }` instead of throwing; `publish()` resets « publishing » in a `finally`.
- P3-4: the live shop resyncs when the page brings a new `store` (state adjusted during render, edits rebased); « rien n'a changé » (`NO_CHANGE`) calls `router.refresh()`.
- P3-5: the migration journals with `COALESCE(owner, system actor)` and no longer skips ownerless shops. The migration was edited in place (not landed): rolled back and re-applied on `binah_e0411` and `binah_e0411_test` (`psql -v ON_ERROR_STOP=1 -1 -f …down.sql`, table back and row gone, then `prisma migrate deploy` « All migrations have been successfully applied », table gone, row back).
- P3-6: `adminDesk.detail.invalid` removed from `fr.json` (`check-messages` green); `deliver-later.ts`'s comment no longer names the change-request mail.
- P3-7: « Voir ma page » on the success toast goes through the leave prompt when edits are still unsent (count read from a ref at click time).
- Tests added: `storefront.test.tsx` +6 (deferred fetch with an edit typed in flight, non-JSON 2xx, toast through the leave prompt, resync on a new `store` + refresh on `NO_CHANGE`, unit `rebaseValues`, unit non-JSON publish), 18 in all; the migration test +1 shop (cleared texts, system actor).
- Red → green: the migration test red before P3-5 (no journal line for the ownerless shop), green after; the hours `CASE` broken to `COALESCE` → the cleared-texts assertion red, restored; the six web tests red before the editor and `seller-store.ts` changes, green after. Then `storefront.test.tsx` + `admin-desk.test.tsx` 42/42, `storefront.e2e-spec.ts` + `storefront-changes-live.e2e-spec.ts` 7/7, web and API `tsc --noEmit` clean (via `heavy`), oxlint and `check-messages` clean.
- No browser re-check this round: the in-flight race and the toast-to-leave-prompt path are pinned by the component tests above.

### Rollback Notes

- Revert the merge, then on the database: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f apps/api/prisma/rollbacks/20261205140000_storefront_changes_live.down.sql` (empty `StoreChangeRequest`, its enum, indexes, CHECKs and foreign keys back; migration row deleted). Lossy: the pending requests the migration applied stay applied (their journal lines say `appliedBy: migration`), the refused, cancelled and approved requests are gone. No production database before epic 12.
- No config or feature flag. Files: `apps/api/src/{shops,seller,admin}`, `apps/api/prisma/{schema.prisma,migrations,rollbacks}`, `apps/web/{components/storefront,components/admin,lib,app/(admin),app/(seller),messages/fr.json}`, `packages/openapi-client`, `packages/shared/src/shops.ts` (comment).
