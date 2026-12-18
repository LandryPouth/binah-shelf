# Tasks — Story 09-05

## Status: in-progress

## Pre-Implementation

- [x] 09-04, 10-01, 10-02, 14-04 landed on `develop`; read story.md, epic index, 09-04's module, boards Admin-litige(-mobile)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing tests first: decision rules, admin access (403), 409s
- [ ] Migrations + rollbacks + migration test
- [ ] `OwnerDisputes` (list, detail, decide), admin controller, notification `DISPUTE_DECIDED`, journal kind, env lists
- [ ] Parties' view shows the decision
- [ ] Web: « Litiges » tab, list, detail + decision form, parties' decision block, desk sentence, fr + en; OpenAPI regenerated

## Validation

- [ ] Commands green via `heavy` (one verify at close)
- [ ] Browser 390/1440 fr/en

## Human to-do

## Result
