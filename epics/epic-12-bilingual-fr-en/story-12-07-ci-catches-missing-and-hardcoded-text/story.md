# Story 12-07 — The CI goes red on missing or hard-coded text

## Status: in-progress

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

## Decisions

- **One module of checks, four tests.** `apps/web/__tests__/text-checks.ts` holds pure functions (parity, ICU arguments, listed and thrown codes, the source scan); each test proves its red case on a fixture, then reads the real files. A helper inside `__tests__/` is never a test file (`include` is `*.test.*`) and is never read by the detector.
- **Brace parser, not `@formatjs/icu-messageformat-parser`.** The package is only in next-intl's tree, not resolvable from `apps/web` (pnpm): the story's fallback. It reads names and types through `plural` / `select` / `selectordinal` branches, styles (`number, ::currency/XAF`), rich-text tags and ICU quoting (`''`, `'{…}'`); a typographic ’ is text.
- **English may pluralise.** French « {count} min » is a plain argument; English says « 1 minute / 2 minutes » with `plural`. So a French `text`/`number` argument may be a `plural`/`selectordinal` in English; a French `plural`/`select` must stay one (the story's red case). Found on 12-03's catalogues: `adminDesk.wait.minutes|hours|days`.
- **The detector parses with `@babel/parser`** (the root's dev dependency, already used by `scripts/check-messages.mjs`); comments live outside the AST, so they are never read. French markers: an accented letter or `«»`, or a word among le, la, les, des, du, vous, votre. Locale rules: the literal `"fr-FR"`, `toLocaleString/DateString/TimeString()` with no argument, any `Intl.*` outside `INTL_MODULES` (empty: `packages/shared/src/format.ts` is outside the scanned folders).
- **Registry by text, not line number.** An exception names the file and the exact text; a line nothing matches any more fails, so the registry cannot outlive its reason. The `(dev)` route group (design gallery, absent in production) is excluded as a folder, with its reason, rather than 31 lines of sample copy.
- **`api-codes.test.ts` overlaps 12-02's `error-codes.spec.ts`** on « every thrown code is listed », as the story asks: the web suite now also fails when a code has no `errors.<CODE>` in either catalogue, naming the catalogue.
- **A missing message** (`i18n/missing-message.ts`): `onError` logs `[i18n] missing message: …` in every environment; `getMessageFallback` returns the key in development and test, and in production the French message if it exists, else an empty string (a reader never sees a key). These are set in `getRequestConfig` (server components) and, since functions cannot cross from a server component to the browser, in the client wrapper `components/shell/client-intl-provider.tsx` (`"use client"`), which `ClientMessages` now renders (review 3). The browser holds only its segment's messages, not the French catalogue: there, a missing message shows nothing in production.
- **Out of the detector's reach, on purpose (review 2).** French held in a variable or an array and shown later (`const items = [{ label: "Accueil" }]`, `const msg = "Réessayer…"; <span>{msg}</span>`), `confirm()`/`alert()` (native dialogs are banned by the design rules and reviewed as such), a setter like `setError("…")`, a `useToast()` destructured, and a prop without a French marker (`placeholder="Search books"`, `aria-label="Fermer"`). Following a value from its declaration to the screen needs data-flow analysis; reading every string in the code would flag ids, keys and routes. Review and the parity of the catalogues catch these; the detector covers what is written where it is shown.
- **ICU checks after review 3.** English's `other` branch must show the number whenever French's does, even when another English branch has `#` (`one {# book} other {books}` is named), for `plural` and `selectordinal`. Rich-text tags must open and close in order within one stretch of text, as formatjs requires. A `select` branch both languages have must show every argument and tag the French one shows; plural branches are not compared (English « one {a book} » legitimately drops `#`).
- **Detector after review 3.** `Intl` through `globalThis`, `window` or `self`; `toast` through a namespace import (`import * as sonner` → `sonner.toast.error(…)`); a string passed through `String(…)` or a string's own method among JSX children; `Intl["…"]` named with its key. `packages/ui/src/hooks` and `packages/ui/src/lib` are scanned too.
- **`ApiError` takes an `ApiErrorCode` (review 3).** A code passed through a variable or a helper escapes `thrownCodes`' regex; typing the constructor's `code` makes `tsc` refuse an unlisted one anywhere (`api-error.spec.ts` holds a `@ts-expect-error` case that goes red if the type is loosened). Every existing call site already passed a listed code.
- **A count may become a plural, a name may not (review 2).** French `{x}` (text) may be an English `plural`/`selectordinal` only when `x` is named like a count (`count`, `n`, `total`, `…Count`…), and a French `number` always may; English's `other` branch must then still show it (`#` or `{x}`), as French does.
- **Built on `develop` before 12-02 and 12-03 landed** (orchestrator's choice): the four real-file assertions need 12-02's `error-codes.ts` and `errors` catalogue and 12-03's full `en.json`; they wait, uncommitted in the worktree, until `develop` brings both (PRs #94 and #96 had red CI on 2026-12-12 evening); then: merge `origin/develop`, calibrate the registry, fix what the tests reveal (on 12-03's tree: `"fr-FR"` in `app/[locale]/(seller)/seller/orders/page.tsx` for `doualaWeekday`, two `Intl.DateTimeFormat` in `components/orders/orders-list.tsx` `sinceMonth`), commit.

## Acceptance Traceability

1. apps/web/__tests__/messages-parity.test.ts::a key added to fr.json only is named, and so is one in en.json only
2. apps/web/__tests__/messages-icu.test.ts::an English message that loses {count}, or turns a plural into text, is named
3. apps/web/__tests__/api-codes.test.ts::a code thrown with no errors.<CODE> message is named, per catalogue
4. apps/web/__tests__/no-hardcoded-text.test.ts::names the file and line of French JSX text; the same words in a comment pass
5. apps/web/__tests__/no-hardcoded-text.test.ts::flags "fr-FR", a bare toLocale*() and Intl.* outside the format modules
6. apps/web/__tests__/no-hardcoded-text.test.ts::app/, components/, lib/ and packages/ui write no French and no locale of their own
2. apps/web/__tests__/messages-icu.test.ts::an English plural or selectordinal that shows # somewhere but not in other is named (review 3)
2. apps/web/__tests__/messages-icu.test.ts::a rich-text tag left open or closed out of order is named, as formatjs would throw (review 3)
2. apps/web/__tests__/messages-icu.test.ts::an English select branch that drops what the French same branch shows is named (review 3)
3. apps/api/src/common/errors/api-error.spec.ts::takes a listed code only, so tsc catches one passed through a variable (proved by `tsc --noEmit`, story 12-07, review 3)
4. apps/web/__tests__/no-hardcoded-text.test.ts::closes the review 3 bypasses: Intl through globalThis or window, a namespace toast, String("…")
6. apps/web/__tests__/client-intl-provider.test.tsx::never shows its key in production, and is logged
6. apps/web/__tests__/messages-parity.test.ts::every leaf key of fr.json is in en.json, and the reverse
6. apps/web/__tests__/messages-icu.test.ts::every English message carries the French one's arguments, with the same types
6. apps/web/__tests__/api-codes.test.ts::every code of error-codes.ts has errors.<CODE> in fr.json and en.json
6. apps/web/__tests__/api-codes.test.ts::every `new ApiError(` code in apps/api/src is in error-codes.ts
6. apps/web/__tests__/no-hardcoded-text.test.ts::every exception and format module has its reason

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Human to-do

## Result

- Helpers, fixture red cases and the missing-message hooks (b58c3d3, ffb14e8); `origin/develop` merged with 12-02 and 12-03 (b54699c, `i18n/request.ts` conflict: 12-03's `en.json` alone, plus 12-07's `onError` and `getMessageFallback`).
- Detector hits fixed (b1ba99d), none excepted: `"fr-FR"` for `doualaWeekday` on the seller's parcels page (the page now hands its app locale; `doualaWeekday` writes through the shared `formatWeekdayInSentence`), the two `Intl.DateTimeFormat` of `sinceMonth` in `orders-list.tsx` (now the shared `formatMonth`, tested in `format.test.ts` in both languages). Parity, ICU and API codes were already green on the merged tree.
- The four real-file assertions committed (aa43ebb), green; the exceptions registry stays empty, one excluded folder (`(dev)`) with its reason.
- Review 2: props are visited inside (toasts, JSX, locales), `generateMetadata` returns are read, ICU counts checked in English's `other` branch, any literal locale given to `toLocale*` is named. No new hit in the real files.
- Review 3: English's `other` branch must show the number French shows there; rich-text tags balanced; `select` branches compared; detector bypasses closed (`globalThis.Intl`, namespace toast, `String("…")`); `packages/ui/src/hooks` and `lib` scanned; `ApiError`'s `code` typed `ApiErrorCode`; client components get the same missing-message handling through `ClientIntlProvider` (key never shown in production). No new hit in the real files or catalogues.
- **Remaining risk:** in the browser a missing message shows nothing in production (the French catalogue is not sent there), where the server shows the French text; parity of the catalogues keeps this from happening.

### Rollback Notes

- Revert the commit; only tests and `onError` change.

## Review findings

### Round 1 — FAIL (detector bypass, then date formats; fresh reviewer) — 1 P1

- [x] P1 apps/web/__tests__/text-checks.ts:276-307 — a string in braces inside JSX passes (`<span>{"Réessayer plus tard"}</span>`, `{ok ? "Enregistré" : "Échec"}`, ``{`Réessayer`}``) — fix: in `visit`, for a `JSXExpressionContainer` whose parent is a `JSXElement`/`JSXFragment`, run `french()` on each `literals(node.expression)`; add the 3 cases to the red-case test — done: braced JSX children are read (strings, ternaries, templates, `+`), comparisons and `&&` tests are not; 3 red cases in `no-hardcoded-text.test.ts`
- [x] P2 text-checks.ts:196-197 — French without accents or marker words passes (`Annuler`, `Mon panier`), and hard-coded English (`Your cart`) — fix: refuse any `JSXText` with at least two letters; register the logo (« Bi », « Shlf ») and dialog « Close » with reasons — done: any JSX text or braced child with a word (two letters) is named, French or English; red cases Annuler / Mon panier / Your cart; the wordmark halves « Bi », « Shlf » and the dialog « Close » registered with reasons; marker words widened (vos, mes, mon, ma, nos, notre, une, aux, avec, pour, dans, sur, est, sont, cette, ces) for props, toasts and metadata
- [x] P2 text-checks.ts:198,223-258 — reader-visible strings not read: object values passed to `toast*` (`description`, `toast.promise` `success`), aliased `toast` import, props `heading`/`description`/`aria-description`, `export const metadata = { title }` — fix: read object values in toast calls and aliases; check every JSX prop with a literal value except a deny list (`className`, `href`, `src`, `id`, `key`, `data-*`, `variant`…); read metadata `title`/`description` — done: object values (toast options, `metadata`), `import { toast as x }` aliases, every prop but a code-prop deny list (`className`, `href`, `variant`, `data-*`…); red case in the test
- [x] P2 text-checks.ts:285-306 — locale rules bypassed: `d?.toLocaleDateString()` (OptionalCallExpression), first arg `undefined`, `"fr"` / `"fr-CM"` literals, `const { NumberFormat } = Intl` — fix: handle Optional* nodes, `undefined` = no locale, flag `/^fr(-[A-Z]{2})?$/` as locale, flag the `Intl` identifier anywhere — done: Optional* calls and members, `undefined` as no locale, `"fr"`/`"fr-XX"` given to `toLocale*`, a bare `Intl` (type names `Intl.X` in TypeScript types are not code); red cases
- [x] P2 apps/web/i18n/missing-message.ts:19-24 — production fallback ignores `error.code`: on `FORMATTING_ERROR` (or a missing key with ICU) it shows raw French ICU on an English page, and `say()` in lib/api-errors.ts:42 no longer recognises the failure — fix: in production return French only for `MISSING_MESSAGE` and only if it has no `{` or `<`, else `""`; tests for `FORMATTING_ERROR` and a message with arguments — done: production gives French only for `MISSING_MESSAGE` and plain text, else « »; `say()` then falls back to `errors.generic`; red test with a formatting error, an argument, a plural and a tag
- [x] P2 text-checks.ts:108-125,142-145 — ICU check misses a lost `#` in plural branches and a missing `other` branch — fix: require `#` in English branches when French has it (at least in `other`); require `other` in every plural/select/selectordinal — done: `icuDetails` reads the `#` of plural/selectordinal branches and the `other` branch; an English plural that drops the French `#` and any plural/select without `other` (either side) are named; red cases; the real catalogues pass
- [x] P3 apps/web/app/api/v1/auth/renew/route.ts:53 — `UPSTREAM_UNAVAILABLE` not in error-codes.ts nor `errors.*`; api-codes.test reads apps/api/src only — fix: add the code, or extend `thrownCodes` to `code: "X"` in apps/web/app/api — done: `routeCodes` reads `code: "X"` in `apps/web/app/api`; new test failed on UPSTREAM_UNAVAILABLE, now in `errors.*` fr and en
- [~] P3 packages/ui/src/components/dialog.tsx:121 — hard-coded « Close » in `DialogFooter` — fix: covered by P2 JSXText rule (translate or register) — registered, not translated: packages/ui has no catalogue and no screen passes `showCloseButton` to DialogFooter; the registry line says a screen must pass its own label first
- [~] P3 no-hardcoded-text.test.ts:55 + `(dev)` exclusion — registry reason only needs >10 chars; whole `(dev)` folder excluded though only `page.dev.tsx` stays out of the build — fix: tighten, or accept in the story with reason — accepted: the reason length is a floor, each line is read in review; `(dev)` is excluded whole because every page there is dev-only and `dev-routes.test.ts` keeps them out of production; narrowing to files imported by `*.dev.tsx` would add a resolver for no reader-visible gain

### Round 2 — FAIL (bypass / ICU; fresh reviewer) — 1 P1

- [x] P1 apps/web/__tests__/text-checks.ts:379-384 — the `JSXAttribute` case ends with `return`, so nothing inside a prop is visited: `onClick={() => toast.error("Paiement refusé")}`, `fallback={<p>Chargement en cours</p>}`, `render={(x) => <li>Aucun livre</li>}`, `value={n.toLocaleString()}`, `locale="fr-FR"`, `new Intl.NumberFormat(l)` in a prop all pass — fix: `break` instead of `return`; red cases for a toast in `onClick`, JSX in `fallback`/`render`, a locale in a prop — done: `break`; red cases (toast in `onClick`, JSX in `fallback`/`render`, `toLocaleString()`, `"fr-FR"` and `Intl` in props)
- [x] P2 text-checks.ts:389-393 — only `const metadata` is read; the object `generateMetadata()` returns is not (`return { title: "Mes commandes" }`) — fix: read the literals of the `return` statements of an exported `generateMetadata`; red case — done: the `return` statements of a `generateMetadata` function (declaration or arrow) are read, never a nested function's; red case
- [x] P2 text-checks.ts:165-167,195-197 — French `{count} livres` against English `{count, plural, one {a book} other {books}}` passes: English no longer shows the number — fix: when French shows `{x}` as text or number and English makes it a plural/selectordinal, English's `other` branch must show it (`#` or `{x}`); red case — done: `shownInOther` in `icuDetails`; red cases `{count} livres` and `{total, number}`; `other {{count} books}` passes
- [x] P3 text-checks.ts:167 — a French text argument that is not a count (`{name} a commandé`) is accepted as an English `plural` — fix: allow `text` → `plural` only for an argument named like a count — done: `text` → `plural` only for a count-like name (`COUNT_NAME`); red case `{name} a commandé`
- [x] P3 text-checks.ts:196 — `#` checked for `plural` only, not `selectordinal` — fix: include selectordinal — done: selectordinal included; red case
- [x] P3 text-checks.ts:242,366-367 — `"fr-fr"`, `"en-US"` given to `toLocale*` pass: a hand-written locale skips the app's — fix: flag any literal locale given to `toLocale*` — done: any string or plain template locale given to `toLocale*`; red cases `"fr-fr"`, `"en-US"`, `` `fr-CM` ``
- [x] P3 out of the contract — French held in a variable or array, `confirm()`/`alert()`, `setError("…")`, `useToast()` destructured, props without a French marker (`placeholder="Search books"`, `aria-label="Fermer"`) pass — fix: state them in `## Decisions` — done: stated in `## Decisions` with the reason
- [x] P3 apps/web/i18n/request.ts — the production fallback covers server components only; client components show next-intl's default (the key) — fix: list it as a remaining risk in `## Result` — done: listed in `## Result` as a remaining risk

### Round 3 — PASS (full diff, blind then earlier findings; fresh reviewer) — 0 P1

- [x] P2 apps/web/__tests__/text-checks.ts:206-208 — an English plural/selectordinal can drop the number in `other` (`one {# book} other {books}` passes) — fix: when French shows `name` in `other` and the English type is plural/selectordinal, require `enDetails.shownInOther.has(name)`; red cases for plural and selectordinal.
- [x] P2 apps/web/components/shell/client-messages.tsx:14 — client components show the raw key in production (no `onError`/`getMessageFallback` on `NextIntlClientProvider`) — fix: a `"use client"` provider wrapper defining `onError={onMessageError}` and `getMessageFallback` (key in development only, plain-text fallback or `""` in production), test rendering a missing key under production NODE_ENV; update the « remaining risk » in Result.
- [x] P3 text-checks.ts:117-124 — ICU check more lenient than formatjs: unclosed English tag (`Read <link>x`) passes; arguments compared as a union across select branches — fix: balance tags with a stack; compare arguments per branch.
- [x] P3 text-checks.ts:448-451 — detector bypasses: `globalThis.Intl…`/`window.Intl…`, namespace toast (`import * as s from "sonner"; s.toast.error("…")`), `<p>{String("Réessayer")}</p>`; `Intl["NumberFormat"]` reported as « Intl.undefined » — fix: catch them (or list each in Decisions with its reason), print computed keys.
- [x] P3 text-checks.ts:235 + apps/api/src/common/errors/api-error.ts:47 — codes passed as variables escape `thrownCodes` — fix: type `ApiError`'s `code` as `ApiErrorCode` so tsc enforces it (or record the limit).
- [x] P3 no-hardcoded-text.test.ts:6 — `packages/ui/src/hooks` and `packages/ui/src/lib` not scanned — fix: add both to `FOLDERS`.
