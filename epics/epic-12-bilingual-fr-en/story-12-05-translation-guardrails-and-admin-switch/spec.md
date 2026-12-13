# Story 12-05 — Translation guardrails and the owner's switch

## User Value

The owner can let content translation run without fearing a bill, a leak or a slow page: phone numbers, emails, links and amounts never leave the server; the same text is paid once even under a burst of readers; one abusive shop cannot drain the month's quota; a quota error stops the calls until the next period; and in `/admin` he turns translation on or off and sees how many characters were billed this month. Whatever happens, the reader gets the original with an honest status.

**Must land first:** story 12-04.

## Requirements

- R1 — PII masking in the core (protect → translate → restore): phone numbers (Cameroon `+237`, 9-digit `6xx` and international E.164), emails, URLs, amounts (« 7 500 F », « 150.000 FCFA ») are replaced by empty ignored tags (`<x id="n"/>`, XML tag handling, text escaped first) and restored from a local table; a restore that does not find every tag returns the original with `status: "failed"`.
- R2 — Single-flight: concurrent requests for the same memory key share one provider call (`Map<key, Promise>` per instance).
- R3 — Batching: misses are grouped by byte size under the provider's request limit (read with ctx7; default 100 KiB), each batch persisted as soon as it returns, so a failed batch never loses a paid one.
- R4 — Quota cut-off: DeepL's quota error (456) opens a circuit until the first day of the next month (UTC) — no call, `status: "skipped"`; bursts of 429/5xx open it for 60 s after 5 failures in a minute; read path: at most one retry.
- R5 — Budgets, set in the host policy (env with defaults): daily app ceiling of billed characters (default 200 000), per author per day (default 20 000, the author = the shop of the listing or store, the account for a book summary); over budget → original, `status: "skipped"`, a warning log.
- R6 — Register: migration `TranslationUsage` (day, author key, provider, billed characters, calls, failures); written after each batch from `show_billed_characters`; never the text.
- R7 — Owner's switch: migration `TranslationSwitch` (single row: `enabled`, `changedAt`, `changedById`); `translation/public` exposes `state()` (read through a 30 s cache) and `setEnabled(actor, enabled, reason)` journaled through `audit/public` in the same transaction; off → every result is the original with `status: "disabled"`, no provider call. Default: off (owner, 2026-12-11).
- R8 — `/admin` « Traduction » (admin nav entry): the state « Allumée / Coupée / Non configurée » (no key: the `Switch` is disabled with « Ajoutez une clé DeepL pour l'allumer »), a shadcn `Switch` with a required reason in an `AlertOverlay`, this month's billed characters against the app's monthly budget, today's top 5 authors by characters (shop names only), the circuit state. API: `GET/PUT /v1/admin/translation` under `@Roles(ADMIN)`.
- R9 — A spec proves no module other than `translation` writes `TranslationMemory`, `TranslationUsage`, `TranslationSwitch`.

## Acceptance Criteria

- [x] Given « Appelez le 6 99 12 34 56 ou écrivez à page237@mail.cm, 7 500 F », When it is translated with the fake provider, Then the text the provider receives contains none of the number, the email or the amount, and the result restores all three unchanged.
- [x] Given 20 concurrent `/en` reads of a book page with an uncached description, When they complete, Then the provider was called once.
- [x] Given 300 uncached descriptions, When they are localised, Then every provider request stays under the byte limit, and if the second batch fails the first batch's entries are in the memory.
- [x] Given the provider answers 456, When further reads happen the same month, Then no call is made and `status` is `skipped`; Given the next month, Then calls resume.
- [x] Given a shop over its daily budget, When its copy is read in English, Then the original is served with `status: "skipped"` and another shop's copy is still translated.
- [x] Given a translated batch, When it completes, Then `TranslationUsage` gains its billed characters for today and that author, and no column holds text.
- [x] Given the owner switches translation off with a reason in `/admin/translation`, When an `/en` book page is read 30 s later, Then the original is served with `status: "disabled"`, the provider is not called, and the journal holds who, when, why, before and after.
- [x] Given no `DEEPL_API_KEY`, When `/admin/translation` opens, Then the switch is disabled and reads « Non configurée ».
- [x] Given a reader or seller account, When it calls `PUT /v1/admin/translation`, Then 403; signed out, 401.
- [~] Given the page at 390 px and 1440 px, When compared with the admin pages' layout, Then it holds. — not done: no admin test account with a known password (Human to-do, before: deploy); the 390 px drawer is covered by `admin-translation.test.tsx`.

## Edge Cases

- A masked text made only of tags after masking: not sent (`skipped`).
- Switch flipped while a batch is in flight: the batch completes and is stored; the next reads are `disabled`.
- Clock: the month boundary and the day use UTC for the register; the admin page shows Douala dates (12-03's module).

## Out of Scope

- Memory purge and erasure links (Plus tard); per-reader settings (Plus tard).
