# Plan — Story 11-01

## Implementation Context

Likely files:
- `apps/api/prisma/schema.prisma` + a migration (`BookRequest`, `RequestAnswer`, `Notification`, enums) and its rollback file;
- `apps/api/src/common/phone-messages/{whatsapp-message-sender,dev-whatsapp-message-sender,whatsapp-cloud-message-sender}.ts`, `phone-messages.module.ts` (a second factory), `meta-constants.ts` (template variables);
- `apps/api/src/notifications/{notifications.module,notifications.service,notification-sweep.service}.ts`, `notifications/public/index.ts`;
- `apps/api/src/requests/{requests.module,reader-requests.controller,reader-requests.service,seller-requests.controller,seller-requests.service,requests.dto,request-rules}.ts`, `requests/public/index.ts`;
- `packages/shared/src/requests.ts` (title bounds, price bounds) with its equality spec;
- `apps/api/test/requests.e2e-spec.ts`, `apps/api/test/notifications.e2e-spec.ts`, `apps/api/src/requests/request-writes.spec.ts`, `apps/api/src/notifications/notification-writes.spec.ts`;
- `.dependency-cruiser.cjs`;
- `apps/web/app/(reader)/requests/page.tsx`, `apps/web/app/(seller)/seller/requests/page.tsx`, `apps/web/components/requests/*`, `apps/web/lib/requests.ts`, `apps/web/messages/fr.json` (`requests`, `sellerRequests`), seller navigation item « Demandes »;
- the dev seed;
- regenerated OpenAPI files.

Search anchors: `createPhoneCodeSender`, `DevPhoneCodeSender`, `WHATSAPP_VARIABLES`, `VerifiedPhones`, `ownApprovedShop`, `AccountDeletionHooks`, `shelf.e2e-spec.ts`, `stock-hold-sweep.service.ts`.

Execution mode: `STRICT` (two new modules, a migration, shop-scoped writes, a reader's number sent to a third party). Scout pre-step: `yes`.

Avoid: `phone-verification/whatsapp-webhook/*` (story 11-02); `apps/web/components/account/*` (11-03); the home (11-07).

Validation focus: the shop sees only its city and never the reader; one answer per shop; the notification never blocks or rolls back the answer; sender selection by environment.

## Technical Notes

- **The outbox row is written in the answer's transaction**, and sent after commit. The `QUEUED` sweep covers a crash. The update `QUEUED → SENT | SKIPPED | FAILED` is conditional, so a send happens once.
- **No phone number and no message text in `Notification`**: they are rebuilt from `refType` / `refId` at send time. The outbox stays free of copies of personal data.
- **The verified number** is the one epic 03 already keeps (`PhoneVerification.verifiedAt`), read through `phone-verification/public`. 11-03 adds consent per kind on top.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decisions 1, 3 and 7 (recommendations).
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual. If `apps/web/messages/en.json` does not exist, this story creates it with this epic's keys only; switching the app's English locale on is outside this epic.
- **The webhook stays where it is in this story.** Nothing here reads inbound messages or statuses (owner decision 8, recommended answer). If the owner picks the alternative, this story waits for 11-02.
- **One WhatsApp port for every kind of message**, next to `PhoneCodeSender`, rather than a second Meta client: the same variables, one place that knows Meta.
- **Assumption (owner absent, 13/12/2026)**: the message sender's factory. No message template set: the dev sender in development and tests, `NOT_CONFIGURED` in production (each send `SKIPPED · NOT_CONFIGURED`, one warning at start). Some templates set, or templates without the connection: the API refuses to start, naming the missing variables. All set: the Cloud API sender.
- **Assumption (owner absent)**: a skip reason `REF_GONE` is added to the spec's list: the answer (or its request) was deleted between the queueing and the send (an account deleted meanwhile). The row is settled `SKIPPED`, nothing is sent.
- **Assumption (owner absent)**: the template `request_answered` takes three parameters, in this order: the shop's name, the price written in the reader's language (`5 500 F` / `5,500 FCFA`), the title.
- **Assumption (owner absent)**: the send runs after the answer's commit and is not awaited by the route (the shop gets its 201 at once); the sweep (every minute, under `withCronLock(NOTIFICATION_SWEEP)`) sends a row left `QUEUED` for over a minute. ~~Each delivery takes its row with `FOR UPDATE SKIP LOCKED` during the call to Meta.~~ Replaced in review round 1 (P1: the lock held a pooled connection while the reads needed a second one, and a timed-out transaction still sent): a delivery claims its row by one conditional update `QUEUED → SENDING` (`claimedAt`, `attempts + 1`), reads and sends outside any transaction, and settles only its own claim (`status = SENDING AND claimedAt = <its claim>`).
- **Assumption (owner absent)**: a claim older than 10 minutes (`SENDING_GRACE_MS`) is taken again by the sweep: only a crash between the claim and the settle leaves one, so that one case may send twice (at least once, accepted; Meta's own timeout is 10 s). A row whose sending throws before any outcome (a read, the renderer) goes back to `QUEUED`; after 5 claims (`MAX_ATTEMPTS`) it ends `FAILED · TOO_MANY_ATTEMPTS`, so it never blocks the sweep's oldest-first batch.
- **Assumption (owner absent)**: `latestOf` returns no number when another account verified the same number after this one (recycled or shared number): the message would reach them. The renderer returns null (`REF_GONE`) when the shop is no longer approved, as « Mes demandes » hides its answer then.
- **Review round 1 found by its own new test**: `Notification_reason_with_status` let `SKIPPED` / `FAILED` through with a NULL reason (`NULL IN (…)` is NULL, which a CHECK accepts); fixed with `skipReason IS NOT NULL`. The private DB `binah9_test` got the migration's new statements by hand and its `_prisma_migrations` checksum set to the file's sha256 (no other database has this unmerged migration).
- **Assumption (owner absent)**: a reader's account deletion deletes their requests *with* the shops' answers (the spec: « no reader data remains »), rather than the index's « answers stay ».
- **Assumption (owner absent)**: « Mes demandes » shows only answers of shops still approved; a shop suspended since its answer disappears from it.
- **Assumption (owner absent)**: the cap of 10 open requests per reader is left to 11-04 (the per-account rate limit `perUserRequest` already applies).
- **Assumption (owner absent)**: `OwnApprovedShop` (shops/public) gains the shop's `city`, which the seller's list needs; `VerifiedPhones.latestOf(userId)` reads the latest verified number, with no 30-day window (that window is the order flow's, not a notification's).
- **Assumption (owner absent)**: no request in the dev seed. The seed creates no account and its shops have no owner, so « Aïcha » and a « Page 237 » able to answer do not exist there; the browser check uses dev test accounts instead (Result). The seed's request comes with the accounts, in a later story.
- **Review round 2 (owner absent)**: once the provider answered, a row is never handed back to `QUEUED`. Its outcome is written up to 4 times (pauses 0.2 s, 1 s, 5 s); a database away longer than that leaves it `SENDING`, and the sweep takes it again 10 minutes on: the second case where a message may go twice (at least once, accepted with the crash case). A stale claim already at `MAX_ATTEMPTS` is settled `FAILED · TOO_MANY_ATTEMPTS` instead of being taken again.
- **Review round 2 (owner absent)**: a reader's account deletion and a shop's answer are ordered by the reader's account row, as `lockActiveAccount` (identity/public) documents: the answer reads the request's reader, then locks their account `FOR SHARE` before the request. A deletion under way makes the answer wait, then 404, with no answer and no notification left; a deletion that starts later waits for the answer, and the hooks remove both. A delivery's claim reads the reader's account `FOR SHARE` too: a claim during a deletion waits, then finds nothing. A send that started before the deletion still goes (it was sent before the account was deleted).
- **Review round 2**: one clock, the app's `now`, in every comparison and write of this story's raw SQL (`claimedAt`, the stale cut-off, a request's `expiresAt`), cast as UTC wall-clock time (`(<iso>::timestamptz AT TIME ZONE 'UTC')`), whatever the server's time zone. A provider error is logged by its type only (its message may carry the number or the parameters).
- **Review round 2 (owner absent)**: the shop is told « le lecteur voit votre réponse dans « Mes demandes » », and the reader « sa réponse s'affiche ici, et sur WhatsApp si votre numéro est vérifié »: WhatsApp is not promised (no template in production yet, a reader without a verified number), and the shop never learns whether the reader has WhatsApp. `SellerRequestDto` gains `myPriceXaf`, so an answered row keeps its price after a reload; a 409 `ALREADY_ANSWERED` turns the row answered, says why and reloads the page.
- **Assumption (owner absent)**: the seller navigation gets « Demandes » in both the top bar and the phone's tab bar (6 tabs), between « Colis » and « Argent ».

## Test Plan

- TDD:
  - e2e for city scoping, anonymity, roles, one answer per shop, notification `SENT` / `SKIPPED` / `FAILED`, the account-deletion hooks;
  - unit tests for the sender factory (all, none, partial, production).
- Spec: only `requests` writes the request tables, and only `notifications` writes `Notification`.
- Web Vitest: the form, « Mes demandes » states, the answer row.
- Browser: `cdt` at 390 and 1440 px with existing test accounts, the dev terminal line read in the API log.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | reader posts a request, `OPEN`, 60 days | `apps/api/test/requests.e2e-spec.ts::reader posts and reads own request` |
| 2 | city scoping, anonymity, roles | `apps/api/test/requests.e2e-spec.ts::shops see their city only, never the reader` |
| 3 | one answer per shop, other city 404 | `apps/api/test/requests.e2e-spec.ts::answer once; other city 404` |
| 4 | notification sent or skipped | `apps/api/test/notifications.e2e-spec.ts::answer notifies verified number; skipped without` |
| 5 | sender failure | `apps/api/test/notifications.e2e-spec.ts::sender failure keeps the answer` |
| 6 | sender selection | `apps/api/src/common/phone-messages/whatsapp-messages.spec.ts::message sender by environment (story 11-01)` |
| 7 | boundaries | `scripts/lint-deps.test.mjs::lint:deps fails when notifications imports a domain module (story 11-01), naming the rule` |
| 8 | screens | `apps/web/__tests__/requests.test.tsx::publish and see the answer`; browser check outside verify (cdt, 390 and 1440 px, fr and en, 13/12): see tasks.md Result |
| 9 | English template | `apps/api/test/notifications.e2e-spec.ts::a reader whose account is in English gets the English template` |
| 10 | contact guard on the title | `apps/api/test/requests.e2e-spec.ts::a title with only spaces, over 120 characters, or holding contact details is refused, and nothing is written` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction (`psql -1`). It drops `Notification`, `RequestAnswer`, `BookRequest` and their enums, and deletes the migration's `_prisma_migrations` row. Requests and answers are lost; nothing else references them.

## Review findings

### Round 1 — FAIL (security and bypass; 1 P1)
- [x] P1 apps/api/src/notifications/notifications.service.ts:449-506 — `deliver()` holds a pooled connection in its transaction while `attempt()` reads through `this.prisma` (2nd connection): ~10 concurrent deliveries exhaust the pool; at the 30 s timeout the tx rolls back but the callback still sends, the settle throws, row stays QUEUED, the sweep sends again (double send) — fix: claim `QUEUED → SENDING` in a short conditional update, read and send outside any transaction, settle `WHERE status='SENDING'`; sweep reclaims stuck SENDING only after a long grace; e2e with a renderer/sender slower than the timeout asserting exactly one send.
- [x] P3 epics/epic-11-connected-home-and-requests/index.md:120 — index says answers stay on account deletion, spec and code delete them — fix: align index line 120 with the spec.
- [x] P3 spec.md skip reasons — `REF_GONE` missing — fix: add it to the spec.
- [x] P3 apps/api/src/phone-verification/verified-phones.ts:31-40 — `latestOf` may return a number another account verified later — fix: null when a later verification of the same phoneE164 belongs to another account, with a test.
- [x] P3 notifications.service.ts:473-482 — a row that always throws is retried forever and can block the sweep's oldest-50 window — fix: attempts count (or nextAttemptAt), settle FAILED after N tries.
- [x] P3 apps/api/src/requests/seller-requests.service.ts:79-86 — renderer sends a shop's name after the shop was suspended — fix: `REF_GONE` when store not APPROVED, with a test.
- [x] P3 no migration e2e — fix: small e2e for each CHECK and the down file in one transaction.
- [~] P3 dev seed has no request (spec line 47) — fix: decide (seed impossible without accounts: note in Decisions + « Au retour »). — set aside: the seed creates no accounts and its shops have no owner; a `(later)` Human to-do line in tasks.md says when to add it.
- [x] P3 no per-reader cap until 11-04 — fix: note in Human to-do `(before: deploy)` that 11-01 must not reach prod without 11-04, or add a minimal cap. — done as the `(before: deploy)` line in tasks.md.

### Round 2 — PASS (tests and spec, full diff; 0 P1)
- [x] P2 apps/api/src/notifications/notifications.service.ts:85-93,129-135 — a SENT attempt whose settle throws is released to QUEUED and sent again — fix: once the provider accepted, never release; retry the SENT settle, else leave the claim and log the id; e2e: first settle throws once → exactly one send.
- [x] P2 seller-requests.service.ts:48-55 + notifications.module.ts:25 / requests.module.ts:257 — account deletion racing an answer leaves a reader Notification row (notifications hook runs before requests hook); deliver() may message a reader being deleted — fix: delete Notification rows after requests (requests hook calls notifications forget, or order hooks), skip delivery when the reader is deleted/anonymised; test interleaving the two transactions.
- [x] P3 notifications.service.ts:116-119 — stale SENDING reclaim has no attempts cap — fix: `AND attempts < MAX_ATTEMPTS` in the claim, older rows settled FAILED · TOO_MANY_ATTEMPTS.
- [x] P3 notifications.service.ts:115-118, seller-requests.service.ts:51 — DB clock vs app clock on TIMESTAMP without zone — fix: one clock everywhere.
- [x] P3 notifications.service.ts:156 — warn log may carry message parameters — fix: log name and reason only.
- [x] P3 apps/web/messages/fr.json:2588,2599 (+ en) — copy promises « le lecteur est prévenu sur WhatsApp » — fix: « le lecteur voit votre réponse », without revealing whether he has WhatsApp.
- [x] P3 .dependency-cruiser.cjs:336 — `requests-boundaries` has no fixture — fix: fixture requests → orders.
- [x] P3 apps/web/components/seller/requests/seller-requests.tsx:169-171 — ALREADY_ANSWERED leaves the row open — fix: mark answered (or refresh).
- [x] P3 tasks.md:45 — empty `### Rollback Notes` — fix: fill or point to plan.md `## Rollback`.
- [~] P3 request-form.tsx:49 — title reported staying in the field after publish (test says cleared) — fix: re-check in the browser; if it reproduces, find why and make the test catch it. — Re-checked 13/12 with `cdt`, typing the title key by key (`type_text`): after « Publier ma demande » the field is empty and « Mes demandes 2 » lists « Ville cruelle »; the first observation came from `cdt fill` setting the DOM value outside React. Nothing to fix.
- [x] P3 requests.dto.ts:62 — after reload the seller row loses its price — fix: `myPriceXaf` in SellerRequestDto, same line in both states.
