# Plan — Story 14-02

## Implementation Context

Bethl sources: `apps/api/src/common/text-guard/{text-guard,text-guard.cases}.ts`, `text-guard.spec.ts`; `apps/web/lib/plain-text-guard.ts`.

Binah targets: `apps/api/src/common/text-guard/*`, `apps/api/src/common/validation/*` (decorator), `apps/api/src/listings/seller-listings.dto.ts`, `apps/api/src/shops/storefront.dto.ts`, `apps/api/src/common/errors/api-error.ts` (codes), `packages/shared/src/text-guard-cases.ts` (if shared), `apps/web/lib/plain-text-guard.ts`, the seller listing and storefront form components, `apps/web/messages/{fr,en}.json` (`contactGuard`), regenerated OpenAPI.

Execution mode: `STRICT` (refuses seller input: a false positive blocks an honest seller). Scout pre-step: no.

## Decisions

- **The API decides, the web warns**, as in bethl.
- **ISBN, edition years, page counts and prices are allowed**: books are described with numbers; each gets a case.
- **`district` is not guarded**: a district name holds no contact detail worth the false refusals. (The address was left free here too until the owner's decision of 12/12/2026 below.)
- **Two copies of the rule, one case list** (implementation): the API's `common/text-guard/text-guard.ts` decides and the web's `lib/plain-text-guard.ts` warns; the API build does not compile `packages/shared` (see `text.ts`), so the rule is copied as bethl does, and only the cases live in `packages/shared/src/text-guard-cases.ts` (`TEXT_GUARD_CASES`), run by both suites.
- **`@PlainText({ max, multiline, kinds })`**: each field keeps its own length rule (`@ListingText`, `@CharLength`), counted like the database, and the guard says only contact details; `max` (review round 2) lets the guard skip a value longer than twice the field's limit, which the length rule refuses anyway, so a long body never stalls the API; `kinds` limits the reasons looked for (the shop name). One class-validator rule per reason, named `TEXT_CONTAINS_PHONE|LINK|EMAIL|HTML`, so the 400's `details[].rules` carries the code (the error envelope is unchanged).
- **Binah additions to bethl's rule**: an ISBN-13 (978/979, hyphens or spaces) or ISBN-10 (hyphens, X allowed) with a **valid check digit** becomes a word before the phone scan (a wrong check digit is still a phone); a comma followed by a space ends a run of digits (« Tome 12, 2019, 352 pages » was 9 digits); opening hours « 08.00-19.00 » are not a phone. A random 10-digit number passes the ISBN-10 check 1 time in 11: accepted, Cameroon numbers have 9 digits (12 with 237, caught by the prefix).
- **The application's tagline is guarded too** (beyond the spec's list): it becomes the storefront's tagline at approval, so leaving it open was a way around the storefront rule. The onboarding field warns like the others.
- **« Refused only when edited »**: the storefront already sends only the fields changed; the listing editor now leaves an unchanged saved description out of its `PATCH` (`lib/my-books.ts`), and the API leaves an absent description as it is. An application draft whose saved tagline holds a number is refused at its next autosave until the tagline is fixed (drafts are rare and the warning shows why).
- **Story 04-11's « HTML kept as text » in « À propos » is superseded**: `test/storefront.e2e-spec.ts` sent `<b>…</b>` and a link in `about` and expected them kept; this story's spec refuses both (criterion 2). The assertion now checks the refusal (400, nothing journaled) and the paragraph tidying with plain text; the test is not loosened, its HTML expectation is inverted by the new rule.
- **Web messages**: `contactGuard` in `fr.json`. `en.json` does not exist on develop yet (story 12-01): the same key with the English copy is added when develop brings it; until then criterion 5 is proved in French only (see Result).

- **Owner's decisions, 2026-12-12** (the three needs-decision items of rounds 1 and 2):
  1. **Book title, author and publisher** (`BookFieldsDto`): links, emails and phones refused (HTML too, as every guarded text); years, tome numbers and other plain numbers pass with the same exemptions as the other texts. An author's dates (« 1802-1885 ») are years: `YEARS_ONLY` now reads 1500–2099.
  2. **Pickup address** (storefront `address`, application `address`): the full guard. House, lot and PO box numbers pass (realistic Cameroonian addresses in the shared cases). Reaching the shop will go through a future in-app chat, a separate epic.
  3. **Shop name** (storefront `name`, application `name`): phones and emails refused (`kinds: ['phone', 'email']`); a domain-like name (« Librairie.cm ») stays. Its cases are `SHOP_NAME_GUARD_CASES`, run by both suites.

## Test Plan

- TDD: port bethl's cases first (red on the empty module), then add binah cases (ISBN-10/13, « 352 pages », « 12 000 F », +237 forms, wa.me).
- e2e: listing create/update and storefront save refuse each reason, accept the book-numbers text.
- Web Vitest: the field warning in fr and en; same verdicts as the API on the shared cases.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | phone refused on listing create and update, nothing saved | `apps/api/test/contact-guard.e2e-spec.ts::listing description with a phone: 400 TEXT_CONTAINS_PHONE on create and on update, nothing saved` |
| 2 | each reason on storefront, own code | `apps/api/test/contact-guard.e2e-spec.ts::storefront texts: each reason refused with its own code, book numbers and hours accepted` |
| 3 | book numbers allowed | `apps/api/src/common/text-guard/text-guard.spec.ts::isbn, years, pages, prices: the numbers a book is described with stay accepted`; `apps/api/test/contact-guard.e2e-spec.ts::the numbers a book is described with are accepted` |
| 4 | same verdicts | `apps/api/src/common/text-guard/text-guard.spec.ts::shared cases (TEXT_GUARD_CASES of @binah/shared, also run by the web)`; `apps/web/__tests__/plain-text-guard.test.ts::shared cases: the same verdict as the API (TEXT_GUARD_CASES of @binah/shared)` |
| 5 | live warning, « Enregistrer » still sends | `apps/web/__tests__/listing-form-guard.test.tsx::a phone in the description: the warning appears under the field once typing pauses`; `…::« Enregistrer » still sends: the form's own checks never refuse a contact detail, the API decides`; `…::on /en the same warning is said in English (the form's own words stay French until listingForm is translated)` (en.json `contactGuard`, after merging 12-01); browser /fr, outside verify (see tasks.md Result) |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. No migration; saved texts untouched.

## Review findings

### Round 1 — FAIL (security / bypass), HEAD f449114

- [x] P1 apps/api/src/common/text-guard/text-guard.ts:28 (+ apps/web/lib/plain-text-guard.ts) — « 699, 12, 34, 56 », « 699, 123, 456 », « 6 99, 12 34 56 » pass: the ", " run split keeps each chunk under 8 digits — fix: after the per-run scan, join runs separated only by ", " and test the joined string as a phone; keep the allowance only when each part is a year, a 1–4 digit count or an ISBN; add the inputs to TEXT_GUARD_CASES as phone.
- [x] P1 text-guard.ts looksLikePhone — full dates refused as phones: « Parution 10/12/2024 », « édité le 24-12-2024 », « fermé du 24.12.2024 », « Fermé du 24/12/2024 au 02/01/2025 » — fix: exempt DD[./-]MM[./-](19|20)YY and ranges of such dates like TIMES_ONLY; shared cases for each form.
- [x] P1 apps/api/src/shops/delivery-settings.dto.ts:120-126 — pickup note (shown on every book page, receive.tsx:42) unguarded: « appelez le 699 12 34 56 avant de venir » — fix: @PlainText() on PutPickupDto.note and OrdersPauseDto.note (148-154), warning in delivery-settings.tsx, e2e test.
- [x] P2 DIGIT_RUN / normalize — en dash, em dash, U+2010/2011/2212, « · », « : », « | », « * » between digits pass; « 699 12 34 + 56 » passes — fix: map \p{Pd}, U+2212, · to "-" in normalize, accept ":" between digits; cases.
- [x] P2 text-guard.ts:25-26 LINK_DOMAIN — linktr.ee/x, monsite.store, .blog, .dev, .ng, « monsite。cm » pass — fix: add ee|store|blog|dev|ng|page|gg|pro|net (+ linktr.ee), map U+3002, U+FF0E, U+FF61 to ".".
- [x] P2 apps/web/lib/seller-store.ts:147 and apps/web/lib/shops-client.ts:196 — an API contact refusal on storefront/application shows a generic French message (also on /en) — fix: reuse refusedContact for changes.tagline|about|hours and the application tagline, in both languages.
- [x] P2 catalog/book-fields.dto.ts:16-25 — book title/author/publisher unguarded (an edition is shared by every shop) — OWNER DECISION asked (guard links/emails/phones there?); — fixed (owner, 2026-12-12): `@PlainText` on title, author and publisher, cases in TEXT_GUARD_CASES, e2e, warnings in the listing form.
- [x] P3 combining marks (\p{Mn}) between digits pass — fix: strip \p{Mn} (NFKD) before scanning digits.
- [~] P3 missing-space typos refused as links (« Très bon état.Me contacter », « Fini.Co », « Dr.Me ») — fix: part before the dot ≥ 2 chars and the domain followed by "/", space or end; cases. — kept refused on purpose: a Title-case or length exception would let « page237.Me » through; the warning names the link and a space fixes it; noted in spec Edge Cases.
- [x] P3 ISBN-10 with spaces « 2 07 036822 X » refused; « Harry Potter 1.2.3.4.5.6.7.8 » refused — fix: accept spaced ISBN-10 (check digit), consider dotted short counts; cases.
- [x] P3 a number split across fields is not caught — accept as a known limit in spec Edge Cases. — noted in spec Edge Cases.
- [x] P3 pickup `address` stays free by decision but is shown to readers — OWNER DECISION asked (guard +237 / 9-digit mobiles there?); note it. — fixed (owner, 2026-12-12): full guard on the storefront and application address, Cameroonian addresses as ok cases, e2e, warnings in the storefront editor and onboarding.
- [x] P3 tasks.md bookkeeping: « Commands of plan.md green » unticked while Result says verify passed — tick it once verify is green.

### Round 2 — FAIL (security / bypass), HEAD 24aa371 — 6 P1

Line numbers refer to apps/api/src/common/text-guard/text-guard.ts; every fix applies to the web copy apps/web/lib/plain-text-guard.ts too, with the cases added to TEXT_GUARD_CASES.

- [x] P1 text-guard.ts:52,75 — spaced ISBN-10 exemption swallows phones (`237 699 12 34 56`, `6991234567`, `WhatsApp 6 99 12 34 56 7 (sans le 7)`, `ISBN 699123456-7` pass) — fix: exempt an ISBN-10 only right after « ISBN »/« ISBN-10 » or hyphenated in 4 groups; keep bare 978/979 ISBN-13; never let the « isbn » substitution sit inside a longer digit run. — fixed: ISBN_10_AFTER_WORD / ISBN_10_GROUPS (spaces only after « ISBN »), lookarounds keep the substitution out of a longer run; 4 cases.
- [x] P1 text-guard.ts:105 chainIsPhone — a year/date anywhere in a comma chain clears it (`2024, 699, 12, 34, 56`, `24/12/2024, 699, 12, 34, 56`) — fix: split the chain at year/date pieces and test each segment between them as a phone. — fixed: listIsPhone splits at year/date pieces, segmentIsPhone judges each stretch; 3 cases.
- [x] P1 text-guard.ts:30,32 DIGIT_RUN/COMMA_GAP — punctuation not counted as separator (`699;12;34;56`, `699 , 12 , 34 , 56`, `699'12'34'56`, `~ # = & % ^ \ ⁄ ∕`) — fix: any 1–3 run of non-letter non-number chars joins digits (e.g. `/\d(?:[^\p{L}\p{N}]{0,3}\d)*/gu`), exemptions judge the joined run. — fixed: DIGIT_RUN joins on any 0–3 non-letter non-digit chars; LIST_SEPARATOR (« ; », newline, comma with a space) splits pieces inside the run, COMMA_GAP gone; 13 cases.
- [x] P1 text-guard.ts:132,140 — unicode: blank fillers (U+2800, U+3164, U+FFA0, U+115F, \p{Zs}) and non-NFKC digits (dingbats U+2776–2793, Arabic-Indic, Devanagari, any \p{Nd}) pass — fix: map every \p{Nd} to ASCII, dingbat/circled digits via table, fillers to space, in scanText. — fixed in scanText: fillers and \p{Zs} to space, dingbat table, every \p{Nd} to ASCII; 7 cases.
- [x] P1 plain-text.decorator.ts:21, text-guard.ts:22,25 — DoS: guard runs 4×/field before length, EMAIL and LINK_DOMAIN backtrack O(n²) (`"a.".repeat(25000)` = 3.6 s per call) — fix: pass the field max to @PlainText and skip the guard when value > ~2×max (length rule refuses), compute the reason once per value, bound the regex quantifiers; add a timing regression test. — fixed: `@PlainText({ max })` on every field, skips values over 2×max (length rule refuses), one-value memo so the 4 rules run the guard once, bounded EMAIL/LINK quantifiers, after-text sliced to 12 chars; timing test on 5 inputs of 50k (old 3.8 s → 24 ms).
- [x] P1 apps/api/src/shops/delivery-settings.dto.ts:56 — delivery-zone district names are public (delivery-options.ts:45) and unguarded (`districts: ["Bastos 699 12 34 56"]`) — fix: @PlainText each element (each-aware variant) + e2e + web warning. — fixed: `@PlainText({ max: DISTRICT_MAX }, { each: true })`, e2e in contact-guard.e2e-spec.ts, zone editor warns while typing and names the API refusal (`zones.<n>.districts`), web test.
- [x] P2 text-guard.ts:45 TIMES_ONLY — `Ouvert 6.55-12.34-5.56` hides 655 12 34 56 — fix: cap a times-only run at 2 times (or apply only to hours/pickup fields). — fixed: isOpeningHours takes 2 or 4 times in increasing order (« 08.00-12.00 / 14.00-18.00 » stays ok); 2 cases.
- [x] P2 EMAIL — `page237 @ gmail . com`, `écrivez page237@gmail` pass — fix: spaces around @ and dots; refuse @(gmail|yahoo|hotmail|outlook|icloud) without TLD. — fixed: EMAIL_SPACED (known TLDs) and EMAIL_PROVIDER; 2 cases.
- [x] P2 LINK_DOMAIN — `goo.gl/abc`, `bit.do/abc`, `monsite.ci`, `monsite.sn`, `monsite⸳cm` (U+2E33) pass — fix: refuse any domain-looking word followed by `/`; add ci, sn, gl, do, to, ai; map U+2E33/U+2024 to `.`. — fixed: LINK_PATH (domain-looking word + `/`), TLDs ci, sn, gl, do, to, ai, U+2E33/U+2024 to `.`; 5 cases.
- [x] P2 storefront.dto.ts:36 shop `name` unguarded (`Page 237 · 699 12 34 56`) — needs-decision: owner question added next to the address one; do not guard until answered. — fixed (owner, 2026-12-12): phones and emails refused on the storefront and application name, SHOP_NAME_GUARD_CASES, e2e, warnings.
- [x] P3 social handles (`instagram : @page237`, `facebook/page237`) — fix: refuse `@[\w.]{3,}` or `platform/handle` after a platform word (instagram, insta, ig, tiktok, facebook, fb, snap, telegram, x, twitter), or document in Out of Scope. — fixed: SOCIAL_HANDLE after a network name (@handle or /handle), reason link; « Suivez-nous sur Instagram pour… » stays ok; bare « @page237 » documented in Edge Cases.
- [x] P3 « 3 500, 4 500 » refused — let a chain pass when every piece is a THOUSANDS group followed by a currency; else document in Edge Cases. — fixed: a list of THOUSANDS pieces round to the fifty with a currency right after passes; « 69 912, 3 456 F » still phone; documented in Edge Cases.
- [x] P3 `appelez 699 123 000 F` passes via the amount exemption — document in Edge Cases. — documented in spec Edge Cases.
- [x] P3 tasks.md Result: strike the stale « Not done here: the English copy… French only » line. — struck.
- [x] P3 first browser check used Playwright headless — note it in tasks.md; later checks are cdt (no action beyond the note). — noted in tasks.md.

Owner questions (14-02): all three answered on 2026-12-12, see `## Decisions`.
