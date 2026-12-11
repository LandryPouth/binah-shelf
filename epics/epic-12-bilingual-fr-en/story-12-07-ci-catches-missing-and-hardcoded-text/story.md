# Story 12-07 — The CI goes red on missing or hard-coded text

## Status: planned

Mode: **FAST** (tests and one script; no product code). Scout: no. Starts once **12-02** and **12-03** have landed on `develop`; 12-04 to 12-06 landing later keep it green.

After this story the existing `verify` job (`pnpm run test`) fails, naming the key or the file, on: a key present in one catalogue only; an English message that loses an ICU argument or changes `plural` / `select` to plain text; an API error code with no `errors.<CODE>` message; a French string or a `"fr-FR"` / bare `toLocale*()` written in a component.

Files: `apps/web/__tests__/messages-parity.test.ts` (every leaf key of `fr.json` in `en.json` and the reverse), `apps/web/__tests__/messages-icu.test.ts` (same argument names and types per key, through `@formatjs/icu-messageformat-parser` if next-intl's tree resolves it, else a brace parser), `apps/web/__tests__/api-codes.test.ts` (every code of `apps/api/src/common/errors/error-codes.ts` has `errors.<CODE>` in both catalogues; every `new ApiError(` code in `apps/api/src` is in `error-codes.ts`), `apps/web/__tests__/no-hardcoded-text.test.ts` (walks `app/`, `components/`, `lib/` and `packages/ui/src/components`; refuses in JSX text, `placeholder|aria-label|title|alt|label` props and `toast(…)` strings with French markers — accented letters, « le, la, les, des, du, vous, votre » — and `"fr-FR"`, bare `toLocale*()`, `Intl.*` outside `packages/shared/src/format.ts`), its registry `apps/web/__tests__/hardcoded-text-exceptions.ts` (each line with its reason: proper names, the brand), the API mail catalogue parity of 12-02 kept; `apps/web/i18n/request.ts`: `onError` logs a missing key in production, `getMessageFallback` shows the key in development only.
Anchors: `CLIENT_NAMESPACES`, `getRequestConfig`, `error-codes.ts`.
Avoid: the catalogues themselves (except fixing what the tests reveal); comments and test files are never read by the detector.

## Acceptance Criteria

- [ ] Given a key added to `fr.json` only, When `pnpm run test` runs, Then `messages-parity.test.ts` fails naming the key.
- [ ] Given an English message that loses `{count}` or turns a `plural` into text, When the tests run, Then `messages-icu.test.ts` fails naming the key.
- [ ] Given `throw new ApiError(…, 'NEW_CODE', …)` without `errors.NEW_CODE`, When the tests run, Then `api-codes.test.ts` fails naming the code.
- [ ] Given `<span>Réessayer plus tard</span>` in a component, When the tests run, Then `no-hardcoded-text.test.ts` fails naming the file and line; Given the same words in a comment, Then nothing.
- [ ] Given `toLocaleString("fr-FR")` outside the format module, When the tests run, Then the detector fails.
- [ ] Given `develop` after 12-02 and 12-03, When the tests run, Then all four tests are green with a registry where every line has a reason.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Human to-do

## Result

### Rollback Notes

- Revert the commit; only tests and `onError` change.
