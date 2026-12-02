# Story 03-06 — Le webhook WhatsApp : savoir si le code est arrivé

## User Value

When WhatsApp cannot deliver the code (the number has no WhatsApp, or the message failed later), the seller sees it on the code step within seconds, instead of waiting for a code that never comes. When it is delivered or read, the step says so. Meta tells Binah Shelf through a signed webhook; nothing else can write those statuses.

**Must land first:** story 03-02 (the `PhoneVerification` row and its `providerMessageId`). Runs beside story 03-03.

Decision (human, 01/12/2026): build the signed Meta webhook in epic 03, as its own story rather than inside 03-02, so that 03-02 stays one focused pass (Small) and the new trust boundary gets its own STRICT review.

## Requirements

- Two routes outside `/v1`, added to `ROOT_ROUTES` (`apps/api/src/app.setup.ts`), as the architecture plans for provider callbacks:
  - `GET /webhooks/whatsapp` — Meta's verify handshake: `hub.mode=subscribe` and `hub.verify_token` equal to `WHATSAPP_VERIFY_TOKEN` (constant-time) → answers `hub.challenge` as plain text; anything else → 403.
  - `POST /webhooks/whatsapp` — Meta's events:
    - the signature `X-Hub-Signature-256: sha256=<hex>` is the HMAC-SHA256 of the **raw** body with `WHATSAPP_APP_SECRET`, compared in constant time; missing or wrong → 401 and nothing read; the JSON is parsed only after the check;
    - body size capped (e.g. 256 KB → 413); unknown fields ignored, the payload validated with a schema before use;
    - only `statuses` entries for this app's phone number ID are used; messages from users and every other field are acknowledged and dropped (epic 11 decides what to do with them).
- Idempotency and replay:
  - table `WhatsAppEvent` (one migration): a unique key (`wamid` + `status` + Meta's `timestamp`), `receivedAt`; a second delivery of the same event → 200, no change;
  - an event older than 24 h (Meta's `timestamp`) or for a `wamid` no code knows → 200, recorded, no change;
  - statuses only move forward (`sent → delivered → read`, or `failed` from `sent` or pending); a late `delivered` after `failed` changes nothing, and a `failed` after `delivered` or `read` changes nothing either (décidé par l’humain le 02/12: delivered is final);
  - the route always answers 200 quickly once the signature is valid, so Meta does not retry forever; processing errors are logged without the payload.
- `PhoneVerification` gains `deliveryStatus` (`SENT`, `DELIVERED`, `READ`, `FAILED`), `deliveryError` (a stable constant: `NOT_ON_WHATSAPP`, `UNDELIVERABLE`, `OTHER`), `deliveryUpdatedAt`; Meta's error codes are mapped (the exact codes from research).
- `GET /v1/phone-verifications/current` (signed in, own only) → `{ phoneMasked, expiresAt, resendAfter, deliveryStatus, deliveryError }`; the code step polls it every 3 s for 60 s after a send (then stops), and:
  - `FAILED` + `NOT_ON_WHATSAPP` → the board's state « Ce numéro n'a pas WhatsApp. » (Code-whatsapp-etats-mobile) with « Utiliser un autre numéro » and « Être rappelé par l'équipe »;
  - `FAILED` otherwise → « WhatsApp n'a pas pu remettre le code. » with « Renvoyer » (not counted against the account's hourly limit nor the 60 s wait; the per-number cap still counts it; « pas de WhatsApp » stays counted: décidé par l’humain le 02/12) and « Être rappelé par l'équipe »;
  - `DELIVERED` / `READ` → a quiet line « Remis sur WhatsApp ✓ » under the boxes.
- Dev without Meta:
  - a signed fixture set (`apps/api/test/fixtures/whatsapp/*.json`: delivered, read, failed-not-on-whatsapp, failed-other, a user message, a foreign phone number ID);
  - a script `pnpm --filter api run whatsapp:event -- <fixture> --wamid <id>` that signs the fixture with the dev `WHATSAPP_APP_SECRET` and posts it to the local API; with the dev transport, the `wamid` is a fake id the dev sender prints, so the whole flow is playable locally.
- Configuration: `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` in `.env.example` (no values). In production, the API refuses to start when the Cloud API sender is configured without them; without the Cloud API sender, the webhook routes answer 404.

NEEDS RESEARCH (at story start, URL + quote + date in `plan.md` `## Decisions`): the webhook payload shape for message statuses (`entry[].changes[].value.statuses[]`, `metadata.phone_number_id`), the signature header and what exactly is signed, the verify handshake parameters, Meta's retry policy, and the error codes for a number without WhatsApp and other delivery failures.

## Acceptance Criteria

- [x] Given `GET /webhooks/whatsapp` with the right verify token, when called, then it answers the challenge as text; with a wrong token, 403.
- [x] Given a status event signed with the app secret, when posted, then the matching code's `deliveryStatus` changes; given the same body with a wrong, missing or `sha1` signature, then 401 and nothing changes.
- [x] Given the same signed event posted twice, when processed, then one `WhatsAppEvent` row and one change; given an event older than 24 h or for an unknown `wamid`, then 200 and no change.
- [x] Given `failed` then a late `delivered` for the same code, when processed, then the status stays `FAILED`.
- [x] Given a signed `failed` event « not on WhatsApp » posted by the dev script while the code step is open at 390 px and 1440 px, when the next poll runs, then the board's « Ce numéro n'a pas WhatsApp » state shows.
- [x] Given a body over the size cap or invalid JSON with a valid signature, when posted, then it is refused without a crash and without the payload in the logs.
- [x] Given production with the Cloud API sender and no app secret, when the API starts, then it refuses, naming the variable; given no Cloud API sender, then `POST /webhooks/whatsapp` answers 404.
- [x] Given a code of user A, when user B calls `GET /v1/phone-verifications/current`, then B sees only their own.

## Edge Cases

- Meta batches several statuses in one body → each is processed on its own; one bad entry does not drop the others.
- Clock skew: Meta's timestamp slightly in the future → accepted within 5 minutes.
- The secret is rotated → one deploy with the new secret; events signed with the old one are refused (Meta retries).
- A burst of events → the throttler does not apply to this route (Meta's IPs), the signature does.

## UX

Board Code-whatsapp-etats-mobile (« Pas de WhatsApp sur ce numéro »), Code-whatsapp and Code-whatsapp-mobile for the delivered line.

## Out of Scope

- Incoming messages from users, notification templates (epic 11); SMS fallback (later).
