# Plan — Story 09-03

## Implementation Context

Likely files: `apps/api/src/orders/handover-code.ts` (generation, lock escalation), `reader-orders.service.ts` + controller (renew), a migration (`handoverCodeRenewals`, `handoverLocks` on `Order`), `apps/api/src/admin/order-handover.controller.ts` (`@Roles('ADMIN')`, through `orders/public` `confirmHandoverByAdmin`), `packages/shared` `AUDIT_KINDS`, web: the reader's code block, the shop's entry, `apps/web/app/[locale]/(admin)/admin/orders/[ref]/page.tsx`, fr/en keys; `apps/api/test/order-handover-recovery.e2e-spec.ts`.

Execution mode: `STRICT`. Scout: no (09-01 did it).

Avoid: money; 09-01's derivation (only the generation changes).

## Decisions

- Lock state lives on the order (counts per generation), read and written under the order's row lock.
- The admin route lives in `admin` and calls `orders/public`, keeping `admin-no-catalog-listings` and the orders' write ownership.
- **Implemented:** the order carries `handoverCodeRenewals` (CHECK 0–3), `handoverCodeLocks` (locks of the current generation, CHECK ≥ 0) and `handedOverByAdmin`; each `HandoverCodeAttempt` carries its `generation`, so 09-01's window counts only the current code's wrong tries and a renewal clears the lock without deleting history. The pure rules sit in `orders/handover-lock.ts` (`handoverGate`, `afterWrongCode`), unit-tested.
- **The block is the 3rd lock of one generation** (423 `HANDOVER_CODE_BLOCKED`, the right code too, and the refused try is not counted). The spec's User Value says « locks the code for longer each time »; the requirement and criteria only ask for the block after 3 locks, which is what is built: each lock stays 09-01's 15 minutes.
- **Tries bound:** 5 wrong × 3 locks = 15 per generation, 4 generations (the first + 3 renewals) = **60 wrong tries at most per order**, not the 45 estimated above (the estimate forgot the first generation). Odds to guess a 4-digit code in 60 tries: 0.6 %. Kept: lowering it would leave the reader with no code sooner; flagged for the STRICT review.
- **Admin seam:** `AdminModule` must not import `OrdersModule` (rule C3 of `roles-coverage.spec.ts`: every route reachable from `AdminModule` counts as admin space, so the reader and seller order routes would wrongly become admin routes). The admin service is a controller-less `OwnerHandoverModule` in `orders/` (still the only writer of `Order`), exported through `orders/public`; `admin/orders.controller.ts` holds `GET /v1/admin/orders/{ref}` and `POST /v1/admin/orders/{ref}/handover`.
- **`handedOverByAdmin` is an explicit column**, not inferred from `handedOverBy` having the ADMIN role (an owner may also be a seller or reader; a role can change later).
- **Journal kind:** both lines (`HANDOVER_CODE_RENEWED`, `ORDER_HANDED_OVER_BY_ADMIN`) go to the existing `orders` kind. The renewal's actor is the reader (it is their act); its `after` holds the count and the ref, never the code.
- **Renew while not ready** answers 409 `ORDER_NOT_READY` (as the shop's handover does); another reader's or a shop's call is 404 (no order enumeration). Per-account limit `perUserHandoverRenew`: 10 a minute (`HANDOVER_RENEW_ACCOUNT_LIMIT`), refused calls counted.
- **The owner's GET** returns a minimal `OwnerOrderDto` (shop, mode, titles, total, dates, flags): never the code, never the reader's contact or address.
- **Reason bounds** shared as `ORDER_HANDOVER_RULES` (packages/shared), equal to the DTO's, checked by `owner-handover.spec.ts`.
- **Desk entry:** 09-05 (Litiges) is not there yet, so a « Commandes » tab opens `/admin/orders` (a ref search) and `/admin/orders/{ref}`.
- **Shop side:** a blocked parcel says « Le client doit demander un nouveau code. »; « Le client a un nouveau code » reopens the boxes and lets the API judge (no polling). A wrong code adds « Le client a peut-être demandé un nouveau code… » (the edge case of a renewal while the shop types).

## Security Questions (for the STRICT review)

- Can a shop trigger a renewal or read the new code? Can renewals reset the attempt limit into unlimited guessing (3 renewals × 3 locks × 5 tries = 45 tries max per order)?
- Is the owner's confirmation journaled with the reason in the same transaction?

## Test Plan

Unit (lock escalation, renew limit), e2e (renew, block, admin confirmation, roles), web tests, browser at 390/1440 in fr/en.

## Acceptance Traceability

- AC1 (renew: old 422, new accepted, one line) — `apps/api/test/order-handover-recovery.e2e-spec.ts::the reader renews: the old code answers 422 and the new one hands over; one HANDOVER_CODE_RENEWED line, never the code`; web `apps/web/__tests__/handover-code.test.tsx::under the code: the link and the renewals left; a click asks the API, toasts, and reads the page again`
- AC2 (4th renewal 409, code unchanged) — `apps/api/test/order-handover-recovery.e2e-spec.ts::3 renewals at most: the 4th is 409 HANDOVER_CODE_RENEW_LIMIT and the code is unchanged`; per-account limit `apps/api/test/per-account-limits.e2e-spec.ts::new handover codes across IPs (story 09-03): the 11th in a minute is 429 RATE_LIMITED, refused calls counted too`
- AC3 (3 locks → 423 even the right code, until renewal) — `apps/api/test/order-handover-recovery.e2e-spec.ts::3 locks on one code: the shop gets 423 HANDOVER_CODE_BLOCKED, the right code too, until the reader renews; the new code hands over`; rules `apps/api/src/orders/handover-lock.spec.ts::the wrong code that makes the 3rd lock blocks the code at once`; shop page `apps/web/__tests__/seller-parcel.test.tsx::the third lock blocks: the sentence under the boxes, the boxes shut, no toast; « Le client a un nouveau code » opens them again`
- AC4 (owner confirms with the reason; both pages read « Remise confirmée par Binah Shelf ») — `apps/api/test/order-handover-recovery.e2e-spec.ts::the owner confirms with « client sans téléphone, remise vue en boutique »: HANDED_OVER by the owner, one journal line with the reason, both pages read it`; web `apps/web/__tests__/handover-code.test.tsx::handed over by the owner: « Remise confirmée par Binah Shelf » under the line; English too`, `apps/web/__tests__/seller-parcel.test.tsx::handed over by the owner: « Remise confirmée par Binah Shelf. », never the code`, `apps/web/__tests__/admin-orders.test.tsx::confirms with a reason in an AlertOverlay (10 characters fit): the call, the toast, the page read again`
- AC5 (reader/shop 403, no reason 400, nothing changes; never the code to shop or owner) — `apps/api/test/order-handover-recovery.e2e-spec.ts::a reader, a shop, or the owner without a valid reason: 403 or 400, nothing changes; no route gives the code to the shop or the owner`; `apps/api/src/roles-coverage.spec.ts` (admin routes `@Roles('ADMIN')`)
- AC6 (reader's and admin pages at 390/1440 in /fr and /en, shadcn only, reason in an AlertOverlay) — `apps/web/__tests__/admin-orders.test.tsx::a reason under 10 characters: said under the field, the drawer stays on a phone, nothing sent`, `apps/web/__tests__/handover-code.test.tsx::blocked, in English`; browser check in tasks.md `## Result`
- Edge: renewal while the shop types — `apps/web/__tests__/seller-parcel.test.tsx::a wrong code may be the old one: the page invites asking the new code (edge case of 09-03)`; suspended shop — `apps/api/test/order-handover-recovery.e2e-spec.ts::a suspended shop’s ready parcel closes only by the owner`
- Migration — `apps/api/test/migrations/handover-code-recovery.e2e-spec.ts::adds the counts, the owner’s mark and the attempts’ generation; runs twice; rollback removes them and keeps the rows; applies again`

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert the code, then run `apps/api/prisma/rollbacks/20261214230000_handover_code_recovery.down.sql` in one transaction (lossy: renewal and lock counts, the owner's mark and the attempts' generation go; orders and attempts stay). The columns are NOT NULL with defaults, so the old code runs on the new schema too.

## Review findings

### Round 1 — FAIL (sécurité/contournement) — 1 P1
- [ ] P1 apps/api/src/orders/handover-lock.ts:8-9,31-47 + seller-parcel.service.ts (handover) — une boutique qui garde 4 mauvais codes par fenêtre de 15 min n'est jamais verrouillée (simulation : 384 essais/jour, 0 verrou, 0 blocage, ~25 %/semaine de deviner le code) ; la borne « 60 au plus par commande » de plan.md:17 est fausse — fix: bloquer aussi sur le total des mauvais codes de la génération courante (15 par génération, `count where generation = current and ok = false`, index (orderId, generation, createdAt)), en plus du verrou 5/15 min ; test unitaire + e2e du goutte-à-goutte ; corriger le commentaire et plan.md:17 (15 par génération, 60 par commande).
- [ ] P2 apps/api/src/orders/handover-lock.ts:26, plan.md:16 — « plus long à chaque fois » non construit (chaque verrou dure 15 min) — fix: une fois le total plafonné, le noter comme écart assumé dans `## Decisions` (ou construire la durée croissante si simple : 15 min, 1 h, puis blocage).
- [ ] P3 apps/web/lib/admin-orders.ts (confirmHandover) — un 403 (rôle perdu entre le chargement et le clic) tombe dans le message générique — fix: cas `forbidden` avec son texte fr/en (ou rafraîchir la page).
- [ ] P3 page commande lecteur, code bloqué après 3 renouvellements — la page dit que seul Binah Shelf peut confirmer sans donner de moyen de le joindre — fix: lien vers le contact/support existant s'il y en a un dans le code ; sinon `[~]` avec raison et je crée une carte Idée.
- [ ] P3 libellé d'étape boutique « Remise · code » gardé après une remise par le propriétaire — fix: libellé distinct (« Remise confirmée par Binah Shelf ») sur l'étape quand `handedOverByAdmin`.
