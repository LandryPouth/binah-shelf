# Conventions

This file captures local conventions that agents should follow before inventing new patterns.

Keep it short, concrete, and easy to scan.

## Naming

- Files:
- Components:
- Services:
- Hooks:
- Tests:
- Routes:
- Database objects:

## Code Style

- Language rules:
- Type safety:
- Error handling:
- Validation:
- Logging:
- Comments:

## Code Quality And DRY

Quality here means **context efficiency**, not style policing. Duplication of one
concept, tangled coupling, and runaway complexity make every future story more
expensive to find and change safely. That is why quality is worth enforcing — for
the agent as much as for humans.

Two kinds of quality, routed differently:

- **Deterministic quality** — lint, format-check, typecheck, duplication detectors
  (jscpd/similarity). Executable and reproducible. Declare it in
  `.coding-flow/config.json` under `validation.quality` so `ai-flow verify`
  runs it and captures the result as proof. A red quality command blocks like a red
  test.
- **Judgment quality** — the right abstraction level, naming intent, justified
  coupling. Subjective and contextual. It stays advisory via the Quality section of
  `/flow-review`; it never becomes a fake-precise merge gate.

On DRY, the most misapplied principle (and worse with an agent):

- Apply the **rule of three** — two similar blocks are not yet a pattern.
- **"Duplication is cheaper than the wrong abstraction"** (Sandi Metz). Coupling
  things that merely look alike raises the blast radius of every future change.
- Duplication is a **signal to review**, never a rule to eliminate on sight. Only
  unify cases that are the same concept and will change together.

## Project Organization

- Prefer:
- Avoid:
- Shared code belongs in:
- Feature code belongs in:
- Test code belongs in:

## UI Conventions

- Component library:
- Styling approach:
- Layout conventions:
- Forms:
- Loading states:
- Empty states:
- Error states:
- Accessibility:

## API And Data Conventions

- API style:
- Request validation:
- Response shape:
- Error shape:
- Data access:
- Transactions:
- Migrations:

## Messages to a user

Story 12-02. Binah Shelf speaks French and English; a sentence is chosen in the reader's language
where it is shown or sent, never stored.

- **API refusals**: `ApiError(status, code, message, details)`. The code is listed once in
  `apps/api/src/common/errors/error-codes.ts` (mirrored in `@binah/shared` `API_ERROR_CODES`, kept
  equal by `error-codes.spec.ts`). `message` stays French, for logs and API clients; the web never
  shows it: `errorText(t, failure)` of `apps/web/lib/api-errors.ts` says `errors.<CODE>` with the
  ICU values of `details`, and `errors.generic` with the request id for a 5xx or an unknown code.
  A new code gets its `errors.<CODE>` sentence in `fr.json` and `en.json` in the same story.
- **Validation**: `VALIDATION_FAILED` lists `{ field, rules, limits? }`; `limits` come from the
  class-validator metadata, never from the value sent. The web says a field with
  `validationText(t, refusal)` from `validation.<rule>`; a rule of the API's own (`districtsMissing`)
  comes first in `rules` and has its `validation.*` sentence.
- **Emails**: one key per email in `apps/api/src/common/mail/messages/{fr,en}.json` (ICU: subject,
  line, button), rendered by `composeMail(to, locale, { key, params, link })`. The recipient's
  language: `User.locale`, else the `Accept-Language` of the request that caused the email, else
  `fr` (`recipientLocale`).
- **Links**: every link sent to a user is built by `webLink(path, locale)` and starts with `/fr` or
  `/en`; none is unprefixed.
- **Later senders** (order emails, WhatsApp notifications): a message is stored or queued as a key
  plus parameters and rendered in the recipient's language at send time, never as a sentence.

## Testing Conventions

- Unit test framework:
- Integration test framework:
- E2E framework: Playwright, in `packages/e2e-tests` (story 14-07). Chromium only, at 390×844 and
  1440×900, in `fr` (journeys 1–3) and `en` (journey 1). Its own database `binah_e2e` on the local
  server, never `binah` nor `binah_test`: the guard (`fixtures/e2e-env.ts`) refuses any other
  database, and any host that is not local, before a write. The database is created if missing,
  migrated and seeded, never dropped; each run brings its own accounts, orders and shop application,
  so `binah_e2e` grows a little each run (drop it by hand when wanted). One run at a time: two runs
  share Page 237, and a `pnpm dev` already running in `apps/web` holds Next's dev lock (the run
  fails at start). The API is built to `apps/api/dist-e2e`, so a dev server watching `dist/` is left alone.
- Test file naming:
- Fixture strategy:
- Commands:

```bash
pnpm run typecheck
pnpm run lint
pnpm run test                                   # includes the e2e fixtures' unit specs, never the journeys
# The journeys: Playwright starts the API and the web on their own ports and stops them after.
# Take the heavy slot first; the servers start inside that same command.
heavy pnpm --filter @binah/e2e-tests test:e2e
# Free ports when the defaults (API 8187, web 3187) are taken:
E2E_API_PORT=8287 E2E_WEB_PORT=3287 heavy pnpm --filter @binah/e2e-tests test:e2e
# local only, when Playwright's own Chromium build is not installed: use one already on the machine
E2E_CHROMIUM=/path/to/chrome-headless-shell heavy pnpm --filter @binah/e2e-tests test:e2e
# The production build under its enforced Content-Security-Policy (story 13-02):
heavy pnpm --filter @binah/e2e-tests test:e2e:csp
```

In CI the journeys run every night at 03:00 UTC and on demand (`.github/workflows/e2e.yml`,
« Run workflow » on `develop`), never on a pull request, each suite in its own job. The HTML reports
are uploaded as the `playwright-report` and `playwright-report-csp` artifacts; reports and traces are never committed.

## Git Conventions

- Branch naming:
- Commit messages:
- PR expectations:
- One story per branch:

## Agent Conventions

- Start with targeted search before broad directory reads.
- Prefer existing helpers and patterns.
- Record meaningful tradeoffs in the story-level `plan.md` Decisions section.
- Record implementation facts in the story-level `tasks.md` `## Result` section.
- Stop instead of guessing when validation, auth, data ownership, or scope is unclear.
