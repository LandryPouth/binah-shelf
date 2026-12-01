# Tasks — Story 03-06

## Status

planned

## Pre-Implementation

- [ ] Check 03-02 has landed on the epic branch; otherwise stop
- [ ] NEEDS RESEARCH of the spec answered from Meta's docs, URL + quote + date in `plan.md` `## Decisions`
- [ ] Check what `@nestjs/webhooks` offers (raw body, HMAC) before writing it
- [ ] Set a worktree-own `TEST_DATABASE_URL` (03-03 runs beside)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing unit tests: signature vectors, status machine
- [ ] Failing e2e: criteria 1–4, 6–8 with signed fixtures
- [ ] Migration; root routes; raw body; webhook controller and service; config refusal
- [ ] `GET /v1/phone-verifications/current`; OpenAPI regenerated
- [ ] Dev script `whatsapp:event` and fixtures
- [ ] Code step: poll, failure and delivered states

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px with the dev script

## Human to-do

- In the Meta app: webhook callback URL `https://<api>/webhooks/whatsapp`, the verify token, subscription to `messages`. Needs a public HTTPS API (epic 12), or a tunnel for a test against Meta's test number.

## Result

### Rollback Notes
