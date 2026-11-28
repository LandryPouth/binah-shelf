# Plan — Story 02-05

## Implementation Context

Likely files:
- `apps/api/src/identity/social/{social-auth.service,providers,social.controller}.ts`;
- Prisma: `SocialAccount`, a migration;
- `apps/api/test/social.e2e-spec.ts`, with the provider HTTP mocked (msw or nock);
- `apps/web/app/(reader)/login/…` (buttons, error messages), `apps/web/app/(reader)/complete-email/page.tsx`;
- `apps/web/messages/fr.json`;
- `.env.example`.

Sources: `~/dev/saas/bethl/apps/api/src/auth/{social-auth.service,auth.controller}.ts` (`social/:provider`, `callback`, `link`) and `auth.social-link.spec.ts`.

Execution mode: `STRICT`. Scout pre-step: `no`.

Avoid: Bethl's `social/:provider/link` from a signed-in session and `providers/:id` delete (out of scope); Graph API versions without checking the current one.

Validation focus:
- `state` and PKCE;
- linking only on a verified email;
- no account switch;
- the redirect stays on site;
- hidden when not configured.

## Decisions

- **Server flow, not client SDKs.** No provider script loads on the page, tokens stay server-side, and one flow serves both providers (as in Bethl).
- **Link by email only when the provider verified it.** That closes account takeover through an unverified provider email.
- **Configured providers are discovered from the environment.** Nothing to switch on by hand: once the human adds the keys, the buttons appear.

## Test Plan

- API: Supertest e2e with the providers' token and profile endpoints mocked, one test per criterion and edge case.
- Web: Vitest for the conditional buttons.
- Browser: `cdt` with fake keys and the mocked provider in dev, to check the rendering.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | new user from Google | `apps/api/test/social.e2e-spec.ts::verified new email creates a user` |
| 2 | link to existing account | `apps/api/test/social.e2e-spec.ts::verified matching email links` |
| 3 | unverified email not linked | `apps/api/test/social.e2e-spec.ts::unverified email never links` |
| 4 | bad state | `apps/api/test/social.e2e-spec.ts::state mismatch refused` |
| 5 | hidden without keys | `apps/api/test/social.e2e-spec.ts::unconfigured provider 404`; `apps/web/__tests__/social-buttons.test.tsx` |
| 6 | button at both widths | `cdt` check in `## Result` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; drop `SocialAccount` with the down script.
