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
- **Research (NEEDS RESEARCH of the spec), 02/12/2026:**
  - Verify handshake: « `hub.mode` — This value will always be set to `subscribe` », « `hub.challenge` — An `int` you must pass back to us », « `hub.verify_token` — A string that we grab from the Verify Token field in your app's App Dashboard »; answer the challenge. Source: https://developers.facebook.com/docs/graph-api/webhooks/getting-started (read 02/12/2026).
  - Signature: « a SHA256 signature » in `X-Hub-Signature-256`, prefixed `sha256=`, « Generate a SHA256 signature using the payload and your app's App Secret » (same page). The page does not say « raw bytes »; the HMAC is therefore computed over the bytes received, never a re-serialised body (the e2e proves a reformatted body is refused).
  - Retries: « we will retry immediately, then try a few more times with decreasing frequency » « over the next 36 hours », « Your server should handle deduplication »; batches of « a maximum of 1000 updates », « batching cannot be guaranteed » (same page).
  - Payload: `entry[].changes[]` with `field: messages`, `value.metadata.phone_number_id`, `value.statuses[]` with `id` (the `wamid`), `status`, `timestamp`, `recipient_id`, `errors[]` on a failed status; `messages[]` for user messages. Sources: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples and https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status (read 02/12/2026). Status values: `sent`, `delivered`, `read`, `failed`, `played`; `timestamp` is a string of Unix seconds; « when a message is read immediately, the delivered webhook is skipped ».
  - Error codes (https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes, read 02/12/2026): 131026 « The recipient phone number is not a WhatsApp phone number » → `NOT_ON_WHATSAPP`; 131049 (withheld « to maintain healthy ecosystem engagement »), 131050 (recipient stopped such messages), 131047 (24 h window), 131030 (test allowed list), 131021 (recipient is the sender), 131056 (too many to this recipient) → `UNDELIVERABLE`; anything else or no code → `OTHER`. One table beside 03-02's send refusals: `common/phone-messages/whatsapp-errors.ts`.
- **`@nestjs/webhooks` not used** (checked): its GitHub scheme is Meta's exact header, but it needs the app created with `rawBody: true` for every route, its inbox dedupe (outbox storage, in memory unless a store is registered), and it is not exported for a custom receiver. A 15-line check (`whatsapp-webhook/signature.ts`, `createHmac` + `timingSafeEqual`, the verify token hashed to 32 bytes before `timingSafeEqual`) and our own `WhatsAppEvent` table are simpler and fully tested.
- **Raw body for that route only** (`common/http/raw-body.ts`, registered in `configureApp` before Nest's JSON parser, which skips a request whose `req.body` is already set): POST `/webhooks/whatsapp` is read as bytes, 256 KB cap (413, declared or streamed), compressed bodies 415. The JSON is parsed in the controller after the signature; a signed non-JSON body is 400; signed JSON of another shape is 200 and dropped.
- **Configuration (`whatsapp-webhook/config.ts`)**: with the Cloud API sender, `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN` are required; production (and no NODE_ENV) refuses to start naming them; development leaves the webhook off. Without the Cloud API sender (dev and tests only, production already refuses), the webhook is on only when `WHATSAPP_APP_SECRET` is set, for the `whatsapp:event` script, under a fixed dev phone number id (`100000000000000`); otherwise 404. This reconciles « no Cloud API sender → 404 » with « the dev script with the dev transport »: the dev secret is the switch. The OpenAPI export (NODE_ENV forced to development, no `.env`) builds with the webhook off (checked with `exportOpenApi` and an empty environment).
- **Idempotency and replay**: `WhatsAppEvent` unique on (`wamid`, Meta's `status` word, Meta's `timestamp`), inserted first with `ON CONFLICT DO NOTHING` in the transaction that applies it: a retry or a captured body replayed changes nothing. On time = within 24 h and at most 5 min ahead; otherwise recorded `STALE`/`FUTURE`, no change. Forward-only is the update's condition (`deliveryStatus IN previousStatusesFor(target)`), so two racing events never move a code back. Outcomes stored: `APPLIED`, `NOT_FORWARD`, `UNKNOWN`, `STALE`, `FUTURE`, `IGNORED` (`played`, unknown words). Events hold no personal data and are purged after 3 days by the existing daily job.
- **Residual risks**: Meta signs no timestamp, so a captured body replays within 24 h; by the unique key it changes nothing. Events delayed more than 24 h by an outage of ours are dropped by design (a code lives 10 minutes).
- **A status that arrives before the send stored its `wamid`** (review P3-3) is recorded `UNKNOWN` with Meta's error code (`WhatsAppEvent.errorCode`, a constant, no personal data). Right after the send stores the `wamid`, `WhatsAppWebhookService.applyPending` applies those events in Meta's time order, by the same rules. A transaction-scoped advisory lock per `wamid`, taken by both the event recording and `applyPending`, closes the race where an event is recorded `UNKNOWN` just as the send commits.
- **Webhook throttling (review P3-5)**: Nest's throttler stays off for the route (`@SkipThrottle`; a burst of 150 signed events in the e2e) so Meta's signed traffic is never throttled. Refused requests only (bad signature, bad handshake) are counted per client address in the process (`whatsapp-webhook/failure-limiter.ts`, 60 a minute, bounded memory), then 429 `RATE_LIMITED`; the warning log is sampled (first refusal of a window and the one reaching the limit). No CSRF origin check (excluded for that POST: Meta's servers, proven by the signature). Out of the OpenAPI document (`@ApiExcludeController`).
- **Which failures free the limits — décidé par l’humain le 02/12 (review P2-1)**: a webhook `failed` frees only the account's hourly limit and the 60 s wait, and only when the reason is not `NOT_ON_WHATSAPP` (`FREED_BY_DELIVERY_FAILURE`: `UNDELIVERABLE`, `OTHER`): never delivered, never billed, a resend may help. « Pas de WhatsApp » stays counted, like 03-02's synchronous refusal, so repeating it hits the hourly limit (e2e). The per-number cap counts every code. After a freeing failure, `current().resendAfter` is the failure time: « Renvoyer » at once (review P3-9). The callback opens after any asynchronous failure.
- **Delivered is final — décidé par l’humain le 02/12 (review Q2)**: once a code is `DELIVERED` or `READ`, a later `failed` is recorded (`NOT_FORWARD`) and changes nothing; `failed` moves only from `SENT`.
- **Undelivered state kept as built — décidé par l’humain le 02/12**: the human adds it to the mockup board in a separate PR; no change here.
- **Shared Meta webhook module later — décidé par l’humain le 02/12**: epic 11 (WhatsApp messages) extracts a shared Meta webhook module (signature, raw body, events); nothing extracted now (one caller).
- **`GET /v1/phone-verifications/current?id=`** (review P3-1): the send answer carries its `id`, and the code step polls that send, not the account's latest code; scoped to the session's account (another account's id is 404 `NO_CURRENT_CODE`); without `id`, the latest sent code. `{ id, phoneMasked, expiresAt, resendAfter, deliveryStatus, deliveryError }`.
- **The poll (review P3-2, P3-10)**: a `setTimeout` chain, so one question at a time (the next is planned once the last is answered), stopped at the first non-pending answer, the request in flight aborted (`AbortController`, its signal passed to `deliveryOfCurrentCode`) when the step stops asking.
- **One column convention (review P3-6)**: `deliveryStatus` and `deliveryError` are TEXT + CHECK, like the table's `failure` and `WhatsAppEvent.outcome`; no Postgres enum type.
- **Module boundaries (review P3-7)**: `WAMID`, `WHATSAPP_VARIABLES` and `cloudApiConfigured` live in `common/phone-messages/meta-constants.ts`; neither the webhook's config nor its schema imports a sender implementation or a Nest module file.
- **The dev sender prints the fake `wamid`** on a second line (`[wamid] wamid.dev-… · pnpm --filter api run whatsapp:event -- delivered --wamid …`); the script refuses any non-local URL. The webhook answers its tally to a signed caller; the script fails (exit 1, the reason named) when the status was not applied, e.g. another phone number id, and puts `WHATSAPP_PHONE_NUMBER_ID` in the fixtures when it is set (review P3-8).
- **Undelivered state** (FAILED not for lack of WhatsApp) has no board: it reuses the « Pas de WhatsApp » board's layout (eyebrow, serif title, two buttons), with « Renvoyer » and « Être rappelé par l'équipe ». The delivered line is a quiet `text-ok` line under the boxes.

## Test Plan

- TDD: unit for the signature check (known vectors) and the status machine; e2e for criteria 1–4, 6–8 with signed fixtures.
- Web Vitest for the poll and states (fake timers).
- Browser: `cdt` at 390 and 1440 px, the dev script posting `failed-not-on-whatsapp` while the step is open.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | verify handshake | `apps/api/test/phone-verification/whatsapp-webhook.e2e-spec.ts::verify token handshake` |
| 2 | signature | `apps/api/src/phone-verification/whatsapp-webhook/signature.spec.ts`; e2e `signed event applied, unsigned refused` |
| 3 | idempotency, replay | `apps/api/test/phone-verification/whatsapp-webhook.e2e-spec.ts::same event twice, old or unknown event` |
| 4 | forward-only | `apps/api/src/phone-verification/whatsapp-webhook/delivery-rules.spec.ts::failed is final`, `delivered is final too`; e2e `failed is final, delivered is final`, `statuses received before the send stored the message id` |
| 5 | seller sees the failure | `apps/web/__tests__/phone-code.test.tsx::not on WhatsApp state from the poll`, `follows the send it started`, `never two questions at once`; e2e `after WhatsApp reported the code undelivered`, `« pas de WhatsApp » heard from the webhook stays counted`; `cdt` |
| 6 | oversize, bad JSON | `apps/api/test/phone-verification/whatsapp-webhook.e2e-spec.ts::oversize and invalid bodies` |
| 7 | configuration | `apps/api/src/phone-verification/whatsapp-webhook/config.spec.ts`; e2e `WhatsApp webhook off` |
| 8 | own status only | `apps/api/test/phone-verification/whatsapp-webhook.e2e-spec.ts::current is the caller's` (another account's id: 404) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then the migration's down step drops `WhatsAppEvent` and the delivery columns. Unregister the webhook URL in the Meta app first, or Meta retries against a 404.
