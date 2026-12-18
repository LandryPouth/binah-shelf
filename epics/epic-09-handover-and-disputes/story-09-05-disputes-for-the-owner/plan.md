# Plan — Story 09-05

## Implementation Context

Likely files:
- API: `apps/api/src/disputes/{dispute-decision,dispute-history}.ts` (+ specs), `owner-disputes.service.ts`, `owner-disputes.dto.ts`, `disputes/public` (`OwnerDisputes`, its DTOs), `disputes.service.ts` (the parties' view gains the decision), `apps/api/src/admin/disputes.controller.ts` (`@Roles('ADMIN')`), `admin.module.ts`; a migration `…_dispute_decisions` (+ rollback) and its migration test; `orders/dispute-facts.ts` (buyer's name, paid date, handover by hand); `admin/journal-kinds.ts` + `packages/shared/src/audit.ts` (`DISPUTE_DECIDED` → `orders`); error codes; the `DISPUTE_DECIDED` notification (kind, preference, Meta template, env var); OpenAPI regenerated; `apps/api/test/disputes-admin.e2e-spec.ts`.
- Web: `apps/web/app/[locale]/(admin)/admin/disputes/{page,[id]/page}.tsx`, `components/admin/disputes/*`, `lib/admin-disputes.ts`, `lib/admin-nav.ts` + `lib/navigation.ts` (tab « Litiges »), the desk's sentence, the parties' decision block (`components/disputes/*`), fr/en keys, `__tests__/admin-disputes.test.tsx`.

Execution mode: `STRICT` (an admin decision on another party's order, journaled). Scout: no.

Avoid: any money table, refunds, payouts (09-06, epic 08); `orders` internals beyond `orders/public`.

## Decisions

- What 09-04 already covers (on `develop` since PR #152), reused as is: the `disputes` module, the `ESCALATED` status, `escalatedBy` with « Système »; the hourly sweep `DisputeSweeps` under cron lock `DISPUTE_ESCALATION_SWEEP` (`escalationDue`: the shop silent 48 h, or still `OPEN`/`SHOP_ANSWERED` 3 days after the opening — the story's « open for 3 days » rule is there); `CODE_CONTESTED` and the 4th dispute in 90 days escalated at the opening; `DISPUTE_ESCALATED` journal lines; `outcome`/`refundItemIds`/`outcomeBy OWNER` columns; `DECIDED` in `DisputeStatus`; `withTheOwner` (parties cannot settle once escalated). The cron lock coverage already lists the sweep: no new job, so `cron-lock-coverage.spec.ts` needs no change; AC3 and AC6 are proven again from the owner's side in the new e2e.
- What 09-05 adds: the owner's list, detail and decision (`OwnerDisputes` in `disputes`, exported through `disputes/public`; `admin/disputes.controller.ts` only maps routes), the decision columns, the `DECIDED` thread entry, the `DISPUTE_DECIDED` journal line and notification, the « Litiges » tab, the decision on the parties' pages, the desk sentence.
- Migration `20261218200000_dispute_decisions`: enum `DisputeDecidedAgainst (SHOP, READER, NONE)`; `Dispute.decidedAt`, `decidedById` (FK `User`, `ON DELETE SET NULL`: the decision outlives the admin's account), `decisionReason`, `decidedAgainst`; CHECK `Dispute_decision_whole`: `DECIDED` ⇔ `decidedAt`, `decisionReason`, `decidedAgainst` all set, and then `outcomeBy = 'OWNER'`, `decidedAt = resolvedAt`; CHECK `Dispute_decision_reason_range` (10–500 code points). Index `(status, escalatedAt)` for the queue. A second migration `20261218200100_dispute_decided_kinds` adds `DECIDED` to `DisputeEntryKind` and `DISPUTE_DECIDED` to `NotificationKind` (`ADD VALUE IF NOT EXISTS`; an enum value added in a transaction is not usable in it — 09-02/09-04's pattern). Rollbacks for both, lossy and said so: the `DECIDED` thread entries and the `DISPUTE_DECIDED` outbox rows go (09-04's Prisma client does not know those enum values); the decided disputes keep `DECIDED` with their `outcome`, which 09-04's code reads as closed; the decision columns and their type go.
- The reason stays on the `Dispute` row (`decisionReason`), not in the `DECIDED` entry's `text`: 09-04's CHECK `DisputeMessage_text_kind` keeps text for what parties write. The parties' DTO gains `decisionReason` and `decidedAt`; never `decidedAgainst` nor `decidedById`.
- Rules in a pure function `dispute-decision.ts` (`decisionOf`), TDD: `REFUND_ALL` → every order line; `REFUND_ITEMS` → 09-04's `refundOf` (every line is `REFUND_ALL`; else lines among the dispute's, no duplicate); `NO_REFUND` → no line, `itemIds` must be empty; `decidedAgainst` coherent with the outcome (refund: `SHOP` | `NONE`; no refund: `READER` | `NONE`). Anything else → null → 400 `DISPUTE_DECISION_INVALID`.
- Assumption (owner absent): a refund may be decided against no one (`NONE`: a parcel lost on the way, nobody at fault), and « Pas de remboursement » is against the reader (« en faveur de la boutique ») or no one (« sans suite »); a refund against the reader, or no refund against the shop, is refused as incoherent. 08-08's trust option and epic 18 read only `SHOP`/`READER`.
- Assumption (owner absent): the owner decides only `ESCALATED` disputes (409 `DISPUTE_NOT_ESCALATED` otherwise): what the parties are still settling stays theirs, as the epic's assumption q5 says. A dispute stuck between them reaches him within 3 days by the sweep.
- Assumption (owner absent): an admin never decides a dispute on an order they bought or whose shop they own (409 `OWN_ORDER`, 09-03's rule for the handover by hand).
- Assumption (owner absent): the reason is 10–500 characters, tidied to one paragraph, no hidden character; it is shown to both parties as written (the owner writes for them); the 14-02 contact guard is not applied to the owner (as 09-03's handover reason).
- Assumption (owner absent): one notification kind `DISPUTE_DECIDED` to both parties, preference « Suivi de commande » (`ORDER_TRACKING`, as 09-04), parameters `ref`, `link` (the reader's order page, or the shop's parcel page, by recipient): a tenth Meta template `dispute_decided`, so `WHATSAPP_TEMPLATE_DISPUTE_DECIDED` joins the all-or-none group (ten or none) in `env.ts`, `.env.example`, `docs/deployment.md`, the e2e config and 13-01's Human to-do.
- Assumption (owner absent): the counts are over the 12 months before now, by `openedAt`: reader = disputes they opened, refunded (`outcome` REFUND_*), decided against them (`decidedAgainst READER`); shop = disputes on its orders, refunded, decided against it (`SHOP`). The dispute on screen counts too (it is in the 12 months). Numbers only.
- Assumption (owner absent): « Litiges » lists the escalated disputes only, oldest escalation first, at most 200 (the guichet's other queues' cap); no archive of decided ones (the journal line links to the order; the detail page by id stays readable after the decision).
- Assumption (owner absent): no per-account limit on the decision route: `@Roles('ADMIN')` with the second factor, one decision per dispute by the row lock.
- Assumption (owner absent), review 09-05 round 1: the decision form starts with no outcome and no side chosen (a final verdict is never the radio left as it was); « En faveur de » appears once an outcome is chosen, and the confirmation restates « <outcome> (N livres) · <side> ». The side labels stay neutral, « En faveur de : Du lecteur / De la boutique / Sans suite », rather than the spec's first « faute de la boutique / sans faute » (the UX rule « neutral, never accusing »); spec.md UX aligned.
- Review 09-05 round 1: a migration applied again after its rollback gives a kept DECIDED row a whole decision (against `NONE`, reason pointing to the journal) before adding `Dispute_decision_whole`, now a validated CHECK (no `NOT VALID`).
- AC5 says « 403 » for a reader or a shop; since 10-07 the guichet answers **404 `NOT_FOUND`** to anyone but a confirmed admin (signed out included) and 403 `SECOND_FACTOR_REQUIRED` to an admin without the factor. The admin routes inherit that stricter rule; the e2e asserts 404 `NOT_FOUND` for reader, shop and signed out, and 403 for the admin without the factor. Not a weaker test: the route hides itself rather than saying it exists.
- `OwnerDisputesModule` is controller-free (09-03's `OwnerHandoverModule` pattern): `roles-coverage.spec.ts` counts every module imported by `AdminModule` as the admin space, so importing `DisputesModule` (the parties' routes) or `NotificationsModule` there fails rule C3. `DisputesModule` imports `OwnerDisputesModule` and registers the `DISPUTE_DECIDED` notification hook (`onDecided`) and its renderer at init.
- The decision's numbers (outcomes, coherent sides, 10–500) live in `packages/shared` (`DISPUTE_DECISION_RULES`) for the web; `dispute-decision.spec.ts` checks the API's table equals it.
- The owner's page shows the order's status with its own words (`adminDisputes.detail.status`): `orders.statuses` splits « prête » by mode, and the owner DTO carries no mode.
- Web: the tab « Litiges » sits after « Commandes »; the desk sentence counts the queue through `GET /v1/admin/disputes` (`total`). The decision form confirms in an `AlertOverlay` (10-03's reason pattern) before `POST`.

## Security Questions (for the STRICT review)

- Can a reader or a shop reach any admin dispute route (list, detail, decision), or an admin without the second factor?
- Can the owner decide twice, decide a dispute still between the parties, refund a book outside the dispute, or decide on their own order?
- Does the parties' view leak `decidedAgainst`, the admin's identity, or the other party's counts?
- Does any notification carry the reason?
- Is anything written to a money table, or the order's status changed?

## Test Plan

- Unit: `dispute-decision.spec.ts` (outcomes, coherence, lines), `dispute-history.spec.ts` if any logic beyond SQL; `journal-kinds.spec.ts` (shared copy equal), `preference-kind.spec.ts`, `whatsapp-messages.spec.ts`, `env.spec.ts` (ten templates), env-list test.
- e2e (`binah-heavy`, private DB): `test/disputes-admin.e2e-spec.ts` — one test per criterion, plus the refusals of requirement 6 and the parties' view of a decision; `test/migrations/dispute-decisions.e2e-spec.ts` (CHECKs, rollbacks, re-apply).
- Web: `__tests__/admin-disputes.test.tsx` (list rows, the decision form's choices and its disabled states), the parties' decision block in `__tests__/disputes.test.tsx`.
- Browser: « Litiges » and a dispute at 390/1440, fr/en, via `binah-heavy binah-serve` on a private clone.

## Acceptance Traceability

1. apps/api/test/disputes-admin.e2e-spec.ts::AC1: « Litiges » lists a dispute escalated by the reader and one open for 4 days (escalated by « Système », journaled), not one the parties resolved
2. apps/api/test/disputes-admin.e2e-spec.ts::AC2: « Rembourser ces livres » on 1 book of 3: DECIDED, REFUND_ITEMS, decidedAgainst SHOP, one DISPUTE_DECIDED line with before/after and the reason, both parties see it and are told, no money moves (+ `::review 09-05 round 1: a suspended shop is not told of the decision, nor a reader whose account is gone…`)
3. apps/api/test/disputes-admin.e2e-spec.ts::AC3: a dispute the shop left unanswered 48 h: the job escalates it by « Système », journaled, and it is listed
4. apps/api/test/disputes-admin.e2e-spec.ts::AC4: a decided dispute decided again: 409 DISPUTE_ALREADY_DECIDED, nothing written; and the other refusals of a decision
5. apps/api/test/disputes-admin.e2e-spec.ts::AC5: a reader or a shop on the admin dispute routes is refused (the guichet answers 404 NOT_FOUND to anyone but a confirmed admin, story 10-07); nothing changes
6. apps/api/test/disputes-admin.e2e-spec.ts::AC6: two instances start the escalation job at once: one runs, each dispute is escalated once
7. apps/web/__tests__/admin-disputes.test.tsx::lists the escalated disputes: who sent it, the ref and shop, the reason, the last thing said, « Ouvrir » (plus the browser check at 390/1440 px, fr/en, recorded in tasks.md)

## Commands

```
pnpm --dir apps/api exec vitest run src/disputes src/admin src/common/config src/notifications src/common/phone-messages
binah-heavy … vitest run -c vitest.config.e2e.ts test/disputes-admin.e2e-spec.ts test/migrations/dispute-decisions.e2e-spec.ts
pnpm --dir apps/web exec vitest run __tests__/admin-disputes.test.tsx __tests__/disputes.test.tsx
pnpm typecheck (api, web, openapi-client), lint
```

## Rollback

Revert the merge, then run `prisma/rollbacks/20261218200100_dispute_decided_kinds.down.sql` before the reverted code starts and `20261218200000_dispute_decisions.down.sql` once it is up (runbooks in the files). Decided disputes keep their `DECIDED` status and outcome.

## Review findings

### Round 1 — PASS (fresh reviewer, security / bypass) — 0 P1, 2 P2, 4 P3

- [x] P2 apps/web/components/admin/disputes/owner-dispute.tsx:194 — the form starts on REFUND_ALL + « Du lecteur » and the confirm step never restates the choice: a forgotten radio records a final REFUND_ALL of every book against the shop — fix: no default outcome nor side, submit refused until both are chosen; `adminDisputes.decision.confirm.description` restates outcome, book count and side (fr/en); web tests for both.
- [x] P2 apps/api/src/disputes/owner-disputes.service.ts:162 — a SUSPENDED shop's owner is still told DISPUTE_DECIDED, against the spec edge case (« suspended or without owner: no one on the shop side is told ») — fix: select `store.status` in `disputeOrderById` (orders/dispute-facts.ts) and skip the shop side when SUSPENDED; e2e test.
- [x] P3 owner-disputes.service.ts (decide) — a deleted reader is still queued DISPUTE_DECIDED (spec: only the shop is told) — fix: skip the buyer when `dispute.openedById` is null; test.
- [x] P3 migrations 20261218200000_dispute_decisions(.down).sql — CHECK `Dispute_decision_whole` NOT VALID: after a rollback + re-apply, DECIDED rows lacking decidedAt make every UPDATE fail (e.g. `forgetAccount`'s updateMany) — fix: the down script moves DECIDED rows back to a state the CHECK accepts (or the up backfills then VALIDATE CONSTRAINT); migration test; runbook note.
- [x] P3 tasks.md — still says « admin access (403) » while non-admins get 404 (10-07 gate, decided in plan.md) — fix: align the wording.
- [x] P3 UI side labels « En faveur de : Du lecteur / De la boutique / Sans suite » differ from the spec's « faute de la boutique / sans faute » — fix: align spec and UI (copy decision recorded in Decisions as `Assumption (owner absent)`).

### Round 2 — PASS (fresh reviewer, tests / spec) — 0 P1, 4 P2, 9 P3 — STRICT met (2 consecutive PASS); fix then close, no further full review

- [x] P2 prisma/migrations/20261218200000_dispute_decisions/migration.sql:35 — `Dispute_decision_whole` passes a DECIDED row with `outcomeBy`/`outcome` NULL (CHECK NULL = accepted) — fix: `COALESCE("outcomeBy" = 'OWNER', false) AND "outcome" IS NOT NULL AND …`; migration test rows with outcomeBy NULL and outcome NULL. — fixed: COALESCE(... , false) with `outcome IS NOT NULL`; the backfill also gives a kept row an outcome (NO_REFUND when none); migration test rows (outcomeBy+outcome NULL; decidedAt NULL with resolvedAt set) rejected by `Dispute_decision_whole` only.
- [x] P2 test/disputes-admin.e2e-spec.ts:252 — one test both suspends the shop and deletes the reader (told = 0): the edge cases are not proven apart — fix: separate tests asserting exact recipients (reader deleted → [shopOwner]; shop suspended → [reader]; shop without owner → [reader]). — fixed: three e2e tests (reader gone → [shop owner]; shop suspended → [reader]; shop without owner → [reader]) asserting the exact recipients.
- [x] P2 apps/web/components/admin/journal/journal-list.tsx:163 — a decided dispute is unreachable from the guichet (spec/plan say via its journal line) — fix: link `DISPUTE_*` journal lines to `/admin/disputes/{after.disputeId}` (and/or the admin order page); web test. — fixed: `JournalSubjectDto.disputeId` (order lines whose before/after names a dispute id), linked to `/admin/disputes/{id}` (`journal.openDispute`, fr/en); presenter spec + web test.
- [x] P2 owner-disputes.service.ts:174 (`decidedMessage`) — untested — fix: test it for reader and shop owner in fr and en: `[ref, link]` with each party's own page, never the reason. — fixed: AC2 e2e renders it for the reader and the shop owner in fr and en: `[ref, /{lang}/orders/{ref}]`, `[ref, /{lang}/seller/orders/{ref}]`, never the reason.
- [x] P3 requirement 3 detail view untested: listing photo beside the reader's photos, « par Binah Shelf » for a hand-confirmed handover, « prête » link, « Compte supprimé », counts 0 after deletion — fix: web/e2e fixtures and assertions. — fixed: e2e (listing photo, handedOverByAdmin, readerName null and reader counts 0 after forgetAccount) + web tests (listing photo beside the reader photo, « confirmée par Binah Shelf », « Compte supprimé », « Ouvrir dans Commandes » when READY_FOR_HANDOVER).
- [x] P3 requirement 1: « oldest escalation first » order not asserted (AC1 uses arrayContaining); 140-char excerpt cut (owner-disputes.service.ts:99) untested — fix: assert order and cut. — fixed: AC1 asserts oldest escalation first and the 140-character cut of a long message sent after the escalation.
- [x] P3 requirement 9: desk sentence « N litiges à trancher » linking to « Litiges » (admin/page.tsx:65) untested — fix: web test. — fixed: admin-desk web tests (link « 3 litiges à trancher. » → /admin/disputes; none: no sentence).
- [x] P3 requirement 6: `OWN_ORDER` for an admin owning the shop untested; `DISPUTE_NOT_ESCALATED` on a RESOLVED dispute untested — fix: e2e cases. — fixed: e2e OWN_ORDER for an admin owning the shop; DISPUTE_NOT_ESCALATED on a RESOLVED dispute.
- [x] P3 disputes-admin.e2e-spec.ts:247 — the race test checks [200, 409] but not the code `DISPUTE_ALREADY_DECIDED` — fix: assert the code. — fixed: the 409 answer asserts `DISPUTE_ALREADY_DECIDED`.
- [x] P3 test/migrations/dispute-decisions.e2e-spec.ts:110 — regex also matches 09-04's `Dispute_closed_dated` — fix: a case only the new check rejects (decidedAt NULL, resolvedAt set) asserting `Dispute_decision_whole`. — fixed: see the first finding (the decidedAt-NULL, resolvedAt-set case).
- [x] P3 story.md Rollback Notes « Revert; the new columns are nullable » contradicts the ordered runbooks in prisma/rollbacks/ — fix: align. — fixed: story.md Rollback Notes give the two runbooks in order.
- [x] P3 owner-dispute.tsx:197 — « Rembourser ces livres » with every order line ticked confirms « ces livres (N) » while the API stores REFUND_ALL — fix: restate as « Rembourser toute la commande » when every line is ticked (or start unticked); web test. — fixed: every order line ticked is confirmed as « Rembourser toute la commande (N livres) »; web test (and back to « ces livres » once one is unticked).
- [x] P3 getOwnerDisputes fetches up to 200 rows for the desk count — fix: a count query. — fixed: `GET /v1/admin/disputes/count` (`{ total }`, a count query) read by the desk; e2e + web test.
