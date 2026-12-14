# Tasks — Story 11-05

## Status: done

## Pre-Implementation

- [x] Story 11-01 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-demandes, Vendeur-demandes-mobile

## Implementation

- [x] Failing e2e: tabs, green dot, condition rule, link to book, roles, city
- [x] Migration and rollback file; seller routes; suggested price; `listings/public` export; OpenAPI regenerated
- [x] `/seller/requests` full page; « Mettre en vente » prefill; navigation count; optional table-of-contents photo in the add-book form (`ListingPhoto.kind`); French and English copy; seed: no request seeded, it needs a reader account (Decisions)

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [x] `cdt` at 390 px and 1440 px with an existing shop test account — done 14/12 after the develop merge (Result)

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : le modèle `request_answered` (story 11-01) doit porter aussi l'état et la disponibilité. Ses paramètres arrivent dans cet ordre : {{1}} boutique, {{2}} prix, {{3}} titre, {{4}} état, {{5}} disponibilité (les trois premiers sont ceux de 11-01). Texte proposé : « {{1}} a « {{3}} » : {{4}}, {{2}}, {{5}} » ; le faire approuver sous cette forme. Une réponse d'avant 11-05 envoie « — » pour {{4}} et {{5}}.
- [ ] (before: deploy) Render : `REQUEST_REPORT_ACCOUNT_LIMIT` est facultatif (« Signaler », 10 par minute et par compte par défaut, revue 11-05).

## Acceptance Traceability

1. `apps/api/test/seller-requests.e2e-spec.ts::mine-shelves lists books the shop had`
2. `apps/api/test/seller-requests.e2e-spec.ts::condition must be accepted`; `apps/web/__tests__/seller-requests.test.tsx::the reader sees the shop, the condition, the price, when, and over the budget`
3. `apps/api/test/seller-requests.e2e-spec.ts::answer links an unlinked request`
4. `apps/web/__tests__/seller-requests.test.tsx::put on sale prefills the form`
5. `apps/api/test/seller-requests.e2e-spec.ts::table of contents photo is optional and marked`; `apps/web/__tests__/seller-requests.test.tsx::add-book form offers table of contents photo`
6. `apps/api/test/seller-requests.e2e-spec.ts::roles and other city`
7. `apps/web/__tests__/seller-requests.test.tsx::tabs and inline answer`; `cdt` at 390 and 1440 px (Result)
8. `apps/api/test/seller-requests.e2e-spec.ts::no 7th picture`

## Result

Story built from `develop` at 8040e99b.

- **API**: `/v1/seller/requests?tab=` (popular, mine-shelves, school, answered, with the four counts and the shop's city), `GET /v1/seller/requests/count`, `POST :id/answer` (condition, price, availability, optional `bookSlug`; 422 `CONDITION_NOT_ACCEPTED`), `POST :id/report` (journal `REQUEST_REPORTED`). Migration `20261214170000_seller_requests` (answer condition/availability/book, `RequestVisit`, `ListingPhoto.kind`) with its rollback file. The draft's table of contents (15-06's studio) has its own migration `20261214170100_listing_draft_table_of_contents` and rollback, so a database that applied 170000 before the merge still gets the column. Table-of-contents photo on create, shown last on the book page (`tableOfContentsUrl`).
- **Web**: `/seller/requests` tabs and rows (readers count, green dot, budget, accepted condition, inline form, « Mettre en vente », « Signaler »); « Demandes » count in the seller navigation; `/seller/books/new` prefilled from the link; « Table des matières (si possible) » in the add-book form; the reader's answer line with condition, availability and « Au-dessus de votre budget ». French and English.
- **Tests**: `apps/api/test/seller-requests.e2e-spec.ts` (7), `apps/web/__tests__/seller-requests.test.tsx` (7); exact-shape expectations of books, listing-photos, my-books, requests and notifications e2e carry the new fields.
- **Browser check (14/12)**: `cdt` could not reach Chrome (port 9222, timed out), so the real-browser pass at 390 and 1440 px is still owed. A curl pass ran on the web origin (`binah-serve`, database copy `binah26_browser`, existing accounts `test.reader` and `test.seller.0703` / L’Escale Douala with a scratch password in that copy only): two requests posted in Douala; navigation count 2 before the visit, 0 after; `/fr` and `/en/seller/requests` 200 with the eyebrow « On cherche · Douala · cette semaine » / « Wanted · Douala · this week », the four tabs, « Je l’ai », « Signaler », the budget; NEW on « Occasion » 422, GOOD 201, report 204; « Mes réponses · 1 » with « Vous avez répondu · 4 500 F » and « Mettre en vente » to `/seller/books/new?title=Ville+cruelle…`; the add-book form prefilled (title, author, 4500) with the table-of-contents slot in fr and en; a reader on `/fr/seller/requests` gets « Réservé aux libraires. ». It found one bug, fixed: the rows showed the raw key `requests.form.conditions.USED` (the page's client segment lacked it; same for the reader's availability words), now covered by a test.
- **Review round 1 (PASS, 0 P1), fixed 14/12**: the table of contents never becomes the main photo by default (`apps/api/test/edition-covers.e2e-spec.ts::story 11-05: the table of contents is never the main photo by default…`, unit `listing-photos.spec.ts`); « Disponible » in the board's words, reader line and WhatsApp in the short ones; « Signaler » with its own limit, a confirmation, `reportedByMe` in the list, the dedupe through `audit/public`; `RequestVisit` in the write guard; the « Demandes » badge 0 after the visit; « Mettre en vente » prefill parsing moved to `lib/requests.ts` (`putOnSalePrefill`) and tested (price kept, bad values dropped), the photo still required. One more `cdt` attempt timed out (Chrome unreachable): the 390/1440 px pass of criterion 7 is still owed.
- **Merge of develop after 15-06 (14/12)**: conflicts in the listing services (table of contents kept alongside 15-06's `held` uploads and `reservedQuantity`), `listings/public` (both exports), and the web side, where 15-06 deleted `listing-form.tsx`: the prefill and the table of contents were ported into the studio drafts (see Decisions). New tests: `seller-requests.e2e-spec.ts::studio draft keeps table of contents`, `draft-rules.spec.ts` (the table of contents among the 6), `listing-studio.test.tsx` (the slot per draft kind, removal saved as null), `seller-requests.test.tsx` (the prefilled draft PATCH, the draft's table of contents). Browser pass at 390 px (`cdt`, `binah-serve`, copy `binah33_browser`, account `test.seller.0703`): `/fr/seller/books/new?title=Ville+cruelle&author=Eza+Boto&price=4500&condition=GOOD` redirects to `/fr/seller/studio/<draft>` with « Enregistré », the title, the author, 4500 and « Bon état » filled; the photo step shows « Table des matières (si possible) », its hint and « Ajouter la table des matières ». It found one overflow, fixed: the hidden file inputs of the photos and of the table of contents kept the Input's `w-full` past `sr-only` (page 407 px wide); 16-04 fixed it in the shared `Input` meanwhile (a `sr-only` input keeps only its caller's classes), so the second merge of develop keeps that fix and drops this branch's own; the page 390 px, no console error. The second merge (16-04) also put English quotes in this story's two new `en.json` strings (16-04's parity rule).
- **TDD**: the e2e were written before the code, but their red run was not captured on its own.


### Rollback Notes
- **Browser pass, criterion 7 (14/12, after merging develop, c31f2eca)**: `cdt` on `binah-serve` with the database copy `binah33_browser` (dev data + this branch's migrations), existing accounts `test.reader` (three requests posted in Douala through the API) and `test.seller.0703` / L’Escale, with a scratch password in that copy only. `/fr/seller/requests` at 390 px: eyebrow « On cherche · Douala · cette semaine », the title, the four tabs in a scrolling strip, rows « 1 lecteur », title, author, date, « Budget libre · Peu importe », « Je l’ai » and « Signaler »; the inline answer opens under its row (condition chips, price in FCFA, « Disponible » select, « Envoyer au lecteur ») — the board's words and order; no horizontal scroll (scrollWidth 390). At 1440 px: the same in one row per request, the answer form on one line; answering « Ville cruelle » (Bon état, 4 500) shows « Vous avez répondu » and « Mes réponses · 1 ». `/en/seller/requests` at 390 px: « Wanted · Douala · this week », « I have it », « Report », « You answered · 4,500 FCFA », no console error. Seen in passing, not this story's: the document's native scrollbar at 1440 and the tab rule are story 16-04's fixes, not yet on develop.
- **Merge review (14/12, PASS, 1 P2 + 4 P3, all fixed)**: the column moved to its own migration (170000 restored as first applied); a change draft refuses the copy's own table of contents among its photos; a table of contents no longer READY is left out of the draft's read, save, list and publish; page test of the prefill chain (`seller-book-new-prefill.test.tsx`); e2e for another shop's / another draft's upload. Targeted: web 2/2 new, drafts unit 7/7, e2e seller-requests + drafts on a fresh private DB `binah_s1105_test` (all migrations applied from scratch). The closing verify caught 11-03's `notification-preferences.e2e-spec.ts` (from develop) answering without the condition this story requires: its answer now sends condition and availability (15/15).
