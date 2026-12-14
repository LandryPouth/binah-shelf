# Tasks — Story 11-05

## Status: in-progress

## Pre-Implementation

- [x] Story 11-01 landed on `develop`; otherwise stop
- [x] Read this story's `spec.md` and `plan.md`, boards Vendeur-demandes, Vendeur-demandes-mobile

## Implementation

- [x] Failing e2e: tabs, green dot, condition rule, link to book, roles, city
- [x] Migration and rollback file; seller routes; suggested price; `listings/public` export; OpenAPI regenerated
- [x] `/seller/requests` full page; « Mettre en vente » prefill; navigation count; optional table-of-contents photo in the add-book form (`ListingPhoto.kind`); French and English copy; seed: no request seeded, it needs a reader account (Decisions)

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [ ] `cdt` at 390 px and 1440 px with an existing shop test account

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : le modèle `request_answered` (story 11-01) doit porter aussi l'état et la disponibilité. Ses paramètres arrivent dans cet ordre : {{1}} boutique, {{2}} prix, {{3}} titre, {{4}} état, {{5}} disponibilité (les trois premiers sont ceux de 11-01). Texte proposé : « {{1}} a « {{3}} » : {{4}}, {{2}}, {{5}} » ; le faire approuver sous cette forme. Une réponse d'avant 11-05 envoie « — » pour {{4}} et {{5}}.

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

### Rollback Notes
