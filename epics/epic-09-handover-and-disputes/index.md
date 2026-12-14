# Epic 09 — Remise & litiges

## Intent

- Problem: once a shop marks a parcel « Prêt » (07-07), nothing records that the reader actually got the books. Rule R2 asks for a 4-digit code the reader gives at handover and the shop enters; rule A6 makes a payout depend on it; rule R3 keeps a dispute possible afterwards. Today the order stops at `READY_FOR_HANDOVER`, the reader cannot follow it past « Prête », and a reader whose book never came, or came damaged, has no way to say so. *(repo-observed: `OrderStatus` ends at `READY_FOR_HANDOVER` in `apps/api/prisma/schema.prisma`; `apps/api/src/orders/order-transitions.ts`; user-stated: `docs/product/business-rules.md` R2, R3, A6; `docs/product/dossier-technique.md` §8.2–8.4; `docs/roadmap.md` row 09)*
- Actors:
  - a reader, on a phone, receiving books by delivery or picking them up at the shop (07-08: only these two modes are shown);
  - the shop owner, who delivers himself or hands over at the counter, and enters the code;
  - the Binah Shelf owner, alone, who only steps in when reader and shop do not settle a dispute themselves.
- Success signal:
  1. Page 237 marks Aïcha's order « Prêt ». Aïcha's order page shows her code « 4 8 1 7 » and the timeline « Payée · Acceptée · Prête »; she gets « Votre commande est prête » on WhatsApp (simulated), without the code.
  2. At the counter she checks the books and says the code; the shop types it on its parcel page; the order reads « Remise le 16 déc. à 15 h 04 » on both sides.
  3. Two days later the spine is torn: Aïcha opens « Un souci avec cette commande ? », picks « Livre endommagé », adds a photo. The shop sees it, answers, they agree on WhatsApp (11-08), the shop marks it « Résolu » and Aïcha confirms.
  4. A dispute nobody settles in 3 days reaches the owner's guichet under « Litiges »; he records a decision with a reason; it is in the journal (D1). No money moves: refunds and payouts wait for epic 08.
  5. Works at 390 px and 1440 px, in `/fr` and `/en`.
- Appetite: 5 stories, plus 1 parked until epic 08.
- No-gos:
  - no money movement of any kind: no refund, no payout, no payout hold, no ledger entry (epic 08, Monday 15/12/2026 with the payment provider). A dispute's outcome is recorded, never executed;
  - no delivery network, courier accounts or courier app (the shop delivers itself, 07-08);
  - no in-app chat (owner, 12/12): reader and shop talk on WhatsApp (11-08);
  - no code bypass by the shop; no code sent by WhatsApp (assumption of 13/12);
  - no automatic order cancellation (it needs a refund: epic 08).
- Must not change:
  - 07-06 / 07-07's statuses and transitions up to `READY_FOR_HANDOVER`, and who may trigger them;
  - 11-08's rule: contact details only once the order is accepted;
  - the journal's append-only contract (`AuditService.record` in the change's transaction);
  - epic 11's notification preferences: « Suivi de commande sur WhatsApp » is honoured as stored by 11-03.
- Assumptions:
  - (feasibility, riskiest) a 4-digit code is safe enough when it is shown only to the buyer, checked server-side, and protected by a per-order attempt limit with lockout. Tested by 09-01 (attempts) and 09-03 (lockout, regeneration).
  - (value) most problems settle between reader and shop on WhatsApp; the owner sees only the rest. Tested in the pilot: count of escalated vs. resolved disputes on the guichet (09-05).
  - (usability) a shop enters the code in under 10 seconds on a phone at the counter. Tested by 09-01 at 390 px.

## Backbone

Backbone: the order is ready → the reader sees their code → the shop enters it → the order is handed over → the reader follows each step → something goes wrong → reader and shop settle it → the owner decides what they could not

```text
s1
├── s2
├── s3
└── s4
    └── s5

s6 (parked: after epic 08)
```

- **s1 is the walking skeleton**: `READY_FOR_HANDOVER` → code shown on the reader's order page → the shop types it on the parcel page → `POST /v1/seller/orders/{ref}/handover` → `HANDED_OVER` with `handedOverAt` and an audit line → both sides read « Remise ».
- s2, s3 and s4 run in parallel after s1:
  - s2 (timeline and WhatsApp follow-up) touches the order pages and `notifications/public`;
  - s3 (lost or refused code) touches the code module only and adds the owner's manual confirmation;
  - s4 (dispute) adds the `disputes` module.
- s5 (admin) needs s4's module, and epic 10's admin tab list (10-01).
- s6 is parked: the payout eligibility (A6), the payout hold during a dispute, and the refund after a decision belong with epic 08; it is merged into epic 08's plan on Monday.
- Migrations: s1 (`HANDED_OVER`, `handedOverAt`, `HandoverCodeAttempt`, `Order.handoverCodeGeneration`), s3 (lock columns), s4 (`Dispute`, `DisputeMessage` photos), s5 (decision columns). Each picks its timestamp when it starts.

## Boundaries

- allowed:
  - `apps/api/src/orders` gains the handover (code, attempts, `HANDED_OVER`) — it owns `Order` and its transitions; no new module for it.
  - `apps/api/src/disputes` (new, s4) → `identity/public`, `orders/public` (an order's parties, status, mode, `handedOverAt`), `listings/public` (photo uploads, as epic 11's request photo), `notifications/public`, `audit/public`, `common` (text guard, limits, cron lock), `prisma`, the generated client's `client` and `enums`, `packages/shared`.
  - `apps/api/src/admin` → `disputes/public` (the guichet's « Litiges », s5).
  - `orders` → `notifications/public` (s2's follow-up messages).
- writes: `Order.status`/`handedOverAt`/code columns and `HandoverCodeAttempt` only from `orders`; `Dispute`, `DisputeMessage` only from `disputes`; `AuditEntry` only from `audit`.
- forbidden: `disputes` → `orders` internals, `cart`, `inventory`, any money table; `orders` → `disputes`; `apps/web` deciding a code's validity, a dispute's window or who may act.
- enforced by dependency-cruiser: `disputes-boundaries`, `disputes-public-only` (s4); a spec that only `disputes` writes its tables and only `orders` writes the handover columns.
- account deletion: `disputes` registers an `AccountDeletionHooks` hook that keeps the dispute (a commercial record) and anonymises the author, as orders do.

approved by: Assumption (owner absent 13/12): approved as planned — same split as the other modules, `orders` keeps its statuses (plan question 9).

## Stories

1. [story-09-01-handover-code](story-09-01-handover-code/spec.md) — walking skeleton: when the parcel is ready the reader sees a 4-digit code; the shop types it at handover; the order becomes « Remise » on both sides, journaled *(STRICT)*
2. [story-09-02-order-tracking](story-09-02-order-tracking/story.md) — the order's timeline on both sides (Payée, Acceptée, Prête, Remise) for delivery and pickup, and « Suivi de commande sur WhatsApp » messages at each step, honouring the reader's preference *(STANDARD)*
3. [story-09-03-lost-or-refused-code](story-09-03-lost-or-refused-code/spec.md) — the reader gets a new code (the old one dies); too many wrong tries lock the code for a while; the owner can confirm a handover by hand with a reason when nothing else works *(STRICT)*
4. [story-09-04-open-a-dispute](story-09-04-open-a-dispute/spec.md) — « Un souci avec cette commande ? »: the reader opens a dispute (reason, text, up to 3 photos) in the window; the shop answers; either marks it resolved, the reader confirms; nothing about money *(STRICT)*
5. [story-09-05-disputes-for-the-owner](story-09-05-disputes-for-the-owner/story.md) — « Litiges » on the guichet: only disputes escalated by a party or unsettled after 3 days; the owner records a decision with a reason, journaled; the outcome waits for epic 08 to move money *(STRICT)*
6. [story-09-06-payout-and-refund-after-payment](story-09-06-payout-and-refund-after-payment/story.md) — **absorbed by epic 08 (14/12/2026)**: hold and release 08-04, payout 08-06, refund and debt 08-07 *(STRICT, parked)*

## Context Strategy

- Default execution mode: `STRICT` for s1, s3, s4, s5 (a secret code, an attempt limit, another party's order, personal photos, an admin decision); s2 `STANDARD`.
- Scout pre-step: s1 only (every reader and writer of `Order.status`, `order-transitions.ts`, 07-07's parcel page, 07-05's order page, 11-08's `contactOpen`).
- Patterns in the repo:
  - transitions: `apps/api/src/orders/order-transitions.ts` (+ spec), `seller-parcel.service.ts`, `orders-writes.spec.ts`;
  - an attempt limit with lockout and journal: `phone-verification` (code attempts, `PHONE_CODE_IP_LIMIT_*`), `common/throttler/per-user-limits.ts` (14-03);
  - a secret from env refused when missing in production: `payment.config.ts`, `common/phone-messages`;
  - photos: `listings/photo-uploads.*` (signed upload, cleanup), as epic 11's request photo;
  - text from a party: 14-02's `common/text-guard` (`@PlainText`);
  - jobs: `common/cron-lock` (14-04), `cron-lock-coverage.spec.ts`;
  - notifications: `notifications/public` `notify()` (epic 11), preferences (11-03), one template per kind and language;
  - admin: the guichet's tab list (10-01), `AlertOverlay` reason pattern (10-03, 10-04), the journal's `AUDIT_KINDS` (10-02).
- Boards: Suivi, Suivi-mobile; Vendeur-remise-mobile; Litige, Litige-mobile; Admin-litige, Admin-litige-mobile; Vendeur-reglages-numero-mobile (the shop number shown to the reader is 11-08's). Board content left out: any amount « remboursé », « versement », « bloqué » (epic 08); courier names (07-08).
- Bilingual: every text in `fr.json` and `en.json`, codes only from the API (12-02), 12-07 checks green; WhatsApp templates per language.
- Test database: the shared `binah_test` under `binah-heavy`; heavy operations through `heavy`.

## Human prerequisites

- `HANDOVER_CODE_SECRET` (s1): a random secret in each environment's API variables; development uses a fixed dev value; production refuses to start without it. Recorded as a `## Human to-do (before: deploy)` of 09-01.
- Meta templates « commande prête », « commande remise », « litige ouvert », « litige répondu », in French and English (s2, s4): added to epic 11's WhatsApp to-do. Everything is coded against the simulated sender.

## Dependencies on other epics

- Epic 07 (landed): statuses up to `READY_FOR_HANDOVER`, the parcel page (07-07), the order page (07-05), the two modes (07-08).
- Epic 11: `notifications/public`, preferences (11-03), 11-08's WhatsApp link (used as the way reader and shop talk in a dispute). Epic 11 runs before this epic (order: 12/14, 11-08, 15, 11, 10, 09, 13, then 15-04).
- Epic 10: the admin tab list (10-01), the journal (10-02) for s5. Epic 10 runs before this epic.
- Epic 08 (Monday): s6, and every money consequence of s4/s5.
- Story 16-03 (« Les plus demandés »): s1 adds `HANDED_OVER` to `SOLD_STATUSES` (`apps/api/src/orders/sold-statuses.ts`), so a handed-over order still counts as paid there and in `markPaid`.
- The FAQ answers of 10-01 about the code and disputes stop saying « bientôt » when s1 and s4 land (each updates its own `help.faq.*` keys).

## Decisions

The owner was away on 13/12/2026; each open question took the recommendation, to be reviewed on return (plan questions of 13/12, numbers in brackets). A different answer changes the story before it starts.

- Assumption (owner absent 13/12): dispute window 48 h after handover; « non remis » can be opened after 3 days accepted or ready without handover — a book is checked quickly, and a late dispute is hard to settle (q4).
- Assumption (owner absent 13/12): the owner sees only disputes escalated by a party (from 24 h) or unsettled after 3 days — most problems settle on WhatsApp (q5).
- Assumption (owner absent 13/12): the handover code is never sent on WhatsApp; the message links to the order page — a message can be read by someone else on the phone (q6).
- Assumption (owner absent 13/12): 5 tries per 15 min, blocked after 3 locks, 3 renewals per order, manual confirmation by the owner only, with a reason — at most 60 wrong codes per order (15 per code × 4 codes: the first and 3 renewals, 0.6 % of 10 000; story 09-03 Decisions), never a shop bypass (q7).
- Assumption (owner absent 13/12): 4 outcomes (reader, shop, shared, no action), recorded without money; refunds come with epic 08 (09-06 parked) (q8).

## Changes of 14/12/2026 (epic 08 planning)

- 09-04: refund reasons as a closed list with proportionate proof, window 24 h after handover (was 48 h), the shop's « Rembourser » (whole or chosen books) as an outcome, the shop's silence escalating after 48 h, light guards (epic 08 decision 12; `docs/plans/payment-mmgate.md` §10; rule R4).
- 09-05: decisions are refund outcomes (`REFUND_ALL`, `REFUND_ITEMS`, `NO_REFUND`) with `decidedAgainst`; more system escalations; both parties' counts shown.
- 09-06: absorbed by epic 08 (08-04, 08-06, 08-07).

## Readiness

ready — questions of 13/12/2026 taken as assumptions while the owner is away (see Decisions); s6 parked until epic 08.
