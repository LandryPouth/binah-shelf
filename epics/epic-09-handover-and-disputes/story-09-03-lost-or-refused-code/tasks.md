# Tasks — Story 09-03

## Status: in-progress

## Pre-Implementation

- [x] 09-01 landed (`ai-flow status`); read spec.md, plan.md, 09-01's code
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first (renew, block, admin confirmation)
- [x] Migration, renew route, lock escalation, admin route, journal kinds, web, fr + en; OpenAPI regenerated

## Validation

- [ ] Commands green via `heavy` (one verify at close)
- [x] Browser 390/1440 fr/en

## Human to-do

- [ ] (before: deploy) Set `SUPPORT_WHATSAPP` and/or `SUPPORT_PHONE` in the web app's env (Trello card « 🙋 Vos actions »): a reader with no new code left is sent to `/help#contact`, which reads « Contact bientôt disponible » until one is set.
- [ ] (before: later) Drop the throwaway database `binah_s0903_browser` (private copy of the dev DB, migrated with this branch, scratch passwords on `test.seller.0703` and `test.admin`) and `binah_s0903_test`; the run does not `DROP DATABASE`.

## Result

- API: `POST /v1/orders/{ref}/handover-code/renew` (reader only, ready only, 3 per order, clears the lock and the block, journal `HANDOVER_CODE_RENEWED`, per-account limit 10/min); the 3rd lock of one code generation answers 423 `HANDOVER_CODE_BLOCKED` (the right code too, uncounted) until a renewal; `GET /v1/admin/orders/{ref}` and `POST /v1/admin/orders/{ref}/handover { reason }` (`@Roles('ADMIN')`, 10–300, journal `ORDER_HANDED_OVER_BY_ADMIN` with the reason, `handedOverByAdmin`). Migration `20261214230000_handover_code_recovery` + rollback. Decisions in plan.md.
- Web: reader « Obtenir un nouveau code » + renewals left + blocked notice; shop blocked sentence and « Le client a un nouveau code »; desk tab « Commandes », `/admin/orders` (ref search) and `/admin/orders/{ref}` (« Confirmer la remise », reason in an AlertOverlay); « Remise confirmée par Binah Shelf » on the three pages. fr + en.
- Tests run (targeted, before the verify): API unit `src/orders/ src/admin/ src/roles-coverage.spec.ts src/common/throttler/` green; e2e `order-handover-recovery`, `order-handover` (09-01), `per-account-limits`, `migrations/handover-code-recovery`, `migrations/order-handover` green on `binah_s0903_test`; web `handover-code`, `seller-parcel`, `admin-orders`, `admin-ideas`, `admin-journal`, `orders`, `cart`, `checkout`, `order-contact`, `audit-actions`, `client-messages` green; API and web typecheck clean; `scripts/check-*.mjs` and `api-check` clean.
- Browser check (14/12, `cdt`, agents' Chrome, hosts `e0903s.localhost` / `e0903a.localhost`): servers via `binah-heavy binah-serve`, stopped after; API on `binah_s0903_browser` (private copy of the dev DB, migrated with this branch; dev DB and test DBs untouched). Existing accounts `test.seller.0703@binah.local` (buyer of its own L’Escale orders in the dev data) and `test.admin@binah.local`, scratch password in the copy only; BNH-1212-0007/-0008 set ready in the copy, -0007 given 3 locks. Seen:
  - Reader `/fr` 390: code « 2 8 5 1 », « Obtenir un nouveau code · Encore 3 nouveaux codes possibles. »; renewing gave « 0 5 0 3 », « Encore 2 », toast « Nouveau code prêt. L’ancien ne marche plus. »; no horizontal overflow.
  - Shop `/fr` 1440: the old code 2851 → « Ce n’est pas le bon code. Encore 4 essais. » + « Le client a peut-être demandé un nouveau code… ».
  - Blocked order -0007: shop `/fr` 1440 boxes disabled, « Le client doit demander un nouveau code. », « Le client a un nouveau code »; reader `/en` 390 « Too many wrong codes were typed: this code is blocked… », « Get a new code » as the main button, « 3 more new codes possible. »; renewed → new code « 5 0 2 5 »; shop `/en` 1440 typed it → « Handed over · 14 Dec 15:50 · Code checked ».
  - Desk `/fr` 390: tab « Commandes », search « bnh-1212-0008 » → `/fr/admin/orders/BNH-1212-0008` (shop, mode, books, total, ready since; no code); « Confirmer la remise » opens a bottom drawer; « sans tel » → « Le motif doit faire au moins 10 caractères. », nothing sent; « client sans téléphone, remise vue en boutique » → « Remise le 14 déc. à 15 h 51 · Remise confirmée par Binah Shelf ». `/en` 1440: « Handed over on 14 Dec at 15:51 · Handover confirmed by Binah Shelf ».
  - Reader `/fr` and shop `/fr` of -0008 then read « Remise confirmée par Binah Shelf ». Journal in the copy: 2 × `HANDOVER_CODE_RENEWED`, 1 × `ORDER_HANDED_OVER_BY_ADMIN` with the reason. Console: no error.
  - Not changed, seen: the desk header at 390 px draws the account button over « Admin… » (pre-existing shell layout, not this story).
- Browser re-check after the develop merge (round 2, 14/12, same hosts, servers via `binah-heavy binah-serve`, stopped after, tab closed; `binah_s0903_browser` migrated with this branch's merged migrations, explicit DATABASE_URL). BNH-1212-0009 set ready in the copy with 3 renewals and 3 locks. Seen:
  - Reader `/fr` and `/en` 390, blocked with no new code left: « Trop de codes faux ont été tapés : ce code est bloqué. » then « Vous avez déjà demandé 3 nouveaux codes… l’aide » (it first also said « Demandez-en un nouveau »: fixed, see Round 2 fixes); `OrderTimeline` Payée/Acceptée done, Prête current, Remise upcoming; no horizontal overflow.
  - Shop `/fr` 390: parcel timeline as a bar; « Remettre le colis » → boxes disabled, « Le client doit demander un nouveau code. », hint now names Binah Shelf.
  - Desk `/fr` 390: « Code bloqué après trop de codes faux, et le lecteur a déjà demandé ses 3 nouveaux codes : seule votre confirmation peut clore la remise. »; « Confirmer la remise » → AlertOverlay with « Motif »; confirmed → « Remise le 14 déc. à 18 h 21 · Remise confirmée par Binah Shelf », toast « Commande BNH-1212-0009 remise. ». In the copy: `HANDED_OVER`, `handedOverByAdmin`, one `ORDER_HANDED_OVER` notification row (SKIPPED by the sender: no WhatsApp consent for this reader in dev). Desk `/en` 1440: « Handed over on 14 Dec at 18:21 · Handover confirmed by Binah Shelf ».
  - Last timeline step « Remise confirmée par Binah Shelf » / « Handover confirmed by Binah Shelf », done: reader `/fr` and `/en` 1440, shop `/en` 1440 and `/fr` 390. A handover by the shop's code (-0007, reader `/fr` 390) keeps the plain « Remise ».
  - Console: only Next's font preload warnings; no error.

### Rollback Notes
- Browser re-check, review round 4 (14/12, agents' Chrome, host `e0903a.localhost`, servers via `binah-heavy binah-serve` then stopped, tab closed; API on `binah_s0903_browser`, migrated with an explicit DATABASE_URL to the merged migrations incl. 10-07's `admin_second_factor`; BNH-1112-0005 set ready, BNH-1112-0004 set ready with `test.admin` as buyer, in the copy only). Seen:
  - Desk `/fr` 1440 before the second factor: « Protégez le guichet », the QR code and « Code à 6 chiffres », no order data. Second factor proven in the copy (`Session.secondFactorAt`, as the e2e fixture does) → the order: « Prête · à retirer », shop, mode, book, total, ready since; no code.
  - « Confirmer la remise » at 1440: centred alertdialog; reason pasted with a zero-width space (46 code points) → « Remise le 14 déc. à 19 h 36 · Remise confirmée par Binah Shelf », toast « Commande BNH-1112-0005 remise. »; journal reason stored without it (45). Console: no error.
  - Desk `/en` 390, the admin's own order BNH-1112-0004: « Ready · to collect », « 13,500 FCFA »; no horizontal overflow (scroll width 390); « Confirm the handover » opens a bottom drawer (top 405 → bottom 844); confirmed → toast « You are this order’s buyer or shop: another admin confirms it. »; the order stays `READY_FOR_HANDOVER`. Console: only the 409 of that refusal.
