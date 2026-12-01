# Plan — Story 03-06

## Implementation Context

Likely files:
- `apps/api/src/phone-verification/whatsapp-webhook.{controller,service,schema}.ts` (the signature check, the payload schema, the status machine), `phone-verification.service.ts` (`current`), `phone-verification.module.ts`;
- `apps/api/src/common/phone-messages/whatsapp-errors.ts` (Meta's error codes → constants, shared with 03-02's sender);
- `apps/api/src/app.setup.ts` (`ROOT_ROUTES: ['/webhooks']`), `apps/api/src/main.ts` (raw body for that route only);
- `apps/api/prisma/schema.prisma` + one migration (`WhatsAppEvent`; `PhoneVerification.deliveryStatus`, `deliveryError`, `deliveryUpdatedAt`);
- `apps/api/scripts/whatsapp-event.ts` + `package.json` script `whatsapp:event`; `apps/api/test/fixtures/whatsapp/*.json`;
- `apps/api/.env.example` (`WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`);
- `apps/api/test/whatsapp-webhook.e2e-spec.ts`;
- `apps/web/components/onboarding/phone-code-step.tsx` (poll and states), `apps/web/lib/phone-verification.ts`, `apps/web/__tests__/phone-code.test.tsx`, `fr.json` (`phoneCode`);
- regenerated OpenAPI files (the `/v1` route; the root routes stay out of the client).

Search anchors: `@nestjs/webhooks` (already a dependency: check whether it gives the raw body and HMAC verification before writing one), `ROOT_ROUTES` in `app.setup.ts`, 03-02's `DevPhoneCodeSender` (fake `wamid`), `SAFE_KEYS` in `common/logging/redact.ts`.

Execution mode: `STRICT` (a new public, signed, external entry point; a migration). Scout pre-step: `no`.

**Before starting:** 03-02 landed on the epic branch; merge it.

Avoid: `apps/web/app/(onboarding)/sell/onboarding/page.tsx` and the stepper (story 03-03 runs beside); `shops`.

Validation focus:
- the signature is checked on the raw bytes before any parsing; constant-time; `sha1` and missing headers refused;
- idempotency and forward-only statuses under e2e;
- nothing of the payload (numbers, names, message text) in the logs;
- the dev script round trip in the browser.

## Security Questions (for the STRICT review)

- Who may call: anyone on the internet; only a body signed with the app secret is read. The verify handshake reveals nothing but the echoed challenge.
- Hostile input: the whole body (size cap, schema, phone number ID check); a valid signature does not make the content trusted beyond Meta's statuses.
- Replay: Meta's payload carries no signed delivery timestamp header; protection is the unique event key plus the 24 h window plus forward-only statuses. Record the residual risk (a captured body replayed within 24 h changes nothing, by idempotency).
- Secrets: app secret and verify token from env only; never logged.
- Availability: always 200 after a valid signature; heavy work none (one indexed update).

## Decisions

- **Own story, child of 03-02, sibling of 03-03** (01/12/2026): the webhook touches `phone-verification`, a migration and the code step; 03-03 touches the shop form and the stepper. Disjoint except `fr.json` and the generated OpenAPI files.
- **Polling, not a socket**: 3 s for 60 s after a send is enough for one screen and needs no new infrastructure.
- **Root route `/webhooks/whatsapp`**: Meta's callback is not an API resource of the client.

## Test Plan

- TDD: unit for the signature check (known vectors) and the status machine; e2e for criteria 1–4, 6–8 with signed fixtures.
- Web Vitest for the poll and states (fake timers).
- Browser: `cdt` at 390 and 1440 px, the dev script posting `failed-not-on-whatsapp` while the step is open.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | verify handshake | `apps/api/test/whatsapp-webhook.e2e-spec.ts::verify token handshake` |
| 2 | signature | `apps/api/test/whatsapp-webhook.e2e-spec.ts::signed event applied, unsigned refused` |
| 3 | idempotency, replay | `apps/api/test/whatsapp-webhook.e2e-spec.ts::same event twice, old or unknown event` |
| 4 | forward-only | `apps/api/src/phone-verification/whatsapp-webhook.service.spec.ts::failed is final` |
| 5 | seller sees the failure | `apps/web/__tests__/phone-code.test.tsx::not on WhatsApp state from the poll`; `cdt` |
| 6 | oversize, bad JSON | `apps/api/test/whatsapp-webhook.e2e-spec.ts::oversize and invalid bodies` |
| 7 | configuration | `apps/api/src/phone-verification/whatsapp-webhook.config.spec.ts` |
| 8 | own status only | `apps/api/test/whatsapp-webhook.e2e-spec.ts::current is the caller's` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops `WhatsAppEvent` and the delivery columns. Unregister the webhook URL in the Meta app first, or Meta retries against a 404.
