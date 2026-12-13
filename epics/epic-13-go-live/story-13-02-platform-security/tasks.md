# Tasks — Story 13-02

## Status: planned

## Pre-Implementation

- [ ] 13-01 landed; read spec.md, plan.md; `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing tests first (headers, CORS, CSP nonce, cookies, pinned actions)
- [ ] API headers and CORS, web CSP and headers, security.txt, dependabot, docs/security

## Validation

- [ ] Commands green via `heavy` (one verify at close); browser under enforced CSP, 390/1440 fr/en

## Human to-do

- [ ] (before: deploy) Give a working contact address for `security.txt` (`SECURITY_CONTACT`); create `security@<domain>` once the domain exists.
- [ ] (before: deploy) Turn on Dependabot alerts in the repository settings; check « Require actions to be pinned to a full-length commit SHA ».
- [ ] (before: deploy) FIDO2 keys or 2FA on GitHub, Vercel, Render, the database provider, Cloudinary, Sentry, Meta, Resend, DeepL, UptimeRobot.

## Result

### Rollback Notes
