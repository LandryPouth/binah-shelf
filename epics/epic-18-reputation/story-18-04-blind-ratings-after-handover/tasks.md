# Tasks — Story 18-04

## Status: done

Mode **STANDARD**, with a security pass. Nothing unmerged is needed, nor 18-01.

## Pre-Implementation

- [x] Read `18-04-spec.md` (replaces the repository's spec), the plan, ORDER.md, the board `Vendeur-vitrine`
- [x] `ai-flow harness preflight --story`; check that lock class 822 is still free

## Implementation

Tests first in each step.

- [x] 1. `rating-rules` (pure) and `packages/shared/src/ratings.ts`
- [x] 2. Migration, down file, migration test; `rating-writes.spec.ts`; the legal register
- [x] 3. Rating an order, both sides: AC 1, 3, 4, 5, 8; the limit, the error codes, the boundaries
- [x] 4. Reads: the shop's public ratings, the tags received: AC 2, 6, 7, 12
- [x] 5. The shop's answer: AC 9; hiding: AC 10; the deletion hook: AC 11; `heavy pnpm run generate:api`
- [x] 6. Web, reader: the order's block, the account's section
- [x] 7. Web, shop: the parcel's block, `/seller/ratings`, the line on « Ma vitrine »
- [x] 8. Web, public: the shop page's section, « Masquer »
- [x] 9. The mutations of the Test Plan, noted in Result
- [x] 10. Docs: architecture, business rules, register, privacy sentence, `docs/deployment.md`

## Validation

- [x] Commands green via `heavy` (one verify at close)
- [x] Browser, 390 and 1440, fr and en, `cdt`: send, wait, published, refused phone number, 2 then 3 raters, answer, hide, empty states (the built app served outside `heavy`, as the coordinator asked, in place of `binah-serve`; not every screen at both widths in both languages, see Result)
- [x] The migration renamed after the last merged one

## Human to-do

- [ ] (before: deploy) At the site’s opening, raise `TERMS_VERSION` and `TERMS_DATE` once so that accounts accept the privacy sentence added here (owner’s decision of 01/01/2027: not before).
- [ ] (before: later) Drop the story's throwaway databases: every database starting `binah_s1804`.

## Result

Done on the branch, not pushed; no review capture, no full verify.

- `Rating` table with its CHECKs and down file; `reputation/ratings` (rating, reading, replying, hiding, the deletion hook, `perUserRating` 20/hour); the two boundary rules; the register row.
- Screens: the reader's block on the order, the shop's on the parcel, « Avis des lecteurs » on the shop's page with « Masquer », `/seller/ratings` and its line on « Ma vitrine », « Ce que disent les boutiques » on the account. French and English.
- The first commit (`docs(18-04): plan the blind ratings`) also carries step 1's files (`rating-rules`, the shared tags): they were staged while that commit waited in the `heavy` queue. Not rewritten.

Tests (each file run on its own, database tests on `binah_s1804_test`):

- `test/ratings.e2e-spec.ts` 19/19; `test/migrations/ratings.e2e-spec.ts` 1/1; `per-account-limits` and `journal` e2e 15/15.
- API unit (`reputation`, `common`, `admin`, the roles, terms and legal register specs) 755/755; `packages/shared` 69/69.
- Web: the four new component files, account, client messages, navigation, private pages, shop pages, legal: 250/250.
- `tsc` (api, web, shared), `lint` (api, web), `lint:deps`, the message, token, native-element, project-name and pinned-actions checks: clean.
- Not red-first: the migration test and `ratings.e2e-spec.ts` were written before the code but first run after it. The mutations below show the e2e tests bite.

Mutations (each applied alone, then the source put back):

| Mutation | Tests gone red |
|---|---|
| The advisory lock removed | AC 5 |
| Publication not tested on `publishAt` | AC 1 (only the reader; the 7 days), AC 9 |
| `DISTINCT ON` removed | AC 6, AC 10 |
| Hidden rows filtered before `DISTINCT ON` | AC 10 |

Performance: the page query on 5 000 ratings of one shop (2 000 readers, rolled back): p95 17 ms over 20 `EXPLAIN ANALYZE` runs, bound 50 ms. Postgres read the table whole (it holds this shop only); the index use on a table of many shops was not checked.

Browser (built app, scratch accounts): the order's block (form, refused phone number, sent, waiting, published, comment hidden) fr and en, at 1440 and 390, not every state in every combination; the parcel's block (French only) at 1440 and 390; the line on « Ma vitrine » at 1440; `/seller/ratings` with its reply drawer and dialog (refused link, reply published), empty and under-3 states; the shop's page (3 readers, under 3, no rating) fr and en; « Masquer » (second factor asked, then hidden, the mean unchanged, the journal line); the account section under 3 and from 3 shops. Last pass after the fixes: English form at 390 (stars 44 x 44 px, clickable), reader then shop send, both published at once, « aujourd'hui » on the shop page, hidden state (set in the scratch database for this pass). Two faults found and fixed: a rating published today read « dans 0 jour » (now « aujourd'hui »), and a star's radio was not a target of its own. Next to board `Vendeur-vitrine`: rows between rules, stars, « Aïcha N. · il y a 3 jours », « Répondre »; as the plan says, stars are icons with their words.

Not checked: « Remboursement accordé » and « Compte supprimé » in the browser (component and e2e tests only); a suspended shop in the browser; a keyboard-only pass; a real phone.

### Review round 1 (fixed 02/01/2027)

Findings and their outcome are in `plan.md`, « Review findings ». `origin/develop` merged at `3f3a0e88` (08-07, 13-07); `20270102020000_ratings` sorts after every migration merged. The older Result above says what is no longer true of the names, the empty states and the privacy sentence.

- Database (`binah_s1804f1_test`): ratings, its migration, per-account limits and the journal, 36/36.
- Unit: API `reputation`, `common`, `identity`, `disputes`, `admin`, `shops` 952/952, the legal register and coverage specs 63/63, `packages/shared` 69/69. Web: reputation, account, client messages, legal, navigation, order, parcel, seller and shop files 480/480.
- `tsc` (api, web, shared), web `oxlint`, `lint:deps`, the check-* scripts: clean.
- Browser (built app, scratch accounts, `cdt`, own context): « Remboursement accordé », « Compte supprimé » and « Un lecteur » on the shop's page (fr, en; 390, 1440); no comment under 3 readers, public and shop's own page; the privacy sentence; one keyboard-only rating (stars by arrows, tags, comment, send); over 500 characters (comment, reply); a second tab's rating read back; the parcel's block in English; the account's sentence.
- Not checked: a suspended shop in the browser; a real phone; a real social sign-in without a name.
- Seen, not changed: after sending, keyboard focus goes back to the page's start (the button leaves the screen).

### Review round 2 (fixed 02/01/2027)

Findings and their outcome are in `plan.md`, « Review findings ». It replaces what round 1 said of the focus after sending.

- Unit and web tests of the touched files; API `common`, `reputation`, `identity/public`, the legal register and roles coverage specs 795/795; web rating, legal, storefront and shop files 114/114. `tsc` (api, web), `oxlint` on the touched folders, the message, token, native-element, project-name and API checks.
- Browser (built app, `binah_s1804f2_test`, `cdt`, own context), fr, 390 or 1440: focus after sending (reader, shop), after « Répondre » and after « Masquer »; the sentences with no visible comment, public and shop's own page; the hidden-comment sentence on the order; the privacy page fr and en at both widths.
- Not checked: a screen reader; a real phone; not every state at both widths.

### Rollback Notes

Revert the branch’s commits, then apply `apps/api/prisma/rollbacks/20270102020000_ratings.down.sql` (the ratings are lost; nothing else reads the table). The hidden-comment journal lines stay. `RATING_ACCOUNT_LIMIT` is optional.

### Close (02/01/2027)

- Review round 2 (Opus, whole diff): FAIL on one P2 and six P3 (plan.md « Review findings »). The P2 and the P3 marked done are fixed and the fix was read by the orchestrator: pass once merged and green. P3-5 is set aside.
- `origin/develop` merged at `b698f705` (18-01, 08-09). Both sides kept: the reputation module and its two boundary rules, the schema, « Ma vitrine » (the reliability line, then the ratings link), the seller tab, the privacy items « e » and « f », the legal text hash recomputed. No rating reads a fact 18-01 owns: the window runs from the order's `handedOverAt`, the refund mark from the disputes. Lock classes 821 and 822; `20270102020000_ratings` sorts last. An account deletion erasing both ratings and reliability faults is held by AC 11's test.
- Tests on the merged tree, on `binah_s1804m_test`: ratings, reliability, every migration test, per-account limits, journal and cron lock e2e, 61 files, 261 tests. Unit: API 1106, web 539, `packages/shared` 69.
- `ai-flow verify` on `60d38fa2`, fresh database `binah_s1804cv_test`: typecheck, test, lint, `lint:deps` green, no scan finding; its warning: the criteria then unticked. Web 155 files.
- Browser (`cdt`, production build of the merged tree, 390 and 1440, fr and en): the order's block, the parcel's block, « Ma vitrine », `/seller/ratings` (with a reply to give, ratings without comment, no rating at all), the shop's page, the account and the privacy page: no sideways scroll, at least the height of the screen, no raw message key.
- `origin/develop` moved during the verify (08-19, `0bec2d1a`): it merges without conflict and was not verified with this branch.
- Not checked: a screen reader; a real phone; a suspended shop in the browser; a real social sign-in without a name; the Playwright journeys (`test:e2e:web`).
- Seen, not changed: a suspended shop can read `/seller/ratings` but « Ma vitrine » gives it no link there (18-01's reliability line is shown to it).

