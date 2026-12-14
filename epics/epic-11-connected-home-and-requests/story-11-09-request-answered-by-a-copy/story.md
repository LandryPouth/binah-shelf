# Story 11-09 — Une demande sans budget, exaucée par un exemplaire en vente

## Status: in-progress

Mode: `STANDARD` (one migration dropping a column, no new trust boundary).
**Must land first:** 11-04, 11-05 (both on develop).

## User Value

Owner's request (14/12/2026): « pour les livres proposés, retire le budget. On demande juste le livre qu'on veut et quand la boutique la trouve et signale on voit le livre affiché. Pour les boutiques, ils peuvent voir le nombre de fois qu'un livre est demandé. »

- The reader asks for the book they want, and that is all. There is no budget field.
- When a shop has the book, its « Je l'ai » puts a copy on sale. From then on, the reader sees **the book itself** in « Mes demandes » and in the WhatsApp message: cover, title, shop, condition and price of the copy, with a link to the book page. They no longer see a price answer to compare against a budget.
- The shop sees how many times each book is requested (the request plus every « moi aussi »), on mobile and desktop alike.

## Requirements

- **Budget removed everywhere.**
  - The form field « Budget max FCFA » goes from `request-form.tsx`, along with its messages in both languages.
  - `budgetXaf` goes from the DTOs (`requests.dto.ts`), `request-rules.ts` (`BUDGET_*`), the shared rules sent to the web, OpenAPI and the client.
  - On the seller row, « Budget ≤ 5 000 F » goes. On the reader's answer, `overBudget` and « au-dessus de votre budget » go.
  - The suggested price becomes the median of the book's in-stock offers, otherwise empty. It is never derived from a budget.
  - A migration drops `BookRequest.budgetXaf` and its CHECK `BookRequest_budget_range`. The rollback re-adds the nullable column, with its values lost, and says so.
  - Seeds and tests that set a budget lose it. A test that only checked the budget is removed together with the behaviour, and its removal is named in `## Result`.
- **« Je l'ai » puts the copy on sale.**
  - On `/seller/requests`, « Je l'ai » opens epic 15's studio on a new draft. The draft is prefilled with the book (the request's book, or the one the shop picks from the shared suggestions) and the request's accepted condition. The photo stays required (rule P4).
  - Publishing that draft records the answer: `RequestAnswer` gains `copyId`, pointing to the published copy.
  - The request becomes found exactly as 11-04's sweep already does when a shop publishes the book. The same notification of 11-01 goes to every waiting reader, with the book's link instead of a bare price.
  - The separate « Votre prix / Disponible / Envoyer aux N lecteurs » form goes. The copy's own price and condition are the answer.
  - « Sur commande, sous 7/15 jours » goes with it, because a request is answered only by a copy on sale. If the owner wants it back, it becomes an idea card.
- **The reader sees the book.**
  - In « Mes demandes », a found request shows a book row: cover (or the generated cover), title, author, then for each answering shop its name, condition, price and « Voir le livre » (the book page, P5: every offer).
  - It is a row, not a card (no cards outside the home bento).
  - When the copy is sold out or withdrawn, the row says « Plus disponible chez <boutique> » and the request does not reopen.
- **The shop sees the demand.**
  - The count already in `SellerRequestDto.readers` is shown on each row at both widths: « Demandé 3 fois » / « Requested 3 times ».
  - The « Les plus demandés » tab stays sorted by that count.
- **Old answers.** Answers recorded before this story (price only, no `copyId`; dev data only, nothing in production) are still shown as « Prix proposé · 3 800 F ». No new one can be written.
- **Copy and screens.**
  - French and English copy is set through `next-intl` messages.
  - Both screens are checked in the browser at 390 px and 1440 px, through `binah-heavy binah-serve`.

## Acceptance Criteria

1. The request form has no budget field, and the API refuses `budgetXaf` (400, unknown property).
2. The migration drops `budgetXaf` and its CHECK. The rollback is written, and the migration test passes.
3. A shop's « Je l'ai » opens the studio prefilled with the book and the condition. Publishing creates a `RequestAnswer` with `copyId` and marks the request found.
4. Every waiting reader (the request plus every « moi aussi ») gets one notification with the book's link. A second publish of the same book by another shop adds that shop to the row and sends no second « found » message.
5. « Mes demandes » shows the found book with each answering shop's condition and price, and « Voir le livre ». A withdrawn copy reads « Plus disponible ».
6. Each seller row shows « Demandé N fois » at 390 px and 1440 px, and « Les plus demandés » is ordered by N.
7. No screen shows a budget. `git grep -i budget apps/web/components/requests apps/web/components/seller/requests` is empty.
8. Browser check: reader and shop, fr and en, at 390 px and 1440 px, with the console read.

## Decisions
- Review 11-09 round 2: a request typed without a catalogue pick is answered only by a copy whose book has the same folded title (`binah_normalise`); otherwise the copy is published alone and the studio warns (BOOK). A cross-language title (official translation) does not answer a typed request in this story. The studio's BOOK check for a linked request compares title and author, as `workOf` resolves works.

- **Hook, not an import.** `CopyPublishedHooks` lives in listings (public); `requests` registers `answerWithCopy` at module init. Listings never imports requests; the answer is written in the publish transaction.
- **`ListingDraft.requestId` is a hint, no FK.** The publish checks again that the request is open, in the shop's city, of the copy's book and that the copy's condition is accepted. Any of these failing (closed, expired, other city, missing, another book, a condition the reader refuses): the copy publishes alone, no answer, no « found », no message (review round 1, replacing the 422 `CONDITION_NOT_ACCEPTED` loop; the code is gone with `ALREADY_ANSWERED`).
- **The studio says it before « Publier ».** `DraftDto.request` (`title`, `acceptedCondition`, `readers`, `mismatch`) is computed server-side by a describer requests registers on `CopyPublishedHooks` (`describeWith`), with the publish's own rules: `BOOK` when the request names a book and the typed title's `binah_normalise` fold differs from `Book.searchTitle`; `CONDITION` when `conditionFits` refuses. The band « Pour la demande « … » · N lecteurs » carries « Ne plus lier » (`requestId: null`).
- **« Prefill carries the request's book id » is not done literally.** A draft resolves its book through `fromEditionId` (an edition's exact fields) or the title/author fold (`workOf`); « Je l'ai » prefills the request book's exact title and author, so the same work is resolved. The publish guard and the `BOOK` notice cover a title changed afterwards. « Occasion » prefills « Bon état », a condition it accepts.
- **Once found, the request's book is fixed.** The first answer sets `BookRequest.bookId`; a later copy of another `Book` row answers nothing. The e2e fixtures that published two copies for one request now publish the same book (`world.work` makes a new book each call).
- **« Trouvé chez … » follows the copies** (« Mes demandes » and the public « Trouvés » tab): recomputed from the in-stock offers that fit the request (`inStockOffersOf` + `offerFits`), null when none is left; the request stays FOUND. A row with copy answers hides that line, its copy rows say the same. A request with no book keeps its snapshot.
- **One count for the reader and the shop.** The reader's own square shows the readers (request + every « moi aussi »), the number the shop reads as « Demandé N fois ». « moi aussi » readers see the copy rows (`SupportedRequestDto.answers`, copies only). A shop's « Répondu · … » shows the copy's live price. Shops see « Trouvé » on a found row; the navigation's « new » count is OPEN requests only.
- **A FOUND request only adds the answer.** The first copy marks it found and sends REQUEST_FOUND once; a second shop's copy adds its line, no second message. Shops keep seeing a FOUND request for `FOUND_SHOWN_DAYS`, so a second shop can still answer.
- **Answers by copy have `availability: null`.** That needed a second migration (`20261215010100`, CHECK `availability_needs_condition` replaces `offer_both`), because `20261215010000` was already applied to the private test DB and is never edited.
- **The answer endpoint and its per-account limit are removed.** Outbox tests use a `legacyAnswer` fixture (REQUEST_ANSWERED rows of before stay deliverable); the real flow is covered by `request-answered-by-a-copy.e2e-spec.ts`.
- **REQUEST_FOUND gets the book link as a 4th variable** (`/fr|en/books/<slug>`).
- **Old answers** show « <boutique> · Prix proposé · 3 800 F »; their shop can still « Mettre en vente » for the request. A deleted copy's answer (`byCopy`, copy null) reads « Plus disponible chez … ». The owner reads « Trouvé » only for a FOUND request (review 11-09): an answer of before leaves it OPEN, « En recherche » to everyone, its price read below.

## Human to-do

- [ ] (before: deploy) Meta template `request_found`: add the 4th variable (the book link) in both languages before production WhatsApp is turned on.

## Acceptance Traceability

1. `apps/api/test/request-answered-by-a-copy.e2e-spec.ts::criterion 1: a budget is refused as an unknown field, and never stored` ; `apps/web/__tests__/requests-page.test.tsx::tabs and rows`
2. `apps/api/test/migrations/request-answered-by-a-copy.e2e-spec.ts::drops the budget and its CHECK, keeps every request and the answer of before; an answer names a copy, without availability; a draft its request` ; `…::the rollback, in one transaction, brings the budget back empty, drops the links and forgets the migration; the migration applies again`
3. `apps/api/test/request-answered-by-a-copy.e2e-spec.ts::criterion 3: the draft keeps the request it was opened for; a change of a copy never takes one` ; `apps/web/__tests__/seller-requests.test.tsx::put on sale prefills the studio's new draft with the request`
4. `apps/api/test/request-answered-by-a-copy.e2e-spec.ts::criteria 3–4: publishing answers with the copy, finds the request, and tells each waiting reader once; a second shop adds itself, no second message` ; `apps/api/test/requests.e2e-spec.ts::copies published at once for one request: one answer per shop, one REQUEST_FOUND (11-09)`
5. `apps/api/test/request-answered-by-a-copy.e2e-spec.ts::criterion 5: a copy withdrawn or sold out reads « Plus disponible », and the request stays found` ; `apps/web/__tests__/seller-requests.test.tsx::the reader sees the book the shops put on sale: each shop's condition, price and « Voir le livre »; gone or of before, said (11-09)`
6. `apps/api/test/request-answered-by-a-copy.e2e-spec.ts::criterion 6: each row says how many readers wait for it, and « Les plus demandés » is ordered by it` ; `apps/web/__tests__/seller-requests.test.tsx::tabs, « Demandé N fois » and « Je l'ai » opening the studio for the request (11-09)`
7. `apps/web/__tests__/requests-page.test.tsx::tabs and rows` (no budget shown) ; `apps/web/__tests__/requests.test.tsx::no budget in any word of the requests, the shops' requests or the studio, fr and en (criterion 7, review 11-09)` ; `git grep -i budget apps/web/components/requests apps/web/components/seller/requests` empty
8. Browser proof: check by the run's browser agent, 14/12 — scenarios 1-5 pass, fr and en, 390 px and 1440 px, console read clean, WhatsApp outbox one `request_found` per waiting reader (defects found are in Review findings, fixed).

## Result

- API: budget removed (column, CHECK, DTOs, rules, OpenAPI, client); `RequestAnswer.copyId` (FK SET NULL, index); `ListingDraft.requestId`; publish hook answers the request; answer endpoint and `REQUEST_ANSWER_ACCOUNT_LIMIT` removed; « Mes demandes » returns each answer's copy (`ListingCopyDto`).
- Web: no budget field/tag; « Je l'ai » is a link to the studio with `request`, title, author, suggested price, « Neuf » for new-only; « Demandé N fois »; « Mes demandes » book row with per-shop line, « Voir le livre », « Plus disponible chez … », « Prix proposé » for old answers.
- Migrations `20261215010000_request_answered_by_a_copy` and `20261215010100_request_answer_by_copy_check`, each with a lossy rollback note.
- Tests removed or replaced with the behaviour: API « answer once; other city 404 », the answer race test, the pending-shop answer line, the sweep-based « links an unlinked request »; web « tabs and inline answer », « the shop answers « Je l'ai » with a price, once », « ALREADY_ANSWERED from the API is said in words », « the reader sees … over the budget », the budget range check of the request form. Each replaced by its by-copy counterpart above.
- Validation: targeted API unit (16 files) and e2e (9 files, 103 tests), web tests of the touched files, tsc, oxlint, depcruise, check-messages/tokens/native-elements, api:check. `ai-flow verify --story`: first run red (web `messages-icu`: fr « Demandé N fois » lacked the plural argument; fixed), second run green with warnings: coverage level « evidence », 8 test files flagged as having lost assertions, which are the answer-endpoint, budget and rate-limit assertions removed along with that behaviour (listed above), plus `vitest.config.e2e.ts`, where the removed limit's env entry was dropped.
- No account created. Browser check done by the run's browser agent on 14/12 (criterion 8).
- Review round 1 fixes: a copy of another book or in a refused condition publishes alone (said beforehand in the studio, with « Ne plus lier »); shops see « Trouvé » and the « new » count skips found requests; « Trouvé chez » follows the copies; « moi aussi » see the copy rows; one reader count; no budget in the messages; « Je l'ai » pending state. New tests: API e2e « review 11-09 P1: a copy of another book … », « … found request reads « found » … », « … condition the reader refuses … », additions to criteria 3–5; web tests in `requests-page`, `requests`, `seller-requests`, `listing-studio`.
- « Demandé N fois » counts per request, not per book: two separate requests for one book are two rows, each with its own count.


## Review findings

### Round 1 — FAIL (STANDARD), 2 P1
- [x] P1 apps/api/src/requests/seller-requests.service.ts `answerWithCopy` ~210-271 — a copy of ANOTHER book answers a linked request, turns it FOUND and notifies readers with book Y's price on book X's link — fix (decision, owner absent): when `request.bookId !== null && request.bookId !== copy.bookId`, the copy is published alone (no answer, no FOUND, no message) and the studio says so before publishing (see P2-2); prefill also carries the request's book id so the studio resolves the same work; e2e test: linked request + other book → copy on sale, no answer, no FOUND, no notification — done: other book → published alone (guard in `answerWithCopy`), `mismatch: 'BOOK'` notice in the studio; prefill by exact title/author, not id (Decisions); e2e « review 11-09 P1: a copy of another book … »
- [x] P1 Human to-do line 2 — criterion 8 (browser check) handed to the human, against the 13/12 rule — fix: the run's browser agent does it (in progress); remove the to-do line, record the result — done: to-do line removed; criterion 8 traced to the browser agent's 14/12 check
- [x] P2 seller-requests.service.ts:55-63, :192 — a FOUND request looks open to shops and counts in the « new » badge — fix: `status`/`foundAt` in SellerRequestDto, « Trouvé » on the row, nav count `status: 'OPEN'` only; web + e2e tests — done: `SellerRequestDto.found`, « Trouvé » pill, `freshCount` OPEN only; e2e « … found request reads « found » … » + web test
- [x] P2 drafts.service.ts:268 / conditionNotAccepted — a draft tied to a request cannot be untied; a wrong condition gives 422 on every publish with nothing in the studio — fix (decision): the studio shows « Pour la demande « … » » with a way to drop it (`requestId: null`), prefills accepted conditions for USED too; a non-matching copy (book or condition) is published alone with a clear notice instead of a 422 loop; web test for the studio text — done: `DraftDto.request` + studio band « Pour la demande … » with « Ne plus lier »; mismatch published alone with notice; USED prefills GOOD; e2e + web studio tests
- [x] P2 story.md Requirements — « sur commande » idea only in prose — done: Trello idea card https://trello.com/c/mEYYLQXR
- [x] P3 my-requests.tsx — `copy === null` reads « Prix proposé » for a deleted copy — fix: `byCopy` in the answer DTO, show « Plus disponible chez … » — done: `RequestAnswerDto.byCopy`, « Plus disponible chez … »; e2e criterion 5 + web test
- [x] P3 seller « Répondu · 5 500 F » shows the saved price, the reader the live one — fix: show the copy's live price when the answer has a copy — done: `myAnswer.priceXaf` is the copy's live price; web test
- [x] P3 request-rules.spec.ts — `offerFits.length` / `suggestedPrice.length` assertions mirror signatures — fix: remove them — done: removed
- [x] P3 packages/shared/src/errors.ts:10 + messages — `ALREADY_ANSWERED` unused — fix: remove — done: `ALREADY_ANSWERED` and `CONDITION_NOT_ACCEPTED` removed (codes, shared, messages)
- [x] P3 drafts.dto.ts, drafts.service.ts, requests.module.ts, per-user-limits.ts, request-sweeps.service.ts — line-wrap churn — fix: restore base formatting outside the real changes — done: base formatting restored outside the real changes
- [x] P3 « Demandé N fois » counts per request, not per book — fix: one line in `## Result` stating it (two separate requests for one book = two rows); idea card if the owner wants a per-book count — done: line in `## Result`
### Browser check (AC8, run's browser agent, 14/12) — scenarios 1-5 pass, defects:
- [x] P2 apps/web/messages/fr.json + en.json `requests.form.privacy`, `requests.form.linked` — still say « budget » (« …l'état et le budget », « dans votre état et votre budget »), against AC7 — fix: drop budget from both keys in fr and en; widen the AC7 check to messages — done: no budget in fr/en; AC7 widened (messages test)
- [x] P2 my-requests (« Mes demandes ») + public « Trouvés » tab — after the shop withdraws the copy, the 11-04 green banner (fed by the request's found* columns) still says « Trouvé chez … · 3 500 F — Voir l'offre », while the row below says « Plus disponible chez … » — fix: when the request has copy answers, the banner is replaced by the copy rows (or follows the copy's state); same for the public « Trouvés » line; web test — done: « Trouvé chez » recomputed from fitting in-stock offers (null when gone), hidden when copy rows show; e2e criterion 5 + web test
- [x] P3 studio — nothing says the draft answers a request — fix: covered by the P2 above (« Pour la demande « … » » + unlink) — done: with the P2 above
- [x] P3 « Je l'ai » — no pending state, double tap easy — fix: pending/disabled state on the link until the studio opens — done: « Ouverture… », `aria-disabled`, second tap ignored; web test
- [x] P3 reader counter « 1 votre demande » vs shop « Demandé 2 fois » — fix: align wording so the reader's count reads as the same number (requester + « moi aussi »), or label each clearly — done: own square shows readers (request + « moi aussi ») « 4 lecteurs », same N as the shop; web test
- [x] P3 « moi aussi » readers see only the old banner on a found request, not the book row — fix: show the copy rows in « Demandes que vous soutenez » too — done: `SupportedRequestDto.answers` (copies only) rendered as book rows; e2e + web test
- [x] P3 seller row heading carries « Vous l'avez déjà eu en rayon » while the copy is on sale now (also in the heading's accessible name) — fix: hide that badge when the shop answered with a live copy; keep it out of the heading's name — done: badge hidden when answered with a copy, dot out of the heading; web test
- [x] P3 old-answer request reads « Trouvé » to its owner but status OPEN and « En recherche » publicly (existing behaviour) — fix: make both views agree, or record the reason in Decisions if left — done: owner reads « Trouvé » only when FOUND, as the public view; web test updated (Decisions)

### Round 2 — PASS (STANDARD), 0 P1
- [x] P2 apps/web/components/requests/request-row.tsx:61 — `shown = found !== null || answered`: a FOUND request whose copies are gone reads « En recherche » in the public « Trouvés » tab and in « Demandes que vous soutenez » (board passes no `answered`) — fix: `shown = request.status === "FOUND" || answered`; web test FOUND + `found: null` reads « Trouvé », no « Trouvé chez » line — done: `shown = request.status === "FOUND" || answered`; requests-page.test « a found request whose copies are all gone still reads « Trouvé »… »
- [x] P2 seller-requests.service.ts:233, :250, describeForDraft :287 — a free-text request (bookId null) has no book guard nor studio notice; a changed title answers with the wrong book, fixes bookId and notifies — fix: when bookId is null, mismatch 'BOOK' if the folded draft title differs from the request title, and don't answer/fix bookId from such a copy (published alone); e2e typed title changed in the studio — done: `sameTitle` in `answerWithCopy` (a typed request is answered only by a copy whose book has its folded title; else published alone, bookId untouched) and `describeForDraft` says BOOK; e2e « a typed request (no catalogue pick)… »
- [x] P3 seller-requests.service.ts:289 — studio compares title only, publish (workOf) title + author — fix: compare searchAuthor too; studio/e2e case with author changed — done: the studio compares `searchAuthor` too (IS NOT DISTINCT FROM); e2e « the studio checks the author… »
- [x] P3 apps/api/test/requests.e2e-spec.ts:215 — the deleted-account race may not race (draft built inside the deletion window, lockWaitOrTimeout result ignored) — fix: readyDraft before $transaction, publish inside, `expect(await world.lockWaitOrTimeout(…)).toBe(true)` — done: draft ready before the deletion, publish inside it, `expect(await world.lockWaitOrTimeout(5_000)).toBe(true)`
- [x] P3 test/fixtures/request-world.ts readyDraft — always sends fromEditionId; the real « Je l'ai » prefill (title + author only) is not e2e-proven — fix: one e2e with only the exact title/author that answers the request — done: `byTitleOnly` option (no fromEditionId), e2e « « Je l'ai » as the web sends it… »; readyDraft's default book now takes the request's title, as the prefill does; cleanup also removes editions/works a publish created from typed fields
- [x] P3 story-11-04 tasks.md:24 and story-11-01 tasks.md:29 — older to-do lines contradict 11-09 (request_found 3 params; REQUEST_ANSWER_ACCOUNT_LIMIT dead) — fix: note pointing to 11-09 on both lines — done: both lines point to 11-09 (4 parameters; REQUEST_ANSWER_ACCOUNT_LIMIT gone)
