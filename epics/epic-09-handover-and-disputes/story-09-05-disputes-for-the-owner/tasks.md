# Tasks — Story 09-05

## Status: done

## Pre-Implementation

- [x] 09-04, 10-01, 10-02, 14-04 landed on `develop`; read story.md, epic index, 09-04's module, boards Admin-litige(-mobile)
- [ ] `ai-flow harness preflight --story` (STRICT) — not run in this fork; left for the close

## Implementation

- [x] Failing tests first: decision rules, admin access (404 to anyone but a confirmed admin, 403 without the second factor: the 10-07 desk gate), 409s
- [x] Migrations + rollbacks + migration test
- [x] `OwnerDisputes` (list, detail, decide), admin controller, notification `DISPUTE_DECIDED`, journal kind, env lists
- [x] Parties' view shows the decision
- [x] Web: « Litiges » tab, list, detail + decision form, parties' decision block, desk sentence, fr + en; OpenAPI regenerated

## Validation

- [x] Commands green: the one verify at close, `binah-heavy ai-flow verify --story` (private base), typecheck, test, lint, lint:deps all ok (`.coding-flow/runs/2026-12-18T17-21-41-918Z-verify.json`)
- [x] Browser 390/1440 fr/en

## Human to-do

- [ ] (before: deploy) Meta template `dispute_decided` in fr and en, then set all ten `WHATSAPP_TEMPLATE_*` together (until then the notification is recorded as SKIPPED, as seen in the browser check)
- [ ] (before: deploy) Confirm the owner-absent assumptions in plan.md: sides coherence, escalated-only, `OWN_ORDER`, no contact guard on the reason, 12-month counts by `openedAt`, list cap 200, AC5 answers 404 (10-07 gate) rather than 403
- [ ] (later) Drop the browser-check clone database `binah_s0905_browser` (pg_dump copy of dev `binah`, 09-05 migrations applied, one dispute decided); the guard refuses `DROP DATABASE` from the run

## Result

- API unit: dispute decision rules + shared-rules parity, roles coverage, journal kinds (71 targeted tests green).
- API e2e via `binah-heavy` (private base `binah_s0905_test`): `disputes-admin.e2e-spec.ts` (8), `disputes.e2e-spec.ts`, `identity/privileged-routes.e2e-spec.ts` — 32/32.
- Web: `admin-disputes.test.tsx` (12), `disputes.test.tsx`, nav lists of admin-orders/ideas/journal — 63 green. Typecheck api/web/shared clean; lint, check-messages, native, tokens, api-check (OpenAPI fresh), depcruise OK.
- Browser (`binah-heavy binah-serve` on a clone of dev data, cdt, isolated contexts): « Litiges » list and detail at 1440 and 390 px in /fr and /en, no console error; desk sentence « 1 litige à trancher. » linked; decision « Rembourser ces livres · en faveur du lecteur » recorded through the mobile drawer → Dispute DECIDED/REFUND_ITEMS/SHOP, journal `DISPUTE_DECIDED` with before/after, two notifications (SKIPPED without template); reader.en sees the decision and the reason under the Binah Shelf entry. Found and fixed: French guillemets in two English strings.
- Review: STRICT, two fresh reviewers in a row PASS (round 1 security / bypass: 0 P1, 2 P2, 4 P3; round 2 tests / spec: 0 P1, 4 P2, 9 P3), every finding fixed with its test (plan.md `## Review findings`). Round 2 added `GET /v1/admin/disputes/count` (the desk's sentence) and `disputeId` on a dispute's journal line (opens it in « Litiges », even once decided).
- Close: the first verify failed on `lint:deps` (the e2e imported `disputes.service`, outside `disputes/public`): the e2e now deletes the reader through `AccountDeletionHooks`, as the account deletion does; the second verify is green.
- Remaining risks: the refund itself waits for epic 08 (08-07 reads `outcome` / `refundItemIds`).

### Rollback Notes

- Revert the merge, then `apps/api/prisma/rollbacks/20261218200100_dispute_decided_kinds.down.sql` before the reverted code starts, then `20261218200000_dispute_decisions.down.sql` once it is up (each in one transaction; lossy, as their headers say). Decided disputes keep `DECIDED` and their outcome; applied again, the migration gives them a whole decision back and validates `Dispute_decision_whole`.
