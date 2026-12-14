# Story 09-02 — Suivre sa commande

## Status: in-progress

Mode: **STANDARD** (reads and messages on existing statuses; no new rule). Scout: no. Starts once **09-01** has landed (it adds `HANDED_OVER`).

The reader's order page and the shop's parcel page show the order's timeline (board Suivi): « Payée · Acceptée · Prête · Remise », each with its date and time in Africa/Douala, for delivery and pickup alike (07-08's two modes; the wording follows the mode: « Prête à être livrée » / « Prête au retrait »). The current step is marked, later ones are muted; a cancelled or expired order shows its end instead. At each step the reader gets a WhatsApp message through `notifications/public` (epic 11) **only** if « Suivi de commande sur WhatsApp » (11-03) is on: `ORDER_ACCEPTED`, `ORDER_READY`, `ORDER_HANDED_OVER`, one template per kind and language (the reader's `User.locale`). A message never carries the handover code (Assumption (owner absent 13/12), plan question 6); it says « votre code est dans l'application » and links to the order page. 11-07's « En route » tile reads the same step names.

Files: `apps/api/src/orders/order-timeline.ts` (+ spec: the steps from the status history), the reader and seller order DTOs (`timeline`), `orders.service.ts` / `seller-parcel.service.ts` (calls to `notify()` after commit, on 07-06's accept, 07-07's ready and 09-01's handover), `apps/web/components/orders/order-timeline.tsx` (+ test), `apps/web/messages/{fr,en}.json` (`orderTimeline.*`), the outbox kinds in `notifications`, `apps/api/test/order-tracking.e2e-spec.ts`.
Anchors: `notify(`, `NotificationPreference`, `ORDER_STATUS` labels in `packages/shared/src/orders.ts`, 12-08's handover facts.
Avoid: the transitions themselves (`order-transitions.ts`), the code (09-01), money.

WhatsApp contact (from 09-01's review): 11-08's « Écrire à la boutique » closes at `HANDED_OVER`. Decide whether the timeline keeps it after the handover.

Status history: the dates come from columns the order already has or gains here (`paidAt`, `acceptedAt`, `readyAt`, `handedOverAt`); if one is missing on old orders, the step shows without a time. No event table.

## Acceptance Criteria

- [ ] Given an order accepted then ready, When the reader opens it, Then the timeline reads « Payée · Acceptée · Prête » with times, « Remise » muted; the same on the shop's parcel page.
- [ ] Given a pickup order and a delivery order, When ready, Then the step reads « Prête au retrait » and « Prête à être livrée » respectively (fr) and their English keys in `/en`.
- [ ] Given « Suivi de commande sur WhatsApp » on and a verified number, When the shop marks the order ready, Then one `ORDER_READY` outbox row is `SENT` in the reader's language, and its parameters hold no code; Given the preference off, Then the row is `SKIPPED` with its reason and nothing is sent.
- [ ] Given a send failure, When the shop marks ready, Then the transition still succeeds and the row is `FAILED · PROVIDER_ERROR`.
- [ ] Given a cancelled or expired order, When opened, Then the timeline shows its end and no later step.
- [ ] Given both pages at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then they match board Suivi / Suivi-mobile with shadcn components only.

## Decisions

- **One rule, in the API.** `orderTimeline` (`apps/api/src/orders/order-timeline.ts`) builds the four steps from the order's own columns (`paidAt`, `acceptedAt`, `readyAt`, `handedOverAt`): a reached step is `done` with its moment, the step the order stands at is `current`, later ones are `upcoming` with no moment; a handed-over order has every step `done` and none `current` (it is closed). A cancelled or expired order was never paid (07-02, 07-05): it gets `end` (its status and the history line's moment) and no step. Both DTOs carry the same `timeline`; the web only words it. No column was added: they all exist since 07-06/07-07/09-01.
- **The reader's page:** « Où en est la commande » (board Suivi's `.tl`, vertical at 390 and 1440 px) sits at the top of the left column and replaces 07-05's « Suivi » history list in the summary (the board has no second list). While the order awaits payment nothing is drawn: the page already says how long the books are held. The 07-05 tests that read the history now read the timeline (pending: none; expired: its end with its time).
- **The shop's parcel page** keeps 07-07's four-column bar (board Vendeur-commande), now drawn by the same `OrderTimeline` (`layout="bar"`) from the API's timeline: the same words as the reader's (« Prête au retrait », « Remise ») in place of « À préparer » / « Remise · code », and `current` is where the order stands (07-07's « maintenant » marked the shop's next task). `parcelSteps` and the `sellerParcel.steps|stepState|progress` and `orders.history` messages are removed.
- **Messages.** `OrderTracking` (`orders/order-tracking.ts`) queues `ORDER_ACCEPTED` / `ORDER_READY` / `ORDER_HANDED_OVER` for the order's buyer in the transaction that moves the order, only on a real transition (a repeated « Accepter », « Colis prêt » or right code queues nothing), and `deliver()`s it after the commit without awaiting it: the outbox records SKIPPED (`KIND_OFF`, consent, opt-out…) or FAILED · PROVIDER_ERROR, the order never waits for WhatsApp. All three follow `ORDER_TRACKING`. Parameters: the shop's name as the order froze it, the ref, for `ORDER_READY` the mode's ready words in the reader's language, and the order page's link (`webLink`, `/fr|en/orders/<ref>`); never the code nor an address. The template texts (« Votre code est dans l'application ») are in `meta-constants.ts` for the Meta submission (Human to-do).
- **Migration** `20261214220000_order_tracking_notifications`: three `NotificationKind` values, `ADD VALUE IF NOT EXISTS` (idempotent); rollback `prisma/rollbacks/20261214220000_order_tracking_notifications.down.sql` deletes the order tracking outbox rows and the migration row (enum labels stay, as 11-06's).
- **Review round 1 fixes.** Template texts written with numbered placeholders in the parameter order the API sends (link included as the last body parameter); `order_handed_over` no longer promises a dispute flow before 09-04. Each step carries a visually hidden state word (« étape faite / en cours / à venir »), so a done step without a time is not heard as upcoming. `.env.example` lists the seven message templates.
- **Boundaries:** `orders` may now import `notifications/public` (dependency-cruiser `orders-boundaries`); `test/order-tracking.e2e-spec.ts` may import `common/phone-messages` to swap in a failing sender (as the 11-0x notification e2e do).
- **Assumption (owner absent) — « Écrire à la boutique » after `HANDED_OVER`:** it stays closed (`contactOpen` unchanged: `ACCEPTED`, `READY_FOR_HANDOVER`). The owner's 12/12 decision opens the two numbers from the acceptance to serve the handover; once the books are handed over, a problem goes through 09-04's dispute (48 h window), in the app and traced, not a private chat. Recommended answer; a different one is a one-line change in `contact.ts`.
- 11-07's « En route » tile is not on develop yet: when it lands it reads `orderTimeline.steps.*` (the same step names).

## Acceptance Traceability

1. Accepted then ready, both pages — `apps/api/test/order-tracking.e2e-spec.ts::an accepted then ready order: both pages read « Payée · Acceptée · Prête » with their moments, « Remise » upcoming`; `apps/web/__tests__/order-timeline.test.tsx::an accepted then ready order: « Payée · Acceptée · Prête » with their day and time in Douala, the ready step current, « Remise » muted with no time`; `apps/web/__tests__/seller-parcel.test.tsx::the timeline (story 09-02): the order's steps as the API sends them, the current one marked; English too`; `apps/api/src/orders/order-timeline.spec.ts::a ready order: paid and accepted done with their moments, ready current, handed over upcoming with no moment`
2. Pickup / delivery ready words, fr and en — `apps/web/__tests__/order-timeline.test.tsx::the ready step follows the mode, in French and in English`; `apps/api/test/order-tracking.e2e-spec.ts::a delivery order is « prête à être livrée » in French`
3. ORDER_READY SENT in the reader's language without the code; preference off SKIPPED — `apps/api/test/order-tracking.e2e-spec.ts::tracking on and a verified number: each step is SENT once, in the reader’s language, never with the code`; `apps/api/test/order-tracking.e2e-spec.ts::tracking off: the step still moves, its row is SKIPPED with KIND_OFF and nothing is sent`; `apps/api/src/notifications/preference-kind.spec.ts::every order step follows « Suivi de commande sur WhatsApp » (story 09-02)`
4. Send failure — `apps/api/test/order-tracking.e2e-spec.ts::a provider failure: the transition still succeeds, the row is FAILED · PROVIDER_ERROR`
5. Cancelled / expired — `apps/api/test/order-tracking.e2e-spec.ts::a %s order shows its end and no step`; `apps/api/src/orders/order-timeline.spec.ts::a %s order shows its end and no step after it`; `apps/web/__tests__/order-timeline.test.tsx::a %s order shows its end and no step`
6. 390/1440, fr/en, board Suivi / Suivi-mobile, shadcn only — proof outside verify: browser check via `binah-heavy binah-serve` on a `binah_s0902_browser` copy, cdt, existing test account — reader order BNH-1212-0008 (fr 1440/390, en 1440) shows the vertical timeline Payée → Acceptée → Prête au retrait (current) → Remise with Douala times; parcel page (fr 1440, en 390) shows the same steps as the 4-column bar; no console error; ended orders proven by `order-timeline.test.tsx` and `order-tracking.e2e-spec.ts` only

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Human to-do

- [ ] (before: deploy) Meta templates `order_accepted`, `order_ready`, `order_handed_over` in French and English, approved by Meta (with epic 11's templates), using the texts with numbered placeholders in `apps/api/src/common/phone-messages/meta-constants.ts` (parameters: shop, ref, [ready words,] link).
- [ ] (before: deploy) On Render, set `WHATSAPP_TEMPLATE_ORDER_ACCEPTED`, `WHATSAPP_TEMPLATE_ORDER_READY` and `WHATSAPP_TEMPLATE_ORDER_HANDED_OVER` in the same change as epic 11's four `WHATSAPP_TEMPLATE_*`: all seven or none, otherwise the API refuses to start (« WhatsApp messages are half configured »). List in `apps/api/.env.example`.

## Result

The buyer's order page and the seller's parcel page now share one timeline (`orderTimeline` in the API, `OrderTimeline` in the web). Accept, ready and handover each queue one WhatsApp notification (`ORDER_ACCEPTED`, `ORDER_READY`, `ORDER_HANDED_OVER`) under the reader's « Suivi de commande » preference, delivered after the commit; never the handover code. Migration `20261214220000_order_tracking_notifications` adds the three enum values (idempotent, rollback file in `prisma/rollbacks/`).

Risks for the reviewer: the order page's history list is replaced by the timeline; the link parameter may need a URL button when the Meta templates are written; delivery is not awaited by the transition (by design, as in 11-01).

### Rollback Notes

- Revert the commits, then run `prisma/rollbacks/20261214220000_order_tracking_notifications.down.sql` (deletes the three kinds' Notification rows and the migration row; Postgres keeps the enum values, which are harmless).

## Review findings

### Round 1 — PASS (security/spec) — 0 P1
- [x] P2 apps/api/src/common/phone-messages/meta-constants.ts:29-34 — proposed template texts have fewer placeholders than the parameters sent (shop, ref, link, + ready words) — fix: numbered placeholders {{1}}…{{3}}/{{4}} including the link (as 11-06), or link as URL button; settle before submitting to Meta
- [x] P2 story.md Human to-do — the 3 new env vars (WHATSAPP_TEMPLATE_ORDER_ACCEPTED/_READY/_HANDED_OVER) are not named; half-configured templates stop the API at boot (phone-messages.module.ts:56-64) — fix: name them in the to-do, set together with epic 11's; add commented entries (all 7) to apps/api/.env.example
- [x] P3 apps/web/__tests__/order-timeline-fixture.ts — fixture re-implements orderTimeline — fix: comment pointing to order-timeline.spec.ts as the rule's source of truth
- [x] P3 apps/web/components/orders/order-timeline.tsx — done-without-time vs upcoming differ only by colour/weight for screen readers — fix: visually hidden state word (i18n fr/en) + test
- [x] P3 meta-constants.ts order_handed_over text — « Dites-le dans l'application » points to disputes (09-04) not landed — fix: reword without promising the dispute flow
