# Plan — Story 13-03

## Implementation Context

Likely files: migration (`User.termsAcceptedAt`, `termsVersion`), `packages/shared/src/terms.ts`, `apps/api/src/identity/{sign-up,oauth,terms}.*` (+ specs), a global guard `TermsAcceptedGuard` (allow-list: acceptance, sign-out, `GET /v1/me`), `apps/api/test/terms.e2e-spec.ts`; web: `apps/web/app/[locale]/legal/*`, `components/legal/*`, the sign-up form, the acceptance dialog, the footer, `apps/web/lib/publisher.ts`, fr/en keys; `docs/legal/*`; `apps/api/src/legal-register.spec.ts`.

Execution mode: `STRICT` (sign-up for three providers, a global guard). Scout: no.

Avoid: changing the OAuth providers' flows beyond the acceptance step; the session format.

## Decisions

- One global guard rather than per-route checks, with an explicit allow-list and a test that lists every route under it (pattern of `roles-coverage.spec.ts`).
- Assumption (owner absent): the guard is in the authentication provider (`access-token.provider.ts`), not a Nest `APP_GUARD`. A global guard runs before a route's own authentication, so it would know no account. Every route that signs in goes through the provider: a new one is refused by default. Four handlers carry `@AllowWithoutTerms()`: `GET /v1/auth/me`, `POST /v1/me/terms`, `GET /v1/me` and `DELETE /v1/me` (review round 1). Sign-out needs no exception (`POST /v1/auth/logout` does not sign in).
- Assumption (owner absent): `TERMS_VERSION` is `'1'`, dated `TERMS_DATE` 2026-12-30. The API holds its own copy (it cannot load `@binah/shared` at run time); a spec keeps them equal.
- Assumption (owner absent): the server alone writes the version, from its own constant. The client sends the version it showed with `acceptTerms: true` (review round 1): any other, or none, is 409 `TERMS_VERSION_CHANGED` and nothing is stored. Accepted is the current version or a newer one, compared as whole numbers, and a newer one is never overwritten. Account deletion erases the date and the version.
- Assumption (owner absent): a reader who refuses can delete the account before accepting (law 2024/017, right to erasure), after the same proof of identity as anyone. `GET /v1/me` is open for that too: it returns the account's own data only.
- Only the last acceptance is kept (the two columns the spec asks for): the proof of an earlier version is lost when a newer one is accepted. No history table.
- What a seller or a buyer who refuses a new version can do: read the public pages, sign out, delete the account, or write to the team, which can confirm a handover by hand. They cannot see or type a handover code, nor open a dispute, until they accept: the step says so, and `docs/deployment.md` says to publish a change away from handover hours.
- One place in the web handles 403 `TERMS_NOT_ACCEPTED`: `fetchWithSession` opens the step over the page as it is, waits, and sends the call again once accepted. A call the reader did not make (`background`) never opens it. A public page whose reader declines says the terms sentence, never a network error.
- After a real version bump, a tab loaded before the web's deploy still carries the old version: the step reopens over the page, but accepting there is 409 and asks to reload, so what was typed and not sent is lost then. « Typed text and page stay » holds for the reopening itself (« Continuer à lire », or an acceptance that changed elsewhere), never across a version change.
- A private page renders `TermsPending` for an account that has not accepted: it reads nothing and reads the layout again, so the step also shows after a soft navigation. Seller and guichet pages ask through one helper, `awaitsTerms` (`apps/web/lib/terms-page.ts`), in the page itself, only for an account the space lets in (review round 2): anyone else gets what they got before.
- Assumption (owner absent): the guichet's API routes stay hidden (404) from an ADMIN who has not accepted, and `requireAdmin` still answers `hidden`. The guichet's layout then renders `TermsPending` instead of the 404 for a confirmed ADMIN only (review round 2): a soft navigation into `/admin` runs that layout and not the root one, so the 404 would show without the step. Everyone else gets the same 404 as before.
- Assumption (owner absent): « reading public pages stays possible » means the step offers « Continuer à lire sans accepter » on public pages only. It never shows over `/legal/*`. On the account's own pages the page is not rendered and only accepting, signing out or deleting the account closes the step. `/requests` is public (review round 1).
- Assumption (owner absent): « production build » is a Vercel production deployment (13-01's own notion). A site on a `.invalid` name is exempt: CI's « Production build with the example variables » job would otherwise be red until the owner fills `publisher.ts`.
- Assumption (owner absent): the texts are `next-intl` messages (`legal.*`), not MDX; the four pages are in the sitemap; the draft line stays until `PUBLISHER.lawyerReviewedOn` holds a date.
- A model of `schema.prisma` is marked `/// @personal` or listed as holding none in `legal-register.spec.ts`, so a new table cannot be forgotten.
- `Overlay` gains `dismissible={false}` (no Escape, backdrop, swipe or close button); it needs no `closeLabel` then.
- Review capture: round 3 in the run evidence is not a new reviewer's round. Under the owner's standing rule « after a round without P1, a new review covers only the fixes » (a standing rule, not an agreement given for this story), it records the orchestrator's read of the round 2 fix diff only, as `--reviewer self`; no reviewer read the whole diff again.

## Security Questions (for the STRICT review)

- Can a Google/Facebook account act (cart, order, sell) before accepting? Is the allow-list minimal?
- Can the version be set by the client?

Answers (implementer):

- Acting before accepting: every route that signs in answers 403 `TERMS_NOT_ACCEPTED` (admin-only ones 404), enforced server-side in `access-token.provider.ts`. Proven by the sweep of every served `/v1` route in `terms.e2e-spec.ts` and by `terms-coverage.spec.ts`. Public reading and the webhooks need no session and are unchanged.
- Allow-list: two handlers, never a whole controller; both are what the step itself needs.
- Version set by the client: no. `RegisterDto` and `AcceptTermsDto` carry only `acceptTerms`, which must be the boolean `true`; the version written is the server's.

## Test Plan

Unit (terms version), e2e (three sign-up paths, version bump, guard coverage), web tests, browser 390/1440 fr/en.

## Acceptance Traceability

1. apps/web/__tests__/legal-pages.test.tsx::%s in %s shows its title, its version and date, the draft line and every section (8 cases; the 390 and 1440 px widths are a proof outside verify: browser check, tasks.md Result)
2. apps/api/test/identity/terms.e2e-spec.ts::%s: 400 TERMS_REQUIRED and no account (+ `::ticked: the version and its date are stored, and the session opens at once`; web box: apps/web/__tests__/auth-modal.test.tsx::without the box ticked, sign-up is refused under the box, without calling the API (story 13-03))
3. apps/api/test/identity/terms.e2e-spec.ts::Google: the new account is refused until it accepts, then unlocked (+ `::Facebook (its address proven by email link): the same refusal, the same acceptance`, `::every served route that needs a session refuses an account that has not accepted, but the four open before it`, `::a Google account that refuses is forgotten: name, email and provider id go, without ever accepting`; apps/api/src/terms-coverage.spec.ts; the web step: apps/web/__tests__/terms-gate.test.tsx::on a private page: the step only, without the page, and Escape does not close it, `::ticked, it sends the acceptance and reads the page again; accepted, the step goes`; a real Google sign-in in a browser is not proven)
4. apps/api/test/identity/terms.e2e-spec.ts::an account that accepted an older one is asked again, and its new acceptance is stored (+ apps/api/src/identity/terms.spec.ts::the current version or a newer one counts as accepted, never an older one or none)
5. apps/web/__tests__/publisher.test.ts::stops a production build on the placeholders, once every variable is there (+ `::a Vercel production build with placeholders fails, naming the fields`)
6. apps/web/__tests__/legal-pages.test.tsx::links the four pages in %s (fr and en)
7. apps/api/src/legal-register.spec.ts::names every model marked personal in a row (+ `::every model of the schema is marked personal or listed as holding none, never both`)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; the guard is removed with the code, the columns are nullable.

## Review findings

### Round 1 — FAIL (access and data, Opus; real situations and truth of the texts, Sonnet) — 0 P0, 0 P1, 8 P2, 14 P3

- [x] P2-1 account.service.ts `acceptTerms`, auth.service.ts `register`, terms-gate.tsx, auth-client.ts — the client sends only `acceptTerms: true`: with the API deployed before the web, or a tab opened before the change, version 2 is recorded for someone who read version 1 — fix: send the displayed version on both routes; different from the server's: 409 `TERMS_VERSION_CHANGED`, nothing stored, the web says the terms changed and to reload; the server still writes only its own constant; e2e with an old and an unknown version on both routes; deploy order of a version change in docs/deployment.md.
- [x] P2-2 lib/cart.ts:45, lib/shelf.ts:60, lib/orders.ts:121, lib/reports.ts, seller-orders.ts:23, seller-stock.ts:55,100, my-books.ts:84, seller-listings.ts:214, seller-delivery.ts:108, seller-parcel.ts:24,85 — the web never handles 403 `TERMS_NOT_ACCEPTED`: « vérifiez votre connexion », « votre boutique n'est plus validée », « ce colis n'est plus disponible », all false, with no way forward — fix: once, in `fetchWithSession`: that code reopens the acceptance step (clears `reading`, even when `needsTerms` is stale), typed text and page stay, no misleading error; tests: cart after « Continuer à lire », stale checkout, stale seller page.
- [x] P2-3 me.controller.ts `DELETE /v1/me`, legal.privacy scope.text.c, rights.text.e, terms.account.text.c — someone who signs in with Google or Facebook and refuses, or refuses a new version, cannot erase the name and email already stored; three sentences say the contrary — fix: allow `DELETE /v1/me` before acceptance (it already asks for proof of identity; law 2024/017 gives the right to erasure), « Supprimer mon compte » in the step; say that a social sign-in stores name, email and provider id before the box; decision recorded as « Assumption (owner absent) », criterion 3 of the spec amended.
- [x] P2-4 legal.privacy rights.text.f, disputes.items.d, account.service.ts:270-300, orders/delivery-addresses.ts:77 — « deletion erases your name and addresses », « messages no longer linked to your name » are false: past orders keep the recipient's name, phone and address, and the shop reads them — fix: say so in both languages and in the register (no change to what deletion does here).
- [x] P2-5 legal.privacy.sections — nothing about shops and sellers (name, shop phone, address, application, photos, who moved the stock) while the register says the published policy does — fix: a shop section, fr and en.
- [x] P2-6 legal.privacy.backups, processors.items.d — the backup promise: story 13-04 is now on develop — fix: after merging develop, compare every figure (days kept, encryption, place) with 13-04's code and docs; keep the to-do « backups running before these pages go live ».
- [x] P2-7 `checkout.terms` (fr.json:2712 and en) — « no fee added by Binah Shelf » and « {shop}'s terms » which do not exist, against the new terms — fix: one true sentence with a link to `/legal/terms`, fr and en.
- [x] P2-8 tasks.md, lawyer to-do — covers data protection only — fix: add no refund for a change of mind, right of withdrawal and legal warranty, liability between shop and Binah Shelf, jurisdiction and complaints, and « if the text changes, raise TERMS_VERSION and TERMS_DATE ».
- [x] P3-1 terms.ts:11 — a rollback from 2 to 1 asks again and overwrites the newer proof — fix: ordered comparison, never overwrite a newer version.
- [x] P3-2 only the last acceptance is kept — the spec asks for two columns: record the limit in Decisions, no new table.
- [x] P3-3 nothing ties the text to the version — fix: a test pins a hash of the fr and en legal messages per version, its failure message says what to do.
- [x] P3-4 terms-gate.tsx `PRIVATE_PAGES` — `/requests` is public and must stay readable; terms-gate.test.tsx locks the mistake in.
- [x] P3-5 `/shelf`, account/page.tsx:35 — private server reads run behind the step and throw on the 403 — fix: skip them when not accepted.
- [x] P3-6 terms-gate.tsx `accept()` — `pending` never reset after a success that the refreshed page does not see — fix.
- [x] P3-7 terms.ts comment names terms.spec.ts instead of terms-coverage.spec.ts.
- [x] P3-8 terms.e2e-spec.ts:162 — a real head of state's name as a fixture — invented name.
- [x] P3-9 privacy, cookies — missing: device name and dates of sessions, account id in `binah:locale-synced`, dispute messages and photos going to the shop, how long closed and found requests are kept.
- [x] P3-10 terms.disputes.text.c — « the shop answers first » is false for `CODE_CONTESTED` and a reader with 3 recent disputes or more.
- [x] P3-11 app/[locale]/layout.tsx:74 — no test would see `TermsGate` removed from the layout.
- [x] P3-12 how to raise the version is only in a code comment — docs/deployment.md.
- [x] P3-13 a seller or a buyer who refuses a new version cannot see a handover code or open a dispute in time — say in Decisions what they can do; the step says it blocks orders under way.
- [x] P3-14 e2e files where only `acceptTerms: true` was added were not run — run them (named files).

### Round 2 — PASS (Opus, only the round 1 fixes, `1d373d7b..9fb559d2`)

- [x] P2 `apps/web/app/[locale]/(seller)/seller/**`, `apps/web/lib/seller-*-server.ts`, `apps/web/lib/session.ts:128` — after a soft navigation in a tab opened before the version rose, seller pages say « réservée aux libraires » or stay blank, and `/admin` answers 404, without the step — fix: the pages (not a layout, which does not run again) render `<TermsPending />` when the account has not accepted; same for the admin pages; add them to `terms-private-pages.test.tsx`. Done: the ten seller pages and the nine guichet pages ask `awaitsTerms` before any read; the guichet's layout too.
- [x] P3 `apps/web/lib/photo-upload.ts:32` — declining the step while adding a cover on `/requests` shows a generic failure — fix: map `TERMS_NOT_ACCEPTED` to the existing terms sentence.
- [x] P3 `apps/web/lib/connected-home.ts` (`saveTastes`) — same generic failure when the step is declined — fix: same mapping.
- [x] P3 `apps/web/components/legal/terms-gate.tsx` (`onLeft`) — signing out or deleting from a reopened step leaves the waiting call pending forever — fix: settle the waiters without ever resending the call.
- [~] P3 `account-forms.tsx:141` — after the sign-in proof, the reader lands on the step and must start the deletion again — fix: only if simple and safe (never delete without the typed word); otherwise `[~]` with the reason. Not done: it needs the return address carried through the Google or Facebook sign-in and an address that opens the deletion confirmation by itself, which any link could then do, and it cannot be proven without a real provider sign-in. The gain is one press of « Supprimer mon compte »; the typed word stays required as today.

Orchestrator (Opus 5.6) read the round 2 fix diff `f2d40303..9b3ae74a`: nothing found; the terms helper gives a non-admin the same 404 and reads no data before acceptance.
