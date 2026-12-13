# Plan — Story 11-02

## Implementation Context

Likely files:
- `apps/api/src/meta-webhook/{meta-webhook.module,meta-webhook.controller,meta-webhook.service,handlers,config,signature,failure-limiter,schema}.ts` (moved from `phone-verification/whatsapp-webhook/*`, with their specs), `meta-webhook/public/index.ts`;
- `apps/api/src/phone-verification/{phone-verification.module,code-status-handler}.ts` (registers its owner; `delivery-rules.ts` stays here);
- `apps/api/src/notifications/{notification-status-handler,opt-out}.ts`;
- a migration (`Notification` statuses and `failedCode`, `WhatsAppOptOut`, inbound replay key on `WhatsAppEvent`) and its rollback file;
- `apps/api/src/phone-verification/scripts/whatsapp-event.ts` → `meta-webhook/scripts/whatsapp-event.ts` (`inbound`);
- `apps/api/test/phone-verification/*webhook*` → `apps/api/test/meta-webhook/*`;
- `apps/api/test/notifications-webhook.e2e-spec.ts`;
- `apps/web/app/(dev)/whatsapp/page.dev.tsx`, a dev-only API route `GET /v1/dev/whatsapp/outbox` (refused in production);
- `.dependency-cruiser.cjs`.

Search anchors: `WhatsAppWebhookController`, `WHATSAPP_WEBHOOK_CONFIG`, `delivery-rules.ts`, `WhatsAppEvent`, `whatsapp:event`, `page.dev.tsx`.

Execution mode: `STRICT` (moves a public signed endpoint; reads inbound personal data). Scout pre-step: `yes`.

Avoid: changing the URL, the signature check or the code template; `apps/api/src/requests/*` (stories 11-04 and 11-05 may run in parallel).

Validation focus:
- epic 03's webhook tests unchanged and green: moved, never edited for meaning;
- forward-only statuses;
- opt-out never blocks codes;
- no personal data in logs.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 8: the shared webhook lands here. The dev page `/dev/whatsapp` also lists the simulated verification codes (epic 03's `DevPhoneCodeSender`), since the code goes out on WhatsApp first (decision 2).
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **Move, then extend.** The first commit moves the files and their tests with no change of behaviour, so the diff that adds dispatch is reviewable on its own.
- **Owners are asked `owns(wamid)`** rather than sharing a message table: each domain keeps its own ids (epic 03's `PhoneVerification`, the `Notification` outbox).
- **Owner decision 8** (recommended answer): this is the first story that reads inbound messages, so the extraction lands here (human decision of 02/12).
- **Assumption (owner absent)**: one moved e2e assertion is narrowed, not weakened. `only our phone number id's statuses…` counted every `WhatsAppEvent` row of a user message's id and expected 0. Inbound messages are now read and get their own replay row (`status = 'inbound'`), so the assertion counts status rows only; the code row's own status is still checked unchanged.
- **Routing by lookup, dev prefixes as a startup guard.** Each owner answers `owns(tx, wamid)`; no owner yet = `UNKNOWN`, applied by `applyPending` once the send stores its id (epic 03's rule, now also called by the outbox after a `SENT` settle). Dev ids carry one prefix per owner (`wamid.dev-code-`, `wamid.dev-msg-`); two overlapping prefixes throw at startup.
- **Inbound replay key**: a partial unique index on `WhatsAppEvent(wamid) WHERE status = 'inbound'`, since Meta's retry of the same message may carry another time.
- **Forward-only outbox statuses**: `SENT → DELIVERED → READ`, `FAILED` from `SENT` only (code in `failedCode`, `skipReason = PROVIDER_ERROR`, `sentAt` kept). The CHECKs compare `::text` because the enum values are added in the same migration.
- **Opt-out table `WhatsAppOptOut` keyed by number**, written only by `notifications`. The words are matched whole, trimmed, case and accents ignored (`STOP`, `ARRET`, `ARRÊT`, `START`); anything else is recorded `IGNORED` and gets no reply. Codes (epic 03) never read it.
- **Assumption (owner absent)**: the STOP/START confirmation is a plain text (`sendText`, allowed by Meta within 24 h of the person's own message), in the language of the account that last verified the number, French otherwise. A failed reply is logged by its error type only, never sent to Sentry (spec update 13/12).
- **Assumption (owner absent)**: the dev page needs no session. It is a dev tool: the API answers 404 to `/v1/dev/whatsapp*` unless `NODE_ENV` is development or test **and** the Cloud API is not configured (so a played reply can never reach Meta), and the web page is a `page.dev.tsx` (no route in a production build). The page never sends a number: a reply names the outbox message, whose number the API holds in memory.
- **Dev outbox in memory** (`common/phone-messages/dev-outbox.ts`, last 50 sends of this process): no table for a dev tool; a restart empties it, and the page says so with its empty state.
- ~~`whatsapp:event inbound` is not added~~ — reversed in review round 1: the spec asks for it; `whatsapp:event -- inbound --from +2376… --text STOP` builds its body with the dev player's `devEventBody`.
- **Review round 1 — an inbound message is never dropped.** A handler that throws rolls its transaction back (replay row included) and the webhook answers 503 `WEBHOOK_RETRY`, so Meta sends the message again. Inbound messages have no 24 h window (Meta retries for 36 h; a late « STOP » still counts); only FUTURE is refused.
- **Assumption (owner absent)**: STOP/START order by the person's send time, not arrival. `WhatsAppOptOut` keeps one row per number `{optedOut, at}`; « START » sets `optedOut = false` (the row stays as a tombstone), and a word older than the stored `at` is skipped with no reply. A per-number advisory lock serialises two words of the same number. Edited in this story's unmerged migration (the private test base was altered by hand and its checksum updated, as 15-03/15-05 did).
- **Assumption (owner absent)**: the dev routes need the injected message sender to be the simulated one (`WhatsAppMessageSender.simulated`, true only for `DevWhatsAppMessageSender`), on top of the development/test and no-Cloud-variables guard. The dev GET masks verification codes (the dev terminal prints them).
- **Narrow public surface**: `meta-webhook/public` exports `MetaWebhookPending` (`applyPending` only, `useExisting` the service), never the service with its unsigned `receive`.
- **Replay rows owned by the webhook**: their 3-day purge moves from `PhoneVerificationCleanup` to `MetaWebhookCleanup` (own cron job, `CRON_LOCK.META_WEBHOOK_CLEANUP = 10`: 7 is taken by 15-05's `TITLE_LINKS`, 8 and 9 by 11-04, all on parallel branches, so a merge keeps every key distinct). An inbound text keeps its length (`WhatsAppEvent.textLength`, CHECK inbound only), never the text.
- **Assumption (owner absent) — privacy**: `WhatsAppOptOut` is kept indefinitely and survives account deletion: it is the person's instruction about a number, not account data, and forgetting it would message them again. It holds the number and the last word's time only. Stated here and on the Prisma model; the privacy policy (not written yet, dossier technique §15) must list it.
- **`phone-messages-via-verification-only` widened on purpose**: `common/phone-messages/meta-constants.ts` (Meta's id shape, which variables mean the Cloud API) is reachable by everyone, since the webhook reads Meta facts too; the moved e2e (`test/meta-webhook/`) and the two notifications e2e files (`test/notifications.e2e-spec.ts`, `test/notifications-webhook.e2e-spec.ts`, named, no wildcard) may import the dev senders, as the tests they come from did.
- **The dev routes stay out of OpenAPI** (`@ApiExcludeController`, like the webhook): no generated client change, so no conflict with 11-04 on the generated files.

- **Review 11-02 round 2 (13/12)**: an inbound message stamped beyond the allowed skew (`EVENT_MAX_SKEW_MS`) is refused before anything is written (`InboundFromTheFuture`): the webhook answers 503 and Meta sends it again once the clocks agree. A STOP is never kept as a final « FUTURE » outcome. Statuses keep their FUTURE outcome (a status lost that way costs nothing).
- **Review 11-02 round 2 (13/12), accepted window**: a STOP committed between a send's opt-out check and the provider call lets that one message through. The check cannot be made atomic with an external HTTP call; re-checking in `settle` would not unsend it. At most one message per number in flight, so the window is one message wide.
- **Review 11-02 round 2 (13/12)**: only a STOP sent as text counts (`type === 'text'`). A quick-reply button STOP (Meta's opt-out button on templates) is ignored today because no template carries a button; a story adding button templates must handle `type === 'button'` the same way.
- **Review 11-02 round 2 (13/12)**: a sender number starting with 0 is not E.164: invalid, answered 200 and dropped (the opt-out table's CHECK would otherwise make every retry fail for 36 h).

## Test Plan

- TDD:
  - the moved e2e first, green before any change;
  - then dispatch, forward statuses, opt-out and START, codes unaffected, logs free of numbers.
- Web Vitest: the dev outbox page rows and actions.
- Browser: `/dev/whatsapp` at 1440 px with the dev API.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | epic 03 cases unchanged on the moved module | `apps/api/test/meta-webhook/whatsapp-webhook.e2e-spec.ts::signed event applied, unsigned refused: wrong, missing or sha1 signature → 401 and nothing changes` |
| 2 | notification statuses forward only, failed 131026 | `apps/api/test/notifications-webhook.e2e-spec.ts::statuses move forward only` |
| 3 | STOP skips, START resumes | `apps/api/test/notifications-webhook.e2e-spec.ts::stop skips, start resumes` |
| 4 | codes not blocked | `apps/api/test/notifications-webhook.e2e-spec.ts::opt-out never blocks a code` |
| 5 | no number or text in the logs | `apps/api/test/notifications-webhook.e2e-spec.ts::inbound not logged` |
| 6 | dev page « Lu », 404 in production | `apps/web/__tests__/dev-whatsapp.test.tsx::marks read` |
| 7 | ARRÊT as STOP | `apps/api/test/notifications-webhook.e2e-spec.ts::ARRÊT works like STOP` |

Also: the API's refusal in production, `apps/api/test/notifications-webhook.e2e-spec.ts::dev outbox refused in production`; the migration and its rollback, `apps/api/test/migrations/shared-meta-webhook.e2e-spec.ts`; the registry's prefix guard, `apps/api/src/meta-webhook/handlers.spec.ts`; the boundaries, `scripts/lint-deps.test.mjs`.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops `WhatsAppOptOut`, the added `Notification` values and column, and the inbound key, and deletes the migration's `_prisma_migrations` row. The webhook returns to `phone-verification` with the revert. Opt-outs are lost unless copied first: the down file's header gives the `\copy` to run before it, and how to load them back after a redeploy.

## Review findings

### Round 1 — FAIL (security and bypass; 1 P1)
- [x] P1 apps/api/src/meta-webhook/meta-webhook.service.ts:99-110,186-188 + meta-webhook.controller.ts:79-90 — a « STOP » is lost for good: a transient error in the inbound transaction still answers 200 (no Meta retry); a retry older than 24 h is recorded STALE and then blocks as duplicate — fix: 5xx when an inbound handler throws (replay row rolled back, retry safe); no STALE for opt-out words (keep FUTURE + ordering guard); e2e: handler throws once, the retry applies the STOP. — **fixed**: `WebhookTally.retry` → 503 `WEBHOOK_RETRY`; inbound refuses FUTURE only; e2e « a STOP whose processing fails… » and « …more than 24 h later… » (both failed before).
- [x] P2 apps/api/src/notifications/notification-webhook.ts:47-51 — STOP/START applied in arrival order — fix: one row per number `{word, at}`, START kept as tombstone, apply only when `message.at >=` stored `at`; e2e STOP(t2) before START(t1). — **fixed**: `optedOut` + `at` from the message, advisory lock per number; e2e « the last word sent wins… » (failed before).
- [x] P2 apps/api/src/meta-webhook/dev-player.ts:43-45 — dev guard relies on code-sender variables, not the injected message sender — fix: guard on the sender itself (instanceof Dev… or `simulated` flag); e2e: Cloud variables in development → 404. — **fixed**: `WhatsAppMessageSender.simulated` checked by `DevWhatsAppController.guard`; e2e « dev outbox refused when the message sender… is not the simulated one » (failed before).
- [x] P2 test/notifications-webhook.e2e-spec.ts — production refusal tested for `production` only — fix: loop over undefined, staging, production + one Cloud-configured case. — **fixed**: the refusal test loops over production, staging and unset `NODE_ENV`; the Cloud case is the simulated-sender e2e above (the guard already refused these envs, so the loop passed before: coverage, not a bug).
- [x] P3 meta-webhook/public/index.ts:18 — whole MetaWebhookService exported (unsigned `receive` callable) — fix: export a narrow interface/token (`applyPending`), dev player for the dev controller only. — **fixed**: `MetaWebhookPending`.
- [x] P3 test/meta-webhook/whatsapp-webhook.e2e-spec.ts:259-260 — new inbound behaviour unasserted — fix: assert one inbound row, OptOut and Notification unchanged. — **fixed**.
- [x] P3 notification-webhook.ts:45 — ignored text keeps no length (spec) — fix: record its length. — **fixed**: `WhatsAppEvent.textLength` (set by the webhook for every inbound text), asserted in « other text ignored » and the migration e2e.
- [x] P3 spec requirement `whatsapp:event inbound` dropped — fix: add it (~10 lines with devEventBody). — **fixed**: script + unit test.
- [x] P3 notifications/dev-whatsapp.controller.ts:45-63 — dev GET returns codes in clear — fix: mask params for `code`. — **fixed**: e2e « the dev outbox masks verification codes » (failed before).
- [x] P3 phone-verification-cleanup.service.ts:10,47 — WhatsAppEvent cleanup left in phone-verification — fix: move to meta-webhook (or note). — **fixed**: moved to `MetaWebhookCleanup`, e2e in `whatsapp-webhook.e2e-spec.ts`.
- [x] P3 rollback drops opt-outs — fix: `COPY "WhatsAppOptOut" TO …` in the down file / runbook. — **fixed**: `\copy` out/in in the down file's runbook header.
- [x] P3 WhatsAppOptOut kept indefinitely, survives deletion — fix: state it in the privacy note / RULES. — **fixed**: Decisions (privacy) + schema comment.
- [x] P3 .dependency-cruiser.cjs — `test/notifications[a-z-]*` wildcard — fix: list the two files. — **fixed**.

### Round 2 — PASS (tests/spec; 0 P1)
- [x] P2 apps/api/src/meta-webhook/meta-webhook.service.ts:207-215 — an inbound STOP stamped in the future (> EVENT_MAX_SKEW_MS) is committed as FUTURE, answered 200, never applied: lost for good — fix: for inbound messages keep no FUTURE row (clamp `at` to now and process, or throw → 503 so Meta retries); e2e: STOP at now+10 min still turns messages off (or 503 and no row)
- [x] P3 notifications.service.ts:186-187 — a STOP committed between the opt-out check and `sender.send` lets one message through — fix: re-check inside `settle`, or record the window in Decisions
- [x] P3 meta-webhook/schema.ts:50 — `from` accepts a leading 0, the table CHECK refuses it: 503 on every retry for 36 h + Sentry noise — fix: `^[1-9][0-9]{5,14}$` in INBOUND (invalid → 200)
- [x] P3 prisma/rollbacks/20261213190000_shared_meta_webhook.down.sql header — say that inbound messages (STOP) are dropped while reverted, and reload via a temp table + `INSERT … ON CONFLICT DO NOTHING`
- [x] P3 meta-webhook.service.ts:209 — only text STOP counts, a quick-reply button STOP is ignored — fix: record in Decisions (no button template today)
- [x] P3 tasks.md Validation — verify evidence predates 6ab6e8a7/bd8c16e3 — fix: re-run the closing verify

Round 2 fixes (fixer, 13/12): a future-stamped inbound message throws `InboundFromTheFuture` before any write → 503, Meta retries (e2e: 503 with no row and no opt-out, then the same id applied); `INBOUND.from` is `^[1-9][0-9]{5,14}$` (e2e: a 0-led sender → 200, invalid 1, no row); the STOP-during-send window and the text-only STOP recorded in Decisions; the rollback runbook reloads through a temp table with `ON CONFLICT DO NOTHING` and names the dropped-STOP window; closing verify re-run.
