# Tasks — Story 10-01

## Status: in-progress

## Pre-Implementation

- [x] The owner confirmed decisions 1–4 and the boundaries of `support` (epic index); otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Aide, Aide-mobile, Admin-guichet

## Implementation

- [x] Failing e2e: send, bounds, daily limit, roles, read, deletion hook
- [x] Migration `Idea` + rollback file; `support` module, routes, DTOs; dependency-cruiser rules; OpenAPI regenerated
- [x] `/help` from the boards: hero, topics, FAQ accordion, contacts from env, « Libraires », « Une idée ? »
- [x] Admin tabs as a list; `/admin/ideas` rows with « Marquer lue » and the unread count
- [x] French and English copy (`help`, `ideas`, `adminIdeas`, `adminNav.ideas`, `errors.IDEA_NOT_FOUND`)

## Validation

- [x] Commands of `plan.md` green, via `heavy`
- [x] `cdt` at 390 px and 1440 px with existing test accounts

## Human to-do

- [ ] (before: deploy) Choose the support WhatsApp number, the phone number and the hours; set `SUPPORT_WHATSAPP`, `SUPPORT_PHONE`, `SUPPORT_HOURS` on the web deployment

## Acceptance Traceability

1. apps/web/__tests__/help-page.test.tsx::a signed-out visitor on a phone opens « À quoi sert le code à 4 chiffres ? » in place; « Écrire sur WhatsApp » goes to wa.me
1. apps/web/__tests__/help-page.test.tsx::shows the hero, the four topics as anchors to their FAQ group, « Libraires » and « Une idée ? »
2. apps/web/__tests__/help-page.test.tsx::without SUPPORT_WHATSAPP (nor a phone) reads « Contact bientôt disponible », with no WhatsApp or call link
2. apps/web/__tests__/help-page.test.tsx::a number that is not one reads as missing, never a broken link
3. apps/api/test/ideas.e2e-spec.ts::reader sends an idea: one row with their id, role READER, their language and page /help; the text is trimmed
3. apps/web/__tests__/help-page.test.tsx::signed in, sends the tidy text from /help once, disabled while sending, then « Merci, l’équipe la lira. »
4. apps/api/test/ideas.e2e-spec.ts::refuses short, long and sixth idea: 400 VALIDATION_FAILED for 9 or 1 001 characters, 429 RATE_LIMITED for the 6th of the day; no row
4. apps/web/__tests__/help-page.test.tsx::a 6th idea the same day says the IDEA_LIMIT message; a short text cannot be sent
5. apps/api/test/ideas.e2e-spec.ts::signed out gets 401 and nothing is written
5. apps/web/__tests__/help-page.test.tsx::signed out, « Envoyer » opens the sign-in modal with next back to /help#idee, and sends nothing
6. apps/api/test/ideas.e2e-spec.ts::reader and seller cannot read or mark: 403, and nothing changes
7. apps/api/test/ideas.e2e-spec.ts::admin lists unread first and marks read once: newest first, first name and initial, never email; 404 for an unknown id
7. apps/web/__tests__/admin-ideas.test.tsx::lists À traiter, Boutiques, Idées with its unread count, Traduction; « Idées » is current on /admin/ideas
7. apps/web/__tests__/admin-ideas.test.tsx::shows the unread ones first, as rows: plain text, « Aïcha N. · lecteur · il y a 2 h », the page, « Marquer lue »
7. apps/web/__tests__/admin-ideas.test.tsx::« Marquer lue » posts once, shows it read and refreshes the tab's count
7. apps/web/__tests__/admin-ideas.test.tsx::« À traiter » never names ideas
8. apps/api/test/ideas.e2e-spec.ts::deleted author keeps the idea anonymous: the row stays without author, the guichet reads « Compte supprimé »
9. cdt at 390 px and 1440 px on /fr/help, /en/help and /fr/admin/ideas (see Result)
10. apps/web/__tests__/help-page.test.tsx::/en/help is English from en.json, no French left, and « Send » posts the same idea
10. apps/web/__tests__/help-page.test.tsx::fr and en hold the same keys for help, ideas and adminIdeas
11. apps/web/__tests__/admin-ideas.test.tsx::« Traduction » stays current on /admin/translation, and the queue's tabs on /admin
11. apps/web/__tests__/admin-nav.test.tsx::the strip marks the current page, like the bar's menu

## Result

- API: `support` module (`POST /v1/ideas`, `GET /v1/admin/ideas`, `POST /v1/admin/ideas/{id}/read`), migration `20261214090000_ideas` with CHECKs and its rollback file, deletion hook, per-account limit `perUserIdea`, boundaries `support-boundaries` / `support-public-only`, `idea-writes.spec.ts`, OpenAPI regenerated.
- Web: `/help` (hero, topics, FAQ Accordion, contacts from `SUPPORT_*`, « Libraires », « Une idée ? »), the guichet as a tab list with « Idées » and its unread count, `/admin/ideas`; fr and en messages; shadcn Accordion added to `packages/ui`.
- Tests: `apps/api/test/ideas.e2e-spec.ts` 8/8 on the private `binah15_test`; unit `idea-rules.spec.ts`, `idea-writes.spec.ts`, `ideas.service.spec.ts`; web `help-page.test.tsx` 10/10, `admin-ideas.test.tsx` 9/9; `admin-nav`, `page-height` and `role-gate` tests follow the async admin layout (same assertions, plus « Idées »).
- Verify: `heavy ai-flow verify --story …` passed (typecheck, test, lint, lint:deps); evidence `.coding-flow/runs/2026-12-13T20-57-33-217Z-verify.json`. Coverage: evidence only (no fresh lcov).
- cdt (agents' Chromium, copy of the dev database `binah15_browser` migrated, the dev database untouched; placeholder `SUPPORT_*` numbers): `/fr/help` at 390 px with no sideways scroll, « À quoi sert le code à 4 chiffres ? » opens in place, `wa.me/237600000000` and `tel:` links; « Envoyer » signed out opens the modal with `next=/help#idee`; signed in as the test admin, the idea is sent (one row: ADMIN, fr, `/help`) with the toast « Merci, l’équipe la lira. »; `/fr/admin/ideas` at 390 px shows the row and the tab count 1, « Marquer lue » makes it « Lue » and the count disappears (« Tout est lu. »); 1440 px `/fr/admin/ideas` and `/en/help` (English only); « Traduction » current with its switch. No console error. No screenshot committed.
- Remaining: the only test account is an admin, so a reader's send in the browser is proven by the e2e only. A row's author line says « lecteur » (masculine default) where the board writes « lectrice »: the API does not know the reader's gender.

### Rollback Notes
