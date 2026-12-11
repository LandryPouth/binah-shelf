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

## Test Plan

- TDD:
  - the moved e2e first, green before any change;
  - then dispatch, forward statuses, opt-out and START, codes unaffected, logs free of numbers.
- Web Vitest: the dev outbox page rows and actions.
- Browser: `/dev/whatsapp` at 1440 px with the dev API.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | epic 03 cases unchanged | `apps/api/test/meta-webhook/whatsapp-webhook.e2e-spec.ts` (moved) |
| 2 | notification statuses | `apps/api/test/notifications-webhook.e2e-spec.ts::statuses move forward only` |
| 3 | STOP / START | `apps/api/test/notifications-webhook.e2e-spec.ts::stop skips, start resumes` |
| 4 | codes not blocked | `apps/api/test/notifications-webhook.e2e-spec.ts::opt-out never blocks a code` |
| 5 | no personal data logged | `apps/api/test/notifications-webhook.e2e-spec.ts::inbound not logged` |
| 6 | dev outbox | `apps/web/__tests__/dev-whatsapp.test.tsx::marks read`; `apps/api/test/notifications-webhook.e2e-spec.ts::dev outbox refused in production` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops `WhatsAppOptOut`, the added `Notification` values and column, and the inbound key, and deletes the migration's `_prisma_migrations` row. The webhook returns to `phone-verification` with the revert. Opt-outs are lost: write them down from the table first if any are real.
