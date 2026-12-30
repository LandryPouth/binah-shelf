# Tasks — Story 13-03

## Status: done

## Pre-Implementation

- [x] 13-01 landed; read spec.md, plan.md, `docs/product/dossier-technique.md` §16.2, the law's official text (n° 2024/017, scanned PDF: sections 1 to 47 read; read near the end of the story, and the privacy page and register corrected to it); `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first (three sign-up paths, guard coverage, register test): web and register tests seen failing first; the API tests were written first but their red was shown afterwards, by removing the rule
- [x] Migration, guard, sign-up and OAuth acceptance, pages, footer, publisher, docs/legal; fr + en

## Validation

- [x] Commands green via `heavy` (one verify at close): see Result, « Closure »
- [x] Browser 390/1440 fr/en (email sign-up box, the acceptance step on a demo account; the Google path itself was not driven in a browser)

## Human to-do

- [ ] (before: deploy) Give the publisher identity for `apps/web/lib/publisher.ts`: name, address in Cameroon (or domiciliation), publication director, contact; decide whether the activity runs as a company before launch. Until then every Vercel production build fails, naming the fields.
- [ ] (before: deploy) Have a Cameroonian lawyer review the terms, privacy policy, notice and processing register against law 2024/017: consent as the only basis (s.9; one box covers terms and privacy, and visitors without account have IP logs and error reports with no consent; a Google or Facebook sign-in stores the name and email before the box is ticked, the account can then be deleted from the acceptance screen), parents' consent under 18 (s.9(3); no age is asked today), breach notice (s.22), annual security report (s.27(2)), processor contracts (s.30), hosts' postal addresses in the notice if required, transfer safeguards. Then set `lawyerReviewedOn` in `publisher.ts`, which removes the « Version provisoire » line.
- [ ] (before: deploy) Have the same lawyer review the sale and marketplace side of the terms: no refund for a change of mind or a book already read, the right of withdrawal and the legal warranty the reader keeps by law, who is liable between the shop and Binah Shelf, which court has jurisdiction and how to complain. If any published text changes after someone accepted it, raise `TERMS_VERSION` and `TERMS_DATE` (`docs/deployment.md`, « Changer les conditions »).
- [ ] (before: deploy) Keep a list of account deletions and erasure requests outside the database (a dated note per request), or the pages' « erasures made since a backup are made again » cannot be kept after a restore.
- [ ] (before: deploy) The home, /sell, cart and checkout copy describe online payment as open (« vous payez sur Binah Shelf », « L’argent n’est versé… »), while the terms say it is not: ship epic 08 first, or change those sentences.
- [ ] (before: deploy) File the prior authorisation requests with the Authority before real personal data is processed: processing (s.19) and transfers outside Cameroon (s.32: Vercel, Render, Neon, Cloudflare, Cloudinary, DeepL, Sentry, Resend, Meta, Google, GitHub are outside). Check first that the Authority and its implementing decree exist.
- [ ] (before: deploy) Fill `docs/legal/processors.md` with each provider's region and accept or download its DPA; then write the confirmed regions into `legal.privacy` (fr, en), which says « région à confirmer » today.
- [ ] (before: deploy) Create the Sentry project in the EU region and turn on « Prevent Storing of IP Addresses »: the pages say so.
- [ ] (before: deploy) Put 13-04's backups in place before these pages go live (the privacy page and the register say encrypted backups kept 30 days), or change the text.
- [ ] (before: deploy) Decide the retention periods still « non fixée » (past orders, dispute messages, stock movements, audit journal, ideas, reports, translation memory), then plan a story that purges and publishes them.
- [ ] (before: next-story) Payments (epic 08): law 2024/017 s.5 counts banking transactions as sensitive data; ask the lawyer what that changes before real money.

## Result

Done, verified and reviewed.

Closure:

- A first verify on 30/12 was cut by the 1800 s limit, before develop's two-group API e2e (PR #167) was merged. After merging `ec9e1a1b`, the single verify passed in 1163 s with the limit unchanged: typecheck, test, lint, `lint:deps`. API: 149 files and 1405 unit tests, 125 files and 1074 e2e tests, then the search file alone (43 passed, 1 skipped).
- Review: round 1 FAIL, round 2 PASS (plan.md, « Review findings »).
- Browser, the two widths not seen before (`cdt`, web server alone, no API): the four legal pages, fr at 1440 px and en at 390 px: title, version and date, draft line, no horizontal scroll, taller than the screen, no step over them. The one console error is the 502 of the absent API.
- Not proven: a real Google or Facebook sign-in in a browser.

- API: `User.termsAcceptedAt` and `termsVersion` (migration `20261230000000_terms_acceptance`, rollback in `apps/api/prisma/rollbacks/`). Every route that signs in answers 403 `TERMS_NOT_ACCEPTED` until the current version is accepted, but `GET /v1/auth/me`, `POST /v1/me/terms`, `GET /v1/me` and `DELETE /v1/me`. Sign-up by email and the acceptance need `acceptTerms: true` (400 `TERMS_REQUIRED`) and the version shown (another or none: 409 `TERMS_VERSION_CHANGED`). A newer acceptance counts and is never overwritten.
- Web: `/legal/{terms,privacy,notice,cookies}` in fr and en, footer links, sitemap, the box at sign-up, the blocking acceptance step (dialog, full-height drawer on a phone, with account deletion), reopened by `fetchWithSession` on a 403 `TERMS_NOT_ACCEPTED`, `checkout.terms` rewritten with a link to the terms, placeholders in `publisher.ts` refused by a Vercel production build.
- Docs: `docs/legal/registre-des-traitements.md`, `docs/legal/processors.md`, models marked `/// @personal`.

Tests after the review round 1 corrections (targeted, before the full verify):

- API e2e, named files, green: the 26 files using the `cart-world` or `request-world` fixtures and `terms.e2e-spec.ts` (27 files, 300 tests, `binah_s1303_test`); the other files whose sign-up calls changed, with `terms` and the migration (45 files, 632 tests); `account`, `account-deletion-hooks` and the migration again (3 files, 28 tests). API unit and coverage specs of the story: 6/6.
- Web: 10 files of the story and around it, 150/150. The deletion from the step, the step's 409 and the sign-up's 409 message were each seen failing with the code broken, then restored.
- `pnpm typecheck`, `pnpm lint` (0 errors, the four `scripts/check-*` included), `lint:deps`, `api:check`: clean.
- Not run at that point: the full suite; verify.

Browser check after the corrections (outside verify, `cdt`, isolated context, `binah_s1303_demo` migrated, servers through `binah-serve` and stopped after):

- fr at 390 px: after « Continuer à lire sans accepter », « Ajouter au panier » reopened the step (403 on the call); accepted, the copy went in the cart with the success toast.
- fr at 390 px: checkout with a new address typed, acceptance cleared in the database, « Payer »: the step came over the form, the address stayed; accepted, the order was created once, with that address.
- « Supprimer mon compte » from the step, fr at 390 px and en at 1440 px: the confirmation opened, « Garder mon compte » went back to the step; nothing was deleted. Escape does not close the step.
- `/fr/requests` and `/en/requests`: readable after « Continuer à lire », without « Mes demandes ».
- The step at 360x640, private and public page: every button inside the screen, no horizontal scroll.
- The four legal pages, fr at 390 px and en at 1440 px: title, draft line, no horizontal scroll, taller than the screen, no step over them, no console error.

Review round 2 corrections (all five findings answered; the deletion one `[~]`, see plan.md):

- Seller and guichet pages: each of the 19 pages asks `awaitsTerms` (`apps/web/lib/terms-page.ts`) before any read, and renders `TermsPending`. The guichet's layout does the same for a confirmed admin in place of the 404; `requireAdmin` is unchanged, and anyone else gets what they got before.
- A request's cover and « Vos goûts » refused after declining the step say the terms sentence (fr, en); signing out or deleting from a reopened step gives the waiting call its refusal back, never resent.
- Red first: 30 failures in `terms-private-pages.test.tsx`, 4 in `terms-reopen.test.tsx`. 14 page test files gained a stub of `awaitsTerms` (no assertion changed).
- After merging develop (13-02, seed fix; one conflict in `next.config.ts`, both imports kept): web 46 files, 685 tests with `CI=true`; `pnpm typecheck`, web lint, `lint:deps` and the `check-*` scripts clean. No API code changed; no API test run.
- `seed:demo` is no longer an open point: exit 0 on `binah_s1303_demo`, which had no book request, so the line that failed ran (3 requests created). It needs `DEMO_SEED_PASSWORD`, which this worktree's environment does not set. A run on an empty database was not done here.
- Browser (`cdt`, isolated context, `binah_s1303_demo`, `binah-serve`, stopped after), acceptance made outdated in the database, no reload: bookseller, « Mes livres » then « Colis » showed the step, accepted, « Vos colis » showed; admin, « Catalogue » inside the desk, then a route pushed into `/admin` from `/help` (no link leads there), showed the step, accepted, the page showed. Both rows restored.

Left behind: databases `binah_s1303_test` and `binah_s1303_demo` (not dropped).

### Rollback Notes

- Revert the story's commits. The two columns are nullable, so the previous code runs with them in place.
- To remove them too, after the code is reverted: `psql --single-transaction -f apps/api/prisma/rollbacks/20261230000000_terms_acceptance.down.sql`. This destroys the recorded acceptances.
- `render.yaml` applies the migration itself (`prisma migrate deploy`); no manual step on the way up.
