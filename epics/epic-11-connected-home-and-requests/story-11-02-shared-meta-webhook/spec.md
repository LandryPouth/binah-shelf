# Story 11-02 — Un webhook Meta partagé : statuts, « STOP », boîte simulée

## User Value

WhatsApp tells Binah Shelf what happened to each message (delivered, read, failed) and what readers reply. Today that door lives inside the shop phone check, which can only use it for codes. This story makes it a shared module. The codes keep working exactly as before, notifications learn whether they arrived, and a reader who replies « STOP » gets no more WhatsApp messages. Until the real account exists, a dev page shows the simulated outbox and plays the replies.

**Must land first:** story 11-01 (`notifications`, `Notification`, `WhatsAppMessageSender`).

## Requirements

- New module `apps/api/src/meta-webhook`. `/webhooks/whatsapp` moves out of `phone-verification/whatsapp-webhook`, with the same URL, the same behaviour and the same tests:
  - the handshake, the HMAC signature on the raw body, the failure limiter, the replay guard `WhatsAppEvent`;
  - 404 without configuration, out of OpenAPI.
- Dispatch, through `meta-webhook/public`:
  - `MetaWebhookHandlers.onStatus(owner, handler)`: a status goes to the domain that sent its `wamid`. Each sender records its message ids; the module asks each registered owner `owns(wamid)`, so no table is shared.
  - `onInbound(handler)` for text messages: `{ fromE164, text, wamid, at }`.
  - Two owners: `phone-verification` (its delivery rules unchanged) and `notifications`.
- `notifications`:
  - stores Meta's statuses on its outbox row, adding `DELIVERED | READ` to the statuses, plus `failedCode?`. Forward only: `read` never goes back to `delivered`, like epic 03's delivery rules;
  - handles inbound « STOP » / « Stop » / « ARRÊT » (trimmed, case and accents ignored). It writes `WhatsAppOptOut(phoneE164, at)`, and from then on every send to that number is `SKIPPED · OPTED_OUT`. « START » turns them back on (the row stays with the word's time, so a late older word never wins). Any other text is recorded as ignored (no text kept, only its length).
- Epic 03's code messages are never blocked by an opt-out: a code is asked for by the person themselves.
- The inbound message's number and text are not logged; the replay guard keeps no personal data.
- Dev:
  - `pnpm --filter api run whatsapp:event` gains `inbound --from +2376… --text STOP`. It signs with the dev secret, as for statuses;
  - a page `/dev/whatsapp` (route group `(dev)`, 404 in production) lists the last 50 simulated messages: masked number, template, parameters, status. Each has « Marquer distribué », « Marquer lu », « Échec », and a reply field. The buttons post the same signed events as the script.
- Dependency-cruiser:
  - `meta-webhook-boundaries`: no domain;
  - `meta-webhook-public-only`;
  - `phone-verification` may use `meta-webhook/public`.

### Update 13/12/2026 (see the epic's Revision)

- The dev page is `/fr/dev/whatsapp` (and `/en/…`), in the `(dev)` group under `[locale]`, 404 in production as before; it shows each message's language.
- An inbound « STOP » in either language (« STOP », « ARRET », « ARRÊT ») turns messages off; the confirmation reply uses the number owner's language.
- The moved webhook keeps 14-01's reporting and never sends a phone number or a message body to Sentry.

## Acceptance Criteria

- [x] Given epic 03's existing webhook e2e, when run against the moved module, then every case passes unchanged: handshake, bad signature 401, limiter 429, replay, code statuses.
- [x] Given a `REQUEST_ANSWERED` notification `SENT` with `wamid.dev-1`, when signed statuses `delivered` then `read` arrive, then the row reads `READ`; given `delivered` arriving after `read`, then it stays `READ`; given a `failed` with code 131026, then `FAILED` with that code.
- [x] Given a signed inbound « STOP » from Aïcha's number, when Page 237 answers her next request, then the notification is `SKIPPED · OPTED_OUT` and nothing is sent; given « START », then the following one is `SENT`.
- [x] Given an opt-out, when Aïcha asks epic 03 for a phone code, then the code is still sent.
- [x] Given an inbound message, when the API logs are read, then neither the number nor the text appear.
- [x] Given `/dev/whatsapp` in development, when « Marquer lu » is tapped on a message, then its status reads « Lu »; given `NODE_ENV=production`, then the page is 404 and the dev events are refused.
- [x] Given an inbound « ARRÊT » from a verified number, when the webhook receives it, then that number's messages are off, exactly as for « STOP ».

## Edge Cases

- A status for a `wamid` no owner knows → recorded `UNKNOWN` (as today) and nothing else.
- Meta retries for 36 h: the replay guard holds for inbound messages too (`wamid` unique per inbound).
- Both owners answering `owns()` true is a programming error: the module refuses to start when two owners register the same prefix of dev ids. Real ids are checked by lookup.

## UX

`/dev/whatsapp` is a dev tool: shadcn `Table`, `Button`, `Input`, no board.

## Out of Scope

Preferences per kind (11-03); new kinds of message (11-04, 11-06); order messages (epic 09).
