# Tasks — Story 03-06

## Status

done

## Pre-Implementation

- [x] Check 03-02 has landed on the epic branch; otherwise stop (develop 3ee9b8c holds it)
- [x] NEEDS RESEARCH of the spec answered from Meta's docs, URL + quote + date in `plan.md` `## Decisions`
- [x] Check what `@nestjs/webhooks` offers (raw body, HMAC) before writing it (not used: see Decisions)
- [x] Set a worktree-own `TEST_DATABASE_URL` (03-03 runs beside): `binah_e0306` / `binah_e0306_test`
- [x] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing unit tests: signature vectors, status machine
- [x] Failing e2e: criteria 1–4, 6–8 with signed fixtures
- [x] Migration; root routes; raw body; webhook controller and service; config refusal
- [x] `GET /v1/phone-verifications/current`; OpenAPI regenerated
- [x] Dev script `whatsapp:event` and fixtures
- [x] Code step: poll, failure and delivered states

## Validation

- [x] Commands of `plan.md` green (`ai-flow verify`, 2026-12-02T02-06-45 run: passed, Coverage: evidence)
- [x] `cdt` at 390 px and 1440 px with the dev script

## Needs you

- [x] (done by the human on 02/12: DROP TABLE, ALTER TABLE, DELETE 1; status showed it not applied; deploy re-applied it; diff empty) Test the migration's rollback (the guard refuses `DROP TABLE` / `DROP COLUMN` to agents). On the story's own database only, from `apps/api` in the worktree, then re-apply:

  ```bash
  cd /home/landry_pouth/dev/saas/binah-shelf-worktrees/story-03-06-whatsapp-webhook/apps/api
  psql "$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"')" -v ON_ERROR_STOP=1 -1 -f prisma/rollbacks/20261202090000_whatsapp_delivery.down.sql
  npx prisma migrate status   # expects 20261202090000_whatsapp_delivery not yet applied
  npx prisma migrate deploy   # re-applies it
  npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script   # expects an empty migration
  ```

  `DATABASE_URL` of that worktree's `apps/api/.env` is the story's database `binah_e0306` (check before running). It drops the delivery statuses and the `WhatsAppEvent` rows of that dev database only; `migrate deploy` puts the schema back (the rows stay lost).

## Human to-do

- [ ] (before: deploy) In the Meta app: webhook callback URL `https://<api>/webhooks/whatsapp`, the verify token (the value of `WHATSAPP_VERIFY_TOKEN`), subscription to the `messages` field. Needs a public HTTPS API (epic 12), or a tunnel for a test against Meta's test number.
- [ ] (before: deploy) Set `WHATSAPP_APP_SECRET` (Meta app > Settings > Basic > App secret) and `WHATSAPP_VERIFY_TOKEN` (a random value of your choice, e.g. `openssl rand -hex 24`) in the API's production environment: with the Cloud API variables set, the API refuses to start without them.

## Result

- Webhook `GET`/`POST /webhooks/whatsapp` (root route, out of OpenAPI): handshake with a constant-time token check; HMAC-SHA256 over the raw bytes (own reader before the JSON parser, 256 KB cap → 413, compressed → 415), constant-time; JSON parsed after the check (400 if not JSON), payload validated with zod per status, only our phone number id's `statuses` read; always 200 once signed. Replay guard `WhatsAppEvent` (unique message id + status + Meta time), 24 h window and 5 min skew, forward-only update in the database condition. No throttling, no CSRF origin check on that POST, the signature is the gate.
- Migration `20261202090000_whatsapp_delivery` (+ rollback script, not run: see Needs you): `PhoneVerification.deliveryStatus` / `deliveryError` / `deliveryUpdatedAt` (TEXT + CHECKs, backfill `SENT` for sent rows), table `WhatsAppEvent` (with Meta's `errorCode`) (no personal data, purged after 3 days by the daily job).
- `GET /v1/phone-verifications/current` (session's account only). A code reported `failed` is not counted by the limits (« Renvoyer » at once) and opens the callback.
- Config: production with the Cloud API sender refuses to start without `WHATSAPP_APP_SECRET` / `WHATSAPP_VERIFY_TOKEN` (named, no value); dev sender: on only with `WHATSAPP_APP_SECRET`, else 404. OpenAPI export checked with an empty environment (no NODE_ENV, no `.env`): identical document.
- Dev: fixtures `apps/api/test/fixtures/whatsapp/*.json`, script `pnpm --filter api run whatsapp:event -- <fixture> --wamid <id>` (local API only), the dev sender prints the fake `wamid`.
- Web: the code step polls every 3 s for 60 s after a send: « Ce numéro n’a pas WhatsApp » (board state), « WhatsApp n’a pas pu remettre le code » (Renvoyer + Être rappelé), « Remis sur WhatsApp ✓ ».
- Tests: unit `signature.spec.ts`, `delivery-rules.spec.ts`, `config.spec.ts`, `whatsapp-event.spec.ts` (red first: modules missing; then breaking the compare or the forward rule turns them red); e2e `test/phone-verification/whatsapp-webhook.e2e-spec.ts` (11, 15 after the review fixes); web `phone-code.test.tsx` (+5, red when the poll is removed). `cdt`: the dev script's `failed-not-on-whatsapp` showed the board state at 390 and 1440 px; `failed-other` then « Renvoyer » then `delivered` at 1440 px. API log of the session: no number, no message id, no payload.
- Review fixes (02/12, STRICT review P2 1, P3 10, and the human's decisions recorded in `plan.md`): « pas de WhatsApp » stays counted and only the account's hourly limit and 60 s wait are freed by other failures (P2-1, P3-9); delivered is final (Q2); the code step polls its own send `?id=` (P3-1) with a `setTimeout` chain, one question at a time, aborted on cleanup (P3-2, P3-10); early statuses applied once the `wamid` is stored (P3-3); `raw-body.spec.ts` (P3-4); refused webhook requests throttled per address, log sampled (P3-5); TEXT + CHECK (P3-6); `meta-constants.ts` (P3-7); the dev script fails when the status was not applied (P3-8). Red first: `delivery-rules.spec.ts`, `failure-limiter.spec.ts`, `whatsapp-event.spec.ts`, web `phone-code.test.tsx` (3 new/changed); the 3 new behaviour e2e turned red with the fix reverted (FREED including NOT_ON_WHATSAPP, no `applyPending`, failed from any); `raw-body.spec.ts` red with its two streaming branches broken. Databases `binah_e0306` and `binah_e0306_test` rebuilt by the human from the edited migration (`migrate deploy`, 12 migrations).
- Browser note: on `localhost`, the session cookies are shared with other dev servers of the machine (cookies ignore the port): the first try lost its session mid-poll (refresh 401), the second went through.

### Rollback Notes

- Unregister the webhook URL in the Meta app first (or Meta retries a 404 for 36 h), revert the merge, then run `apps/api/prisma/rollbacks/20261202090000_whatsapp_delivery.down.sql` (runbook in its header): drops `WhatsAppEvent`, the three columns and their three CHECKs, and forgets the migration. Lossy for delivery statuses only; codes keep working (03-02 never read them).
- Files: `apps/api/src/app.setup.ts`, `src/common/http/raw-body.ts`, `src/common/phone-messages/*` (error table moved to `whatsapp-errors.ts`, dev sender prints the wamid), `src/phone-verification/**`, `prisma/*`, `apps/web/components/onboarding/phone-code-step.tsx`, `apps/web/lib/phone-verification.ts`, `fr.json` (`phoneCode`), generated OpenAPI files.
