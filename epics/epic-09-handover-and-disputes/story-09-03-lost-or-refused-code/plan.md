# Plan — Story 09-03

## Implementation Context

Likely files: `apps/api/src/orders/handover-code.ts` (generation, lock escalation), `reader-orders.service.ts` + controller (renew), a migration (`handoverCodeRenewals`, `handoverLocks` on `Order`), `apps/api/src/admin/order-handover.controller.ts` (`@Roles('ADMIN')`, through `orders/public` `confirmHandoverByAdmin`), `packages/shared` `AUDIT_KINDS`, web: the reader's code block, the shop's entry, `apps/web/app/[locale]/(admin)/admin/orders/[ref]/page.tsx`, fr/en keys; `apps/api/test/order-handover-recovery.e2e-spec.ts`.

Execution mode: `STRICT`. Scout: no (09-01 did it).

Avoid: money; 09-01's derivation (only the generation changes).

## Decisions

- Lock state lives on the order (counts per generation), read and written under the order's row lock.
- The admin route lives in `admin` and calls `orders/public`, keeping `admin-no-catalog-listings` and the orders' write ownership.
- **Implemented:** the order carries `handoverCodeRenewals` (CHECK 0–3), `handoverCodeLocks` (locks of the current generation, CHECK ≥ 0) and `handedOverByAdmin`; each `HandoverCodeAttempt` carries its `generation`, so 09-01's window counts only the current code's wrong tries and a renewal clears the lock without deleting history. The pure rules sit in `orders/handover-lock.ts` (`handoverGate`, `afterWrongCode`), unit-tested.
- **The block:** the 3rd lock of one generation, **or its 15th wrong code at any pace** (review 1, P1: a shop that kept 4 wrong codes in each 15-minute window never made a lock and could guess forever). 423 `HANDOVER_CODE_BLOCKED`, the right code too, and the refused try is not counted; the 15th wrong code also sets the lock count to 3, so every page reads the code blocked. The count is `HandoverCodeAttempt` rows of the current generation with `ok = false`, read under the order's row lock (index `(orderId, generation, createdAt)`).
- **Accepted gap (review 1, P2): each lock stays 09-01's 15 minutes**, while the spec's User Value says « longer each time ». The requirement and the criteria ask only for the block after 3 locks; with the total capped at 15 wrong codes per generation, a longer lock would not lower the bound, only slow an honest shop that mistypes. Kept as a known deviation from the User Value sentence.
- **Tries bound:** 15 wrong codes at most per generation, whatever their timing (`HANDOVER_WRONG_PER_CODE_MAX`), 4 generations (the first + 3 renewals) = **60 wrong tries at most per order**, not the 45 estimated above (the estimate forgot the first generation). Odds to guess a 4-digit code in 60 tries: 0.6 %. Until review 1 this held only for a burst attacker; the drip is now bounded too (unit and e2e regressions).
- **Admin seam:** `AdminModule` must not import `OrdersModule` (rule C3 of `roles-coverage.spec.ts`: every route reachable from `AdminModule` counts as admin space, so the reader and seller order routes would wrongly become admin routes). The admin service is a controller-less `OwnerHandoverModule` in `orders/` (still the only writer of `Order`), exported through `orders/public`; `admin/orders.controller.ts` holds `GET /v1/admin/orders/{ref}` and `POST /v1/admin/orders/{ref}/handover`.
- **`handedOverByAdmin` is an explicit column**, not inferred from `handedOverBy` having the ADMIN role (an owner may also be a seller or reader; a role can change later).
- **Journal kind:** both lines (`HANDOVER_CODE_RENEWED`, `ORDER_HANDED_OVER_BY_ADMIN`) go to the existing `orders` kind. The renewal's actor is the reader (it is their act); its `after` holds the count and the ref, never the code.
- **Renew while not ready** answers 409 `ORDER_NOT_READY` (as the shop's handover does); another reader's or a shop's call is 404 (no order enumeration). Per-account limit `perUserHandoverRenew`: 10 a minute (`HANDOVER_RENEW_ACCOUNT_LIMIT`), refused calls counted.
- **The owner's GET** returns a minimal `OwnerOrderDto` (shop, mode, titles, total, dates, flags): never the code, never the reader's contact or address.
- **Reason bounds** shared as `ORDER_HANDOVER_RULES` (packages/shared), equal to the DTO's, checked by `owner-handover.spec.ts`.
- **Desk entry:** 09-05 (Litiges) is not there yet, so a « Commandes » tab opens `/admin/orders` (a ref search) and `/admin/orders/{ref}`.
- **The owner's « Colis remis » (review 2, P2):** `OwnerHandover.confirm` queues 09-02's `ORDER_HANDED_OVER` in its own transaction and delivers it after the commit, like the shop's handover. `OwnerHandoverModule` cannot import `NotificationsModule` (its controllers would join the admin space, rule C3), so `OrderTracking` is not injected there: `OrdersModule.onModuleInit` registers a hook on `OwnerHandover` (`onHandedOver`) that calls `tracking.queue`, next to the renderers it already registers.
- **Tries left (review 2, P3):** `triesLeft` is the smaller of the window's (5) and the code's cap (15) remainder, so the shop never reads « Encore 4 essais » with one left.
- **`renewalsLeft` for the owner (review 2, P3):** `OwnerOrderDto.renewalsLeft` (0–3 while ready, else null) lets the desk say « seule votre confirmation peut clore la remise » when the reader has no new code left; the reader's blocked card then drops « Demandez-en un nouveau », and the shop's hint (the shop never reads the count) names both ways out.
- **Order timeline label (review 2, P2):** 09-02's `OrderTimeline` replaced History/Steps; its `HANDED_OVER` step reads « Remise confirmée par Binah Shelf » when `handedOverByAdmin` and done (reader list and shop bar).
- **Shop side:** a blocked parcel says « Le client doit demander un nouveau code. »; « Le client a un nouveau code » reopens the boxes and lets the API judge (no polling). A wrong code adds « Le client a peut-être demandé un nouveau code… » (the edge case of a renewal while the shop types).

## Security Questions (for the STRICT review)

- Can a shop trigger a renewal or read the new code? Can renewals reset the attempt limit into unlimited guessing (answer: 15 wrong codes per generation at any pace, 60 per order; see Decisions)
- Is the owner's confirmation journaled with the reason in the same transaction?

## Test Plan

Unit (lock escalation, renew limit), e2e (renew, block, admin confirmation, roles), web tests, browser at 390/1440 in fr/en.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| AC1 | AC1 (renew: old 422, new accepted, one line) | `apps/api/test/order-handover-recovery.e2e-spec.ts::the reader renews: the old code answers 422 and the new one hands over; one HANDOVER_CODE_RENEWED line, never the code`; web `apps/web/__tests__/handover-code.test.tsx::under the code: the link and the renewals left; a click asks the API, toasts, and reads the page again` |
| AC2 | AC2 (4th renewal 409, code unchanged) | `apps/api/test/order-handover-recovery.e2e-spec.ts::3 renewals at most: the 4th is 409 HANDOVER_CODE_RENEW_LIMIT and the code is unchanged`; per-account limit `apps/api/test/per-account-limits.e2e-spec.ts::new handover codes across IPs (story 09-03): the 11th in a minute is 429 RATE_LIMITED, refused calls counted too` |
| AC3 | AC3 (3 locks → 423 even the right code, until renewal) | `apps/api/test/order-handover-recovery.e2e-spec.ts::3 locks on one code: the shop gets 423 HANDOVER_CODE_BLOCKED, the right code too, until the reader renews; the new code hands over`; rules `apps/api/src/orders/handover-lock.spec.ts::the wrong code that makes the 3rd lock blocks the code at once`; shop page `apps/web/__tests__/seller-parcel.test.tsx::the third lock blocks: the sentence under the boxes, the boxes shut, no toast; « Le client a un nouveau code » opens them again`; drip regression `apps/api/test/order-handover-recovery.e2e-spec.ts::the drip: 4 wrong codes per window never lock, but the 15th wrong code of the code blocks it, the right code too (review 1, P1)`, `apps/api/src/orders/handover-lock.spec.ts::the 15th wrong code of one generation blocks the code at any pace: a shop that keeps 4 wrong codes in each window (review 1, P1)` |
| AC4 | AC4 (owner confirms with the reason; both pages read « Remise confirmée par Binah Shelf ») | `apps/api/test/order-handover-recovery.e2e-spec.ts::the owner confirms with « client sans téléphone, remise vue en boutique »: HANDED_OVER by the owner, one journal line with the reason, both pages read it`; web `apps/web/__tests__/handover-code.test.tsx::handed over by the owner: « Remise confirmée par Binah Shelf » under the line; English too`, `apps/web/__tests__/seller-parcel.test.tsx::handed over by the owner: « Remise confirmée par Binah Shelf. », never the code`, `apps/web/__tests__/admin-orders.test.tsx::confirms with a reason in an AlertOverlay (10 characters fit): the call, the toast, the page read again`; owner's confirmation named on the timeline's last step `apps/web/__tests__/handover-code.test.tsx::the timeline names Binah Shelf…` and `::a handover by the shop's code keeps 09-02's plain « Remise »…`, `apps/web/__tests__/seller-parcel.test.tsx::handed over by the owner: « Remise confirmée par Binah Shelf. », never the code` (last `OrderTimeline` step, review 2); the reader's « Colis remis » queued once `apps/api/test/order-handover-recovery.e2e-spec.ts::the owner confirms with « client sans téléphone, remise vue en boutique »…` (`ORDER_HANDED_OVER` outbox row, not twice); blocked with no new code left `::a code blocked with no new code left closes only by the owner: renewalsLeft 0, then HANDED_OVER (review 2, P3)`, desk text `apps/web/__tests__/admin-orders.test.tsx::blocked with no new code left…`; a 403 said plainly `apps/web/__tests__/admin-orders.test.tsx::the admin role went between the page and the click: an error toast that says so, and the page is read again (review 1, P3)` |
| AC5 | AC5 (reader/shop 403, no reason 400, nothing changes; never the code to shop or owner) | `apps/api/test/order-handover-recovery.e2e-spec.ts::a reader, a shop, or the owner without a valid reason: 403 or 400, nothing changes; no route gives the code to the shop or the owner`; `apps/api/src/roles-coverage.spec.ts` (admin routes `@Roles('ADMIN')`, no notifications route pulled into the admin space); ended orders `apps/api/test/order-handover-recovery.e2e-spec.ts::an order ended CANCELLED / PAYMENT_EXPIRED is never confirmed by the owner: 409 ORDER_NOT_READY, nothing written (review 2, P3)` |
| AC6 | AC6 (reader's and admin pages at 390/1440 in /fr and /en, shadcn only, reason in an AlertOverlay) | `apps/web/__tests__/admin-orders.test.tsx::a reason under 10 characters: said under the field, the drawer stays on a phone, nothing sent`, `apps/web/__tests__/handover-code.test.tsx::blocked, in English`, `::blocked with no new code left: never says to ask one, points to Binah Shelf; English too (browser check, review 2)`; browser check after the develop merge (round 2) in tasks.md `## Result` |
| Edge | renewal while the shop types; tries left | `apps/web/__tests__/seller-parcel.test.tsx::a wrong code may be the old one: the page invites asking the new code (edge case of 09-03)`; `apps/api/src/orders/handover-lock.spec.ts::the tries left count down to the code's cap of 15…` (review 2, P3); suspended shop — `apps/api/test/order-handover-recovery.e2e-spec.ts::a suspended shop’s ready parcel closes only by the owner` |
| Migration | Migration (forward, twice, rollback) | `apps/api/test/migrations/handover-code-recovery.e2e-spec.ts::adds the counts, the owner’s mark and the attempts’ generation; runs twice; rollback removes them and keeps the rows; applies again` |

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
- [x] P1 apps/api/src/orders/handover-lock.ts:8-9,31-47 + seller-parcel.service.ts (handover) — une boutique qui garde 4 mauvais codes par fenêtre de 15 min n'est jamais verrouillée (simulation : 384 essais/jour, 0 verrou, 0 blocage, ~25 %/semaine de deviner le code) ; la borne « 60 au plus par commande » de plan.md:17 est fausse — fix: bloquer aussi sur le total des mauvais codes de la génération courante (15 par génération, `count where generation = current and ok = false`, index (orderId, generation, createdAt)), en plus du verrou 5/15 min ; test unitaire + e2e du goutte-à-goutte ; corriger le commentaire et plan.md:17 (15 par génération, 60 par commande).
- [x] P2 apps/api/src/orders/handover-lock.ts:26, plan.md:16 — « plus long à chaque fois » non construit (chaque verrou dure 15 min) — fix: une fois le total plafonné, le noter comme écart assumé dans `## Decisions` (ou construire la durée croissante si simple : 15 min, 1 h, puis blocage).
- [x] P3 apps/web/lib/admin-orders.ts (confirmHandover) — un 403 (rôle perdu entre le chargement et le clic) tombe dans le message générique — fix: cas `forbidden` avec son texte fr/en (ou rafraîchir la page).
- [x] P3 page commande lecteur, code bloqué après 3 renouvellements — la page dit que seul Binah Shelf peut confirmer sans donner de moyen de le joindre — fix: lien vers le contact/support existant s'il y en a un dans le code ; sinon `[~]` avec raison et je crée une carte Idée.
- [x] P3 libellé d'étape boutique « Remise · code » gardé après une remise par le propriétaire — fix: libellé distinct (« Remise confirmée par Binah Shelf ») sur l'étape quand `handedOverByAdmin`.

Round 1 fixes: P1 in e55872e2 (`HANDOVER_WRONG_PER_CODE_MAX` = 15, counted in `seller-parcel.service.ts`; unit and e2e drip regressions, the e2e checked failing on the old code); P2 written in Decisions as an accepted gap (each lock 15 minutes, the total now bounds the guessing); P3 in e66ec336: 403 → `forbidden` error toast; the « no renewal left » sentence links `/help#contact` (the support contact of story 10-01); the shop's last step reads « Remise · Binah Shelf » and the reader's history « Remise confirmée par Binah Shelf » when the owner confirmed.

### Round 2 — PASS (tests/spec, relecteur neuf) — 0 P1, 2 P2 dus à 09-02 fusionnée dans develop
- [x] P2 apps/api/src/orders/owner-handover.service.ts:390-413 (`confirm`) — écrit sur l'état d'avant 09-02 : la remise par le propriétaire n'envoie pas le WhatsApp « Colis remis » que `seller-parcel.service.ts handover()` met en file (`tracking.queue(tx, order.id, 'ORDER_HANDED_OVER', now)` puis `deliver()` après commit) — fix: refusionner develop ; injecter `OrderTracking` dans OwnerHandover via `OwnerHandoverModule` (sans importer `OrdersModule`, règle C3) ; mettre en file dans la transaction, envoyer après le commit ; e2e qui vérifie la ligne d'outbox.
- [x] P2 apps/web/components/cart/order-view.tsx:120-127, apps/web/components/seller/parcel/parcel-view.tsx:173-178 — les corrections P3 du tour 1 visent `History` et `Steps`, remplacés par `OrderTimeline` dans 09-02 ; le test `handover-code.test.tsx` cherche `[data-slot=order-history]` qui n'existe plus — fix: après la refusion, porter `handedOverByAdmin` sur l'étape `HANDED_OVER` d'`OrderTimeline` (lecteur et boutique, « Remise confirmée par Binah Shelf »), réécrire les deux tests sur le timeline, ligne AC4 de la traçabilité à jour.
- [x] P3 apps/api/src/orders/handover-lock.ts:251 — `triesLeft` ignore le plafond de 15 (« Encore 4 essais » quand il en reste 1) — fix: `min(5 - window - 1, 15 - total - 1)` + cas unitaire.
- [x] P3 `adminOrders.blocked` (fr/en) — « le lecteur peut en demander un nouveau » même sans renouvellement restant — fix: exposer `renewalsLeft` dans `OwnerOrderDto`, texte adapté, test.
- [x] P3 apps/api/src/orders/seller-orders.controller.ts:28 — commentaire périmé (« the only way an order is HANDED_OVER ») — fix: le corriger.
- [x] P3 tests API manquants : confirmation par le propriétaire d'une commande bloquée sans renouvellement restant ; d'une commande `CANCELLED` ou `PAYMENT_EXPIRED` (409 attendu) — fix: cas e2e.
- [x] P3 AC6 — preuve navigateur partielle (4 combinaisons sur 8) et antérieure aux corrections ; le Result dit encore « step label stays « Remise · code » » — fix: revérifier après refusion via `binah-heavy binah-serve` + cdt (pages lecteur, boutique, admin ; 390 et 1440 ; fr et en ; console lue), Result à jour.
- [x] P3 test « under the code: … reads the page again » ne vérifie pas `router.refresh` — fix: l'assertion.
- [~] P3 lien `/help#contact` sans `SUPPORT_WHATSAPP`/`SUPPORT_PHONE` → « Contact bientôt disponible » — fix: rien dans le code (10-01) ; vérifié côté orchestrateur sur la carte « 🙋 Vos actions » (`[~]`).

Round 2 fixes: develop merged in 37077f19 (conflicts kept on both sides; Prisma client, OpenAPI and client regenerated), with the P2 label ported onto `OrderTimeline` and its tests rewritten. P2 « Colis remis », `triesLeft` cap, `renewalsLeft`, stale comment and the e2e cases in 37140b71; desk text and the `router.refresh` assertion in 612ba38f. The browser re-check found the reader's blocked card still saying « Demandez-en un nouveau » with no new code left, and the shop's hint the same; both fixed in d452d334, with a test. Help link: `[~]`, nothing in the code (the variable is on the Trello « 🙋 Vos actions » card).
