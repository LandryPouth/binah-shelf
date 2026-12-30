# Tasks — Story 13-03

## Status: in-progress

## Pre-Implementation

- [ ] 13-01 landed; read spec.md, plan.md, `docs/product/dossier-technique.md` §16.2, the law's public text (n° 2024/017); `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing tests first (three sign-up paths, guard coverage, register test)
- [ ] Migration, guard, sign-up and OAuth acceptance, pages, footer, publisher, docs/legal; fr + en

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser 390/1440 fr/en (email sign-up, Google acceptance step on the dev provider)

## Human to-do

- [ ] (before: deploy) Give the publisher identity for `publisher.ts`: name, address in Cameroon (or domiciliation), publication director, contact; decide whether the activity runs as a company before launch.
- [ ] (before: deploy) Have a Cameroonian lawyer review the terms, privacy policy, notice, the processing register (law 2024/017: prior authorisation art. 19, transfers outside Cameroon art. 32 — Vercel, Render, the database, Cloudinary, DeepL, Sentry, Resend, Meta are outside Cameroon), then turn off the « Version provisoire » flag.
- [ ] (before: deploy) Fill `docs/legal/processors.md` with each provider's region and accept or download its DPA.

## Result

### Rollback Notes
