# Plan — Story 13-02

## Implementation Context

Likely files: `apps/api/src/app.setup.ts` (+ spec), `apps/web/middleware.ts` or `next.config.ts` (headers, CSP nonce), `apps/web/app/.well-known/security.txt/route.ts`, `apps/api/test/security-headers.e2e-spec.ts`, `apps/web/__tests__/csp.test.ts`, `.github/dependabot.yml`, `tools/check-pinned-actions.mjs` (+ test), `docs/security/*`.

Execution mode: `STRICT`. Scout: no.

Avoid: changing auth flows; loosening any existing guard.

## Decisions

- CSP report-only in preview first, enforced in production by `CSP_ENFORCE=true` once the preview shows no violation (run checks it).

## Security Questions (for the STRICT review)

- Does any page need `unsafe-inline`/`unsafe-eval` in production? Is the nonce unique per request and never cached by Vercel?
- Is CORS reflecting arbitrary origins anywhere?

## Test Plan

e2e headers and CORS, web CSP test, cookie flags test, pinned-actions test; browser under enforced CSP at 390/1440 fr/en.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; or set `CSP_ENFORCE=false` to fall back to report-only without a deploy of code.
