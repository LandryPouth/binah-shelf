# Tasks — Story 03-02

## Status

planned

## Pre-Implementation

- [ ] Check 03-01 has landed on the epic branch and the spec's assumptions are confirmed; otherwise stop
- [ ] NEEDS RESEARCH items of the spec answered from Meta's docs, URL and date in `plan.md` `## Decisions`
- [ ] Read boards Code-whatsapp, Code-whatsapp-mobile, Code-whatsapp-etats-mobile and `apps/api/src/common/mail/`
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing unit tests: phone normalisation, limit rules
- [ ] Failing e2e: criteria 1–5, 8
- [ ] `common/phone-messages`: sender, dev sender, Cloud API sender, module selection
- [ ] Migration `PhoneVerification`; module `phone-verification`; dependency-cruiser rules
- [ ] Application gate in `shops`; OpenAPI regenerated
- [ ] Web step from the boards, all failure states

## Validation

- [ ] Commands of `plan.md` green
- [ ] `cdt` at 390 px and 1440 px; `cdt android` (paste, numeric keyboard), emulator closed after

## Human to-do

- Meta prerequisites of the epic's `## Human prerequisites` before switching the Cloud API sender on.

## Result

### Rollback Notes
